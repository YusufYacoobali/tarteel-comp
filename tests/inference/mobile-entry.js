// Explicit native QA entry. Production enters through expo-router/entry.
import { registerRootComponent } from "expo";
import { useState } from "react";
import { Button, ScrollView, Text } from "react-native";
import { Directory, File, Paths } from "expo-file-system";
import {
  ensureFiles,
  files,
  installedBytes,
  totalBytes,
} from "../../src/services/model-storage";
import { TilawaEngine } from "../../src/services/tilawa-engine";
import { locate } from "../../src/services/quran-repository";

async function run(report, skipped) {
  const fixture = new File(Paths.document, "multi_036_001_005.wav");
  report("Checking the pinned recording");
  if (
    (await fixture.digest("SHA-256")) !==
    "016bf3b4df7fd1d85e1c143e8e36a7368f0204ec2dc0c7a12ab3e57f04070302"
  )
    throw Error("Unexpected audio fixture");
  const bytes = await fixture.bytes();
  const wave = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const rate = wave.getUint32(24, true);
  if (
    rate !== 44100 ||
    wave.getUint16(20, true) !== 1 ||
    wave.getUint16(22, true) !== 1 ||
    wave.getUint16(34, true) !== 16
  )
    throw Error("Expected 44.1 kHz mono PCM16");
  let offset = 12;
  while (
    offset + 8 <= bytes.length &&
    wave.getUint32(offset, false) !== 0x64617461
  ) {
    const size = wave.getUint32(offset + 4, true);
    offset += 8 + size + (size % 2);
  }
  const frames = wave.getUint32(offset + 4, true) / 2;
  offset += 8;
  if (frames !== 1261276 || offset + frames * 2 > bytes.length)
    throw Error("Invalid PCM data");
  for (const declared of skipped ? [true] : [false, true]) {
    const controller = new AbortController();
    report("Preparing " + (declared ? "declared passage" : "free recitation"));
    const engine = await TilawaEngine.prepare(
      controller.signal,
      (bytes, stage) => {
        console.log("TILAWAH_STAGE " + stage + " " + bytes);
      },
    );
    let last,
      model,
      reference,
      confirmed = new Map();
    try {
      engine.start(
        declared ? { surah: 36, fromAyah: 1, toAyah: 5 } : undefined,
        (event) => {
          if (event.type === "capabilities") {
            model = event.model;
            reference = event.reference;
          }
          if (event.type === "position" && event.words.length)
            last = locate(event.words[event.words.length - 1])?.key;
          if (event.type === "checker") {
            if (event.issue.state === "confirmed")
              confirmed.set(event.issue.id, {
                kind: event.issue.kind,
                address: locate(event.issue.words[0])?.key,
              });
            else confirmed.delete(event.issue.id);
          }
        },
      );
      const start = performance.now();
      // Keep precisely the same ayah cut points and chunks as the Node skipped-passage fixture.
      const parts = skipped
        ? [
            [0, Math.round(4.65 * rate)],
            [Math.round(4.65 * rate), Math.round(9.6 * rate)],
            [22 * rate, frames],
          ]
        : [[0, frames]];
      let blocks = 0;
      for (const [from, to] of parts) {
        for (let i = from; i < to; i += 4410) {
          const chunk = new Float32Array(Math.min(to - i, 4410));
          for (let j = 0; j < chunk.length; j++)
            chunk[j] = wave.getInt16(offset + (i + j) * 2, true) / 32768;
          await engine.pushAudio(chunk, rate);
          if (blocks++ % 50 === 0)
            console.log("TILAWAH_STAGE source audio " + i / rate + "s");
        }
      }
      await engine.end();
      const result = {
        declared,
        model,
        reference,
        last,
        confirmed: confirmed.size,
        ...(skipped && {
          fixture: "skipped-passage",
          issues: [...confirmed.values()],
        }),
        elapsedMs: Math.round(performance.now() - start),
      };
      report(JSON.stringify(result));
      console.log("TILAWAH_NATIVE_QA " + JSON.stringify(result));
      if (
        last !== "36:5:3" ||
        confirmed.size !== (skipped ? 1 : 0) ||
        (skipped &&
          ![...confirmed.values()].some(
            (i) => i.kind === "skipped_passage" && i.address === "36:3:1",
          )) ||
        model !== "tilawa-v2-lite-c16-l128-int8@1" ||
        reference !== "ref-v3"
      )
        throw Error("Native fixture parity failed");
    } finally {
      await engine.dispose();
    }
  }
  report(
    skipped
      ? "Passed native skipped-passage check"
      : "Passed free and declared native fixture checks",
  );
}
// Explicit device QA only. The ordinary application always uses the pinned public HTTPS sources.
async function testLocalInstall(report) {
  if (installedBytes() !== 0)
    throw Error("Use an empty model directory for the installer check.");
  const original = files.map((f) => f.url);
  try {
    for (const f of files) f.url = "http://127.0.0.1:3957/" + f.name;
    const interrupt = new AbortController();
    let cancelledAt = 0;
    try {
      await ensureFiles(interrupt.signal, (bytes, stage) => {
        if (
          stage === "Downloading" &&
          bytes >= 65536 &&
          !interrupt.signal.aborted
        ) {
          cancelledAt = bytes;
          interrupt.abort();
        }
      });
    } catch (error) {
      if (!interrupt.signal.aborted) throw error;
    }
    const directory = new Directory(Paths.document, "tilawa-v2");
    if (
      !cancelledAt ||
      installedBytes() ||
      directory.list().some((f) => f.name.endsWith(".part"))
    )
      throw Error("Cancelled setup left material on disk or missed progress.");
    report("Cancelled native download and cleaned partial files");
    console.log("TILAWAH_INSTALL_CANCEL " + cancelledAt);
    const verified = [];
    await ensureFiles(new AbortController().signal, (bytes, stage) => {
      if (stage === "Verified") verified.push(bytes);
    });
    if (
      installedBytes() !== totalBytes ||
      verified.length !== 2 ||
      verified[0] !== files[0].bytes ||
      verified[1] !== totalBytes
    )
      throw Error("Native installer did not validate both files");
    const result = { cancelledAt, verified };
    console.log("TILAWAH_INSTALL_RESULT " + JSON.stringify(result));
    report("Passed native download cancellation and retry");
  } finally {
    files.forEach((f, i) => {
      f.url = original[i];
    });
  }
}
function Probe() {
  const [lines, setLines] = useState([]),
    [running, setRunning] = useState(false);
  const report = (line) => setLines((old) => [...old, line]);
  async function check(skipped) {
    setRunning(true);
    setLines([]);
    try {
      if (skipped === "install") await testLocalInstall(report);
      else await run(report, skipped);
    } catch (e) {
      report(String(e));
      console.error("TILAWAH_NATIVE_QA " + e);
    } finally {
      setRunning(false);
    }
  }
  return (
    <ScrollView contentContainerStyle={{ padding: 28, gap: 16 }}>
      <Button
        title="Run offline Lite parity check"
        disabled={running}
        onPress={() => check(false)}
      />
      <Button
        title="Check a skipped passage"
        disabled={running}
        onPress={() => check(true)}
      />
      <Button
        title="Check local fixture downloads"
        disabled={running}
        onPress={() => check("install")}
      />
      {lines.map((line, i) => (
        <Text selectable key={i}>
          {line}
        </Text>
      ))}
    </ScrollView>
  );
}
registerRootComponent(Probe);
