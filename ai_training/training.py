"""Single-GPU scratch training. All sizes share this runner and checkpoint format."""
import importlib.metadata
import json
import math
from pathlib import Path
import platform
import random
import shutil
import subprocess
import time

from . import PROJECT
from .core import ROOT, ctc_required_frames, digest, gpu_lease, inside, model_identity, read_json, require, sha256, write_json
from .data import verify_dataset, verify_tokenizer
from .metrics import score_transcripts
from .model import construct, decode, weights_fingerprint
from .provenance import register_checkpoint, stage_gate, verify_checkpoint


def runtime_status(workspace):
    workspace = Path(workspace).resolve()
    probe = workspace
    while not probe.exists():
        probe = probe.parent
    versions = {}
    for package in ("torch", "torchaudio", "nemo_toolkit", "sentencepiece", "numpy", "scipy"):
        try:
            versions[package] = importlib.metadata.version(package)
        except importlib.metadata.PackageNotFoundError:
            versions[package] = None
    try:
        gpu = subprocess.run(["nvidia-smi", "--query-gpu=name,memory.total,driver_version", "--format=csv,noheader"], capture_output=True, text=True, timeout=10).stdout.strip()
    except (OSError, subprocess.TimeoutExpired):
        gpu = "unavailable"
    return {"system": platform.system(), "python": platform.python_version(), "free_gib": shutil.disk_usage(probe).free / 1024 ** 3,
            "gpu": gpu, "dependencies": versions, "approved_sources": sum(source.get("status") == "approved" for source in read_json(ROOT / "sources.json")["sources"])}


def load_sample(dataset, row, tokenizer, device):
    import numpy as np
    import torch
    import wave
    with wave.open(str(inside(dataset, row["audio_filepath"])), "rb") as audio:
        require(audio.getframerate() == 16000 and audio.getnchannels() == 1 and audio.getsampwidth() == 2, "Prepared audio format changed")
        samples = np.frombuffer(audio.readframes(audio.getnframes()), dtype="<i2").astype("float32") / 32768
    tokens = tokenizer.text_to_ids(row["text"])
    require(0 not in tokens, f"Unknown token in {row['id']}")
    return (torch.tensor(samples, device=device).unsqueeze(0), torch.tensor([len(samples)], device=device),
            torch.tensor([tokens], device=device, dtype=torch.long), torch.tensor([len(tokens)], device=device), tokens)


def predict(model, dataset, rows, device="cuda"):
    import torch
    training = model.training
    model.eval()
    predictions = {}
    try:
        with torch.inference_mode():
            for row in rows:
                signal, lengths, _, _, _ = load_sample(dataset, row, model.tokenizer, device)
                output, output_lengths, _ = model(input_signal=signal, input_signal_length=lengths)
                predictions[row["id"]] = decode(output, output_lengths, model.tokenizer)[0]
    finally:
        model.train(training)
    return predictions


TRAINING_SOURCE_FILES = ("__init__.py", "core.py", "data.py", "model.py", "metrics.py", "provenance.py", "training.py")


def code_fingerprint():
    # Resume pins the actual runner dependency chain. Separate importers and
    # serving code may develop while a long training run continues.
    return digest({name: sha256(ROOT / name) for name in TRAINING_SOURCE_FILES})


def project_source_fingerprint():
    # The broader source snapshot remains recorded for experiment traceability.
    return digest({path.name: sha256(path) for path in sorted(ROOT.glob("*.py"))})


def snapshot_source(run_dir):
    """Retain the actual uncommitted source, rather than pretending HEAD contains it."""
    destination = Path(run_dir) / "source-snapshot"
    require(not destination.exists(), "Run source snapshot is immutable")
    paths = list(ROOT.glob("*.py")) + list((ROOT / "configs").glob("*.json"))
    paths += [ROOT / name for name in ("requirements.txt", "requirements-cuda.txt", "requirements-linux.lock.txt",
                                      "NOTICE.md", "APACHE-2.0.txt", "run-linux.sh", "setup-linux.sh", "bootstrap.sh")]
    require(all(path.is_file() for path in paths), "Required source/configuration files are missing")
    files = {}
    for source in sorted(paths):
        name = "ai_training/" + source.relative_to(ROOT).as_posix()
        target = inside(destination, name)
        target.parent.mkdir(parents=True, exist_ok=True)
        content = source.read_bytes()
        target.write_bytes(content)
        files[name] = sha256(target)
    receipt = {"schema_version": 1, "directory": "source-snapshot", "files": files}
    receipt["snapshot_id"] = digest(receipt)
    require(code_fingerprint() == digest({name: files["ai_training/" + name] for name in TRAINING_SOURCE_FILES}),
            "Training source changed while its snapshot was being captured")
    return receipt


