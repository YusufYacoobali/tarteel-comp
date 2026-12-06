// Real PCM only. Supply the pinned fork fixture and a model cache containing the verified Lite weights.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createRequire } from "node:module";
import { createTilawa, readWav } from "@tilawa/core/node";

// Load the same TypeScript event translation and IndoPak indexes used by the reader.
const require = createRequire(import.meta.url);
require("tsx/cjs");
const {
  translate,
  updateIssue,
} = require("../../src/services/engine-events.ts");
const { locate } = require("../../src/services/quran-repository.ts");

const tier = process.env.TILAWAH_TIER ?? "lite";
assert.ok(["lite", "full"].includes(tier));
const nextWord = process.env.TILAWAH_CONFIRM === "next-word";
const [cacheDir, wavPath] = process.argv.slice(2);
if (!cacheDir || !wavPath)
  throw Error("Usage: node recitation.mjs MODEL_CACHE multi_036_001_005.wav");
const sha = (path) =>
  createHash("sha256").update(readFileSync(path)).digest("hex");
assert.equal(
  sha(wavPath),
  "016bf3b4df7fd1d85e1c143e8e36a7368f0204ec2dc0c7a12ab3e57f04070302",
);
assert.equal(
  sha(resolve(cacheDir, `tilawa-v2-${tier}-c16-l128-int8@1/model.onnx`)),
  tier === "full"
    ? "755f72bd74d7a1867823ad1a5849c04439454a0fbf571713a49168a01c157f8a"
    : "46a9eb19dd20174dd7236364202f98d6f35027c6aba9e1c550d4ad69f34557af",
);
const { samples, sampleRate } = await readWav(wavPath);
const cuts = [0, 4.65, 9.6, 15.6, 22.0, samples.length / sampleRate];
const ayahs = cuts
  .slice(0, -1)
  .map((s, i) =>
    samples.subarray(
      Math.round(s * sampleRate),
      Math.round(cuts[i + 1] * sampleRate),
    ),
  );
const [one, two, three, four, five] = ayahs;
const silence = new Float32Array(4 * sampleRate);
// Interior edits exercise an established lock. These within-ayah cut times are approximate.
const lead = four.subarray(0, Math.round(0.75 * sampleRate));
const rest = four.subarray(Math.round(2.05 * sampleRate));
const fromSecond = four.subarray(lead.length);
const cases = [
  ["clean-free", null, ayahs],
  ["clean-declared", 1, ayahs],
  ["silence", null, [silence]],
  ["pause", 1, [one, two, silence, three, four, five]],
  ["repeated-ayah", 1, [one, two, three, three, four, five]],
  ["added-word", 1, [one, two, three, one, four, five]],
  ["omitted-word", 1, [two, three, four, five]], // 36:1 is a single reference word
  [
    "wrong-word",
    1,
    [one, two, three, one, four.subarray(Math.round(0.65 * sampleRate)), five],
  ],
  ["skipped-passage", 1, [one, two, five]],
  [
    "self-correction",
    1,
    [one, two, three, five.subarray(0, Math.round(2 * sampleRate)), four, five],
  ],
  ["middle-omission", 1, [one, two, three, lead, rest, five]],
  ["middle-substitution", 1, [one, two, three, lead, one, rest, five]],
  ["middle-restart", 1, [one, two, three, lead, one, fromSecond, five]],
  ["omitted-ayah", 1, [one, two, four, five]],
  ["repeated-word", 1, [one, two, three, lead, lead, fromSecond, five]],
  ["delayed-correction", 1, [one, two, three, one, silence, four, five]],
  [
    "partial-ayah",
    {
      from: { surah: 36, ayah: 4, word: 2 },
      to: { surah: 36, ayah: 5, word: 2 },
    },
    [fromSecond, five.subarray(0, Math.round(2.4 * sampleRate))],
  ],
  ["midway-start", null, [three, four, five]],
  [
    "missing-ending",
    1,
    [one, two, three, four, five.subarray(0, Math.round(sampleRate * 2))],
  ],
  ["wrong-ending", 1, [one, two, three, four, one]],
  [
    "long-pause-resume",
    1,
    [one, two, new Float32Array(sampleRate * 12), three, four, five],
  ],
  [
    "background-noise",
    1,
    ayahs.map((a) =>
      Float32Array.from(
        a,
        (x, i) => x + 0.012 * Math.sin(i * 0.731) + 0.009 * Math.sin(i * 1.37),
      ),
    ),
  ],
  ["short-fragment", null, [one.subarray(0, Math.round(0.2 * sampleRate))]],
];
const selection = process.argv.slice(4);
for (const name of selection)
  assert.ok(
    cases.some((c) => c[0] === name),
    "Unknown fixture case " + name,
  );
