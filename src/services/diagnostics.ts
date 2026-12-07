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
  threads?: number;
  firstLockAudioMs?: number;
  acquisitionMs?: number;
  hifdh?: import("@tilawa/core").HifdhPosition;
  stageMs?: Record<
    string,
    { count: number; total: number; max: number; median?: number; p95?: number }
  >;
  renderCommitMs?: number;
  evidenceToRenderCommitMs?: number;
  deviations?: number;
  vowelWarnings?: number;
  vowelAttemptCounts?: Record<string, number>;
  vowelEvidence?: import("@tilawa/core").VowelEvidence[];
  sdk?: string;
  runtime?: Record<string, unknown>;
  diagnosticId?: string;
  diagnosticFailure?: string;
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
  bundle?: import("./ai-diagnostic-bundle").DiagnosticBundle;
  private time = 0;
  private pendingRender?: {
    word: number;
    received: number;
    captureAge: number | null;
  };
  private recent = new Map<string, number[]>();
  timing = (s: { stage: string; ms: number }) => {
    this.bundle?.record("metrics", "timing", s);
    const records = (this.report.stageMs ??= {});
    const r = (records[s.stage] ??= { count: 0, total: 0, max: 0 });
    const values = this.recent.get(s.stage) ?? [];
    this.recent.set(s.stage, values);
    values[r.count % 256] = s.ms;
    r.count++;
    r.total += s.ms;
    r.max = Math.max(r.max, s.ms);
  };
  vowel = (s: import("@tilawa/core").VowelEvidence) => {
    this.bundle?.record("harakah", "assessment", { sample: s });
    const counts = (this.report.vowelAttemptCounts ??= {});
    const outcome = s.coverage ?? s.result;
    counts[outcome] = (counts[outcome] ?? 0) + 1;
    const recent = (this.report.vowelEvidence ??= []);
    if (recent.length === 256) recent.shift();
    recent.push(s);
  };
  committed(word: number) {
    const event = this.pendingRender;
    if (!event || event.word !== word) return;
    this.report.renderCommitMs = performance.now() - event.received;
    if (event.captureAge !== null)
      this.report.evidenceToRenderCommitMs =
        event.captureAge + this.report.renderCommitMs;
    this.timing({
      stage: "eventToReaderCommit",
      ms: this.report.renderCommitMs,
    });
    if (event.captureAge !== null)
      this.timing({
        stage: "evidenceToReaderCommit",
        ms: event.captureAge + this.report.renderCommitMs,
      });
    this.pendingRender = undefined;
  }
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
    this.bundle?.record("metrics", "resources", { sample, audio });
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
  event(
    e: RecitationEvent,
    wallFor?: (time: number) => number | undefined,
    monoFor?: (time: number) => number | undefined,
  ) {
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
    if (p.hifdh) this.report.hifdh = p.hifdh;
    this.totals[this.current] += Math.max(0, p.timeMs - this.time);
    this.time = Math.max(this.time, p.timeMs);
    this.current = p.hold || p.spanHold ? "ambiguous" : p.state;
    this.report.tracking = this.current;
    if (e.words.length) {
      this.report.firstLockAudioMs ??= p.timeMs;
      this.report.lastWord = e.words.at(-1)!;
      const wall = wallFor?.(p.timeMs);
      const mono = monoFor?.(p.timeMs);
      this.report.highlightEventDelayMs =
        mono !== undefined
          ? Math.max(0, performance.now() - mono)
          : wall === undefined
            ? null
            : Math.max(0, Date.now() - wall);
      this.pendingRender = {
        word: this.report.lastWord,
        received: performance.now(),
        captureAge: this.report.highlightEventDelayMs,
      };
    }
  }
  confirmed(issue: Issue) {
    if (issue.state === "confirmed") {
      if (issue.kind === "passage_deviation")
        this.report.deviations = (this.report.deviations ?? 0) + 1;
      if (issue.kind === "short_vowel")
        this.report.vowelWarnings = (this.report.vowelWarnings ?? 0) + 1;
    }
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
    for (const [stage, samples] of this.recent) {
      const sorted = samples.slice().sort((a, b) => a - b),
        record = this.report.stageMs![stage];
      record.median = sorted[Math.ceil(sorted.length * 0.5) - 1];
      record.p95 = sorted[Math.ceil(sorted.length * 0.95) - 1];
    }
    const times = { ...this.totals };
    if (this.report.tracking)
      times[this.current] += Math.max(
        0,
        (audio?.processedMs ?? this.time) - this.time,
      );
    const acquisitionMs =
      this.report.firstLockAudioMs !== undefined &&
      audio?.firstAudibleMs !== undefined
        ? Math.max(0, this.report.firstLockAudioMs - audio.firstAudibleMs)
        : undefined;
    return { ...this.report, acquisitionMs, audio, trackingMs: times };
  }
  get elapsedMs() {
    return Date.now() - this.initialWall;
  }
}
