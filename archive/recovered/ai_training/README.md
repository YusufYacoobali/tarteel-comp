# Quran ASR from scratch

**Small (~14M) is for development/debugging. Large (~120M) is the intended production model.**
Both are built from random weights by the same NeMo CTC factory. Their architecture
and resource settings come from configuration. Small weights are never transferred
into Large. The existing `ai/` Whisper experiment is independent.

## Current status

Implemented: auditable data preparation, shared model configurations, project-trained
tokenizer command, scratch training/resume, development/test transcription scoring,
checkpoint provenance, experimental export, bounded streaming protocol/service and
an opt-in TypeScript transport adapter. The app does **not** select this adapter yet.

The owner authorised local training experiments with source-rights review deferred
on 2026-10-03. The first pinned RetaSy selection contains 109 short clips from 51
publisher-identified speakers (about 6.2 minutes). Five carry expert-correct labels;
104 carry unanimous labels from at least three human annotators. Canonical targets
are admitted only for those correct-labelled clips; incorrect clips are excluded.
This is debugging material, not an independently transcribed benchmark. A project
256-token BPE tokenizer has been trained from its training partition. GPU smoke
checkpoints exist; the first 50-clip learning proof and actual resume passed. No independent
recognition accuracy or correction performance has been established.

Real NeMo construction and a CPU CTC/gradient/AdamW interface check have passed for
both sizes. With this 256-token CTC head, actual counts are **12,690,785 (Small)** and
**115,337,473 (Large)**. The nominal NVIDIA names remain approximately 14M/120M.
Large follows the upstream executable YAML's 18 layers (its comment table says 17);
both retain the upstream 256-channel subsampling front end. Independent initial
weight hashes and diagnostic results are in `work/retasy/model-integrity-v3.json`.
Diagnostic weights were discarded. This is not an overfit proof or GPU feasibility
result. The Small GPU learning run `small-retasy-proof-lr3e4-b8-v1` subsequently
reached zero errors on its 185 training words at step 200, resumed that checkpoint
and completed another 100 optimiser steps with zero training errors. The resumed
session peaked at about 715 MiB of allocated GPU memory. Its seven held development
clips (four speakers, 22 words) had 72.7% offline WER and 86.4% streaming WER. These
small, provisional-label measurements demonstrate memorisation and poor
generalisation, not readiness for the app.

Real cache-aware NeMo streaming diagnostics passed packet/logit invariance, exact
and short final-chunk flushing, completed-chunk future-audio isolation and a
60-second cache/memory check. The constructed chunk is 640 ms. This verifies the
adapter's mechanics; it does not establish stable-word latency or streaming accuracy.
Reports and the evaluated experimental Small export are under `work/retasy/`.

Correction counting and release criteria are implemented as evaluation primitives.
Acoustic mistake candidate generation, expert-labelled calibration, stable QUL word
alignment for this model, and a calibrated correction service remain blocked on
trained/evaluated weights and suitable annotations. No correction score is invented;
the experimental service explicitly reports `correctionAvailable: false`.

## Environment

The inspected machine has an RTX 3060 Laptop GPU (6 GiB), user-reported 16 GB RAM,
and a fixed 90 GB storage budget. WSL2 and Ubuntu 24.04 are installed. Windows NVIDIA
Studio driver 616.92 is active after restart, and a CUDA tensor operation passed
with PyTorch 2.11.0+cu129. No paid/cloud compute is assumed.
Keep 10 GiB free throughout training; estimate original audio, derivatives and all
retained optimiser checkpoints before expansion. Do not delete user files.

Use a compatible **Windows** NVIDIA driver. Never install a Linux display driver in
WSL. Use Python 3.12 and run
`bash ai_training/bootstrap.sh` from the repository root. This creates an isolated
`.venv-training`, installs pinned direct dependencies and records the resolved
transitive environment. Installation, `pip check`, NeMo model construction and the
Python regression suite have passed on Ubuntu. `requirements-linux.lock.txt` constrains the
resolved transitive versions. CUDA capability checks are still mandatory. Do not share the CPU Whisper
environment or silently upgrade its dependencies.

