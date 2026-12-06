import { chunks } from "../data/page-chunks";
import type { MushafLine, MushafPage, Word } from "../data/mushaf-parser";
interface Surah {
  id: number;
  name: string;
  arabic: string;
  count: number;
  page: number;
}
interface Juz {
  id: number;
  verse: string;
  page: number;
}
type VerseEntry = [
  first: number,
  count: number,
  refCount: number,
  mapping?: number[][],
];
interface Navigation {
  surahs: Surah[];
  juz: Juz[];
  verses: Record<string, VerseEntry>;
  ends: [number, number, number][];
}
const nav: Navigation = require("../data/generated/navigation.json");
export const { surahs, juz, verses } = nav;
const order = Object.keys(verses);
export const pageCount = 847;
export const lastWordId = 83668;
function firstIndexAtLeast(
  length: number,
  value: number,
  at: (i: number) => number,
) {
  let lo = 0,
    hi = length;
  while (lo < hi) {
    const middle = (lo + hi) >>> 1;
    if (at(middle) < value) lo = middle + 1;
    else hi = middle;
  }
  return lo;
}
export function locate(id: number) {
  if (!Number.isInteger(id) || id < 1 || id > lastWordId) return null;
  const [, page, line] =
    nav.ends[firstIndexAtLeast(nav.ends.length, id, (i) => nav.ends[i][0])];
  const index = firstIndexAtLeast(order.length, id, (i) => {
    const [start, count] = verses[order[i]];
    return start + count;
  });
  const verse = order[index],
    [first, count] = verses[verse];
  const position = id - first + 1;
  return {
    page,
    line,
    verse,
    position,
    key: verse + ":" + position,
    marker: position > count,
    id,
  };
}
export function mapReference(
  ref: { surah: number; ayah: number; word: number } | null | undefined,
) {
  if (!ref) return [];
  const entry = verses[ref.surah + ":" + ref.ayah];
  if (
    !entry ||
    !Number.isInteger(ref.word) ||
    ref.word < 1 ||
    ref.word > entry[2]
  )
    return [];
  return (entry[3] ? (entry[3][ref.word - 1] ?? []) : [ref.word]).map(
    (n) => entry[0] + n - 1,
  );
}
export function versePage(verse: string) {
  return locate(verses[verse]?.[0])?.page;
}
export function adjoiningWord(id: number, direction: 1 | -1) {
  let next = locate(id + direction);
  if (next?.marker) next = locate(next.id + direction);
  return next;
}
type Row =
  | ["ayah", number, boolean, number, string[], number]
  | ["surah_name" | "basmallah", number, boolean, number | null];
const cache = new Map<number, MushafPage>();
export function readPage(page: number): MushafPage {
  if (!Number.isInteger(page) || page < 1 || page > pageCount)
    throw Error("Invalid Mushaf page");
  let result = cache.get(page);
  if (result) return result;
  const raw: Row[] = chunks[Math.floor((page - 1) / 20)]()[(page - 1) % 20];
  const lines: MushafLine[] = raw.map((row) => {
    const [type, number, centered] = row;
    if (row[0] !== "ayah")
      return {
        type,
        number,
        centered,
        surah: row[3] ?? undefined,
        words: [],
        width: 0,
      };
    const words: Word[] = row[4].map((text, i) => ({
      ...locate(row[3] + i)!,
      text,
    }));
    return { type, number, centered, words, width: row[5] };
  });
  result = {
    number: page,
    lines,
    verses: [
      ...new Set(lines.flatMap((line) => line.words.map((word) => word.verse))),
    ],
  };
  if (cache.size >= 7) cache.delete(cache.keys().next().value!);
  cache.set(page, result);
  return result;
}
export function pageWords(page: number) {
  return readPage(page)
    .lines.flatMap((l) => l.words)
    .filter((w) => !w.marker);
}
export function pageRange(page: number) {
  const words = pageWords(page);
  return { first: words[0].id, last: words[words.length - 1].id };
}
export function juzAt(id: number) {
  return (
    juz[
      firstIndexAtLeast(juz.length, id + 1, (i) => verses[juz[i].verse][0]) - 1
    ] ?? juz[0]
  );
}
export const basmala = readPage(1)
  .lines.flatMap((l) => l.words)
  .filter((w) => w.verse === "1:1" && !w.marker)
  .map((w) => w.text)
  .join(" ");

export function sdkBoundary(id: number, end = false) {
  const w = locate(id);
  if (!w || w.marker) return undefined;
  const [surah, ayah] = w.verse.split(":").map(Number);
  const mapping = verses[w.verse][3];
  const refs = mapping
    ? mapping.flatMap((positions, i) =>
        positions.includes(w.position) ? [i + 1] : [],
      )
    : [w.position];
  const word = end ? refs.at(-1) : refs[0];
  return word ? { surah, ayah, word } : undefined;
}
export function displayWord(key: string) {
  const match = /^(\d+):(\d+):(\d+)$/.exec(key.trim());
  if (!match) throw Error("Enter Surah:ayah:word, for example 2:255:1.");
  const entry = verses[Number(match[1]) + ":" + Number(match[2])],
    n = Number(match[3]);
  if (!entry || n < 1 || n > entry[1])
    throw Error("That Quran word does not exist.");
  return entry[0] + n - 1;
}
