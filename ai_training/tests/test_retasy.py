import json
import unittest

from ai_training.retasy import label_basis


class HumanLabels(unittest.TestCase):
    def row(self, labels=("correct", "correct", "correct"), annotators=(1, 2, 3)):
        metadata = {f"label_{i}": label for i, label in enumerate(labels)}
        metadata.update({f"annotator{i}_id": value for i, value in enumerate(annotators)})
        return {"final_label": "correct", "golden": False, "annotation_metadata": json.dumps(metadata)}

    def test_unanimous_independent_humans(self):
        self.assertEqual(label_basis(self.row()), "publisher-unanimous-human-correct")
        self.assertIsNone(label_basis(self.row(annotators=(1, 1, 2))))
        self.assertIsNone(label_basis(self.row(labels=("correct", "incorrect", "correct"))))

    def test_mistakes_never_inherit_expected_verse(self):
        row = self.row()
        row.update(final_label="incorrect", golden=True, Aya="Intended target")
        self.assertIsNone(label_basis(row))
        row["final_label"] = "correct"
        self.assertEqual(label_basis(row), "publisher-expert-correct")

    def test_malformed_evidence(self):
        for evidence in ("[1,2,3]", "not json", None):
            row = self.row()
            row["annotation_metadata"] = evidence
            self.assertIsNone(label_basis(row))
