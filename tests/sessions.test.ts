import test from "node:test";
import assert from "node:assert/strict";
import { translate, updateIssue } from "../src/services/engine-events";
import { Practice } from "../src/services/practice";
import { readSession, preferences, parse } from "../src/services/storage";
import { revisionItems, statistics } from "../src/services/activity";
import type { EngineEvent, PositionEvent } from "@tilawa/core";
import type { Issue, PracticeSession } from "../src/services/recitation-engine";
const pos = {
  type: "position",
  v: 1,
  timeMs: 1000,
  referenceVersion: "ref-v3",
  state: "locked",
  expected: { surah: 1, ayah: 1, word: 1 },
  observed: [{ word: { surah: 1, ayah: 1, word: 2 } }],
} as PositionEvent;
test("Only reliable mapped positions advance a session", () => {
  assert.deepEqual(translate(pos, false), {
    type: "position",
    status: "Following recitation",
    words: [2],
    evidence: pos,
  });
  assert.deepEqual(translate(pos, true), {
    type: "position",
    status: "Following recitation",
    words: [2],
    evidence: pos,
  });
  for (const patch of [
    { state: "lost" },
    { state: "ambiguous" },
    { state: "acquiring" },
    { hold: "start" },
    { spanHold: true },
    { observed: [] },
  ]) {
    const result = translate({ ...pos, ...patch } as PositionEvent, false);
    assert.ok(result?.type === "position");
    assert.deepEqual(result.words, []);
  }
});
test("All four checker states and classes carry a stable occurrence and a verified word", () => {
  for (const kind of [
    "added_word",
    "omitted_word",
    "wrong_word",
    "skipped_passage",
  ]) {
    for (const state of ["suspected", "confirmed", "uncertain", "resolved"]) {
      const event = {
        type: "checker",
        v: 1,
        id: "x",
        errorClass: kind,
        state,
        occurrence: 2,
        location: { surah: 1, ayah: 1, word: 1 },
        confidence: 0.99,
        timeMs: 123,
      } as EngineEvent;
      const result = translate(event, true);
      assert.deepEqual(result, {
        type: "checker",
        issue: { id: "x/2", kind, state, words: [1], timeMs: 123 },
      });
      assert.equal(
        translate(
          { ...event, location: { surah: 0, ayah: 1, word: 1 } } as EngineEvent,
          true,
        ),
        null,
      );
    }
  }
});
const sample: PracticeSession = {
  id: "s-test",
  date: 0,
  mode: "memorization",
  duration: 60000,
  audioMs: 20000,
  name: "Test",
  passage: { first: 1, last: 4 },
  ranges: [],
  issues: [],
  hints: [],
};
test("Manual practice starts without native modules, saves hints and finishes once", async () => {
  const saved: PracticeSession[] = [];
  const p = new Practice(
    "manual",
    { first: 1, last: 4 },
    () => {},
    () => {},
    async (s) => {
      saved.push(s);
    },
  );
  await p.start(false, () => {});
  p.hint(2);
  await Promise.all([p.finish(), p.finish()]);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].hints[0].word, 2);
  assert.deepEqual(saved[0].issues, []);
  assert.equal(saved[0].audioMs, 0);
  assert.equal(saved[0].model, undefined);
  await assert.rejects(p.start(false, () => {}));
});
test("Versioned state migrates unversioned preferences, isolates corruption and validates recording paths", () => {
  assert.equal(parse("{"), null);
  assert.equal(preferences({ version: 20, page: 300 }).page, 1);
  const bookmarks = Array.from({ length: 15000 }, (_, i) => i + 1);
  const p = preferences({
    bookmarks: [...bookmarks, 1, -10],
    page: 847,
    goal: 59,
    theme: "dark",
    word: "wrong",
  });
  assert.equal(p.bookmarks.length, 15000);
  assert.equal(p.page, 847);
  assert.equal(p.goal, 60);
  assert.equal(p.word, 1);
  assert.equal(
    readSession({ version: 1, session: { ...sample, id: "../evil" } }),
    null,
  );
  const s = readSession({
    version: 1,
    session: {
      ...sample,
      recording: "../../escape",
      issues: [{}],
      hints: [{ word: 1, timeMs: 1 }, {}],
    },
  });
  assert.ok(s);
  assert.equal(s.recording, undefined);
  assert.deepEqual(s.issues, []);
  assert.equal(s.hints.length, 1);
});
test("Revision and daily recorded time survive audio deletion and exclude uncertain or resolved mistakes", () => {
  const issue: Issue = {
    id: "a",
    kind: "wrong_word",
    state: "confirmed",
    words: [2],
    timeMs: 3000,
  };
  const today = new Date(2026, 11, 6, 12),
    yesterday = new Date(2026, 11, 5, 12);
  const s = {
    ...sample,
    date: today.getTime(),
    wasRecorded: true,
    issues: [
      issue,
      { ...issue, id: "b", state: "uncertain" as const },
      { ...issue, id: "c", state: "resolved" as const },
    ],
  };
  const older = { ...s, id: "s-older", date: yesterday.getTime() };
  const history = [
    older,
    s,
    ...Array.from({ length: 2000 }, (_, i) => ({
      ...sample,
      id: "s-" + i,
      mode: "manual" as const,
    })),
  ];
  assert.deepEqual(statistics(history, today), { today: 20000, streak: 2 });
  const [item] = revisionItems(history, {});
  assert.equal(item.count, 2);
  assert.equal(item.session, s.id);
  assert.equal(item.timeMs, 3000);
  assert.deepEqual(revisionItems(history, { "1:1": today.getTime() }), []);
});

test("A delayed mistake decision keeps the first evidence timestamp for recording replay", () => {
  const suspected: Issue = {
    id: "i/1",
    kind: "omitted_word",
    state: "suspected",
    words: [1],
    timeMs: 1200,
  };
  const confirmed = updateIssue(suspected, {
    ...suspected,
    state: "confirmed",
    timeMs: 6200,
  });
  assert.equal(confirmed.timeMs, 1200);
  assert.equal(confirmed.decisionMs, 6200);
  const resolved = updateIssue(confirmed, {
    ...suspected,
    state: "resolved",
    timeMs: 7100,
  });
  assert.equal(resolved.timeMs, 1200);
  assert.equal(resolved.state, "resolved");
});
