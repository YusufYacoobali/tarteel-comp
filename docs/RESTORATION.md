# Restoration audit

## Recovery baseline

The preserved checkout is `recovery/original-7115f4b` at `7115f4b`. Work lives on `restoration/tilawah`. The original recovery inventory documents excerpts and missing source from the deleted Windows project. Its 48 historical Python tests exercised an earlier training experiment. This restoration introduces its own application regression suite. [Original inventory](../RECOVERY-INVENTORY.json)

| Recovered component | Restoration |
| --- | --- |
| Theme, Settings, root layout and shared UI | Kept the original palettes, DM Sans, Lora and theme controls. Restored routes, local state, font loading, sheets, accessibility and reduced-motion handling. Removed AI code appended to the shared UI file. |
| Reader metrics | Reused page-wide font fitting and supplied reproducible shaped line widths from the matching font. A bounded three-page pager preserves printed boundaries. |
| Engine interface | Replaced the scratch transport with an application-owned local interface for preparation, PCM, capabilities, position, checker and disposal. |
| Kotlin audio module | Repaired registration, managed its capture thread, bounded its unacknowledged packets and added stream identity, final frame accounting and interruption handling. Added a Swift AVAudioEngine equivalent. |
| SDK 57 partial manifests | Recreated the lockfile, TypeScript aliases, ESLint, Metro, splash and icon. Selected Expo 58.1.1, React Native 0.88.1 and ONNX Runtime 1.24.3 for the fork’s documented compatibility path. |
| Training pipeline and scratch screens | Preserved by Git moves under `archive/recovered`. Archived screens sit outside Expo Router, TypeScript application inputs and Metro. No training or remote inference service takes part in the app. |
| Missing application source | Recreated the reader, library, local practice, recording playback, Activity, revision and session summaries. Recreated local schemas with per-session records and validated decoding. |

## Quran and typography

The QUL resource identifies the **Taj Company IndoPak 13-line, 847-page** layout. Its downloadable SQL snapshot reports the same edition, page count, line count and script. This reconstruction uses a pinned public mirror of the database, plus separate pinned copies of QUL’s IndoPak and Uthmani word exports and navigation metadata. Every source path and SHA-256 is in the manifest. [QUL edition](https://qul.tarteel.ai/resources/mushaf-layout/313) · [Input manifest](../src/data/generated/manifest.json)

The app ships 43 page chunks containing 10,769 ayah lines, 114 Surah headings and 112 opening basmala lines. The opening pages and last page retain their shorter layouts. Display strings are copied byte-for-byte as Unicode strings from the word source. Reading order includes 77,432 spoken tokens and 6,236 ayah markers. Printed heading and basmala rows have their own types. The latter reuse the displayed text of 1:1.

The SQL mirror repeats five IDs between lines 4 and 5 of page 808. The current QUL proof shows the second occurrence of **كَيْفَ** at the end of line 4 and **قَدَّرَ** at the start of line 5. The importer checks the exact original tuple and starts line 5 at ID 79,856 instead of 79,851. All other line intervals are imported unchanged. Verification requires one continuous, unique sequence of IDs across the whole Quran. [QUL page 808](https://qul.tarteel.ai/mushaf_layouts/23?page_number=808)

The included QuranWBW font is the normal-spacing IndoPak Waqf-Lazim variant, version 4.2.2, with SHA-256 `a6463e24e36651404e9eff52dae26e18e9ef0718eb620636a66a20026a75c563`. Ayman Siddiqui and R. Siddiqua created the IndoPak text and font for QuranWBW.com and Quran.com. Their notice describes Sadaqa-e-Jaria use and contains restrictions on sale, alteration and distribution without credits. The included historical notice lists an earlier font version. The pinned font bytes identify this build. [Font snapshot](https://github.com/marwan/indopak-quran-text/tree/3eae821c3bacf7a3129e8e998e1eb77c10a3ed35) · [Original notice](../assets/fonts/NOTICE.txt)

**Distribution status.** QUL lists licensing for the edition as unconfirmed. Public access to a snapshot and inclusion of the upstream font notice do not establish permission for store or commercial redistribution. Explicit clearance for the exact edition and intended distribution remains open. [QUL resource](https://qul.tarteel.ai/resources/mushaf-layout/313)

## Mapping between scripts

The importer verifies the stable global ID and Surah, ayah and word position between both QUL scripts. Within each ayah it aligns ref-v3 to the corresponding QUL Uthmani token sequence, using character spans after removing marks on derived comparison strings. Only intersecting letter intervals map. It makes one explicit orthographic allowance at 11:13 and verifies both spellings before applying it. Differences in word boundaries remain explicit.

At 37:130, SDK words 3 and 4 map to a single IndoPak display word, ID 61,958. All 77,433 SDK word references have local targets in the correct ayah. Unrecognised references return an empty list. Numbered 1:1 maps normally. Separate printed headers, unnumbered openings and ayah markers are excluded from recitation alignment. At-Tawbah has no added opening basmala. [Mapping implementation](../scripts/import-mushaf.py) · [Per-ayah audit](../src/data/generated/mapping-audit.json)

## On-device recognition and retention

Only `packages/tilawa-core` from **YusufYacoobali/tilawa-ai 2.0.2**, revision `9ac9e4a01c4424718578d11804b57647273afbb3`, is packaged. The SDK archive, npm integrity lock and SHA-256 are committed. The SDK’s MIT licence, third-party notices and model card are included in its package. Model weights are downloaded on demand and attributed to Tilawa under CC BY 4.0. Ref-v3 derives from the Tanzil text and quran-transcript. [Pinned SDK](https://github.com/YusufYacoobali/tilawa-ai/tree/9ac9e4a01c4424718578d11804b57647273afbb3/packages/tilawa-core) · [Upstream notices and training data](https://github.com/YusufYacoobali/tilawa-ai/blob/9ac9e4a01c4424718578d11804b57647273afbb3/NOTICE.md)

The adapter uses Lite and the SDK’s default confirmation policy. It respects tracking holds and accepts a relocation once the SDK locks the observed or declared position. Suspected and uncertain events produce no definitive mark. The checker exposes an anchor for a skipped passage. The app marks that verified word. Exact multi-Surah pages and partial ayahs are available for manual practice. AI memorisation uses whole ayahs within one Surah.

One stream feeds both inference and the optional WAV writer. Before use, Expo FileSystem checks the length of the model and reference and streams each file through native SHA-256, including cached copies. Verification requires neither WebCrypto nor a model-sized transfer to JavaScript. History and preferences use versioned local records. Models and recordings have private filesystem directories. Android disables app backup and the iOS implementation excludes those directories from backup. Microphone use ends on finish, interruption or leaving the reader. No backend accepts audio. The app does not assess Tajweed or pronunciation.

## Reproduction

Run `npm ci` to use the checked-in SDK package. For the independent rebuild, run `bash scripts/package-sdk.sh` with npm 11.19.1 and network access to GitHub and npm. The script runs the fork's build and checks the resulting archive against the stored digest. Reproduce the Quran with `python scripts/import-mushaf.py --check`. The measured widths used Pillow 13.0.0, FreeType 2.14.3, RAQM 0.11.0, HarfBuzz 14.5.0 and FriBidi 1.0.16.