def verify_source_snapshot(run_dir, snapshot):
    require(snapshot.get("snapshot_id") == digest({key: value for key, value in snapshot.items() if key != "snapshot_id"}),
            "Source snapshot receipt changed")
    require(snapshot.get("directory") == "source-snapshot" and isinstance(snapshot.get("files"), dict), "Invalid source snapshot inventory")
    require({"ai_training/" + name for name in TRAINING_SOURCE_FILES} <= set(snapshot["files"]), "Training dependencies missing from source snapshot")
    directory = inside(run_dir, snapshot["directory"])
    actual = {path.relative_to(directory).as_posix() for path in directory.rglob("*") if path.is_file()}
    require(actual == set(snapshot["files"]), "Source snapshot files missing or unexpected")
    for name, checksum in snapshot["files"].items():
        require(sha256(inside(directory, name)) == checksum, f"Run source snapshot changed: {name}")
    return digest({name: snapshot["files"]["ai_training/" + name] for name in TRAINING_SOURCE_FILES})


def train(config, dataset, tokenizer, workspace, name, stage, prerequisites=(), resume=None):
    dataset, tokenizer, workspace = map(lambda path: Path(path).resolve(), (dataset, tokenizer, workspace))
    require(name and all(char.isalnum() or char in "-_" for char in name), "Use a simple run name")
    metadata, partitions = verify_dataset(dataset)
    token_receipt = verify_tokenizer(tokenizer, metadata)
    size, shared = config["architecture"]["name"], config["shared"]
    require(stage != "production" or metadata.get("purpose", "commercial-cleared") == "commercial-cleared", "Experimental data is for local tests; production requires completed rights review")
    stage_gate(stage, size, metadata["dataset_id"], prerequisites, token_receipt["model_sha256"])
    rows = sorted(partitions["train"], key=lambda row: row["id"])
    # No silent length filtering: prepare an explicitly reviewed dataset version instead.
    require(all(row["duration"] <= shared["max_duration"] for row in rows + partitions["dev"]), "A train/dev clip exceeds max_duration; supply correctly labelled segments")
    if stage in ("overfit", "feasibility"):
        require(len(rows) >= 20, "Learning proof needs at least 20 cleared, verified training clips")
        rows = rows[:50]
        validation = rows
    else:
        require(metadata["hours"]["train"] >= 10, "Pilot/production requires at least 10 hours of cleared training audio")
        validation = partitions["dev"]
        require(len({row["speaker_id"] for row in validation}) >= 3, "Generalisation requires at least three unseen development speakers")
    require(any(row["text"] for row in validation), "Evaluation requires spoken reference words, not only silence")
    status = runtime_status(workspace)
    require(status["system"] == "Linux", "Training requires the isolated WSL2/Linux environment; see ai_training/README.md")
    require(status["free_gib"] >= shared["minimum_free_gib"], f"Keep at least {shared['minimum_free_gib']} GiB free for this run")
    require(all(status["dependencies"].values()), "Install the pinned training environment first")
    identity = model_identity(config, token_receipt["model_sha256"])
    run_dir = workspace / "runs" / name
    if resume:
        path, run, resume_receipt = verify_checkpoint(run_dir, resume, model=identity, dataset=metadata["dataset_id"], stage=stage)
        require(run["config"] == config and run["code_fingerprint"] == code_fingerprint(), "Resume requires unchanged config/code; no silent experiment changes")
        if "source_snapshot" in run:
            require(verify_source_snapshot(run_dir, run["source_snapshot"]) == run["code_fingerprint"], "Saved source does not match the training fingerprint")
    else:
        require(not run_dir.exists(), "Run already exists: explicitly resume a registered checkpoint or choose a new name")

    import torch
    from torch.utils.tensorboard import SummaryWriter
    require(torch.cuda.is_available() and torch.cuda.device_count() == 1, "Exactly one local CUDA GPU is required")
    require(torch.cuda.is_bf16_supported(), "This configuration requires BF16-capable CUDA; inspect driver/runtime")
    with gpu_lease(workspace):
        model = construct(config, tokenizer, augment=stage not in ("overfit", "feasibility"))
        initial = weights_fingerprint(model)
        count = sum(parameter.numel() for parameter in model.parameters())
        checkpoints_to_write = math.ceil(shared["max_steps"] / shared["checkpoint_every"])
        estimated_checkpoint_bytes = count * 12 * 1.2
        require(shutil.disk_usage(workspace).free >= checkpoints_to_write * estimated_checkpoint_bytes + shared["minimum_free_gib"] * 1024 ** 3,
                "Configured checkpoints exceed available space plus reserve; reduce run length/checkpoint frequency explicitly")
        if not resume:
            run_dir.mkdir(parents=True)
            revision = subprocess.run(["git", "rev-parse", "HEAD"], capture_output=True, text=True, check=False).stdout.strip() or "uncommitted"
            run = {"project": PROJECT, "architecture": size, "role": config["architecture"]["role"], "stage": stage,
                   "initialization": "random", "initial_weights_sha256": initial, "external_weights": [], "parent_run": None,
                   "model_identity": identity, "dataset_id": metadata["dataset_id"], "dataset_path": str(dataset), "tokenizer_sha256": token_receipt["model_sha256"],
                   "dataset_purpose": metadata.get("purpose", "commercial-cleared"),
                   "actual_parameters": count, "config": config, "code_revision": revision, "code_fingerprint": code_fingerprint(),
                   "environment": status, "sample_ids": [row["id"] for row in rows], "created_ns": time.time_ns()}
            run["source_snapshot"] = snapshot_source(run_dir)
            run["run_id"] = digest(run)
            write_json(run_dir / "run.json", run)
        require(initial == run["initial_weights_sha256"], "Random initialisation is not reproducible in this environment")
        model = model.cuda()
        optimizer = torch.optim.AdamW(model.parameters(), lr=shared["learning_rate"], betas=(.9, .98), weight_decay=config["architecture"]["weight_decay"])
        warmup = min(shared["warmup_steps"], max(1, shared["max_steps"] // 10))
        def lr_factor(step):
            if step < warmup:
                return (step + 1) / warmup
            progress = (step - warmup) / max(1, shared["max_steps"] - warmup)
            return .1 + .9 * .5 * (1 + math.cos(math.pi * min(progress, 1)))
        scheduler = torch.optim.lr_scheduler.LambdaLR(optimizer, lr_factor)
        step, cursor, epoch = 0, 0, 0
        initial_score = score_transcripts(validation, predict(model, dataset, validation))["overall"]["wer"]
        if resume:
            saved = torch.load(path, map_location="cpu", weights_only=True)
            require(saved["run_id"] == run["run_id"], "Checkpoint payload run mismatch")
            model.load_state_dict(saved["state_dict"], strict=True)
            optimizer.load_state_dict(saved["optimizer"])
            scheduler.load_state_dict(saved["scheduler"])
            step, cursor, epoch = saved["step"], saved["cursor"], saved["epoch"]
            initial_score = saved["initial_dev_wer"]
            torch.set_rng_state(saved["cpu_rng"])
            torch.cuda.set_rng_state_all(saved["cuda_rng"])
        torch.cuda.reset_peak_memory_stats()
        started = time.monotonic()
        start_step = step
        model.train()
        last_score, last_receipt, last_file = None, None, None
        parent_receipt = resume_receipt["receipt_id"] if resume else None
        with SummaryWriter(str(run_dir / "tensorboard")) as logger:
            while step < shared["max_steps"]:
                optimizer.zero_grad(set_to_none=True)
                loss_total = 0.0
                for _ in range(shared["accumulate_grad_batches"]):
                    if cursor >= len(rows):
                        cursor, epoch = 0, epoch + 1
                    order = list(range(len(rows)))
                    random.Random(config["architecture"]["seed"] + epoch).shuffle(order)
                    row = rows[order[cursor]]
                    cursor += 1
                    signal, lengths, targets, target_lengths, ids = load_sample(dataset, row, model.tokenizer, "cuda")
                    with torch.autocast("cuda", dtype=torch.bfloat16):
                        output, encoded_lengths, _ = model(input_signal=signal, input_signal_length=lengths)
                    require(int(encoded_lengths[0]) >= ctc_required_frames(ids), f"CTC target cannot align: {row['id']}")
                    loss = model.loss(log_probs=output.float(), targets=targets, input_lengths=encoded_lengths, target_lengths=target_lengths)
                    require(bool(torch.isfinite(loss)), "Non-finite CTC loss; run stopped")
                    (loss / shared["accumulate_grad_batches"]).backward()
                    loss_total += float(loss.detach()) / shared["accumulate_grad_batches"]
                gradient = torch.nn.utils.clip_grad_norm_(model.parameters(), shared["gradient_clip"], error_if_nonfinite=True)
                optimizer.step()
                scheduler.step()
                step += 1
                logger.add_scalar("train/loss", loss_total, step)
                logger.add_scalar("train/gradient_norm", float(gradient), step)
                if step == start_step + 1 or step % 10 == 0:
                    print(json.dumps({"step": step, "loss": loss_total, "gradient_norm": float(gradient),
                                      "seconds_per_optimizer_step": (time.monotonic() - started) / (step - start_step),
                                      "peak_gpu_mib": torch.cuda.max_memory_allocated() / 1024 ** 2}), flush=True)
                if step % shared["checkpoint_every"] == 0 or step == shared["max_steps"]:
                    last_score = score_transcripts(validation, predict(model, dataset, validation))
                    logger.add_scalar("dev/wer", last_score["overall"]["wer"], step)
                    last_file = f"step-{step:07d}.pt"
                    require(shutil.disk_usage(workspace).free >= estimated_checkpoint_bytes + shared["minimum_free_gib"] * 1024 ** 3, "Disk reserve reached before checkpoint save")
                    if (run_dir / last_file).exists():
                        last_file = f"step-{step:07d}-resume-{time.time_ns()}.pt"
                    temporary = run_dir / (last_file + ".tmp")
                    torch.save({"run_id": run["run_id"], "state_dict": model.state_dict(), "optimizer": optimizer.state_dict(),
                                "scheduler": scheduler.state_dict(), "step": step, "cursor": cursor, "epoch": epoch,
                                "initial_dev_wer": initial_score, "cpu_rng": torch.get_rng_state(), "cuda_rng": torch.cuda.get_rng_state_all()}, temporary)
                    temporary.replace(run_dir / last_file)
                    last_receipt = register_checkpoint(run_dir, last_file, step, parent_receipt)
                    print(json.dumps({"checkpoint": last_file, "step": step, "wer": last_score["overall"]["wer"]}), flush=True)
                    parent_receipt = last_receipt["receipt_id"]
                    # Restricted roundtrip load verifies checkpoint bytes are readable; a separate resumed run tests continuation.
                    restored = torch.load(run_dir / last_file, map_location="cpu", weights_only=True)
                    require(restored["step"] == step and restored["run_id"] == run["run_id"], "Checkpoint roundtrip failed")
                    del restored
                    if stage in ("overfit", "feasibility") and last_score["overall"]["wer"] <= .02:
                        break
        require(last_score is not None, "Resume already reached max_steps; use its existing result")
        current_wer = last_score["overall"]["wer"]
        passed = current_wer <= .02 if stage in ("overfit", "feasibility") else current_wer < initial_score
        # A learning proof is not sufficient until an actual optimiser continuation was tested.
        result = {"run_id": run["run_id"], "checkpoint": last_file, "checkpoint_receipt": last_receipt["receipt_id"],
                  "passed": passed and bool(resume), "learning_passed": passed, "resume_verified": bool(resume),
                  "initial_dev_wer": initial_score, "evaluation": last_score, "optimizer_steps": step,
                  "steps_this_session": step - start_step, "elapsed_seconds": time.monotonic() - started,
                  "resumed_from": resume_receipt["receipt_id"] if resume else None,
                  "peak_gpu_bytes": torch.cuda.max_memory_allocated(), "accuracy_claim": None,
                  "note": "Resume a registered checkpoint and complete another optimizer step before this stage can pass." if not resume else "Development stage evidence only; not release approval."}
        result["result_id"] = digest(result)
        write_json(run_dir / "result.json", result)
        return result
