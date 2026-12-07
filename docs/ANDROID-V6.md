# Tilawah V6 Android diagnostics

Use this release to capture an incorrect vowel or missing word that you hear yourself recite. A short recording with one known mistake, its word address and an approximate time is enough to begin an investigation. The app stores these recordings privately on the phone. Export writes a copy to the location you select. [Signed ARM64 test APK](../releases/Tilawah-V6-arm64.apk)

## Record a session

1. Install the APK, or use `adb install -r Tilawah-V6-arm64.apk` with a USB-connected phone. Choose **Lite** or **Full** in Settings and finish its model download.
2. Open **Settings → Developer diagnostics**. Verify that the installed SDK reads **2.0.2-tilawah.6** and the engine revision starts with **034e06f0b1e9**. Enable **Capture full AI diagnostics and inference audio locally**.
3. Press **Listen**, or start concealed AI practice. Recite a few words correctly, change one internal short vowel or leave out a word, then continue for several words. Finish the session. Note the intended word or ayah and roughly when it occurred. Repeat with the other tier if desired.
4. Open **Developer diagnostics**, find the completed session and tap **Export AI diagnostics**. Choose a local folder using the Android picker. You can copy the ZIP by USB or share the saved file from Android Files. Turn full capture off when finished. The separate legacy JSON export contains fewer details.

An optional UTF-8 text file named `labels.jsonl` can accompany the ZIP. Use one JSON object per line. Times are milliseconds into the exported recording. Word addresses are one-based Surah, ayah and word. An ayah alone is accepted. For a vowel, `a`, `i` and `u` denote Fatha, Kasra and Damma. An optional `site` is the zero-based offset in the connected phoneme string. An optional `occurrence` distinguishes repeats. Example annotations follow.

```jsonl
{"kind":"vowel","word":"2:8:5","expected":"a","spoken":"i","timeMs":8200}
{"kind":"omission","word":"2:4:7","timeMs":9800}
{"kind":"missing_passage","word":"2:5","timeMs":21000}
```

## Reproduce on a Windows PC

Use Node 24 and the checkout matching the app. The report checks the actual SDK version, engine source revision, reference and the local ONNX file's SHA-256. Install the desktop harness once. If this PC has no model cache yet, the middle command downloads the two public model files. You can also copy an existing verified desktop model cache. The analysis command runs offline.

```powershell
npm ci
npm ci --prefix tests/inference
Push-Location tests/inference
node --input-type=module -e "import {createTilawa} from '@tilawa/core/node'; for (const tier of ['lite','full']) { const engine = await createTilawa({tier,models:'v2',cacheDir:'C:/Tilawah/models'}); await engine.dispose(); }"
Pop-Location
node tests/inference/analyse-diagnostics.mjs "C:/Tilawah/session.zip" --cache "C:/Tilawah/models" --annotations "C:/Tilawah/labels.jsonl"
```

Omit `--annotations` for an unlabelled session. The script writes `.analysis.txt` and `.analysis.json` alongside the ZIP. It checks ZIP CRCs, WAV format, input-block continuity, tensor dimensions, byte ranges and frame timing. It reruns the captured PCM with the exact packet boundaries, hint, range, model, thread setting and recorded replay budgets. A second pass substitutes the archived ONNX outputs, including selective replay windows, into the SDK. A third pass exercises just the stored listener transport. That third pass has no replay PCM and can differ on a replay-dependent warning.

For a labelled omission, read the tracker progression, the aligned gap, its lexical candidate and its confirmation gates in that order. For a labelled vowel, inspect the local head probabilities, alignment interval, gate failures and any replay. The output distinguishes evidence for acoustic, alignment, checker decision, runtime and application failures. Where the recording does not separate explanations it reports uncertainty. Confirm spoken labels and timing by listening to the WAV. A React layout commit records the reader's word-highlight decision. The export does not record the phone screen.

## ZIP schema

Version `tilawah.ai-diagnostics/1`. JSON documents and JSONL streams use UTF-8. JSONL rows carry a session-wide sequence number, elapsed monotonic wall time and the number of inference input samples delivered so far. Use internal frame, sample, word and vowel intervals for the time of the underlying sound. A row written during delayed confirmation or selective replay can refer to much earlier audio. Nonfinite scores are encoded as strings such as `"-Infinity"`.

