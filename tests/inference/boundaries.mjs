import { createTilawa, readWav } from "@tilawa/core/node";
import { createRequire } from "node:module";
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
    if (process.argv.length > 5 && !process.argv.slice(5).includes(name))
      continue;
    const passage = asDeclared({
      first: displayWord(first),
      last: displayWord(last + ":" + verses[last][1]),
    });
    const audio = await readWav(join(dir, name + ".wav")),
      session = engine.startMemorization(passage);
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
