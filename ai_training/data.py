"""Audited input -> immutable, speaker-disjoint NeMo manifests. No automatic downloads."""
import hashlib
import math
from pathlib import Path
import wave

from .core import ROOT, digest, inside, normalize, read_json, read_jsonl, require, sha256, write_json, write_jsonl


def audit(registry_path, records_path, data_root, *, experimental=False):
    registry = read_json(registry_path)
    sources = {source["id"]: source for source in registry["sources"]}
    if experimental:
        authorization = registry.get("experiment_authorization", {})
        require(authorization.get("scope") == "local-training-test" and authorization.get("rights_review") == "deferred", "Explicit experimental-use authorization required")
        require(bool(authorization.get("user_instruction")), "Record the user's experimental authorization")
    require(len(sources) == len(registry["sources"]), "Duplicate source IDs")
    rows = read_jsonl(records_path)
    require(rows, "No recordings supplied; dataset rights and verbatim annotations are unresolved")
    seen = set()
    for row in rows:
        identifier = row.get("id")
        require(isinstance(identifier, str) and identifier and identifier not in seen, "Missing/duplicate recording ID")
        seen.add(identifier)
        source = sources.get(row.get("source_id"), {})
        require(bool(source), f"{identifier}: unregistered source")
        if not experimental:
            require(source.get("status") == "approved" and source.get("commercial_training") is True, f"{identifier}: source is not commercially cleared")
            for field in ("owner", "license", "url", "attribution", "reviewer", "reviewed_at", "evidence_path", "evidence_sha256"):
                require(isinstance(source.get(field), str) and source[field].strip(), f"{identifier}: missing source {field}")
            evidence = inside(data_root, source["evidence_path"])
            require(evidence.is_file() and sha256(evidence) == source["evidence_sha256"], f"{identifier}: licence evidence missing/changed")
        require(row.get("reading") == "hafs", f"{identifier}: unsupported reading")
        for field in ("speaker_id", "session_id", "original_recording_id", "duplicate_group"):
            require(isinstance(row.get(field), str) and row[field].strip().lower() not in ("", "unknown"), f"{identifier}: reviewed {field} required")
        review = row.get("review", {})
        if experimental:
            require(review.get("label_basis") in ("publisher-expert-correct", "publisher-unanimous-human-correct", "independent-verbatim", "publisher-segmented-canonical"), f"{identifier}: human label provenance required")
            require(bool(review.get("evidence")), f"{identifier}: annotation evidence required")
            if review.get("label_basis") == "publisher-segmented-canonical":
                require(row.get("condition") == "correct" and bool(row.get("label_limitation")), f"{identifier}: provisional canonical targets require an explicit limitation and correct-recitation condition")
                evidence = review["evidence"]
                require(isinstance(evidence, dict) and all(evidence.get(key) for key in ("canonical_sha256", "directory_sha256", "verse_key", "reading_evidence")), f"{identifier}: canonical text, audio-index and reading provenance required")
        else:
            require(all(review.get(key) is True for key in ("verbatim", "boundaries", "speaker_identity", "near_duplicates")), f"{identifier}: verbatim/boundary/speaker/duplicate review incomplete")
        require(bool(review.get("reviewer")), f"{identifier}: named reviewer required")
        require(row.get("label_origin") == "human", f"{identifier}: pretrained/synthetic labels prohibited")
        require(isinstance(row.get("spoken_text"), str) and isinstance(row.get("expected_text"), str), f"{identifier}: separate spoken/expected text required")
        require(row.get("condition") in ("correct", "learner", "non_recitation"), f"{identifier}: condition required")
        require(row.get("condition") == "non_recitation" or normalize(row["spoken_text"]), f"{identifier}: empty recitation transcript")
        path = inside(data_root, row["audio"])
        require(path.is_file() and sha256(path) == row.get("sha256"), f"{identifier}: original audio missing/changed")
    return rows, registry


def assign_splits(rows):
    """Union connected identities before splitting: speakers can share recordings."""
    parent = list(range(len(rows)))

    def find(index):
        while parent[index] != index:
            parent[index] = parent[parent[index]]
            index = parent[index]
        return index

    keys = {}
    for index, row in enumerate(rows):
        for field in ("speaker_id", "session_id", "original_recording_id", "duplicate_group", "pcm_sha256"):
            key = (field, row[field])
            if key in keys:
                parent[find(index)] = find(keys[key])
            else:
                keys[key] = index
    groups = {}
    for index, row in enumerate(rows):
        groups.setdefault(find(index), []).append(row)
    for group in groups.values():
        # Stable across row ordering; append-only changes require a new dataset version.
        identity = sorted({row["speaker_id"] for row in group})
        bucket = int(digest(identity)[:8], 16) % 100
        split = "train" if bucket < 80 else "dev" if bucket < 90 else "test"
        for row in group:
            row["split"] = split
    return rows


