import test from "node:test";
import assert from "node:assert/strict";
import type { PositionEvent } from "@tilawa/core";
import { Diagnostics } from "../src/services/diagnostics";
import { AudioPipeline } from "../src/services/audio-pipeline";
import { ModelManager } from "../src/services/model-manager";
import { translate, updateIssue } from "../src/services/engine-events";
import {
  emptyMemory,
  hintWords,
  remember,
  visible,
} from "../src/services/memorisation";
import {
  displayWord,
  mapReference,
  sdkBoundary,
  pageRange,
} from "../src/services/quran-repository";
import { asDeclared, splitSurahs } from "../src/services/practice";
import { preferences } from "../src/services/storage";
import { openWav } from "../src/services/wav-reader";
import type { Issue } from "../src/services/recitation-engine";
const word = (n: number) => ({ surah: 2, ayah: 2, word: n });
const pos = (n: number, patch: Partial<PositionEvent> = {}) =>
  translate(
    {
      type: "position",
      v: 1,
      timeMs: 200,
      state: "locked",
      referenceVersion: "ref-v3",
      expected: word(4),
      observed: [
        {
          word: word(n),
          span: { start: word(1), end: word(n) },
          confidence: 0.9,
          cost: 0,
          per: 0,
        },
      ],
      ...patch,
    },
    true,
  )!;
test("a gap stays hidden through following, relocations, repeated words and a delayed checker decision", () => {
  let s = emptyMemory();
  for (const n of [1, 2, 3, 5, 6, 5]) s = remember(s, pos(n));
  const id = (n: number) => displayWord("2:2:" + n);
  for (const n of [1, 2, 3, 5, 6]) assert.ok(visible(s, id(n)));
  assert.ok(!visible(s, id(4)));
  for (const patch of [
    { state: "lost" },
    { state: "ambiguous" },
    { hold: "start" },
    { spanHold: true },
  ] as const)
    s = remember(s, pos(4, patch));
  assert.ok(!visible(s, id(4)));
  const issue: Issue = {
    id: "x/1",
    state: "confirmed",
    kind: "omitted_word",
    timeMs: 500,
    words: [id(3)],
  };
  s = remember(s, { type: "checker", issue });
  assert.ok(!visible(s, id(3), issue));
  const hint = hintWords(s, [id(3)]);
  assert.ok(visible(hint, id(3), issue));
  s = remember(s, { type: "checker", issue: { ...issue, state: "resolved" } });
  assert.ok(visible(s, id(3), s.issues.get(issue.id)));
  const before = s;
  s = remember(s, pos(4));
  assert.ok(visible(s, id(4)));
  assert.ok(!visible(before, id(4)));
});
test("many-to-one IndoPak words require each mapped SDK word", () => {
  let s = emptyMemory();
  const first = { surah: 37, ayah: 130, word: 3 },
    second = { ...first, word: 4 };
  const id = mapReference(first)[0];
  assert.equal(id, mapReference(second)[0]);
  for (const w of [first, second]) {
    const ev = pos(1);
    assert.ok(ev.type === "position");
    const p = ev.evidence;
    s = remember(
      s,
      translate({ ...p, observed: [{ ...p.observed[0], word: w }] }, true)!,
    );
    assert.equal(visible(s, id), w === second);
  }
});
test("all page selections have real, ordered inclusive SDK endpoints", () => {
  for (let n = 1; n <= 847; n++) {
    const p = pageRange(n),
      sdk = asDeclared(p)!;
    assert.ok(mapReference(sdk.from).includes(p.first));
    assert.ok(mapReference(sdk.to).includes(p.last));
  }
  assert.deepEqual(sdkBoundary(displayWord("1:1:1")), {
    surah: 1,
    ayah: 1,
    word: 1,
  });
  assert.throws(() => displayWord("1:1:5"));
  assert.equal(preferences({ tier: "full" }).tier, "full");
});
test("capture absorbs a 3.4 second backlog and disk continues while inference is blocked", async () => {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  let records = 0,
    processed = 0;
  const q = new AudioPipeline(
    async () => {
      await gate;
      processed++;
    },
    assert.fail,
    async () => {
      records++;
    },
  );
  for (let i = 0; i < 35; i++)
    assert.ok(q.accept(new Float32Array(1600), 16000, i * 1600));
  await new Promise((r) => setImmediate(r));
  assert.equal(records, 35);
  assert.equal(processed, 0);
  assert.equal(q.stats().peakQueueMs, 3500);
  release();
  await q.drain();
  assert.equal(q.stats().acceptedFrames, q.stats().processedFrames);
  assert.equal(q.stats().missingFrames, 0);
});
test("overflow and a failed inference preserve accepted recording blocks", async () => {
  for (const overflow of [true, false]) {
    let writes = 0;
    const errors: string[] = [];
    const q = new AudioPipeline(
      async () => {
        if (!overflow) throw Error("inference failed");
      },
      (e) => errors.push(e),
      async () => {
        writes++;
      },
      200,
    );
    for (let i = 0; i < 2; i++)
      q.accept(new Float32Array(1600), 16000, i * 1600);
    if (overflow)
      assert.equal(q.accept(new Float32Array(1600), 16000, 3200), false);
    await assert.rejects(q.drain());
    assert.equal(errors.length, 1);
    assert.equal(writes, 2);
  }
});
test("one reusable model, fresh leases, ordered tier switches, memory pressure and concurrent exclusion", async () => {
  const loads: string[] = [],
    disposed: string[] = [];
  const manager = new ModelManager(async (tier) => {
    loads.push(tier);
    return {
      model: {
        async dispose() {
          disposed.push(tier);
        },
      },
      timings: { initMs: 1, warmMs: 2 },
    };
  }, 10000);
  const acquire = (tier: "lite" | "full") =>
    manager.acquire(tier, new AbortController().signal, () => {});
  for (let i = 0; i < 20; i++) {
    const lease = await acquire("lite");
    await assert.rejects(acquire("full"));
    await lease.release();
  }
  const full = await acquire("full");
  assert.deepEqual(loads, ["lite", "full"]);
  assert.deepEqual(disposed, ["lite"]);
  await manager.releaseIdle();
  assert.equal(manager.info?.tier, "full");
  await full.release();
  assert.deepEqual(disposed, loads);
});
test("WAV parser rejects a truncated chunk", async () => {
  const bytes = Buffer.from("52494646100000005741564564617461ffffffff", "hex");
  const input = {
    offset: 0,
    size: bytes.length,
    async readBytes(n: number) {
      const s = bytes.subarray(this.offset, this.offset + n);
      this.offset += s.length;
      return s;
    },
  };
  await assert.rejects(openWav(input), /Truncated/);
});

