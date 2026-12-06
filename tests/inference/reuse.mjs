import { createTilawa, readWav } from "@tilawa/core/node";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
const require = createRequire(import.meta.url);
require("tsx/cjs");
const { ModelManager } = require("../../src/services/model-manager.ts");
const [cacheDir, path] = process.argv.slice(2),
  audio = await readWav(path);
let loaded = 0;
const manager = new ModelManager(async (tier) => {
  const start = performance.now();
  const model = await createTilawa({
    tier,
    models: "v2",
    cacheDir,
    threads: 1,
    recordEvidence: false,
  });
  loaded++;
  return { model, timings: { initMs: performance.now() - start, warmMs: 0 } };
});
for (const tier of ["lite", "full"]) {
  for (let i = 0; i < 20; i++) {
    const start = performance.now(),
      lease = await manager.acquire(
        tier,
        new AbortController().signal,
        () => {},
      );
    const s = lease.model.startFreeRecitation();
    assert.equal(s.now(), 0);
    await s.pushAudio(
      audio.samples.subarray(0, Math.round(audio.sampleRate * 1.5)),
      audio.sampleRate,
    );
    await s.end();
    assert.equal(s.evidence().length, 0);
    s.dispose();
    await lease.release();
    global.gc?.();
    console.log(
      JSON.stringify({
        tier,
        session: i + 1,
        modelLoads: loaded,
        elapsedMs: performance.now() - start,
        ...process.memoryUsage(),
      }),
    );
  }
}
await manager.releaseIdle(true);
assert.equal(loaded, 2);
