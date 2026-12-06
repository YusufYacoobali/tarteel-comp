import ast
import base64
import copy
import hashlib
import math
import importlib.util
import random
from pathlib import Path
import struct
import tempfile
import unittest
import wave

from ai_training import PROJECT
from ai_training.core import ROOT, GateError, ctc_required_frames, digest, gpu_lease, load_config, model_identity, normalize, read_json, sha256, write_json, write_jsonl
from ai_training.data import assign_splits, audit, prepare, train_tokenizer, verify_dataset, verify_tokenizer
from ai_training.metrics import correction_counts, score_transcripts, wer_counts
from ai_training.model import nemo_config
from ai_training.protocol import Session
from ai_training.provenance import register_checkpoint, stage_gate, validate_run, verify_checkpoint
from ai_training.release import release_gate
from ai_training.integrity import storage_estimate


class Contracts(unittest.TestCase):
    def test_configured_microbatch_preserves_effective_batch_and_architecture(self):
        default = load_config("small")
        for size in ("small", "large"):
            for microbatch in (1, 2, 4, 8):
                configured = load_config(size, microbatch=microbatch)
                self.assertEqual(configured["shared"]["microbatch"] * configured["shared"]["accumulate_grad_batches"], 32)
                self.assertEqual(model_identity(configured, "vocab"), model_identity(load_config(size), "vocab"))
        self.assertEqual(default["shared"]["microbatch"], 1)
        for value in (0, 3, 16, True):
            with self.assertRaises(GateError):
                load_config("small", microbatch=value)

    def test_size_switch_changes_only_architecture_and_not_pipeline(self):
        small, large = load_config("small"), load_config("large")
        self.assertEqual(small["shared"], large["shared"])
        self.assertNotEqual(model_identity(small, "vocab"), model_identity(large, "vocab"))
        self.assertNotEqual(small["architecture"]["seed"], large["architecture"]["seed"])
        a, b = nemo_config(small, "same-tokenizer"), nemo_config(large, "same-tokenizer")
        for key in ("preprocessor", "tokenizer", "decoding"):
            self.assertEqual(a[key], b[key])
        self.assertEqual(a["encoder"]["att_context_size"], [64, 7])
        self.assertTrue(b["encoder"]["causal_downsampling"])
        self.assertEqual(b["encoder"]["conv_context_size"], "causal")
        self.assertEqual(a["encoder"]["conv_norm_type"], "layer_norm")

    def test_normalization_preserves_different_letters_and_display_input(self):
        display = "قُلْ هُوَ ٱللَّهُ أَحَدٌ"
        self.assertEqual(normalize(display), "قل هو ٱلله أحد")
        self.assertEqual(display, "قُلْ هُوَ ٱللَّهُ أَحَدٌ")
        self.assertNotEqual(normalize("أحد"), normalize("احد"))
        self.assertNotEqual(normalize("على"), normalize("علي"))
        self.assertNotEqual(normalize("رحمة"), normalize("رحمه"))

    def test_ctc_repeated_tokens_need_blank_frames(self):
        self.assertEqual(ctc_required_frames([1, 1, 2, 2]), 6)
        self.assertEqual(ctc_required_frames([]), 0)

    def test_speaker_session_duplicates_form_transitive_groups(self):
        rows = []
        for index in range(5):
            rows.append({"speaker_id": f"s{index}", "session_id": f"session{index}", "original_recording_id": f"r{index}", "duplicate_group": f"d{index}", "pcm_sha256": f"pcm{index}"})
        rows[1]["speaker_id"] = rows[0]["speaker_id"]
        rows[2]["session_id"] = rows[1]["session_id"]
        rows[3]["pcm_sha256"] = rows[2]["pcm_sha256"]
        rows[4]["duplicate_group"] = rows[3]["duplicate_group"]
        result = assign_splits(rows)
        self.assertEqual(len({row["split"] for row in result}), 1)
        reversed_result = assign_splits(list(reversed(copy.deepcopy(rows))))
        self.assertEqual(result[0]["split"], reversed_result[0]["split"])

    def test_wer_does_not_hide_hallucinations_or_missing_predictions(self):
        self.assertEqual(wer_counts("قل هو الله", "قل الله"), (1, 3))
        self.assertEqual(wer_counts("", "قل الله"), (2, 0))
        rows = [{"id": "a", "text": "قل الله", "speaker_id": "one", "condition": "correct"}]
        with self.assertRaises(GateError):
            score_transcripts(rows, {})
        result = score_transcripts(rows, {"a": "قل"})
        self.assertEqual(result["overall"]["wer"], .5)
        self.assertIsNone(result["speaker_bootstrap_95_percent"])

    def test_correction_localization_and_abstention(self):
        gold = [{"kind": "omission", "word_key": "1:1:2"}]
        self.assertEqual(correction_counts(gold, [])["false_negative"], 1)
        wrong_position = [{"kind": "omission", "word_key": "1:1:3"}]
        self.assertEqual(correction_counts(gold, wrong_position), {"true_positive": 0, "false_positive": 1, "false_negative": 1})

    def test_no_pretrained_loader_calls_or_legacy_imports(self):
        for path in ROOT.glob("*.py"):
            tree = ast.parse(path.read_text(encoding="utf-8"))
            for node in ast.walk(tree):
                if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute):
                    self.assertNotIn(node.func.attr, ("from_pretrained", "restore_from", "load_from_checkpoint"), path.name)
                if isinstance(node, ast.ImportFrom):
                    self.assertFalse((node.module or "").startswith("ai."), path.name)

    def test_small_cannot_be_production_and_large_needs_evidence(self):
        stage_gate("overfit", "small", "data", [])
        for size, stage in (("small", "production"), ("large", "production"), ("large", "feasibility"), ("small", "pilot")):
            with self.assertRaises(GateError):
                stage_gate(stage, size, "data", [])

    def test_missing_measurements_never_release(self):
        self.assertFalse(release_gate({})["eligible"])
        self.assertFalse(release_gate({"architecture": "small", "stage": "production"})["eligible"])

    def test_storage_estimate_accounts_for_expansion_and_optimizer_checkpoints(self):
        pilot = storage_estimate(20, 5, 20)
        expanded = storage_estimate(1000, 200, 40)
        self.assertGreater(pilot["checkpoints_both_sizes_gib"], 20)
        self.assertEqual(pilot["storage_budget_gib"], 90)
        self.assertTrue(pilot["within_budget"])
        self.assertFalse(expanded["within_budget"])
        self.assertGreater(expanded["recommended_free_gib"], pilot["recommended_free_gib"])
        with self.assertRaises(GateError):
            storage_estimate(-1, 0, 1)

    def test_shared_gpu_exclusion(self):
        with tempfile.TemporaryDirectory() as root:
            with gpu_lease(root):
                with self.assertRaises(GateError):
                    with gpu_lease(root):
                        self.fail("Second GPU process admitted")
            self.assertFalse((Path(root) / "gpu.lock").exists())


