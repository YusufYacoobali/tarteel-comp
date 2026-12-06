type Packet = {
  streamId: number;
  sampleRate: number;
  channels: number;
  frameOffset: number;
  samples: number[];
};
type Stopped = { streamId: number; frames: number; reason: string };
type Events = {
  onPcm: (p: Packet) => void;
  onError: (p: { streamId: number; message: string }) => void;
  onStopped: (p: Stopped) => void;
};
export interface Stream {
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
) {
  let id: number | undefined,
    offset = 0,
    queue = Promise.resolve(),
    failure: Error | undefined,
    nativeFailure: Error | undefined,
    stopping = false,
    stopResult: Promise<void> | undefined;
  let notifyStopped!: (v: Stopped) => void;
  const stopped = new Promise<Stopped>((r) => {
    notifyStopped = r;
  });
  const subscriptions = [
    native.addListener("onPcm", (p) => {
      if (id !== undefined && p.streamId !== id) return;
      id = p.streamId;
      queue = queue
        .then(async () => {
          try {
            if (failure) return;
            if (
              p.frameOffset !== offset ||
              p.channels !== 1 ||
              p.sampleRate <= 0
            )
              throw Error("Microphone frames were interrupted.");
            await consume(Float32Array.from(p.samples), p.sampleRate);
            offset += p.samples.length;
          } finally {
            await native.ackAsync(p.streamId);
          }
        })
        .catch((err) => {
          if (!failure) {
            failure = err;
            interrupted(String(err));
          }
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
          await queue;
          if (failure || nativeFailure) throw failure ?? nativeFailure;
          if (offset !== end.frames)
            throw Error("Capture ended with missing audio frames.");
        } finally {
          clearTimeout(timer);
          await queue;
          remove();
        }
      })();
      return stopResult;
    },
  };
}
