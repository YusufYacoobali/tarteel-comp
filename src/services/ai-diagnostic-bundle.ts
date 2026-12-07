// Runtime-independent writer shared by Android and the desktop round-trip smoke test.
import type {
  AcousticWindow,
  DiagnosticTrace,
  EngineEvent,
  PhonemeEvidence,
} from "@tilawa/core";

export const bundleSchema = "tilawah.ai-diagnostics/1";
export const streams = [
  "phonemes",
  "tracking",
  "harakah",
  "lexical",
  "replay",
  "events",
  "metrics",
  "listener",
] as const;
export interface Output {
  append(name: string, bytes: Uint8Array): void;
  overwrite(name: string, bytes: Uint8Array, at: number): void;
  close(): void;
}
export type OutputHandle = {
  offset: number | null;
  writeBytesSync: (bytes: Uint8Array) => void;
  close: () => void;
};
/** Fixed 64 KiB per open stream (large writes bypass the buffer). */
export function bufferedOutput(open: (name: string) => OutputHandle): Output {
  const entries = new Map<
    string,
    { h: OutputHandle; buf: Uint8Array; used: number }
  >();
  const entry = (name: string) => {
    let t = entries.get(name);
    if (!t) {
      t = { h: open(name), buf: new Uint8Array(65536), used: 0 };
      entries.set(name, t);
    }
    return t;
  };
  function flush(t: ReturnType<typeof entry>) {
    if (t.used) {
      t.h.writeBytesSync(t.buf.subarray(0, t.used));
      t.used = 0;
    }
  }
  return {
    append(name, b) {
      const t = entry(name);
      if (b.length >= t.buf.length) {
        flush(t);
        t.h.writeBytesSync(b);
        return;
      }
      if (b.length + t.used > t.buf.length) flush(t);
      t.buf.set(b, t.used);
      t.used += b.length;
    },
    overwrite(name, b, at) {
      const t = entry(name);
      flush(t);
      const end = t.h.offset;
      t.h.offset = at;
      t.h.writeBytesSync(b);
      t.h.offset = end;
    },
    close() {
      let failure;
      for (const t of entries.values()) {
        try {
          flush(t);
        } catch (e) {
          failure = e;
        } finally {
          t.h.close();
        }
      }
      entries.clear();
      if (failure) throw failure;
    },
  };
}
type Data = Record<string, unknown>;
const encoder = new TextEncoder();
const json = (value: unknown) =>
  JSON.stringify(value, (_, v) =>
    typeof v === "number" && !Number.isFinite(v) ? String(v) : v,
  );
const bytes = (a: ArrayBufferView) =>
  new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
