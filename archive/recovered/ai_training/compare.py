"""Compare the two planned learning rates on identical development evidence."""
import copy
from pathlib import Path
import random

from .artifacts import validate_checkpoint_receipt, validate_evaluation, validate_model_run
from .core import digest, read_json, require, write_json
from .data import verify_dataset
from .metrics import score_transcripts, wer_counts
from .provenance import verify_checkpoint
from .training import verify_source_snapshot


def paired_interval(rows, predictions_a, predictions_b):
    """Speaker-cluster bootstrap of WER(B)-WER(A), preserving paired recordings."""
    totals = {}
    for row in rows:
        a, words = wer_counts(row["text"], predictions_a[row["id"]])
        b, _ = wer_counts(row["text"], predictions_b[row["id"]])
        total = totals.setdefault(row["speaker_id"], [0, 0, 0])
        total[0] += a
        total[1] += b
        total[2] += words
    if len(totals) < 2:
        return None
    generator = random.Random(2026)
    values = [totals[key] for key in sorted(totals)]
    estimates = []
    for _ in range(1000):
        sample = generator.choices(values, k=len(values))
        words = sum(item[2] for item in sample)
        if words:
            estimates.append(sum(item[1] - item[0] for item in sample) / words)
    estimates.sort()
    return [estimates[int(.025 * len(estimates))], estimates[min(len(estimates) - 1, int(.975 * len(estimates)))]] if estimates else None


def compare(dataset, candidates, output):
    require(len(candidates) == 2, "Compare exactly the two planned learning-rate candidates")
    require(not Path(output).exists(), "Comparison evidence is immutable; choose a new output")
    metadata, partitions = verify_dataset(dataset)
    rows = partitions["dev"]
    require(rows and any(row["text"] for row in rows), "Nonempty development references required")
    common, results, reports = None, {}, {}
    for candidate in candidates:
        directory = Path(candidate["run"])
        report = read_json(candidate["evaluation"])
        require(report.get("split") == "dev", "Model selection must never use the locked test set")
        index = read_json(directory / "checkpoints.json")
        filenames = [name for name, receipt_id in index.items() if receipt_id == report.get("checkpoint_receipt")]
        require(len(filenames) == 1, "Evaluation checkpoint is not uniquely registered")
        _, run, receipt = verify_checkpoint(directory, filenames[0], dataset=metadata["dataset_id"])
        validate_model_run(run)
        validate_checkpoint_receipt(receipt, run)
        validate_evaluation(report, run, receipt)
        require(run.get("dataset_purpose", "commercial-cleared") == metadata.get("purpose", "commercial-cleared"),
                "Run dataset purpose disagrees with the actual dataset")
        require(run.get("dataset_purpose", "commercial-cleared") == metadata.get("purpose", "commercial-cleared"),
                "Run dataset purpose disagrees with the actual dataset")
        require(run["stage"] == "pilot", "Learning-rate selection requires a full-corpus pilot")
        environment = run.get("environment", {})
        dependencies = environment.get("dependencies", {})
        packages = ("torch", "torchaudio", "nemo_toolkit", "sentencepiece", "numpy", "scipy")
        require(isinstance(environment.get("python"), str) and environment["python"] and
                all(isinstance(dependencies.get(package), str) and dependencies[package] for package in packages),
                "Recorded Python and training dependency versions required")
        versions = {"python": environment["python"], "dependencies": {package: dependencies[package] for package in packages}}
        snapshot_verified = "source_snapshot" in run
        if snapshot_verified:
            require(verify_source_snapshot(directory, run["source_snapshot"]) == run["code_fingerprint"],
                    "Retained source snapshot does not match the recorded training code")
        rate = run["config"]["shared"]["learning_rate"]
        require(rate in (.0003, .001) and rate not in results, "Distinct planned learning rates required")
        configuration = copy.deepcopy(run["config"])
        del configuration["shared"]["learning_rate"]
        contract = {"config": configuration, "tokenizer": run["tokenizer_sha256"], "step": receipt["step"],
                    "code": run["code_fingerprint"], "initial_weights": run["initial_weights_sha256"],
                    "samples": run["sample_ids"], "purpose": run.get("dataset_purpose", "commercial-cleared"), "software": versions}
        require(common is None or contract == common,
                "Candidates must share architecture, seed, code, data, tokenizer, schedule, resource settings and checkpoint step")
        common = contract
        metrics = score_transcripts(rows, report["predictions"])
        require(metrics == report["metrics"], "Development metrics disagree with recorded predictions")
        require(metrics["overall"]["wer"] is not None, "Development WER is unavailable")
        results[rate] = {"learning_rate": rate, "run_id": run["run_id"], "checkpoint": receipt["checkpoint"],
                         "checkpoint_receipt": receipt["receipt_id"], "evaluation_id": report["report_id"], "metrics": metrics}
        results[rate]["source_snapshot_verified"] = snapshot_verified
        reports[rate] = report
    rates = sorted(results)
    errors = [results[rate]["metrics"]["overall"]["errors"] for rate in rates]
    best = rates[errors.index(min(errors))] if errors[0] != errors[1] else None
    result = {"schema_version": 1, "dataset_id": metadata["dataset_id"], "split": "dev",
              "dataset_purpose": metadata.get("purpose", "commercial-cleared"),
              "candidates": [results[rate] for rate in rates], "lower_observed_wer_learning_rate": best,
              "software": common["software"],
              "wer_difference_1e3_minus_3e4": results[.001]["metrics"]["overall"]["wer"] - results[.0003]["metrics"]["overall"]["wer"],
              "paired_speaker_bootstrap_95_percent": paired_interval(rows, reports[.0003]["predictions"], reports[.001]["predictions"]),
              "release_approved": False,
              "limitations": ["Development selection only; not an independent accuracy claim",
                              "Lower observed WER alone does not establish a statistically reliable advantage",
                              "Legacy runs without a retained source snapshot have fingerprint-only source evidence",
                              "Publisher-derived targets remain provisional unless independently reviewed"]}
    result["comparison_id"] = digest(result)
    write_json(output, result)
    return result


if __name__ == "__main__":
    import argparse
    import json
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dataset", required=True)
    parser.add_argument("--candidate", nargs=2, action="append", required=True, metavar=("RUN", "DEV_REPORT"))
    parser.add_argument("--output", required=True)
    args = parser.parse_args()
    print(json.dumps(compare(args.dataset, [{"run": run, "evaluation": report} for run, report in args.candidate], args.output), indent=2))
