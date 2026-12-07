import { createTilawa, type Tilawa } from "@tilawa/core/react-native";
import type { TilawaSession } from "@tilawa/core";
import { ensureFiles, storage, leaseModel } from "./model-storage";
import type {
  RecitationEngine,
  DeclaredPassage,
  RecitationEvent,
} from "./recitation-engine";
import { translate, supportedError } from "./engine-events";
import { ModelManager } from "./model-manager";
import { downloadSize, type Tier } from "./model-registry";
import { requireOptionalNativeModule } from "expo-modules-core";
import { AppState, Platform } from "react-native";
export const modelManager = new ModelManager(
  async (tier, signal, progress, threads) => {
    if (typeof BigInt64Array === "undefined")
      throw Error("This device lacks the typed arrays required for inference.");
    await ensureFiles(signal, progress, tier);
    const unlock = leaseModel(tier);
    let instance: Tilawa | undefined;
    try {
      progress(downloadSize(tier), "Loading " + tier);
      const before = performance.now();
      const tilawa = (instance = await createTilawa({
        tier,
        models: "v2",
        storage,
        pathOf: storage.pathOf,
        signal,
        threads,
        providers: ["cpu"],
        recordEvidence: false,
      }));
      const loaded = performance.now();
      progress(downloadSize(tier), "Warming " + tier);
      const warm = tilawa.startFreeRecitation();
      try {
        await warm.pushAudio(new Float32Array(9600), 16000);
        await warm.end();
      } finally {
        warm.dispose();
      }
      if (signal.aborted) throw Error("Model preparation cancelled.");
      return {
        model: {
          tilawa,
          async dispose() {
            try {
              await tilawa.dispose();
            } finally {
              unlock();
            }
          },
        },
        timings: {
          initMs: loaded - before,
          warmMs: performance.now() - loaded,
        },
      };
    } catch (error) {
      try {
        await instance?.dispose();
      } finally {
        unlock();
      }
      throw error;
    }
  },
);
AppState.addEventListener("memoryWarning", () => {
  void modelManager.releaseIdle().catch(() => {});
});
if (Platform.OS === "android")
  requireOptionalNativeModule("QuranAudioStream")?.addListener(
    "onMemoryPressure",
    () => {
      void modelManager.releaseIdle().catch(() => {});
    },
  );
export class TilawaEngine implements RecitationEngine {
  bundle?: import("./ai-diagnostic-bundle").DiagnosticBundle;
  private session?: TilawaSession;
  private unsubscribe?: () => void;
  private failed = false;
  private constructor(
    private tilawa: Tilawa,
    private release: (failed?: boolean) => Promise<void>,
  ) {}
  async runtimeIdentity() {
    const { runtimeDevice } = await import("./android-diagnostic-files");
    const { ENGINE_REVISION } = await import("@tilawa/core");
    return {
      ...runtimeDevice(),
      sdk: this.tilawa.capabilities.sdkVersion,
      engineRevision: ENGINE_REVISION,
      capabilities: this.tilawa.capabilities,
      model: this.tilawa.model,
      provider: "cpu",
      threads: modelManager.info?.threads,
    };
  }
  static async prepare(
    signal: AbortSignal,
    progress: (bytes: number, stage: string) => void,
    tier: Tier = "lite",
    threads = 1,
  ) {
    const lease = await modelManager.acquire(tier, signal, progress, threads);
    return new TilawaEngine(lease.model.tilawa, lease.release);
  }
  start(
    passage: DeclaredPassage | undefined,
    notify: (e: RecitationEvent) => void,
    nextWord = false,
    options: import("@tilawa/core").SessionPolicy = {},
  ) {
    if (this.session) throw Error("A session is already active.");
    const policy = nextWord
      ? { ...options, confirm: { after: "next-word" as const } }
      : options;
    const bundle = this.bundle;
    if (bundle) {
      bundle.metadata({
        passage: passage ?? null,
        hint: options.hint ?? null,
        nextWord,
        model: this.tilawa.model,
        capabilities: this.tilawa.capabilities,
        sdk: this.tilawa.capabilities.sdkVersion,
        reference: this.tilawa.capabilities.referenceVersion,
        provider: "cpu",
        threads: modelManager.info?.threads,
      });
      Object.assign(policy, {
        onAcousticWindow: bundle.window,
        onListenerEvidence: bundle.evidence,
        onDiagnostic: bundle.trace,
      });
    }
    this.session = passage
      ? this.tilawa.startMemorization(passage, policy)
      : this.tilawa.startFreeRecitation(policy);
    this.unsubscribe = this.session.subscribe((e) => {
      bundle?.record("events", "app-received", { event: e });
      const translated = translate(e, !!passage);
      if (bundle)
        bundle.record("events", translated ? "translated" : "discarded", {
          type: e.type,
          ...(e.type === "checker" && {
            id: e.id,
            occurrence: e.occurrence ?? 1,
            location: e.location,
            state: e.state,
          }),
          ...(translated?.type === "checker" && { issue: translated.issue }),
          ...(!translated && {
            reason:
              e.type === "checker" && !supportedError(e.errorClass)
                ? "unsupported error class"
                : "unmapped Quran word",
          }),
        });
      if (translated) notify(translated);
    });
  }
  async pushAudio(pcm: Float32Array, rate: number) {
    if (!this.session) throw Error("Session is not active");
    try {
      this.bundle?.pcm(pcm, rate);
      await this.session.pushAudio(pcm, rate);
    } catch (e) {
      this.failed = true;
      throw e;
    }
  }
  async end() {
    try {
      await this.session?.end();
    } catch (e) {
      this.failed = true;
      throw e;
    } finally {
      this.unsubscribe?.();
      this.unsubscribe = undefined;
      this.session?.dispose();
      this.session = undefined;
    }
  }
  async dispose() {
    try {
      this.unsubscribe?.();
      this.session?.dispose();
    } finally {
      this.session = undefined;
      await this.release(this.failed);
    }
  }
}
