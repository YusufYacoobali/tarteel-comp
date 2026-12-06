# Implementation verification — 2026-10-03

This records software checks and local experiment evidence, not release quality or
commercial dataset permission.

## Passed

- 201 Python regression tests in the installed Linux environment: source-rights rejection, verbatim targets, original/derivative
  hashing, duplicate/speaker split isolation, actual 256-token SentencePiece creation
  on temporary synthetic fixtures, tokenizer substitution, CTC target constraints,
  checkpoint identity/ancestry, stage gates, metrics, wire protocol, server flushing,
  reconnect and cancellation cleanup, variable-length whole-clip batching, actual
  PyTorch CTC loss, final streaming padding and NeMo streaming API compatibility.
- Exact full-decode provenance, native-diagnostic quarantine, source-snapshot
  import/status restoration, remaining-checkpoint storage, fixed-schedule pauses,
  runtime-version resume gates, matched development comparison and human-review
  schema checks. Human-review fixtures do not establish any real reviewed speech.
- Receipt-bound in-memory preparation and native fallback produced identical PCM
  for 34 originals across all 17 EveryAyah reciters in 102 paired checks. Preparation
  checks the host disk reserve before creating a dataset and before WAV writes.
- Scoped descriptor-based full hashing preserved all 200 sampled original/prepared
  hashes across 17 reciters. In the paired mounted-drive check it was 2.69 times
  faster for originals and 2.50 times faster for WAVs. Traversal, escaping symlinks,
  safe fallback, special files and descriptor cleanup have regression coverage.
- Thirteen additional whole-clip quarantine tests passed: report/parent binding,
  unchanged audio/labels/splits, immutable exclusion evidence, source purpose and
  disk reserve. This helper creates a new version rather than editing its parent.
- Real seven-clip GPU validation batching profile: all greedy transcripts and valid
  frame decisions matched; maximum log-probability difference was 7.63e-6 with
  cuDNN TF32 disabled. Batch eight ran 2.08 times faster in this small profile and
  peaked at 217,020,416 allocated / 295,698,432 reserved GPU bytes. Training precision
  was not changed by this prediction check.
- 19 existing Python inference unit/API tests.
- TypeScript typecheck and ESLint over `src` and the new adapter verification script.
- Eleven JavaScript verification scripts: scratch transport, recognition, alignment,
  live recitation, word following, memorisation, recording, PCM windows, PCM worklet,
  reader layout and reader first paint.
- Configuration rendering, runtime status and storage estimation.
- Installed isolated WSL2 Ubuntu 24.04 training environment at
  `/opt/tarteel-training/.venv`: Python 3.12.3, NeMo 3.0.0 and PyTorch 2.11.0+cu129.
  `pip check` passed and resolved transitive versions are pinned.
- NVIDIA Studio driver 616.92 is active after restart. A CUDA tensor operation passed.
- Small and Large NeMo CPU construction, CTC backward and one AdamW step passed;
  parameter counts are 12,690,785 and 115,337,473. Independent random fingerprints
  are recorded; diagnostic weights were discarded.
- Two-step Small GPU profiles using microbatch one and eight both saved and read
  checkpoints. Batch eight peaked at about 713 MiB allocated GPU memory.

Contract tests use temporary synthetic fixtures. Temporary fixture permission
documents convey no real training rights. Real experiments separately use a pinned
RetaSy subset: 109 human-correct-labelled clips, 51 publisher speaker identities,
about 6.2 minutes. The Linux dataset and 256-token BPE tokenizer are retained under
ignored `work/retasy/`. Tokenizer training uses only the 93 training examples.
Publisher labels remain provisional rather than independently checked verbatim
annotations. TypeScript and ESLint ran through the bundled Node runtime because
the system npm/Expo lint wrapper encountered a Windows path permission error.

The expanded EveryAyah dataset is prepared under `work/everyayah/prepared-linux-v1`:
12,911 unique whole clips from 17 reciters, with 15.6797 training hours, 1.8810
development hours and 1.7977 test hours. Dataset identity is
`e25fdfa1c705c1d9ec4540ad68de4aece59a2532d3dad0be63fd668a23a5cd63`.
The full-decode validator quarantined 197 of 13,108 acquired recordings. Its
publisher/canonical labels are provisional and independent benchmark eligibility
remains false. Preparation retained all originals and preserved the host reserve;
72.6 GB was free immediately afterwards.

Its first whole-corpus readiness report found two infeasible training targets:
`everyayah-43b88671af60dd57b241ae08` (41 encoded frames versus 48 required) and
`everyayah-7bc381f48c6caab72125226a` (9 versus 15). The latter MP3 was misidentified
by libsndfile as MPC2K PCM; independent MP3 decoders identify approximately 6.48
seconds at 44,100 Hz. All 12,911 originals were inspected for format metadata;
this was the only non-MP3 identification or nonstandard sample rate. Both whole
clips are quarantined from the next version; retained CTC margins are at least
eight frames under the first tokenizer. Tokenizer coverage had zero unknowns.

The explicit quarantine produced `work/everyayah/prepared-linux-v2`, identity
`aa7cd3660bedb5b74e257da0b57723e9d589475b1780a52574c56b220d3bf349`,
with 12,909 retained clips and 15.6786 training hours. Development/test rows and
all retained WAV bytes are unchanged. Parent metadata, readiness report and the
exclusion receipt are retained and hashed in this version. No trained weights
are transferred between dataset versions.

The corrected version's new 256-token tokenizer has SHA-256
`90aad0622e32831376bfbe5063bb3e14c5f5fc5405d064ea91c41420d12dec3b`.
Its full readiness report (`data-quality-v2.json`, identity
`7e0c48983a756f84178a446a4ced26f585696d41278bca29c161fec476ace04b`)
passed local experimental acoustic training with zero unknown tokens and zero
CTC-infeasible targets across 12,909 clips / 19.3573 hours. Independent benchmark
and correction-release readiness remain false.

Fresh random Small run `small-everyayah-proof-lr3e4-b8-v2` met the 50-clip learning
threshold at step 300: 2 errors / 237 training words (0.8439% WER), 516.45 seconds
of training/evaluation/save time, 765,549,056 peak allocated GPU bytes and a
153,138,539-byte checkpoint. Run identity is
`64b4920f3d9129cf6cd1689ec6fb48e7c137eff75abba025cbfa81a563b5029b`.
The initial result is preserved as `result-initial.json`. Actual checkpoint resume
completed another 100 optimiser steps to step 400 and reached zero errors across
the same 237 training words. The continuation took 181.09 seconds, peaked at
762,893,312 allocated / 1,111,490,560 reserved GPU bytes and passed the proof/resume
gate. Resumed result identity is
`5b776195064a7970fd6dc27ed83bc9ff46337ffa97be596bfc0e6cfd9a998609`.
These are memorisation diagnostics, not held-out accuracy.

