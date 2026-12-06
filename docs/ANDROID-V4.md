# Tilawah V4 Android phone test release

Both Lite and Full now check internal Hafs short vowels automatically in visible reading, concealed memorisation and local WAV replay. The first reliable location anchors the session. Listen can start on any page. Confirmed vowel warnings identify the word, the expected vowel and the sound the checker recognized. Long-press the word to inspect it. Each site has its own warning and recording interval. A later correct reading can clear the warning while retaining the correction in history.

This is a physical-device test release. Coverage of genuine learner mistakes remains unmeasured. The recorded-word results below show how much the models can miss, particularly when the same word is embedded in a passage.

## Test it on your phone

1. Install the ARM64 APK. It is signed for sideload testing with the same Expo development certificate as V3. Android can update a compatible installation in place with `adb install -r Tilawah-V4-arm64.apk`. [Download APK](../releases/Tilawah-V4-arm64.apk)
2. Download Lite and Full once in Settings. Select Lite, open the Mushaf and press **Listen**. Recite correctly, then finish. Open a different page and recite the same passage again. Compare the first visible word and the original anchor. An ambiguous opening can show provisional progress on the displayed page.
3. In a new session, recite several correct words, deliberately change an **internal** Fatha to Kasra or Damma, and continue. Repeat for Kasra and Damma, then recite the affected word correctly. Try the same phrase in concealed practice. Check the word underline, the inspection sheet, session summary and recording timestamp. A request to repeat carries no confirmed mistake count.
4. Recite Al-Baqarah 2:4–5, switch to Aal-Imran 3:3–4 and return to 2:6–7. Repeat with a distant Al-Baqarah ayah. Check the Mushaf stays at the expected passage. Try one missing word, an added word, repeated ayahs, stopping and continuing, and a short and a sustained passage at your normal pace.
5. Repeat with Full. Developer diagnostics can compare a single saved WAV on both models with the same timing and thread count. **Save diagnostics JSON** exports locally. **Include detailed vowel evidence in export** adds scores to WAV reports. Normal microphone feedback works with diagnostics off. Keep the recording and its intended/actually spoken vowel labels together for comparisons.

## How a word is judged

The listener supplies the complete 38-token distribution to the vowel checker. The lexical checker retains its top-five input. At an internal site the pronunciation checker compares three short vowels and absence between aligned consonants. It evaluates permissible Hafs forms, signal quality, local CTC likelihood, onset evidence and the intermediate and timing heads. A voiced vowel spike corroborated at higher temporal resolution can separate a real substitution from blank uncertainty. Conflicting or poorly localized evidence can produce a request to repeat or an abstention. These heads share an encoder and their scores are uncalibrated.

Confirmation requires strong evidence on a word with the expected consonant skeleton. A weak, partial or reinterpreted visit can be reconsidered. A new acoustic visit can correct a previous warning. Word-initial/final vowel decisions and sites varying with waqf, wasl or assimilation are excluded from confirmed grading. Inserted and omitted internal short vowels can be assessed provisionally. The acoustic model weights and the printed IndoPak text are unchanged. The SDK identifies the pronunciation checker in its capability event separately from the acoustic model manifest.

## Measurements

### Internal vowels on identical recorded words

Each row has two original contrasts per model. V3 emitted zero ordinary vowel events. An isolated candidate is a scorer result with the target supplied. The last two columns count normal SDK sessions that emitted a confirmed warning at the correct word, site and direction. “With context” uses the same replaced word files inside a phrase. Counts are recording-level observations.

| Expected → spoken | Isolated Lite, V3 → V4 | Isolated Full, V3 → V4 | With context, Lite | With context, Full |
| --- | ---: | ---: | ---: | ---: |
| Fatha → Kasra | 2/2 → 2/2 | 2/2 → 2/2 | 0/2 confirmed, 0 provisional only | 1/2 confirmed, 0 provisional only |
| Fatha → Damma | 0/2 → 2/2 | 0/2 → 2/2 | 0/2 confirmed, 0 provisional only | 0/2 confirmed, 0 provisional only |
| Kasra → Fatha | 2/2 → 2/2 | 1/2 → 1/2 | 1/2 confirmed, 0 provisional only | 0/2 confirmed, 0 provisional only |
| Kasra → Damma | 1/2 → 2/2 | 2/2 → 2/2 | 0/2 confirmed, 0 provisional only | 0/2 confirmed, 1 provisional only |
| Damma → Fatha | 1/2 → 1/2 | 1/2 → 1/2 | 0/2 confirmed, 1 provisional only | 1/2 confirmed, 1 provisional only |
| Damma → Kasra | 1/2 → 2/2 | 1/2 → 1/2 | 1/2 confirmed, 1 provisional only | 1/2 confirmed, 1 provisional only |

