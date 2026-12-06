param([string]$Serial, [switch]$Install)
$ErrorActionPreference = 'Stop'
$taskProjectRoot = Split-Path -Parent $PSScriptRoot
$taskSdkRoot = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { Join-Path $env:LOCALAPPDATA 'Android/Sdk' }
$taskAdbPath = Join-Path $taskSdkRoot 'platform-tools/adb.exe'
if (-not (Test-Path -LiteralPath $taskAdbPath)) { throw 'Android platform-tools/adb.exe is missing.' }
$taskDevices = @(& $taskAdbPath devices | Where-Object { $_ -match '^\S+\s+device$' } | ForEach-Object { ($_ -split '\s+')[0] })
if (-not $Serial) {
    if ($taskDevices.Count -ne 1) { throw 'Connect and authorise one Android phone, or pass -Serial DEVICE_SERIAL.' }
    $Serial = $taskDevices[0]
}
if ($Serial -notin $taskDevices) { throw 'The selected Android phone is not connected and authorised.' }
if ($Install) {
    $taskApkPath = Join-Path $taskProjectRoot 'android/app/build/outputs/apk/debug/app-debug.apk'
    if (-not (Test-Path -LiteralPath $taskApkPath)) { throw 'Build the native debug APK first; see docs/ANDROID-DEVELOPMENT.md.' }
    & $taskAdbPath -s $Serial install -r $taskApkPath
    if ($LASTEXITCODE -ne 0) { throw 'APK installation failed.' }
}
foreach ($taskPort in @(8081, 8766)) {
    & $taskAdbPath -s $Serial reverse "tcp:$taskPort" "tcp:$taskPort"
    if ($LASTEXITCODE -ne 0) { throw "USB forwarding failed for $taskPort." }
}
& $taskAdbPath -s $Serial shell am start -n com.tilawah.app/.MainActivity -a android.intent.action.VIEW -d tilawah://model-test
if ($LASTEXITCODE -ne 0) { throw 'Could not open the Model test screen.' }
Write-Output 'USB connected. Keep Metro and the scratch inference server running; tap Start model test on your phone.'
