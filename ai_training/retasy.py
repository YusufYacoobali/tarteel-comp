"""Extract a small human-labelled test corpus from pinned RetaSy Parquet files."""
from collections import Counter
import io
import json
from pathlib import Path

from .core import require, sha256, write_json, write_jsonl

REVISION = "b1fcc39cbc045f367bb07e39025a0e3aaeabf34f"
SHARDS = {
    "train-00000-of-00003.parquet": "2f6d5a315ec56b4be09483c70eee0d770a77a2c79e3caba501537ea25de77f4b",
    "train-00001-of-00003.parquet": "690a2300fbdd367260804012b9b09874e70dbae49eebee4582d6dfc7d367f82c",
    "train-00002-of-00003.parquet": "b47cd259d9768cfab5e6b3868ee006db81900f0db13fe8f9e760afc9a690193a",
}


def label_basis(row):
    if row.get("final_label") != "correct":
        return None
    if row.get("golden") is True:
        return "publisher-expert-correct"
    try:
        metadata = json.loads(row.get("annotation_metadata") or "{}")
    except (TypeError, ValueError):
        return None
    if not isinstance(metadata, dict):
        return None
    labels = [value for key, value in metadata.items() if key.startswith("label_")]
    annotators = {str(value) for key, value in metadata.items() if key.startswith("annotator") and key.endswith("_id")}
    if len(labels) >= 3 and set(labels) == {"correct"} and len(annotators) >= 3:
        return "publisher-unanimous-human-correct"
    return None


def extract(originals, output):
    import pyarrow.parquet as pq
    import soundfile as sf
    import hashlib

    originals, output = Path(originals), Path(output)
    require(not output.exists(), "Use a new corpus version instead of overwriting originals")
    for filename, checksum in SHARDS.items():
        require(sha256(originals / filename) == checksum, f"Source shard differs from pinned RetaSy release: {filename}")
    output.mkdir(parents=True)
    (output / "audio").mkdir()
    records, rejected, bases = [], Counter(), Counter()
    seen = set()
    for filename in SHARDS:
        parquet = pq.ParquetFile(originals / filename)
        index = 0
        for batch in parquet.iter_batches(batch_size=32):
            for row in batch.to_pylist():
                source_index, index = index, index + 1
                basis = label_basis(row)
                if basis is None:
                    rejected["not_expert_or_unanimous_correct"] += 1
                    continue
                if row.get("reciter_qiraah") != "hafs" or row.get("reciter_id") in (None, "Unknown", ""):
                    rejected["unknown_speaker_or_reading"] += 1
                    continue
                if row.get("Surah") in ("Adhan", "Adhkar after prayer"):
                    rejected["not_quran_recitation"] += 1
                    continue
                raw = row["audio"]["bytes"]
                audio = sf.info(io.BytesIO(raw))
                if not .25 <= audio.duration <= 8 or audio.channels not in (1, 2):
                    rejected["duration_or_channels"] += 1
                    continue
                require(isinstance(row.get("Aya"), str) and row["Aya"].strip(), "Reviewed row lacks a target")
                checksum = hashlib.sha256(raw).hexdigest()
                if checksum in seen:
                    rejected["identical_original"] += 1
                    continue
                seen.add(checksum)
                relative = f"audio/{checksum}.wav"
                (output / relative).write_bytes(raw)
                speaker = "retasy:" + row["reciter_id"]
                # Conservatively group all recordings by this speaker, across dates.
                # No claim that publisher speaker IDs or near-duplicates were independently reviewed.
                evidence = {"repository": "RetaSy/quranic_audio_dataset", "revision": REVISION,
                            "shard": filename, "row_index": source_index, "golden": row["golden"],
                            "final_label": row["final_label"], "annotation_metadata": row.get("annotation_metadata"),
                            "original_audio_path": row["audio"].get("path"), "surah": row["Surah"]}
                records.append({"id": "retasy-" + checksum[:24], "source_id": "retasy", "audio": relative, "sha256": checksum,
                                "speaker_id": speaker, "session_id": speaker, "original_recording_id": checksum,
                                "duplicate_group": checksum, "reading": "hafs", "spoken_text": row["Aya"], "expected_text": row["Aya"],
                                "condition": "correct", "label_origin": "human", "source_duration_seconds": audio.duration,
                                "review": {"label_basis": basis, "reviewer": "RetaSy published human annotations",
                                           "evidence": evidence, "verbatim": False, "boundaries": False,
                                           "speaker_identity": False, "near_duplicates": False},
                                "label_limitation": "Canonical target supported by publisher correct label; not independently transcribed by this project."})
                bases[basis] += 1
    require(len(records) >= 20, "Too few usable human-labelled clips for the learning proof")
    records.sort(key=lambda row: row["id"])
    write_jsonl(output / "records.jsonl", records)
    write_json(output / "sources.json", {
        "schema_version": 1,
        "experiment_authorization": {
            "scope": "local-training-test", "rights_review": "deferred", "date": "2026-10-03",
            "user_instruction": "Use the mentioned sites for this training test; user will resolve licensing later. Work within 90 GB available storage."
        },
        "sources": [{"id": "retasy", "status": "unresolved", "commercial_training": False,
                     "url": "https://huggingface.co/datasets/RetaSy/quranic_audio_dataset/tree/" + REVISION,
                     "attribution": "Raghad Salameh, Mohamad Al Mdfaa, Nursultan Askarbekuly, Manuel Mazzara (2024)",
                     "reason": "User-authorized local experiment; commercial permission review deferred."}]
    })
    report = {"revision": REVISION, "shards": SHARDS, "selected_clips": len(records), "human_label_basis": dict(bases),
              "speakers": len({row["speaker_id"] for row in records}), "distinct_targets": len({row["spoken_text"] for row in records}),
              "hours": sum(row["source_duration_seconds"] for row in records) / 3600, "rejected": dict(rejected),
              "purpose": "experimental-rights-deferred", "independent_benchmark_eligible": False}
    write_json(output / "selection.json", report)
    return report


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("--originals", required=True)
    parser.add_argument("--output", required=True)
    args = parser.parse_args()
    print(json.dumps(extract(args.originals, args.output), indent=2))