For this laptop, `setup-linux.sh` installs the environment at
`/opt/tarteel-training/.venv` inside Ubuntu's filesystem, using `/mnt/c/dev/tarteel`
for project files. Invoke `/opt/tarteel-training/.venv/bin/python` there. Prepared
datasets embed their original-data root: prepare a separate Linux dataset version
and tokenizer rather than editing Windows-produced provenance to change paths.
Use `bash ai_training/run-linux.sh <command>` to run the installed environment with
external Hugging Face downloads and experiment telemetry disabled, and two CPU math
threads. For CPU-only integrity checks, prefix
the command with `CUDA_VISIBLE_DEVICES=-1`.

The first GPU profiles used microbatch one, then eight, with accumulation retaining
32 examples per optimiser step. Both completed two steps and checkpoint save/load.
Batch eight used 747,987,456 bytes at peak (about 713 MiB); its first optimiser step
took 3.5 seconds. These short profiles establish neither sustained throughput nor
checkpoint continuation. Driver installer files are retained in `work/setup/`.

The completed learning proof ran inside Ubuntu (no pretrained weights were loaded):

```sh
cd /mnt/c/dev/tarteel
nvidia-smi
/opt/tarteel-training/.venv/bin/python -c 'import torch; print(torch.cuda.get_device_name()); print(torch.ones(1, device="cuda").sum().item())'
bash ai_training/run-linux.sh train --size small --stage overfit --dataset ai_training/work/retasy/prepared-linux-v1 --tokenizer ai_training/work/retasy/tokenizer-linux-v1 --name small-retasy-proof-lr3e4-b8-v1 --max-steps 2000 --microbatch 8
```

This run used 50 training clips, microbatch eight and accumulation four. The default
configuration remains microbatch one; `--microbatch` explicitly overrides it. Whole
clips are padded with true audio/target lengths, never truncated. The runner prints loss,
gradient norm, throughput and peak GPU memory, saves checkpoints every 100 steps,
and stops early at <=2% training WER. The separate `--resume step-0000200.pt` session
verified optimiser continuation; training-set memorisation is not held-out accuracy.

Read-only checks work without NeMo:

```sh
python -m ai_training status
python -m ai_training config --size small
python -m ai_training config --size large
python -m ai_training storage --hours 20 --source-gib 5 --retained-checkpoints 20
```

## Source and recording contracts

For the explicitly authorised local test, pass `--experimental` to `audit` and
`prepare`. The registry must record the owner's instruction, scope
`local-training-test` and `rights_review: deferred`. These datasets retain unresolved
source status and carry `purpose: experimental-rights-deferred`; they cannot enter
the production stage or locked independent benchmark. Human label evidence, hashes,
speaker grouping and the prohibition on pretrained-generated labels still apply.
The `retasy` importer records pinned shard hashes and row-level annotation evidence:

```sh
python -m ai_training.retasy --originals ai_training/work/retasy/originals --output ai_training/work/retasy/selected-v1
python -m ai_training prepare --experimental --sources ai_training/work/retasy/selected-v1/sources.json --records ai_training/work/retasy/selected-v1/records.jsonl --data-root ai_training/work/retasy/selected-v1 --output ai_training/work/retasy/prepared-linux-v1
python -m ai_training tokenizer --dataset ai_training/work/retasy/prepared-linux-v1 --output ai_training/work/retasy/tokenizer-linux-v1
```

Importer output directories are immutable. Skip extraction if the selected version
already exists. Commercial admission below remains a separate, later review.

The bounded EveryAyah importer separates metadata planning from audio acquisition:

```sh
python -m ai_training.everyayah plan --output ai_training/work/everyayah/plan-v1 --target-hours 20
python -m ai_training.everyayah acquire --plan ai_training/work/everyayah/plan-v1 --output ai_training/work/everyayah/selected-v1 --workers 2
```

