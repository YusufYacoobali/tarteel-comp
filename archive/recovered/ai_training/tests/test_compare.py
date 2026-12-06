"""CPU evidence fixtures only; never model weights or accuracy evidence."""
import copy
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from ai_training import PROJECT
from ai_training.compare import compare, paired_interval
from ai_training.core import GateError, digest, load_config, model_identity, read_json, write_json
from ai_training.metrics import score_transcripts
from ai_training.provenance import register_checkpoint
from ai_training.training import code_fingerprint, snapshot_source


class DevelopmentComparison(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.metadata = {"dataset_id": "synthetic-fixture", "purpose": "experimental-rights-deferred"}
        self.rows = [{"id": str(i), "text": "الحمد لله", "speaker_id": f"speaker-{i}", "condition": "correct"} for i in range(3)]
        self.patcher = patch("ai_training.compare.verify_dataset", return_value=(self.metadata, {"dev": self.rows}))
        self.patcher.start()
        self.addCleanup(self.patcher.stop)
        self.output = self.root / "comparison.json"

    def candidate(self, rate, predictions, *, step=100, config=None, stage="pilot", code="fixture-code", environment=None, snapshot=False):
        config = copy.deepcopy(config or load_config("small"))
        config["shared"]["learning_rate"] = rate
        directory = self.root / str(rate)
        directory.mkdir()
        run = {"project": PROJECT, "initialization": "random", "external_weights": [], "parent_run": None,
               "initial_weights_sha256": "a" * 64, "architecture": config["architecture"]["name"],
               "role": config["architecture"]["role"], "stage": stage, "config": config,
               "dataset_id": self.metadata["dataset_id"], "tokenizer_sha256": "b" * 64,
               "dataset_purpose": "experimental-rights-deferred", "code_fingerprint": code, "sample_ids": ["fixture-train"],
               "environment": environment or {"python": "fixture-python", "dependencies": {name: "fixture-version" for name in
                    ("torch", "torchaudio", "nemo_toolkit", "sentencepiece", "numpy", "scipy")}},
               "model_identity": model_identity(config, "b" * 64)}
        if snapshot:
            run["source_snapshot"] = snapshot_source(directory)
        run["run_id"] = digest(run)
        write_json(directory / "run.json", run)
        (directory / "fixture.pt").write_bytes(b"Synthetic checkpoint byte fixture; not model weights")
        receipt = register_checkpoint(directory, "fixture.pt", step)
        report = {"run_id": run["run_id"], "checkpoint_receipt": receipt["receipt_id"], "dataset_id": self.metadata["dataset_id"],
                  "split": "dev", "predictions": predictions, "metrics": score_transcripts(self.rows, predictions), "release_approved": False}
        report["report_id"] = digest(report)
        path = directory / "evaluation.json"
        write_json(path, report)
        return {"run": str(directory), "evaluation": str(path)}

    def fixtures(self):
        return self.candidate(.0003, {row["id"]: "الحمد" for row in self.rows}), self.candidate(.001, {row["id"]: row["text"] for row in self.rows})

    def rewrite_report(self, candidate, change):
        path = Path(candidate["evaluation"])
        report = read_json(path)
        change(report)
        report["report_id"] = digest({key: value for key, value in report.items() if key != "report_id"})
        write_json(path, report)

    def test_paired_comparison_and_immutable_output(self):
        candidates = self.fixtures()
        report = compare("fixture-dataset", candidates, self.output)
        self.assertEqual(report["lower_observed_wer_learning_rate"], .001)
        self.assertEqual(report["wer_difference_1e3_minus_3e4"], -.5)
        self.assertEqual(report["paired_speaker_bootstrap_95_percent"], [-.5, -.5])
        self.assertFalse(report["release_approved"])
        self.assertEqual(read_json(self.output), report)
        with self.assertRaisesRegex(GateError, "immutable"):
            compare("fixture-dataset", candidates, self.output)

    def test_locked_test_cannot_select_a_model(self):
        candidates = self.fixtures()
        self.rewrite_report(candidates[1], lambda report: report.update(split="test"))
        with self.assertRaisesRegex(GateError, "locked test"):
            compare("fixture-dataset", candidates, self.output)

    def test_rehashed_incorrect_metrics_or_missing_predictions_fail(self):
        candidates = self.fixtures()
        self.rewrite_report(candidates[1], lambda report: report["metrics"]["overall"].update(errors=1))
        with self.assertRaisesRegex(GateError, "metrics disagree"):
            compare("fixture-dataset", candidates, self.output)
        self.rewrite_report(candidates[1], lambda report: report["predictions"].pop("0"))
        with self.assertRaisesRegex(GateError, "every evaluation sample"):
            compare("fixture-dataset", candidates, self.output)

    def test_checkpoint_step_and_training_code_must_match(self):
        first = self.candidate(.0003, {row["id"]: "الحمد" for row in self.rows})
        second = self.candidate(.001, {row["id"]: row["text"] for row in self.rows}, step=200)
        with self.assertRaisesRegex(GateError, "Candidates must share"):
            compare("fixture-dataset", [first, second], self.output)
        # Rebuild with matched steps but different source.
        other = self.root / "other"
        other.mkdir()
        with patch.object(self, "root", other):
            second = self.candidate(.001, {row["id"]: row["text"] for row in self.rows}, code="different-source")
        with self.assertRaisesRegex(GateError, "Candidates must share"):
            compare("fixture-dataset", [first, second], self.output)

    def test_resource_or_architecture_changes_cannot_masquerade_as_lr_comparison(self):
        first = self.candidate(.0003, {row["id"]: "الحمد" for row in self.rows})
        config = load_config("small", microbatch=8)
        second = self.candidate(.001, {row["id"]: row["text"] for row in self.rows}, config=config)
        with self.assertRaisesRegex(GateError, "Candidates must share"):
            compare("fixture-dataset", [first, second], self.output)
        other = self.root / "large"
        other.mkdir()
        with patch.object(self, "root", other):
            second = self.candidate(.001, {row["id"]: row["text"] for row in self.rows}, config=load_config("large"))
        with self.assertRaisesRegex(GateError, "Candidates must share"):
            compare("fixture-dataset", [first, second], self.output)

    def test_overfit_memorisation_is_not_learning_rate_selection(self):
        first = self.candidate(.0003, {row["id"]: "الحمد" for row in self.rows}, stage="overfit")
        second = self.candidate(.001, {row["id"]: row["text"] for row in self.rows})
        with self.assertRaisesRegex(GateError, "full-corpus pilot"):
            compare("fixture-dataset", [first, second], self.output)

    def test_different_software_versions_are_not_a_matched_comparison(self):
        first = self.candidate(.0003, {row["id"]: "الحمد" for row in self.rows})
        environment = read_json(Path(first["run"]) / "run.json")["environment"]
        environment["dependencies"]["torch"] = "changed-version"
        second = self.candidate(.001, {row["id"]: row["text"] for row in self.rows}, environment=environment)
        with self.assertRaisesRegex(GateError, "Candidates must share"):
            compare("fixture-dataset", [first, second], self.output)

    def test_retained_snapshot_is_verified_and_legacy_evidence_is_qualified(self):
        code = code_fingerprint()
        first = self.candidate(.0003, {row["id"]: "الحمد" for row in self.rows}, code=code)
        second = self.candidate(.001, {row["id"]: row["text"] for row in self.rows}, code=code, snapshot=True)
        report = compare("fixture-dataset", [first, second], self.output)
        self.assertEqual([item["source_snapshot_verified"] for item in report["candidates"]], [False, True])
        source = Path(second["run"]) / "source-snapshot/ai_training/model.py"
        source.write_bytes(b"Tampered retained source")
        with self.assertRaisesRegex(GateError, "source snapshot changed"):
            compare("fixture-dataset", [first, second], self.root / "tampered.json")

    def test_tie_and_one_speaker_uncertainty(self):
        predictions = {row["id"]: row["text"] for row in self.rows}
        candidates = [self.candidate(rate, predictions) for rate in (.0003, .001)]
        self.assertIsNone(compare("fixture-dataset", candidates, self.output)["lower_observed_wer_learning_rate"])
        rows = [{**row, "speaker_id": "same-speaker"} for row in self.rows]
        self.assertIsNone(paired_interval(rows, predictions, predictions))


if __name__ == "__main__":
    unittest.main()
