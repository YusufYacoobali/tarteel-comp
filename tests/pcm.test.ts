import test from "node:test";
import assert from "node:assert/strict";
import { connectCapture, type Stream } from "../src/services/pcm-stream";
function stream() {
  const listeners = new Map<string, (p: unknown) => void>();
  const acks: number[] = [];
  const emit = (name: string, p: unknown) => listeners.get(name)?.(p);
  const packet = (frameOffset: number) =>
    emit("onPcm", {
      streamId: 7,
      sampleRate: 16000,
      channels: 1,
      frameOffset,
      samples: [-0.5, 0.25],
    });
  const frames = 4;
  const native: Stream = {
    addListener(name, fn) {
      listeners.set(name, fn as (data: unknown) => void);
      return {
        remove() {
          listeners.delete(name);
        },
      };
    },
    async startAsync() {
      return { streamId: 7 };
    },
    async stopAsync() {
      emit("onStopped", { streamId: 7, frames, reason: "stopped" });
    },
    async ackAsync(n) {
      acks.push(n);
    },
  };
  return {
    native,
    packet,
    acks,
    emit,
    listeners,
  };
}
test("PCM consumption is ordered and acknowledged after each completed packet; stop drains once", async () => {
  const s = stream(),
    frames: number[] = [];
  let release!: () => void;
  const gate = new Promise<void>((r) => {
    release = r;
  });
  const capture = await connectCapture(
    s.native,
    async (pcm, rate) => {
      assert.equal(rate, 16000);
      await gate;
      frames.push(...pcm);
    },
    (message) => assert.fail(message),
  );
  s.packet(0);
  s.packet(2);
  const stop = capture.stop();
  assert.equal(stop, capture.stop());
  assert.equal(s.acks.length, 0);
  release();
  await stop;
  assert.deepEqual(frames, [-0.5, 0.25, -0.5, 0.25]);
  assert.deepEqual(s.acks, [7, 7]);
  assert.equal(s.listeners.size, 0);
});
test("Native interruption preserves queued data and reports the capture error", async () => {
  const s = stream(),
    frames: number[] = [],
    errors: string[] = [];
  const capture = await connectCapture(
    s.native,
    async (pcm) => {
      frames.push(...pcm);
    },
    (e) => errors.push(e),
  );
  s.packet(0);
  s.packet(2);
  s.emit("onError", { streamId: 7, message: "route changed" });
  await assert.rejects(capture.stop(), /route changed/);
  assert.equal(frames.length, 4);
  assert.deepEqual(errors, ["route changed"]);
  assert.equal(s.listeners.size, 0);
});
test("A discontinuity or missing final frames fails the recording explicitly", async () => {
  for (const gap of [true, false]) {
    const s = stream(),
      errors: string[] = [];
    const capture = await connectCapture(
      s.native,
      async () => {},
      (e) => errors.push(e),
    );
    s.packet(0);
    if (gap) s.packet(4);
    await assert.rejects(
      capture.stop(),
      gap ? /frames were interrupted/ : /missing audio frames/,
    );
    assert.equal(s.listeners.size, 0);
  }
});
test("Rejected microphone startup removes subscriptions", async () => {
  const s = stream();
  s.native.startAsync = async () => {
    throw Error("permission denied");
  };
  await assert.rejects(
    connectCapture(
      s.native,
      async () => {},
      () => {},
    ),
    /permission denied/,
  );
  assert.equal(s.listeners.size, 0);
});
