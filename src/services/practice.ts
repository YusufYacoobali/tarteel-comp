import { AudioPipeline } from "./audio-pipeline";
import { Diagnostics } from "./diagnostics";
import { updateIssue } from "./engine-events";
import { locate, sdkBoundary, surahs, verses } from "./quran-repository";
import type {
  RecitationEngine,
  Issue,
  Mode,
  PracticeSession,
  Passage,
  RecitationEvent,
} from "./recitation-engine";
import type { RecordingWriter } from "./recordings";
import type { startCapture } from "./audio-capture";
export function asDeclared(p: Passage) {
  const from = sdkBoundary(p.first),
    to = sdkBoundary(p.last, true);
  if (!from || !to || p.first > p.last) return undefined;
  return { from, to };
}
/** Display bounds for each Surah, preserving partial first and last ayahs. */
export function splitSurahs(p: Passage): Passage[] {
  const bounds = asDeclared(p);
  if (!bounds) return [];
  return surahs.slice(bounds.from.surah - 1, bounds.to.surah).map((s) => {
    const [last, count] = verses[s.id + ":" + s.count];
    return {
      first: Math.max(p.first, verses[s.id + ":1"][0]),
      last: Math.min(p.last, last + count - 1),
    };
  });
}
export class Practice {
  readonly id =
    "s-" +
    Date.now().toString(36) +
    "-" +
    Math.random().toString(36).slice(2, 10);
  private parts: Passage[];
  private part = 0;
  get nextPart() {
    return this.parts[this.part + 1];
  }
  private since = Date.now();
  private pipeline?: AudioPipeline;
  readonly diagnostics: Diagnostics;
  private nativeResources?: typeof import("./android-resources").androidResources;
  private resourceTimer?: ReturnType<typeof setInterval>;
  private transition?: Promise<void>;
  private segments: { offset: number; wall: number; monotonic?: number }[] = [];
  get paused() {
    return this.began && !this.capture;
  }

  private engine?: RecitationEngine;
  private writer?: RecordingWriter;
  private capture?: Awaited<ReturnType<typeof startCapture>>;
  private controller = new AbortController();
  private starting?: Promise<void>;
  private closing?: Promise<void>;
  private issues = new Map<string, Issue>();
  private hints: PracticeSession["hints"] = [];
  private ranges: Passage[] = [];
  private model?: string;
  private reference?: string;
  private began = false;
  private reason?: string;
  private journal?: import("./session-journal").SessionJournal;
  private checkpoint?: ReturnType<typeof setInterval>;
  private checkpointBusy = false;

  get metrics() {
    return this.pipeline?.stats();
  }
  markInterrupted(reason: string) {
    this.reason ??= reason;
    this.diagnostics.bundle?.record("metrics", "interruption", {
      reason,
      audio: this.metrics,
    });
  }

