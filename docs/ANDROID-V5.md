# Tilawah V5 Android phone test release

V5 confirmed the intended short-vowel substitution in 20 of 24 model runs on the original edited passages, up from 5 in V4. On 18 additional substitutions, Lite confirmed 17 and Full confirmed 16. All 42 matched correct contexts per tier and four continuous correct recordings per tier produced zero confirmed short-vowel warnings. These fixtures use words from the same reciter. Genuine learner accuracy and physical-phone latency still need measurement.

## Try both models on Android

1. Install the ARM64 test APK over a compatible V3/V4 installation. With USB debugging enabled, use `adb install -r Tilawah-V5-arm64.apk`. [Download the APK](../releases/Tilawah-V5-arm64.apk)
2. Select Lite in Settings. If needed, download Lite and Full once. Open the Quran, press **Listen**, recite normally and finish. Repeat from another page. Visible reading, concealed AI practice and local WAV testing share the same on-device checker.
3. In separate sessions, deliberately change an internal Fatha, Kasra and Damma in a known word, then continue for two words. Inspect the affected word and repeat it correctly. Check the expected/heard vowel, recording timestamp and correction history. A request to repeat has no confirmed mistake count.
4. Try an incorrect full word, a skipped or repeated ayah, and Al-Baqarah 2:4–5 followed by Aal-Imran 3:3–4. Return to Al-Baqarah 2:6. Check that the expected passage stays visible and concealed practice reveals only accepted words. Try natural stopping, slow and fast readings, then a longer Surah on the phone.
5. Select Full and repeat. For a controlled comparison, choose the **same local WAV** in developer diagnostics and run each model. **Save diagnostics JSON** keeps the report on the phone. The optional detailed vowel export includes acoustic scores. To supply an evaluation case, keep the local WAV and reports together with the Quran reference, actually spoken vowel, expected vowel, time, pause/continuation and an anonymous speaker ID. The app does not upload audio.

## Why the checker changed

In V4 the final target assessment on the original clips correctly confirmed 5 substitutions. On the remaining 19 it heard the alternative without confirming 9, favoured the expected vowel on 7 and returned no target assessment on 3. For example, both tiers failed to confirm the substitution at 2:4:4 despite evidence for Fatha. At 2:85:31 Lite favoured Fatha in context even when the isolated recording favoured Damma. Threshold changes alone could not recover a site the checker had failed to locate.

The production checker compares complete Hafs pronunciations on a common acoustic interval. It estimates phoneme boundaries using vowel-independent Viterbi alignment, compares the legal forms to individual vowel edits using CTC, and also considers a bounded joint spelling when several vowels change. The final, intermediate and timing heads provide separate likelihoods. A voiced vowel can have an identifiable sound even when CTC blank is competitive. The heads share an encoder, and their scores are uncalibrated.

The Hifdh sequence supplies the expected word. The pronunciation path can reconsider opening words using 12.8 seconds of posterior history and revisit uncertain sites without advancing the anchor. Legal connected, isolated and pausal forms protect variable sites. Edge decisions need evidence for the onset or continuation. Ambiguous stops and competing legal pronunciations can abstain. Missing and extra short vowels remain provisional. Full Tajweed grading is outside this release.

## Recorded pronunciation measurements

Each original cell has two edited passages per tier. The additional set has three substitutions per direction plus six insertions, six omissions and 30 matched controls per tier. Each positive requires the correct Quran word, vowel site and spoken vowel in an ordinary SDK event. Word recordings were inserted between five real preceding and two following words where available. The test used the same audio bytes, model weights and one CPU thread before and after. Some words recur across nominal pairs and directions.

| Expected → spoken | Original Lite, V4 → V5 | Original Full, V4 → V5 | Additional Lite, V4 → V5 | Additional Full, V4 → V5 |
| --- | ---: | ---: | ---: | ---: |
| Fatha → Kasra | 0 → 1/2 | 1 → 2/2 | 0 → 3/3 | 1 → 3/3 |
| Fatha → Damma | 0 → 1/2 | 0 → 2/2 | 1 → 3/3 | 2 → 3/3 |
| Kasra → Fatha | 1 → 1/2 | 0 → 1/2 | 1 → 3/3 | 1 → 3/3 |
| Kasra → Damma | 0 → 2/2 | 0 → 2/2 | 1 → 2/3 | 1 → 2/3 |
| Damma → Fatha | 0 → 2/2 | 1 → 2/2 | 1 → 3/3 | 1 → 2/3 |
| Damma → Kasra | 1 → 2/2 | 1 → 2/2 | 1 → 3/3 | 2 → 3/3 |

