# Verification report · 6 December 2026

## Reader and application

| Check | Result | Evidence |
| --- | --- | --- |
| Rebuild SDK | Passed | An independent fetch of fork revision 9ac9e4a0, clean install and pack produced the committed SHA-256 `ac1a122491f2fdc47b91085b9ceccc7892b3fbc1cce44a1ce8d3b39c0f1b8f74`. |
| Full Quran regeneration | Passed | All pinned inputs, font and ref-v3 passed SHA-256 verification. Regeneration reproduced every output file, 847 pages, 10,995 rows and all 6,236 ayahs. Unresolved mapping count was zero. |
| Application regression suite | Passed | A clean locked npm install, TypeScript, ESLint and 13 tests. Every one of 83,668 display tokens round-tripped to its page and line. Every one of 77,433 reference words mapped to spoken text in its own ayah. Tests also covered all navigation indexes, checker lifecycles, holds, playback timestamps for delayed checker decisions, manual practice, late PCM, final drain, corrupt preferences, 15,000 bookmarks and over 2,000 sessions. |
| Visual review and interaction | Passed on Chromium at 393 × 852 and 320 × 640 | With the browser network disabled, turned through all 847 pages at both sizes. Every one of the 83,668 words and verse markers matched the source text on its original ayah line. Word boxes stayed within the viewport, followed right-to-left order, and passed the horizontal clipping check. Inspected pages 1, 3, 100, 808 and 847, and checked that at most three pages were mounted. On page 808, all three themes and conceal, word reveal and peek retained the same geometry. The narrower run enabled animations. Adjacent page turns worked with the browser set offline. Roomier reading, resetting a passage, saving hints and reopening a saved page and bookmark passed. |
| Fresh Android install, offline reader and page turns | Passed on a 320 × 640 x86_64 Android API 31 Automated Test Device | Installed the ordinary standalone APK, enabled airplane mode, disabled Wi-Fi and cold-started before any model files existed. Turned from Al-Fatihah through pages 2 and 3. UIAutomator exposed all 175 words and markers across 26 ayah lines, including the 13-line third page. Each native string, word address and right-to-left line order matched the dataset. After replacing the diagnostic build with the final ordinary APK in airplane mode, the reader reopened on page 3. All 107 word addresses and markers on that page checked out again. The page 2 bookmark remained in the Library. [Restored bookmark](verification/android-restored-bookmark.xml.gz) |
| File installer and local recording | Passed with an actual temporary filesystem and an Expo filesystem test adapter | Used the genuine model and reference. Verified insufficient space, partial-file cleanup on cancel, successful retry, network-free cache validation, same-size corruption repair, deletion, WAV header, normalised PCM conversion and empty recording cleanup. OS-native observations appear below. |
| Android and iOS project generation | Passed | Expo SDK 58 generated both native projects, including in a fresh checkout. The Android Kotlin PCM module compiled against the selected SDK. Apple autolinking resolved the local pod and Swift class QuranAudioStreamModule. |
| Standalone Android phone and emulator APKs | Both built and signature verified | The ARM64 build is 116,806,988 bytes. The x86_64 build is 121,118,675 bytes. Each contains the same 5,785,924-byte production Hermes bundle, the authentic IndoPak font and 27 native libraries for its architecture, including ONNX Runtime. Android build-tools 37.0.0 verified each local debug signature. [Sizes and SHA-256 hashes](verification/android-builds.json) |
| Metro and Hermes compilation | Passed | Expo exported web and both native platforms. Both mobile bundles compiled to Hermes bytecode with the pinned SDK and its ESM/JSON dependencies. |

[Opening page](verification/opening.png) · [Dense page in dark mode](verification/page-808-dark.png) · [Same page concealed](verification/page-808-concealed.png)

## Real recitation

