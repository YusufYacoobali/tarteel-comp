# Tilawah project recovery

The workspace was recreated at `C:\dev\tarteel` on 3 December 2026. The files came from recorded source patches, complete source excerpts from the original session, and two VS Code history entries. The reconstruction combines recoverable revisions. It does not reproduce the original Git tree or the final October training runner.

| Component | Recovery status |
| --- | --- |
| Scratch ASR | NeMo FastConformer model factory, Small and Large configurations, preparation, training, checkpoint validation, evaluation and streaming source |
| Expo app | Original package and app manifests, scratch model trial, and several reader and capture files. Other app source and assets are missing, so the full app cannot be built from this folder. |
| Model artifacts | Trained checkpoints and the original tokenizer were not found. The reconstructed model starts from random weights. |
| Dataset | The earlier EveryAyah prepared corpus survived in WSL at `/opt/tarteel-training/datasets/everyayah-prepared-linux-v2`. The 12,909 prepared clips and dataset manifest files all matched their recorded SHA-256 hashes. |
| Original audio | All 12,909 source paths in the surviving corpus point to files missing from the deleted Windows folder. Full source verification still requires those files or a separately documented dataset rebuild. |

The WSL corpus contains 10,367 training clips (15.68 hours), 1,257 development clips, and 1,285 locked test clips. The checks read the existing files in place. The expanded 18.43-hour pilot and its training state were not recovered.

The existing WSL environment is at `/opt/tarteel-training/.venv`. The recovered `requirements-linux.lock.txt` records versions from that environment. The original environment is preferred over reinstalling from this record.

Verification completed on the reconstructed source:

- 48 Python tests passed in WSL with CUDA hidden.
- The random Small model constructed with 12,690,785 parameters and produced finite CTC outputs on a synthetic clip on CPU.
- Both Node checks for the recovered streaming adapter and Android trial controller passed.

Run the tests from PowerShell:

```powershell
wsl -d Ubuntu-24.04 --cd /mnt/c/dev/tarteel -- env CUDA_VISIBLE_DEVICES= PYTHONDONTWRITEBYTECODE=1 /opt/tarteel-training/.venv/bin/python -m unittest discover -s ai_training/tests
node scripts/verify-scratch-recitation.mjs
node scripts/verify-scratch-trial.mjs
```

`RECOVERY-INVENTORY.json` records the recovered excerpts and patches that could not be applied. Restore any original backup to a separate location first so it can be compared with this reconstruction. Keep the WSL corpus and environment while recovering the remaining files.
