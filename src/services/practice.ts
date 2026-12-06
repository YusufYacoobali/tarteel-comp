import { updateIssue } from "./engine-events";
import { locate, verses } from "./quran-repository";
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
  const a = locate(p.first),
    b = locate(p.last);
  if (!a || !b || p.first > p.last) return undefined;
  const [surah, fromAyah] = a.verse.split(":").map(Number),
    [endSurah, toAyah] = b.verse.split(":").map(Number);
  if (
    surah !== endSurah ||
    a.position !== 1 ||
    b.position !== verses[b.verse][1]
  )
    return undefined;
  return { surah, fromAyah, toAyah };
}
export class Practice {
  readonly id =
    "s-" +
    Date.now().toString(36) +
    "-" +
    Math.random().toString(36).slice(2, 10);
  private since = Date.now();
  private framesMs = 0;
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
  constructor(
    readonly mode: Mode,
    readonly passage: Passage,
    private events: (e: RecitationEvent) => void,
    private interrupt: (reason: string) => void,
    private save: (session: PracticeSession) => Promise<void>,
  ) {}
  get active() {
    return this.began;
  }
  hint(word: number) {
    this.hints.push({
      word,
      timeMs: this.capture
        ? Math.round(this.framesMs)
        : Date.now() - this.since,
    });
  }
  private receive = (e: RecitationEvent) => {
    if (e.type === "capabilities") {
      this.model = e.model;
      this.reference = e.reference;
    }
    if (e.type === "checker") {
      const issue = updateIssue(this.issues.get(e.issue.id), e.issue);
      this.issues.set(issue.id, issue);
    }
    if (e.type === "position" && e.words.length) {
      const first = e.words[0],
        last = e.words[e.words.length - 1],
        prev = this.ranges[this.ranges.length - 1];
      if (!prev || first < prev.first || first > prev.last + 2)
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
    const { checkMicrophone, startCapture } = await import("./audio-capture");
    const signal = this.controller.signal;
    const check = () => {
      if (signal.aborted) throw Error("Session cancelled.");
    };
    await checkMicrophone();
    check();
    if (this.mode !== "recording") {
      const passage =
        this.mode === "memorization" ? asDeclared(this.passage) : undefined;
      if (this.mode === "memorization" && !passage)
        throw Error("AI practice requires whole ayahs within one Surah.");
      const { TilawaEngine } = await import("./tilawa-engine");
      this.engine = await TilawaEngine.prepare(signal, progress);
      check();
      this.engine.start(passage, this.receive);
    }
    if (saveAudio || this.mode === "recording") {
      const { RecordingWriter } = await import("./recordings");
      check();
      this.writer = await RecordingWriter.create(this.id);
    }
    this.since = Date.now();
    check();
    this.capture = await startCapture(async (pcm, rate) => {
      if (this.writer) await this.writer.append(pcm, rate);
      this.framesMs += (pcm.length / rate) * 1000;
      await this.engine?.pushAudio(pcm, rate);
    }, this.interrupt);
    this.began = true;
  }
  finish() {
    if (this.closing) return this.closing;
    this.controller.abort();
    this.closing = this.drain();
    return this.closing;
  }
  private async drain() {
    await this.starting?.catch(() => {});
    let failure: unknown;
    try {
      try {
        await this.capture?.stop();
      } catch (e) {
        failure = e;
      }
      try {
        await this.engine?.end();
      } catch (e) {
        failure ??= e;
      }
      let recording: string | undefined;
      try {
        recording = await this.writer?.finish();
      } catch (error) {
        failure ??= error;
      }
      if (this.began) {
        const first = this.ranges[0]?.first ?? this.passage.first;
        const passage =
          this.mode === "free" && this.ranges.length
            ? { first, last: this.ranges[0].last }
            : this.passage;
        await this.save({
          id: this.id,
          date: this.since,
          duration: Date.now() - this.since,
          audioMs: Math.round(this.framesMs),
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
        });
      }
    } finally {
      await this.engine?.dispose();
    }
    if (failure) throw failure;
  }
}
