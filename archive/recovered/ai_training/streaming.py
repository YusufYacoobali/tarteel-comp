"""Cache-aware CTC adapter. No expected verse enters acoustic decoding."""
from .core import require


def pipeline_config():
    return {
        "streaming": {"sample_rate": 16000, "batch_size": 1, "num_slots": 1, "word_boundary_tolerance": 4,
                      "att_context_size": [64, 7], "use_cache": True, "use_feat_cache": True,
                      "chunk_size_in_secs": None, "request_type": "frame"},
        "confidence": {"exclude_blank": True, "aggregation": "mean", "method_cfg": {"name": "entropy", "entropy_type": "tsallis", "alpha": .5, "entropy_norm": "exp"}},
        "endpointing": {"stop_history_eou": 800, "residue_tokens_at_end": 2},
        "asr_output_granularity": "word", "return_tail_result": False, "enable_itn": False, "enable_nmt": False,
        "itn": {"input_case": "lower_cased", "left_padding_size": 4, "batch_size": 1}, "lang": "ar",
    }


class ScratchStream:
    def __init__(self, model):
        from omegaconf import OmegaConf
        from nemo.collections.asr.inference.model_wrappers.cache_aware_ctc_inference_wrapper import CacheAwareCTCInferenceWrapper
        from nemo.collections.asr.inference.pipelines.cache_aware_ctc_pipeline import CacheAwareCTCPipeline
        from nemo.collections.asr.parts.submodules.ctc_decoding import CTCDecodingConfig

        class ProjectWrapper(CacheAwareCTCInferenceWrapper):
            @staticmethod
            def load_model(model_name, map_location):
                # Override the upstream loader entirely: it may otherwise fetch weights.
                require(model_name == "verified-project-instance", "Only the verified in-memory model is accepted")
                return model.to(map_location).eval()

        wrapper = ProjectWrapper("verified-project-instance", CTCDecodingConfig(strategy="greedy"), compute_dtype="float32", use_amp=False)
        self.pipeline = CacheAwareCTCPipeline(OmegaConf.create(pipeline_config()), wrapper)
        self.pipeline.open_session()
        self.frame_samples = round(self.pipeline.chunk_size_in_secs * 16000)
        self.pending = bytearray()
        self.first = True
        self.closed = False
        self.committed = ""

    def push(self, pcm, final=False):
        require(not self.closed and len(pcm) % 2 == 0 and len(pcm) <= 32000, "Invalid/closed PCM stream")
        import numpy as np
        import torch
        from nemo.collections.asr.inference.streaming.framing.request import Frame
        from nemo.collections.asr.inference.streaming.framing.request_options import ASRRequestOptions
        self.pending.extend(pcm)
        results = []
        frame_bytes = self.frame_samples * 2
        # Hold one frame so an exact-boundary stop still receives is_last=True.
        while len(self.pending) > frame_bytes or (final and self.pending):
            valid = min(len(self.pending), frame_bytes)
            raw = bytes(self.pending[:valid])
            del self.pending[:valid]
            last = final and not self.pending
            samples = np.frombuffer(raw, dtype="<i2").astype("float32") / 32768
            signal = torch.zeros(self.frame_samples)
            signal[:len(samples)] = torch.from_numpy(samples)
            request = Frame(signal, stream_id=0, is_first=self.first, is_last=last, length=len(samples), options=ASRRequestOptions())
            with torch.inference_mode():
                outputs = self.pipeline.transcribe_step([request])
            self.first = False
            for output in outputs:
                self.committed += output.final_transcript
                text = (self.committed + output.partial_transcript).strip()
                require(len(text) <= 100000, "Session transcript limit reached")
                results.append({"text": text, "final": last, "confidence": None})
        if final:
            self.close()
        return results

    def close(self):
        if not self.closed:
            self.pipeline.close_session()
            self.pending.clear()
            self.closed = True
