# Android V3 physical-device test release

Listen accepts a starting point anywhere in the Quran. Both visible reading and concealed practice retain the first reliably identified passage. A confirmed departure names the next expected word. The reader keeps waiting there, and a return to that passage resolves the same warning. Manual hints and provisional positions do not reveal skipped words. The 847-page IndoPak text, line breaks and word map are unchanged.

The app ships the on-device SDK as a checksum-locked npm archive. Lite and Full use the existing int8 Zipformer weights and shared Hafs ref-v3. Download each model once in Settings, then both can be used offline. The app's packaging script pins the complete SDK commit, and the package's SOURCE.json records the authoritative engine commit and file hashes. [SDK pin](../scripts/package-sdk.sh) · [Archive checksum](../vendor/SHA256SUMS) · [Model hashes](../src/services/model-registry.ts)

## Test on your phone

Install the ARM64 APK from this repository's Android V3 test release. It uses the Expo Android development signing certificate for sideloading. [Download APK](https://raw.githubusercontent.com/YusufYacoobali/tarteel-comp/v3-strict-hifdh-android.1/releases/Tilawah-V3-arm64.apk) Android also supports installing over a compatible signed build with `adb install -r Tilawah-V3-arm64.apk`. If Android reports a signing mismatch, build the same sources with your existing signing key to retain your app data.

1. In **Settings**, install Lite and Full and select Lite. Open **Developer diagnostics** and enable microphone resource measurements. Return to the reader and press **Listen**. Recite a distinctive passage on the open page. Finish the session, open a different page and start a new session reciting that same passage. Check the acquired anchor in each report.
2. Recite Al-Baqarah 2:4–5, deliberately continue with Aal-Imran 3:3–4 and return to Al-Baqarah 2:6–7. Inspect the expected word, warning and correction. In concealed practice, verify the unrelated text stays concealed. Repeat with a distant passage inside Al-Baqarah.
3. Repeat a word and an ayah, substitute an entire word, omit one word, then skip an ayah. Return and recite the missing portion. Compare the revealed words, history and playing time of each warning with what you said.
4. Record a correct reading and separate deliberate Fatha, Kasra and Damma substitutions at a word-internal vowel between clear consonants. In Developer diagnostics select each mono PCM WAV, enter its exact practice range, enable **Include experimental vowel evidence in export**, and use **Compare Lite and Full**. Save the diagnostics JSON locally. For the file picker, use a WAV accessible in Android Files. Listen to the recordings alongside the evidence intervals. Normal practice does not grade vowels in this release.
5. Compare slow and fast recitation, a pause, and a longer Surah on the phone. Repeat your usual recitation with Full. For a controlled comparison use the **same file** with real-time pacing at one thread first. Compare two and four threads in the file test, recording queue, heat, battery and UI behaviour separately. Finish and check the recording, summary and revision history.
6. Recite continuously from Al-Fatihah into Al-Baqarah with and without the optional inter-Surah Basmala. Try Al-Anfal into At-Tawbah without one. The manual pause at Surah boundaries remains available.

**Save diagnostics JSON** uses the Android file picker. Recordings and detailed acoustic reports stay on the phone. The file test can use a local recording you choose. The exported report includes selected and actual tier, CPU threads, anchor, next and observed positions, warning history, stage timing, queue and resources when available. [Device diagnostics](../src/app/diagnostics.tsx)

## Recognition and warning measurements

| Recorded scenario | First reliable lock before → after, both tiers | Unrelated committed positions before → after, Lite / Full |
| --- | ---: | --- |
| Ya-Sin, matching page hint | 6.3 → 5.3 s | 0 / 0 → 0 / 0 |
| Ya-Sin with Al-Baqarah displayed | 6.3 → 6.3 s | 0 / 0 → 0 / 0 |
| Al-Baqarah → Aal-Imran → return | 5.5 → 4.2 s | 27 / 30 → 0 / 0 |
| Al-Baqarah → 2:120–121 → return | 5.5 → 4.2 s | 46 / 46 → 0 / 0 |

