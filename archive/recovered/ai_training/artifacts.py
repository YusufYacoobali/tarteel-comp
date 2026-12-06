"""Evaluation and portable export of verified project checkpoints only."""
from pathlib import Path
import shutil
import time

from .core import digest, gpu_lease, inside, model_identity, read_json, require, sha256, write_json
from .data import verify_dataset, verify_tokenizer
from .metrics import score_transcripts
from .model import construct
from .provenance import validate_run, verify_checkpoint
from .training import predict


def validate_model_run(run):
    validate_run(run)
    architecture = run["config"]["architecture"]
    require(run["architecture"] == architecture["name"] and run["role"] == architecture["role"], "Run architecture/role disagrees with configuration")
    require((run["architecture"] == "small" and run["stage"] in ("overfit", "pilot")) or
            (run["architecture"] == "large" and run["stage"] in ("feasibility", "pilot", "production")), "Run stage is incompatible with architecture")
    require(model_identity(run["config"], run["tokenizer_sha256"]) == run["model_identity"], "Model identity mismatch")


def validate_checkpoint_receipt(receipt, run):
    require(receipt.get("receipt_id") == digest({key: value for key, value in receipt.items() if key != "receipt_id"}), "Checkpoint receipt changed")
    require(receipt.get("run_id") == run["run_id"], "Checkpoint receipt belongs to another run")
    checksum = receipt.get("sha256")
    require(isinstance(checksum, str) and len(checksum) == 64 and all(char in "0123456789abcdef" for char in checksum), "Invalid checkpoint checksum")
    require(isinstance(receipt.get("checkpoint"), str) and bool(receipt["checkpoint"]), "Missing checkpoint filename")
    require(isinstance(receipt.get("step"), int) and not isinstance(receipt["step"], bool) and receipt["step"] >= 0, "Invalid checkpoint step")


def validate_evaluation(report, run, receipt):
    require(report.get("report_id") == digest({key: value for key, value in report.items() if key != "report_id"}), "Evaluation receipt changed")
    require(report.get("run_id") == run["run_id"] and report.get("checkpoint_receipt") == receipt["receipt_id"], "Evaluation must match the exact checkpoint")
    require(report.get("dataset_id") == run["dataset_id"], "Evaluation dataset does not match training dataset")
    require(report.get("split") in ("dev", "test"), "Invalid evaluation split")
    require(report.get("release_approved") is False, "This experimental export cannot claim release approval")


def tokenizer_metadata(run):
    return {"dataset_id": run["dataset_id"], "normalization": run["config"]["shared"]["normalization"]}


def load_checkpoint(run_dir, filename, tokenizer, device="cuda"):
    path, run, receipt = verify_checkpoint(run_dir, filename)
    token_receipt = read_json(Path(tokenizer) / "provenance.json")
    require(sha256(Path(tokenizer) / "tokenizer.model") == run["tokenizer_sha256"] == token_receipt["model_sha256"], "Wrong tokenizer")
    require(model_identity(run["config"], run["tokenizer_sha256"]) == run["model_identity"], "Model identity mismatch")
    import torch
    model = construct(run["config"], Path(tokenizer).resolve(), augment=False)
    payload = torch.load(path, map_location="cpu", weights_only=True)
    require(payload["run_id"] == run["run_id"], "Checkpoint payload mismatch")
    model.load_state_dict(payload["state_dict"], strict=True)
    return model.to(device).eval(), run, receipt


def evaluate(run_dir, filename, dataset, tokenizer, split, output, workspace):
    require(split in ("dev", "test"), "Only dev/test evaluation is supported")
    metadata, partitions = verify_dataset(dataset)
    verify_tokenizer(tokenizer, metadata)
    _, run, receipt = verify_checkpoint(run_dir, filename, dataset=metadata["dataset_id"])
    require(partitions[split], f"Empty {split} partition")
    output = Path(output)
    require(not output.exists(), "Do not overwrite evaluation evidence")
    # Test evaluation is once per frozen candidate. No test metrics select checkpoints.
    lock = Path(run_dir) / "test-evaluation.json"
    if split == "test":
        require(metadata.get("purpose", "commercial-cleared") == "commercial-cleared", "Experimental data cannot establish a locked release benchmark")
        require(not lock.exists(), "Locked test was already evaluated for this run")
        require(run["architecture"] == "large" and run["stage"] == "production", "Locked test is reserved for a frozen Large production candidate")
    with gpu_lease(workspace):
        model, _, _ = load_checkpoint(run_dir, filename, tokenizer)
        started = time.monotonic()
        predictions = predict(model, Path(dataset), partitions[split])
        report = {"run_id": run["run_id"], "checkpoint_receipt": receipt["receipt_id"], "dataset_id": metadata["dataset_id"],
                  "split": split, "predictions": predictions, "metrics": score_transcripts(partitions[split], predictions),
                  "elapsed_seconds": time.monotonic() - started, "correction_validated": False, "streaming_validated": False,
                  "release_approved": False, "limitations": ["Lexical ASR evaluation only", "No calibrated mistake detector", "Physical-device and streaming validation outstanding"]}
        report["report_id"] = digest(report)
        write_json(output, report)
        if split == "test":
            write_json(lock, {"report_id": report["report_id"], "checkpoint_receipt": receipt["receipt_id"]})
        return report


