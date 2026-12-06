import { createTilawa, type Tilawa } from "@tilawa/core/react-native";
import type { TilawaSession } from "@tilawa/core";
import { ensureFiles, storage, leaseModel } from "./model-storage";
import type {
  RecitationEngine,
  DeclaredPassage,
  RecitationEvent,
} from "./recitation-engine";
import { translate } from "./engine-events";
import { ModelManager } from "./model-manager";
import { downloadSize, type Tier } from "./model-registry";
import { requireOptionalNativeModule } from "expo-modules-core";
import { AppState, Platform } from "react-native";
export const modelManager = new ModelManager(async (tier, signal, progress) => {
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
      threads: 1,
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
      timings: { initMs: loaded - before, warmMs: performance.now() - loaded },
    };
  } catch (error) {
    try {
      await instance?.dispose();
    } finally {
      unlock();
    }
    throw error;
  }
});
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
  private session?: TilawaSession;
  private unsubscribe?: () => void;
  private failed = false;
  private constructor(
    private tilawa: Tilawa,
    private release: (failed?: boolean) => Promise<void>,
  ) {}
  static async prepare(
    signal: AbortSignal,
    progress: (bytes: number, stage: string) => void,
    tier: Tier = "lite",
  ) {
    const lease = await modelManager.acquire(tier, signal, progress);
    return new TilawaEngine(lease.model.tilawa, lease.release);
  }
  start(
    passage: DeclaredPassage | undefined,
    notify: (e: RecitationEvent) => void,
    nextWord = false,
  ) {
    if (this.session) throw Error("A session is already active.");
    this.session = passage
      ? this.tilawa.startMemorization(
          passage,
          nextWord ? { confirm: { after: "next-word" } } : undefined,
        )
      : this.tilawa.startFreeRecitation();
    this.unsubscribe = this.session.subscribe((e) => {
      const translated = translate(e, !!passage);
      if (translated) notify(translated);
    });
  }
  async pushAudio(pcm: Float32Array, rate: number) {
    if (!this.session) throw Error("Session is not active");
    try {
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
