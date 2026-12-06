// Whole-word reference alignment is retrospective and only used to inspect labelled audio.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { readWav, loadNodeTier } from "@tilawa/core/node";
const require = createRequire(import.meta.url);
const root = dirname(require.resolve("@tilawa/core/package.json"));
const sdk = (p) => import(pathToFileURL(join(root, "dist", p)).href);
const { createListener } = await sdk("runtime/listener.js"),
  { align } = await sdk("engine/align.js");
const [cacheDir, audio, tier, s, a] = process.argv.slice(2);
const asset = JSON.parse(readFileSync(join(root, "assets/ref-v3.json")));
const ayah = asset.ayahs.find((x) => x.s === Number(s) && x.a === Number(a));
const model = await loadNodeTier({ cacheDir, tier, threads: 1 });
try {
  const listener = createListener(model, {
    posteriors: true,
    topK: model.manifest.tokens.length + 1,
    heads: true,
  });
  const { samples, sampleRate } = await readWav(audio);
  const phones = [],
    frames = new Map();
  function add(ev) {
    if (!ev) return;
    phones.push(...ev.phonemes.filter((p) => p.p !== "|"));
    const rows = ev.posteriors,
      heads = ev.heads;
    if (!rows) return;
    for (let i = 0; i < rows.nFrames; i++) {
      const row = {};
      for (const vowel of ["a", "i", "u"]) {
        const id = model.manifest.tokens.indexOf(vowel) + 1;
        const k = Array.from(rows.ids)
          .slice(i * rows.k, (i + 1) * rows.k)
          .indexOf(id);
        row[vowel] = {
          final: k < 0 ? null : rows.probs[i * rows.k + k],
          intermediate: heads?.inter1
            ? Math.exp(heads.inter1[i * heads.vocab + id])
            : null,
          timing: heads?.aux?.timing
            ? Math.max(
                ...[2 * i, 2 * i + 1].map((f) =>
                  Math.exp(heads.aux.timing[f * heads.vocab + id]),
                ),
              )
            : null,
        };
      }
      frames.set(rows.startFrame + i, {
        row,
        snr: heads?.snr?.[i],
        quality: heads?.aux?.conf?.[2 * i],
      });
    }
  }
  for (let i = 0; i < samples.length; i += 1600)
    add(await listener.push(samples.subarray(i, i + 1600), sampleRate));
  add(await listener.end());
  const raw = ayah.p.replaceAll("|", ""),
    obs = phones.map((x) => x.p).join("");
  const ops = align(raw, obs),
    words = ayah.p.split("|");
  let from = 0;
  for (const [i, word] of words.entries()) {
    const sites = ops.filter(
      (op) =>
        "refAt" in op && op.refAt >= from && op.refAt < from + word.length,
    );
    const vowels = sites
      .filter((op) => ["a", "i", "u"].includes(op.ref))
      .map((op) => {
        const p = phones[op.obsAt];
        return {
          expected: op.ref,
          greedy: p?.p ?? null,
          frame: p?.start,
          confidence: p?.conf,
          ...frames.get(p?.start),
        };
      });
    console.log(
      JSON.stringify({
        tier,
        word: [Number(s), Number(a), i + 1],
        text: ayah.w[i],
        expected: word,
        supplied:
          "reference recitation; individual vowels not independently annotated",
        decoded: sites.map((o) => phones[o.obsAt]?.p ?? "").join(""),
        vowels,
      }),
    );
    from += word.length;
  }
} finally {
  await model.backend.release?.();
}
