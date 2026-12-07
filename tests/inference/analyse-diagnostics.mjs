// Node 24, offline. Stream recordings and posterior tensors from a private temporary directory.
import {
  openSync,
  closeSync,
  readSync,
  writeFileSync,
  readFileSync,
  statSync,
  createReadStream,
  createWriteStream,
  mkdtempSync,
  rmSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir, homedir } from "node:os";
import { pipeline } from "node:stream/promises";
import { Transform } from "node:stream";
import { crc32 } from "node:zlib";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { isDeepStrictEqual } from "node:util";
import yauzl from "yauzl";
import { createTilawa } from "@tilawa/core/node";
import {
  SDK_VERSION,
  ENGINE_REVISION,
  MODEL_REGISTRY,
  loadReferenceIndex,
} from "@tilawa/core";

const [zipPath, ...args] = process.argv.slice(2);
if (!zipPath)
  throw Error(
    "Usage: node tests/inference/analyse-diagnostics.mjs SESSION.zip [--cache DIR] [--annotations FILE.jsonl] [--output PREFIX]",
  );
const opt = (k, def) => (args.includes(k) ? args[args.indexOf(k) + 1] : def);
const cache = resolve(
  opt(
    "--cache",
    process.env.TILAWA_CACHE_DIR ?? join(homedir(), ".cache", "tilawa"),
  ),
);
const prefix = opt("--output", zipPath + ".analysis");
const required = [
  "session.json",
  "recitation.wav",
  "phonemes.jsonl",
  "acoustic-evidence.bin",
  "acoustic-metadata.json",
  "tracking.jsonl",
  "harakah.jsonl",
  "lexical.jsonl",
  "replay.jsonl",
  "events.jsonl",
  "performance.json",
  "summary.json",
  "listener.jsonl",
  "metrics.jsonl",
];
const dir = mkdtempSync(join(tmpdir(), "tilawah-analysis-"));
const path = (name) => join(dir, name);
const parse = (name) => JSON.parse(readFileSync(path(name), "utf8"));
function check(ok, reason) {
  if (!ok) throw Error(reason);
}
async function unpack() {
  const zip = await new Promise((ok, no) =>
    yauzl.open(zipPath, { lazyEntries: true }, (e, z) => (e ? no(e) : ok(z))),
  );
  const seen = new Set();
  await new Promise((ok, no) => {
    zip.once("error", no);
    zip.once("end", ok);
    zip.on("entry", async (e) => {
      try {
        const name = e.fileName;
        check(
          required.includes(name) || name === "annotations.jsonl",
          "Unexpected ZIP member " + name,
        );
        check(!seen.has(name), "Duplicate ZIP member " + name);
        seen.add(name);
        const source = await new Promise((yes, fail) =>
          zip.openReadStream(e, (err, s) => (err ? fail(err) : yes(s))),
        );
        let crc = 0;
        await pipeline(
          source,
          new Transform({
            transform(chunk, _, cb) {
              crc = crc32(chunk, crc);
              cb(null, chunk);
            },
          }),
          createWriteStream(path(name), { flags: "wx" }),
        );
        check(
          crc === e.crc32 && statSync(path(name)).size === e.uncompressedSize,
          "Corrupt ZIP entry " + name,
        );
        zip.readEntry();
      } catch (err) {
        zip.close();
        no(err);
      }
    });
    zip.readEntry();
  });
  required.forEach((n) => check(seen.has(n), "Missing " + n));
  return seen;
}
// A bounded UTF-8 decoder for synchronous callbacks inside the SDK.
function* rows(file) {
  const fd = openSync(file, "r"),
    buffer = Buffer.alloc(65536),
    decoder = new TextDecoder("utf8", { fatal: true });
  let rest = "";
  try {
    for (;;) {
      const n = readSync(fd, buffer, 0, buffer.length, null);
      const parts = (
        rest + decoder.decode(buffer.subarray(0, n), { stream: !!n })
      ).split("\n");
      rest = parts.pop();
      for (const line of parts) if (line) yield JSON.parse(line);
      check(rest.length < 32 * 1024 * 1024, "Invalid oversized trace record");
      if (!n) {
        if (rest.trim()) yield JSON.parse(rest);
        break;
      }
    }
  } finally {
    closeSync(fd);
  }
}
const records = (name) => rows(path(name + ".jsonl"));
function* only(it, filter) {
  for (const r of it) if (filter(r)) yield r;
}
function chunk(fd, offset, length) {
  check(
    Number.isSafeInteger(length) &&
      length >= 0 &&
      length <= 64 * 1024 * 1024 &&
      Number.isSafeInteger(offset) &&
      offset >= 0,
    "Invalid binary range",
  );
  const b = Buffer.alloc(length);
  let n = 0;
  while (n < length) {
    const got = readSync(fd, b, n, length - n, offset + n);
    check(got > 0, "Truncated binary block");
    n += got;
  }
  return b;
}
function values(fd, desc) {
  const Type = { u8: Uint8Array, f32le: Float32Array, f64le: Float64Array }[
    desc.dtype
  ];
  check(
    Type &&
      Array.isArray(desc.shape) &&
      desc.shape.every((x) => Number.isSafeInteger(x) && x >= 0),
    "Invalid tensor descriptor",
  );
  const n = desc.shape.reduce((a, b) => a * b, 1);
  check(
    n * Type.BYTES_PER_ELEMENT === desc.bytes,
    "Invalid tensor shape/length",
  );
  const data = chunk(fd, desc.offset, desc.bytes);
  return new Type(data.buffer, data.byteOffset, n);
}
function expand(fd, obj) {
  if (obj && typeof obj === "object") {
    if (obj.dtype) return Array.from(values(fd, obj));
    if (Array.isArray(obj)) return obj.map((v) => expand(fd, v));
    return Object.fromEntries(
      Object.entries(obj).map(([k, v]) => [k, expand(fd, v)]),
    );
  }
  return obj;
}
const addr = (w) => w && [w.surah, w.ayah, w.word].join(":");
const copy = (v) =>
  JSON.parse(
    JSON.stringify(v, (_, x) =>
      typeof x === "number" && !Number.isFinite(x) ? String(x) : x,
    ),
  );