The fresh random pilot `small-everyayah-pilot-lr3e4-b8-v2` has been launched with
learning rate 0.0003, microbatch eight, accumulation four and a 6,000-step schedule.
It pauses at step 500 for evaluation and a separately exercised resume. Its
development partition contains 1,257 clips / 5,731 words from six unseen reciters;
training uses 10,367 clips from ten reciters. No proof weights are imported.
Its first step-500 development result was 5,731 errors / 5,731 words (100% WER)
on all 1,257 clips / six reciters; random-initialisation WER was 100.6456%.
Training/evaluation/save took 876.31 seconds, peaked at 766,638,592 allocated GPU
bytes, and wrote a 153,138,667-byte checkpoint. The initial report is retained as
`result-initial.json`, identity
`f21879b443af96863a5a502f84e0f411d88eea8e0cbfe8a5b6dfe215314a8387`.
Actual resume toward step 1,000 has started. This first score shows no useful
generalisation, even though it is numerically below the random model's WER.

The resumed pilot completed step 1,000: 5,727 errors / 5,731 words (99.9302% WER)
on the same 1,257 development clips / six reciters. Its speaker-bootstrap interval
was 99.8651–99.9825%. The continuation took 935.90 seconds, peaked at 764,688,896
allocated GPU bytes and verified optimizer/checkpoint continuation. Its result
identity is `ce05f841a74e5ea20d10cf04eafaf9409e11d9def667ab0cf0a2847b59e8a9bf`,
also retained as `result-step1000.json`. Recognition is still unusable despite the
numeric stage flag. The detailed all-development evaluation reproduced the same
metrics, identity `a9ad1d5a5a964841a16b4da437c5b1b6cf91813dd3c43697ef2f17af181ec7f5`.
It decoded all 1,257 clips without empty hypotheses but produced only 23 distinct
outputs. The matched fresh LR 0.001 pilot has now been launched, with no transferred
weights and the same source, data, tokenizer, seed, batches and full schedule.

A deterministic training-subset diagnostic at step 1,000 selected 25 clips per
training speaker (250 clips / 1,096 words total), verifying the selected audio and
manifest hashes. It scored 1,094 word errors (99.8175% WER), zero empty hypotheses,
and took 8.52 seconds of FP32 batch-eight decoding. Report identity is
`44a19f64217fecfef898d066080a5745ebbdd20f1d25521bfe0a5d309e720f06`.
This training-fit probe is not an independent benchmark. Poor recognition on
both training and development currently indicates underfitting, rather than an
isolated unseen-speaker failure. No loader/tokenizer/scheduler or augmentation-RNG
bug was demonstrated by the read-only audit. The installed vectorized SpecAugment
uses Torch RNG, covered by initialization and checkpoint CPU/CUDA RNG restoration.

An exploratory CPU probe of the same balanced training subset measured 137,786
valid raw log-mel frames (11,022,880 values), excluding padding. The raw range was
-16.6355 to 3.1595, aggregate mean -8.2365/std 3.8908, and only 0.2493% of values
exceeded zero. The augmentation fill of zero was a median 2.179 bin standard
deviations above each bin's mean (60/80 bins above two, five above three). Report
identity is `c75785711906d77b3b63bff07b8e757267d2fd0b81fa5a8bfae8740284bc6e20`.
This suggests a fill-value mismatch worth a later controlled ablation; it does
not establish the cause of stalled learning. These subset statistics are explicitly
not training assets, and no normalization or augmentation setting was changed.

Fresh Small pilot `small-everyayah-pilot-lr1e3-b8-v2` has the same initial weights
fingerprint, training and broader project-source fingerprints, dataset/tokenizer,
seed, batches and schedule as the lower-rate pilot; configuration differs only
in learning rate. Its run identity is
`0113f4cca89d7f75a113f91a37457de83a0b05dc3ff661552d29ddd006338b58`.
At step 500 it also scored 5,731 errors / 5,731 development words (100% WER).
Training/evaluation/save took 938.69 seconds and peaked at 766,638,592 allocated
GPU bytes. The initial result is retained as `result-initial.json`, identity
`5b0ad25fceb9dda66f952406c8f6edb820cc1a9756b6833a390b3739c34a8e0d`.
Actual resume from step 500 to 1,000 completed with 5,731 errors / 5,731
development words (100% WER; speaker bootstrap interval [100%, 100%]). Its last
training loss was 53.6046 with finite gradients. The resumed session took 986.03
seconds and peaked at 764,688,896 allocated / 1,885,339,648 reserved GPU bytes.
The step-1,000 result is retained as `result-step1000.json`, identity
`ab863bdb94ab0cc5c3c24625a6b9cd34dc52570384d68503861606b4d6951f9d`.
Neither learning rate shows useful recognition at step 1,000. The detailed higher-rate
evaluation reproduced 100% WER in 38.50 seconds at FP32 batch eight, with no empty
hypotheses but only two distinct transcripts. Report identity is
`13f2b79e238a36faad82daf13a3ec4f4c86714b101753b01fef4d9afb3dee176`.
The completed matched comparison verified both retained source snapshots and equal
initialization, versions, dataset/tokenizer, sample inventory and schedule. It selected
`3e-4` by observed WER, a difference of only four errors (0.0698 percentage points;
paired speaker-bootstrap interval 0.0175–0.1349 percentage points). Comparison identity
is `ccb59ab77541f3cdbd8e8b0e5d82f65b07dc3688a311efe327895a34316fc98c`.
A mechanical `passed` flag does not justify advancing to Large.

After that comparison exited successfully, a shared `spec_augment_enabled` boolean
and training CLI `--spec-augment on|off` were added for a fresh controlled ablation.
Eight focused CPU tests passed: both sizes, default/legacy behavior, unchanged acoustic
settings, inference/tiny masking exclusion, strict boolean/CLI validation and rejection
of changed-toggle resume before construction. Old receipts remain untouched; old-run
continuation requires the retained original source snapshot. Removing masking changes
random-number consumption, so a same-seed on/off experiment is a single-seed diagnostic,
not a guarantee of identical dropout realizations. No mel normalization was introduced.

Full regression after the toggle passed 222 Python tests in 42.487 seconds with CUDA
hidden. App lint and typecheck also passed. Fresh independently random Small pilot
`small-everyayah-pilot-lr3e4-noaug-b8-v3` launched with masks off, the same v2 dataset
and tokenizer, seed, `3e-4` rate, microbatch eight/effective 32, 6,000-step schedule
and checkpoint cadence 500. Its first planned pause is step 500; actual resume to
1,000 and development/training-fit evaluation remain pending. No old weights are
imported. Source remains frozen through this resume experiment.

Its saved run identity is
`abfec343a86c35aee146f5e210abafcd59894b0d5ff82e90fd0963a649c814eb`,
with training-source fingerprint
`d71d6dd2bd0cfb537f61a85efeee2c3c98a8af126cc1ada506ac9a783785c5d3`.
It records no external weights or parent run, 12,690,785 parameters, and the same
reproducible random-initialization fingerprint as the matched Small baselines.
First optimizer step completed with finite loss 326.4527 and gradient norm 1352.994;
step 40 loss was 65.0015. These startup losses are not evaluation evidence.
The first session completed and saved step 500, with last loss 55.8109 and finite
gradient norm 10.4102. Development evaluation remained 5,731 errors / 5,731 words
(100% WER), 1,257 clips / six speakers, bootstrap interval [100%, 100%]. Session
training/evaluation/save took 949.914 seconds, with 765,500,928 allocated /
1,889,533,952 reserved GPU bytes and checkpoint size 153,138,539 bytes. Initial
result is archived as `result-initial.json`, identity
`540a64f9623c563301b303c5f94ef509267c101fc6132974d9859c4978796ddf`;
checkpoint receipt is
`9d5248b4b1ef7fc3f44ed2c878ce9f1f5212fcf38fff87d0d7b1cdc7b0770940`.
This does not show a masking-off benefit at step 500. The run remains an underfit
debug experiment, and Large is not advanced. Only 1.54 corpus passes have occurred;
step 1,000 is 3.09 passes, compared with 256 tiny-set passes at the memorization
proof. Inspect optimizer/parameter updates and matched training-fit evidence before
judging whether a bounded continuation to 3,000 (9.26 passes) is warranted. Keep
the saved full 6,000-step schedule unchanged on any resume.

