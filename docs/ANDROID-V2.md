# Android AI verification · 6 December 2026

The app and SDK changes are on `main`. The app builds on restoration commit `5b48f78`. It uses Tilawa `2.0.2-tilawah.1` at `f09e97cef70003810adadac9f6db5e7ae41a1fe3`. Both tiers use the on-device ONNX CPU provider. A phone needs a network connection to install its selected model once. [App main](https://github.com/YusufYacoobali/tarteel-comp/tree/main) · [SDK revision](https://github.com/YusufYacoobali/tilawa-ai/commit/f09e97cef70003810adadac9f6db5e7ae41a1fe3) · [Physical-device acceptance checklist](ANDROID-ACCEPTANCE.md)

## Build and regression evidence

A fresh checkout installed 819 packages with `npm ci`. TypeScript and Expo ESLint passed. All 21 app tests passed, including the segmented passage, audio accounting and model lifecycle regressions. A production web export passed the complete 847-page layout sweep and the manual practice, hint, theme and bookmark scenarios.

The API 31 emulator's x86_64 standalone test APK compiled with the updated Kotlin microphone module and bundled Hermes JavaScript. Android signature verification passed. The APK contains ONNX Runtime and Hermes. The generated Expo module list names QuranAudioStreamModule and MainApplication registers OnnxruntimePackage. [Signed emulator APK inventory](verification/v2/android-emulator-build.json)

The Linux source build produced an ARM64 release APK for sideloading (61,945,575 bytes, SHA-256 `1d97f0ed14148f30f78717a27a32fc3ae66b1d37032ae971c0c1ded304b870fe`). Android's signature verifier accepted its v2 signature. The minified APK contains the microphone and ONNX package registrations, the ARM64 ONNX library and the production Hermes bundle. Settings opened in the x86_64 standalone build. The APK uses a local testing key. [ARM64 release inventory](verification/v2/android-release.json) · [Windows release instructions](../README.md#windows-release-build)

### Windows release on a Galaxy A15

`npx expo run:android --variant release` built all four Android ABIs on Windows with CMake 3.31.6 and Ninja 1.12.1, upgraded the existing app in place and launched it on a Samsung SM-A155F running Android 15. The APK was 205,675,108 bytes (SHA-256 `15e5c4995328c9fb50d686e09d967640581853bba39bf83407db966b332c103d`). Settings downloaded and verified Lite and Full. After a cold start with Metro stopped, both models ran on ONNX Runtime CPU with SDK `2.0.2-tilawah.1` and reference `ref-v3`.

The file diagnostics processed the 28.6-second Ya-Sin 36:1–5 fixture. For the paced test, the same WAV was resampled to 16 kHz with a polyphase filter and the passage was set to 36:1:1 through 36:5:3. Each run followed 11 display words, ended at 36:5:3 and reported zero missing frames. [Pinned input and checksum](../scripts/inference-fixtures.sh)

| File test | Lite elapsed | Full elapsed | Lite / Full inference real-time factor |
| --- | ---: | ---: | ---: |
| Free following, original 44.1 kHz WAV, unpaced | 41.2 s | 42.1 s | 1.35 / 1.39 |
| Declared memorisation, 16 kHz WAV, real-time pacing | 28.8 s | 28.8 s | 0.33 / 0.37 |

The reader's Android accessibility hierarchy matched the source text and right-to-left line layout on pages 1 and 2. Physical microphone capture and long-session thermal performance remain separate acceptance checks. [Phone checklist](ANDROID-ACCEPTANCE.md)

## Models and passage support

| Asset | Bytes | SHA-256 |
| --- | ---: | --- |
| Lite release 1 | 24,684,101 | `46a9eb19dd20174dd7236364202f98d6f35027c6aba9e1c550d4ad69f34557af` |
| Full release 1 | 67,805,289 | `755f72bd74d7a1867823ad1a5849c04439454a0fbf571713a49168a01c157f8a` |
| Shared ref-v3 | 8,517,218 | `e99a307aec4fd5d5d5bf8f3ad0d9dcb7f6f92c92f3e98c56a0ece874482d1c37` |

The SDK registry, upstream release manifests and downloaded bytes agreed. The Node filesystem adapter exercised first install, offline reopening, switching, a same-size corrupted model, low disk space, cancellation, redownload, active-model deletion protection and shared-reference retention. The same adapter round-tripped recorded PCM and repaired a journaled partial WAV. The release archive rebuilt from the SDK commit and matched the app's checksum. [Model sources](../src/services/model-registry.ts) · [Lite manifest](https://github.com/yazinsai/tilawa/releases/download/models-v2/tilawa-v2-lite-c16-l128-int8-1.manifest.json) · [Full manifest](https://github.com/yazinsai/tilawa/releases/download/models-v2/tilawa-v2-full-c16-l128-int8-1.manifest.json)

The fork accepts an inclusive ordered pair of WordRefs in addition to its existing single-Surah ayah API. It supplies both bounds to the existing tracker and checker. The research source, synchronization pin, generated SDK, report validators and parity fixtures were updated together. Explicit word range tests check invalid indices, ordering, partial ayahs and cross-Surah starts. Across SDK test runs all 287 tests passed. A contended full run passed 283 and timed out on four cases across three files. Rerunning the parity and runtime suites with a longer wall-clock timeout passed all eight tests, and the isolated local-tracking suite passed all 12, including the relative processing-time guard. Ordinary sessions disable retained acoustic evidence.

## Recognition results

Al-Husary's connected verse recordings and the fork's pinned Ya-Sin WAV were decoded locally. Edited Ya-Sin samples have known edit operations, with approximate cut points inside ayahs. The available material did not include independent teacher annotations for the edits. These results support individual reproducible observations. They do not establish population precision, recall or classification accuracy. No recordings or model weights are redistributed with these reports. [Al-Husary source and upstream license](https://github.com/QuranHub/quran-audio-hafs-husary/tree/b63e1474164a1015ca4a5731f14347229354117e) · [Ya-Sin fixture](https://github.com/YusufYacoobali/tilawa-ai/blob/9ac9e4a01c4424718578d11804b57647273afbb3/web/frontend/e2e/fixtures/multi_036_001_005.wav)

| Genuine or edited input | Lite and Full with production confirmation |
| --- | --- |
| Clean Ya-Sin 36:1–5, free and declared | Both ended at 36:5:3 with zero confirmed warnings. |
| Omitted middle word | Both confirmed an omission at 36:4:2. Both missed the omitted opening word. |
| Substituted middle word | Both reported an omission at 36:4:2. The location agreed with the edit and the class differed. |
| Inserted word | Lite confirmed an added word. Full gave no confirmed warning. |
| Skipped one or multiple ayahs | Both identified a skip at 36:3:1. The app displays the verified location. |
| Self-correction and endings | The immediate correction still left an added-word warning on both tiers. The delayed case left one on Lite. Neither tier confirmed the deliberately wrong or missing final word. |
| Partial starting and ending ayahs | The edited partial 36:4:2–36:5:2 fixture finished at 36:5:2 on both tiers with zero confirmed warnings. |
| Al-Fatihah → Al-Baqarah | Both reached 2:3:8 and followed page 1 to page 2. Inserting the unnumbered Basmala produced a false confirmed skip on both tiers. The numbered Basmala is part of 1:1 in the opening long recording. |
| Al-Anfal → At-Tawbah, Juz 1 → 2, repeated wording in Ar-Rahman | Both reached 9:2:14, 2:142:21 and 55:18:4 respectively. No confirmed warnings. The Juz fixture crossed pages 27 and 28. |

The unchanged audio produced these recognition errors through the SDK on Linux before any microphone, Android bridge or screen rendering participated. Mapped display addresses were recorded alongside native reference addresses. Separating the acoustic model's contribution from the tracker or checker requires labelled acoustic evidence. **Pause between Surahs** offers an explicit workaround for a recited unnumbered Basmala. It drains audio, flushes the previous checker, pauses the microphone and starts the next checker on the same loaded model. Issue IDs are scoped per segment and their times share a continuous recording timeline. [Boundary runs](verification/v2/) · [Edited audio definitions](../tests/inference/recitation.mjs)

### Confirmation policy

Across the 22 edited and clean Ya-Sin cases, Lite with default confirmation left eight confirmed issues and Full left six. With next-word confirmation Lite's added-word warning after the insertion moved from 2,640 ms to 120 ms after first checker evidence. Its delayed-correction warning moved from 2,680 ms to 160 ms. For the immediate self-correction both tiers produced an earlier warning which remained outstanding. On both tiers the multi-ayah skip was then labelled a wrong word. Opening omissions and missing endings still had no confirmed warning. Across final outstanding issues, median first-evidence-to-confirmation time was 5.10 s on Lite with the default and 4.26 s with next-word. Full measured 6.96 s with both policies. The production setting keeps the SDK default. The WAV test screen exposes next-word confirmation for comparisons. These intervals use the checker's audio timestamps and can include evidence accumulation beyond the nominal 2.5-second policy delay. [Case results for both policies](verification/v2/)

## Continuous recitation on Linux

The 30-minute tests start at Al-Fatihah 1:1. A separate 10-minute test starts at the 30-minute offset in the same Al-Husary recording. Each process fed 100 ms blocks from FFmpeg into a single SDK session, checked the exact decoded frame count and awaited the final flush. All four sessions ended normally with zero retained acoustic evidence. The same host was compiling native code and running other tests. RTF is elapsed processing time divided by audio duration and includes host contention. These are unpaced Node measurements.

| Tier | Audio | Input frames at 16 kHz | Last locked word | Wall time | RTF | RSS at first minute / end / peak |
| --- | ---: | ---: | --- | ---: | ---: | --- |
| Lite | 10 min | 9,600,000 | 2:75:13 | 562.8 s | 0.94 | 706 / 756 / 756 MiB |
| Full | 10 min | 9,600,000 | 2:75:13 | 662.5 s | 1.10 | 604 / 621 / 647 MiB |
| Lite | 30 min | 28,800,000 | 2:60:13 | 1,160.8 s | 0.64 | 556 / 676 / 676 MiB |
| Full | 30 min | 28,800,000 | 2:60:13 | 1,687.7 s | 0.94 | 564 / 568 / 587 MiB |

Full exceeded real time in the contended 10-minute run. Lite's 30-minute RSS grew by 120 MiB from the first sample while its used JS heap fell from 246 to 133 MiB. Its final 30-minute RSS was lower than the first sample in the separate 10-minute run. Six-second native and eight-second application buffers bound capture, but this throughput experiment does not measure a phone's queue, startup, heat, battery or screen latency. [Minute-by-minute evidence](verification/v2/)

### 55-minute declared practice

Lite processed the first 55 minutes of the same recording as a single declared cross-Surah session. Production event translation, the memorisation reducer and the bounded application queue handled all 52,800,000 input frames. After the final flush the queue was empty with zero missing frames. Reliable observations visited each printed page from 1 through 19 in order, ending at 2:100:6. The checker produced zero outstanding confirmed issues, three resolved occurrences and eighteen uncertain occurrences. Uncertain occurrences make no contribution to the mistake count.

Elapsed time was 1,984.4 seconds (wall RTF 0.60). Mean inference time for a 100 ms input block was 58.9 ms. The final window's p95 was 141.7 ms. The unpaced driver awaited each block before supplying the next, which accounts for the 100 ms peak queue. RSS at minutes 1, 10, 20, 30, 40, 50 and finish was 527, 464, 576, 599, 610, 618 and 618 MiB. The test recorded view-model page changes. The browser gesture regression separately checked painted page visibility. Recording-to-disk was disabled for this input. [55-minute data and final frame counters](verification/v2/husary-55-declared-lite.jsonl)

## Memory, tracking and session reuse

Twenty consecutive short sessions per tier in one Node process reused one model instance per tier. Every new session began at zero and ended with zero retained acoustic evidence. With explicit GC after each run, Lite RSS at sessions 1, 5, 10, 15 and 20 was 475, 474, 475, 475 and 477 MiB. Full was 645, 646, 645, 646 and 646 MiB. Final JS heaps were 117 and 116 MiB. These short runs show stable post-session memory on this host. The peak native process size and cold start on a phone need direct measurement. [Per-session measurements](verification/v2/model-reuse.jsonl)

The SDK previously allocated a roughly 77,000-entry word lookup for every session to record legacy evidence gaps. The fork allocates it only when that feature is enabled. Normal ref-v3 sessions have no insertion teacher, release their event subscriptions and discard acoustic evidence. Audio queue capacity, the latency window, and diagnostic history are bounded. Process RSS includes the ONNX allocator, shared libraries and V8 heap reservations. RSS can increase while the live JS heap decreases. The minute samples cannot assign each native allocation to a subsystem or establish the absence of a long-session leak. Before the first tracker lock, the research engine retains onset phonemes for its phrase veto. Prolonged off-target speech is a separate case from these successfully locked recordings.

Developer diagnostics records PSS, cumulative process CPU, battery and thermal status at roughly 10-second intervals for up to 360 samples, and up to 512 recent checker state changes. Microphone exports include the actual model, selected and followed passages, locations, hints, audio/evaluated durations and interruption reason. File comparisons record the PCM source fingerprint and run each tier serially. Capture-to-highlight is measured at JS highlight-event delivery. Presentation on the display and acoustic onset to warning require phone observations.

## Capture, revelation and Quran integrity

The Android capture ring holds six seconds of PCM16. Two acknowledged bridge blocks can be in flight. The JS queue admits up to eight seconds shared by sequential inference and recording consumers. Stop drains accepted frames and writes, flushes the SDK, saves the summary and releases the session. The capture tests cover ordering, delayed inference, early acknowledgement, missing frames, a failed consumer, stopping, cleanup and late packets. The saved history distinguishes evaluated time from recorded time. A 15-second journal limits loss of metadata after process death.

The reader reveals a mapped word after a reliable, non-held observation. Mapped split and joined tokens have explicit tests. The code handles later confirmed omissions and separate manual hints. The original 847 pages, 10,769 ayah lines, 6,236 ayahs and 83,668 display tokens passed deterministic import validation with zero unresolved mappings. Chromium at 393 × 852 checked every page's printed line and word boxes. A touch test held the incoming page partly on screen and inspected 15 hidden words in each run. All retained their original printed widths and text with transparent colour, accessibility exclusion and selection blocking. Cancellation returned to page 1 and release settled on page 2 in ivory, dark with roomier reading, and white with reduced motion. [Gesture regression](../tests/conceal-swipe.py) · [Validation manifest](../src/data/generated/manifest.json)

## Reproducing the checks

Use Node 24 and npm 11. Install the Android platform and NDK selected by Expo SDK 58, connect a phone with USB debugging enabled, and run the Android release command. The optional Linux source-build script accepts an ABI and a build variant when React Native's binary repository is unreachable.

```sh
git clone https://github.com/YusufYacoobali/tarteel-comp.git
cd tarteel-comp
npm ci
npm run verify
npx expo run:android --variant release
```

To repeat the Linux checks, install FFmpeg and use the following from the same checkout. The online steps verify the model checksums and the upstream Git blob IDs for the Al-Husary verses. Browser and import checks additionally require Chromium, Playwright and Pillow 13 with RAQM.

```sh
bash scripts/inference-fixtures.sh /tmp/tilawah-fixtures
python tests/inference/husary-fixtures.py /tmp/tilawah-fixtures
npm ci --prefix tests/inference
for tier in lite full; do
  for policy in default next-word; do
    TILAWAH_TIER="$tier" TILAWAH_CONFIRM="$policy" node tests/inference/recitation.mjs /tmp/tilawah-fixtures/cache /tmp/tilawah-fixtures/multi_036_001_005.wav
  done
  node tests/inference/boundaries.mjs /tmp/tilawah-fixtures/cache /tmp/tilawah-fixtures "$tier"
  node tests/inference/endurance.mjs /tmp/tilawah-fixtures/cache /tmp/tilawah-fixtures/husary.flac "$tier" 1800
  node tests/inference/endurance.mjs /tmp/tilawah-fixtures/cache /tmp/tilawah-fixtures/husary.flac "$tier" 600 1800
done
node --expose-gc tests/inference/reuse.mjs /tmp/tilawah-fixtures/cache /tmp/tilawah-fixtures/multi_036_001_005.wav
node tests/inference/endurance.mjs /tmp/tilawah-fixtures/cache /tmp/tilawah-fixtures/husary.flac lite 3300 0 1:1:1-2:130:1
python scripts/import-mushaf.py --check
```

## Distribution rights

The pinned IndoPak text and font retain the upstream credits and notice. The restoration recorded QUL's licensing status as unconfirmed for the exact Taj Company layout. The QUL catalogue endpoint was unavailable from the verification environment on 6 December. The font notice describes conditions on credit, sale and alteration. Permission for store or commercial distribution of this exact edition remains unresolved. [Source inventory and existing rights audit](RESTORATION.md) · [Font notice](../assets/fonts/NOTICE.txt) · [QUL edition 313](https://qul.tarteel.ai/resources/mushaf-layout/313)