function comparator(iterator) {
  let seen = 0,
    different = 0,
    first;
  return {
    add(v) {
      const x = iterator.next();
      seen++;
      const got = copy(v);
      if (x.done || !isDeepStrictEqual(x.value, got)) {
        different++;
        first ??= { number: seen, expected: x.value, actual: got };
      }
    },
    end() {
      let missing = 0;
      for (const ignored of iterator) missing++;
      return { seen, different, missing, ...(first ? { first } : {}) };
    },
  };
}
function* project(it, fn) {
  for (const row of it) yield fn(row);
}
const rawEvents = () =>
  project(
    only(
      records("events"),
      (r) => r.kind === "app-received" && r.event.type !== "capabilities",
    ),
    (r) => r.event,
  );
function* logical(stream, filter) {
  for (const { seq, atSample, wallMs, ...r } of records(stream))
    if (filter(r)) yield r;
}
async function investigate() {
  const members = await unpack(),
    s = parse("session.json"),
    meta = parse("acoustic-metadata.json"),
    summary = parse("summary.json");
  const performance = parse("performance.json");
  check(
    s.schema === "tilawah.ai-diagnostics/1" && s.complete,
    "Incomplete or unsupported bundle: " + (s.diagnosticFailure ?? s.schema),
  );
  check(
    s.sdk === SDK_VERSION && s.engineRevision === ENGINE_REVISION,
    "SDK revision mismatch: install the app revision " +
      s.appRevision +
      " and run npm ci --prefix tests/inference",
  );
  check(
    !s.expectedSdk || s.expectedSdk === s.sdk,
    "Phone reported a stale SDK",
  );
  check(
    !s.expectedEngine || s.engineRevision === s.expectedEngine,
    "Phone reported a stale SDK source revision",
  );
  const tier = MODEL_REGISTRY.tiers.find(
    (t) =>
      t.sha256 === s.model.sha256 &&
      t.id === s.model.id &&
      t.tier === s.model.tier,
  );
  check(tier, "Unsupported model revision");
  const modelFile = join(
    cache,
    tier.id + "@" + tier.version,
    tier.manifest.file,
  );
  const hash = createHash("sha256");
  for await (const buf of createReadStream(modelFile)) hash.update(buf);
  check(hash.digest("hex") === tier.sha256, "Local model SHA-256 mismatch");
  globalThis.fetch = () => {
    throw Error("This analysis requires verified offline assets");
  };
  const ref = loadReferenceIndex(
    JSON.parse(
      readFileSync(
        createRequire(import.meta.url).resolve(
          "@tilawa/core/assets/ref-v3.json",
        ),
      ),
    ),
  );
  check(ref.version === s.reference, "Quran reference mismatch");
  const binary = openSync(path("acoustic-evidence.bin"), "r"),
    wav = openSync(path("recitation.wav"), "r");
  let engine;
  try {
    check(
      statSync(path("acoustic-evidence.bin")).size === meta.binaryBytes,
      "Incorrect acoustic byte count",
    );
    const head = chunk(wav, 0, 44);
    check(
      head.toString("ascii", 0, 4) === "RIFF" &&
        head.toString("ascii", 8, 12) === "WAVE" &&
        head.readUInt16LE(20) === 3 &&
        head.readUInt16LE(22) === 1 &&
        head.readUInt16LE(34) === 32 &&
        head.readUInt32LE(24) === s.rate &&
        head.readUInt32LE(40) === s.frames * 4 &&
        statSync(path("recitation.wav")).size === 44 + s.frames * 4,
      "Invalid float PCM",
    );
    let previousEnd = 0,
      frame = 0;
    const vocab = tier.manifest.tokens.length + 1;
    for (const row of records("phonemes")) {
      if (row.kind === "input") {
        check(
          row.start === previousEnd &&
            row.end >= row.start &&
            row.rate === s.rate,
          "Noncontiguous inference input",
        );
        previousEnd = row.end;
        continue;
      }
      const main = row.arrays.log_probs;
      check(
        main.shape.at(-1) === vocab &&
          main.shape.at(-2) >= row.validFrames &&
          row.frameMs === tier.manifest.frameMs,
        "Invalid final-head dimensions",
      );
      check(
        row.arrays.inter1_log_probs.shape.at(-1) === vocab &&
          row.arrays.timing_log_probs.shape.at(-2) >= row.validFrames * 2,
        "Invalid secondary head dimensions",
      );
      if (row.replayOffsetMs === undefined) {
        check(row.startFrame === frame, "Noncontiguous acoustic frames");
        frame += row.validFrames;
      }
      Object.values(row.arrays).forEach((a) => values(binary, a));
    }
    check(
      previousEnd === s.frames &&
        (frame === 0 ||
          meta.tokens?.join("") === "<blank>" + tier.manifest.tokens),
      "Input or inventory mismatch",
    );
    engine = await createTilawa({
      tier: tier.tier,
      models: "v2",
      cacheDir: cache,
      threads: s.threads ?? 1,
    });
    const begin = (policy) =>
      s.passage
        ? engine.startMemorization(s.passage, policy)
        : engine.startFreeRecitation(policy);
    const base = {
      hint: s.hint ?? undefined,
      ...(s.nextWord ? { confirm: { after: "next-word" } } : {}),
    };
    const windows = only(
      records("phonemes"),
      (r) => r.kind === "window" && r.replayOffsetMs === undefined,
    );
    const budget = only(records("replay"), (r) => r.kind === "budget");
    const compare = comparator(rawEvents());
    const tracking = comparator(logical("tracking", () => true));
    const lexical = comparator(logical("lexical", () => true));
    const decisions = comparator(
      logical("harakah", (r) => r.kind !== "assessment"),
    );
    const counters = {
      windows: 0,
      tensors: 0,
      floatValues: 0,
      maxAbsDelta: 0,
      topTokenDifferences: 0,
      phonemeWindowsDifferent: 0,
      mismatchedWindows: 0,
    };
    const session = begin({
      ...base,
      audioBacklogMs: () => budget.next().value?.backlogMs ?? 0,
      onDiagnostic(channel, kind, data) {
        if (channel === "tracking") tracking.add({ kind, ...data });
        if (channel === "lexical") lexical.add({ kind, ...data });
        if (channel === "harakah") decisions.add({ kind, ...data });
      },
      onAcousticWindow(w) {
        if (w.replayOffsetMs !== undefined) return;
        const row = windows.next().value;
        counters.windows++;
        if (
          !row ||
          row.startFrame !== w.startFrame ||
          row.validFrames !== w.validFrames
        ) {
          counters.mismatchedWindows++;
          return;
        }
        if (!isDeepStrictEqual(row.phonemes, w.phonemes))
          counters.phonemeWindowsDifferent++;
        for (const [name, t] of Object.entries(w.outputs)) {
          check(
            row.arrays[name] &&
              isDeepStrictEqual(row.arrays[name].shape, [...t.dims]),
            "Tensor shape differs for " + name,
          );
          const expected = values(binary, row.arrays[name]);
          counters.tensors++;
          counters.floatValues += expected.length;
          for (let i = 0; i < expected.length; i++)
            counters.maxAbsDelta = Math.max(
              counters.maxAbsDelta,
              Math.abs(expected[i] - t.data[i]),
            );
          if (name === "log_probs")
            for (let i = 0; i < w.validFrames; i++) {
              let a = 0,
                b = 0;
              for (let j = 1; j < vocab; j++) {
                if (expected[i * vocab + j] > expected[i * vocab + a]) a = j;
                if (t.data[i * vocab + j] > t.data[i * vocab + b]) b = j;
              }
              if (a !== b) counters.topTokenDifferences++;
            }
        }
      },
    });
    try {
      session.subscribe((e) => {
        if (e.type !== "capabilities") compare.add(e);
      });
      for (const r of only(records("phonemes"), (r) => r.kind === "input")) {
        const data = chunk(wav, 44 + 4 * r.start, 4 * (r.end - r.start));
        await session.pushAudio(
          new Float32Array(data.buffer, data.byteOffset, r.end - r.start),
          s.rate,
        );
      }
      await session.end();
    } finally {
      session.dispose();
    }
    for (const unused of windows) counters.mismatchedWindows++;
    const fromTransport = comparator(rawEvents()),
      replayed = begin(base);
    try {
      replayed.subscribe((e) => {
        if (e.type !== "capabilities") fromTransport.add(e);
      });
      let final = false;
      for (const row of records("listener")) {
        check(!final, "Evidence after final chunk");
        const e = expand(binary, row.evidence);
        if (row.final) {
          final = true;
          replayed.endEvidence(e);
        } else replayed.pushEvidence(e);
      }
      if (!final) replayed.endEvidence();
    } finally {
      replayed.dispose();
    }
    // Replay all captured ONNX outputs, including secondary listener calls, through the
    // ordinary PCM entry point. The backend never consults a reference or model here.
    const recordedWindows = only(
      records("phonemes"),
      (r) => r.kind === "window",
    );
    const fakeBackend = {
      name: "recorded-onnx",
      async run(input) {
        const row = recordedWindows.next().value;
        check(row, "Checker requested an unrecorded ONNX window");
        const out = {};
        for (const [key, desc] of Object.entries(row.arrays))
          out[key] = {
            type: "float32",
            dims: desc.shape,
            data: values(binary, desc),
          };
        for (const state of tier.manifest.states)
          out["new_" + state.name] = input[state.name];
        return out;
      },
    };
    const archiveEngine = await createTilawa({
      model: {
        manifest: tier.manifest,
        backend: fakeBackend,
        supported: tier.supported,
      },
    });
    const archiveCompare = comparator(rawEvents());
    const archiveTracking = comparator(logical("tracking", () => true));
    const archiveLex = comparator(logical("lexical", () => true)),
      archiveVowels = comparator(
        logical("harakah", (r) => r.kind !== "assessment"),
      );
    const originalBudget = only(records("replay"), (r) => r.kind === "budget");
    const archivePolicy = {
      ...base,
      audioBacklogMs: () => originalBudget.next().value?.backlogMs ?? 0,
      onDiagnostic(channel, kind, data) {
        if (channel === "tracking") archiveTracking.add({ kind, ...data });
        if (channel === "lexical") archiveLex.add({ kind, ...data });
        if (channel === "harakah") archiveVowels.add({ kind, ...data });
      },
    };
    const replaySession = s.passage
      ? archiveEngine.startMemorization(s.passage, archivePolicy)
      : archiveEngine.startFreeRecitation(archivePolicy);
    try {
      replaySession.subscribe((e) => {
        if (e.type !== "capabilities") archiveCompare.add(e);
      });
      for (const r of only(records("phonemes"), (r) => r.kind === "input")) {
        const b = chunk(wav, 44 + 4 * r.start, 4 * (r.end - r.start));
        await replaySession.pushAudio(
          new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4),
          s.rate,
        );
      }
      await replaySession.end();
      check(recordedWindows.next().done, "Unused recorded acoustic windows");
    } finally {
      replaySession.dispose();
      await archiveEngine.dispose();
    }
    const pcmDifferences = compare.end(),
      archivedDifferences = archiveCompare.end();
    const runtimeDifference =
      counters.mismatchedWindows > 0 ||
      counters.topTokenDifferences > 0 ||
      counters.phonemeWindowsDifferent > 0 ||
      pcmDifferences.different > 0 ||
      pcmDifferences.missing > 0;
    const annotations = opt(
      "--annotations",
      members.has("annotations.jsonl") ? path("annotations.jsonl") : null,
    );
    const findings = annotations
      ? [...rows(annotations)].map((a) =>
          classify(a, s.rate, counters, s.source, ref, binary, meta.tokens),
        )
      : [];
    // Enumerate the declared span against the actual pinned Hafs reference. Distinguish never visited sites.
    const attempted = new Set();
    for (const r of records("harakah"))
      if (r.kind === "hypotheses" || r.kind === "deferred")
        attempted.add(addr(r.word) + "/" + r.site);
    const first = s.passage?.from ?? summary.expectedWords?.[0],
      last = s.passage?.to ?? summary.expectedWords?.at(-1);
    const key = (w) => (typeof w === "string" ? w : addr(w));
    const start = ref.words.findIndex((w) => addr(w) === key(first)),
      end = ref.words.findIndex((w) => addr(w) === key(last));
    let referenceSites = 0,
      unattempted = 0;
    const unreachedWords = [];
    if (start >= 0 && end >= start)
      for (let i = start; i <= end; i++) {
        const w = ref.words[i],
          str = ref.phonemes.slice(w.start, w.end);
        const sites = [];
        for (let j = 0; j < str.length; j++)
          if ("aiu".includes(str[j])) {
            referenceSites++;
            if (!attempted.has(addr(w) + "/" + j)) {
              sites.push(j);
              unattempted++;
            }
          }
        if (sites.length) unreachedWords.push({ word: addr(w), sites });
      }
    return {
      schema: s.schema,
      appRevision: s.appRevision,
      sdkPackageRevision: s.pinnedSdkRevision,
      engineRevision: s.engineRevision,
      sdk: s.sdk,
      model: s.model,
      runtimeAssessment: runtimeDifference
        ? {
            stage: "runtime",
            note: "PCM replay differs; compare handset outputs against the recorded-window replay before attributing a labelled mistake.",
          }
        : {
            stage: "matched",
            note: "CPU reproduction agreed on decoded tokens and public events.",
          },
      frames: s.frames,
      sampleRate: s.rate,
      acoustics: counters,
      pcmEvents: pcmDifferences,
      trackingTrace: tracking.end(),
      lexicalTrace: lexical.end(),
      pronunciationTrace: decisions.end(),
      storedEvidenceEvents: fromTransport.end(),
      recordedWindowEvents: archivedDifferences,
      recordedWindowTracking: archiveTracking.end(),
      recordedWindowLexical: archiveLex.end(),
      recordedWindowPronunciation: archiveVowels.end(),
      evidenceReplayScope:
        "Stored listener transport bypasses the acoustic backend and PCM-dependent secondary replay.",
      coverage: { referenceSites, unattempted, unreachedWords },
      summary,
      performance,
      findings,
      annotations: findings.length
        ? "provided"
        : "No deliberate mistake labels supplied; learner accuracy cannot be inferred.",
    };
  } finally {
    closeSync(binary);
    closeSync(wav);
    await engine?.dispose();
  }
}
function classify(a, rate, runtime, source, ref, binary, tokens) {
  check(
    typeof a.word === "string" &&
      /^\d+:\d+(?::\d+)?$/.test(a.word) &&
      Number.isFinite(a.timeMs),
    "Annotations require word and timeMs",
  );
  const matches = (w) =>
    addr(w) === a.word ||
    (a.word.split(":").length === 2 && addr(w)?.startsWith(a.word + ":"));
  const near = (r) =>
    Math.abs((r.atSample * 1000) / rate - a.timeMs) < (a.toleranceMs ?? 6000);
  const isWord = (r) =>
    near(r) &&
    matches(r.word ?? r.location) &&
    (a.occurrence === undefined ||
      r.occurrence === undefined ||
      r.occurrence === a.occurrence);
  const omission = ["omission", "missing_word", "missing_passage"].includes(
    a.kind,
  );
  const related = [
    ...only(
      records("events"),
      (r) =>
        r.kind === "sdk-emitted" &&
        r.event.type === "checker" &&
        (near(r) ||
          r.event.evidenceIntervalMs?.some(
            (t) => Math.abs(t - a.timeMs) < (a.toleranceMs ?? 6000),
          )) &&
        (a.occurrence === undefined ||
          (r.event.occurrence ?? 1) === a.occurrence) &&
        matches(r.event.location) &&
        r.event.state === "confirmed" &&
        (omission
          ? ["omitted_word", "skipped_passage"].includes(r.event.errorClass)
          : r.event.errorClass === "short_vowel" &&
            (!a.spoken || r.event.observed === a.spoken)),
    ),
  ];
  const reasons = [];
  if (related.length) {
    for (const r of related) {
      const id = r.event.id + "/" + (r.event.occurrence ?? 1);
      for (const e of records("events"))
        if (
          (e.id === id ||
            (e.id === r.event.id &&
              (e.occurrence ?? 1) === (r.event.occurrence ?? 1)) ||
            e.issue?.id === id ||
            (e.event?.id === r.event.id &&
              (e.event.occurrence ?? 1) === (r.event.occurrence ?? 1))) &&
          [
            "app-received",
            "reader-received",
            "warning-feedback",
            "reader-commit",
            "history-saved",
            "translated",
            "discarded",
          ].includes(e.kind)
        )
          reasons.push({ stage: e.kind, reason: e.reason, painted: e.painted });
    }
    return {
      ...a,
      stage:
        source !== "microphone"
          ? "checker confirmed (file input)"
          : reasons.some((r) => r.painted)
            ? "warning displayed"
            : "application",
      evidence: reasons,
    };
  }
  if (omission) {
    const lexical = [...only(records("lexical"), isWord)];
    const gap = lexical.some((r) => r.kind === "gap"),
      candidate = lexical.some(
        (r) =>
          r.kind === "omission-rejected" ||
          (["omitted_word", "skipped_passage"].includes(
            r.cls ?? r.issue?.cls,
          ) &&
            [
              "certainty",
              "decision",
              "confirmation-gates",
              "omission-rejected",
              "candidate-rejected",
            ].includes(r.kind)),
      );
    const observed = [
      ...only(records("tracking"), (r) => near(r) && r.kind === "sdk-emitted"),
    ].map((r) => ({
      time: r.event.timeMs,
      observed: addr(r.event.observed[0]?.word),
      expected: addr(r.event.hifdh?.next),
    }));
    const target = ref.words.findIndex((w) => matches(w));
    const crossed = [
      ...only(
        records("tracking"),
        (r) =>
          near(r) &&
          r.kind === "progression" &&
          r.fromIndex < target &&
          r.toIndex > target,
      ),
    ];
    return {
      ...a,
      stage: candidate
        ? "decision"
        : gap || crossed.length
          ? "alignment"
          : "tracking or alignment unresolved",
      reason: candidate
        ? "inspect recorded omission gates"
        : gap
          ? "checker alignment saw a gap"
          : crossed.length
            ? "tracker advanced across the annotation without a checker gap"
            : "no tracked gap observed near this label",
      gap,
      candidate,
      crossed,
      observed,
      evidence: lexical.map((r) => ({
        stage: r.kind,
        reason: r.reason,
        due: r.due,
        acoustic: r.acoustic,
        held: r.held,
      })),
    };
  }
  const visits = [
    ...only(
      records("harakah"),
      (r) => isWord(r) && (a.site === undefined || a.site === r.site),
    ),
  ];
  const scored = visits.filter((r) => r.kind === "hypotheses"),
    aligned = scored.filter((r) => r.located);
  let stage = "insufficient evidence";
  if (runtime.mismatchedWindows || runtime.topTokenDifferences)
    reasons.push(
      "Android and desktop acoustic outputs differ; inspect original local frames",
    );
  if (scored.length && !aligned.length) stage = "alignment";
  else if (aligned.some((r) => r.heard === a.spoken && !r.reliable))
    stage = "decision";
  else if (
    aligned.length &&
    a.spoken &&
    aligned.every((r) => r.heard !== a.spoken)
  )
    stage = "acoustic or localization; review local heads";
  const interval = aligned.find((r) => r.intervalMs)?.intervalMs ?? [
    Math.max(0, a.timeMs - 160),
    a.timeMs + 160,
  ];
  const rawHeads = {};
  for (const r of only(
    records("phonemes"),
    (r) => r.kind === "window" && r.replayOffsetMs === undefined,
  )) {
    if (
      (r.startFrame + r.validFrames) * r.frameMs < interval[0] ||
      r.startFrame * r.frameMs > interval[1]
    )
      continue;
    for (const key of ["log_probs", "inter1_log_probs", "timing_log_probs"]) {
      const data = values(binary, r.arrays[key]),
        scale = key === "timing_log_probs" ? 2 : 1,
        step = r.frameMs / scale;
      const peaks = (rawHeads[key] ??= { a: 0, i: 0, u: 0, frames: 0 });
      for (let n = 0; n < r.validFrames * scale; n++) {
        const middle = r.startFrame * r.frameMs + (n + 0.5) * step;
        if (middle < interval[0] || middle > interval[1]) continue;
        for (const vowel of ["a", "i", "u"])
          peaks[vowel] = Math.max(
            peaks[vowel],
            Math.exp(data[n * tokens.length + tokens.indexOf(vowel)]),
          );
        peaks.frames++;
      }
    }
  }
  if (
    a.spoken &&
    aligned.length &&
    stage.startsWith("acoustic or") &&
    Object.keys(rawHeads).length === 3 &&
    Object.values(rawHeads).every(
      (p) => p.frames > 0 && p[a.expected] > 0.6 && p[a.spoken] < 0.15,
    )
  )
    stage = "acoustic";
  return {
    ...a,
    stage,
    intervalMs: interval,
    rawVowelPeaks: rawHeads,
    evidence: visits.map((r) => ({
      stage: r.kind,
      reason: r.reason,
      heard: r.heard,
      reliable: r.reliable,
      intervalMs: r.intervalMs,
    })),
    notes: reasons,
  };
}
try {
  const result = await investigate();
  writeFileSync(prefix + ".json", JSON.stringify(result, null, 2) + "\n");
  const lines = [
    `SDK ${result.sdk} · ${result.model.id} · ${result.engineRevision}`,
    `PCM ${result.frames} samples at ${result.sampleRate} Hz`,
    `Acoustics: ${result.acoustics.windows} windows, ${result.acoustics.topTokenDifferences} top-token differences, maximum absolute tensor delta ${result.acoustics.maxAbsDelta}.`,
    ...[
      "pcmEvents",
      "trackingTrace",
      "lexicalTrace",
      "pronunciationTrace",
      "recordedWindowEvents",
      "recordedWindowTracking",
      "recordedWindowLexical",
      "recordedWindowPronunciation",
      "storedEvidenceEvents",
    ].map(
      (k) =>
        `${k}: ${result[k].seen} compared, ${result[k].different} different, ${result[k].missing} missing.`,
    ),
    result.evidenceReplayScope,
    result.annotations,
    ...result.findings.map((f) => `${f.word} at ${f.timeMs} ms: ${f.stage}`),
  ];
  writeFileSync(prefix + ".txt", lines.join("\n") + "\n");
  console.log(lines.join("\n"));
} finally {
  rmSync(dir, { recursive: true, force: true });
}
