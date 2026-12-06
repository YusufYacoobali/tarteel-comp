#!/usr/bin/env bash
# Invoke from the repository root after setup-linux.sh has completed.
set -euo pipefail
export HF_HUB_OFFLINE=1
export HF_HUB_DISABLE_TELEMETRY=1
export WANDB_MODE=disabled
export OTEL_SDK_DISABLED=true
export OMP_NUM_THREADS="${OMP_NUM_THREADS:-2}"
export MKL_NUM_THREADS="${MKL_NUM_THREADS:-2}"
exec "${TARTEEL_TRAINING_PYTHON:-/opt/tarteel-training/.venv/bin/python}" -m ai_training "$@"
