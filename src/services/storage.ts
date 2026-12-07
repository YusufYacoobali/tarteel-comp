import type { ThemeName } from "../theme";
import type { PracticeSession, Passage, Issue } from "./recitation-engine";
import { lastWordId, pageCount } from "./quran-repository";
export const initial = {
  version: 1,
  theme: "ivory" as ThemeName,
  page: 1,
  word: 1,
  goal: 15,
  largeText: false,
  autoFollow: true,
  saveAudio: false,
  tier: "lite" as import("./model-registry").Tier,
  visualWarnings: true,
  vibrate: false,
  diagnostics: false,
  aiCapture: false,
  bookmarks: [] as number[],
  revised: {} as Record<string, number>,
};
export type Preferences = typeof initial;
const record = (x: unknown): x is Record<string, unknown> =>
  typeof x === "object" && x !== null && !Array.isArray(x);
const numeric = (n: unknown): n is number =>
  typeof n === "number" && Number.isFinite(n) && n >= 0;
export const validWord = (v: unknown): v is number =>
  numeric(v) && Number.isInteger(v) && v >= 1 && v <= lastWordId;
export function preferences(raw: unknown): Preferences {
  if (!record(raw) || (raw.version !== undefined && raw.version !== 1))
    return { ...initial };
  const p = { ...initial };
  if (raw.theme === "ivory" || raw.theme === "dark" || raw.theme === "white")
    p.theme = raw.theme;
  if (
    numeric(raw.page) &&
    Number.isInteger(raw.page) &&
    raw.page >= 1 &&
    raw.page <= pageCount
  )
    p.page = raw.page;
  if (raw.tier === "full") p.tier = "full";
  if (validWord(raw.word)) p.word = raw.word;
  if (numeric(raw.goal))
    p.goal = Math.max(5, Math.min(60, Math.round(raw.goal / 5) * 5));
  for (const key of [
    "largeText",
    "autoFollow",
    "saveAudio",
    "visualWarnings",
    "vibrate",
    "diagnostics",
    "aiCapture",
  ] as const)
    if (typeof raw[key] === "boolean") p[key] = raw[key];
  if (Array.isArray(raw.bookmarks))
    p.bookmarks = [...new Set(raw.bookmarks.filter(validWord))];
  if (record(raw.revised))
    p.revised = Object.fromEntries(
      Object.entries(raw.revised).filter(
        (e): e is [string, number] => /^\d+:\d+$/.test(e[0]) && numeric(e[1]),
      ),
    );
  return p;
}
const validRange = (p: unknown): p is Passage =>
  record(p) && validWord(p.first) && validWord(p.last) && p.first <= p.last;
const validIssue = (i: unknown): i is Issue =>
  record(i) &&
  typeof i.id === "string" &&
  [
    "wrong_word",
    "omitted_word",
    "added_word",
    "skipped_passage",
    "passage_deviation",
    "short_vowel",
  ].includes(String(i.kind)) &&
  ["confirmed", "resolved", "suspected", "uncertain"].includes(
    String(i.state),
  ) &&
  Array.isArray(i.words) &&
  i.words.length > 0 &&
  i.words.every(validWord) &&
  numeric(i.timeMs);
export function readSession(raw: unknown): PracticeSession | null {
  if (!record(raw) || raw.version !== 1 || !record(raw.session)) return null;
  const s = raw.session;
  if (
    typeof s.id !== "string" ||
    !/^s-[a-z0-9-]+$/.test(s.id) ||
    !numeric(s.date) ||
    !numeric(s.duration) ||
    !numeric(s.audioMs) ||
    !validRange(s.passage) ||
    typeof s.name !== "string" ||
    !["free", "manual", "recording", "memorization"].includes(String(s.mode))
  )
    return null;
  return {
    ...s,
    diagnostics:
      record(s.diagnostics) &&
      record(s.diagnostics.trackingMs) &&
      ["locked", "ambiguous", "lost", "acquiring"].every((k) =>
        numeric(
          (s.diagnostics as { trackingMs: Record<string, unknown> }).trackingMs[
            k
          ],
        ),
      ) &&
      (s.diagnostics.tier === "lite" || s.diagnostics.tier === "full")
        ? s.diagnostics
        : undefined,
    interrupted: typeof s.interrupted === "string" ? s.interrupted : undefined,
    evaluatedMs: numeric(s.evaluatedMs) ? s.evaluatedMs : undefined,
    model: typeof s.model === "string" ? s.model : undefined,
    reference: typeof s.reference === "string" ? s.reference : undefined,
    wasRecorded: s.wasRecorded === true || s.recording === s.id + ".wav",
    recording: s.recording === s.id + ".wav" ? s.recording : undefined,
    ranges: Array.isArray(s.ranges) ? s.ranges.filter(validRange) : [],
    issues: Array.isArray(s.issues) ? s.issues.filter(validIssue) : [],
    hints: Array.isArray(s.hints)
      ? s.hints.filter(
          (h) => record(h) && validWord(h.word) && numeric(h.timeMs),
        )
      : [],
  } as PracticeSession;
}
export function parse(raw: string | null): unknown {
  try {
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