const selected = selection.length
  ? cases.filter((c) => selection.includes(c[0]))
  : cases;
const engine = await createTilawa({
  tier,
  models: "v2",
  cacheDir,
  threads: 1,
  recordEvidence: false,
});
try {
  for (const [name, declared, parts] of selected) {
    const s = declared
      ? engine.startMemorization(
          typeof declared === "object"
            ? declared
            : { surah: 36, fromAyah: 1, toAyah: 5 },
          nextWord ? { confirm: { after: "next-word" } } : undefined,
        )
      : engine.startFreeRecitation();
    const states = new Set(),
      lifecycle = [],
      started = performance.now();
    const displayIssues = new Map();
    let last = null;
    let displayLast = null;
    s.subscribe((e) => {
      const event = translate(e, !!declared);
      if (event?.type === "position" && event.words.length)
        displayLast = locate(event.words.at(-1)).key;
      if (event?.type === "checker")
        displayIssues.set(
          event.issue.id,
          updateIssue(displayIssues.get(event.issue.id), event.issue),
        );
      if (e.type === "position") {
        states.add(e.state);
        if (e.state === "locked" && !e.spanHold && !e.hold)
          last = e.observed[0]?.word ?? last;
      } else if (e.type === "checker")
        lifecycle.push([
          e.errorClass,
          e.state,
          e.location.ayah,
          e.location.word,
          e.timeMs,
          e.observed ?? null,
          e.id,
        ]);
    });
    let length = 0;
    try {
      for (const part of parts) {
        length += part.length;
        for (let i = 0; i < part.length; i += Math.round(sampleRate / 10))
          await s.pushAudio(
            part.subarray(i, i + Math.round(sampleRate / 10)),
            sampleRate,
          );
      }
      const flush = s.end();
      assert.equal(s.end(), flush);
      await flush;
      const confirmed = s
        .mistakes()
        .filter((m) => m.state === "confirmed")
        .map((m) => [m.errorClass, m.location.ayah, m.location.word]);
      const displayConfirmed = [...displayIssues.values()]
        .filter((issue) => issue.state === "confirmed")
        .map((issue) => ({
          kind: issue.kind,
          address: locate(issue.words[0]).key,
          evidenceMs: issue.timeMs,
          decisionMs: issue.decisionMs,
        }));
      assert.deepEqual(
        displayConfirmed.map((i) => [i.kind, i.address]).sort(),
        confirmed
          .map(([kind, ayah, word]) => [kind, `36:${ayah}:${word}`])
          .sort(),
      );
      assert.ok(displayConfirmed.every((i) => i.evidenceMs <= i.decisionMs));
      if (name.startsWith("clean") || name === "pause")
        assert.equal(displayLast, "36:5:3");
      if (
        process.env.TILAWAH_STRICT_ASSERT === "1" &&
        name === "skipped-passage"
      ) {
        assert.ok(
          displayConfirmed.some(
            (i) => i.kind === "skipped_passage" && i.address === "36:3:1",
          ),
        );
        assert.equal(displayLast, "36:2:2");
      }
      console.log(
        JSON.stringify({
          tier,
          policy: nextWord ? "next-word" : "default",
          name,
          seconds: +(length / sampleRate).toFixed(2),
          elapsedMs: Math.round(performance.now() - started),
          last,
          states: [...states],
          confirmed,
          lifecycle,
          displayLast,
          displayConfirmed,
        }),
      );
      if (name.startsWith("clean") || name === "pause") {
        assert.deepEqual(last, { surah: 36, ayah: 5, word: 3 });
        assert.deepEqual(confirmed, []);
      }
      if (name === "silence" || name === "short-fragment") {
        assert.equal(last, null);
        assert.deepEqual(confirmed, []);
      }
    } finally {
      s.dispose();
    }
  }
} finally {
  await engine.dispose();
}