**Lite** confirmed the intended vowel in 2 of 12 edited contexts and issued 0 confirmed vowel warnings across 12 correct control sessions. Altered word onset to confirmation, median / p95, was 1.40 / 1.80 s (2 observations).

**Full** confirmed the intended vowel in 3 of 12 edited contexts and issued 0 confirmed vowel warnings across 12 correct control sessions. Altered word onset to confirmation, median / p95, was 1.01 / 3.26 s (3 observations).

**Additional words.** This second set uses different nominal pairs and the same recorded-word source. Its small groups and shared reciter preclude independent learner calibration. Insertions and omissions have provisional status in ordinary reading.

| Model | F→K | F→D | K→F | K→D | D→F | D→K | Omitted short vowel | Additional short vowel | Wrong candidates on matched control sites |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Lite | 3/3 | 1/3 | 3/3 | 1/3 | 3/3 | 3/3 | 5/6 | 0/6 | 0/30 |
| Full | 2/3 | 1/3 | 3/3 | 1/3 | 3/3 | 3/3 | 5/6 | 0/6 | 0/30 |

**Previously missed sites.** The following gates are evaluated on the original isolated evidence. At Fatha→Damma 2:85:31 both tiers decoded Damma. The intermediate head disagreed, while the timing head supported the substitution. At 2:112:4 V3 refused the identical consonants on either side. V4 can score them when there are two separate consonant spikes with an intervening vowel.

| Tier | Expected word | V3 rejection | V4 site decision |
| --- | --- | --- | --- |
| Lite | 2:85:31 | final margin, intermediate disagreement | candidate |
| Lite | 2:112:4 | identical consonant flanks | candidate |
| Lite | 2:23:12 | runner-up separation | candidate |
| Lite | 2:48:10 | weak greedy flank | weak consonant flanks |
| Lite | 2:139:6 | runner-up separation | candidate |
| Full | 2:85:31 | final margin, intermediate disagreement | candidate |
| Full | 2:112:4 | identical consonant flanks | candidate |
| Full | 2:11:9 | weak greedy flank | weak consonant flanks |
| Full | 2:48:10 | consonant alignment | consonant alignment |
| Full | 2:196:63 | weak greedy flank | weak consonant flanks |

[Per-word and per-head evidence](verification/v4/word-pairs.jsonl) · [Additional contrasts and controls](verification/v4/additional-pairs.jsonl) · [Ordinary SDK events](verification/v4/ordinary-sessions.jsonl) · [Identical sessions on V3](verification/v4/ordinary-sessions-v3.jsonl)

In the 12 edited passages, Lite's last assessment favoured the expected vowel five times, abstained twice because the alternatives were too close, and returned no score at one target site. Two more sites prompted only a repeat. Full favoured the expected vowel twice, abstained twice and returned no score at two sites. Three more sites prompted only a repeat. For Fatha→Damma specifically, both Lite scores favoured Fatha. Full heard Damma at one site with insufficient separation and a disagreeing intermediate head. It returned no assessment at the other site. Enabling evidence export produced the same events, audio timestamps and acquisition results as ordinary recognition in all 48 runs. [Contextual evidence for every site](verification/v4/contextual-vowel-evidence.jsonl)

### Acquisition, following and deviation timing

| Tier | Reliable acquisition on 12 contextual clips, median / p95 seconds, V3 → V4 | First visible preview where available, V3 → V4 | Timed word onset to accepted event, median / p95 ms, V3 → V4 |
| --- | --- | --- | --- |
| Lite | 4.91 / 10.05 → 4.91 / 10.05 | 1.26 / 1.40 s (12/12) → 0.96 / 1.11 s (12/12) | 667 / 2510 → 667 / 1959 |
| Full | 4.75 / 10.05 → 5.11 / 10.05 | 1.34 / 3.38 s (12/12) → 1.03 / 1.11 s (12/12) | 676 / 2510 → 676 / 1259 |

On continuous Ya-Sin, Lite committed 2 → 3 of the five independently cut ayah-opening words. Their approximate audible onset to committed event, median / p95, changed from 1298 / 2051 to 1082 / 1724 ms. The first word became available as a provisional visible highlight at 5.30 → 1.78 s on the supplied-audio clock.

On continuous Ya-Sin, Full committed 3 → 4 of the five independently cut ayah-opening words. Their approximate audible onset to committed event, median / p95, changed from 1647 / 2051 to 1201 / 1724 ms. The first word became available as a provisional visible highlight at 5.30 → 1.78 s on the supplied-audio clock.