After the step-500 process exited and released its lock, a capped CPU I/O benchmark
copied 100 deterministic training WAVs (ten per speaker), 17,516,170 bytes, into a
dedicated ext4 probe with every source/copy hash checked. Six alternating measured
cycles and two warmups produced median per-100 hash times 4.7028 seconds on NTFS /
0.04340 on ext4, and training-like path/WAV/NumPy reads 4.7731 / 0.03225 seconds.
Report `work/everyayah/capped-wav-io-diagnostic-v1.json` identity is
`84b19c677658d46c022c35b11f487f9e47b6c80546ab90077d72feaf3852fec8`.
This warm-cache subset includes path resolution but excludes tensor padding,
transfers and model/optimizer kernels; it does not establish an optimizer speedup.
The measured input gap justifies a pending immutable hash-identical 2.318 GB
prepared-v2 copy onto ext4, with a conservative 3 GB host budget and 10 GiB reserve.
Original metadata paths/checkpoint receipts remain unchanged, and original MP3
auditing still uses the pinned NTFS data root. Any resume location override requires
a separate immutable session receipt; no dataset/version/weights change is intended.
The full copy subsequently passed: 12,918 files / 2,317,518,753 bytes, with every
source/destination hash and all metadata/lineage bytes verified. Copy/preflight took
137.684 seconds and full target verification 223.623 seconds. Exact dataset ID and
partitions remained unchanged (10,367 train / 1,257 dev / 1,285 test). Ready path is
`/opt/tarteel-training/datasets/everyayah-prepared-linux-v2`; original source files
remain on NTFS. Copy receipt identity is
`d29bd0697ea8d87eab7e280de4c6867deb754db5b86e95f09d995766fe905dd9`.
Host C: free was 64.82 GB after copy.

The intended same-config step-500 to 1,000 resume now records its input-location
override separately in `work/everyayah/small-noaug-step500-1000-ext4-session-input-v1.json`,
identity `0648aa6b257728d0a2e923ab0e2f7f77bbb86677425a5939e2b1772743f21d77`.
It binds the original run/checkpoint, copy receipt, exact resume command, config,
tokenizer and frozen source fingerprint. Original run receipts were not changed.
Actual same-config resume completed 500 optimizer steps from 500 to 1,000, with
last loss 49.8513 and finite gradient norm 13.6232. Mean optimizer time was 1.0312
seconds versus 1.8046 in the original NTFS session (about 1.75-fold observed speedup,
not the 148-fold isolated input ratio or a matched long-duration benchmark).
Session training/evaluation/save took 531.606 seconds, with 764,122,624 allocated /
1,885,339,648 reserved GPU bytes and checkpoint size 153,138,539 bytes. Dataset,
tokenizer, model weights/ancestry, schedule and source identity remained unchanged.
Saved step-1,000 result `result-step1000.json` identity is
`d392ab534b1c953fa472370ae50e6bd398bc903ab5eac7a6705ce355a3c476d7`;
registered checkpoint receipt is
`ed5098be66f8786730641b5805e08e5c58cc376332b10933349d45fd8903c5f8`.
Development scored 5,701 errors / 5,731 words, 1,257 clips / six unseen speakers:
99.4765% WER, speaker-bootstrap interval 99.2769–99.6769%. This is only 26 fewer
errors than the masked low-rate step-1,000 baseline, and remains near-total lexical
failure. Detailed development predictions and the matched training-fit probe are
being saved before the next continuation decision; no useful recognition or Large
readiness is established by the mechanical stage flag.

Official step-1,000 development evaluation reproduced those counts in 10.782 seconds,
report identity `0f9dc311991473355387c85b74d3fc9feef6091e3c1d615fdaae3985f91234a9`.
The identical balanced training probe verified the same 250 IDs, reference strings
and selected WAV hashes as the baseline: 1,092 errors / 1,096 words (99.6350% WER),
ten training speakers, no empty outputs, 8.042-second inference. Diagnostic identity
is `71766ecc584e4b07f5349835cb13b2bd004e3d27507f07e4bde1f1ad9e304a0a`.

Saved-prediction character reanalysis verified report identities/manifests and repeated
all ten edit-distance hand checks. Noaug development had 21,868 / 24,724 character
errors (88.4485%, versus masked 90.6973%), output/reference length 16.4981% (versus
12.9308%), 221 distinct transcripts and no empty outputs. Noaug train-250 had 4,234 /
4,749 character errors (89.1556%, versus masked 90.9455%), length 15.7717% (versus
12.8448%), 78 distinct outputs and none empty. Deletions remained dominant: 20,645
development / 4,000 training-subset characters. Comparison diagnostic identity is
`3227b08fc9fd50252ec6720f63a03831a93d451419984ff5352cc4e4a200c6b4`.
This modest fit movement, finite optimization and only 3.09 corpus passes justify
a bounded unchanged-run continuation to 3,000 to test insufficient exposure. They
do not establish useful recognition, a causal masking benefit or Large readiness.
Compare the same training-fit and full development probes again at that pause;
continue beyond 3,000 only with substantive transcript learning. Keep source,
schedule, tokenizer, data versions and all existing checkpoints unchanged.

A CPU-only audit of the original low-rate step-1,000 checkpoint verified registered
checkpoint/run/source hashes before loading and reproduced its exact independent
random initialization fingerprint. All 606 trainable parameter tensors changed,
were finite and had Adam state step 1,000 with nonzero first/second moments. Relative
L2 change was 28.27% for subsampling, 11.75–16.18% across encoder layers and 28.05%
for the decoder. No unchanged/frozen/missing-state parameter tensors were found.
Scheduler epoch was 1,000 and actual data exposure 3.0867 passes. Whole-process
peak RSS was 1,347.5 MiB, below the 2 GiB diagnostic cap. This establishes optimizer
coverage at that checkpoint, not acoustic learning, current-batch gradient flow or
accuracy. Immutable report
`work/everyayah/optimizer-weight-step1000-cpu-diagnostic-v1.json` identity is
`c2c61a9453512e45402ed8f3278926d63e1e3920f0a255f0e72fef27754743f1`.

Metrics-only reanalysis of the retained step-1,000 predictions reproduced saved WER
counts and verified report identities, metadata/manifests and selected reference text.
Ten edit-distance hand checks passed. With whitespace removed after lexical
normalization, low/high-rate development character error was respectively
22,424/24,724 (90.6973%) and 22,203/24,724 (89.8034%). Their output/reference character
ratios were only 12.9308%/14.3059%, with 23/two distinct outputs; neither emitted an
empty hypothesis. The low-rate training subset had 4,319/4,749 character errors
(90.9455%), ratio 12.8448% and 13 distinct outputs. Deletions accounted for about
95–96% of character edits. This is additional debugging evidence of collapsed short
transcripts, not useful recognition or an independent benchmark. Immutable report
`work/everyayah/character-prediction-step1000-diagnostic-v1.json` has identity
`153e87a1cc2e970232fc0761be93fa2b209ac9a8ddce127529e169e538f8746d`.