Each departure produced one confirmed warning at **2:6:1** and no additional confirmed mistakes. During the inserted speech there were zero accepted position changes. Wrong-Surah confirmation took **5.2 s Lite / 7.1 s Full**. The within-Surah jump took **7.7 s / 4.5 s**. Confirmation across these four trials had a median of 6.15 s and nearest-rank p95 of 7.7 s. Returning to the correct audio resolved the same warning in 5.6–6.0 s. Both tiers followed through 2:7:12. The 1–2 second first-lock target and consistently immediate correction remain open.

The before and after runs used identical 16 kHz mono files and the same Lite and Full weights. The clean recording covers Ya-Sin 36:1–5. The two departure recordings start with Al-Baqarah 2:4–5, insert either Aal-Imran 3:3–4 or Al-Baqarah 2:120–121, and then return to 2:6–7. The unrelated-position count measures committed words outside the expected range. The stricter after-test also checks that the engine does not reveal 2:6 or later while the inserted audio is playing and that the original deviation resolves. The departure latency uses the start of the inserted clip, including any leading silence. There were no private user recordings or phone diagnostic exports available for this comparison. [Baseline](verification/v3/baseline.jsonl) · [Strict runs](verification/v3/strict.jsonl)

The eight recorded boundary runs reached the expected ending word with zero confirmed warnings. They cover Al-Fatihah into Al-Baqarah with and without the unnumbered Basmala, Al-Anfal into At-Tawbah, and the repeated verses of Ar-Rahman. The numbered opening Basmala remains part of Al-Fatihah. [Boundary traces](verification/v3/boundaries.jsonl)

| Ya-Sin edit | Lite | Full |
| --- | --- | --- |
| Clean reading | No outstanding warning | No outstanding warning |
| Repeated ayah | No outstanding warning | No outstanding warning |
| Single-word omission | omitted word at 36:4:2 | omitted word at 36:4:2 |
| Added word | added word at 36:4:1 | No outstanding warning |
| Substituted word | omitted word at 36:4:2 | omitted word at 36:4:2 |
| Two complete ayahs omitted | skipped passage at 36:3:1 | skipped passage at 36:3:1 |
| Immediate self-correction | added word at 36:4:1 | added word at 36:4:1 |
| Restart within the ayah | No outstanding warning | No outstanding warning |

The two-ayah skip raised a warning while the cursor remained at 36:2:2 and the missing ayahs remained concealed. Both models misclassified one word substitution as an omission and left a false addition after the immediate self-correction. Full also missed the inserted word. These lexical outcomes were present in the baseline. The real-speech cases are edited excerpts from one reciter. They are too small to establish a population false-warning rate. [V3 traces](verification/v3/lexical.jsonl) · [V2 edit results](verification/v2/)

| Tier | First checker evidence to confirmation, median / p95 before | Median / p95 after |
| --- | ---: | ---: |
| Lite | 3.32 / 7.04 s (5 warnings) | 3.32 / 6.00 s (5 warnings) |
| Full | 5.14 / 7.04 s (4 warnings) | 4.62 / 6.00 s (4 warnings) |

These intervals start at the first checker event for each outstanding issue. A skip can be announced and confirmed in one decision after several seconds of acoustic evidence. The departure table separately times warnings from inserted speech.

## Where time is spent

On 20 timed words, each tier committed 18 word positions. The two opening words preceded the reliable lock. Stable median latency did not improve on this fixture. The next-ayah evidence check had a measurable cost on its first word. The 95th percentile among the 18 words is the slowest observation.

| Tier, one CPU thread | First lock before → after | Spoken onset to committed word, median before → after | p95 before → after |
| --- | ---: | ---: | ---: |
| Lite | 5.55 → 4.55 s | 635 → 667 ms | 1948 → 2510 ms |
| Full | 5.55 → 4.55 s | 610 → 676 ms | 1948 → 2510 ms |

