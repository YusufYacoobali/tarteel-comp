// Verify the same producer, binary format, SDK callbacks and analysis path used on Android.
import {
  mkdirSync,
  rmSync,
  openSync,
  closeSync,
  writeSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { createTilawa, readWav } from "@tilawa/core/node";
import { SDK_VERSION, ENGINE_REVISION } from "@tilawa/core";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
require("tsx/cjs");
const {
  bufferedOutput,
  DiagnosticBundle,
} = require("../../src/services/ai-diagnostic-bundle.ts");
const [cache, audio, tier, output, kind = "substitution", baseline] =
  process.argv.slice(2);
if (!output)
  throw Error(
    "Usage: node --import tsx tests/inference/diagnostic-smoke.mjs CACHE AUDIO TIER OUTPUT [substitution|omission|busy] [V5_PACKAGE]",
  );
const folder = resolve(output);
mkdirSync(folder, { recursive: true });
const fixture = JSON.parse(readFileSync(join(audio, "word-fixtures.json")));
const a = fixture.pairs[0],
  context = kind === "omission" ? fixture.paced : fixture.contexts[0];
const ref = ([surah, ayah, word]) => ({ surah, ayah, word });
const passage = { from: ref(context[0]), to: ref(context.at(-1)) };
const blocks = [];
let pos = 0,
  onset;
for (const [i, address] of context.entries()) {
  if (kind === "omission" && i === 6) {
    onset = pos / 16;
    continue;
  }
  const change =
    kind !== "omission" && String(address) === String(a.target.addr);
  const addr = change ? a.spoken.addr : address;
  const { samples, sampleRate } = await readWav(
    join(audio, addr.map((n) => String(n).padStart(3, "0")).join("_") + ".wav"),
  );
  assert.equal(sampleRate, 16000);
  if (change) onset = pos / 16;
  for (let i = 0; i < samples.length; i += 1600)
    blocks.push(samples.subarray(i, i + 1600));
  pos += samples.length;
}
const engine = await createTilawa({
  models: "v2",
  tier,
  threads: 1,
  cacheDir: cache,
});
const eventData = (e) => JSON.parse(JSON.stringify(e));
let fileDirectory = folder;
function fileHandle(name) {
  const fd = openSync(join(fileDirectory, name), "wx");
  return {
    offset: 0,
    writeBytesSync(b) {
      let n = 0;
      while (n < b.length)
        n += writeSync(fd, b, n, b.length - n, this.offset + n);
      this.offset += b.length;
    },
    close() {
      closeSync(fd);
    },
  };
}
async function run(engine, bundle) {
  const events = [],
    times = [];
  const s = engine.startMemorization(passage, {
    audioBacklogMs: () => (kind === "busy" ? 450 : 0),
    ...(bundle && {
      onDiagnostic: bundle.trace,
      onAcousticWindow: bundle.window,
      onListenerEvidence: bundle.evidence,
      onVowelEvidence: (sample) =>
        bundle.record("harakah", "assessment", { sample }),
      onTiming: (t) => bundle.record("metrics", "timing", t),
    }),
  });
  s.subscribe((e) => {
    if (e.type !== "capabilities") events.push(eventData(e));
    bundle?.record("events", "app-received", { event: e });
  });
  const start = performance.now(),
    rss = process.memoryUsage().rss;
  try {
    for (const b of blocks) {
      const t = performance.now();
      bundle?.pcm(b, 16000);
      await s.pushAudio(b, 16000);
      times.push(performance.now() - t);
    }
    await s.end();
  } finally {
    s.dispose();
  }
  times.sort((a, b) => a - b);
  return {
    events,
    ms: performance.now() - start,
    peakRssKiB: process.resourceUsage().maxRSS,
    rssDeltaBytes: process.memoryUsage().rss - rss,
    p50: times[Math.floor(times.length / 2)],
    p95: times[Math.ceil(times.length * 0.95) - 1],
  };
}
try {
  if (process.env.TILAWAH_PROFILE === "1") {
    await run(engine);
    const samples = [];
    for (const enabled of [false, true, true, false, false, true]) {
      fileDirectory = join(folder, "profile");
      mkdirSync(fileDirectory, { recursive: true });
      const capture = enabled
        ? new DiagnosticBundle(bufferedOutput(fileHandle), {})
        : undefined;
      const t = performance.now(),
        result = await run(engine, capture);
      assert.equal(capture?.finish({}), undefined);
      samples.push({
        capture: enabled,
        totalMs: performance.now() - t,
        packetP95Ms: result.p95,
        rssDeltaBytes: result.rssDeltaBytes,
      });
      rmSync(fileDirectory, { recursive: true });
    }
    writeFileSync(
      folder + "-profile.json",
      JSON.stringify({ tier, audioSeconds: pos / 16000, samples }, null, 2),
    );
    fileDirectory = folder;
  }
  const base = await run(engine);
  const bundle = new DiagnosticBundle(bufferedOutput(fileHandle), {
    source: "desktop-smoke",
    appVersion: "test",
    appRevision: "desktop-smoke",
    sdk: SDK_VERSION,
    engineRevision: ENGINE_REVISION,
    capabilities: engine.capabilities,
    reference: engine.capabilities.referenceVersion,
    selectedModel: tier,
    model: engine.model,
    threads: 1,
    provider: "cpu",
    passage,
  });
  const captured = await run(engine, bundle);
  assert.equal(bundle.finish({}), undefined);
  assert.deepEqual(captured.events, base.events);
  if (baseline) {
    const previous = await import(
      pathToFileURL(join(resolve(baseline), "dist/node.js")).href
    );
    const v5 = await previous.createTilawa({
      models: "v2",
      tier,
      threads: 1,
      cacheDir: cache,
    });
    try {
      assert.deepEqual((await run(v5)).events, base.events);
    } finally {
      await v5.dispose();
    }
  }
  const expectedPcm = createHash("sha256");
  for (const b of blocks)
    expectedPcm.update(new Uint8Array(b.buffer, b.byteOffset, b.byteLength));
  const sameAudio = expectedPcm.digest("hex");
  assert.equal(
    createHash("sha256")
      .update(readFileSync(join(folder, "recitation.wav")).subarray(44))
      .digest("hex"),
    sameAudio,
  );
  const zip = folder + ".zip";
  execFileSync(process.env.PYTHON ?? "python", [
    "-c",
    "import zipfile,pathlib,sys; d=pathlib.Path(sys.argv[1]); z=zipfile.ZipFile(sys.argv[2],'w',zipfile.ZIP_DEFLATED); [z.write(p,p.name) for p in d.iterdir()]; z.close()",
    folder,
    zip,
  ]);
  const annotation = {
    word: (kind === "omission" ? context[6] : a.target.addr).join(":"),
    kind: kind === "omission" ? "omission" : "vowel",
    timeMs: onset,
    site: a.site,
    expected: a.expected,
    spoken: a.nominal,
  };
  const ann = folder + "-label.jsonl";
  writeFileSync(ann, JSON.stringify(annotation) + "\n");
  execFileSync(
    process.execPath,
    [
      fileURLToPath(new URL("./analyse-diagnostics.mjs", import.meta.url)),
      zip,
      "--cache",
      cache,
      "--annotations",
      ann,
    ],
    { stdio: "inherit" },
  );
  const result = JSON.parse(readFileSync(zip + ".analysis.json"));
  for (const key of [
    "pcmEvents",
    "trackingTrace",
    "lexicalTrace",
    "pronunciationTrace",
    "recordedWindowEvents",
    "recordedWindowTracking",
    "recordedWindowLexical",
    "recordedWindowPronunciation",
  ]) {
    assert.equal(result[key].different, 0, key);
    assert.equal(result[key].missing, 0, key);
  }
  assert.equal(result.acoustics.topTokenDifferences, 0);
  assert.equal(result.acoustics.maxAbsDelta, 0);
  if (kind === "busy")
    assert.match(
      readFileSync(join(folder, "replay.jsonl"), "utf8"),
      /live backlog/,
    );
  const report = {
    tier,
    kind,
    audioSeconds: pos / 16000,
    inputPcmSha256: sameAudio,
    events: base.events.length,
    off: base.ms,
    on: captured.ms,
    offP95: base.p95,
    onP95: captured.p95,
    peakRssKiB: captured.peakRssKiB,
    rssDeltaBytes: captured.rssDeltaBytes,
    windows: result.acoustics.windows,
    counts: result.summary.counts,
    storedEvidenceEvents: result.storedEvidenceEvents,
  };
  writeFileSync(folder + "-smoke.json", JSON.stringify(report, null, 2));
  console.log(
    JSON.stringify({
      ...report,
      storedEvidenceEvents: result.storedEvidenceEvents.different,
    }),
  );
} finally {
  await engine.dispose();
}