The 20-word test times separately recorded Al-Baqarah 2:4–5 words. The acquisition test uses the opening of 12 contexts of genuine recorded words. The five Ya-Sin observations use coarse verse cut points with an energy gate, without model-derived onset labels. The provisional figure is event availability for the visible reader. Rendering and capture delays on a phone are additional. The file begins with audio above the energy gate. Ya-Sin also occurs at 37:130, and Al-Baqarah 2:4 shares its opening with 6:92. The checker waits for contrary locations to separate before it commits. Acoustic backfill only reveals fully matched opening words.

| Departure | Tier | Audible foreign word to confirmed warning (s), V3 → V4 | Audible return to resolution (s), V3 → V4 | Unrelated committed positions, V3 → V4 |
| --- | --- | ---: | ---: | ---: |
| wrong-continuation | Lite | 4.45 → 4.45 | 4.51 → 4.51 | 0 → 0 |
| same-surah-jump | Lite | 6.10 → 5.20 | 4.61 → 4.61 | 0 → 0 |
| wrong-continuation | Full | 6.35 → 6.35 | 4.21 → 4.21 | 0 → 0 |
| same-surah-jump | Full | 2.90 → 2.90 | 4.21 → 2.31 | 0 → 0 |

Both cross-Surah and within-Surah jumps retained the expected sequence. The eight Basmala, At-Tawbah and repeated-verse regression runs had 0 confirmed warnings in 10.3 combined minutes across the two tiers. V3 also had zero. [Deviation traces](verification/v4/strict.jsonl) · [Boundary controls](verification/v4/boundaries.jsonl) · [Continuous timing before](verification/v4/continuous-before.jsonl) · [After](verification/v4/continuous-after.jsonl)

### Word mistakes and corrections

| Recorded edit | Lite V4 | Full V4 |
| --- | --- | --- |
| added word | added word at 36:4:1 | No outstanding warning |
| middle substitution | wrong word at 36:4:2 | wrong word at 36:4:2 |
| middle omission | omitted word at 36:4:2 | omitted word at 36:4:2 |
| skipped passage | skipped passage at 36:3:1 | skipped passage at 36:3:1 |
| self correction | No outstanding warning | added word at 36:4:1 |
| middle restart | No outstanding warning | No outstanding warning |
| omitted word | omitted word at 36:1:1 | omitted word at 36:1:1 |
| missing ending | No outstanding warning | No outstanding warning |
| wrong ending | No outstanding warning | No outstanding warning |

V3 missed the declared opening omission on these fixtures. Late acquisition during a free start supplies no evidence of an opening omission. An exact declared range now exposes an incomplete ending in the session summary when recognition stops short. The evidence for a confirmed final lexical error is often insufficient. [Historical V3 results](ANDROID-V3.md) · [V4 lexical traces](verification/v4/lexical.jsonl)

### Host throughput and queue

| Model | CPU threads | Wall real-time factor V3 → V4 | V4 ONNX mean / p95 ms | V4 tracker / checker p95 ms | V4 CPU s / peak RSS MiB | Projected peak queue ms V3 → V4 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Lite | 1 | 0.37 → 0.24 | 52.4 / 168.8 | 21.8 / 42.1 | 6.2 / 541 | 447 → 313 |
| Lite | 2 | 0.28 → 0.26 | 57.8 / 107.8 | 36.8 / 37.6 | 9.2 / 540 | 239 → 351 |
| Lite | 4 | 0.30 → 0.24 | 54.5 / 127.5 | 23.9 / 35.7 | 13.7 / 541 | 204 → 351 |
| Full | 1 | 0.24 → 0.17 | 40.3 / 99.3 | 16.1 / 19.4 | 4.9 / 578 | 273 → 197 |
| Full | 2 | 0.11 → 0.11 | 26.3 / 58.2 | 9.6 / 9.7 | 8.6 / 574 | 211 → 171 |
| Full | 4 | 0.18 → 0.20 | 45.5 / 98.7 | 14.3 / 32.6 | 22.4 / 594 | 478 → 275 |

The thread sweep alternated versions on identical input on a shared four-CPU Linux allocation. CPU contention, RSS and projected queue are host measurements. The real Android queue, heat and battery remain unmeasured. ONNX retains its 450 ms window and 320 ms advance. Word-evidence delay is visible even when the host queue drains. The physical eight-word delay cannot be attributed to a single stage from these files. The diagnostics report measures native capture, delivery, ONNX, tracker, checker, Harakah scoring and layout commit separately. [V3 host results](verification/v4/threads-before.jsonl) · [V4 host results](verification/v4/threads-after.jsonl)

A separate one-thread run of the same 20 words enabled the SDK timing callback. Lite's acoustic decoding p95 went from 0.31 to 0.32 ms per inference step. Full went from 0.37 to 0.49 ms. V4's internal vowel assessment took 0.18 ms mean / 0.45 ms p95 on Lite and 0.22 / 0.49 ms on Full per assessment. The decoding measurements include posterior extraction and head handling. Checker time includes vowel assessment, and listener time includes ONNX. These overlapping measurements should be read individually. [V3 stage timings](verification/v4/stage-before.jsonl) · [V4 stage timings](verification/v4/stage-after.jsonl)

