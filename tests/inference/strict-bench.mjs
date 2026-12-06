// Run the same file against the installed SDK before and after updating the package.
import { createTilawa, readWav } from "@tilawa/core/node";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { join } from "node:path";

const [cacheDir, clean, dir, tier, count = "1"] = process.argv.slice(2);
const threads = Number(count);
const engine = await createTilawa({ tier, models: "v2", threads, cacheDir });
const ref = (w) => w && [w.surah, w.ayah, w.word].join(":");
const quant = (a, p) =>
  a.length
    ? +a
        .slice()
        .sort((a, b) => a - b)
        [Math.max(0, Math.ceil(a.length * p) - 1)].toFixed(2)
    : null;
try {
  for (const [name, paths] of [
    ["clean", [clean]],
    [
      "wrong-continuation",
      ["002004", "002005", "003003", "003004", "002006", "002007"].map((k) =>
        join(dir, k + ".wav"),
      ),
    ],
    [
      "same-surah-jump",
      ["002004", "002005", "002120", "002121", "002006", "002007"].map((k) =>
        join(dir, k + ".wav"),
      ),
    ],
    ["away-from-hint", [clean]],
  ]) {
    if (process.argv.length > 7 && !process.argv.slice(7).includes(name))
      continue;
    const stages = {};
    const s = engine.startFreeRecitation({
      onTiming: ({ stage, ms }) => (stages[stage] ??= []).push(ms),
      hint: {
        surah: name === "clean" ? 36 : 2,
        ayah: name === "clean" ? 1 : 4,
        word: 1,
      },
    });
    let fed = 0,
      onset = null,
      first = null,
      latest = null,
      segment = 0,
      wrongLocks = 0;
    const positions = [],
      costs = [],
      delivery = [],
      warnings = [],
      spans = [],
      audibleStarts = [];
    s.subscribe((e) => {
      if (e.type === "checker")
        warnings.push({
          at: fed,
          state: e.state,
          kind: e.errorClass,
          word: ref(e.location),
          id: e.id,
        });
      if (
        e.type !== "position" ||
        e.state !== "locked" ||
        e.hold ||
        e.spanHold ||
        (e.hifdh && !e.hifdh.accepted)
      )
        return;
      const word = e.observed[0]?.word;
      if (!word || latest === ref(word)) return;
      latest = ref(word);
      if (
        paths.length > 1 &&
        (word.surah !== 2 || word.ayah < 4 || word.ayah > 7)
      )
        wrongLocks++;
      positions.push([fed, latest]);
      first ??= fed;
      delivery.push(fed - e.timeMs);
    });
    const hashes = [],
      cpu = process.cpuUsage(),
      begin = performance.now();
    for (const path of paths) {
      hashes.push(
        createHash("sha256").update(readFileSync(path)).digest("hex"),
      );
      const { samples, sampleRate } = await readWav(path);
      spans.push([segment++, fed]);
      let onsetFrame = 0;
      for (; onsetFrame + 160 <= samples.length; onsetFrame += 160) {
        const window = samples.subarray(onsetFrame, onsetFrame + 160);
        if (
          window.reduce((sum, x) => sum + x * x, 0) / window.length >
          0.007 ** 2
        )
          break;
      }
      audibleStarts.push(fed + (onsetFrame * 1000) / sampleRate);
      for (let pos = 0; pos < samples.length; pos += sampleRate / 10) {
        const block = samples.subarray(pos, pos + sampleRate / 10);
        if (
          onset === null &&
          Math.sqrt(block.reduce((z, x) => z + x * x, 0) / block.length) > 0.007
        )
          onset = fed;
        fed += (block.length / sampleRate) * 1000;
        const t = performance.now();
        await s.pushAudio(block, sampleRate);
        costs.push(performance.now() - t);
      }
    }
    await s.end();
    const elapsed = performance.now() - begin,
      used = process.cpuUsage(cpu);
    console.log(
      JSON.stringify({
        name,
        tier,
        threads,
        hashes,
        spans,
        audibleStarts,
        onset,
        first,
        stages: Object.fromEntries(
          Object.entries(stages).map(([k, v]) => [
            k,
            {
              mean: v.reduce((a, b) => a + b, 0) / v.length,
              p50: quant(v, 0.5),
              p95: quant(v, 0.95),
              count: v.length,
            },
          ]),
        ),
        acquisitionMs: first === null ? null : first - onset,
        wrongLocks,
        positions,
        warnings,
        eventAgeMs: {
          median: quant(delivery, 0.5),
          p95: quant(delivery, 0.95),
        },
        pushMs: { median: quant(costs, 0.5), p95: quant(costs, 0.95) },
        wallRtf: elapsed / fed,
        cpuMs: (used.user + used.system) / 1000,
        peakProcessKiB: process.resourceUsage().maxRSS,
      }),
    );
    if (process.env.TILAWAH_STRICT_ASSERT === "1") {
      assert.equal(wrongLocks, 0, name + " must stay anchored");
      if (paths.length > 1) {
        assert.equal(latest, "2:7:12", "return to the expected continuation");
        const confirmed = warnings.find(
          (w) => w.id.startsWith("deviation-") && w.state === "confirmed",
        );
        assert.ok(confirmed, "warn about a sustained departure");
        assert.ok(
          warnings.some((w) => w.id === confirmed.id && w.state === "resolved"),
          "resolve the same occurrence",
        );
        assert.ok(
          !positions.some(
            ([ms, word]) =>
              ms >= spans[2][1] &&
              ms < spans[4][1] &&
              Number(word.split(":")[1]) > 5,
          ),
          "keep the next ayah concealed during deviation",
        );
      } else {
        assert.equal(latest, "36:5:3");
        assert.equal(warnings.filter((w) => w.state === "confirmed").length, 0);
      }
    }
    s.dispose();
  }
} finally {
  await engine.dispose();
}
