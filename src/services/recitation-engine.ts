export type Mode = "free" | "memorization" | "manual" | "recording";
export type Passage = { first: number; last: number };
export type DeclaredPassage = import("@tilawa/core").MemorizationPassage;
export type MistakeClass =
  | "wrong_word"
  | "omitted_word"
  | "added_word"
  | "skipped_passage";
export type Issue = {
  id: string;
  kind: MistakeClass;
  state: "suspected" | "confirmed" | "resolved" | "uncertain";
  words: number[];
  /** First checker evidence on the captured audio timeline. */
  timeMs: number;
  decisionMs?: number;
};
export type Tracking =
  | "Finding your place"
  | "Listening"
  | "Following recitation"
  | "Tracking uncertain"
  | "Recitation stopped";
export type RecitationEvent =
  | {
      type: "position";
      status: Tracking;
      words: number[];
      evidence: import("@tilawa/core").PositionEvent;
    }
  | { type: "checker"; issue: Issue }
  | {
      type: "capabilities";
      model: string;
      reference: string;
      supported: string[];
      sdk?: string;
      backend?: string;
    };
export interface RecitationEngine {
  start(
    passage: DeclaredPassage | undefined,
    onEvent: (event: RecitationEvent) => void,
  ): void;
  pushAudio(pcm: Float32Array, rate: number): Promise<void>;
  end(): Promise<void>;
  dispose(): Promise<void>;
}
export type PracticeSession = {
  id: string;
  date: number;
  duration: number;
  audioMs: number;
  name: string;
  mode: Mode;
  passage: Passage;
  ranges: Passage[];
  issues: Issue[];
  hints: { word: number; timeMs: number }[];
  model?: string;
  reference?: string;
  recording?: string;
  wasRecorded?: boolean;
  interrupted?: string;
  evaluatedMs?: number;
  diagnostics?: import("./diagnostics").DiagnosticsReport;
};