test("Surah pauses preserve the selected word endpoints", () => {
  const range = { first: displayWord("1:7:2"), last: displayWord("3:2:2") };
  const parts = splitSurahs(range);
  assert.equal(parts.length, 3);
  assert.equal(parts[0].first, range.first);
  assert.deepEqual(asDeclared(parts[1])?.from, { surah: 2, ayah: 1, word: 1 });
  assert.equal(asDeclared(parts[1])?.to.ayah, 286);
  assert.equal(parts[2].last, range.last);
});

test("strict estimates cannot reveal the other Surah or replace expected guidance", () => {
  const hifdh = {
    state: "awaiting_correction" as const,
    anchor: word(1),
    last: word(2),
    next: word(3),
    observed: { surah: 3, ayah: 3, word: 1 },
    confidence: 0.95,
    accepted: false,
    occurrence: 1,
  };
  const ev = pos(4, { hifdh });
  assert.ok(ev?.type === "position");
  assert.deepEqual(ev.words, []);
  assert.equal(ev.status, "Return to the expected passage");
  const memory = emptyMemory();
  assert.equal(remember(memory, ev), memory);
});

test("a corrected vowel keeps the first audio timestamp and occurrence", () => {
  const base = {
    type: "checker" as const,
    v: 1 as const,
    timeMs: 1600,
    errorClass: "short_vowel" as const,
    state: "confirmed" as const,
    id: "vowel-2",
    occurrence: 2,
    location: word(2),
    expected: "i",
    observed: "a",
    confidence: 0.9,
  };
  const first = translate(base, true),
    correction = translate({ ...base, state: "resolved", timeMs: 2200 }, true);
  assert.ok(first?.type === "checker" && correction?.type === "checker");
  assert.equal(first.issue.kind, "short_vowel");
  assert.equal(first.issue.id, "vowel-2/2");
  assert.deepEqual([first.issue.expected, first.issue.observed], ["i", "a"]);
  assert.equal(updateIssue(first.issue, correction.issue).timeMs, 1600);
});

