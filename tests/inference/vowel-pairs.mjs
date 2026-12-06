// Nominal Quran-word minimal pairs. The recording is a different, authentic word,
// not a speaker performing a labelled error. Report per-case evidence, not accuracy.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
const require = createRequire(import.meta.url),
  root = process.env.TILAWAH_BENCH_SDK ?? dirname(require.resolve("@tilawa/core/package.json"));
const sdk = (p) => import(pathToFileURL(join(root, "dist", p)).href);
const { loadNodeTier, readWav } = await sdk("node.js");
const { createListener } = await sdk("runtime/listener.js");
const { align } = await sdk("engine/align.js");
const { PosteriorFrames, HeadFrames, assessHarakah, loadReferenceIndex } =
  await sdk("engine/index.js");
const [cacheDir, dir, tier] = process.argv.slice(2);
const spec = JSON.parse(readFileSync(join(dir, "word-fixtures.json")));
const idx = loadReferenceIndex(
  JSON.parse(readFileSync(join(root, "assets/ref-v3.json"))),
);
const model = await loadNodeTier({ cacheDir, tier, threads: 1 }),
  ids = new Map([...model.manifest.tokens].map((p, i) => [p, i + 1]));
try {
  for (const pair of spec.pairs)
    for (const control of [false, true]) {
      const actual = control ? pair.target : pair.spoken,
        key = actual.addr.map((n) => String(n).padStart(3, "0")).join("_");
      const listener = createListener(model, {
        posteriors: true,
        heads: true,
        topK: ids.size + 1,
      });
      const frames = new PosteriorFrames(ids.size, ids.get("|")),
        heads = new HeadFrames(ids.get("|")),
        phones = [];
      function add(c) {
        if (!c) return;
        if (c.posteriors) frames.append(c.posteriors);
        if (c.heads) heads.append(c.heads);
        phones.push(...c.phonemes.filter((p) => p.p !== "|"));
      }
      const { samples, sampleRate } = await readWav(join(dir, key + ".wav"));
      for (let i = 0; i < samples.length; i += 1600)
        add(await listener.push(samples.subarray(i, i + 1600), sampleRate));
      add(await listener.end());
      const [surah, ayah, word] = pair.target.addr;
      const wi = idx.words.findIndex(
        (w) => w.surah === surah && w.ayah === ayah && w.word === word,
      );
      const rejected = {};
      const scores = assessHarakah({
        reject: (site, reason) => {
          rejected[site] = reason;
        },
        word: { surah, ayah, word },
        connected: pair.target.form,
        legal: idx.wordForms[wi],
        phones,
        ids,
        frames,
        heads,
        frameMs: model.manifest.frameMs,
      });
      const assessment = scores.find((r) => r.site === pair.site);
      const decoded = phones.map((p) => p.p).join("");
      const siteOp = align(actual.form, decoded).find(
        (op) => "refAt" in op && op.refAt === pair.site,
      );
      const hasSpokenVowel = control ? pair.expected : pair.nominal;
      const spike =
        hasSpokenVowel && siteOp && "obsAt" in siteOp
          ? phones[siteOp.obsAt]
          : null;
      const site = spike && {
        greedy: spike.p,
        frame: spike.start,
        confidence: spike.conf,
        probabilities: Object.fromEntries(
          ["a", "i", "u"].map((v) => {
            const id = ids.get(v),
              f = spike.start;
            return [
              v,
              {
                final: Math.exp(frames.row(f)[id]),
                intermediate: Math.exp(heads.inter1Row(f)?.[id] ?? -Infinity),
                timing: Math.max(
                  ...[2 * f, 2 * f + 1].map((i) =>
                    Math.exp(heads.timingRow(i)?.[id] ?? -Infinity),
                  ),
                ),
              },
            ];
          }),
        ),
      };
      let evidence = null;
      if (assessment) {
        const [from, to] = assessment.intervalMs.map(
          (t) => t / model.manifest.frameMs,
        );
        evidence = {};
        for (const v of ["a", "i", "u"]) {
          const id = ids.get(v),
            peaks = { final: 0, intermediate: 0, timing: 0 };
          for (let f = from; f < to; f++) {
            peaks.final = Math.max(peaks.final, Math.exp(frames.row(f)[id]));
            peaks.intermediate = Math.max(
              peaks.intermediate,
              Math.exp(heads.inter1Row(f)?.[id] ?? -Infinity),
            );
            for (let t = 2 * f; t < 2 * f + 2; t++)
              peaks.timing = Math.max(
                peaks.timing,
                Math.exp(heads.timingRow(t)?.[id] ?? -Infinity),
              );
          }
          evidence[v] = peaks;
        }
        evidence.snr = heads.stats(from, to).snr;
      }
      console.log(
        JSON.stringify({
          tier,
          control,
          pair,
          actual,
          sha256: spec.sha256[key],
          greedy: phones.map((x) => x.p).join(""),
          assessment: assessment ?? null,
          rejected: rejected[pair.site] ?? null,
          previousGates: (() => {
            const f = pair.target.form,
              k = pair.site,
              next = k + pair.expected.length;
            const alignment = align(f, phones.map((p) => p.p).join(""));
            const at = (n) =>
              alignment.find((o) => o.op === "match" && o.refAt === n)?.obsAt;
            if (f[k - 1] === f[next]) return ["identical consonant flanks"];
            const a = at(k - 1),
              b = at(next);
            if (a === undefined || b === undefined || b <= a || b - a > 2)
              return ["consonant alignment"];
            const gates = [];
            if (Math.min(phones[a].conf, phones[b].conf) < 0.7)
              gates.push("weak greedy flank");
            if (phones[b].end + 1 - phones[a].start > 24)
              gates.push("window exceeds 24 frames");
            if (assessment)
              gates.push(
                ...(assessment.reasons ?? []).filter((g) => !gates.includes(g)),
              );
            return gates;
          })(),
          site,
          evidence,
        }),
      );
    }
} finally {
  await model.backend.release?.();
}
