#!/usr/bin/env bash
# Run as root only inside this project's Ubuntu WSL distribution.
set -euo pipefail
cd /mnt/c/dev/tarteel
python3 - <<'PY'
import shutil
if shutil.disk_usage('/mnt/c').free < 40 * 1024 ** 3:
    raise SystemExit('Need 40 GiB host free space for dependency setup and reserve.')
PY
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y python3.12-venv python3.12-dev build-essential libsndfile1 ffmpeg git pkg-config
test ! -e /opt/tarteel-training/.venv || { echo 'Training environment already exists; inspect before changing it.'; exit 1; }
mkdir -p /opt/tarteel-training
python3.12 -m venv /opt/tarteel-training/.venv
/opt/tarteel-training/.venv/bin/python -m pip install --no-cache-dir -r ai_training/requirements-cuda.txt
/opt/tarteel-training/.venv/bin/python -m pip install --no-cache-dir -r ai_training/requirements.txt
/opt/tarteel-training/.venv/bin/python -m pip check
/opt/tarteel-training/.venv/bin/python -m pip freeze > ai_training/work/environment.freeze.txt
/opt/tarteel-training/.venv/bin/python -m ai_training status
