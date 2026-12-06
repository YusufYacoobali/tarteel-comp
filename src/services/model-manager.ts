import type { Tier } from "./model-registry";
export interface LoadedModel {
  dispose(): Promise<void>;
}
export type ModelTimings = { initMs: number; warmMs: number };
export class ModelManager<T extends LoadedModel> {
  private loaded?: {
    tier: Tier;
    threads: number;
    model: T;
    timings: ModelTimings;
  };
  private busy = false;
  private timer?: ReturnType<typeof setTimeout>;
  private releasing: Promise<void> = Promise.resolve();
  private releaseRequested = false;
  constructor(
    private load: (
      tier: Tier,
      signal: AbortSignal,
      progress: (bytes: number, stage: string) => void,
      threads: number,
    ) => Promise<{ model: T; timings: ModelTimings }>,
    private idleMs = 120000,
  ) {}
  get info() {
    return (
      this.loaded && {
        tier: this.loaded.tier,
        threads: this.loaded.threads,
        ...this.loaded.timings,
      }
    );
  }
  async acquire(
    tier: Tier,
    signal: AbortSignal,
    progress: (bytes: number, stage: string) => void,
    threads = 1,
  ) {
    if (this.busy)
      throw Error("Finish the active AI session before starting another.");
    this.busy = true;
    clearTimeout(this.timer);
    try {
      await this.releasing;
      if (
        this.loaded &&
        (this.loaded.tier !== tier || this.loaded.threads !== threads)
      )
        await this.unload();
      if (signal.aborted) throw Error("Model preparation cancelled.");
      if (!this.loaded)
        this.loaded = {
          tier,
          threads,
          ...(await this.load(tier, signal, progress, threads)),
        };
      if (signal.aborted) throw Error("Model preparation cancelled.");
      const model = this.loaded.model;
      let released = false;
      return {
        model,
        release: async (failed = false) => {
          if (released) return;
          released = true;
          if (failed || this.releaseRequested) await this.unloadAndUnlock();
          else {
            this.busy = false;
            this.timer = setTimeout(() => {
              void this.releaseIdle().catch(() => {});
            }, this.idleMs);
          }
        },
      };
    } catch (error) {
      await this.unloadAndUnlock();
      throw error;
    }
  }
  private unload() {
    const loaded = this.loaded;
    this.loaded = undefined;
    if (loaded) {
      const disposal = loaded.model.dispose();
      this.releasing = disposal.catch(() => {});
      return disposal;
    }
    return this.releasing;
  }
  private async unloadAndUnlock() {
    try {
      await this.unload();
    } finally {
      this.busy = false;
      this.releaseRequested = false;
    }
  }
  async releaseIdle(strict = false) {
    clearTimeout(this.timer);
    if (this.busy) {
      if (strict) throw Error("Finish the active AI session first.");
      this.releaseRequested = true;
      return;
    }
    await this.unload();
  }
}