A CPU-only step-500 diagnostic checked one clip from each development speaker.
All six hypotheses were nonempty but incorrect repeated fragments; blank was the
argmax on 370 of 381 valid frames (97.11%). Checkpoint/tokenizer/manifest and the
six WAV hashes were verified, with CUDA hidden. Report identity is
`7f6eb9d00e4eebd9d36622ce4912e46caf8db7a452ca563375fa5f440c30fac3`.
This is a debugging sample, not a second benchmark. The current numeric pilot
gate accepts any improvement over the random baseline; 100% WER is insufficient
to advance to Large despite that weak condition.

Read-only v2 manifest coverage is 2,615 distinct verses / 109 surahs across all
partitions. Surahs 9, 58, 60, 63 and 66 are absent. Training/development/test have
45,665 / 5,731 / 6,736 reference words respectively and pairwise-disjoint speakers.
Development tests unfamiliar voices mainly on familiar text: 1,227 of 1,257 clips
and 5,505 of 5,731 reference words have normalized transcripts present in training.
Its 30 text-unseen clips contain 226 words. Every row is publisher-labelled correct
recitation; these scores cannot measure learner mistakes or whole-Quran accuracy.
Development clips span 1.672–7.967 seconds (median 5.407, p95 7.627).

Nineteen sampled Ajmy MP3s had byte-cut recording boundaries: about 78.39 ms of
leading decoder zeros and an incomplete final frame of at most 26.12 ms. Native
decoding matched mpg123 complete-frame counts; FFmpeg's partial-frame tail differed.
These measurements do not identify lost spoken words or establish independently
reviewed boundaries. The publisher/canonical transcript limitation remains.

## Measured limits and outstanding work

- Commercial source review is deferred under the owner's explicit local-test
  authorisation. Experimental artifacts cannot establish a release benchmark.
- Both separately identified 50-clip Small proofs passed save/resume. The corrected
  EveryAyah proof reached zero training WER at resumed step 400 (237 words).
  The earlier RetaSy proof's seven held development clips scored 72.7% offline WER
  and 86.4% streaming WER. Tiny-set memorisation is not independent accuracy.
- The fixed storage budget is 90 GB. Approximately 68.7 GB (64.0 GiB) was free when
  the expanded pilot launched; each operation preserves a 10 GiB reserve.
  Expanded corpus storage is calculated before acquisition.
- Pilot-scale Small unseen-speaker generalisation and all Large GPU training
  feasibility remain unverified. Short Small profiles do not establish sustained
  Large throughput.
- Actual cache-aware NeMo checks passed packet/logit equivalence, exact/short final
  flush, completed-chunk future-context isolation and a 60-second cache/memory test.
  Offline and streaming transcripts differed; parity is reported rather than assumed.
  Word timing, stable-word latency and physical Android/iOS capture remain unverified.
- Model-specific QUL alignment, calibrated correction decisions and independent mistake
  benchmarks remain outstanding. The service reports correction unavailable; the app
  keeps its existing provider. No beta/production release or 99.98% claim is established.

The NVIDIA source revision and licence references are recorded in `NOTICE.md`.
Source review identified the required NeMo `vocab.txt` artifact; tokenizer creation,
verification and export include it alongside the native SentencePiece files.

## October 8 bounded continuation dispatch

Post-integration verification receipt
`work/continuation-staging/post-integration-verification-oct8-v1.json`, identity
`d24452be350a607cc451267248d47574c50a97d3ac6df3a76f53069f22d81736`,
binds the applied source, protected factory/data/metrics/config hashes, successful
247-test suite (one separately passed opt-in CPU test), app checks and actual
host-disk budget. Current training fingerprint is
`15bd9e4c461a57acf761fef0a1e884df771b39188843613a73bf27d3323ac3f0`.
At verification, host free space was 20,974,055,424 bytes; the estimate for 24
future Small checkpoint writes was 4,385,935,296 bytes plus 10,737,418,240 bytes
of reserve. These estimates do not approve future dataset acquisition or Large
checkpoint storage.

The work-only controller `work/everyayah/run-owned-small-to10000-oct8-v2.py`
is live in attached exec session 62423, initially PID 386 with first-stage
training PID 389. Recheck actual processes before relying on these identifiers.
It executes the existing commands sequentially, authenticates and archives the
7,000 result, proves actual child resume to 10,000, then invokes the reviewed
full development/train250/word/CER evaluation workflow. It stops at that
assessment and never automatically trains through the upper 30,000 horizon.
Its logs and event journal use the same controller prefix under `work/everyayah`.
At dispatch, the first stage was checking dataset inputs; no new optimizer step
or 7,000/10,000 metric had yet been observed.

The earlier detached systemd controller attempt was authoritatively stopped
before a child directory or optimizer update was created. Its exited PIDs and
service journal were inspected; all v1 logs and its retained lease remain as
failure evidence. The v2 launch keeps an attached WSL process open. Microsoft
documents that systemd services alone do not keep a WSL instance alive:
https://learn.microsoft.com/en-us/windows/wsl/systemd . No global WSL settings
were changed and no live training job was interrupted or duplicated.

The first child stage subsequently completed at step 7,000 and its controller
verified and archived `result-step7000.json`, result identity
`d9e89689e57ddb6851ea72831380afb238b61782f659760796af3d2b422e2db3` and
checkpoint receipt
`aea4b20d01c71cd59af016fe6ef9f8a6d6e738756a7877f2119e346623b75089`.
Development WER was 63.5142209% (3,640 edits / 5,731 words, 1,257 clips, six
speakers), 0.5584 percentage points and 32 errors worse than the root at 6,000.
Final training loss was 8.81418. The session reported 346.19 seconds for 1,000
updates and 92.43 clips/second; process startup and validation take additional
wall time. These publisher canonical references remain provisional.

The controller then invoked actual `resume-owned` from 7,000. Its recorded first
completed update was step 7,001, loss 10.24261, with learning rate
0.0002990564038473757 matching the saved next rate. At this observation, the
10,000-step result and full diagnostic evaluation were pending. The first child
pause correctly reports `resume_verified=false`; completion of the resumed
session must provide its own authenticated result. No new source or configuration
was introduced between the child pause and resume.

## Owner-requested pause below 50% WER

The owner subsequently requested that the goal pause when development WER fell
below 50%, to try the model. Registered checkpoint `step-0009000.pt` logged
49.4678067% WER: 2,835 edits / 5,731 words on the unchanged 1,257 clips and six
held-out speakers. Its checkpoint bytes, registered ancestry and frozen training
fingerprint were verified before sending SIGINT exclusively to the identified
owned training PID 486. This explicit pause instruction superseded the earlier
bounded 10,000-step continuation. Work-only pause request
`work/everyayah/user-below50-pause-request-oct8-v1.json`, identity
`4378c3d8bfc6b50fb7c4067fb394178f4db7de6a6666125bc69da168b0eb1ba5`,
records the authorization, threshold, checkpoint receipt and signal target.

