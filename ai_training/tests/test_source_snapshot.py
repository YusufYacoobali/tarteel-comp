import copy
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from ai_training.core import GateError, digest
from ai_training.training import TRAINING_SOURCE_FILES, code_fingerprint, snapshot_source, verify_source_snapshot


class SourceSnapshot(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.source = self.root / "fixture-source"
        self.source.mkdir()
        for name in TRAINING_SOURCE_FILES + ("__main__.py", "server.py"):
            (self.source / name).write_text("# Synthetic source fixture " + name + "\n", encoding="utf-8")
        (self.source / "configs").mkdir()
        for name in ("small", "large", "shared"):
            (self.source / "configs" / (name + ".json")).write_text('{"fixture": true}\n', encoding="utf-8")
        for name in ("requirements.txt", "requirements-cuda.txt", "requirements-linux.lock.txt", "NOTICE.md",
                     "APACHE-2.0.txt", "run-linux.sh", "setup-linux.sh", "bootstrap.sh"):
            (self.source / name).write_text("Synthetic source fixture\n", encoding="utf-8")
        self.run = self.root / "run"
        self.run.mkdir()
        self.patcher = patch("ai_training.training.ROOT", self.source)
        self.patcher.start()
        self.addCleanup(self.patcher.stop)

    def test_source_can_be_reconstructed_after_uncommitted_files_change(self):
        original = code_fingerprint()
        receipt = snapshot_source(self.run)
        self.assertEqual(verify_source_snapshot(self.run, receipt), original)
        (self.source / "metrics.py").write_text("# Later uncommitted change\n", encoding="utf-8")
        self.assertNotEqual(code_fingerprint(), original)
        self.assertEqual(verify_source_snapshot(self.run, receipt), original)
        restored = self.run / "source-snapshot" / "ai_training"
        with patch("ai_training.training.ROOT", restored):
            self.assertEqual(code_fingerprint(), original)
        self.assertIn("ai_training/configs/large.json", receipt["files"])
        self.assertIn("ai_training/requirements-linux.lock.txt", receipt["files"])

    def test_tampered_missing_or_extra_source_is_rejected(self):
        receipt = snapshot_source(self.run)
        source = self.run / "source-snapshot" / "ai_training" / "model.py"
        content = source.read_bytes()
        source.write_bytes(b"replacement model source")
        with self.assertRaises(GateError):
            verify_source_snapshot(self.run, receipt)
        source.write_bytes(content)
        extra = self.run / "source-snapshot" / "extra.py"
        extra.write_text("# Unrecorded source\n", encoding="utf-8")
        with self.assertRaises(GateError):
            verify_source_snapshot(self.run, receipt)
        extra.unlink()
        source.unlink()
        with self.assertRaises(GateError):
            verify_source_snapshot(self.run, receipt)

    def test_snapshot_is_immutable_and_receipt_cannot_escape_its_directory(self):
        receipt = snapshot_source(self.run)
        with self.assertRaises(GateError):
            snapshot_source(self.run)
        escaped = copy.deepcopy(receipt)
        escaped["directory"] = "../outside"
        escaped["snapshot_id"] = digest({key: value for key, value in escaped.items() if key != "snapshot_id"})
        with self.assertRaises(GateError):
            verify_source_snapshot(self.run, escaped)
        receipt["files"]["ai_training/core.py"] = "0" * 64
        with self.assertRaises(GateError):
            verify_source_snapshot(self.run, receipt)


if __name__ == "__main__":
    unittest.main()
