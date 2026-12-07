import { File, FileMode } from "expo-file-system";
import { AudioPipeline } from "./audio-pipeline";
import { modelManager, TilawaEngine } from "./tilawa-engine";
import { Diagnostics } from "./diagnostics";
import { androidResources } from "./android-resources";
import { remember, emptyMemory } from "./memorisation";
import { updateIssue } from "./engine-events";
import type { Tier } from "./model-registry";
import type { DeclaredPassage, Issue } from "./recitation-engine";
import { openWav } from "./wav-reader";
export async function runWav(
  file: File,
  tier: Tier,
  passage: DeclaredPassage | undefined,
  paced: boolean,
  signal: AbortSignal,
  progress: (text: string) => void,
  nextWord = false,
  live?: (data: import("./diagnostics").DiagnosticsReport) => void,
  threads = 1,
  inspectVowels = false,
  detailed = false,
) {
  const h = file.open(FileMode.ReadOnly);
  let engine: TilawaEngine | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  const d = new Diagnostics(tier, true),
    issues = new Map<string, Issue>(),
    events: Issue[] = [];
  let memory = emptyMemory(),
    totalEvents = 0,
    start = 0,
    elapsedMs = 0;
  d.resources(androidResources());
  try {
    const wav = await openWav(h);
    const sha256 = await file.digest("SHA-256");
    engine = await TilawaEngine.prepare(
      signal,
      (n, stage) => progress(stage + " · " + (n / 1e6).toFixed(1) + " MB"),
      tier,
      threads,
    );
    d.report.runtime = await engine.runtimeIdentity();
    d.report.loadedTier = modelManager.info?.tier;
    Object.assign(d.report, modelManager.info);
    if (detailed) {
      const { createDiagnostic } = await import("./android-diagnostic-files");
      const { ENGINE_REVISION } = await import("@tilawa/core");
      const id = "wav-" + Date.now().toString(36) + "-" + tier;
      d.bundle = createDiagnostic(id, {
        source: "wav",
        selectedModel: tier,
        engineRevision: ENGINE_REVISION,
        originalFileSha256: sha256,
      });
      engine.bundle = d.bundle;
      d.report.diagnosticId = id;
    }
    engine.start(
      passage,
      (e) => {
        d.event(e, paced ? (ms) => start + ms : undefined);
        memory = remember(memory, e);
        if (e.type === "checker") {
          const issue = updateIssue(issues.get(e.issue.id), e.issue);
          issues.set(issue.id, issue);
          d.confirmed(issue);
          totalEvents++;
          if (events.length < 5000) events.push(issue);
        }
      },
      nextWord,
      {
        audioBacklogMs: () => queue.stats().queueMs,
        onTiming: d.timing,
        ...((inspectVowels || detailed) && { onVowelEvidence: d.vowel }),
      },
    );
    let failure: string | undefined;
    const queue = new AudioPipeline(
      (pcm, rate) => engine!.pushAudio(pcm, rate),
      (m) => {
        failure = m;
      },
    );
    if (d.bundle)
      queue.onDiagnostic = (kind, data) =>
        d.bundle!.record("metrics", kind, data);
    start = Date.now();
    d.startClock();
    timer = setInterval(() => {
      const m = queue.stats();
      live?.(d.snapshot(m));
      d.resources(androidResources(), m);
      progress(
        tier +
          " · " +
          Math.floor(m.processedMs / 1000) +
          " / " +
          Math.ceil(wav.frames / wav.rate) +
          " s · queue " +
          Math.round(m.queueMs) +
          " ms · " +
          (d.report.tracking ?? "acquiring"),
      );
    }, 1000);
    try {
      let offset = 0;
      while (!signal.aborted && !failure) {
        const pcm = await wav.read();
        if (!pcm) break;
        const wall = start + (offset * 1000) / wav.rate;
        if (paced) {
          const delay = wall - Date.now();
          if (delay > 0)
            await new Promise((resolve) => setTimeout(resolve, delay));
        }
        if (signal.aborted) break;
        if (!queue.accept(pcm, wav.rate, offset, paced ? wall : Date.now()))
          break;
        offset += pcm.length;
        if (!paced) await queue.drain();
      }
    } catch (e) {
      failure ??= String(e);
    }
    try {
      await queue.drain();
    } catch (e) {
      failure ??= String(e);
    }
    try {
      await engine.end();
    } catch (e) {
      failure ??= String(e);
    }
    if (signal.aborted) failure ??= "File test cancelled.";
    elapsedMs = Date.now() - start;
    d.resources(androidResources());
    if (d.bundle)
      d.report.diagnosticFailure = d.bundle.finish(
        d.snapshot(queue.stats()),
        failure,
      );
    return {
      interrupted: failure,
      sha256,
      passage,
      pace: paced ? "real time" : "unpaced",
      policy: nextWord ? "next-word" : "default",
      elapsedMs,
      finalWord: d.report.lastWord,
      issues: [...issues.values()],
      checkerEvents: events,
      totalCheckerEvents: totalEvents,
      followedWords: [...memory.heard.values()].reduce(
        (sum, bits) =>
          sum +
          bits.reduce((n, v) => {
            while (v) {
              v &= v - 1;
              n++;
            }
            return n;
          }, 0),
        0,
      ),
      metrics: d.snapshot(queue.stats()),
    };
  } finally {
    d.bundle?.finish(d.snapshot(), "File test interrupted before completion");
    clearInterval(timer);
    h.close();
    await engine?.dispose();
  }
}
