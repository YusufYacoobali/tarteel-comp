"""Content-addressed receipts; these detect accidental substitution, not a malicious owner."""
from pathlib import Path

from . import PROJECT
from .core import digest, finite_number, read_json, require, sha256, write_json, inside


def validate_run(run, expected_model=None, expected_dataset=None, expected_stage=None):
    require(run.get("project") == PROJECT and run.get("initialization") == "random", "Not a project scratch run")
    require(run.get("external_weights") == [] and run.get("parent_run") is None, "Transferred/pretrained weights prohibited")
    require(isinstance(run.get("initial_weights_sha256"), str) and len(run["initial_weights_sha256"]) == 64, "Missing initial weight fingerprint")
    require(run.get("run_id") == digest({k: v for k, v in run.items() if k != "run_id"}), "Run receipt changed")
    if expected_model is not None:
        require(run["model_identity"] == expected_model, "Architecture/tokenizer mismatch: no Small-to-Large transfer")
    if expected_dataset is not None:
        require(run["dataset_id"] == expected_dataset, "Dataset mismatch; resume cannot change the dataset")
    if expected_stage is not None:
        require(run["stage"] == expected_stage, "Stage mismatch; debug weights cannot start production")


def register_checkpoint(run_dir, filename, step, parent_receipt=None):
    run_dir = Path(run_dir)
    run = read_json(run_dir / "run.json")
    validate_run(run)
    checkpoint = inside(run_dir, filename)
    index_path = run_dir / "checkpoints.json"
    index = read_json(index_path) if index_path.exists() else {}
    require(filename not in index, "Registered checkpoints are immutable")
    require(parent_receipt is None or parent_receipt in index.values(), "Checkpoint parent is not registered in this run")
    receipt = {"run_id": run["run_id"], "checkpoint": filename, "sha256": sha256(checkpoint), "step": step,
               "parent_receipt": parent_receipt}
    receipt["receipt_id"] = digest(receipt)
    write_json(checkpoint.with_suffix(".receipt.json"), receipt)
    index[filename] = receipt["receipt_id"]
    write_json(index_path, index)
    return receipt


def verify_checkpoint(run_dir, filename, *, model=None, dataset=None, stage=None):
    run_dir = Path(run_dir)
    run = read_json(run_dir / "run.json")
    validate_run(run, model, dataset, stage)
    path = inside(run_dir, filename)
    receipt = read_json(path.with_suffix(".receipt.json"))
    require(receipt["receipt_id"] == digest({k: v for k, v in receipt.items() if k != "receipt_id"}), "Checkpoint receipt changed")
    require(read_json(run_dir / "checkpoints.json").get(filename) == receipt["receipt_id"], "Checkpoint was not registered by this run")
    require(receipt["run_id"] == run["run_id"] and receipt["checkpoint"] == filename, "Checkpoint belongs to another run")
    require(sha256(path) == receipt["sha256"], "Checkpoint bytes changed")
    return path, run, receipt


def stage_gate(stage, size, dataset_id, prerequisites, tokenizer_hash=None):
    require(stage in ("overfit", "pilot", "feasibility", "production"), "Unknown training stage")
    require((size == "small" and stage in ("overfit", "pilot")) or (size == "large" and stage in ("feasibility", "production")), "Small is development only; Large is the production candidate")
    needed = {"overfit": [], "pilot": [("small", "overfit")],
              "feasibility": [("small", "pilot")], "production": [("small", "pilot"), ("large", "feasibility")]}[stage]
    passed = set()
    for directory in prerequisites:
        directory = Path(directory)
        report = read_json(directory / "result.json")
        require(report.get("result_id") == digest({k: v for k, v in report.items() if k != "result_id"}), "Stage report changed")
        _, run, receipt = verify_checkpoint(directory, report["checkpoint"], dataset=dataset_id)
        if tokenizer_hash is not None:
            require(run.get("tokenizer_sha256") == tokenizer_hash, "Prerequisites must use the identical tokenizer")
        require(report["run_id"] == run["run_id"] and report["checkpoint_receipt"] == receipt["receipt_id"], "Stage evidence does not match checkpoint")
        require(report["passed"] is True, "Prerequisite did not pass")
        require(report.get("resume_verified") is True and report.get("steps_this_session", 0) > 0, "A resumed optimizer step must be verified")
        score = report["evaluation"]["overall"]["wer"]
        require(finite_number(score), "Missing measured prerequisite WER")
        if run["stage"] in ("overfit", "feasibility"):
            require(score <= .02, "Tiny learning proof failed")
        else:
            require(finite_number(report.get("initial_dev_wer")) and score < report["initial_dev_wer"], "No measured unseen-speaker improvement")
        passed.add((run["architecture"], run["stage"]))
    require(set(needed) <= passed, f"Missing completed prerequisite runs: {sorted(set(needed) - passed)}")
