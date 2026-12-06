import { createTilawa, type Tilawa } from "@tilawa/core/react-native";
import type { TilawaSession } from "@tilawa/core";
import { ensureFiles, storage } from "./model-storage";
import type {
  RecitationEngine,
  DeclaredPassage,
  RecitationEvent,
} from "./recitation-engine";
import { translate } from "./engine-events";
export class TilawaEngine implements RecitationEngine {
  private session?: TilawaSession;
  private constructor(private tilawa: Tilawa) {}
  static async prepare(
    signal: AbortSignal,
    progress: (bytes: number, stage: string) => void,
  ) {
    if (typeof BigInt64Array === "undefined")
      throw Error("This device lacks the typed arrays required for inference.");
    await ensureFiles(signal, progress);
    const tilawa = await createTilawa({
      tier: "lite",
      models: "v2",
      storage,
      pathOf: storage.pathOf,
      signal,
      threads: 1,
      recordEvidence: false,
    });
    try {
      const warm = tilawa.startFreeRecitation();
      try {
        await warm.pushAudio(new Float32Array(9600), 16000);
        await warm.end();
      } finally {
        warm.dispose();
      }
      if (signal.aborted) throw Error("Model preparation cancelled.");
      return new TilawaEngine(tilawa);
    } catch (e) {
      await tilawa.dispose();
      throw e;
    }
  }
  start(
    passage: DeclaredPassage | undefined,
    notify: (e: RecitationEvent) => void,
  ) {
    if (this.session) throw Error("A session is already active.");
    this.session = passage
      ? this.tilawa.startMemorization(passage)
      : this.tilawa.startFreeRecitation();
    this.session.subscribe((e) => {
      const translated = translate(e, !!passage);
      if (translated) notify(translated);
    });
  }
  async pushAudio(pcm: Float32Array, rate: number) {
    if (!this.session) throw Error("Session is not active");
    await this.session.pushAudio(pcm, rate);
  }
  async end() {
    await this.session?.end();
  }
  async dispose() {
    this.session?.dispose();
    await this.tilawa.dispose();
  }
}
