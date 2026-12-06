// Offline fixed-policy replay study. Read the primary session's timestamped attempts
// without target labels when scheduling. Targets are used only to score the outcome.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

const [cacheDir, directory, tier, trace, preceding = "320", following = "160"] =
  process.argv.slice(2);
const root =
  process.env.TILAWAH_BENCH_SDK ??
  dirname(createRequire(import.meta.url).resolve("@tilawa/core/package.json"));
const sdk = (p) => import(pathToFileURL(join(root, "dist", p)).href);
const { loadNodeTier, readWav } = await sdk("node.js");
const { createListener } = await sdk("runtime/listener.js");
const { RecentPcm } = await sdk("runtime/pronunciation-replay.js");
const { HeadFrames, PosteriorFrames, assessHarakah, loadReferenceIndex } =
  await sdk("engine/index.js");
const index = loadReferenceIndex(
  JSON.parse(readFileSync(join(root, "assets/ref-v3.json"))),
);
const model = await loadNodeTier({ cacheDir, tier, threads: 1 });
const ids = new Map([...model.manifest.tokens].map((p, i) => [p, i + 1]));
const wordKey = (w) => [w.surah, w.ayah, w.word].join(":");
const wordIndex = new Map(index.words.map((w, i) => [wordKey(w), i]));
const manifest = JSON.parse(
  readFileSync(join(directory, "word-fixtures.json")),
);
const rows = readFileSync(trace, "utf8").trim().split("\n").map(JSON.parse);
const rate = 16000;
function promising(s) {
  return (
    s.expected &&
    s.heard &&
    s.expected !== s.heard &&
    !s.reliable &&
    s.localized &&
    s.coverage === "uncertain" &&
    s.voicedPeak >= 0.15 &&
    Math.max(s.margin, s.earlyMargin ?? 0, (s.timingMargin ?? 0) / 2) >= 1.5
  );
}
try {
  for (const [i, row] of rows.entries()) {
    const ring = new RecentPcm(),
      results = [],
      offered = new Set(),
      windows = [];
    let pending = null,
      cursor = 0,
      replayMs = 0,
      lastOffer = -Infinity,
      scheduled = 0;
    const confirmed = new Set();
    const attempts = row.attempts;
    for (const addr of manifest.contexts[Math.floor(i / 2)]) {
      const actual =
        addr.join(":") === row.target.join(":") ? row.spoken : addr;
      const file = actual.map((n) => String(n).padStart(3, "0")).join("_");
      const { samples, sampleRate } = await readWav(
        join(directory, file + ".wav"),
      );
      if (sampleRate !== rate) throw Error("Expected 16 kHz recordings");
      for (let n = 0; n < samples.length; n += 1600) {
        ring.append(samples.subarray(n, n + 1600), rate);
        const clock = ring.clock;
        while (
          cursor < attempts.length &&
          attempts[cursor].decisionMs <= clock
        ) {
          const s = attempts[cursor++],
            key = wordKey(s.word) + "/" + s.site;
          if (s.reliable || s.result === "agreement") {
            if (s.reliable) confirmed.add(key);
            if (pending?.key === key) pending = null;
          }
          if (
            !promising(s) ||
            confirmed.has(key) ||
            offered.has(key) ||
            clock - lastOffer < 1000
          )
            continue;
          const [a, b] = s.wordIntervalMs;
          if (clock - b > 1800 || b - a > 2500) continue;
          const from = Math.max(
            0,
            Math.round(((a - Number(preceding)) * rate) / 1000),
          );
          const until = Math.round(((b + Number(following)) * rate) / 1000);
          pending = { from, until, s, key };
          offered.add(key);
          lastOffer = clock;
          scheduled++;
        }
        if (!pending || clock < (pending.until * 1000) / rate) continue;
        const job = pending;
        pending = null;
        const pcm = ring.slice(
          (job.from * 1000) / rate,
          (job.until * 1000) / rate,
        );
        if (!pcm) continue;
        {
          const started = performance.now(),
            listener = createListener(model, {
              posteriors: true,
              heads: true,
              topK: ids.size + 1,
            });
          const frames = new PosteriorFrames(ids.size, ids.get("|")),
            heads = new HeadFrames(ids.get("|")),
            phones = [];
          function add(c) {
            if (!c) return;
            if (c.heads) heads.append(c.heads);
            if (c.posteriors) frames.append(c.posteriors);
            const [a, b] = job.s.wordIntervalMs;
            for (const p of c.phonemes) {
              const middle =
                (job.from * 1000) / rate + (p.start + p.end + 1) * 20;
              if (p.p !== "|" && middle >= a - 40 && middle < b + 40)
                phones.push(p);
            }
          }
          for (let j = 0; j < pcm.length; j += 1600) {
            add(await listener.push(pcm.subarray(j, j + 1600), rate));
          }
          add(await listener.end());
          const wi = wordIndex.get(wordKey(job.s.word)),
            w = index.words[wi];
          const site = assessHarakah({
            word: job.s.word,
            connected: index.phonemes.slice(w.start, w.end),
            legal: index.wordForms[wi],
            phones,
            ids,
            heads,
            frames,
            frameMs: 40,
          }).find((v) => v.site === job.s.site);
          const elapsed = performance.now() - started;
          replayMs += elapsed;
          windows.push(pcm.length / rate);
          results.push({
            key: job.key,
            word: job.s.word,
            site: job.s.site,
            firstHeard: job.s.heard,
            heard: site?.heard,
            expected: job.s.expected,
            decisionMs: clock,
            elapsedMs: elapsed,
            corroborated:
              site?.result === "candidate" &&
              site.reliable &&
              site.heard === job.s.heard,
          });
        }
      }
    }
    ring.clear();
    console.log(
      JSON.stringify({
        tier,
        preceding: +preceding,
        following: +following,
        control: row.control,
        target: row.target,
        site: row.site,
        nominal: row.nominal,
        expected: row.expected,
        scheduled,
        replays: results,
        replayMs,
        audioSeconds: row.durationMs / 1000,
        windowSeconds: windows,
      }),
    );
  }
} finally {
  await model.backend.release?.();
}
