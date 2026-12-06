// ffmpeg streams the source in bounded blocks. No input audio is retained in the report.
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { createTilawa } from "@tilawa/core/node";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
const [cacheDir, path, tier, duration, start = "0", range] =
  process.argv.slice(2);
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
const require = createRequire(import.meta.url);
require("tsx/cjs");
const { AudioPipeline } = require("../../src/services/audio-pipeline.ts");
const { asDeclared } = require("../../src/services/practice.ts");
const { remember, emptyMemory } = require("../../src/services/memorisation.ts");
const {
  translate,
  updateIssue,
} = require("../../src/services/engine-events.ts");
const {
  locate,
  displayWord,
} = require("../../src/services/quran-repository.ts");
const [first, lastKey] = range?.split("-") ?? [];
const passage =
  first &&
  asDeclared({ first: displayWord(first), last: displayWord(lastKey) });
const session = passage
  ? engine.startMemorization(passage)
  : engine.startFreeRecitation();
let memory = emptyMemory();
const pages = [],
  issues = new Map();
const queue = new AudioPipeline(
  (pcm, rate) => session.pushAudio(pcm, rate),
  () => {},
);
async function push(pcm) {
  if (!queue.accept(pcm, 16000, frames)) throw Error("PCM admission failed");
  await queue.drain();
}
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
  const ev = translate(e, !!passage);
  if (ev) {
    memory = remember(memory, ev);
    if (ev.type === "position" && ev.words.length) {
      const n = locate(ev.words.at(-1)).page;
      if (pages.at(-1) !== n) pages.push(n);
    }
    if (ev.type === "checker")
      issues.set(ev.issue.id, updateIssue(issues.get(ev.issue.id), ev.issue));
  }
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
    passage,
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
      await push(pcm);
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
    await push(pcm);
    frames += pcm.length;
  }
  await session.end();
  if (frames !== Number(duration) * 16000)
    throw Error("Input ended before requested duration");
  console.log(
    JSON.stringify({
      complete: true,
      pages,
      issues: [...issues.values()],
      pipeline: queue.stats(),
      retainedEvidence: session.evidence().length,
      ...report(),
    }),
  );
} finally {
  ff.kill();
  session.dispose();
  await engine.dispose();
}
