$ErrorActionPreference = 'Stop'
$taskProjectRoot = Split-Path -Parent $PSScriptRoot
$taskBundlePath = Join-Path $taskProjectRoot 'ai_training/work/phone-trial/small-step9000-bundle/bundle.json'
if (-not (Test-Path -LiteralPath $taskBundlePath)) { throw 'The evaluated step9000 trial bundle has not been exported.' }
$taskBundle = Get-Content -Raw -LiteralPath $taskBundlePath | ConvertFrom-Json
if ($taskBundle.model_version -ne 'a74b4c81efa1b0ce' -or $taskBundle.production_approved -ne $false) { throw 'Unexpected trial bundle.' }
if (Test-Path -LiteralPath (Join-Path $taskProjectRoot 'ai_training/work/gpu.lock')) { throw 'A GPU job already owns the workspace. Do not start another service or training run.' }
Write-Output 'Starting inference only. Training remains paused. Keep this terminal and laptop awake during the phone test.'
& wsl.exe -d Ubuntu-24.04 -u root --cd $taskProjectRoot -- bash ai_training/run-linux.sh serve --bundle ai_training/work/phone-trial/small-step9000-bundle --workspace ai_training/work --port 8766
if ($LASTEXITCODE -ne 0) { throw 'Scratch inference stopped with an error; inspect its logs before retrying.' }
