import type { PracticeSession } from "./recitation-engine";
export const modeLabel = {
  manual: "Manual practice",
  memorization: "Memorisation",
  free: "Free recitation",
  recording: "Recording",
} as const;
import { locate } from "./quran-repository";
export function duration(ms: number) {
  const sec = Math.floor(ms / 1000);
  return Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0");
}
export function passageName(first: number, last: number) {
  const a = locate(first)?.verse ?? "",
    b = locate(last)?.verse ?? "";
  return a === b ? a : a + " – " + b;
}
export function statistics(sessions: PracticeSession[], date = new Date()) {
  const day = (n: number) => new Date(n).toDateString();
  const recorded = sessions.filter(
    (s) => (s.wasRecorded || s.recording) && s.audioMs > 0,
  );
  const today = recorded
    .filter((s) => day(s.date) === date.toDateString())
    .reduce((n, s) => n + s.audioMs, 0);
  const dates = new Set(
    sessions.filter((s) => s.duration > 0).map((s) => day(s.date)),
  );
  const cursor = new Date(date);
  if (!dates.has(cursor.toDateString())) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  while (dates.has(cursor.toDateString())) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return { today, streak };
}
export function revisionItems(
  sessions: PracticeSession[],
  revised: Record<string, number>,
) {
  const items = new Map<
    string,
    {
      verse: string;
      id: number;
      count: number;
      session: string;
      date: number;
      timeMs: number;
    }
  >();
  for (const s of sessions) {
    if (s.mode !== "memorization") continue;
    for (const issue of s.issues) {
      if (issue.state !== "confirmed") continue;
      const id = issue.words[0],
        verse = locate(id)?.verse;
      if (!verse || s.date <= (revised[verse] ?? 0)) continue;
      const old = items.get(verse);
      items.set(verse, {
        verse,
        id,
        count: (old?.count ?? 0) + 1,
        ...(old && old.date >= s.date
          ? { session: old.session, date: old.date, timeMs: old.timeMs }
          : { session: s.id, date: s.date, timeMs: issue.timeMs }),
      });
    }
  }
  return [...items.values()].sort(
    (a, b) => b.count - a.count || b.date - a.date,
  );
}
