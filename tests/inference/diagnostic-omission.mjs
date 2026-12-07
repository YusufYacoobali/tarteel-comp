// Exercise a real checker veto using deterministic phoneme evidence and the SDK's own fixture generator.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { ENGINE_REVISION } from "@tilawa/core";
if (!process.argv[2])
  throw Error(
    "Usage: node --import tsx tests/inference/diagnostic-omission.mjs PATH_TO_TILAWA_AI",
  );
const root = resolve(process.argv[2], "packages/tilawa-core");
const load = (f) => import(pathToFileURL(resolve(root, f)).href);
const { createChecker, loadReferenceIndex } = await load("src/engine/index.ts");
const { syntheticFixture, withPosteriors } = await load(
  "test/fixtures/synthetic.ts",
);
const read = (f) => JSON.parse(readFileSync(resolve(root, f), "utf8"));
assert.equal(read("src/engine/SOURCE.json").commit, ENGINE_REVISION);
const index = loadReferenceIndex(read("assets/ref-v3.json"));
const from = { surah: 2, ayah: 4, word: 1 },
  to = { surah: 2, ayah: 5, word: 4 };
const start = index.words.findIndex(
  (w) => w.surah === 2 && w.ayah === 4 && w.word === 1,
);
const target = index.words[start + 6],
  at = target.start - index.words[start].start;
const fixture = syntheticFixture(index, {
  id: "diagnostic-omission-veto",
  from,
  to,
  chunkSize: 4,
  edits: [
    { kind: "del", at, count: target.end - target.start },
    { kind: "ins", at, text: "تaكaفaرu" },
  ],
});
const vetoes = [];
const checker = createChecker(index, {
  passage: { from, to },
  trace(channel, kind, data) {
    if (channel === "lexical" && kind === "omission-rejected")
      vetoes.push(data);
  },
});
for (const block of fixture.evidence)
  checker.push(withPosteriors(index, block), []);
checker.end();
const contradicted = vetoes.filter(
  (v) => v.reason === "speech inside gap" && v.heard.length,
);
assert.ok(contradicted.length > 0);
console.log(
  JSON.stringify({
    vetoes: contradicted.length,
    reason: contradicted[0].reason,
    word: contradicted[0].word,
  }),
);
