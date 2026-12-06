export type Mode = "free" | "memorization" | "manual" | "recording";
export type Passage = { first: number; last: number };
export type DeclaredPassage = import("@tilawa/core").MemorizationPassage;
export type MistakeClass =
  | "wrong_word"
  | "omitted_word"
  | "added_word"
  | "skipped_passage"
  | "passage_deviation"
  | "short_vowel";
export type Issue = {
  id: string;
  kind: MistakeClass;
  state: "suspected" | "confirmed" | "resolved" | "uncertain";
  words: number[];
  /** First checker evidence on the captured audio timeline. */
  timeMs: number;
  decisionMs?: number;
  vowelSite?: number;
  pronunciationSource?: "whole_word_ctc" | "local_replay";
  decisionMargin?: number;
  expected?: string;
  observed?: string;
  heardAt?: import("@tilawa/core").WordRef;
  evidenceIntervalMs?: [number, number];
};
export type Tracking =
  | "Finding your place"
  | "Listening"
  | "Following recitation"
  | "Return to the expected passage"
  | "Tracking uncertain"
  | "Recitation stopped";
export type RecitationEvent =
  | {
      type: "position";
      status: Tracking;
      provisionalWords?: number[];
      acquired?: { source: import("@tilawa/core").WordRef; words: number[] }[];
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
    nextWord?: boolean,
    policy?: import("@tilawa/core").SessionPolicy,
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

const vowelNames: Record<string, string> = {
  a: "Fatha (◌َ)",
  i: "Kasra (◌ِ)",
  u: "Damma (◌ُ)",
  "": "no short vowel",
};
export function issueLabel(issue: Issue) {
  if (issue.kind === "passage_deviation")
    return "Incorrect passage continuation";
  if (issue.kind === "short_vowel") {
    const a = vowelNames[issue.expected ?? "?"],
      b = vowelNames[issue.observed ?? "?"];
    return a && b
      ? "Incorrect vowel — expected " + a + ", heard " + b
      : "Incorrect short vowel";
  }
  return issue.kind.replaceAll("_", " ");
}