On the 18 additional substitutions the nominal confirmed recall was 94.4% for Lite and 88.9% for Full. Wilson 95% intervals treating recordings as independent are approximately 74–99% and 67–97%, respectively. Direction groups contain only three cases and the shared reciter limits inference. Nominal confirmed precision on that set was 17/17 and 16/16. All confirmed vowels matched the labelled identity. On its 12 additional insertion/omission cases, Lite issued three provisional-only signals and Full six. Neither tier confirmed an insertion or omission. The machine-readable results include counts for each direction, unconfirmed targets and the full prediction matrix. [Results and confusion matrices](verification/v5/results.json) · [All assessment attempts on additional contexts](verification/v5/reserved-contexts.jsonl.gz)

When the scorer was given an isolated target word, the original correct-direction candidates went from 11/12 to 11/12 for Lite and 9/12 to 10/12 for Full. On the 18 additional isolated substitutions the counts went from 14 to 14 and 13 to 17. A candidate from isolated audio has a different denominator and decision rule from an ordinary confirmed session warning. [Isolated word and head evidence](verification/v5/isolated-words.jsonl.gz) · [Additional isolated contrasts](verification/v5/isolated-additional.jsonl.gz)

### Incremental comparisons on the original passages

Each pair in the first three numerical columns is Lite / Full. The warning times use the altered word's audible onset and the sample clock at event delivery. The scoring cost covers complete Harakah checker updates, including updates with no new word. CPU load varied across development runs. The sequential performance comparison below uses the same 20-word fixture in each configuration.

| Configuration | Confirmed /12 per tier | Provisional only /12 | Located and scored /12 | Warning median / p95 seconds, Lite | Full | Checker update p95 ms, Lite / Full |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| A · V4 | 2 / 3 | 2 / 3 | 11 / 10 | 1.40 / 1.80 | 1.01 / 3.26 | 0.66 / 0.5 |
| B · Whole-word CTC, final head | 1 / 4 | 4 / 5 | 11 / 12 | 1.01 / 1.01 | 1.71 / 3.26 | 8.61 / 11.51 |
| C · Add boundary alternatives and Viterbi localization | 1 / 4 | 4 / 5 | 12 / 12 | 1.01 / 1.01 | 1.71 / 3.26 | 5.02 / 4.04 |
| D · Add intermediate and timing heads | 2 / 5 | 2 / 0 | 12 / 12 | 1.23 / 1.45 | 1.45 / 2.41 | 11.23 / 8.34 |
| E · Separate voiced presence and identity | 5 / 9 | 1 / 0 | 12 / 12 | 1.45 / 3.26 | 1.45 / 3.26 | 5.16 / 5.4 |
| F · Add selective replay | 9 / 11 | 0 / 0 | 12 / 12 | 1.80 / 3.26 | 1.45 / 3.26 | 11.51 / 14.76 |

All six configurations produced zero confirmed warnings on the 12 correct controls per tier and zero off-target confirmed vowels on the edited passages. In F every confirmed original target also received a suspected event. No additional target was provisional only. Four Lite and seven Full confirmations arrived before the next spoken word began. All 20 arrived by two subsequent word onsets. In V5 the median/p95 number of hypotheses at scored target attempts was 7/14 on Lite and 5/14 on Full. Per-word scoring wall time in this trace was 0.78/14.01 ms and 1.04/16.39 ms respectively. Scores and events for every stage are retained. [A–F traces](verification/v5/contextual-ablation.jsonl.gz) · [Normal sessions with diagnostic evidence disabled](verification/v5/ordinary-sessions.jsonl.gz)