Actual completion checks found PIDs 486 and 386 exited, attached session 62423
terminal with exit code 1, no GPU lease and GPU usage back to 39 MiB. The logs
contain the expected KeyboardInterrupt and controller fail-closed event; its
retained controller lease is interruption evidence, not a live GPU job. No automatic
retry, 10,000-step result, full 9,000-step prediction report or export was produced.
The preserved 9,000 checkpoint is the selected phone-trial candidate; subsequent
unsaved updates are discarded. Host C: free space was 20,513,198,080 bytes.
The publisher references remain provisional, and this threshold does not establish
production or calibrated correction readiness.

## Android inference trial after the training pause

The subsequent owner-authorized phone setup completed a full step-9,000
development evaluation: report `be97a2aaedb1604d734de91da8447123b04c438c09d39271849501f93c1cdf1c`
reproduces 49.4678067% WER on 1,257 clips / 5,731 words / six speakers.
Streaming integrity report
`e73d964abfa00dd65b4cd10f6fcc6859673c003dea88a747f58653c293bb670e`
passes packet boundaries, final flushing, completed-chunk future isolation and
30-second cache/memory checks. Its two fixtures are not general accuracy evidence.
Export bundle `a462dc2fa20b9a1a205b55ea8fad06d9a07d3fd14beabe3b1234a6dd7639f79a`
contains the exact owned checkpoint, tokenizer and provenance; it remains
experimental and supplies no calibrated correction decisions.

The separate Settings / Model test route now sends native mono 16 kHz PCM to
the laptop and displays raw acoustic transcripts. The Samsung Android device
loaded this screen through USB forwarding; its health check sees the exact
checkpoint. The original Whisper paths remain separate. Start is disabled until
the correct laptop model is ready, and microphone permission cancellation and
background transitions are checked before capture.

The first Android WebSocket requests were rejected with HTTP 403: React Native
adds the socket endpoint as Origin by default. The Android factory now supplies
the existing allowed development app Origin through the native constructor's
headers option. The server policy and frozen training source were not changed.
A live client with this header passed model identity, acknowledgement of 0.2
seconds of generated silence and final flushing. This did not use the phone
microphone. Typecheck, Expo lint and the Android session regression checks passed.
Physical microphone capture and transcript quality still require the owner's
trial. Laptop inference must remain running; training and its schedule stay paused.

## Owner resumed training after the Android trial

The owner then reported poor recognition of the first Fatiha ayah and explicitly
requested continued training. This revokes the earlier below-50% pause. The
subjective estimate of correct letters is not a measured CER or WER. Phone audio
was not stored or admitted to training.

The exact phone-inference process received SIGINT and completed normal shutdown,
releasing its GPU lease. WSL subsequently reused historical PID 305 for `/init`;
the first resume preflight refused that PID and produced no optimizer update.
Its log is retained. The corrected work-only launcher checks process identity,
leaves the frozen package/configurations untouched and resumes the registered
9,000 checkpoint to the bounded 10,000 assessment. Authorization identity
`6fe316dbaf224e12fb20ffe6a5edb8747a979b1526ac8cddf102c3917a5694b9`
records the exact run, receipt, source, command and owner instruction.

Actual PID 311 in attached session 59617 made update 9,001 with loss 3.92242
and learning rate 0.0002903096752631721, followed by update 9,040 with loss
3.21116. These are batch training losses, not new accuracy results. The exact
model, Adam, RNG and data cursor are restored by strict `resume-owned`. Training
log: `work/everyayah/resume-small9000-to10000-oct8-v2.log`.

A separate attached CPU watcher (session 67917, initial PID 453) waits for this
exact process to finish, then authenticates the real 9,000-to-10,000 terminal
result and runs full development, balanced train250, word and CER diagnostics.
The new work-only `evaluate-owned-step10000-resumed9000-v2.py` preserves the
original reviewed 7,000-resume workflow and requires the actual 9,000 receipt in
the owned ancestry. Nine matching synthetic preflight/rejection tests passed
with CUDA hidden. It never launches additional training or evaluation alongside
a live GPU job. Its planned output prefix is
`small-owned-b32-step10000-resumed9000-oct8-v2`; those results are pending.

The current training partition contains 10,367 EveryAyah clips, ten professional
reciters and 15.6786 hours; development has 1,257 clips from six other reciters.
Publisher ayah assignments and canonical Tanzil text remain provisional spoken
references. Al-Ikhlas, RetaSy and Tadabur are not included in this run. This voice
range and recording style do not establish generalisation to learners or phone
microphones. No pretrained speech weights, teachers or generated labels are used.
Small remains a development model; Large has not trained. The progress schedule
is active again. Further bounded training requires assessing held-out improvement,
and live-streaming quality needs a controlled comparison separate from offline WER.

## October 8: completed 10,000 assessment and first Large GPU resource check

The preceding dispatch notes are historical. Small completed the actual
9,000-to-10,000 restore, and its authenticated terminal result is preserved in
`result-step10000.json`. Result identity
`a3b778d11a8e81b56ba2706484f4414fefbabfefe17cdafe474868d13c23d98c`
binds receipt `9d085d6d7e2238d2d9b7bd17a8d68caa4f6ae70383d07df0c6a140c3c4c5b0e1`.
Full development WER is **47.9323%** (2,747 errors / 5,731 words, 1,257 clips,
six held-out reciters), with speaker-bootstrap 95% interval 35.5589–60.9442%.
Development CER is 19.4265% (4,803 / 24,724 characters). Balanced train250 WER
is 7.5730% (83 / 1,096 words, ten training reciters) and CER is 2.2742%.
This substantial fit/generalisation gap remains a concern; the cohorts differ
and cannot establish a particular cause. Publisher references remain provisional.
The full workflow identity is
`f82a77f43f388e3874b232bf3149c9de02b58ad76dbcf4499e39106a510001d3`.

Saved 9,000-to-10,000 comparisons show 88 fewer word errors and five of six
development speakers improving, while insertions increased from 176 to 198.
CER decreased from 20.3527% to 19.4265%. The matched 120-clip streaming
diagnostic uses all six held-out reciters, 560 words and 2,485 characters:
offline WER 51.6071% (289 errors), streaming WER 56.6071% (317 errors);
offline CER 20.4427%, streaming CER 25.1107%. Packet boundaries, final flush,
future-audio isolation and sustained 30-second cache/resource integrity passed.
Report identity `da345f5adccc6df195988652ca68fd4b91b7ef06f35f3d66db9980dfbe05ec79`
does not measure phone capture, learner recordings, word latency or correction.

The CPU-only Fatiha coverage diagnostic
`429b74a55e6858f95af34a60dd26fe04ad04799accfe80d18078cfe6d2c8f78b`
finds 40 training Fatiha clips from ten reciters, including only six ayah 1
recordings. Development contains three Fatiha clips from two reciters and no
ayah 1 recording. Neither partition includes ayah 7 under the intact eight-second
clip limit. Training covers 108 surahs; development covers 96. The pilot does
not establish whole-Quran coverage or the first-ayah phone experience.

