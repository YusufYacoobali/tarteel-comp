import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  files,
  ensureFiles,
  storage,
  removeModel,
  installedBytes,
  leaseModel,
  totalBytes,
} from "../../src/services/model-storage";
import { models, downloadSize } from "../../src/services/model-registry";
import {
  RecordingWriter,
  recordingFile,
  restoreRecording,
} from "../../src/services/recordings";
const harness = require("./fs-harness.cjs");
async function check() {
  const [model, reference, full] = process.argv.slice(2);
  if (!model || !reference)
    throw Error("Supply verified Lite and ref-v3 files.");
  harness.copy.set(files[0].url, model);
  harness.copy.set(files[1].url, reference);
  const signal = () => new AbortController().signal;
  const checkFiles = () => ensureFiles(signal(), () => {});
  try {
    harness.space = 0;
    await assert.rejects(checkFiles(), /storage/);
    assert.equal(installedBytes(), 0);
    harness.space = 1e9;
    for (const [error, message] of [
      ["UnknownHostException: Unable to resolve host", /internet connection/],
      [
        "SSLHandshakeException: Trust anchor for certification path not found",
        /trusted connection/,
      ],
      ["ENOSPC: no space left", /device storage/],
    ] as const) {
      harness.onDownload = () => {
        throw Error(error);
      };
      await assert.rejects(checkFiles(), message);
      assert.deepEqual(
        fs.readdirSync(path.join(harness.root, "tilawa-v2")),
        [],
      );
    }
    const controller = new AbortController();
    harness.onDownload = () => controller.abort();
    await assert.rejects(
      ensureFiles(controller.signal, () => {}),
      /cancel/,
    );
    assert.deepEqual(fs.readdirSync(path.join(harness.root, "tilawa-v2")), []);
    harness.onDownload = undefined;
    await checkFiles();
    assert.equal(installedBytes(), totalBytes);
    assert.equal(await storage.size(files[0].key), 24684101);
    const url = files[0].url;
    harness.copy.delete(url);
    harness.copy.delete(files[1].url);
    const count = harness.downloadCalls;
    await checkFiles();
    assert.equal(harness.downloadCalls, count);
    const filename = storage.pathOf(files[0].key);
    const fd = fs.openSync(filename, "r+");
    fs.writeSync(fd, Buffer.from([0]), 0, 1, 0);
    fs.closeSync(fd);
    assert.equal(fs.statSync(filename).size, files[0].bytes);
    harness.copy.set(url, model);
    await checkFiles();
    assert.equal(harness.downloadCalls, count + 1);
    if (full) {
      harness.copy.set(models.full.url, full);
      await ensureFiles(signal(), () => {}, "full");
      const downloads = harness.downloadCalls;
      harness.copy.clear();
      await ensureFiles(signal(), () => {}, "lite");
      await ensureFiles(signal(), () => {}, "full");
      assert.equal(harness.downloadCalls, downloads);
      assert.equal(installedBytes("full"), downloadSize("full"));
      const release = leaseModel("full");
      assert.throws(() => removeModel("full"), /session/);
      removeModel("lite");
      assert.equal(installedBytes("full"), downloadSize("full"));
      release();
      removeModel("full");
    }
    removeModel();
    assert.deepEqual(await storage.keys(), []);
    assert.equal(installedBytes(), 0);
    const w = await RecordingWriter.create("s-test");
    await w.append(new Float32Array([-0.5, 0, 0.5, 1]), 16000);
    assert.equal(await w.finish(), "s-test.wav");
    const bytes = await recordingFile("s-test.wav").bytes(),
      view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    assert.equal(bytes.length, 52);
    assert.equal(view.getUint32(40, true), 8);
    assert.equal(view.getUint32(24, true), 16000);
    assert.equal(view.getInt16(44, true), -16384);
    assert.equal(view.getInt16(50, true), 32767);
    assert.throws(() => recordingFile("../s-test.wav"));
    const recoverId = "s-interrupted";
    const interrupted = await RecordingWriter.create(recoverId);
    await interrupted.append(new Float32Array(1600), 16000);
    const recovered = await restoreRecording(recoverId);
    assert.deepEqual(recovered, { name: recoverId + ".wav", ms: 100 });
    assert.equal((await restoreRecording(recoverId))?.ms, 100);
    const empty = await RecordingWriter.create("s-empty");
    assert.equal(await empty.finish(), undefined);
    recordingFile("s-test.wav").delete();
    assert.equal(recordingFile("s-test.wav").exists, false);
    console.log(
      "Verified genuine model/ref hashes, low space, cancellation, retry, offline cache, same-length corruption repair, model removal and PCM16 WAV round trip using a Node filesystem adapter.",
    );
  } finally {
    fs.rmSync(harness.root, { recursive: true, force: true });
  }
}
void check().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