| File | Contents |
| --- | --- |
| `session.json` | Completion, interruption, version and Git identities, loaded model including hash, reference, device, CPU provider, threads, capabilities, hint/range, sample rate and frame count. |
| `recitation.wav` | Mono IEEE float32 little-endian WAV, at the original inference input rate, before SDK resampling. Its data payload contains the precise samples passed to `pushAudio`. |
| `phonemes.jsonl` | Input packet boundaries, model window ranges, valid frame count, greedy phones and confidence, descriptors for each returned output. Live and selective replay windows have distinct clocks. |
| `acoustic-evidence.bin`, `acoustic-metadata.json` | Original unrounded float32 output tensors, inventory with blank at index zero, shapes, byte order and frame intervals. Float32 log-probabilities use natural logs. The final/intermediate and timing streams have separate frame rates. Auxiliary heads include boundary and quality evidence. |
| `listener.jsonl` | Exact post-decoding checker transport, SNR and effective posterior values. Descriptors for this transport reference float64 or uint8 blocks in the same binary file. Each binary offset is absolute in bytes. |
| `tracking.jsonl` | Acquisition candidates, confidences and costs, holds, original anchor and expected/observed position, recovery, local progression, accepted and rejected decisions. |
| `harakah.jsonl` | Successive word/site visits, text and legal forms, acoustic spans, competing per-head likelihoods, thresholds and evidence, deferred/skipped/assessed outcomes. An unreached-range row identifies the part of a declared practice range never evaluated. The analyser expands it using the pinned reference. |
| `lexical.jsonl` | Active phoneme observations, edit path, visited reference indices, gap evidence, candidates, vetoes and certainty/confirmation reasons. A repeated or already decided candidate is counted separately from a rejected omission. Global word and phoneme indices address the pinned reference, including legitimate variants. |
| `replay.jsonl` | Eligibility, requested intervals, actual backlog, scheduling, original/replayed scores, phones, outcomes and cancellation reasons. |
| `events.jsonl` | SDK emission, app receipt, translation and word mapping, reader receipt/commit, warning preferences and history persistence, keyed by issue and occurrence. |
| `metrics.jsonl`, `performance.json` | Individual native capture, delivery, queue, model, checker, replay and reader measurements. Includes resource samples for process CPU time, memory and thermal status when Android supplies it. Whole-session median and p95 timings use the upper edge of 2% logarithmic bins, capped at the exact maximum. |
| `summary.json` | Captured duration, model, distinct expected/observed words, assessed/skipped vowel sites, candidate and confirmation counts, replay, acquisition and queue statistics. The JSONL streams preserve repeated occurrences and assessment attempts. |

The writer buffers up to 64 KiB per open stream and writes large binary blocks directly. Full captures use more local storage than ordinary recordings. Keep free space for both capture and export. The file picker creates a second copy at export. Loss of storage, process termination before finalization or the RIFF size limit can leave a partial capture. The completion indicator and analyzer surface that condition. Pauses and gaps are recorded on the capture timeline. The WAV preserves exactly what reached inference.

## Verification and scope

Five desktop round trips covered a recorded short-vowel substitution and an omitted word with each tier, plus one induced 450 ms backlog on Lite. Across them, V5 and V6 produced the same public recognition events with full capture on or off. PCM payloads matched inference input bit for bit. Desktop PCM reruns and archived-output replays reproduced every checked event, lexical record and pronunciation decision. Rejected vowel attempts, a replay cancellation and a deterministic rejected omission were exercised. The SDK suite passed 312 tests and the app suite passed 29. [Measurements and reproduction details](verification/v6/validation.json) · [APK identity and signature](verification/v6/android-release.json)

The profiling runs used the same 13-second recording, one CPU inference thread and three warmed samples per setting. With recording off/on, median total processing was 816/802 ms for Lite and 1,061/1,057 ms for Full on this Linux host. The differences are within run-to-run variation. Phone storage speed, native bridge costs, heat and queue growth need a real handset capture. This release supplies no new pronunciation-accuracy estimate. The existing Lite and Full weights, reference, scoring and confirmation thresholds are retained.

The signed release was built for ARM64 on Linux. Clean npm installation and Expo prebuild were checked on Linux. The physical microphone, Android file picker and Windows-hosted release build still require device or host verification. Normal Windows build commands remain:

```powershell
git pull origin main
npm ci
npm ls @tilawa/core
npx expo run:android --variant release
```