Large now has its first actual GPU optimiser/save/resume evidence. Resource run
`large-everyayah-resource-random-b1-oct8-v1` constructed 115,337,473 parameters
with independent random origin
`1f2d22e6a5f00fd80fa2db83b2f7725569dc7694585f7792ff6107c1644950cc`,
no external weights and no parent run. Five updates were saved and actually
restored for five more updates. The final result records `resume_verified: true`,
peak allocation 2,349,805,568 bytes, reservation 2,466,250,752 bytes, and
1,385,030,659 bytes per checkpoint. Both step-5 and step-10 archives are retained.
Resource verification identity
`474ef9a00fa9c2d14c5627146eaf33b9262ff4f085ea80567749eb7fd9a4b81e`
binds the independently random run and actual restore. **Tiny training WER is
100% (237 errors / 237 words, 50 clips); `passed` and `learning_passed` are false.**
The ten-update check establishes neither useful recognition nor sustained
feasibility, and must not be used as a passed training prerequisite. Small's
pilot was prerequisite evidence only; no Small weights or labels were imported.

Small is continuing from the exact 10,000 checkpoint to a bounded 12,000 stop
in attached session 50315, initial PID 318. Authorization identity
`d3ab6e61ab34b2f40c4ef9b9b8f5277578bffe7b664b12e916af781b48977a7a`
preserves model, Adam, RNG, cursor, architecture, dataset, tokenizer and LR policy.
The training package/configuration fingerprint remains frozen at
`15bd9e4c461a57acf761fef0a1e884df771b39188843613a73bf27d3323ac3f0`.
Actual update 11,520 has loss 1.43683; newer logs supersede this observation.
No training beyond 12,000 is dispatched.

Work-only assessment watcher session 33524, initial PID 484 waits for that exact
job before authenticating/archiving 12,000 and performing full dev/train250/
word/CER evaluation. Nine synthetic preflight/rejection tests passed. Its log is
`work/everyayah/assess-resume10000-to12000-oct8-v2.log`. An initial CPU waiting
process had CUDA hidden and was replaced before any evaluation; its log is
retained and no GPU job was interrupted. Planned result prefix is
`small-owned-b32-step12000-resumed10000-oct8-v1`.

Queued work-only Large resource profiler session 22076, initial PID 557 waits
for the exact completed 12,000 assessment and a free GPU lease. It restores the
same Large step-10 model/Adam/RNG/cursor and exact first-50 sample inventory for
microbatches 1, 2, 4, 8, 8, 4, 2, 1 at effective batch 32. Each trial has ten
warmup and twenty measured updates. The parent's completed floor LR is held at
3e-5; all updates are discarded and no eligible checkpoint is produced. It
records clips/second, intact valid audio-seconds/second, padding and complete
optimiser time, with resource/OOM failures retained and no automatic fallback.
Six arithmetic checks, ten rejection tests, CPU tensor checks of forty floor-LR
steps and sixteen cursor-wrap comparisons passed. These helpers do not modify
the frozen training package. Latest actual host free space was 17.117 GB;
the 10 GiB reserve, production/commercial/correction gates and checkpoint
retention remain mandatory.

### Terminal 12,000 assessment

The bounded Small job and its assessment are now terminal. Actual optimiser
step 12,000 has loss 1.46054; 2,000 restored updates took 668.366 seconds
including validation/evaluation/checkpoint overhead (95.756 clips/second).
Result identity `b08baf83292d75015a660bbfe4a15c8898475fb746dbafb9991e454355749424`
and receipt `1c298709b6fafd87159286236d53aeaf2a57ba74ec1ed6d6b38a28348071a0e3`
are archived in `result-step12000.json`. Full development report identity
`6ff31b8002f48ffa45a468c4a53d36a851664ba8821a631a6cfe2d0289f8c7aa`
agrees with the training-run score: **42.8023% WER** (2,453 / 5,731 words,
1,257 clips, six held-out reciters), speaker-bootstrap 95% interval
28.9469–56.5225%. CER is **17.1453%** (4,239 / 24,724 characters).
Train250 WER is **2.9197%** (32 / 1,096 words); CER is **0.9897%**
(47 / 4,749 characters). The substantial generalisation gap remains.

Completed assessment workflow identity is
`625b885cdff30e5a386c453d2106c85e7f60ce01998cd8939608a987a9034a8d`.
The authenticated 10,000-to-12,000 saved word diagnostic identity
`b5608418f21923d7de1d16caf935eaf7a663cca69e284720b470021da8855313`
shows 294 fewer development word errors, five of six voices improving and
51 fewer train250 errors. Fares Abbad regressed from 54.6772% to 55.9947%
(ten additional errors / 759 words, 168 clips). Development substitutions
fell 2,229→1,939 and insertions 198→123, but deletions increased 320→391.
Median longest exact contiguous word sequence remains two words. This is
useful overall progress, not uniform performance or correction readiness.
CER comparison identity is
`774564f8d193e61134782a15a692aaebc5d569832c8b754235490c639c9b3933`.

The queued Large resource profiler has dispatched after authenticating this
complete assessment, with dispatch identity
`091a120562b1a750d6a6aef630bed3bbadcb7e8e10d63a4b86cea4e7615143fa`.
Its initial PID remains 557 in attached session 22076; inspect actual state.
No speed gain has yet been measured. Actual host C: free space was
16,798,801,920 bytes after the Small checkpoints. All claims remain limited
by provisional canonical references and the professional-reciter pilot.

### Wider voices and Large learning check — 8 October continuation

The Large throughput profiler completed with diagnostic identity
`b8c97257c8e8a2cd8ba6b2942e3247b329130651b0e4536ca9e336c19700c205`.
Batch eight averaged 1.0479 seconds per effective-32 update, approximately
7.35 times the pooled batch-one throughput. All profiler updates were
discarded and the owned parent checkpoint remained unchanged.

The same-Large tiny continuation saved step 300 with loss 50.8363 and
100% WER (237 errors / 237 words, 50 clips, ten voices). Its result identity is
`77ff43d82cd1ecae5d71600aa0f4ab20e0079b8d64e303b7f20a0e0d642b1b30`;
checkpoint receipt is
`4814fb06e50ad4ffe48569ad463272b6e8fbe26e93de52d6394d31d0e0a7b8b1`.
An actual registered restore ran to observed step 600, loss 49.2140, but the
disk-reserve gate rejected the final save. There is **no usable step-600
checkpoint or terminal step-600 result**. Learning has not passed. Preserve
the registered step-300 state and failure log; substantial Large training
is not justified by this resource test.

The owner requested more varied training voices and different evaluation
reciters. The completed metadata-only RetaSy audit contains 6,828 rows and
1,288 published speaker IDs, but only 115 expert-or-unanimous-correct,
known-Hafs clips with declared 0.25–8-second duration across 50 IDs. The
review shortlist is 99 training clips / 41 IDs, seven development clips /
four IDs, nine locked-test clips / five IDs. Published correctness categories
support provisional intended text, not qualified verbatim or mistake gold.
Existing locally decoded RetaSy v1 has 109 clips, including 93 training clips
from 42 published IDs; originals are already stored and were not redownloaded.

