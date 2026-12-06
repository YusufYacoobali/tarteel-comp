// Rough independent ayah cuts are shared with the Ya-Sin editing fixture. RMS
// within each ayah refines its audible start. These label the first word only.
import { createTilawa, readWav } from "@tilawa/core/node";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
const [cacheDir, file, tier] = process.argv.slice(2);
const hash = createHash("sha256").update(readFileSync(file)).digest("hex");
if (hash !== "016bf3b4df7fd1d85e1c143e8e36a7368f0204ec2dc0c7a12ab3e57f04070302")
  throw Error("Unexpected recording");
const { samples, sampleRate } = await readWav(file);
const model = await createTilawa({ models: "v2", tier, threads: 1, cacheDir });
const s = model.startFreeRecitation({ hint: { surah: 36, ayah: 1, word: 1 } });
const labels = [0, 4.65, 9.6, 15.6, 22].map((sec, i) => {
  let n = Math.round(sampleRate * sec);
  for (; n + 160 < samples.length; n += 160) {
    const block = samples.subarray(n, n + 160);
    if (block.reduce((sum, x) => sum + x * x, 0) / 160 > 0.007 ** 2) break;
  }
  return {
    word: "36:" + (i + 1) + ":1",
    onsetMs: (n * 1000) / sampleRate,
    commitMs: null,
    previewMs: null,
    backfillMs: null,
  };
});
let fed = 0;
const key = (w) => w && [w.surah, w.ayah, w.word].join(":");
s.subscribe((e) => {
  if (e.type !== "position") return;
  const observed = e.observed[0],
    label = labels.find((l) => l.word === key(observed?.word));
  if (label && e.hifdh?.accepted) label.commitMs ??= fed;
  if (
    label &&
    !e.hifdh?.anchor &&
    observed?.confidence >= 0.35 &&
    observed?.per <= 0.18 &&
    observed?.cost <= 0.18
  )
    label.previewMs ??= fed;
  if (e.hifdh?.accepted)
    for (const ref of e.hifdh.verifiedWords ?? []) {
      const back = labels.find((l) => l.word === key(ref));
      if (back) back.backfillMs ??= fed;
    }
});
try {
  for (let n = 0; n < samples.length; n += 1600) {
    const block = samples.subarray(n, n + 1600);
    fed += (block.length * 1000) / sampleRate;
    await s.pushAudio(block, sampleRate);
  }
  await s.end();
  console.log(JSON.stringify({ tier, hash, labels }));
} finally {
  s.dispose();
  await model.dispose();
}
