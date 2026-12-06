// ffmpeg streams the source in bounded blocks. No input audio is retained in the report.
import { spawn } from "node:child_process";
import { createTilawa } from "@tilawa/core/node";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
const [cacheDir, path, tier, duration, start = "0"] = process.argv.slice(2);
if (!["lite", "full"].includes(tier) || !(Number(duration) > 0))
  throw Error("Expected CACHE AUDIO lite|full SECONDS [OFFSET]");
const sha = createHash("sha256");
for await (const bytes of createReadStream(path)) sha.update(bytes);
const engine = await createTilawa({
  cacheDir,
  tier,
  models: "v2",
  threads: 1,
  recordEvidence: false,
});
const session = engine.startFreeRecitation();
const ff = spawn(
  "ffmpeg",
  [
    "-v",
    "error",
    "-ss",
    start,
    "-i",
    path,
    "-t",
    duration,
    "-ac",
    "1",
    "-ar",
    "16000",
    "-f",
    "s16le",
    "pipe:1",
  ],
  { stdio: ["ignore", "pipe", "inherit"] },
);
const finished = new Promise((resolve) => ff.once("close", resolve));
let frames = 0,
  next = 16000 * 60,
  leftover = Buffer.alloc(0),
  last = null,
  locks = 0,
  confirmed = 0;
session.subscribe((e) => {
  if (e.type === "position" && e.state === "locked" && !e.hold && !e.spanHold) {
    last = e.observed[0]?.word;
    locks++;
  }
  if (e.type === "checker" && e.state === "confirmed") confirmed++;
});
const began = performance.now();
function report() {
  return {
    audioSeconds: frames / 16000,
    elapsedSeconds: (performance.now() - began) / 1000,
    last,
    locks,
    confirmed,
    ...process.memoryUsage(),
  };
}
console.log(
  JSON.stringify({
    tier,
    duration,
    start,
    sourceSHA256: sha.digest("hex"),
    model: engine.capabilities.modelVersion,
  }),
);
try {
  for await (const bytes of ff.stdout) {
    const buf = Buffer.concat([leftover, bytes]);
    let i = 0;
    for (; i + 3200 <= buf.length; i += 3200) {
      const pcm = Float32Array.from(
        new Int16Array(buf.buffer, buf.byteOffset + i, 1600),
        (x) => x / 32768,
      );
      await session.pushAudio(pcm, 16000);
      frames += pcm.length;
      if (frames >= next) {
        console.log(JSON.stringify(report()));
        next += 960000;
      }
    }
    leftover = Buffer.from(buf.subarray(i));
  }
  if ((await finished) !== 0) throw Error("Audio decoder failed");
  if (leftover.length) {
    const pcm = Float32Array.from(
      new Int16Array(leftover.buffer, leftover.byteOffset, leftover.length / 2),
      (x) => x / 32768,
    );
    await session.pushAudio(pcm, 16000);
    frames += pcm.length;
  }
  await session.end();
  if (frames !== Number(duration) * 16000)
    throw Error("Input ended before requested duration");
  console.log(
    JSON.stringify({
      complete: true,
      retainedEvidence: session.evidence().length,
      ...report(),
    }),
  );
} finally {
  ff.kill();
  session.dispose();
  await engine.dispose();
}
