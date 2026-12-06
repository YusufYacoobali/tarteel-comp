// Unpaced Node endurance check. One active session and one outstanding PCM push throughout.
import { createTilawa, readWav } from "@tilawa/core/node";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import assert from "node:assert/strict";
const [cacheDir, wavPath] = process.argv.slice(2);
const hash = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");
assert.equal(
  hash(wavPath),
  "016bf3b4df7fd1d85e1c143e8e36a7368f0204ec2dc0c7a12ab3e57f04070302",
);
assert.equal(
  hash(resolve(cacheDir, "tilawa-v2-lite-c16-l128-int8@1/model.onnx")),
  "46a9eb19dd20174dd7236364202f98d6f35027c6aba9e1c550d4ad69f34557af",
);
const { samples, sampleRate } = await readWav(wavPath);
const engine = await createTilawa({
  tier: "lite",
  models: "v2",
  cacheDir,
  threads: 1,
  recordEvidence: false,
});
const session = engine.startFreeRecitation();
const total = 1800 * sampleRate,
  block = sampleRate / 10,
  latencies = [];
const began = performance.now();
let locked = 0,
  checkers = 0,
  nextSample = 0,
  last = null;
session.subscribe((e) => {
  if (e.type === "position" && e.state === "locked" && !e.spanHold && !e.hold) {
    locked++;
    last = e.observed[0]?.word;
  }
  if (e.type === "checker") checkers++;
});
try {
  for (let done = 0; done < total; ) {
    const position = done % samples.length;
    const chunk = samples.subarray(
      position,
      Math.min(samples.length, position + block, position + total - done),
    );
    const begin = performance.now();
    await session.pushAudio(chunk, sampleRate);
    latencies.push(performance.now() - begin);
    done += chunk.length;
    if (done >= nextSample) {
      const { rss, heapUsed, external } = process.memoryUsage();
      console.log(
        JSON.stringify({
          audioSeconds: Math.floor(done / sampleRate),
          elapsedMs: Math.round(performance.now() - began),
          rss,
          heapUsed,
          external,
        }),
      );
      nextSample =
        nextSample === 0 ? 60 * sampleRate : nextSample + 60 * sampleRate;
    }
  }
  await session.end();
  const sorted = latencies.sort((a, b) => a - b);
  console.log(
    JSON.stringify({
      complete: true,
      audioSeconds: 1800,
      elapsedMs: Math.round(performance.now() - began),
      pushes: sorted.length,
      pushP50Ms: sorted[Math.floor(sorted.length * 0.5)],
      pushP95Ms: sorted[Math.floor(sorted.length * 0.95)],
      pushMaxMs: sorted.at(-1),
      locked,
      checkers,
      last,
      retainedEvidence: session.evidence().length,
    }),
  );
} finally {
  session.dispose();
  await engine.dispose();
}
