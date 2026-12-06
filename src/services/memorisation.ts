import { locate, verses } from "./quran-repository";
import type { Issue, RecitationEvent } from "./recitation-engine";
// IDs are partitioned into 128-word blocks. Updating one word copies one small block.
export type WordSet = ReadonlyMap<number, Uint32Array>;
function add(set: WordSet, ids: readonly number[]): WordSet {
  let next: Map<number, Uint32Array> | undefined;
  for (const id of ids) {
    const block = id >>> 7,
      index = (id >>> 5) & 3,
      bit = 1 << (id & 31),
      before = (next ?? set).get(block);
    if (before && before[index] & bit) continue;
    next ??= new Map(set);
    const bits = before?.slice() ?? new Uint32Array(4);
    bits[index] |= bit;
    next.set(block, bits);
  }
  return next ?? set;
}
export function has(set: WordSet, id: number) {
  return !!((set.get(id >>> 7)?.[(id >>> 5) & 3] ?? 0) & (1 << (id & 31)));
}
export const emptyMemory = () => ({
  heard: new Map() as WordSet,
  manual: new Map() as WordSet,
  parts: new Set<string>(),
  issues: new Map<string, Issue>(),
});
export type Memory = ReturnType<typeof emptyMemory>;
export function hintWords(s: Memory, ids: number[]): Memory {
  return { ...s, manual: add(s.manual, ids) };
}
export function remember(s: Memory, event: RecitationEvent): Memory {
  if (event.type === "checker") {
    if (s.issues.get(event.issue.id)?.state === event.issue.state) return s;
    const issues = new Map(s.issues);
    issues.set(event.issue.id, event.issue);
    return { ...s, issues };
  }
  if (
    event.type !== "position" ||
    event.evidence.hifdh?.accepted === false ||
    !event.words.length
  )
    return s;
  let parts = s.parts;
  const observed = event.evidence.observed[0]?.word;
  const groups = [
    ...(event.acquired ?? []),
    { source: observed, words: event.words },
  ];
  const ids = groups.flatMap((group) =>
    group.words.filter((id) => {
      const w = locate(id)!;
      const mapping = verses[w.verse][3];
      if (!mapping) return true;
      const required = mapping.flatMap((positions, i) =>
        positions.includes(w.position) ? [i + 1] : [],
      );
      if (required.length < 2) return true;
      if (!group.source) return false;
      const key = w.verse + ":" + group.source.word;
      if (!parts.has(key)) {
        parts = new Set(parts);
        parts.add(key);
      }
      return required.every((n) => parts.has(w.verse + ":" + n));
    }),
  );
  const heard = add(s.heard, ids);
  return heard === s.heard && parts === s.parts ? s : { ...s, heard, parts };
}
export function visible(
  s: Pick<Memory, "heard" | "manual">,
  id: number,
  issue?: Issue,
) {
  return (
    has(s.manual, id) ||
    (has(s.heard, id) &&
      !(issue && issue.state === "confirmed" && issue.kind !== "added_word"))
  );
}
