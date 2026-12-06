// Node 24 read-only loader instruments both compiled SDKs at the same call boundaries.
import { createRequire, registerHooks } from "node:module";
import { join, resolve } from "node:path";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const [sandbox, cacheDir, dir, tier, jobs] = process.argv.slice(2);
const timings = {};
globalThis.__tilawahMeasure = (name, fn) =>
  function (...args) {
    const start = performance.now(),
      done = () => (timings[name] ??= []).push(performance.now() - start);
    const result = fn.apply(this, args);
    if (result?.then) return result.finally(done);
    done();
    return result;
  };
const targets = [
  ["engine/tracker.js", "createTracker", "push", "tracker"],
  ["engine/checker.js", "createChecker", "push", "checker"],
  ["runtime/listener.js", "createListener", "push", "listener"],
  ["runtime/ort.js", "ortBackend", "run", "onnx"],
];
registerHooks({
  load(url, context, next) {
    const data = next(url, context),
      spec = targets.find(([file]) => url.endsWith("/dist/" + file));
    if (!spec) return data;
    const [, name, method, stage] = spec,
      async = name === "ortBackend" ? "async " : "";
    const needle = "export " + async + "function " + name + "(";
    const source = String(data.source);
    if (!source.includes(needle))
      throw Error("SDK measurement point changed: " + name);
    const wrapper =
      "\nexport " +
      async +
      "function " +
      name +
      "(...args){const o=" +
      (async ? "await " : "") +
      name +
      "Inner(...args);o." +
      method +
      '=globalThis.__tilawahMeasure("' +
      stage +
      '",o.' +
      method +
      ");return o;}";
    return {
      ...data,
      source:
        source.replace(needle, async + "function " + name + "Inner(") + wrapper,
    };
  },
});
const require = createRequire(resolve(sandbox, "package.json"));
const { createTilawa, readWav } = await import(
  pathToFileURL(require.resolve("@tilawa/core/node")).href
);
const manifest = JSON.parse(readFileSync(join(dir, "word-fixtures.json")));
const pick = (a, p) =>
  a.length
    ? Number(
        a
          .slice()
          .sort((x, y) => x - y)
          [Math.ceil(p * a.length) - 1].toFixed(2),
      )
    : null;