def export_bundle(run_dir, filename, tokenizer, evaluation, output):
    path, run, receipt = verify_checkpoint(run_dir, filename)
    metadata, _ = verify_dataset(run["dataset_path"])
    require(metadata["dataset_id"] == run["dataset_id"], "Training dataset changed since this run")
    verify_tokenizer(tokenizer, metadata)
    report = read_json(evaluation)
    require(report["report_id"] == digest({k: v for k, v in report.items() if k != "report_id"}), "Evaluation receipt changed")
    require(report["run_id"] == run["run_id"] and report["checkpoint_receipt"] == receipt["receipt_id"], "Evaluation must match the exact checkpoint")
    require(sha256(Path(tokenizer) / "tokenizer.model") == run["tokenizer_sha256"], "Tokenizer changed")
    output = Path(output)
    require(not output.exists(), "Export already exists; use a new version")
    import torch
    payload = torch.load(path, map_location="cpu", weights_only=True)
    require(payload["run_id"] == run["run_id"], "Checkpoint payload mismatch")
    output.mkdir(parents=True)
    torch.save({"run_id": run["run_id"], "state_dict": payload["state_dict"]}, output / "weights.pt")
    write_json(output / "run.json", run)
    write_json(output / "evaluation.json", report)
    write_json(output / "checkpoint-receipt.json", receipt)
    sources = read_json(Path(run["dataset_path"]) / "sources.json")["sources"]
    write_json(output / "data-attribution.json", [{key: source.get(key) for key in ("id", "owner", "license", "url", "attribution", "status", "commercial_training")} for source in sources])
    for name in ("tokenizer.model", "tokenizer.vocab", "vocab.txt", "provenance.json"):
        shutil.copyfile(Path(tokenizer) / name, output / name)
    from .core import ROOT
    for name in ("NOTICE.md", "APACHE-2.0.txt"):
        shutil.copyfile(ROOT / name, output / name)
    files = {path.name: sha256(path) for path in output.iterdir() if path.is_file()}
    manifest = {"schema_version": 1, "model_version": receipt["sha256"][:16], "run_id": run["run_id"], "role": run["role"],
                "experimental": True, "dataset_purpose": metadata.get("purpose", "commercial-cleared"),
                "correction_available": False, "production_approved": False, "files": files}
    manifest["bundle_id"] = digest(manifest)
    write_json(output / "bundle.json", manifest)
    return manifest


def load_bundle(directory, device="cuda"):
    directory = Path(directory)
    manifest = read_json(directory / "bundle.json")
    require(manifest["bundle_id"] == digest({k: v for k, v in manifest.items() if k != "bundle_id"}), "Bundle manifest changed")
    required = {"weights.pt", "run.json", "evaluation.json", "checkpoint-receipt.json", "data-attribution.json", "tokenizer.model", "tokenizer.vocab", "vocab.txt", "provenance.json", "NOTICE.md", "APACHE-2.0.txt"}
    require(set(manifest["files"]) == required, "Bundle inventory invalid")
    for name, checksum in manifest["files"].items():
        require(sha256(inside(directory, name)) == checksum, f"Bundle file changed: {name}")
    run = read_json(directory / "run.json")
    validate_run(run)
    require(run["run_id"] == manifest["run_id"], "Bundle run mismatch")
    require(sha256(directory / "tokenizer.model") == run["tokenizer_sha256"], "Bundle tokenizer mismatch")
    require(model_identity(run["config"], run["tokenizer_sha256"]) == run["model_identity"], "Bundle architecture identity mismatch")
    report = read_json(directory / "evaluation.json")
    receipt = read_json(directory / "checkpoint-receipt.json")
    require(report["report_id"] == digest({k: v for k, v in report.items() if k != "report_id"}), "Bundle evaluation receipt changed")
    require(report["run_id"] == run["run_id"] and report["checkpoint_receipt"] == receipt["receipt_id"], "Bundle evaluation belongs to different weights")
    import torch
    model = construct(run["config"], directory.resolve(), augment=False)
    payload = torch.load(directory / "weights.pt", weights_only=True, map_location="cpu")
    require(payload["run_id"] == run["run_id"], "Weights belong to another run")
    model.load_state_dict(payload["state_dict"], strict=True)
    return model.to(device).eval(), manifest