## What the audio establishes

Each nominal minimal pair uses two authentic recordings of different Quran words. The ordinary-session test inserts the alternative recording between the target's five preceding and two following words where available. Its matched control uses the expected recording in the same context. The inserted file's audible onset is the start of the altered word. The vowel's acoustic interval is reported on the SDK audio clock. Both clocks differ from arrival at a phone screen. The larger word-level comparison includes additional and omitted vowels. A substitution with reversed target and spoken addresses can reuse recordings. The fixture selector, source commit and hashes are available for reproduction. No personal audio is distributed. [Fixture source](../tests/inference/word-fixtures.py) · [Ordinary-session benchmark](../tests/inference/harakah-session.mjs)

To reproduce, use Node 24, run `npm ci --prefix tests/inference`, and use the fixture setup below. `ENGINE` is the AI checkout, `CACHE` is the local model cache and `AUDIO` is a writable fixture directory. Repeat the two Node commands with `full`. Use a separate audio directory with `--extended` for the additional contrasts. To reproduce V3 ordinary sessions with the same script and audio, install the inference lockfile from app commit `534d8a9e83ccf3d89e41a9d8a5ffecb7de18394f` alongside the benchmark in a separate checkout.

```sh
python tests/inference/word-fixtures.py "$AUDIO" "$ENGINE/packages/tilawa-core/assets/ref-v3.json" --contexts
node tests/inference/harakah-session.mjs "$CACHE" "$AUDIO" lite
node tests/inference/word-timing.mjs tests/inference "$CACHE" "$AUDIO" lite 1 --stage-detail
```

The licensed Al-Ikhlas dataset contains 1,506 expert-reviewed submissions. Its published annotations include word-level vowel issues but do not uniformly name the vowel actually spoken. This workspace had no mounted learner-audio volume or user recordings. The public fixture-builder repository excludes the audio. Other research inventories for RetaSy and QuranMB list no clear redistribution licence. No independent learner precision or recall, or claim to the 90% / 80% targets, follows from these recordings. [Dataset DOI](https://doi.org/10.17632/sxtmmr6mvk.1) · [Engine dataset inventory](https://github.com/YusufYacoobali/tilawa-ai/blob/main/docs/benchmarks/public-error-sets-v1.md) · [Public fixture builder](https://github.com/AmmarAbdoh/Hafiz-Quran-App/blob/main/scripts/tasmee/build-ikhlas-fixtures.mjs)

**Model decision.** Keep the current Lite and Full weights. Changing word context can change the final head's decoded vowel even for identical recorded word audio. Timing evidence and better localization recover some cases. The available data cannot establish whether fine-tuning is necessary. The repository has teacher/student training and mobile export scripts, and the export example expects a trainable PyTorch checkpoint on a Modal volume. There was no compatible training checkpoint in the checkout. No training was run. An evaluation suitable for deciding this needs independent speakers for development and held-out testing, actual spoken vowels transcribed and timestamped by Hafs reviewers, correct controls, all six substitution directions, pauses and connected speech. The existing weights should be reconsidered if targeted sites systematically favour the expected vowel across all heads on that held-out audio. [Mobile export](https://github.com/YusufYacoobali/tilawa-ai/blob/main/modal/v2_student_export.py)

## Build and provenance

The app pins SDK commit `f430fb50c9ef56b391373686b04524c40c7c7f24`, which records authoritative engine commit `edc1cd08d20c85712709698a3e1de588faf8e498`. Repackaging from the pushed SDK revision reproduced the archive checksum. The SDK passed all 308 tests, package type checks, runtime smoke tests and the 64-file source synchronization check. The app passed type checking, lint and all 27 tests, including its 847-page geometry check. A clean npm install and Expo prebuild applied the Windows CMake plugin. The release build on Linux produced a 62,011,135-byte ARM64 APK. Verification covered the APK signature, native microphone and ONNX registration, embedded JavaScript and archive integrity.

Native ONNX uses the CPU with one thread by default. Heat, battery, microphone queue growth, capture-to-layout timing and the user's own recitation still require a physical Android phone. The Windows commands below were checked through prebuild on Linux. Execution on a Windows host remains unverified.

```powershell
npm ci
npx expo prebuild --platform android --no-install
npx expo run:android --variant release
```

[SDK pin](../scripts/package-sdk.sh) · [SDK archive checksum](../vendor/SHA256SUMS) · [APK verification](verification/v4/android-release.json) · [Windows prerequisites](../README.md#windows-release-build)
