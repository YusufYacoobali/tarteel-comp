"""Construct both sizes through the same random-only factory before learning."""
import gc
from pathlib import Path

from .core import digest, gpu_lease, load_config, model_identity, require, write_json
from .data import verify_dataset, verify_tokenizer
from .model import construct, weights_fingerprint
from .training import code_fingerprint, load_sample, runtime_status


def inspect_models(dataset, tokenizer, output, workspace):
    require(not Path(output).exists(), "Integrity evidence is immutable; choose a new output")
    metadata, partitions = verify_dataset(dataset)
    token = verify_tokenizer(tokenizer, metadata)
    require(partitions["train"], "Interface checks require a training sample")
    row = sorted(partitions["train"], key=lambda item: item["id"])[0]
    import torch
    from .core import ctc_required_frames
    results = {}
    with gpu_lease(workspace):
        for size in ("small", "large"):
            config = load_config(size)
            model = construct(config, Path(tokenizer).resolve(), augment=False)
            results[size] = {
                "actual_parameters": sum(parameter.numel() for parameter in model.parameters()),
                "nominal_parameters": config["architecture"]["nominal_parameters"],
                "initial_weights_sha256": weights_fingerprint(model),
                "initialization": "random", "external_weights": [],
                "model_identity": model_identity(config, token["model_sha256"]), "config": config,
            }
            model.eval()
            signal, lengths, targets, target_lengths, ids = load_sample(dataset, row, model.tokenizer, "cpu")
            output_logits, encoded_lengths, _ = model(input_signal=signal, input_signal_length=lengths)
            require(output_logits.shape[-1] == token["vocab_size"] + 1, "Shared CTC output contract differs")
            require(int(encoded_lengths[0]) >= ctc_required_frames(ids), "Interface sample has an invalid CTC target")
            loss = model.loss(log_probs=output_logits, targets=targets, input_lengths=encoded_lengths, target_lengths=target_lengths)
            require(bool(torch.isfinite(loss)), "Non-finite interface loss")
            loss.backward()
            gradient = torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0, error_if_nonfinite=True)
            require(float(gradient) > 0, "No learning signal in interface check")
            optimizer = torch.optim.AdamW(model.parameters(), lr=config["shared"]["learning_rate"])
            optimizer.step()
            require(weights_fingerprint(model) != results[size]["initial_weights_sha256"], "Optimizer did not change model weights")
            results[size]["cpu_interface_check"] = {
                "sample_id": row["id"], "output_shape": list(output_logits.shape), "encoded_frames": int(encoded_lengths[0]),
                "target_tokens": len(ids), "ctc_loss": float(loss.detach()), "gradient_norm": float(gradient),
                "optimizer_step_changed_weights": True, "weights_discarded": True,
            }
            del optimizer, loss, output_logits, signal, lengths, targets, target_lengths
            del model
            gc.collect()
    require(results["small"]["initial_weights_sha256"] != results["large"]["initial_weights_sha256"], "Initialisation fingerprints must differ")
    report = {"models": results, "dataset_id": metadata["dataset_id"], "tokenizer_sha256": token["model_sha256"],
              "environment": runtime_status(workspace), "code_fingerprint": code_fingerprint(),
              "limitations": ["Construction and one optimizer step on CPU only; diagnostic weights discarded", "No overfit learning proof, CUDA feasibility or streaming validation"]}
    report["report_id"] = digest(report)
    write_json(output, report)
    return report


def storage_estimate(hours, source_gib, retained_checkpoints):
    from .core import finite_number
    require(finite_number(hours) and hours > 0 and finite_number(source_gib) and source_gib >= 0, "Positive hours and nonnegative original-source GiB required")
    require(type(retained_checkpoints) is int and retained_checkpoints > 0, "Positive retained checkpoint count required")
    parameters = sum(load_config(size)["architecture"]["nominal_parameters"] for size in ("small", "large"))
    prepared = hours * 3600 * 16000 * 2 / 1024 ** 3
    # FP32 weights and two Adam moments, plus conservative bookkeeping allowance.
    checkpoints = parameters * 12 * 1.2 * retained_checkpoints / 1024 ** 3
    settings = load_config("small")["shared"]
    reserve = settings["minimum_free_gib"]
    budget = settings["storage_budget_gib"]
    estimate = source_gib + prepared * 2 + checkpoints + 30 + reserve
    return {"prepared_pcm_gib": prepared, "originals_gib": source_gib,
            "checkpoints_both_sizes_gib": checkpoints, "checkpoint_count_per_size": retained_checkpoints,
            "recommended_free_gib": estimate, "storage_budget_gib": budget,
            "reserve_gib": reserve, "within_budget": estimate <= budget,
            "assumptions": ["30 GiB environment/log/export allowance", "One temporary copy of prepared PCM",
                            "Nominal parameter counts; remeasure actual checkpoint size before expansion",
                            "Checkpoint retention is manual; the pipeline never deletes checkpoints automatically"]}