export function floatWavHeader(rate: number, frames: number) {
  const data = new Uint8Array(44),
    v = new DataView(data.buffer);
  for (const [at, tag] of [
    [0, "RIFF"],
    [8, "WAVE"],
    [12, "fmt "],
    [36, "data"],
  ] as const)
    data.set(encoder.encode(tag), at);
  v.setUint32(4, 36 + frames * 4, true);
  v.setUint32(16, 16, true);
  v.setUint16(20, 3, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 4, true);
  v.setUint16(32, 4, true);
  v.setUint16(34, 32, true);
  v.setUint32(40, frames * 4, true);
  return data;
}
export class DiagnosticBundle {
  private offset = 0;
  private sequence = 0;
  private rate = 0;
  private frames = 0;
  private tokens?: readonly string[];
  private start = performance.now();
  private closed = false;
  failure?: string;
  private counts: Record<string, number> = {};
  private assessed = new Set<string>();
  private skipped = new Set<string>();
  private unreached = 0;
  private stages = new Map<
    string,
    { bins: Uint32Array; n: number; sum: number; max: number }
  >();
  private expected = new Set<string>();
  private observed = new Set<string>();
  private readonly meta: Data;
  constructor(
    private output: Output,
    metadata: Data,
  ) {
    this.meta = { schema: bundleSchema, ...metadata };
    for (const name of streams)
      output.append(name + ".jsonl", new Uint8Array());
    output.append("acoustic-evidence.bin", new Uint8Array());
    output.append("recitation.wav", floatWavHeader(16000, 0));
  }
  private safe(fn: () => void) {
    if (this.closed || this.failure) return;
    try {
      fn();
    } catch (e) {
      this.failure = String(e);
    }
  }
  private document(name: string, value: unknown) {
    this.output.append(name, encoder.encode(json(value) + "\n"));
  }
  private line(name: string, kind: string, data: Data) {
    this.document(name + ".jsonl", {
      seq: ++this.sequence,
      atSample: this.frames,
      wallMs: performance.now() - this.start,
      kind,
      ...data,
    });
  }
  private block(
    array: Float64Array | Float32Array | Uint8Array,
    dtype: string,
    shape: readonly number[],
  ) {
    const descriptor = {
      offset: this.offset,
      bytes: array.byteLength,
      dtype,
      shape,
    };
    this.output.append("acoustic-evidence.bin", bytes(array));
    this.offset += array.byteLength;
    return descriptor;
  }
  pcm(pcm: Float32Array, rate: number) {
    this.safe(() => {
      if (
        (this.rate && this.rate !== rate) ||
        (this.frames + pcm.length) * 4 > 0xffffffff - 36
      )
        throw Error("Diagnostic WAV format limit");
      this.rate = rate;
      const start = this.frames;
      this.output.append("recitation.wav", bytes(pcm));
      this.frames += pcm.length;
      this.line("phonemes", "input", { start, end: this.frames, rate });
    });
  }
  window = (w: AcousticWindow) =>
    this.safe(() => {
      const { outputs, tokens, ...clock } = w;
      this.tokens ??= ["<blank>", ...tokens];
      const arrays = Object.fromEntries(
        Object.entries(outputs).map(([k, t]) => [
          k,
          this.block(t.data, "f32le", t.dims),
        ]),
      );
      this.line("phonemes", "window", { ...clock, arrays });
    });
  evidence = (e: PhonemeEvidence, final: boolean) =>
    this.safe(() => {
      // Preserve doubles used by the production checker, including transformed SNR and auxiliary heads.
      const pack = (key: string, value: unknown): unknown => {
        if (Array.isArray(value)) {
          if (key === "phonemes") return value;
          return key === "ids"
            ? this.block(Uint8Array.from(value), "u8", [value.length])
            : this.block(Float64Array.from(value), "f64le", [value.length]);
        }
        if (value && typeof value === "object")
          return Object.fromEntries(
            Object.entries(value).map(([k, v]) => [k, pack(k, v)]),
          );
        return value;
      };
      this.line("listener", "evidence", { final, evidence: pack("", e) });
    });
  private duration(name: string, ms: number) {
    if (!Number.isFinite(ms) || ms < 0) return;
    let s = this.stages.get(name);
    if (!s) {
      s = { bins: new Uint32Array(1024), n: 0, sum: 0, max: 0 };
      this.stages.set(name, s);
    }
    const bin = Math.min(
      1023,
      Math.ceil(Math.log1p(ms * 100) / Math.log(1.02)),
    );
    s.bins[bin]++;
    s.n++;
    s.sum += ms;
    s.max = Math.max(s.max, ms);
  }
  record = (channel: string, kind: string, data: Data) =>
    this.safe(() => {
      this.line(channel, kind, data);
      if (channel === "metrics" && kind === "timing")
        this.duration(String(data.stage), Number(data.ms));
      if (kind === "native-delivery") {
        this.duration("nativeCaptureToJs", Number(data.ageMs));
        this.duration("nativeCaptureToDispatch", Number(data.dispatchMs));
        this.duration(
          "nativeDispatchToJs",
          Number(data.ageMs) - Number(data.dispatchMs),
        );
      }
      if (kind === "capture-packet")
        this.duration(
          "audioQueue",
          (1000 * Number(data.queueFrames)) / Number(data.rate),
        );
    });
  trace: DiagnosticTrace = (channel, kind, data) =>
    this.safe(() => {
      this.line(channel, kind, data);
      this.counts[kind] = (this.counts[kind] ?? 0) + 1;
      const address = (w: unknown) => {
        const v = w as
          | { surah: number; ayah: number; word: number }
          | undefined;
        return v && Number.isInteger(v.word)
          ? [v.surah, v.ayah, v.word].join(":")
          : undefined;
      };
      if (
        channel === "lexical" &&
        kind === "certainty" &&
        data.reason !== "passed"
      )
        this.counts.uncertainLexical = (this.counts.uncertainLexical ?? 0) + 1;
      if (
        channel === "harakah" &&
        kind === "hypotheses" &&
        data.heard !== data.expected &&
        !data.reliable
      )
        this.counts.rejectedVowelAttempts =
          (this.counts.rejectedVowelAttempts ?? 0) + 1;
      const word = address(data.word);
      if (channel === "harakah" && kind === "unreached-range")
        this.unreached += Number(data.sites);
      if (channel === "harakah" && word) {
        this.expected.add(word);
        if (kind === "hypotheses" || kind === "deferred") {
          const site = word + "/" + data.site;
          if (kind === "hypotheses" && data.located) this.assessed.add(site);
          else this.skipped.add(site);
        } else if (kind === "unassessed-sites" && Array.isArray(data.sites)) {
          for (const i of data.sites) this.skipped.add(word + "/" + i);
        } else if (
          kind === "not-assessed" &&
          typeof data.connected === "string"
        ) {
          [...data.connected].forEach((p, i) => {
            if ("aiu".includes(p)) this.skipped.add(word + "/" + i);
          });
        }
      }
      if (kind === "sdk-emitted") {
        const event = data.event as EngineEvent;
        if (event.type === "position") {
          const expected = address(event.hifdh?.next ?? event.expected),
            observed = address(event.observed[0]?.word);
          if (expected) this.expected.add(expected);
          if (observed) this.observed.add(observed);
        } else if (event.type === "checker" && event.state === "confirmed") {
          this.counts.confirmed = (this.counts.confirmed ?? 0) + 1;
        }
      }
    });
  metadata(data: Data) {
    Object.assign(this.meta, data);
  }
  finish(performanceReport: Data, interruption?: string) {
    if (this.closed) return;
    try {
      this.output.overwrite(
        "recitation.wav",
        floatWavHeader(this.rate || 16000, this.frames),
        0,
      );
      this.document("acoustic-metadata.json", {
        schema: bundleSchema,
        byteOrder: "little",
        tokens: this.tokens ?? [],
        binaryBytes: this.offset,
        raw: "Original ONNX tensors; *_log_probs are natural logarithms; blank is token zero.",
        descriptors:
          "All byte offsets are absolute in acoustic-evidence.bin. Shapes include batch dimensions. Main/intermediate frames 40 ms, timing and auxiliary frames 20 ms. validFrames excludes padded tail.",
        clock:
          "atSample counts supplied WAV frames; inputSamples is the nominal fbank input interval at model sampleRate, including padding/lookahead. replayOffsetMs maps fresh replay clocks to session time.",
        listener:
          "listener.jsonl stores the exact effective production transport used by pushEvidence (including V5 quantization).",
      });
      const stages = Object.fromEntries(
        [...this.stages].map(([name, s]) => {
          const upper = (p: number) => {
            let n = 0;
            for (let i = 0; i < s.bins.length; i++) {
              n += s.bins[i];
              if (n >= Math.ceil(s.n * p))
                return Math.min(s.max, (1.02 ** i - 1) / 100);
            }
            return s.max;
          };
          return [
            name,
            {
              count: s.n,
              mean: s.sum / s.n,
              median: upper(0.5),
              p95: upper(0.95),
              max: s.max,
            },
          ];
        }),
      );
      this.document("performance.json", {
        ...performanceReport,
        wholeSessionMs: stages,
        quantiles:
          "Upper edge of a 2% logarithmic histogram; all individual measurements are in metrics.jsonl.",
      });
      this.document("summary.json", {
        schema: bundleSchema,
        durationMs: this.rate ? (this.frames * 1000) / this.rate : 0,
        sdk: this.meta.sdk,
        model: this.meta.model,
        expectedWords: [...this.expected],
        observedWords: [...this.observed],
        assessedVowelSites: this.assessed.size,
        skippedVowelSites:
          this.unreached +
          [...this.skipped].filter((k) => !this.assessed.has(k)).length,
        unreachedReferenceSites: this.unreached,
        confirmedMistakes: this.counts.confirmed ?? 0,
        rejectedOmissionAttempts: this.counts["omission-rejected"] ?? 0,
        rejectedVowelAttempts: this.counts.rejectedVowelAttempts ?? 0,
        duplicateOrDecidedLexicalCandidates:
          this.counts["candidate-rejected"] ?? 0,
        lexicalCertaintyGateFailures: this.counts.uncertainLexical ?? 0,
        replayAttempts: this.counts.scheduled ?? 0,
        counts: this.counts,
        audio: performanceReport.audio,
        acquisitionMs: performanceReport.acquisitionMs,
        coverageScope:
          "Distinct visited sites and the unvisited declared range. See harakah.jsonl for individual attempts, skips and unreached ranges.",
      });
      this.output.close(); // Flush every payload before marking the bundle complete.
      this.document("session.json", {
        ...this.meta,
        frames: this.frames,
        rate: this.rate || 16000,
        complete: !this.failure,
        diagnosticFailure: this.failure,
        interruption,
      });
    } catch (e) {
      this.failure ??= String(e);
    } finally {
      this.closed = true;
      try {
        this.output.close();
      } catch (e) {
        this.failure ??= String(e);
      }
    }
    return this.failure;
  }
}