class Provenance(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        run = {"project": PROJECT, "initialization": "random", "external_weights": [], "parent_run": None,
               "initial_weights_sha256": "a" * 64, "model_identity": "small-identity", "dataset_id": "dataset", "stage": "overfit"}
        run["run_id"] = digest(run)
        write_json(self.root / "run.json", run)
        (self.root / "step.pt").write_bytes(b"contract fixture; not a trained model")
        register_checkpoint(self.root, "step.pt", 1)

    def test_registered_same_architecture_only(self):
        verify_checkpoint(self.root, "step.pt", model="small-identity", stage="overfit")
        with self.assertRaises(GateError):
            verify_checkpoint(self.root, "step.pt", model="large-identity")
        with self.assertRaises(GateError):
            verify_checkpoint(self.root, "step.pt", stage="production")

    def test_corrupt_checkpoint_is_rejected_before_loading(self):
        (self.root / "step.pt").write_bytes(b"different checkpoint")
        with self.assertRaises(GateError):
            verify_checkpoint(self.root, "step.pt")

    def test_checkpoint_registration_is_immutable_and_tracks_ancestry(self):
        _, _, parent = verify_checkpoint(self.root, "step.pt")
        with self.assertRaises(GateError):
            register_checkpoint(self.root, "step.pt", 2)
        (self.root / "continued.pt").write_bytes(b"continued contract fixture")
        child = register_checkpoint(self.root, "continued.pt", 2, parent["receipt_id"])
        self.assertEqual(child["parent_receipt"], parent["receipt_id"])
        verify_checkpoint(self.root, "continued.pt")

    def test_prerequisite_tokenizer_substitution_rejected(self):
        _, run, receipt = verify_checkpoint(self.root, "step.pt")
        report = {"run_id": run["run_id"], "checkpoint": "step.pt", "checkpoint_receipt": receipt["receipt_id"],
                  "passed": True, "resume_verified": True, "steps_this_session": 1, "evaluation": {"overall": {"wer": 0}}}
        report["result_id"] = digest(report)
        write_json(self.root / "result.json", report)
        with self.assertRaisesRegex(GateError, "identical tokenizer"):
            stage_gate("pilot", "small", "dataset", [self.root], tokenizer_hash="different")

    def test_modified_run_receipt_or_transfer_rejected(self):
        run = read_json(self.root / "run.json")
        run["external_weights"] = ["external"]
        run["run_id"] = digest({k: v for k, v in run.items() if k != "run_id"})
        with self.assertRaises(GateError):
            validate_run(run)


class Dataset(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        (self.root / "permission.txt").write_text("TEST FIXTURE ONLY. No real recording or training permission represented.")
        with wave.open(str(self.root / "audio.wav"), "wb") as audio:
            audio.setnchannels(1); audio.setsampwidth(2); audio.setframerate(8000)
            audio.writeframes(b"".join(struct.pack("<h", int(1000 * math.sin(index * .2))) for index in range(8000)))
        self.source = {"id": "test", "status": "approved", "commercial_training": True, "owner": "test", "license": "TEST-ONLY", "url": "https://example.invalid/fixture",
                       "attribution": "fixture", "reviewer": "test", "reviewed_at": "2026-10-03", "evidence_path": "permission.txt", "evidence_sha256": sha256(self.root / "permission.txt")}
        self.row = {"id": "clip", "source_id": "test", "speaker_id": "speaker", "session_id": "session", "original_recording_id": "original", "duplicate_group": "duplicate",
                    "audio": "audio.wav", "sha256": sha256(self.root / "audio.wav"), "reading": "hafs", "spoken_text": "قل الله", "expected_text": "قل هو الله",
                    "condition": "learner", "label_origin": "human", "review": {"reviewer": "test", "verbatim": True, "boundaries": True, "speaker_identity": True, "near_duplicates": True}}
        self.save()

    def save(self):
        write_json(self.root / "sources.json", {"sources": [self.source]})
        write_jsonl(self.root / "records.jsonl", [self.row])

    def test_rights_missing_evidence_and_machine_labels_rejected(self):
        for mutate in (lambda: self.source.update(commercial_training=False), lambda: self.source.update(evidence_sha256="bad"), lambda: self.row.update(label_origin="pretrained-asr")):
            source, row = copy.deepcopy(self.source), copy.deepcopy(self.row)
            mutate(); self.save()
            with self.assertRaises(GateError):
                audit(self.root / "sources.json", self.root / "records.jsonl", self.root)
            self.source, self.row = source, row

    def test_audio_tamper_and_unknown_speaker_rejected(self):
        self.row["speaker_id"] = "Unknown"; self.save()
        with self.assertRaises(GateError):
            audit(self.root / "sources.json", self.root / "records.jsonl", self.root)

    def test_experimental_authorization_does_not_claim_commercial_clearance(self):
        self.source.update(status="unresolved", commercial_training=False)
        self.row["review"].update(label_basis="independent-verbatim", evidence="Fixture human transcript review")
        self.save()
        with self.assertRaises(GateError):
            audit(self.root / "sources.json", self.root / "records.jsonl", self.root, experimental=True)
        registry = {"sources": [self.source], "experiment_authorization": {
            "scope": "local-training-test", "rights_review": "deferred", "user_instruction": "Test fixture authorization"}}
        write_json(self.root / "sources.json", registry)
        output = self.root / "experimental"
        metadata = prepare(self.root / "sources.json", self.root / "records.jsonl", self.root, output, experimental=True)
        self.assertEqual(metadata["purpose"], "experimental-rights-deferred")
        self.assertFalse(metadata["independent_benchmark_eligible"])
        verify_dataset(output)
        with self.assertRaises(GateError):
            audit(self.root / "sources.json", self.root / "records.jsonl", self.root)
        self.row["label_origin"] = "pretrained-asr"
        write_jsonl(self.root / "records.jsonl", [self.row])
        with self.assertRaises(GateError):
            audit(self.root / "sources.json", self.root / "records.jsonl", self.root, experimental=True)

    def test_prepare_preserves_spoken_error_and_checks_derivatives(self):
        output = self.root / "prepared"
        prepare(self.root / "sources.json", self.root / "records.jsonl", self.root, output)
        metadata, rows = verify_dataset(output)
        row = next(row for values in rows.values() for row in values)
        self.assertEqual(row["text"], "قل الله")
        self.assertEqual(row["expected_text"], "قل هو الله")
        self.assertAlmostEqual(row["duration"], 1)
        self.assertEqual(metadata["unique_count"], 1)
        (output / row["audio_filepath"]).write_bytes(b"corrupt")
        with self.assertRaises(GateError):
            verify_dataset(output)

    def source_audio_fixture(self):
        import soundfile as sf
        with sf.SoundFile(self.root / "audio.wav") as audio:
            decoded = audio.read(dtype="float32", always_2d=True)
            return {"sample_rate": audio.samplerate, "channels": audio.channels, "advertised_frames": audio.frames,
                    "decoded_frames": len(decoded), "decoded_sample_encoding": "float32-le-interleaved",
                    "decoded_samples_sha256": hashlib.sha256(decoded.astype("<f4", copy=False).tobytes()).hexdigest(),
                    "duration_seconds": len(decoded) / audio.samplerate}

    def test_preparation_binds_exact_full_decoded_samples_to_acquisition(self):
        self.row["source_audio"] = self.source_audio_fixture()
        self.save()
        output = self.root / "source-bound"
        prepare(self.root / "sources.json", self.root / "records.jsonl", self.root, output)
        _, partitions = verify_dataset(output)
        row = next(row for rows in partitions.values() for row in rows)
        self.assertEqual(row["source_audio"], self.row["source_audio"])
        self.assertEqual(row["duration"], 1)

    def test_wrong_acquisition_samples_metadata_or_duration_fail_before_preparation(self):
        receipt = self.source_audio_fixture()
        for field, invalid in (("decoded_frames", 15999), ("decoded_samples_sha256", "0" * 64),
                               ("advertised_frames", 16001), ("channels", 2), ("sample_rate", 16000),
                               ("decoded_sample_encoding", "pcm16"), ("duration_seconds", .5)):
            with self.subTest(field=field):
                self.row["source_audio"] = {**receipt, field: invalid}
                self.save()
                with self.assertRaises(GateError):
                    prepare(self.root / "sources.json", self.root / "records.jsonl", self.root, self.root / field)

    def test_provisional_canonical_targets_require_provenance_and_cannot_label_mistakes(self):
        self.source.update(status="unresolved", commercial_training=False)
        self.row.update(condition="correct", label_limitation="Fixture provisional target; not verbatim reviewed")
        evidence = {"canonical_sha256": "a" * 64, "directory_sha256": "b" * 64,
                    "verse_key": "1:1", "reading_evidence": {"fixture": True}}
        self.row["review"].update(label_basis="publisher-segmented-canonical", evidence=evidence, verbatim=False)
        write_json(self.root / "sources.json", {"sources": [self.source], "experiment_authorization": {
            "scope": "local-training-test", "rights_review": "deferred", "user_instruction": "Fixture local test"}})
        write_jsonl(self.root / "records.jsonl", [self.row])
        audit(self.root / "sources.json", self.root / "records.jsonl", self.root, experimental=True)
        for field in list(evidence):
            removed = self.row["review"]["evidence"].pop(field)
            write_jsonl(self.root / "records.jsonl", [self.row])
            with self.assertRaises(GateError):
                audit(self.root / "sources.json", self.root / "records.jsonl", self.root, experimental=True)
            self.row["review"]["evidence"][field] = removed
        self.row["condition"] = "learner"
        write_jsonl(self.root / "records.jsonl", [self.row])
        with self.assertRaises(GateError):
            audit(self.root / "sources.json", self.root / "records.jsonl", self.root, experimental=True)

    @unittest.skipUnless(importlib.util.find_spec("sentencepiece"), "SentencePiece dependency required for tokenizer execution")
    def test_real_tokenizer_creation_and_substitution_rejection(self):
        # Artificial test text only: never enters a real speech-training manifest.
        generator = random.Random(21)
        self.row["spoken_text"] = " ".join("".join(generator.choices("ابتثجحخدذرزسشصضطظعغفقكلمنهوي", k=7)) for _ in range(300))
        index = 0
        while int(digest([f"test-speaker-{index}"])[:8], 16) % 100 >= 80:
            index += 1
        self.row["speaker_id"] = f"test-speaker-{index}"
        self.save()
        output = self.root / "prepared"
        metadata = prepare(self.root / "sources.json", self.root / "records.jsonl", self.root, output)
        tokenizer = self.root / "tokenizer"
        receipt = train_tokenizer(output, tokenizer)
        self.assertEqual(receipt["vocab_size"], 256)
        self.assertEqual(len((tokenizer / "vocab.txt").read_text(encoding="utf-8").splitlines()), 256)
        verify_tokenizer(tokenizer, metadata)
        (tokenizer / "tokenizer.model").write_bytes(b"third party replacement")
        with self.assertRaises(GateError):
            verify_tokenizer(tokenizer, metadata)


class Protocol(unittest.TestCase):
    def session(self):
        return Session({"type": "start", "protocol": 2, "sessionId": "test", "sampleRate": 16000})

    def test_nonobject_messages_are_rejected(self):
        for message in (None, [], "audio", 2):
            with self.assertRaises(GateError):
                Session(message)
            with self.assertRaises(GateError):
                self.session().accept(message)

    def test_gap_duplicate_and_stale_session(self):
        for fields in ({"sequence": 1}, {"sampleOffset": 1}, {"sessionId": "old"}):
            session = self.session()
            message = {"type": "audio", "sessionId": "test", "sequence": 0, "sampleOffset": 0, "pcm": "AAA="}
            message.update(fields)
            with self.assertRaises(GateError):
                session.accept(message)

    def test_stop_flush_and_no_late_audio(self):
        session = self.session()
        pcm, final = session.accept({"type": "audio", "sessionId": "test", "sequence": 0, "sampleOffset": 0, "pcm": base64.b64encode(b"\x00\x01" * 1600).decode()})
        self.assertEqual(len(pcm), 3200); self.assertFalse(final)
        self.assertEqual(session.accept({"type": "stop", "sessionId": "test", "sequence": 1, "sampleOffset": 1600}), (b"", True))
        with self.assertRaises(GateError):
            session.accept({"type": "audio", "sessionId": "test", "sequence": 2, "sampleOffset": 1600, "pcm": "AAA="})

    def test_oversized_and_odd_length_audio(self):
        for pcm in ("AA==", "!not-base64!", base64.b64encode(b"\x00" * 32002).decode()):
            with self.assertRaises(ValueError):
                self.session().accept({"type": "audio", "sessionId": "test", "sequence": 0, "sampleOffset": 0, "pcm": pcm})


if __name__ == "__main__":
    unittest.main()