| Tier | Threads | Wall real-time factor before → after | ONNX mean / p95 after | Tracker / checker p95 per evidence cell after | Projected peak queue after | CPU time / peak process RSS after |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Lite | 1 | 0.10 → 0.07 | 16.5 / 26.2 ms | 2.0 / 5.4 ms | 0 ms | 3.4 s / 546 MiB |
| Lite | 2 | 0.10 → 0.09 | 19.8 / 29.7 ms | 3.9 / 7.8 ms | 20 ms | 7.1 s / 539 MiB |
| Lite | 4 | 0.14 → 0.17 | 40.4 / 84.2 ms | 10.4 / 28.8 ms | 492 ms | 16.6 s / 536 MiB |
| Full | 1 | 0.21 → 0.29 | 70.2 / 183.9 ms | 21.8 / 33.4 ms | 407 ms | 7.4 s / 574 MiB |
| Full | 2 | 0.58 → 0.28 | 72.4 / 159.6 ms | 23.4 / 18.6 ms | 289 ms | 10.8 s / 564 MiB |
| Full | 4 | 0.31 → 0.31 | 79.0 / 176.2 ms | 12.7 / 39.9 ms | 308 ms | 22.6 s / 582 MiB |

These paired host runs alternated SDK versions on a shared Linux machine. CPU contention varied. Raw results include mean, median and p95 per stage for both versions. Hardware power, temperature, live queues, touch responsiveness and Android capture-to-render latency require the phone.

On the same file the visible-reader event simulation provided a provisional first word after 2.35 s / 2.35 s (Lite / Full). Provisional UI events remain separate from committed progress and concealed-word revelation. This measurement stops at the app event. [Reader event traces](verification/v3/reader-preview.jsonl)

The word-timing fixture concatenates publicly recorded, isolated words from Al-Baqarah 2:4–5. Each file has a known word address. A 10 ms RMS gate supplies approximate audible boundaries. The event timestamp here is the amount of audio supplied when recognition fires. An event can occur during a long word, so end-to-event can be negative. Percentiles only include words with a committed position. The raw traces include unrecognized words and hashes. The input is unpaced, queue depth is a projected real-time backlog, and process peak RSS and CPU time belong to desktop Node. [Before](verification/v3/word-latency-before.jsonl) · [After](verification/v3/word-latency-after.jsonl)

Android uses its audio sample clock, native monotonic timestamps and the JS monotonic clock. Diagnostics distinguish native capture and dispatch, bridge receipt, inference queue and block time, feature extraction, ONNX, decode, tracker, checker, app receipt and the reader's React layout commit. A hardware AudioRecord timestamp is used when available and the report identifies fallback timing. Capture-to-render associates the event's acoustic evidence timestamp with the commit. True spoken-word onset still requires labelled audio. Resource reports include process CPU, PSS, thermal status and battery readings when Android supplies them.

The reported eight-word delay has no matching physical-phone trace. These host runs cannot establish its cause. A growing live queue would point to throughput. A small queue with a late position points toward evidence or decoding delay. A prompt position followed by a late commit points toward rendering. The earlier Galaxy A15 measurements concern V2. The normal runtime retains the one-thread CPU provider. The model consumes roughly 450 ms of features per 320 ms advance. Hardware acceleration, shorter native packets and a new decoder have no measured device advantage in this study. [Earlier Galaxy A15 measurements](ANDROID-V2.md)

## What the vowel experiment shows

The experimental Hafs checker uses both surrounding consonants, the same local CTC frames for each candidate and the complete final output distribution. It compares Fatha, Kasra, Damma and absence, tests legal reference forms, checks intermediate-head support and signal quality, and can abstain. Ref-v3 supplies the phonetic forms independently of the printed IndoPak text. Word-initial and word-final sites and context-sensitive sites without stable flanks remain ungraded. Waqf, wasl, tanween, sukoon, shaddah, inter-word assimilation and Tajweed have no production grading claim.

On one ordinary reading of Al-Baqarah 2:4, all 28 aligned short-vowel sites per tier agreed with the reference in the greedy decode. A separate experiment used paired, independently sourced recordings of two actual Quran words with different short vowels and otherwise matching nominal phonemes. Each direction has two contrasts and two matched controls per model. The audio has no independent human annotations of intentional learner errors. These counts measure candidates on these files. They cannot establish production precision or recall. [Word evidence](verification/v3/vowels.jsonl) · [Paired evidence, exact acoustic probabilities and alignment](verification/v3/vowel-pairs.jsonl)