The pinned pilot plan selects 13,108 whole-ayah candidates from 17 reciters: about
16 training, two development and two test hours by file-size/bitrate estimates.
Actual decoded durations determine admission. Planned original downloads are
633,699,309 bytes; originals, metadata and two prepared PCM copies are conservatively
estimated at 4.94 GiB. Only two download requests run at a time. All originals are
hashed and retained; receipts permit bounded resumption without resetting byte caps.
Audio validation uses a bounded full decode, captures native decoder diagnostics,
and records actual frames, mono peak and decoded-sample hashes. MP3 header lengths
may overstate the decoded audio; their discrepancy is retained rather than filled
with stale block-buffer samples. Preparation checks the same full decoded samples
before resampling. Decoder revisions revalidate cached originals locally, archive
prior receipt/document hashes and retain their ancestry without redownloading.
Targets come from the pinned human-published Tanzil text, with its original notice.
The warned EveryAyah XML and ambiguous first-ayah basmalah boundaries are excluded.
Reading evidence is documentary; this release's speech, mistakes and boundaries have
not been independently transcribed. These provisional targets stay experimental.

The completed full-decode validation retained 12,911 of 13,108 recordings from 17
reciters: 19.358 hours and 2,470 distinct verse targets before preparation and
duplicate isolation. It quarantined 169 native decoder diagnostics and 28 duration
or format failures. Cached originals were revalidated without additional downloads.
Preparation uses bounded in-memory decoding where possible and verifies the exact
decoded sample receipt, with the same checks on native fallback. It budgets output
audio and manifests against the actual host volume before creating a dataset.

The prepared Linux version retained all 12,911 unique clips: 15.6797 training,
1.8810 development and 1.7977 test hours. Its project-trained 256-token BPE model
has SHA-256 `60685738914596e491ce16371a482f00bc69b868ec8a91bec5c1f338179ad0fc`.
The tokenizer uses only this version's training transcripts; held development/test
text did not enter its vocabulary training. The small RetaSy tokenizer is separate.

The first whole-corpus readiness report found two CTC-infeasible training clips.
`python -m ai_training.derive` creates a separate immutable version by excluding
explicitly named whole clips from a hash-pinned report and parent dataset. It keeps
remaining labels, audio bytes and speaker partitions unchanged, records exclusion
lineage, and preserves the original dataset. Train a new tokenizer for the derived
dataset and rerun readiness before using it. This is an explicit quarantine step,
not automatic length filtering inside training.

The current corrected version is `work/everyayah/prepared-linux-v2` (12,909 clips).
Its separately trained tokenizer is `work/everyayah/tokenizer-linux-v2`, model
SHA-256 `90aad0622e32831376bfbe5063bb3e14c5f5fc5405d064ea91c41420d12dec3b`.
The 50-clip random Small learning proof is `small-everyayah-proof-lr3e4-b8-v2`;
its run is separate from the completed RetaSy proof. Corpus readiness passed and
actual proof resume reached zero errors across 237 training words at step 400.
The fresh random pilot `small-everyayah-pilot-lr3e4-b8-v2` uses the full training
partition and evaluates 1,257 development clips from six unseen reciters. No proof
weights are imported. Its first step-500 development result was 100% WER across
5,731 words; actual resume completed step 1,000 at 99.9302% WER. This still does
not show useful generalisation. Both results and the detailed step-1,000 evaluation
are preserved. The matched fresh `1e-3` pilot also reached step 1,000, at 100% WER.
The saved comparison verified equal initialization, data, tokenizer, source and
schedule; its four-error difference does not establish useful recognition.
The fresh masks-off Small pilot reached resumed step 1,000 at 99.4765% development
WER and 99.6350% WER on the identical 250-clip training probe. Both remain poor.
A hash-identical prepared-data cache on WSL ext4 preserves the same v2 dataset and
tokenizer and improved observed optimizer throughput. The next bounded experiment
continues this unchanged run to step 3,000 to test additional exposure; Large remains
on hold pending useful recognition. See `VERIFICATION.md` for counts and report IDs.

Copy `sources.json` into a private, versioned dataset directory. A source may become
`approved` only after a human establishes suitable commercial training rights.
Approval requires `commercial_training: true`, `owner`, `license`, `url`,
`attribution`, named `reviewer`, `reviewed_at`, `evidence_path` and
`evidence_sha256`. Evidence paths and original audio paths are relative to `--data-root`.
No current candidate is approved. `source-audit.json` records the checked revisions,
metadata hashes and missing evidence. Tadabur is explicitly excluded under its
published CC BY-NC 4.0 terms unless separate suitable permission is established.
A licence string alone is not
evidence that a dataset publisher owns each recording.

