# Third-party notices

The FastConformer architecture and NeMo implementation are NVIDIA software,
licensed under Apache License 2.0. Copyright NVIDIA CORPORATION & AFFILIATES.
The applicable licence is included as `APACHE-2.0.txt`.

Configuration values in this package are adapted from NVIDIA NeMo Speech v3.0.0,
commit `fd6a877539710e2b98f28c43272ff81312f83417`:

- https://github.com/NVIDIA-NeMo/Speech/blob/v3.0.0/examples/asr/conf/fastconformer/fast-conformer_ctc_bpe.yaml
- https://github.com/NVIDIA-NeMo/Speech/blob/v3.0.0/examples/asr/conf/fastconformer/cache_aware_streaming/fastconformer_ctc_bpe_streaming.yaml
- https://github.com/NVIDIA-NeMo/Speech/blob/v3.0.0/examples/asr/conf/asr_streaming_inference/cache_aware_ctc.yaml

Project changes: separate Small development and Large production configurations;
random-only construction; project tokenizer; 64/7 chunked attention; conservative
single-GPU resource settings; project provenance, data-rights and evaluation gates;
no pretrained loader, ITN, NMT or language-model rescoring.

Large uses the executable YAML's 18 encoder layers. The same upstream file's
comment table says 17; this project follows the executable Large definition and
records actual constructed parameter counts instead of treating the nominal 120M
label as an exact count. Small uses the table's 16 layers and width 176. Both retain
the upstream 256-channel subsampling front end.

The NVIDIA code licence does not license training audio. Each source requires a
separate entry in the dataset source registry. Owner-authorised test sources may
record a deferred review; commercial admission requires reviewed evidence. Dataset
attribution and conditions must accompany distribution where required. Other
installed Python packages retain their respective licences and notices.

All future exported checkpoints must originate in this project's own training.
No trained weights are distributed in this repository at present.
