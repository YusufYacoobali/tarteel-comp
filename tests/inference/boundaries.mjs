import { createTilawa, readWav } from "@tilawa/core/node";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
const require = createRequire(import.meta.url);
require("tsx/cjs");
const { asDeclared } = require("../../src/services/practice.ts");
const {
  displayWord,
  locate,
  verses,
} = require("../../src/services/quran-repository.ts");
const { translate } = require("../../src/services/engine-events.ts"),
  { emptyMemory, remember } = require("../../src/services/memorisation.ts");
const [cacheDir, dir, tier] = process.argv.slice(2);
const selectedFixtures = process.argv.slice(5).filter((value) => value !== "--coverage");
const measureCoverage = process.argv.includes("--coverage");
const reference = measureCoverage
  ? JSON.parse(readFileSync(require.resolve("@tilawa/core/assets/ref-v3.json")))
  : null;
const key = ({ surah, ayah, word }, site) =>
  [surah, ayah, word, site].join(":");
function sitesBetween(passage) {
  const found = new Set();
  let inside = false;
  for (const a of reference.ayahs)
    for (let n = 0; n < a.w.length; n++) {
      const w = { surah: a.s, ayah: a.a, word: n + 1 };
      if (key(w, 0) === key(passage.from, 0)) inside = true;
      const form = a.p
        .slice(a.o[n], a.o[n + 1] ?? a.p.length)
        .replaceAll("|", "");
      if (inside)
        for (let i = 0; i < form.length; i++)
          if ("aiu".includes(form[i])) found.add(key(w, i));
      if (key(w, 0) === key(passage.to, 0)) return found;
    }
  throw Error("Passage outside reference");
}
const engine = await createTilawa({
  models: "v2",
  tier,
  cacheDir,
  threads: 1,
  recordEvidence: false,
});
try {
  for (const [name, first, last] of [
    ["opening-boundary", "1:6:1", "2:3"],
    ["opening-basmala", "1:6:1", "2:3"],
    ["tawbah", "8:75:1", "9:2"],
    ["juz", "2:141:1", "2:142"],
    ["parallel-verses", "55:11:1", "55:18"],
  ]) {
    if (selectedFixtures.length && !selectedFixtures.includes(name))
      continue;
    const passage = asDeclared({
      first: displayWord(first),
      last: displayWord(last + ":" + verses[last][1]),
    });
    const eligible = measureCoverage ? sitesBetween(passage) : null;
    const attempts = new Set(),
      scored = new Set(),
      supported = new Set();
    const audio = await readWav(join(dir, name + ".wav")),
      session = engine.startMemorization(
        passage,
        measureCoverage
          ? {
              onVowelEvidence(s) {
                const k = key(s.word, s.site);
                if (!eligible.has(k)) return;
                attempts.add(k);
                if (s.scores.length && s.localized !== false) scored.add(k);
                if (s.reliable && s.result === "agreement") supported.add(k);
              },
            }
          : {},
      );
    const states = new Set(),
      issues = [],
      turns = [],
      surahs = new Set();
    let memory = emptyMemory(),
      finalWord = null;
    session.subscribe((e) => {
      const ev = translate(e, true);
      if (!ev) return;
      memory = remember(memory, ev);
      if (ev.type === "position") {
        states.add(ev.evidence.state);
        if (ev.words.length) {
          const w = locate(ev.words.at(-1));
          finalWord = w.key;
          surahs.add(w.verse.split(":")[0]);
          if (turns.at(-1) !== w.page) turns.push(w.page);
        }
      }
      if (ev.type === "checker") issues.push(ev.issue);
    });
    try {
      for (let n = 0; n < audio.samples.length; n += 1600)
        await session.pushAudio(
          audio.samples.subarray(n, n + 1600),
          audio.sampleRate,
        );
      await session.end();
      assert.deepEqual(session.passage, passage);
      if (process.env.TILAWAH_STRICT_ASSERT === "1") {
        assert.equal(finalWord, last + ":" + verses[last][1]);
        assert.equal(issues.filter((i) => i.state === "confirmed").length, 0);
      }
      console.log(
        JSON.stringify({
          tier,
          name,
          passage,
          expectedEnd: last,
          finalWord,
          seconds: audio.samples.length / audio.sampleRate,
          states: [...states],
          surahs: [...surahs],
          turns,
          ...(eligible && {
            coverage: {
              reference: eligible.size,
              attempted: attempts.size,
              scored: scored.size,
              supported: supported.size,
            },
          }),
          issues,
        }),
      );
    } finally {
      session.dispose();
    }
  }
} finally {
  await engine.dispose();
}