The input JSONL contains one reviewed, already segmented clip per line:

```json
{"id":"clip-001","source_id":"your-cleared-source","audio":"originals/clip-001.wav","sha256":"ACTUAL_FILE_SHA256","speaker_id":"reviewed-global-speaker-001","session_id":"session-001","original_recording_id":"recording-001","duplicate_group":"reviewed-group-001","reading":"hafs","spoken_text":"ACTUAL VERBATIM ARABIC","expected_text":"INTENDED VERSE TEXT","condition":"learner","label_origin":"human","review":{"reviewer":"NAMED REVIEWER","verbatim":true,"boundaries":true,"speaker_identity":true,"near_duplicates":true}}
```

This is a schema illustration, **not** an approved training record. Conditions are
`correct`, `learner` or `non_recitation`. Use the same global speaker identity across
sources. `duplicate_group` records manual near-duplicate review; automatic decoded-PCM
hashing detects exact copies, not every re-encoded/trimmed near duplicate. Unreviewed
near duplicates block admission. Spoken text must include mistakes and repairs;
expected text is never substituted as a training target. Do not use pretrained ASR
to create labels. Preserve original Quran display text and provenance separately.

```sh
python -m ai_training audit --sources /data/sources.json --records /data/records.jsonl --data-root /data
python -m ai_training prepare --sources /data/sources.json --records /data/records.jsonl --data-root /data --output ai_training/work/dataset-v1
python -m ai_training tokenizer --dataset ai_training/work/dataset-v1 --output ai_training/work/tokenizer-v1
```

Preparation resamples whole clips to mono 16 kHz PCM16, preserves raw audio, keeps
verbatim text separate from expected text, and groups speakers/sessions/originals/
duplicates before deterministic 80/10/10 splitting. Tiny corpora may have empty splits:
the training gate rejects inadequate development coverage. Exact duplicate audio is
sampled once; conflicting transcripts are rejected. Corpus versions are immutable.

No audio is automatically cropped to meet the 4/8-second training limit. Produce
reviewed segments with matching transcripts first. Tokenizer creation uses only the
training partition, with 256 BPE tokens and full observed character coverage. A corpus
too small to learn 256 tokens fails rather than borrowing another tokenizer.

## Training progression

All commands use the same dataset/tokenizer and runner. Example first run:

```sh
python -m ai_training inspect-models --dataset ai_training/work/dataset-v1 --tokenizer ai_training/work/tokenizer-v1 --output ai_training/work/model-integrity.json
python -m ai_training train --size small --stage overfit --dataset ai_training/work/dataset-v1 --tokenizer ai_training/work/tokenizer-v1 --name small-proof
```

Run `inspect-models` first: it records both actual parameter counts and independent
random-weight fingerprints, then checks CTC output shape, finite loss/gradients and
one AdamW update on a real training clip before discarding the diagnostic weights.
It requires a verified dataset/tokenizer and NeMo. These CPU checks do not prove GPU
feasibility or recognition quality.

The proof uses 20–50 training clips. Its target is <=2% training WER, not independent
accuracy. Initial weights are fingerprinted, all actual parameters counted, and
checkpoints saved every 100 optimiser steps. Loss and gradients must stay finite;
CTC frames must accommodate target tokens and intervening repeated-token blanks.

Use `--checkpoint-every` to explicitly change retention frequency for a longer run.
The final step is always saved. Preflight budgets all planned checkpoints and the
10 GiB reserve; it never deletes checkpoints to make a run fit. Resume requires the
same recorded cadence and all other configuration values.

`--spec-augment on|off` controls spectrogram masking through shared configuration
for both sizes. The default remains on for pilots and production; tiny learning
proofs, feasibility runs and inference always disable it. An off experiment starts
from fresh random weights. Keep the flag unchanged when resuming. Existing
checkpoints without this field retain their original construction behavior.

For a long pilot, use `--stop-after 1000` to pause at that absolute optimiser step
while keeping the full `--max-steps` schedule. The pause must fall on checkpoint
cadence (or equal max_steps). Resume its latest checkpoint with the same training
configuration and omit the pause, or specify a later pause. This verifies actual
continuation without repeating a completed run or changing its scheduler. Resume
storage preflight counts only the checkpoints still to be written, including any
new branch from an earlier checkpoint; saved checkpoints remain intact.