The sealed additional EveryAyah plan identity is
`4d763467119b3940e3124040b5843f757fd3650701941cb55b962a02d37442f3`.
It plans 502 clips, a 0.75-hour proxy target and at most 48 MiB of audio:
five new training voices (Qasim, Tablaway, Qatami, Dosari, Sahl Yassin), four
new development voices (Ghamdi, Minshawi, Bukhatir, Akram) and one new
locked-test voice (Mahmoud Banna). The zip-only Akhdar source was excluded.
All source-mapping overrides are confined to recorded work-only processes;
training package/configs and live dataset/tokenizer v2 remain unchanged.

Acquisition initially stopped at the host disk reserve after 200 retained
clips, 177 passing native audio checks. Guarded recovery v6 preserves and
revalidates those receipts before fetching only missing files. Shared
CPU preparation is queued after exact recovery completion. A corrected
owned-Small-12000 diagnostic is queued after preparation and an idle GPU,
scoring only additional professional development voices and existing
RetaSy development voices, with separate per-speaker results. No new
evaluation or expanded-data training result exists yet; locked test audio
is not scored. Current state is recorded under
`work/everyayah/VOICE-EXPANSION-STATUS.json`.

### October 8: additional voices measured and expanded training queued

The recovered EveryAyah acquisition/preparation is terminal: 458 valid clips,
384 training clips from five additional reciters, 42 development clips from
four additional reciters, and 32 locked-test clips from one additional reciter.
Preparation identity is
`36888ec76d85bdec74b20eff85a01f58eb498201d2409ab479752fa06aad0c87`.
No locked-test hypotheses or accuracy scores were generated.

Authenticated Small step-12000 external development diagnostic v3 identity is
`a0786d4767245c9ae14c210334a6be7bf5672c2afd20549a64d12d622bfe2c72`:
additional professional voices: 90/188 word errors, 47.8723% WER on 42 clips
from four unseen reciters, speaker-bootstrap interval 44.29–52.63%; learner
development: 22/22 word errors, 100% WER on seven clips from four published IDs.
These provisional publisher/category-supported references are not qualified
verbatim gold; the tiny learner sample cannot establish population performance.
Different cohorts must not be presented as matched before/after results.

Saved hypotheses reproduce those WERs exactly. Strict lexical CER, including
spaces, is 166/949 (17.4921%) for the additional professional cohort and 96/109
(88.0734%) for the learner cohort. Analysis identity is
`f4eb30a1730acfac8ff68775ea2531df5a0d597fe0de3eff1fd796b40d8951ac`.
The old tokenizer lacks alif-wasla in four learner references and Persian yeh
in one. No reference letters were rewritten to improve the scores.

Diagnostic v2 stopped because the shared inference loader also encodes unused
reference targets. The work-only audio inference helper avoids that unused
target encoding while leaving references, waveform inputs and acoustic output
independent of expected text. A CPU tensor regression test passed. Package and
configuration source remains unchanged and all failed logs are preserved.

The combined corpus has assembled 13,476 immutable NTFS audio hard links and
manifests, dataset identity
`86fbb090e4654f087baf244c0504d4bd18baaeb9029d8c45c6f3476e38b76f2b`.
Training contains 10,844 clips / 16.3357 hours across 15 professional reciters
and 42 published learner IDs. Learner training audio is only 0.0886 hours;
identity count does not imply balanced or adequate learner coverage. Existing
partitions survived connected duplicate/speaker isolation. Full verification
and new train-only tokenizer construction remain active at this entry.

The bounded work controller `advance-diverse-small-oct8-v2.py` waits for the
terminal corpus receipt, shared coverage/CTC readiness, unchanged frozen source,
free GPU and host disk reserve. Four CPU orchestration tests verified rejection
of invalid quality, changed source, active GPU lease and unleased GPU compute.
It then runs fresh random Small tiny learning/save-resume checks, followed only
if passed by a fresh Small pilot at LR 0.0003, microbatch eight/effective 32,
spectrogram augmentation enabled, upper schedule 6,000 and first stop 1,000.
The new tokenizer and dataset are not substituted into the old 12,000-step run.
No Large training is dispatched by this controller. Inspect actual terminal
reports and per-source/voice outcomes before any further bounded continuation.

After actual Gradle exit, 3,322,800,643 logical bytes of Git-ignored generated
Android intermediates were removed. The debug APK hash remained
`EF143C7D2A4CC0CAD51FEBC2B77DE1E6D43B5ED4FBF53BF500400953C1EA57DF`.
Audio/checkpoints/native source were preserved. Actual latest C: free space was
13,769,818,112 bytes, GPU use 29 MiB, utilization zero; reserve remains 10 GiB.
This is preparation/evaluation progress, not improved expanded-data accuracy.

### October 8: combined corpus terminal; Large failure and source audit

The combined corpus and train-only 256-token tokenizer are now terminal and
authenticated. Corpus receipt identity is
`78061cd403263e7c1039498486bbfa859f9a51a643656c57056536b2f9dd3fc4`;
tokenizer SHA256 is
`7912325e6280e8c23f3b1b6fba385ebb77e05820bad879020991330dbaae462e`.
Final partitions: train 10,844 clips / 57 published identities / 16.3357 h;
development 1,306 / 14 / 1.9489 h; locked test 1,326 / 7 / 1.8571 h.
The controller is running the shared full-byte, coverage and analytic CTC
readiness audit. No new GPU training or wider-corpus accuracy result exists
at this entry. Preserve the live audit; do not restart it because output is quiet.

CPU-only inspection of the exact owned Large step-300 checkpoint completed,
diagnostic identity
`b9cbd8027ec6c1820f483fa1ef9b2eb5c750a2aab0b2991784ef1e5b6964cfef`.
Three short clips from different voices in its tiny training subset all decode
to the same incorrect fragment. Valid-frame blank argmax fraction is
90.32–92.86%; mean blank probability is 76.22–79.66%. This diagnoses poor
learning and weak input discrimination, not unseen-speaker performance or
the cause of failure. A fresh controlled LR 0.001 Large proof on the eventual
final dataset is a next experiment after matching Small prerequisites and
storage gates; no serious Large run is justified by the saved failed proof.

The original Al-Ikhlas archive directory and annotation workbook were fetched
with validated HTTP ranges, 277,289 bytes and no audio payload. The archive's
published full SHA256 is recorded but has not been verified from full bytes.
Keyed reconciliation v3 identity is
`7c1613f6f88699908b950494a3169b6bd618906af9ab168ffc9e0e86cb1fd292`.
The 1,506 audio files correspond to 384 published participant IDs. Original
annotations and the pinned mirror repeat six filename keys and omit six audio
filenames; there are two original correctness-flag/filename conflicts.
Excluding ambiguous or inconsistent records leaves 647 metadata candidates
across 322 IDs. These are candidates, not admitted speech training labels.
Hafs provenance, audio boundaries/duration, cross-source speaker/duplicate
isolation and resource budgeting remain required. Incorrect recordings must
not inherit canonical targets. The prior audit accidentally interpreted the
workbook's global record ID as participant ID; v3 explicitly supersedes it.

A separate native-Windows, read-only timing run used the shared full-byte hash
function to authenticate all 13,476 originals, 13,476 derivatives and five
manifest files in 79.266 seconds. Report identity is
`c8d759dc64ed5261bef1d19fc328921cd5cecf148834f8a92844edd9a3d78943`.
This suggests the WSL mounted-drive verification path deserves profiling.
It does not replace semantic/CTC readiness, establish training throughput or
alter the frozen pipeline. No verification shortcut was applied.

