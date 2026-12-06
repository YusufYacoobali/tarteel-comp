# Testing Tilawah on an Android phone

Install the ARM64 release APK on a compatible phone, or build from the repository commands below. An existing installation signed with another key cannot be upgraded in place. To preserve existing practice history, keep the existing install and use a phone without the conflicting signature. Record the phone model, Android version and app commit with each exported report.

```sh
git clone https://github.com/YusufYacoobali/tarteel-comp.git
cd tarteel-comp
npm ci
npx expo run:android --variant release
```

For a quick check with the supplied APK, use `adb install -r Tilawah-v2-android-ai-arm64.apk`. In **Settings → AI model**, download Lite, then open **Practise → Surah → 1 → Practise with AI** and allow the microphone. Finish the recitation and check the model shown in the summary. Select and download Full and repeat the same passage. Both tiers use the same 8.5 MB reference file. For source builds on Windows, see the [SDK prerequisites and native build instructions](../README.md#windows-release-build).

In Settings, enable local recording and open **Developer diagnostics**. Turn on **Measure resources during microphone sessions**. The live diagnostics control in the reader opens without stopping the microphone. After each test, tap **Finish**, then **Settings → Developer diagnostics → Save diagnostics JSON**. Choose a folder and keep the file with your observations. Export before starting the next test. Audio remains local. The JSON includes positions and issues from file comparisons.

| Test | Procedure | What to check |
| --- | --- | --- |
| 1 · Lite | Select and download Lite in Settings. Start Practise → Surah → 1 → Practise with AI. Allow microphone access. Recite Al-Fatihah correctly. Repeat with a deliberate substitution, a missing middle word, an extra word and an opening omission. Write down the intended addresses and elapsed times before looking at the summary. | Confirm the reported model is Lite. Record every correct, missing, late or wrongly classified warning. Open an issue on the Mushaf and play its timestamp. Suspected and uncertain issues must not count as confirmed. |
| 2 · Full | Select and download Full. Repeat the same passages and deliberate errors. Use Developer diagnostics to select a local PCM WAV, enter the same passage, and run both models on identical audio. Try paced and unpaced operation separately. Leave the default confirmation policy enabled for the first comparison. | Verify the model ID changes and the shared reference downloads once. Compare last word, warning type and latency, peak memory and queue. Record cold startup and another session on the same tier. |
| 3 · Real Hifdh | Choose Al-Baqarah or Al-Kahf. Practise concealed across several pages. Skip a word and an entire ayah, repeat an ayah, pause, return and self-correct. Swipe away, wait, then tap **Resume following**. Try a range inside an ayah and pages spanning Surahs. Test both continuous and **Pause between Surahs**. | Skipped words stay concealed unless explicitly revealed. Inspect both pages during a slow swipe, change theme and roomier text, then test reduced motion. Check the observed highlight, expected guidance, manual hints and the summary. For segmented practice, tap **Next Surah** at the boundary, recite any unnumbered Basmala during the pause, then tap **Resume**. Confirm one recording and timestamp continuity. |
| 4 · Endurance | Practise for at least 30 minutes on each tier. Use the live diagnostics control periodically. Note battery, thermal status, visible lag and position at 5-minute intervals. Finish while audio is queued. Start and stop several more sessions. | Accepted and processed frames should agree after finishing, with zero missing frames. Check for drain after a spike and a stable memory trend after warm-up. Targets on this phone are inference RTF below 1, preferably below 0.7, normal queue below 1 second and stable word-event delay around or below 1 second. Check the final words and replay several issue timestamps including one near the end. Report measured values. |
| 5 · Offline | With both models installed, enable airplane mode, force-stop the app, reopen it and visit Settings. Start one practice on each tier, then delete one tier and restart the other. | Verify each selected model's actual ID in the summary. Confirm saved recordings still play, bookmarks reopen and the remaining model still works offline. |

## Interruptions and recovery

- Deny microphone permission, then grant it in Android settings. Check that the denial explains how to proceed and manual practice works.
- Record a short session. Background the app, receive a call, and disconnect a Bluetooth microphone on separate attempts. On return, inspect Activity, the recorded and evaluated durations, the reason for interruption, playback and the next start.
- After 30 seconds of a recorded session, force-stop the app and reopen it. Check the recovered entry, playback and duration. A process death can lose checker events after the last 15-second checkpoint.
- Cancel a fresh download, then retry it. If using a device already low on space, check that setup explains any storage failure and that the installed other tier remains usable.
- For a reproducible recognition issue, use a consented local WAV with known word addresses in Developer diagnostics. Export results from each policy and note actual words, expected words and the time of the first visible warning. File-test reports include a SHA-256 fingerprint to match identical inputs.