Resume a saved **non-final** checkpoint using the same arguments plus
`--resume step-0000100.pt`. No config/code changes are allowed on resume. At least one
real resumed optimiser step is required for a stage to pass. If a run reaches its
configured step limit, resume an earlier checkpoint; do not change max_steps under
the same run identity. Keep checkpoint filenames and receipts together.
Resuming an earlier step preserves existing later checkpoints under distinct filenames;
each new checkpoint records its parent receipt. Prerequisites must use the same tokenizer.

New runs retain the actual package source, architecture configurations, dependency
locks and notices under `source-snapshot/ai_training/`. This includes uncommitted
changes; the Git revision and dirty status are recorded separately. The snapshot
inventory is hashed and checked on resume. Older runs retain their recorded source
fingerprints but do not gain a retroactive source snapshot. To reconstruct a run's
code, run from its `source-snapshot/` directory as a separate package root and pass
the original absolute dataset, tokenizer and `--workspace` paths. The workspace
keeps the shared GPU lock and run identity. Do not replace the active working tree
to resume an old experiment.

Subsequent stages:

| Size / stage | Required `--prerequisite` run directories |
|---|---|
| small / pilot | Passed small overfit |
| large / feasibility | Passed small pilot |
| large / pilot | Passed small pilot and large feasibility |
| large / production | Passed small pilot and large feasibility |

Pilot/production require >=10 admitted training hours and >=3 unseen development
speakers. Pilot learning must improve development WER relative to random
initialisation. Large feasibility must pass the tiny learning and resumed-step test.
Every new stage constructs fresh random weights; prerequisites are evidence only.
The production run never loads debug/Small weights. Use distinct run names for the
`0.0003` and `0.001` learning-rate candidates. Resource failure stops the run; it never
changes architecture, imports pretrained weights or starts cloud work.
The Large pilot supports the owner's authorised local test with rights review
deferred. Production still requires completed rights review. All current exports
remain explicitly experimental, with correction and production approval disabled.
Development prediction uses the configured bounded microbatch and true clip
lengths. Validation runs in FP32 with cuDNN TF32 disabled inside a restoring context;
the BF16 training forward is unchanged. Evaluation reports record this precision
and batch size. An owned seven-clip GPU profile preserved every greedy prediction
while batch eight ran over twice as fast; this small profile is not a general
accuracy or throughput guarantee.

Training holds a workspace GPU lock. The service and evaluations use the same lock.
Do not train and serve simultaneously or use different workspaces to evade it.
After a crash, verify the recorded PID has exited before manually removing a stale lock.
Receipts detect accidental changes and cross-run substitution; they are not a
cryptographic attestation against an operator who can rewrite both code and metadata.

## Evaluation and export

```sh
python -m ai_training evaluate --run ai_training/work/runs/small-proof --checkpoint step-0000200.pt --dataset ai_training/work/dataset-v1 --tokenizer ai_training/work/tokenizer-v1 --split dev --output ai_training/work/small-dev.json
python -m ai_training export --run ai_training/work/runs/small-proof --checkpoint step-0000200.pt --tokenizer ai_training/work/tokenizer-v1 --evaluation ai_training/work/small-dev.json --output ai_training/work/small-debug-bundle
```

Evaluation scores actual spoken text, including silence hallucinations, with
speaker-bootstrap intervals. Test evaluation is reserved for a frozen Large
production candidate and recorded once per run. Use dev results for model selection.
For the planned learning-rate comparison, evaluate both pilot checkpoints at the
same step, then run `python -m ai_training.compare --dataset DATASET --candidate
RUN_3E4 DEV_REPORT_3E4 --candidate RUN_1E3 DEV_REPORT_1E3 --output NEW_REPORT.json`.
The comparison checks matched training settings and source, recomputes scores from
all development predictions, and reports the paired speaker-bootstrap WER
difference. It never selects from test results or calls a lower observed WER a
statistically established advantage.
Exports are experimental and contain restricted-load weights, tokenizer, config/run
lineage, exact-checkpoint evaluation, hashes and licence notices. No export constitutes
production or correction approval.

