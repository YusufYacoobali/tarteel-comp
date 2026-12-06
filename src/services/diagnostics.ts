import type { AudioPipeline } from "./audio-pipeline";
import type { RecitationEvent, Issue } from "./recitation-engine";
import type { Tier } from "./model-registry";
export type Metrics = ReturnType<AudioPipeline["stats"]>;
type State = "acquiring" | "locked" | "ambiguous" | "lost";
export type Resources = {
  pssBytes: number;
  processCpuMs: number;
  batteryPercent: number | null;
  thermalStatus: number | null;
};
export type DiagnosticsReport = {
  tier: Tier;
  loadedTier?: Tier;
  sdk?: string;
  model?: string;
  reference?: string;
  provider?: string;
  initMs?: number;
  warmMs?: number;
  audio?: Metrics;
  samples?: {
    elapsedMs: number;
    capturedMs?: number;
    queueMs?: number;
    tracking: State | null;
    word: number | null;
    resources: Resources | null;
  }[];
  checkerEvents?: Issue[];
  tracking: State | null;
  trackingMs: Record<State, number>;
  lastWord: number | null;
  highlightEventDelayMs: number | null;
  confirmedWarningDelayMs: number | null;
  before: Resources | null;
  after: Resources | null;
  peakPssBytes: number | null;
  cpuPercentOfOneCore: number | null;
};
export class Diagnostics {
  private time = 0;
  private initialWall = Date.now();
  private sampleStart = 0;
  private current: State = "acquiring";
  private totals = { acquiring: 0, locked: 0, ambiguous: 0, lost: 0 };
  readonly report: DiagnosticsReport;
  constructor(
    tier: Tier,
    private trace = false,
  ) {
    this.report = {
      tier,
      ...(trace && { samples: [], checkerEvents: [] }),
      tracking: null,
      trackingMs: { ...this.totals },
      lastWord: null,
      highlightEventDelayMs: null,
      confirmedWarningDelayMs: null,
      before: null,
      after: null,
      peakPssBytes: null,
      cpuPercentOfOneCore: null,
    };
  }
  resources(sample: Resources | null, audio?: Metrics) {
    const series = this.report.samples;
    const elapsedMs = Math.max(0, Date.now() - this.initialWall);
    const last = series?.at(-1);
    if (series && (!last || elapsedMs - last.elapsedMs >= 9500)) {
      if (series.length === 360) series.shift();
      series.push({
        elapsedMs,
        capturedMs: audio?.capturedMs,
        queueMs: audio?.queueMs,
        tracking: this.report.tracking,
        word: this.report.lastWord,
        resources: sample,
      });
    }
    if (!sample) return;
    this.report.before ??= sample;
    if (!this.sampleStart) this.sampleStart = Date.now();
    this.report.after = sample;
    this.report.peakPssBytes = Math.max(
      this.report.peakPssBytes ?? 0,
      sample.pssBytes,
    );
    const elapsed = Date.now() - this.sampleStart;
    this.report.cpuPercentOfOneCore =
      elapsed > 0
        ? ((sample.processCpuMs - this.report.before.processCpuMs) * 100) /
          elapsed
        : null;
  }
  startClock() {
    this.initialWall = Date.now();
  }
  event(e: RecitationEvent, wallFor?: (time: number) => number | undefined) {
    if (e.type === "capabilities") {
      Object.assign(this.report, {
        model: e.model,
        reference: e.reference,
        sdk: e.sdk,
        provider:
          e.backend === "onnxruntime-react-native"
            ? "ONNX Runtime CPU"
            : e.backend,
      });
      return;
    }
    if (e.type !== "position") return;
    const p = e.evidence;
    this.totals[this.current] += Math.max(0, p.timeMs - this.time);
    this.time = Math.max(this.time, p.timeMs);
    this.current = p.hold || p.spanHold ? "ambiguous" : p.state;
    this.report.tracking = this.current;
    if (e.words.length) {
      this.report.lastWord = e.words.at(-1)!;
      const wall = wallFor?.(p.timeMs);
      this.report.highlightEventDelayMs =
        wall === undefined ? null : Math.max(0, Date.now() - wall);
    }
  }
  confirmed(issue: Issue) {
    if (this.trace) {
      const events = this.report.checkerEvents!;
      if (events.length === 512) events.shift();
      events.push({ ...issue });
    }
    if (issue.state === "confirmed")
      this.report.confirmedWarningDelayMs =
        (issue.decisionMs ?? issue.timeMs) - issue.timeMs;
  }
  snapshot(audio?: Metrics): DiagnosticsReport {
    const times = { ...this.totals };
    if (this.report.tracking)
      times[this.current] += Math.max(
        0,
        (audio?.processedMs ?? this.time) - this.time,
      );
    return { ...this.report, audio, trackingMs: times };
  }
  get elapsedMs() {
    return Date.now() - this.initialWall;
  }
}
