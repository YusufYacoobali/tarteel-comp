// Each target keeps its five preceding and two following Quran words. At the target,
// play either its authentic recording or a recorded nominal minimal pair.
// A control session exercises the identical microphone-facing SDK API with no diagnostics.
import { pathToFileURL } from "node:url";
import { readFileSync } from "node:fs";
import { join } from "node:path";
const { createTilawa, readWav } = await import(process.env.TILAWAH_BENCH_SDK
  ? pathToFileURL(join(process.env.TILAWAH_BENCH_SDK, "dist/node.js")).href
  : "@tilawa/core/node");
const [cacheDir, dir, tier] = process.argv.slice(2);
const spec = JSON.parse(readFileSync(join(dir, "word-fixtures.json")));
const engine = await createTilawa({ models: "v2", tier, cacheDir, threads: 1 });
const key = (addr) => addr.join(":");
const ref = ([surah, ayah, word]) => ({ surah, ayah, word });
const address = ({ surah, ayah, word }) => [surah, ayah, word];
try {
  for (const [i, pair] of spec.pairs.entries())
    for (const control of [false, true]) {
      const logEvidence = process.argv.includes("--trace");
      const attempts = [];
      const targetSites = new Map();
      const stageMs = {};
      const timed = process.argv.includes("--timing");
      const context = spec.contexts[i],
        session = engine.startMemorization(
          {
            from: ref(context[0]),
            to: ref(context.at(-1)),
          },
          {
            ...(timed && {
              onTiming({ stage, ms }) {
                (stageMs[stage] ??= []).push(ms);
              },
            }),
            ...(logEvidence && {
              onVowelEvidence(sample) {
                attempts.push({ decisionMs: fed, ...sample });
                if (key(address(sample.word)) === key(pair.target.addr))
                  targetSites.set(sample.site, sample);
              },
            }),
          },
        );
      let fed = 0,
        firstAudible = null,
        firstLock = null,
        firstPreview = null,
        targetOnset = null,
        anchor = null;
      const events = [];
      session.subscribe((e) => {
        if (e.type === "position" && e.hifdh?.accepted) {
          anchor ??= address(e.hifdh.anchor);
          firstLock ??= fed;
        }
        if (
          e.type === "position" &&
          !e.hifdh?.anchor &&
          e.observed[0]?.confidence >= 0.35 &&
          e.observed[0].per <= 0.18 &&
          e.observed[0].cost <= 0.18
        )
          firstPreview ??= fed;
        if (
          e.type === "checker" &&
          (e.errorClass === "short_vowel" || e.state === "confirmed")
        )
          events.push({
            word: address(e.location),
            site: e.vowelSite,
            state: e.state,
            kind: e.errorClass,
            id: e.id,
            expected: e.expected,
            observed: e.observed,
            interval: e.evidenceIntervalMs,
            provenance: e.pronunciationSource,
            decision: fed,
          });
      });
      try {
        for (const addr of context) {
          const target = key(addr) === key(pair.target.addr);
          const spoken = target && !control ? pair.spoken.addr : addr;
          const file =
            spoken.map((n) => String(n).padStart(3, "0")).join("_") + ".wav";
          const { samples, sampleRate } = await readWav(join(dir, file));
          if (target || firstAudible === null) {
            let offset = 0;
            for (; offset + 160 <= samples.length; offset += 160) {
              let power = 0;
              for (let j = 0; j < 160; j++) power += samples[offset + j] ** 2;
              if (power / 160 > 0.0001) break;
            }
            firstAudible ??= fed + (offset * 1000) / sampleRate;
            if (target) targetOnset = fed + (offset * 1000) / sampleRate;
          }
          for (let n = 0; n < samples.length; n += 1600) {
            const pcm = samples.subarray(n, n + 1600);
            fed += (pcm.length * 1000) / sampleRate;
            await session.pushAudio(pcm, sampleRate);
          }
        }
        await session.end();
        console.log(
          JSON.stringify({
            tier,
            control,
            target: pair.target.addr,
            spoken: control ? pair.target.addr : pair.spoken.addr,
            expected: pair.expected,
            nominal: pair.nominal,
            site: pair.site,
            anchor,
            firstLock,
            firstPreview,
            firstAudible,
            targetOnset,
            events,
            ...(logEvidence && {
              targetSites: [...targetSites.values()],
              attempts,
            }),
            ...(timed && { stageMs }),
            durationMs: fed,
          }),
        );
      } finally {
        session.dispose();
      }
    }
} finally {
  await engine.dispose();
}