Beta targets: correct WER <=5%, learner WER <=10%, correction precision >=99%, recall
>=90%, false corrections <=1/hour, stable-word p95 <=1.5s and verdict p95 <=2s after
sufficient evidence. Require >=50 unseen speakers, >=10 hours correct audio, >=1,000
annotated mistakes, speaker confidence intervals, uncertainty reporting and physical
iOS/Android validation. Whole-Quran claims require all 114 surahs. `release.py` fails
closed on absent measurements. 99.98% is an ambition, not a promise.
Use `python -m ai_training release-check --evidence measured-evidence.json` to inspect
the checklist. This accepts reviewed measurement summaries; it does not manufacture
missing benchmarks, verify their truth independently or enable the app provider.

## Human transcript and mistake review

`annotations.py` creates review packets with blank actual transcripts, events and
reviewer entries. Intended display text stays separate. It can import the existing
app QUL pages and manifest into a hashed registry of spoken word keys, excluding
verse-marker pseudo-words. The original display files are never edited.

```sh
python -m ai_training.annotations qul-registry --pages src/data/mushaf-pages.json --manifest src/data/mushaf-manifest.json --output ai_training/work/review/qul-word-registry-v1.json
python -m ai_training.annotations packet --dataset DATASET --split dev --qul-registry REGISTRY --output NEW_PACKET.json
python -m ai_training.annotations template --packet PACKET --output NEW_HUMAN_ENTRIES.json
python -m ai_training.annotations validate --packet PACKET --annotations COMPLETED_HUMAN_ENTRIES --dataset DATASET --output NEW_REVIEW_REPORT.json
```

Completed entries require two distinct declared qualified human reviewers bound to
the exact audio and annotation hashes. The validator checks spans, localized events,
subsequent spoken evidence for omissions, and repair links; it keeps repetitions,
self-corrections and uncertainty separate from unresolved mistakes. These are
paperwork and consistency checks. They cannot establish that a reviewer listened,
verify qualification or infer the correct location from audio. Reports never grant
automatic gold, training or release admission. The existing seven-clip RetaSy dev
packet and human-entry template under `work/review/` remain blank.

## Experimental streaming

```sh
python -m ai_training serve
# Reports unavailable and refuses audio until an evaluated project bundle is provided:
python -m ai_training serve --bundle ai_training/work/small-debug-bundle
```

This separate service binds to `127.0.0.1:8766`; the existing `ai.server` and
`/v1/transcribe` are unchanged. `/v2/recitation` accepts protocol-2 JSON messages:

- `start`: `sessionId`, `protocol: 2`, `sampleRate: 16000`.
- `audio`: same session ID, zero-based `sequence`, continuous `sampleOffset`, base64
  little-endian PCM16 mono `pcm`, at most one second per packet. Wait for `ack`.
- `stop`: next sequence/current offset, no audio; flush before receiving `stopped`.

Responses include `ready`, full-session `transcript` revisions, `ack`, `stopped` and
`error`. Text is a full-session revision; each span identifies the newly processed
audio frames and excludes held audio or final padding. Spans are not calibrated word timing.
Confidence is null. No alignment/correction verdict is emitted. Audio stays in memory.
Only one session is accepted; missing/duplicate packets stop it. A 30-minute session
cap, bounded websocket queue and a two-second client PCM budget prevent unbounded
backlog. Native access requires an explicit development tunnel, such as Android USB
port forwarding; this is not a publicly exposed production service.

`ScratchRecitationEngine` requires `enabled: true`, a disclosed URL and a socket
factory. The existing app provider is unchanged. Before UI integration, verify actual
cache-aware streaming equivalence, final flushing, future-context isolation, word
alignment and physical microphone behaviour. The adapter never sends expected verse
text to the recognizer.

## Checks

```sh
python -m unittest discover -s ai_training/tests -v
node scripts/verify-scratch-recitation.mjs
npm run typecheck
npm run lint
```

Contract tests use synthetic fixture audio and fake permission documents exclusively
inside temporary directories. They test code paths, not learning or real data rights.
No GPU accuracy, actual NeMo execution or physical-device performance is implied.