The pinned test is the fork’s 28.6004-second recording of Ya-Sin 36:1–5, mono PCM at 44,100 Hz. Its SHA-256 is `016bf3b4df7fd1d85e1c143e8e36a7368f0204ec2dc0c7a12ab3e57f04070302`. Each case pushed actual audio in 100 ms blocks through the SDK and awaited the final flush. The edits use inter-ayah silences in the same recording. Intra-word edit boundaries are approximate, and these edited cases have no independent teacher annotation. No microphone audio from a user was collected. [Pinned fixture](https://github.com/YusufYacoobali/tilawa-ai/blob/9ac9e4a01c4424718578d11804b57647273afbb3/web/frontend/e2e/fixtures/multi_036_001_005.wav)

| Audio supplied to Lite | Observed result after flush, Node ORT 1.24.3 |
| --- | --- |
| Clean, free recitation | Locked at 36:5:3 with zero confirmed mistakes. |
| Clean, declared 36:1–5 | Locked at 36:5:3 with zero confirmed mistakes. |
| Four seconds of silence or 0.2 seconds of initial audio | No lock and no confirmed mistake. |
| Four-second silent pause | Reached 36:5:3 with zero confirmed mistakes. |
| Repeat of 36:3 | Reached 36:5:3 with zero confirmed mistakes. |
| Insert the one word of 36:1 before 36:4 | Confirmed an added word at 36:4:1. |
| Remove the single opening word of 36:1 | Missed the omission. Reached 36:5:3. |
| Remove the middle word of 36:4 after the tracker had locked | Confirmed an omitted word at 36:4:2. |
| Replace that middle word with the single-word clip | Confirmed an omission at 36:4:2. The substitution class was missed. |
| Insert the single-word clip and resume at the intended middle word | Reached 36:5:3 with no checker events. |
| Substitute the one-word clip for the opening of 36:4 | Confirmed an omission at 36:4:1. The intended substitution class was missed. |
| Jump from 36:2 to 36:5 | Confirmed a skipped passage anchored at 36:3:1. Other provisional events ended resolved or uncertain. |
| Begin 36:5 early and immediately restart 36:4 | Confirmed an addition at 36:4:1. A self-correction was not recognised in this edit. |

The desktop clean runs took 4.39 seconds in free mode and 4.02 seconds in declared mode, corresponding to real-time factors of 0.15 and 0.14 on this shared Linux host. Android emulators were active concurrently. These timings describe the desktop SDK pipeline. The app retains the SDK’s default checker policy. Every confirmed outcome in these 14 cases passed through the application’s event translation and mapped to the expected IndoPak word address. For the removed middle word at 36:4:2, recording review targets the first evidence at 17.56 seconds and retains the confirmation time of 24.56 seconds separately. Production feedback uses confirmed events, keeps hints separate and never calculates an accuracy percentage. [Full events, states and timings](verification/node-lite.jsonl)

## Thirty minutes of recitation on Node

Lite processed 1,800 seconds of the repeated Ya-Sin recording in one free-recitation session. It accepted 18,062 sequential PCM blocks, flushed to 36:5:3, and retained zero audio-evidence records. The run took 1,235.83 seconds on the shared Linux host, a real-time factor of 0.69. Median block processing took 38.8 ms, the 95th percentile took 212.2 ms and the longest block took 3,404.7 ms. Each push was awaited before the next block was submitted. This measures processing time. Live capture can also accumulate audio while inference is busy.

Process resident memory measured 568.5 MiB at the first sample, reached 666.2 MiB in the one-minute samples, and ended at 660.8 MiB. The endpoint increase was 92.3 MiB. A single unpaced host run cannot establish leak-free long-term operation, phone thermals, battery consumption or mobile capture-to-highlight latency. [Minute-by-minute observations](verification/node-endurance.jsonl)

## Native execution and release gates

On a second API 31 emulator, the ordinary app remained usable after denying the first microphone request. It showed the reason, accepted a retry and started recording after selecting “While using the app”. Under software emulation the eight-packet queue filled. The app displayed the overload, stopped capture and preserved the accepted frames in a private mono 16 kHz PCM16 WAV. The file had 17,600 frames (1.10 seconds) and a valid 35,244-byte container. Activity reopened the file, playback reached its end, and a separate seek to one second updated the player. Renaming persisted. Deleting removed the WAV while preserving the renamed summary and recorded duration in local storage. The emulator had no physical microphone. [Capture and permission results](verification/android-recording.json)

The Hermes libraries shipped in the x86_64 APK ran a separate bytecode check inside Android ART on API 31. Three signed 64-bit integers survived a BigInt64Array buffer round trip, including 9,007,199,254,740,993 and the largest signed int64. The check loads the application’s own Hermes, JSI and fbjni libraries and requires the expected result from JavaScript.

**Android acoustic parity passed.** ONNX Runtime 1.24.3 accepted all 75 inputs and returned 304 finite log probabilities. The largest absolute difference from Node was **0.00000763**, below the test tolerance of 0.01.

The Android native probe uses the official 1.24.3 Android AAR and the exact Lite ONNX model. It captures a real first acoustic window and its recurrent inputs from the matching Node backend, including int64 tensors. The device binary requests the same output head, checks shape and finiteness, and compares every log probability against the captured Node result. This covers the acoustic backend independently of the React Native adapter, microphone, tracker and checker.

The app-owned React Native adapter loaded the exact Lite and ref-v3 files from app-private storage in airplane mode. It verified the pinned WAV, warmed the model, pushed the real PCM and flushed both free recitation and declared memorisation of 36:1–5. Both sessions finished at the displayed 36:5:3 with zero confirmed mistakes, matching Node. The 28.60-second fixture took 2,157.93 seconds in free mode and 1,950.53 seconds in declared mode under software emulation. These timings exclude model preparation. The files were seeded for the clean-recitation tests. On a second emulator, the actual Android downloader fetched both pinned files from a controlled loopback server. A cancellation at 90,112 bytes left the model directory empty. Retrying verified 24,684,101 model bytes and a further 8,517,218 reference bytes. [Native installer evidence](verification/android-download.json) [Native fixture result](verification/android-lite.jsonl)

After the native installer retry, the second emulator disconnected the loopback port and entered airplane mode. The declared checker received the 16.20-second edited recording containing 36:1–2 followed by 36:5. It finished at 36:5:3 and confirmed exactly one skipped passage at the IndoPak word 36:3:1, the same result as Node. The unpaced software-emulated run took 1,092.38 seconds. [Native events](verification/android-lite.jsonl) · [Completion screen](verification/android-skip-success.xml.gz)

Android reported per-process resident high-water marks of 646.8 MiB in the sampled clean-fixture process and 561.2 MiB in the separate installer and skipped-passage process. Sampling began late in the clean declared run and just after checksum verification in the edited run. These are whole-process, software-emulator figures. [RSS samples and kernel high-water marks](verification/android-memory.jsonl)

The API 31 automated image ran under software CPU emulation. Its first boot restarted the Android framework after a system watchdog timeout. After increasing the guest hardware timeout multiplier, it completed boot and installed the app. The first-launch timing command timed out after 105 seconds while the app was initialising. The reader subsequently became interactive. The screenshot framebuffer was black, so native text and layout checks used the accessibility hierarchy. Mobile first-paint and frame-rate targets remain unverified on representative hardware.

The environment is Linux. The acoustic probe ran on a software-emulated Android x86_64 API 30 image. The standard Gradle build encountered restricted access to React Native’s binary Maven host. The successful standalone APK build substitutes the React Native/Hermes projects from the locked dependency. Its optional Gradle init script supplies the extracted Boost 1.83 headers and ensures that incremental Prefab regeneration tracks those headers. The iOS toolchain requires macOS and Xcode.

No physical Android phone or iPhone was available. The app offers Lite. Full is withheld pending real-device measurements. The following release gates remain open wherever the results above do not explicitly cover them.

| Device check | Measurement or evidence still needed |
| --- | --- |
| Android and iOS first launch and operation | Cold first paint against the two-second target, real font rendering across small and large devices, swipe frame pacing against 60 FPS and VoiceOver/TalkBack reading order. |
| Audio on each operating system | Physical microphone start/stop, route and call interruption, backgrounding, pause/resume, missing-file recovery and iOS permission and playback flows. The Android emulator observations are recorded above. |
| Native model setup | The ordinary Android app reached its retry screen with no partial cache when guest DNS could not resolve GitHub. The environment proxy then presented a certificate chain outside the Android trust store. Direct installation from the public endpoints on a normally connected phone, device low-storage handling and iOS cached reopening remain open. Android verified cached SHA-256 in airplane mode. |
| Recognition | iOS end-to-end tracking and checker parity, and labelled Android and iOS error cases, especially before the first lock, on repeated ayahs, substitutions and self-correction. Multiple independent reciters and reliably labelled errors are needed to quantify accuracy. |
| Sustained device use | Thirty-minute microphone session, capture-to-highlight latency, audio backlog, memory growth, battery change and thermal state. Lite and Full require separate device results. No phone battery, temperature, memory, first-paint, frame-rate or Full-tier figures are claimed. |
| Publication | Explicit redistribution terms for the exact QUL edition and QuranWBW font. See the restoration audit. |

## Reproduce the checks

```sh
npm ci
npm run verify
python scripts/import-mushaf.py --check
npx expo export --platform all

# Validate the captured native Android view hierarchies against the printed pages
for p in 1 2 3; do python tests/check-android-page.py "$p" "docs/verification/android-page-$p.xml.gz"; done

# Chromium reader regression, using a separately running local static server for dist/
python tests/reader-browser.py http://127.0.0.1:3941 --chromium /usr/bin/chromium --all-pages
python tests/reader-browser.py http://127.0.0.1:3941 --chromium /usr/bin/chromium --width 320 --height 640 --all-pages

# Genuine PCM through the pinned Node adapter and ORT
bash scripts/inference-fixtures.sh /tmp/tilawah-fixtures
npm ci --prefix tests/inference
node tests/inference/recitation.mjs /tmp/tilawah-fixtures/cache /tmp/tilawah-fixtures/multi_036_001_005.wav
node tests/inference/sustained.mjs /tmp/tilawah-fixtures/cache /tmp/tilawah-fixtures/multi_036_001_005.wav

# Exercise the application installer and WAV writer using a disk-backed test adapter
MODEL=/tmp/tilawah-fixtures/cache/tilawa-v2-lite-c16-l128-int8@1/model.onnx
npx tsx --require ./tests/inference/fs-harness.cjs tests/inference/storage-check.cts "$MODEL" /tmp/tilawah-fixtures/ref-v3.json

# One-window native ORT parity. Requires an attached test device, adb and Android NDK r27.
node tests/inference/probe-input.mjs /tmp/tilawah-fixtures/cache /tmp/tilawah-fixtures/multi_036_001_005.wav /tmp/tilawah-input.bin
bash scripts/probe-android.sh "$MODEL" /tmp/tilawah-input.bin

# Exercise signed 64-bit arrays using the Hermes libraries in a locally built APK
bash scripts/probe-android-hermes.sh android/app/build/outputs/apk/debug/app-debug.apk
```

For the full native adapter fixture, use a separate test checkout. Set its package entry to `./tests/inference/mobile-entry.js` with `npm pkg set main=./tests/inference/mobile-entry.js` and build a custom native app. Put the pinned WAV in the app’s document directory. In its `tilawa-v2` subdirectory, put the model as `lite-1.onnx` and the reference as `ref-v3.json`. The QA screen runs free and declared sessions through the same native adapter used by the app. It verifies the fixture digest, final display reference, model/reference identification and zero confirmed mistakes. The separate skipped-passage button feeds Ya-Sin 36:1–2 and 36:5 and requires a single confirmed skip at the displayed 36:3:1, matching the Node case. Keep the ordinary production package entry as `expo-router/entry`.

The installer test uses two pinned files on a loopback server so a device can exercise native HTTP progress, cancellation and retry independently of its public DNS and trust configuration. Start the server on the build machine, connect the test Android emulator with adb, and select **Check local fixture downloads** in the QA app with an empty model directory.

```sh
python tests/inference/serve-downloads.py "$MODEL" /tmp/tilawah-fixtures/ref-v3.json
# In another terminal, select the QA emulator and connect its loopback port.
adb reverse tcp:3957 tcp:3957
```

The QA button temporarily directs only its two installer requests to this loopback server. The ordinary app always downloads from the pinned HTTPS sources. Disconnect the port with `adb reverse --remove tcp:3957` before running the offline recitation checks.
