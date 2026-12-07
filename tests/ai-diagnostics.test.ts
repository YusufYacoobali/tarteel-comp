import test from "node:test";
import assert from "node:assert/strict";
import {
  bufferedOutput,
  DiagnosticBundle,
} from "../src/services/ai-diagnostic-bundle";

test("full-session diagnostic timing streams every sample with bounded write buffers", () => {
  const documents = new Map<string, string>();
  let writes = 0,
    total = 0,
    max = 0;
  const sink = bufferedOutput((name) => ({
    offset: 0,
    close() {},
    writeBytesSync(b) {
      if (name === "metrics.jsonl") {
        writes++;
        total += b.byteLength;
        max = Math.max(max, b.byteLength);
      }
      if (["performance.json", "summary.json", "session.json"].includes(name))
        documents.set(
          name,
          (documents.get(name) ?? "") + new TextDecoder().decode(b),
        );
      this.offset! += b.byteLength;
    },
  }));
  const capture = new DiagnosticBundle(sink, {});
  for (let i = 0; i < 20000; i++)
    capture.record("metrics", "timing", { stage: "onnx", ms: i % 20 });
  assert.equal(capture.finish({}), undefined);
  assert.ok(total > 1000000 && writes < 100 && max <= 65536);
  const timing = JSON.parse(documents.get("performance.json")!).wholeSessionMs
    .onnx;
  assert.equal(timing.count, 20000);
  assert.equal(timing.max, 19);
  assert.ok(timing.p95 >= 18 && timing.p95 <= 19);
  assert.equal(JSON.parse(documents.get("session.json")!).complete, true);
});
test("diagnostic storage failure leaves an explicit incomplete session", () => {
  let session = "";
  const b = new DiagnosticBundle(
    {
      append(name, bytes) {
        if (name === "recitation.wav" && bytes.length === 4)
          throw Error("disk full");
        if (name === "session.json") session = new TextDecoder().decode(bytes);
      },
      close() {},
      overwrite() {},
    },
    {},
  );
  b.pcm(new Float32Array([0.125]), 16000);
  assert.match(b.finish({})!, /disk full/);
  assert.equal(JSON.parse(session).complete, false);
});