const summary = (a) => ({
  n: a.length,
  median: pick(a, 0.5),
  p95: pick(a, 0.95),
  mean: a.length ? a.reduce((x, y) => x + y, 0) / a.length : null,
});
const engine = await createTilawa({
  tier,
  cacheDir,
  threads: +jobs,
  models: "v2",
});
try {
  const buffers = [],
    words = [];
  let total = 0;
  for (const addr of manifest.paced) {
    const key = addr.map((n) => String(n).padStart(3, "0")).join("_");
    const { sampleRate, samples } = await readWav(join(dir, key + ".wav"));
    if (sampleRate !== 16000) throw Error("Expected 16 kHz");
    let start = null,
      last = null;
    for (let f = 0; f < samples.length; f += 160) {
      const slice = samples.subarray(f, f + 160);
      if (
        Math.sqrt(slice.reduce((a, x) => a + x * x, 0) / slice.length) > 0.007
      ) {
        start ??= f;
        last = f + slice.length;
      }
    }
    if (last === null) throw Error("Silent fixture");
    words.push({
      word: addr.join(":"),
      onset: (total + start) / 16,
      end: (total + last) / 16,
      sha256: manifest.sha256[key],
    });
    buffers.push(samples);
    total += samples.length;
  }
  const pcm = new Float32Array(total);
  let offset = 0;
  for (const b of buffers) {
    pcm.set(b, offset);
    offset += b.length;
  }
  const expected = new Map(words.map((w) => [w.word, w])),
    firsts = new Set(),
    positions = [];
  const memoryBefore = process.memoryUsage();
  let fed = 0,
    queue = 0,
    peakQueue = 0,
    first = null;
  const readerFirst = new Map(),
    acquired = new Map();
  let reader, quran, page;
  if (process.env.TILAWAH_UI_TIMING === "1") {
    const app = createRequire(import.meta.url);
    app("tsx/cjs");
    reader = app("../../src/services/engine-events.ts");
    quran = app("../../src/services/quran-repository.ts");
    page = quran.locate(quran.displayWord("2:4:1")).page;
  }
  const s = engine.startFreeRecitation({
    hint: { surah: 2, ayah: 4, word: 1 },
    ...(process.argv.includes("--stage-detail") && {
      onTiming({ stage, ms }) {
        (timings["sdk." + stage] ??= []).push(ms);
      },
    }),
  });
  s.subscribe((e) => {
    if (reader && e.type === "position") {
      const event = reader.translate(e, false);
      const ids = event.words.length
        ? event.words
        : event.provisionalWords || [];
      if (event.words.length) page = quran.locate(event.words.at(-1)).page;
      for (const id of ids) {
        const w = quran.locate(id);
        if (w?.page === page && expected.has(w.key) && !readerFirst.has(w.key))
          readerFirst.set(w.key, {
            word: w.key,
            provisional: !event.words.length,
            available: fed,
            fromOnset: fed - expected.get(w.key).onset,
          });
      }
    }
    if (
      e.type !== "position" ||
      e.state !== "locked" ||
      e.spanHold ||
      e.hold ||
      e.hifdh?.accepted === false
    )
      return;
    for (const ref of e.hifdh?.verifiedWords ?? []) {
      const name = [ref.surah, ref.ayah, ref.word].join(":");
      if (!acquired.has(name)) acquired.set(name, fed);
    }
    const w = e.observed[0]?.word;
    if (!w) return;
    const word = [w.surah, w.ayah, w.word].join(":");
    if (firsts.has(word)) return;
    firsts.add(word);
    first ??= fed;
    const label = expected.get(word);
    positions.push({
      word,
      available: fed,
      fromOnset: label ? fed - label.onset : null,
      fromEnd: label ? fed - label.end : null,
    });
  });
  const start = performance.now(),
    cpu = process.cpuUsage();
  for (let f = 0; f < pcm.length; f += 1600) {
    const b = pcm.subarray(f, f + 1600);
    fed += b.length / 16;
    const now = performance.now();
    await s.pushAudio(b, 16000);
    queue = Math.max(0, queue + performance.now() - now - b.length / 16);
    peakQueue = Math.max(peakQueue, queue);
  }
  await s.end();
  const elapsed = performance.now() - start,
    usage = process.cpuUsage(cpu);
  console.log(
    JSON.stringify({
      tier,
      threads: +jobs,
      words,
      positions,
      acquired: [...acquired].map(([word, available]) => ({ word, available })),
      ...(reader && {
        visibleReaderEvents: [...readerFirst.values()],
        visibleReaderOnsetMs: summary(
          [...readerFirst.values()].map((e) => e.fromOnset),
        ),
      }),
      acquisitionMs: first === null ? null : first - words[0].onset,
      matched: positions.filter((p) => p.fromOnset !== null).length,
      onsetToEventMs: summary(
        positions.flatMap((p) => (p.fromOnset === null ? [] : [p.fromOnset])),
      ),
      endToEventMs: summary(
        positions.flatMap((p) => (p.fromEnd === null ? [] : [p.fromEnd])),
      ),
      estimatedRealtimePeakQueueMs: peakQueue,
      wallRtf: elapsed / fed,
      cpuMs: (usage.user + usage.system) / 1000,
      memoryBefore,
      memoryAfter: process.memoryUsage(),
      peakProcessKiB: process.resourceUsage().maxRSS,
      stages: Object.fromEntries(
        Object.entries(timings).map(([k, v]) => [k, summary(v)]),
      ),
    }),
  );
  s.dispose();
} finally {
  await engine.dispose();
}
