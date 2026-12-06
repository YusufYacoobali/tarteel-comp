// Capture the first real mel-feature window and recurrent tensors at the SDK's ORT boundary.
import { createTilawa, loadNodeTier, readWav } from "@tilawa/core/node";
import { writeFileSync } from "node:fs";
const [cacheDir, wavPath, destination] = process.argv.slice(2);
const model = await loadNodeTier({ tier: "lite", cacheDir, threads: 1 });
const backend = model.backend;
let captured = false;
model.backend = {
  ...backend,
  async run(feeds) {
    const outputs = await backend.run(feeds);
    if (!captured) {
      const pieces = [];
      const u32 = (n) => {
        const b = Buffer.alloc(4);
        b.writeUInt32LE(n);
        pieces.push(b);
      };
      const bytes = (b) => {
        u32(b.length);
        pieces.push(b);
      };
      u32(Object.keys(feeds).length);
      for (const [name, t] of Object.entries(feeds)) {
        bytes(Buffer.from(name));
        u32(t.type === "int64" ? 1 : 0);
        u32(t.dims.length);
        t.dims.forEach(u32);
        bytes(Buffer.from(t.data.buffer, t.data.byteOffset, t.data.byteLength));
      }
      const t = outputs.log_probs;
      bytes(Buffer.from(t.data.buffer, t.data.byteOffset, t.data.byteLength));
      writeFileSync(destination, Buffer.concat(pieces));
      captured = true;
    }
    return outputs;
  },
};
const engine = await createTilawa({ model });
const session = engine.startFreeRecitation();
try {
  const { samples, sampleRate } = await readWav(wavPath);
  await session.pushAudio(samples.subarray(0, sampleRate), sampleRate);
  await session.end();
  if (!captured) throw Error("No real model invocation");
} finally {
  session.dispose();
  await engine.dispose();
  await backend.release();
}