def prepare(registry_path, records_path, data_root, output, *, experimental=False):
    rows, registry = audit(registry_path, records_path, data_root, experimental=experimental)
    output = Path(output).resolve()
    require(not output.exists(), "Dataset output already exists; create a new version")
    import numpy as np
    import soundfile as sf
    from scipy.signal import resample_poly

    output.mkdir(parents=True)
    (output / "audio").mkdir()
    processed = []
    pcm_labels = {}
    for row in rows:
        original = inside(data_root, row["audio"])
        with sf.SoundFile(original) as audio:
            require(audio.channels in (1, 2) and 8000 <= audio.samplerate <= 192000, f"{row['id']}: unsupported audio format")
            require(.25 <= audio.frames / audio.samplerate <= 30, f"{row['id']}: require reviewed 0.25–30 second segments")
            decoded = audio.read(dtype="float32", always_2d=True)
            rate = audio.samplerate
            source_audio = row.get("source_audio")
            if source_audio is not None:
                require(isinstance(source_audio, dict), f"{row['id']}: invalid source audio receipt")
                require(source_audio.get("decoded_sample_encoding") == "float32-le-interleaved",
                        f"{row['id']}: unsupported source sample hash encoding")
                require(source_audio.get("sample_rate") == rate and source_audio.get("channels") == audio.channels and
                        source_audio.get("advertised_frames") == audio.frames,
                        f"{row['id']}: source decoder metadata disagrees with acquisition")
                require(source_audio.get("decoded_frames") == len(decoded) and
                        source_audio.get("decoded_samples_sha256") == hashlib.sha256(decoded.astype("<f4", copy=False).tobytes()).hexdigest(),
                        f"{row['id']}: full decoded samples disagree with acquisition")
                require(source_audio.get("duration_seconds") == len(decoded) / rate,
                        f"{row['id']}: actual source duration disagrees with decoded samples")
            require(len(decoded) > 0, f"{row['id']}: empty decoded audio")
            samples = decoded.mean(axis=1)
        require(np.isfinite(samples).all(), f"{row['id']}: non-finite audio")
        if rate != 16000:
            divisor = math.gcd(rate, 16000)
            samples = resample_poly(samples, 16000 // divisor, rate // divisor)
        require(np.max(np.abs(samples)) > .0001 or row["condition"] == "non_recitation", f"{row['id']}: silent recitation")
        pcm = (np.clip(samples, -1, 32767 / 32768) * 32768).round().astype("<i2").tobytes()
        pcm_hash = hashlib.sha256(pcm).hexdigest()
        text = normalize(row["spoken_text"])
        require(pcm_hash not in pcm_labels or pcm_labels[pcm_hash] == text, "Identical audio has conflicting transcripts")
        pcm_labels[pcm_hash] = text
        relative = f"audio/{pcm_hash}.wav"
        with wave.open(str(output / relative), "wb") as audio:
            audio.setnchannels(1)
            audio.setsampwidth(2)
            audio.setframerate(16000)
            audio.writeframes(pcm)
        processed.append({**row, "audio_filepath": relative, "text": text,
                          "duration": len(pcm) / 32000, "pcm_sha256": pcm_hash,
                          "prepared_sha256": sha256(output / relative)})
    assign_splits(processed)
    # Exact duplicates are retained in the audit but only sampled once.
    unique = {}
    for row in processed:
        unique.setdefault(row["pcm_sha256"], row)
    files = {}
    for split in ("train", "dev", "test"):
        filename = f"{split}.jsonl"
        write_jsonl(output / filename, [row for row in unique.values() if row["split"] == split])
        files[filename] = sha256(output / filename)
    write_json(output / "sources.json", registry)
    write_jsonl(output / "original-records.jsonl", rows)
    files.update({name: sha256(output / name) for name in ("sources.json", "original-records.jsonl")})
    metadata = {"schema_version": 1, "normalization": "hafs-lexical-v1", "files": files,
                "purpose": "experimental-rights-deferred" if experimental else "commercial-cleared",
                "independent_benchmark_eligible": not experimental,
                "data_root": str(Path(data_root).resolve()), "raw_count": len(rows), "unique_count": len(unique),
                "split_policy": "speaker/session/original/duplicate connected components, hash 80/10/10",
                "hours": {split: sum(row["duration"] for row in unique.values() if row["split"] == split) / 3600 for split in ("train", "dev", "test")}}
    metadata["dataset_id"] = digest(metadata)
    write_json(output / "dataset.json", metadata)
    return metadata


def verify_dataset(directory):
    directory = Path(directory).resolve()
    metadata = read_json(directory / "dataset.json")
    require(metadata["dataset_id"] == digest({k: v for k, v in metadata.items() if k != "dataset_id"}), "Dataset metadata changed")
    for name, checksum in metadata["files"].items():
        require(sha256(inside(directory, name)) == checksum, f"Dataset file changed: {name}")
    purpose = metadata.get("purpose", "commercial-cleared")
    require(purpose in ("commercial-cleared", "experimental-rights-deferred"), "Unknown dataset purpose")
    originals, _ = audit(directory / "sources.json", directory / "original-records.jsonl", metadata["data_root"], experimental=purpose == "experimental-rights-deferred")
    originals = {row["id"]: row for row in originals}
    partitions = {}
    identities = {}
    for split in ("train", "dev", "test"):
        partitions[split] = read_jsonl(directory / f"{split}.jsonl")
        for row in partitions[split]:
            require(row["id"] in originals and all(row.get(key) == value for key, value in originals[row["id"]].items()), "Prepared sample disagrees with reviewed original")
            require(row["split"] == split and row["text"] == normalize(row["spoken_text"]), "Invalid prepared transcript/split")
            require(sha256(inside(directory, row["audio_filepath"])) == row["prepared_sha256"], "Prepared audio changed")
            for field in ("speaker_id", "session_id", "original_recording_id", "duplicate_group", "pcm_sha256"):
                key = (field, row[field])
                require(key not in identities or identities[key] == split, f"Cross-split leakage: {field}")
                identities[key] = split
    return metadata, partitions


def train_tokenizer(dataset, output):
    metadata, rows = verify_dataset(dataset)
    require(rows["train"], "Training split is empty")
    output = Path(output)
    require(not output.exists(), "Tokenizer already exists; version rather than overwrite")
    import sentencepiece as spm

    output.mkdir(parents=True)
    corpus = [row["text"] for row in rows["train"] if row["text"]]
    require(corpus, "Tokenizer needs nonempty approved training transcripts")
    settings = read_json(ROOT / "configs/shared.json")
    # Sorted corpus, one thread, no random input subsampling. Never use dev/test text.
    spm.SentencePieceTrainer.train(sentence_iterator=iter(sorted(corpus)), model_prefix=str(output / "tokenizer"),
                                  vocab_size=256, model_type=settings["tokenizer_model_type"], character_coverage=1.0,
                                  max_sentence_length=max(len(text.encode("utf-8")) for text in corpus) + 1,
                                  normalization_rule_name="identity", num_threads=1, shuffle_input_sentence=False,
                                  bos_id=-1, eos_id=-1, pad_id=-1, unk_id=0, hard_vocab_limit=True)
    tokenizer = spm.SentencePieceProcessor(model_file=str(output / "tokenizer.model"))
    require(tokenizer.vocab_size() == 256, "Expected 256-token vocabulary")
    # NeMo registers vocab.txt in addition to the native SentencePiece artifacts.
    (output / "vocab.txt").write_text("".join(tokenizer.id_to_piece(index) + "\n" for index in range(tokenizer.vocab_size())), encoding="utf-8")
    for text in corpus:
        require(0 not in tokenizer.encode(text), "Training text contains unknown tokens")
    receipt = {"dataset_id": metadata["dataset_id"], "origin": "project-training-transcripts-only", "vocab_size": 256,
               "model_type": settings["tokenizer_model_type"], "dataset_purpose": metadata.get("purpose", "commercial-cleared"),
               "model_sha256": sha256(output / "tokenizer.model"), "vocab_sha256": sha256(output / "tokenizer.vocab"),
               "nemo_vocab_sha256": sha256(output / "vocab.txt"),
               "corpus_sha256": digest(sorted(corpus)), "normalization": metadata["normalization"]}
    write_json(output / "provenance.json", receipt)
    return receipt


def verify_tokenizer(directory, metadata):
    directory = Path(directory)
    receipt = read_json(directory / "provenance.json")
    require(receipt["origin"] == "project-training-transcripts-only" and receipt["dataset_id"] == metadata["dataset_id"], "Tokenizer dataset/origin mismatch")
    require(receipt["vocab_size"] == 256 and receipt["normalization"] == metadata["normalization"], "Tokenizer configuration mismatch")
    require(sha256(directory / "tokenizer.model") == receipt["model_sha256"], "Tokenizer weights changed")
    require(sha256(directory / "tokenizer.vocab") == receipt["vocab_sha256"], "Tokenizer vocabulary changed")
    require(sha256(directory / "vocab.txt") == receipt["nemo_vocab_sha256"], "NeMo vocabulary changed")
    return receipt
