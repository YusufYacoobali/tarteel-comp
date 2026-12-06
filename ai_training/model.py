"""The only speech-model factory: configuration -> randomly initialised NeMo CTC."""
import hashlib
import importlib.metadata

from .core import require


def nemo_config(config, tokenizer_dir, *, augment=True):
    shared, architecture = config["shared"], config["architecture"]
    value = {
        "sample_rate": 16000, "log_prediction": False, "ctc_reduction": "mean_batch", "skip_nan_grad": False,
        "tokenizer": {"dir": str(tokenizer_dir), "type": "bpe"},
        "preprocessor": {"_target_": "nemo.collections.asr.modules.AudioToMelSpectrogramPreprocessor",
                         "sample_rate": 16000, "normalize": "NA", "window_size": .025, "window_stride": .01,
                         "window": "hann", "features": 80, "n_fft": 512, "frame_splicing": 1, "dither": 0.0, "pad_to": 0},
        "encoder": {"_target_": "nemo.collections.asr.modules.ConformerEncoder", "feat_in": 80, "feat_out": -1,
                    **architecture["encoder"], "use_bias": True, "subsampling": "dw_striding", "subsampling_factor": 8,
                    "causal_downsampling": True, "ff_expansion_factor": 4, "self_attention_model": "rel_pos",
                    "att_context_size": shared["attention_context"], "att_context_style": shared["attention_style"],
                    "xscaling": True, "pos_emb_max_len": 5000, "conv_kernel_size": 9,
                    "conv_norm_type": "layer_norm", "conv_context_size": "causal", "dropout": .1,
                    "dropout_pre_encoder": .1, "dropout_emb": 0.0, "dropout_att": .1},
        "decoder": {"_target_": "nemo.collections.asr.modules.ConvASRDecoder", "feat_in": architecture["encoder"]["d_model"],
                    "num_classes": -1, "vocabulary": []},
        "decoding": {"strategy": "greedy_batch"},
        "interctc": {"loss_weights": [], "apply_at_layers": []},
    }
    if augment:
        value["spec_augment"] = {"_target_": "nemo.collections.asr.modules.SpectrogramAugmentation",
                                 "freq_masks": 2, "time_masks": 2, "freq_width": 12, "time_width": .03}
    return value


def construct(config, tokenizer_dir, *, augment=True):
    # Lazy imports keep licence auditing and contract tests usable without CUDA/NeMo.
    import torch
    from omegaconf import OmegaConf
    from nemo.collections.asr.models import EncDecCTCModelBPE

    version = importlib.metadata.version("nemo_toolkit")
    require(version.split("+")[0] == config["shared"]["nemo_version"], "Use the pinned NeMo release")
    torch.manual_seed(config["architecture"]["seed"])
    model = EncDecCTCModelBPE(cfg=OmegaConf.create(nemo_config(config, tokenizer_dir, augment=augment)))
    return model


def weights_fingerprint(model):
    import torch
    checksum = hashlib.sha256()
    for name, tensor in sorted(model.state_dict().items()):
        checksum.update(name.encode())
        checksum.update(str(tuple(tensor.shape)).encode())
        checksum.update(str(tensor.dtype).encode())
        checksum.update(tensor.detach().cpu().contiguous().reshape(-1).view(torch.uint8).numpy().tobytes())
    return checksum.hexdigest()


def decode(log_probs, lengths, tokenizer):
    """Greedy CTC, with no expected-text prompt or lexicon restrictions."""
    blank = log_probs.shape[-1] - 1
    results = []
    for row, length in zip(log_probs.argmax(-1).cpu().tolist(), lengths.cpu().tolist()):
        previous, tokens = None, []
        for token in row[:length]:
            if token != blank and token != previous:
                tokens.append(token)
            previous = token
        results.append(tokenizer.ids_to_text(tokens))
    return results