**Replay selection.** On development proposals, using 0/80, 320/160, 1000/160 and 320/360 ms of preceding/following context corroborated respectively 1/0, 4/2, 5/2 and 3/2 target vowels on Lite/Full. The fixed 1000/160 ms policy was selected before the additional-context test. The laboratory sweep scheduled five Lite and two Full clips over 4.73 minutes per tier. Their median/p95 whole-job wall times were 407/470 ms and 249/277 ms. The shipped scheduler confirmed **four extra original Lite cases and two Full**, and **three extra additional Lite cases and zero Full**. On these additional confirmed cases, word-onset to warning was 1.48/2.14 s median/p95 on Lite and 1.40/1.58 s on Full. At most one subsequent word had begun at confirmation on these clips. It uses a 12-second PCM ring (768,000 bytes at 16 kHz), the already-loaded weights and fresh listener state. One pending job can run in 320 ms audio slices after live word delivery. A stale occurrence, correction, passage departure or more than 240 ms of queued live audio cancels it. The seven laboratory clips were 1.68–2.16 s long, so shorter retention covered their raw audio. Late acquisition and scheduling also require history. The 12-second ring remains the production bound. Replay adds time to some warnings. [Padding experiment](verification/v5/replay-padding.jsonl.gz)

### Coverage and false warnings

On the four correct boundary and repeated-ayah recordings there were 294 connected-form short-vowel reference sites per tier. Lite went from 163 to 202 acoustically scored sites (68.7% in V5), and Full from 197 to 204 (69.4%). All 294 received an explicit assessment attempt in V5. Reliable positive agreement was 121 → 142 for Lite and 163 → 148 for Full. Uncertain results do not establish correctness. This denominator includes word edges and vowels potentially dropped at a legitimate stop.

On the 12 correct matched original contexts a narrower reference subset contained 144 internal short vowels flanked by consonants per tier. V4 located and scored 123/144 on Lite and 124/144 on Full. V5 scored 144/144 on both. Reliable positive agreement fell from 89 to 69 and 104 to 68, respectively. V5 withholds agreement when other heads disagree. Actual eligibility at every site in continuous learner speech has not been independently annotated.

Neither V4 nor V5 issued a confirmed warning in the four continuous correct clips (5.16 minutes per tier). That gives an observed rate of **0 per 1,000 reference sites and 0 per minute** for each tier. With zero events the one-sided 95% Poisson upper bounds are about 10.2 per 1,000 sites and 0.58 per minute per tier, assuming independent exposures. The original and additional correct edited-context controls contributed a further 42 sessions per tier without a confirmed short-vowel warning. [Continuous correct controls](verification/v5/clean-controls.jsonl.gz)

## Hifdh and performance

Across both tiers, clean and ambiguous openings, foreign-Surah and distant same-Surah continuations produced zero unrelated committed positions. Both deliberate departures were confirmed and resolved on return on both tiers. The 13 lexical scenarios per tier had identical final words and confirmed lexical outputs in V4 and V5, including their existing misses. Surah transitions, unnumbered Basmala, At-Tawbah and repeated ayahs retained their expected ends. On the 48 original V5 runs, enabling acoustic diagnostics produced identical anchors, first locks, first provisional highlights and mistake events. [Strict traces](verification/v5/strict-hifdh.jsonl.gz) · [Lexical cases](verification/v5/lexical.jsonl.gz) · [Continuous Ya-Sin](verification/v5/continuous.jsonl.gz)

| Single-thread host measurement, V4 → V5 | Lite | Full |
| --- | ---: | ---: |
| Timed word onset → committed event, median / p95 ms | 667.25 / 1959.44 → 667.25 / 1959.44 | 676.06 / 1259.44 → 676.06 / 1259.44 |
| Reliable acquisition on the 20-word clip, s | 4.55 → 4.55 | 4.55 → 4.55 |
| Processing real-time factor | 0.084 → 0.104 | 0.141 → 0.129 |
| Estimated real-time peak queue, ms | 2 → 72 | 119 → 59 |
| ONNX call, median / p95 ms | 17.78 / 34.45 → 19.89 / 36.35 | 32.37 / 54.49 → 28.84 / 52.77 |
| Tracker update, median / p95 ms | 0.90 / 6.59 → 1.06 / 8.51 | 0.99 / 9.86 → 0.89 / 7.53 |
| Checker update, median / p95 ms | 3.41 / 7.93 → 4.10 / 8.33 | 3.17 / 9.10 → 3.45 / 8.34 |
| Process CPU time, seconds | 4.06 → 4.81 | 6.14 → 5.68 |
| Peak process RSS, MiB | 545.9 → 539.1 | 591.3 → 573.5 |

