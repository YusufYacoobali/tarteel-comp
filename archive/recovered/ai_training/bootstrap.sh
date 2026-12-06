#!/usr/bin/env bash
# Run from repository root inside WSL2 Ubuntu. No OS/driver changes here.
set -euo pipefail
python3.12 - <<'PY'
import platform, shutil
if platform.system() != 'Linux':
    raise SystemExit('Use WSL2 Ubuntu.')
if shutil.disk_usage('.').free < 40 * 1024**3:
    raise SystemExit('Need 40 GiB free for installation and the 10 GiB runtime reserve within the 90 GiB budget.')
PY
test ! -e .venv-training || { echo 'Existing environment: inspect it rather than overwrite it.'; exit 1; }
python3.12 -m venv .venv-training
.venv-training/bin/python -m pip install --no-cache-dir -r ai_training/requirements-cuda.txt
.venv-training/bin/python -m pip install --no-cache-dir -r ai_training/requirements.txt
.venv-training/bin/python -m pip check
.venv-training/bin/python - <<'PY'
import torch
import importlib.metadata
for package, expected in {'torch': '2.11.0', 'torchaudio': '2.11.0', 'nemo_toolkit': '3.0.0'}.items():
    if importlib.metadata.version(package).split('+')[0] != expected:
        raise SystemExit(f'Pinned dependency changed during resolution: {package}. Inspect before training.')
if not torch.cuda.is_available() or torch.cuda.device_count() != 1:
    raise SystemExit('Exactly one local CUDA device required. Check the Windows GPU driver.')
if not torch.cuda.is_bf16_supported():
    raise SystemExit('BF16 support is required by this configuration.')
print(torch.cuda.get_device_name(), torch.version.cuda)
PY
mkdir -p ai_training/work
.venv-training/bin/python -m pip freeze > ai_training/work/environment.freeze.txt
.venv-training/bin/python -m ai_training status