The shared expanded-corpus readiness audit is now terminal, report identity
`9e08ad94ec716d3e710466ddc37e2f8e5648d85aa94b073501d3404894b757b3`.
No blocking issue, unknown tokenizer token or analytically infeasible CTC
target was found in the combined corpus. This is local experimental readiness;
the principal independent benchmark and correction release remain ineligible.
Actual model encoder lengths are still checked by the training entry point.
The bounded fresh Small proof command has launched and is performing its full
input verification; no optimizer step has yet been observed at this entry.

The Al-Ikhlas candidate verifier independently reparsed the exact original
workbook bytes and checked all 647 unambiguous candidate keys and zero-error
annotations. All metadata targets match the immutable Quran ayah body under
the existing lexical normalization. The raw Tanzil first-ayah line includes
the opening basmalah; the metadata-only comparison explicitly separates that
known prefix. The 188 first-ayah candidates therefore require spoken-opening
review. No acoustic transcript was rewritten and no audio was admitted.
See `verify-ikhlas-candidate-bindings-oct8-v4.log`; prior failed comparison
logs and superseded audits remain preserved.

The fresh expanded-corpus Small proof saved step 400 with 0 word errors on
50 training clips (252 words, 15 reciters). Result identity is
`366c51a85959cba0a7de7df095f54c43fde4a8face091bc22b0bf40e505fd36e`.
This demonstrates memorisation only. Its actual checkpoint-resume command is
running toward step 600; the wider unseen-speaker pilot has not yet produced
an evaluation. The existing controller remains the only GPU dispatcher, and
the package/config source remains frozen at
`15bd9e4c461a57acf761fef0a1e884df771b39188843613a73bf27d3323ac3f0`.

Regenerable Android CMake objects (594,735,742 logical bytes) and the completed
NVIDIA installer extraction (3,900,263,492 bytes) were reclaimed after checking
their exact workspace paths and inactive users. The installed 616.92 driver,
signed installer, verified debug APK, all source audio and every checkpoint
remain retained. Receipts are `android-cxx-reclaim-oct8-v1.json` and
`driver-extraction-reclaim-oct8-v1.json`; observed host free space recovered
to approximately 17.97 GB. The 10 GiB host reserve still applies.

An ordinary NTFS compression trial on the inactive owned Large step-5
checkpoint saved only 386,051 bytes. Full Windows and WSL reads matched its
owned SHA-256. Compression was therefore reversed and the uncompressed file
was reauthenticated. Restoration identity is
`6208b1d224ff960a82f133902f83af712bd0c4697c92cd55b253655f3cc621b0`.
No storage gain from checkpoint compression is assumed.

A separate supplemental reciter selection uses authenticated publisher
snapshots and excludes all 502 previously attempted recordings. Selection
identity `78f4ab6038680d573a3f47f100e4f96ae90db2efc8a65b2bd24a349dcfd6bad7`
contains 1,614 additional training, 195 development and 190 locked-test
candidates, balanced within fixed reciter partitions. Three hours is a byte
proxy, not measured accepted audio. The 883,065,911-byte conservative storage
estimate includes originals, metadata and two derivative allowances; the
execution gate separately retains 10 GiB and two future Large plus seven
Small checkpoint writes. This acquisition cannot mutate the active corpus,
dispatch training or score the locked test. Its targets remain provisional
publisher ayah references, and it adds no learner audio.

The Small proof now passed an actual 400-to-600 optimizer continuation, with
step-600 result identity
`1ff16240e3fc264ba3722c2952121d0d5e4e89cd051c583d066dc7908a0dfe5d`
and owned checkpoint receipt
`8794450606f988750135e855ed96b482f65c8d6d81f3a55c45c77b11e5bdc6c7`.
The controller has started the separate, fresh random Small wider-data pilot
with augmentation enabled, an effective batch of 32 and its first stop at
step 1,000. Its preflight is not itself optimizer progress.

`evaluate-diverse-small1000-oct8-v1.py` is queued to wait for the actual
controller exit and free GPU before running the shared development evaluation.
It authenticates the exact terminal pilot/checkpoint and produces separate
source-cohort and per-speaker WER/CER with sample counts. Six CPU regression
checks passed, including preserving a failed learner cohort despite a correct
professional cohort and rejecting incomplete/extra predictions, duplicate IDs,
unknown sources and unknown speakers. No new pilot evaluation exists yet.
The supplemental acquisition is also active under its separately sealed
budget; the current corpus/tokenizer and every existing checkpoint remain
unchanged. App lint and TypeScript checks passed on October 8.

The supplemental downloader subsequently exited on a network read timeout
after registering 609 originals. Its failure log and charged byte accounting
remain preserved. `resume-sparse-reciters-oct8-v1.py` has started the shared
full local revalidation and missing-only recovery, allowing at most three
network attempts under the same cumulative byte cap and fresh host/checkpoint
budget. The live wider Small pilot and queued development evaluator are
separate and were not restarted.

The user's latest instruction explicitly defers all Large work while we
establish useful recognition with Small. Current dispatch is Small only:
the wider Small pilot continues, its queued development evaluation waits,
and the supplemental corpus is prepared separately on CPU. The saved scope
is `work/everyayah/SMALL-FIRST-SCOPE-oct8-v1.json`. Monitor refreshes preserve
this priority and prohibit automatic Large training, profiling or evaluation.
Historical Large artifacts remain retained. The overall goal stays active.

The owner subsequently requested deletion of unneeded files because C: was
full. On October 8, verified idle Android module build/CMake outputs and the
project Gradle transform cache were removed, along with the completed NVIDIA
and WSL installer binaries. The installed driver and WSL runtime were retained.
Three inactive Large feasibility checkpoint binaries (steps 5, 10 and 300)
were also pruned after their hashes and owned run bindings were verified.
Their result reports, receipts, logs and source snapshots remain as historical
evidence; those checkpoints can no longer be loaded or resumed. Explicit
`CHECKPOINTS-PRUNED-oct8-v1.json` notices record this in both affected runs.
This supersedes the earlier retention statements only for those weights and
setup binaries; every Small checkpoint, audio file, tokenizer and the verified
phone APK was retained. Future Large training remains deferred and starts
independently random when authorised.

The two cleanup receipts, `generated-module-cache-reclaim-oct8-v1.json` and
`unused-artifact-reclaim-oct8-v1.json`, recorded a combined actual host
free-space increase of 12,581,801,984 bytes (about 12.6 GB), leaving about
15.7 GB free. Use these measured free-space changes: the initial inventory's
unique-file byte figures were invalid because cached Windows directory-entry
inode values were zero. Windows' approximately 43.7 GB paging file was not
modified. `refresh-voice-expansion-status-oct8-v3.py` records the cleanup and
pruned provenance without changing frozen training source. Small pilot training
continued to step 690 during cleanup; no new pilot development evaluation
existed then. Lint and typecheck both passed.

The separate supplemental downloader had stopped at the disk-reserve guard,
and its CPU preparation waiter exited because acquisition was incomplete.
Partial originals and failed logs remain. A future missing-only recovery needs
a new versioned helper and a fresh Small-only storage budget; the active
training corpus is unchanged.