  constructor(
    readonly mode: Mode,
    readonly passage: Passage,
    private events: (e: RecitationEvent) => void,
    private interrupt: (reason: string) => void,
    private save: (session: PracticeSession) => Promise<void>,
    private tier: import("./model-registry").Tier = "lite",
    private measure = false,
    segmented = false,
    private displayHint?: number,
    private detailed = false,
  ) {
    this.diagnostics = new Diagnostics(tier, measure || detailed);
    this.parts =
      segmented && mode === "memorization" ? splitSurahs(passage) : [passage];
  }
  get active() {
    return this.began;
  }
  hint(word: number) {
    this.hints.push({
      word,
      timeMs: this.pipeline
        ? Math.round(this.pipeline.stats().capturedMs)
        : Date.now() - this.since,
    });
  }
  private receive = (incoming: RecitationEvent) => {
    const e = incoming;
    this.diagnostics.event(
      e,
      (time) => {
        const anchor = this.segments.findLast((x) => x.offset <= time);
        return anchor ? anchor.wall + time - anchor.offset : undefined;
      },
      (time) => {
        const anchor = this.segments.findLast((x) => x.offset <= time);
        return anchor?.monotonic === undefined
          ? undefined
          : anchor.monotonic + time - anchor.offset;
      },
    );
    if (e.type === "capabilities") {
      this.model = e.model;
      this.reference = e.reference;
    }
    if (e.type === "checker") {
      const issue = updateIssue(this.issues.get(e.issue.id), e.issue);
      this.issues.set(issue.id, issue);
      this.diagnostics.confirmed(issue);
    }
    if (e.type === "position" && e.words.length)
      for (const words of [
        ...(e.acquired ?? []).map((g) => g.words),
        e.words,
      ]) {
        if (!words.length) continue;
        const first = words[0],
          last = words[words.length - 1],
          prev = this.ranges[this.ranges.length - 1];
        if (
          !prev ||
          first < prev.first ||
          (first > prev.last + 1 &&
            !(first === prev.last + 2 && locate(first - 1)?.marker))
        )
          this.ranges.push({ first, last });
        else prev.last = Math.max(last, prev.last);
      }
    this.events(e);
  };
  start(saveAudio: boolean, progress: (n: number, label: string) => void) {
    if (this.closing) return Promise.reject(Error("Session already ended."));
    this.starting ??= this.begin(saveAudio, progress);
    return this.starting;
  }
  private async begin(
    saveAudio: boolean,
    progress: (n: number, label: string) => void,
  ) {
    if (this.mode === "manual") {
      this.began = true;
      return;
    }

    const signal = this.controller.signal;
    const check = () => {
      if (signal.aborted) throw Error("Session cancelled.");
    };
    check();
    if (this.mode !== "recording") {
      const passage =
        this.mode === "memorization" ? asDeclared(this.passage) : undefined;
      if (this.mode === "memorization" && !passage)
        throw Error("Choose an ordered range of spoken Quran words.");
      const { TilawaEngine, modelManager } = await import("./tilawa-engine");
      const prepared = await TilawaEngine.prepare(signal, progress, this.tier);
      this.engine = prepared;
      Object.assign(this.diagnostics.report, {
        loadedTier: modelManager.info?.tier,
        threads: modelManager.info?.threads,
        initMs: modelManager.info?.initMs,
        warmMs: modelManager.info?.warmMs,
      });
      check();
      if (this.measure || this.detailed)
        this.diagnostics.report.runtime = await prepared.runtimeIdentity();
      if (this.detailed) {
        const { createDiagnostic } = await import("./android-diagnostic-files");
        const { ENGINE_REVISION } = await import("@tilawa/core");
        const bundle = createDiagnostic(this.id, {
          source: "microphone",
          mode: this.mode,
          selectedModel: this.tier,
          engineRevision: ENGINE_REVISION,
        });
        this.diagnostics.bundle = bundle;
        this.diagnostics.report.diagnosticId = this.id;
        prepared.bundle = bundle;
      }
      this.engine.start(passage, this.receive, false, {
        audioBacklogMs: () => this.pipeline?.stats().queueMs ?? 0,
        hint: sdkBoundary(this.displayHint ?? this.passage.first) ?? undefined,
        ...((this.measure || this.detailed) && {
          onTiming: this.diagnostics.timing,
        }),
        ...(this.detailed && { onVowelEvidence: this.diagnostics.vowel }),
      });
    }
    const { SessionJournal } = await import("./session-journal");
    this.journal = new SessionJournal(this.id);
    this.since = Date.now();
    await this.journal.write(
      this.summary(undefined, "App closed before the session finished"),
    );
    if (saveAudio || this.mode === "recording") {
      const { RecordingWriter } = await import("./recordings");
      check();
      this.writer = await RecordingWriter.create(this.id);
    }
    this.since = Date.now();
    check();
    if (this.measure || this.detailed) {
      this.nativeResources = (
        await import("./android-resources")
      ).androidResources;
      this.diagnostics.resources(this.nativeResources(), this.metrics);
      this.resourceTimer = setInterval(
        () => this.diagnostics.resources(this.nativeResources!(), this.metrics),
        10000,
      );
    }
    const consume = async (pcm: Float32Array, rate: number) => {
      await this.engine?.pushAudio(pcm, rate);
    };
    this.pipeline = new AudioPipeline(
      consume,
      this.interrupted,
      this.writer ? (pcm, rate) => this.writer!.append(pcm, rate) : undefined,
    );
    if (this.diagnostics.bundle)
      this.pipeline.onDiagnostic = (kind, data) =>
        this.diagnostics.bundle!.record("metrics", kind, data);
    this.diagnostics.startClock();
    await this.openMic();
    this.began = true;
    if (!this.closing)
      this.checkpoint = setInterval(() => {
        if (this.checkpointBusy || this.closing) return;
        this.checkpointBusy = true;
        void this.journal!.write(
          this.summary(undefined, "App closed before the session finished"),
        )
          .catch((e) =>
            this.interrupted(
              "Session recovery checkpoint failed: " + String(e),
            ),
          )
          .finally(() => {
            this.checkpointBusy = false;
          });
      }, 15000);
  }
  private interrupted = (reason: string) => {
    this.markInterrupted(reason);
    this.interrupt(reason);
  };
  private async openMic() {
    const { startCapture } = await import("./audio-capture");
    if (this.controller.signal.aborted) throw Error("Session cancelled.");
    this.capture = await startCapture(
      async () => {},
      this.interrupted,
      undefined,
      this.pipeline,
      (offset, wall, monotonic) =>
        this.segments.push({ offset, wall, monotonic }),
    );
  }
  async pauseOrResume() {
    if (!this.began || this.closing) return;
    if (this.transition) return this.transition;
    this.transition = (async () => {
      if (this.capture) {
        await this.capture.stop();
        this.capture = undefined;
      } else await this.openMic();
    })();
    try {
      await this.transition;
    } catch (e) {
      this.interrupted(String(e));
      throw e;
    } finally {
      this.transition = undefined;
    }
  }
  async nextSurah() {
    if (
      !this.nextPart ||
      !this.began ||
      this.closing ||
      this.transition ||
      !this.engine
    )
      return;
    const next = asDeclared(this.nextPart);
    if (!next) throw Error("The next Surah has no recitable words.");
    this.transition = (async () => {
      await this.capture?.stop();
      this.capture = undefined;
      this.part++;
    })();
    try {
      await this.transition;
    } catch (e) {
      this.interrupted(String(e));
      throw e;
    } finally {
      this.transition = undefined;
    }
  }
  private summary(recording?: string, reason?: string): PracticeSession {
    const first = this.ranges[0]?.first ?? this.passage.first;
    const passage =
      this.mode === "free" && this.ranges.length
        ? { first, last: this.ranges[0].last }
        : this.passage;
    return {
      id: this.id,
      date: this.since,
      duration: Math.round(this.metrics?.capturedMs ?? Date.now() - this.since),
      audioMs: this.writer
        ? Math.round(this.writer.durationMs)
        : Math.round(this.metrics?.capturedMs ?? 0),
      evaluatedMs: this.engine
        ? Math.round(this.metrics?.processedMs ?? 0)
        : undefined,
      diagnostics: this.engine
        ? this.diagnostics.snapshot(this.metrics)
        : undefined,
      interrupted: reason,
      mode: this.mode,
      name: "Recitation · " + locate(first)!.verse,
      recording,
      wasRecorded: !!recording,
      passage,
      ranges: this.ranges,
      issues: [...this.issues.values()].filter(
        (i) => i.state === "confirmed" || i.state === "resolved",
      ),
      hints: this.hints,
      model: this.model,
      reference: this.reference,
    };
  }
  finish() {
    if (this.closing) return this.closing;
    this.controller.abort();
    clearInterval(this.checkpoint);
    this.closing = this.drain();
    return this.closing;
  }
  private async drain() {
    await this.starting?.catch(() => {});
    await this.transition?.catch(() => {});
    let failure: unknown;
    try {
      try {
        await this.capture?.stop();
      } catch (e) {
        failure = e;
      }
      let recording: string | undefined;
      let retryRecording = false;
      try {
        recording = await this.writer?.finish();
      } catch (error) {
        failure ??= error;
        const { restoreRecording } = await import("./recordings");
        try {
          recording = (await restoreRecording(this.id))?.name;
        } catch {
          retryRecording = true;
        }
      }
      try {
        await this.engine?.end();
      } catch (e) {
        failure ??= e;
      }
      if (this.nativeResources)
        this.diagnostics.resources(this.nativeResources(), this.metrics);
      if (this.began) {
        const result = this.summary(
          recording,
          this.reason ?? (failure ? String(failure) : undefined),
        );
        // Keep a complete durable fallback until the Activity record has been committed.
        await this.journal?.write(result).catch(() => {});
        await this.save(result);
        if (this.diagnostics.bundle) {
          for (const issue of result.issues)
            this.diagnostics.bundle.record("events", "history-saved", {
              issue,
            });
        }
        if (!retryRecording) await this.journal?.clear();
      } else await this.journal?.clear();
    } finally {
      if (this.diagnostics.bundle) {
        const error = this.diagnostics.bundle.finish(
          this.diagnostics.snapshot(this.metrics),
          this.reason ?? (failure ? String(failure) : undefined),
        );
        if (error) this.diagnostics.report.diagnosticFailure = error;
      }
      clearInterval(this.resourceTimer);
      await this.engine?.dispose();
    }
    if (failure) throw failure;
  }
}
