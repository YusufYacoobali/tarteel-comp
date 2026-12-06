import test from "node:test";
import assert from "node:assert/strict";
import {
  locate,
  readPage,
  juz,
  surahs,
  verses,
  adjoiningWord,
  pageCount,
  lastWordId,
  mapReference,
  versePage,
  juzAt,
} from "../src/services/quran-repository";
import {
  fitPageFont,
  pageAtOffset,
  pageSurahIds,
} from "../src/services/reader-layout";
import { asDeclared } from "../src/services/practice";
test("Each printed line and token round-trips to its unique location in reading order", () => {
  let id = 0,
    markers = 0,
    lines = 0;
  for (let p = 1; p <= pageCount; p++) {
    const page = readPage(p);
    assert.ok(page.lines.length > 0 && page.lines.length <= 13);
    let previousLine = 0;
    for (const line of page.lines) {
      assert.ok(line.number > previousLine && line.number <= 13);
      previousLine = line.number;
      lines++;
      for (const word of line.words) {
        assert.equal(word.id, ++id);
        assert.equal(word.page, p);
        assert.equal(word.line, line.number);
        assert.equal(locate(id)?.key, word.key);
        assert.ok(word.text);
        if (word.marker) markers++;
      }
    }
    assert.deepEqual(page.verses, [
      ...new Set(
        page.lines.flatMap((line) => line.words.map((word) => word.verse)),
      ),
    ]);
    assert.ok(pageSurahIds(page).length);
  }
  assert.equal(id, lastWordId);
  assert.equal(id, 83668);
  assert.equal(markers, 6236);
  assert.equal(lines, 10995);
  assert.equal(
    readPage(808).lines.find((l) => l.number === 5)?.words[0].id,
    79856,
  );
});
test("Every SDK word maps in order to spoken display text within its own ayah", () => {
  let spoken = 0,
    mapped = 0;
  for (const [verse, [first, count, refs]] of Object.entries(verses)) {
    const [surah, ayah] = verse.split(":").map(Number);
    const covered = new Set<number>();
    let prior = first;
    for (let word = 1; word <= refs; word++) {
      const ids = mapReference({ surah, ayah, word });
      assert.ok(ids.length);
      for (const id of ids) {
        assert.ok(id >= prior && id < first + count);
        assert.equal(locate(id)?.verse, verse);
        assert.equal(locate(id)?.marker, false);
        prior = id;
        covered.add(id);
      }
      mapped++;
    }
    assert.equal(covered.size, count);
    spoken += count;
    assert.deepEqual(mapReference({ surah, ayah, word: refs + 1 }), []);
    assert.equal(versePage(verse), locate(first)?.page);
  }
  assert.equal(spoken, 77432);
  assert.equal(mapped, 77433);
  assert.deepEqual(mapReference({ surah: 37, ayah: 130, word: 3 }), [61958]);
  assert.deepEqual(mapReference({ surah: 37, ayah: 130, word: 4 }), [61958]);
  assert.deepEqual(mapReference({ surah: 500, ayah: 1, word: 1 }), []);
  assert.equal(adjoiningWord(4, 1)?.key, "1:2:1");
  assert.equal(adjoiningWord(6, -1)?.id, 4);
  assert.equal(adjoiningWord(lastWordId - 1, 1), null);
});
test("Surah and Juz jumps, special openings and declared passage boundaries", () => {
  assert.equal(surahs.length, 114);
  assert.equal(juz.length, 30);
  for (const s of surahs) assert.equal(s.page, versePage(s.id + ":1"));
  for (const j of juz) {
    assert.equal(j.page, versePage(j.verse));
    assert.equal(juzAt(verses[j.verse][0]).id, j.id);
  }
  for (const id of [1, 9]) {
    const page = readPage(surahs[id - 1].page);
    const heading = page.lines.findIndex(
      (l) => l.type === "surah_name" && l.surah === id,
    );
    assert.ok(heading >= 0);
    assert.equal(page.lines[heading + 1]?.type, "ayah");
  }
  assert.deepEqual(asDeclared({ first: 1, last: 4 }), {
    from: { surah: 1, ayah: 1, word: 1 },
    to: { surah: 1, ayah: 1, word: 4 },
  });
  assert.equal(asDeclared({ first: 2, last: 4 })?.from.word, 2);
  assert.equal(asDeclared({ first: 1, last: verses["2:1"][0] })?.to.surah, 2);
  assert.equal(asDeclared({ first: 0, last: 4 }), undefined);
  assert.equal(
    fitPageFont(300, 40, [
      { width: 1200, height: 160 },
      { width: 1500, height: 160 },
    ]),
    20,
  );
  assert.equal(pageAtOffset(0, 0, 847), 1);
});