The table shows a second sequential sweep in reverse configuration order on Linux, using one ONNX thread and identical 100 ms packets. In the first sweep, V4/V5 real-time factors were 0.341/0.086 for Lite and 0.100/0.098 for Full. The first V4 Lite process had a 5.45 s projected queue spike, which did not recur. Both complete sweeps are archived. The spread prevents attributing a speedup to the pronunciation checker. The queue is projected from processing time against real-time arrivals. It can grow transiently even when the whole fixture runs faster than real time. Real microphone buffering, screen commit delay, thermal throttling and battery impact need physical Android measurement. Acquisition still takes several seconds on ambiguous openings. On the original 12 edited clips the V5 median was 4.91 s on Lite and 5.11 s on Full, p95 9.36 s on both. [Per-stage performance, memory and timed positions](verification/v5/performance.jsonl.gz)

## Limits of the existing acoustic models

In three original Lite contexts and one Full context the shipped checker still missed the labelled substitution. Lite favoured the expected vowel at 2:9:4 and 2:85:31. At 2:4:9 both models found the nominal alternative on the final visit but lacked enough corroborating head evidence. Some legal joins, stops, incomplete words and noisy overlaps remain ungradable. An abstention leaves the word ungraded. Independent learner recall, precision and the general 95% site-coverage target are unverified.

The public Al-Ikhlas inventory describes 1,506 expert-reviewed submissions. Its annotations do not uniformly identify the actually spoken vowel, its audio was unavailable in this workspace, and speaker overlap with model development could not be ruled out. IqraEval/QuranMB materials did not supply a cleared, independent, direction-labelled evaluation set here. Restricted Quran Lab material was excluded. Further validation needs consented, speaker-separated natural recitations, time-aligned actual vowel labels, correct controls and blinded Hafs review. [Al-Ikhlas dataset and licence](https://doi.org/10.17632/sxtmmr6mvk.1) · [Engine dataset inventory](https://github.com/YusufYacoobali/tilawa-ai/blob/main/docs/benchmarks/public-error-sets-v1.md)

**Model decision.** Retain both v2 ONNX weights. Improving the scoring and changing only recurrent context recovered genuine acoustic evidence in the same recordings. The remaining misses do not establish a need for retraining. Training runs were zero, GPU rental cost was £0 and the app adds no model download. Lite SHA-256 is `46a9eb19dd20174dd7236364202f98d6f35027c6aba9e1c550d4ad69f34557af`. Full SHA-256 is `755f72bd74d7a1867823ad1a5849c04439454a0fbf571713a49168a01c157f8a`.

## Reproduce and build

Use Node 24. Install the app dependencies and the inference harness. Prepare the pinned word recordings using the script below. Create a separate directory with both `--extended --contexts` for the additional set. Set `CACHE` to the local v2 model cache and `AUDIO` to the fixture directory. Repeat with `full`. For the V4 baseline, set `TILAWAH_BENCH_SDK` to an extracted V4 package with Node ONNX Runtime available. The four offline ablation names are `word`, `localized`, `heads` and `presence`. The app always runs F.

```sh
npm ci
npm ci --prefix tests/inference
python tests/inference/word-fixtures.py "$AUDIO" node_modules/@tilawa/core/assets/ref-v3.json --contexts
node tests/inference/harakah-session.mjs "$CACHE" "$AUDIO" lite --trace --timing
TILAWAH_BENCH_STAGE=word node --import ./tests/inference/pronunciation-ablation.mjs tests/inference/harakah-session.mjs "$CACHE" "$AUDIO" lite --trace --timing
node tests/inference/word-timing.mjs tests/inference "$CACHE" "$AUDIO" lite 1 --stage-detail
python tests/inference/score-pronunciation.py docs/verification/v5/reserved-contexts.jsonl.gz --configuration F
```

The standard Windows commands remain available. A clean install and Expo prebuild registered the Windows CMake plugin on Linux. The ARM64 release APK was built and signature-checked on Linux. Physical-device testing and a Windows-host build remain outstanding.

```powershell
npm ci
npx expo prebuild --platform android --no-install
npx expo run:android --variant release
```

The app pins SDK `2.0.2-tilawah.5` at `c1f690d7c4e879d1a5c2d5d3a382d9819f0ed34a` with authoritative sources at `c2c51239fc53f6a5de55a8926d68596968d6d4f6`. The packed archive is reproducible from the pushed revision. The SDK passed 312 tests and the app passed 27, including all 847 printed pages. APK verification covered the signing certificate, embedded V5 Hermes bundle, native microphone registration and ONNX libraries. [APK metadata](verification/v5/android-release.json) · [Repackaging script](../scripts/package-sdk.sh) · [Windows prerequisites](../README.md#windows-release-build)
