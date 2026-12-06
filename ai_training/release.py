"""Release evidence gates. Missing measurements never count as passing."""
from .core import finite_number


TARGETS = {
    "correct_wer": ("max", .05), "learner_wer": ("max", .10),
    "correction_precision": ("min", .99), "correction_recall": ("min", .90),
    "false_corrections_per_hour": ("max", 1.0), "stable_word_p95_seconds": ("max", 1.5),
    "verdict_p95_seconds": ("max", 2.0), "unseen_speakers": ("min", 50),
    "correct_recitation_hours": ("min", 10), "annotated_mistakes": ("min", 1000),
}


def release_gate(evidence):
    failures = []
    if evidence.get("architecture") != "large" or evidence.get("stage") != "production":
        failures.append("Only a Large production run is eligible")
    for metric, (direction, target) in TARGETS.items():
        value = evidence.get(metric)
        if not finite_number(value) or value < 0 or (value > target if direction == "max" else value < target) or (metric in ("correction_precision", "correction_recall") and value > 1):
            failures.append(f"{metric}: missing or outside target {direction} {target}")
    for flag in ("rights_verified", "speaker_disjoint", "gold_annotations_reviewed", "calibration_dev_only", "locked_test", "streaming_verified", "android_verified", "ios_verified"):
        if evidence.get(flag) is not True:
            failures.append(f"{flag}: evidence required")
    if evidence.get("surah_coverage") != list(range(1, 115)):
        failures.append("All 114 surahs require coverage evidence for whole-Quran claims")
    coverage = evidence.get("uncertainty_coverage")
    if not evidence.get("speaker_confidence_intervals") or not finite_number(coverage) or not 0 <= coverage <= 1:
        failures.append("Speaker confidence intervals and uncertainty coverage required")
    return {"eligible": not failures, "failures": failures, "note": "Eligibility is an evidence checklist, not an automatic deployment or an accuracy guarantee."}
