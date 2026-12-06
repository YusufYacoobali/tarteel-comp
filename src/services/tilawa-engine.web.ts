import type { RecitationEngine } from "./recitation-engine";
export const modelManager = { info: undefined, async releaseIdle() {} };
export class TilawaEngine {
  static async prepare(
    _signal: AbortSignal,
    _progress: (n: number, label: string) => void,
  ): Promise<RecitationEngine> {
    throw Error("Live recitation is available in the Android and iOS apps.");
  }
}
