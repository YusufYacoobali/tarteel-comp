import { AudioPipeline, type Consume } from "./audio-pipeline";
import { toByteArray } from "base64-js";
type Packet = {
  streamId: number;
  sampleRate: number;
  channels: number;
  frameOffset: number;
  samples?: number[];
  pcm16?: string;
  capturedAt?: number;
  nativeDispatchMs?: number;
  capturedMonoMs?: number;
  hardwareClock?: boolean;
};
type Stopped = { streamId: number; frames: number; reason: string };
type Events = {
  onPcm: (p: Packet) => void;
  onError: (p: { streamId: number; message: string }) => void;
  onStopped: (p: Stopped) => void;
};
export interface Stream {
  monotonicMs?(): number;
  addListener<K extends keyof Events>(
    name: K,
    callback: Events[K],
  ): { remove(): void };
  startAsync(): Promise<{ streamId: number }>;
  stopAsync(): Promise<void>;
  ackAsync(id: number): Promise<void>;
}
export async function connectCapture(
  native: Stream,
  consume: (pcm: Float32Array, rate: number) => Promise<void>,
  interrupted: (message: string) => void,
  record?: Consume,
  shared?: AudioPipeline,
  clock?: (offsetMs: number, wall: number, monotonic?: number) => void,
) {
  let id: number | undefined,
    failure: Error | undefined,
    nativeFailure: Error | undefined,
    stopping = false,
    stopResult: Promise<void> | undefined;
  const pipeline = shared ?? new AudioPipeline(consume, interrupted, record);
  const base = pipeline.accepted;
  const begin = performance.now();
  const nativeNow = native.monotonicMs?.();
  const clockOffset =
    nativeNow === undefined
      ? undefined
      : (begin + performance.now()) / 2 - nativeNow;
  let notifyStopped!: (v: Stopped) => void;
  const stopped = new Promise<Stopped>((r) => {
    notifyStopped = r;
  });
  const subscriptions = [
    native.addListener("onPcm", (p) => {
      if (id !== undefined && p.streamId !== id) return;
      id = p.streamId;
      pipeline.onDiagnostic?.("native-packet", {
        streamId: p.streamId,
        frameOffset: p.frameOffset,
        sampleRate: p.sampleRate,
        capturedMonoMs: p.capturedMonoMs,
        receivedMonoMs: performance.now(),
        clockOffset,
        base,
      });
      const capture =
        clockOffset !== undefined && p.capturedMonoMs !== undefined
          ? clockOffset + p.capturedMonoMs
          : undefined;
      if (p.capturedAt !== undefined)
        pipeline.received(
          capture === undefined
            ? Date.now() - p.capturedAt
            : performance.now() - capture,
          p.nativeDispatchMs,
          p.hardwareClock,
        );
      try {
        if (p.channels !== 1) throw Error("Expected a mono microphone.");
        let pcm: Float32Array;
        if (p.pcm16 !== undefined) {
          const bytes = toByteArray(p.pcm16);
          if (bytes.length % 2) throw Error("Incomplete native audio sample.");
          const v = new DataView(
            bytes.buffer,
            bytes.byteOffset,
            bytes.byteLength,
          );
          pcm = new Float32Array(bytes.length / 2);
          for (let i = 0; i < pcm.length; i++)
            pcm[i] = v.getInt16(i * 2, true) / 32768;
        } else pcm = Float32Array.from(p.samples ?? []);
        if (p.frameOffset === 0 && p.capturedAt !== undefined)
          clock?.((base * 1000) / p.sampleRate, p.capturedAt, capture);
        pipeline.accept(pcm, p.sampleRate, base + p.frameOffset, p.capturedAt);
      } catch (e) {
        failure = Error(String(e));
        interrupted(failure.message);
      }
      void native.ackAsync(p.streamId).catch((e) => {
        failure = Error(String(e));
        interrupted(failure.message);
      });
    }),
    native.addListener("onError", (p) => {
      if (id === undefined || id === p.streamId) {
        nativeFailure = new Error(p.message);
        interrupted(p.message);
      }
    }),
    native.addListener("onStopped", (p) => {
      if (id !== undefined && id !== p.streamId) return;
      pipeline.onDiagnostic?.("native-stopped", {
        ...p,
        base,
        accepted: pipeline.accepted,
      });
      notifyStopped(p);
      if (!stopping && !nativeFailure && !failure)
        interrupted("Microphone stopped: " + p.reason);
    }),
  ];
  const remove = () => subscriptions.forEach((s) => s.remove());
  try {
    id = (await native.startAsync()).streamId;
  } catch (err) {
    remove();
    throw err;
  }
  return {
    stats: () => pipeline.stats(),
    stop() {
      if (stopResult) return stopResult;
      stopping = true;
      stopResult = (async () => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
          await native.stopAsync();
          const end = await Promise.race([
            stopped,
            new Promise<never>((_, reject) => {
              timer = setTimeout(
                () => reject(Error("Microphone did not acknowledge stopping.")),
                4000,
              );
            }),
          ]);
          pipeline.missing = Math.max(
            pipeline.missing,
            base + end.frames - pipeline.accepted,
          );
          await pipeline.drain();
          if (failure || nativeFailure) throw failure ?? nativeFailure;
          if (pipeline.accepted !== base + end.frames)
            throw Error("Capture ended with missing audio frames.");
        } finally {
          clearTimeout(timer);
          remove();
          await pipeline.drain();
        }
      })();
      return stopResult;
    },
  };
}