test("acquisition uses first audible samples and commit timing requires the visible word", async () => {
  const pipeline = new AudioPipeline(
    async () => {},
    () => {},
  );
  pipeline.accept(new Float32Array(1600), 16000, 0);
  const speech = new Float32Array(1600);
  speech.fill(0.2, 160);
  pipeline.accept(speech, 16000, 1600);
  await pipeline.drain();
  assert.equal(pipeline.stats().firstAudibleMs, 110);
  const d = new Diagnostics("lite");
  const locked = pos(1, { timeMs: 550 });
  assert.ok(locked?.type === "position");
  d.event(locked, undefined, () => performance.now() - 10);
  assert.equal(d.snapshot(pipeline.stats()).acquisitionMs, 440);
  d.committed(-1);
  assert.equal(d.report.renderCommitMs, undefined);
  d.committed(locked.words[0]);
  assert.ok((d.report.evidenceToRenderCommitMs ?? 0) >= 10);
});

test("only the immediate local hypothesis can preview a word while awaiting new ayah evidence", () => {
  const hifdh = {
    state: "reacquiring" as const,
    anchor: word(1),
    last: word(2),
    next: word(3),
    observed: word(3),
    confidence: 0.8,
    accepted: false,
    occurrence: 1,
  };
  const preview = pos(3, { hifdh });
  assert.ok(preview?.type === "position");
  assert.deepEqual(preview.provisionalWords, mapReference(word(3)));
  assert.deepEqual(preview.words, []);
  const m = emptyMemory();
  assert.equal(remember(m, preview), m);
  const foreign = pos(3, {
    hifdh: { ...hifdh, observed: { surah: 3, ayah: 1, word: 1 } },
  });
  assert.ok(foreign?.type === "position");
  assert.equal(foreign.provisionalWords, undefined);
});

test("acquisition reveals individually verified words and leaves an opening gap concealed", () => {
  const hifdh: NonNullable<PositionEvent["hifdh"]> = {
    state: "following",
    anchor: word(1),
    last: word(4),
    next: word(5),
    observed: word(4),
    confidence: 0.95,
    accepted: true,
    occurrence: 1,
    verifiedWords: [word(1), word(3)],
  };
  const event = pos(4, { hifdh });
  const memory = remember(emptyMemory(), event);
  for (const n of [1, 3, 4])
    assert.ok(visible(memory, displayWord("2:2:" + n)));
  assert.ok(!visible(memory, displayWord("2:2:2")));
  assert.equal(
    remember(memory, pos(5, { hifdh: { ...hifdh, accepted: false } })),
    memory,
  );
});

test("two short vowels in one word preserve their separate playback times and correction states", () => {
  let memory = emptyMemory();
  for (const [site, state] of [
    [1, "confirmed"],
    [4, "confirmed"],
    [1, "resolved"],
  ] as const) {
    const e = translate(
      {
        type: "checker",
        v: 1,
        id: "harakah-" + site,
        errorClass: "short_vowel",
        state,
        occurrence: 1,
        vowelSite: site,
        pronunciationSource: "local_replay",
        location: word(2),
        expected: "u",
        observed: "i",
        confidence: 0.91,
        timeMs: 2100,
        evidenceIntervalMs: [400 + site * 100, 650 + site * 100],
      },
      false,
    );
    assert.ok(e?.type === "checker");
    assert.equal(e.issue.decisionMs, 2100);
    assert.equal(e.issue.pronunciationSource, "local_replay");
    assert.equal(e.issue.timeMs, 400 + site * 100);
    memory = remember(memory, e);
  }
  assert.deepEqual(
    [...memory.issues.values()].map((i) => i.state),
    ["resolved", "confirmed"],
  );
});
