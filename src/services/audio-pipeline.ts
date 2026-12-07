export type Consume = (pcm: Float32Array, rate: number) => Promise<void>;
type Block = { pcm: Float32Array; rate: number; capturedAt: number };
class Lane {
  frames = 0;
  done = 0;
  private blocks: Block[] = [];
  private running?: Promise<void>;
  private failed = false;
  constructor(
    private consume: Consume,
    private fail: (error: Error) => void,
    private sample?: (ms: number, delay: number) => void,
  ) {}
  add(block: Block) {
    if (this.failed) return;
    this.frames += block.pcm.length;
    this.blocks.push(block);
    this.running ??= Promise.resolve().then(() => this.run());
  }
  private async run() {
    try {
      while (this.blocks.length) {
        const b = this.blocks.shift()!;
        const start = performance.now();
        await this.consume(b.pcm, b.rate);
        this.sample?.(performance.now() - start, Date.now() - b.capturedAt);
        this.frames -= b.pcm.length;
        this.done += b.pcm.length;
      }
    } catch (e) {
      this.failed = true;
      this.blocks = [];
      this.frames = 0;
      this.fail(e instanceof Error ? e : Error(String(e)));
    } finally {
      this.running = undefined;
    }
  }
  async drain() {
    await this.running;
  }
}
// Both consumers own the same immutable PCM block. Their lifetimes and errors are independent.
export class AudioPipeline {
  onDiagnostic?: (kind: string, data: Record<string, unknown>) => void;
  private inference: Lane;
  private recording?: Lane;
  private failure?: Error;
  private latencies: number[] = [];
  private pushes = 0;
  private totalMs = 0;
  private peakMs = 0;
  private firstAudibleMs?: number;
  private receiveAgeMs?: number;
  private nativeDispatchMs?: number;
  private hardwareClock?: boolean;
  received(ageMs: number, dispatchMs?: number, hardwareClock?: boolean) {
    this.hardwareClock = hardwareClock;
    this.onDiagnostic?.("native-delivery", {
      offset: this.accepted,
      ageMs,
      dispatchMs,
      hardwareClock,
    });
    this.receiveAgeMs = ageMs;
    this.nativeDispatchMs = dispatchMs;
  }
  private delayMs: number | null = null;
  accepted = 0;
  rate = 0;
  missing = 0;
  constructor(
    consume: Consume,
    private interrupted: (message: string) => void,
    record?: Consume,
    private capacityMs = 8000,
  ) {
    this.inference = new Lane(consume, this.fail, (ms, delay) => {
      this.latencies[this.pushes % 256] = ms;
      this.pushes++;
      this.totalMs += ms;
      this.delayMs = delay;
    });
    if (record) this.recording = new Lane(record, this.fail);
  }
  private fail = (error: Error) => {
    if (!this.failure) {
      this.failure = error;
      this.interrupted(error.message);
    }
  };
  accept(
    pcm: Float32Array,
    rate: number,
    offset: number,
    capturedAt = Date.now(),
  ) {
    this.onDiagnostic?.("capture-packet", {
      offset,
      frames: pcm.length,
      rate,
      capturedAt,
      receivedWall: Date.now(),
      expectedOffset: this.accepted,
      queueFrames: this.inference.frames,
    });
    if (this.failure) return false;
    if (
      !Number.isInteger(rate) ||
      rate <= 0 ||
      !pcm.length ||
      (this.rate && rate !== this.rate) ||
      offset !== this.accepted
    ) {
      this.missing += Math.max(0, offset - this.accepted);
      this.fail(Error("Microphone frames were interrupted."));
      return false;
    }
    this.rate = rate;
    const frames =
      Math.max(this.inference.frames, this.recording?.frames ?? 0) + pcm.length;
    if (frames * 1000 > this.capacityMs * rate) {
      this.fail(
        Error(
          "The audio buffer filled. This device could not process the selected session in real time.",
        ),
      );
      return false;
    }
    if (this.firstAudibleMs === undefined) {
      const step = Math.max(1, Math.round(rate / 100));
      for (let from = 0; from < pcm.length; from += step) {
        const end = Math.min(from + step, pcm.length);
        let power = 0;
        for (let i = from; i < end; i++) power += pcm[i] * pcm[i];
        if (power / (end - from) > 0.007 ** 2) {
          this.firstAudibleMs = ((offset + from) * 1000) / rate;
          break;
        }
      }
    }
    const block = { pcm, rate, capturedAt };
    this.accepted += pcm.length;
    this.peakMs = Math.max(this.peakMs, (frames * 1000) / rate);
    this.recording?.add(block);
    this.inference.add(block);
    return true;
  }
  stats() {
    const rate = this.rate || 1,
      s = [...this.latencies].sort((a, b) => a - b);
    return {
      sampleRate: this.rate,
      firstAudibleMs: this.firstAudibleMs,
      acceptedFrames: this.accepted,
      processedFrames: this.inference.done,
      recordedFrames: this.recording?.done ?? 0,
      missingFrames: this.missing,
      queueMs: (this.inference.frames * 1000) / rate,
      peakQueueMs: this.peakMs,
      capturedFrames: this.accepted + this.missing,
      capturedMs: ((this.accepted + this.missing) * 1000) / rate,
      processedMs: (this.inference.done * 1000) / rate,
      processingDelayMs: this.delayMs,
      receiveAgeMs: this.receiveAgeMs,
      nativeDispatchMs: this.nativeDispatchMs,
      hardwareClock: this.hardwareClock,
      averageMs: this.pushes ? this.totalMs / this.pushes : null,
      rtf: this.inference.done
        ? this.totalMs / ((this.inference.done * 1000) / rate)
        : null,
      medianMs: s.length ? s[Math.floor((s.length - 1) * 0.5)] : null,
      p95Ms: s.length ? s[Math.ceil(s.length * 0.95) - 1] : null,
    };
  }
  async drain() {
    await Promise.all([this.inference.drain(), this.recording?.drain()]);
    if (this.failure) throw this.failure;
  }
}