| Expected → spoken | Lite candidates / contrasts | Full candidates / contrasts |
| --- | ---: | ---: |
| Fatha → Kasra | 2 / 2 | 2 / 2 |
| Fatha → Damma | 0 / 2 | 0 / 2 |
| Kasra → Fatha | 2 / 2 | 1 / 2 |
| Kasra → Damma | 1 / 2 | 2 / 2 |
| Damma → Fatha | 1 / 2 | 1 / 2 |
| Damma → Kasra | 1 / 2 | 1 / 2 |

Both tiers flagged 7 of 12 contrasts and 0 of 12 matched controls. On all five missed Lite contrasts the greedy site still contained the nominal alternative. On Full, four of the five misses had the nominal alternative at the aligned spike. Conservative flank, legal-form or cross-head gates rejected these samples or left the site unaligned. The other Full sample aligned to Kasra at the nominal Fatha site. Its highest final probability there was Kasra (0.818), with Fatha at 0.085. These are acoustic probabilities at an aligned frame. No calibrated correctness percentage is available.

**Model decision.** The existing weights distinguish several contrasts that the old word checker ignored. The strongest current evidence points to alignment and decision thresholds as the first places to work. The one discrepant Full decode cannot determine a systematic acoustic limitation. Keep both weights. No training was started. Validate next with consented natural and deliberate errors transcribed as actually spoken, independently timestamped and adjudicated by qualified Hafs listeners. Separate development and held-out speakers. Include varied speeds, noise, connection, stopping, all six substitutions and correct controls. Calibrate on development audio, then publish precision, recall and false warnings for each model and substitution on the sealed evaluation set. Consider fine-tuning only if held-out speech repeatedly favours the wrong competing vowel after local posterior scoring and alignment review.

## Android build and reproduction

The standard Windows workflow uses Node 24, the Expo-selected Android prerequisites and the repository root.

```powershell
npm ci
npx expo prebuild --platform android --no-install
npx expo run:android --variant release
```

The existing Windows plugin registers its short CMake build path before Android configures the app. This release was built on Linux for arm64-v8a. Clean Expo prebuild, the packaged native libraries, release signing and bundled reader assets were checked here. A V3 Windows install, fresh live microphone run, sustained thermal measurements and battery impact await physical-device testing. [Build verification](verification/v3/android-release.json) · [Windows Gradle plugin](../plugins/with-windows-cmake.js)

All 304 SDK tests passed, including the 17 strict tracking and vowel tests. All 25 app tests passed. The published package passed its Node runtime and type checks. A second package build from an archive of the exact SDK commit produced an identical SHA-256.

The benchmark requires Node 24, Python 3, ffmpeg, the verified model cache and a checkout of the engine for the existing Ya-Sin fixture. From the app root, install the file-test dependencies, prepare the public material and select the appropriate SDK installation for each comparison.

```sh
npm ci --prefix tests/inference
python tests/inference/strict-fixtures.py "$AUDIO"
python tests/inference/word-fixtures.py "$AUDIO" "$ENGINE/packages/tilawa-core/assets/ref-v3.json"
TILAWAH_STRICT_ASSERT=1 node tests/inference/strict-bench.mjs "$CACHE" "$ENGINE/web/frontend/e2e/fixtures/multi_036_001_005.wav" "$AUDIO" lite 1
node tests/inference/word-timing.mjs tests/inference "$CACHE" "$AUDIO" lite 1
node tests/inference/vowels.mjs "$CACHE" "$AUDIO/002004.wav" lite 2 4
node tests/inference/vowel-pairs.mjs "$CACHE" "$AUDIO" lite
```

Repeat for Full and use 1, 2 and 4 for the timing comparison. For the before-run use the package and lockfile from app commit bb49514 and the same benchmark scripts and fixture hashes. Set the first argument to word-timing to that separate Node installation. Disable the strict assertions for the before-run. The fixture preparation scripts pin upstream recording revisions. [Verse sources](../tests/inference/strict-fixtures.py) · [Individual word sources](../tests/inference/word-fixtures.py)
