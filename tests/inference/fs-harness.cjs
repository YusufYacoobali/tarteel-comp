// Node filesystem adapter confined to the installer/recording integration test.
const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os"),
  Module = require("node:module");
const { pathToFileURL } = require("node:url");
const root = fs.mkdtempSync(path.join(os.tmpdir(), "tilawah-storage-test-"));
const state = {
  root,
  downloadCalls: 0,
  space: 1e9,
  copy: new Map(),
  onDownload: undefined,
};
class Directory {
  constructor(parent, name) {
    this.path = path.join(parent.path ?? parent, name);
  }
  get exists() {
    return fs.existsSync(this.path);
  }
  create() {
    fs.mkdirSync(this.path, { recursive: true });
  }
  delete() {
    fs.rmSync(this.path, { recursive: true });
  }
}
class File {
  constructor(parent, name) {
    this.path = path.join(parent.path, name);
  }
  get uri() {
    return pathToFileURL(this.path).href;
  }
  get name() {
    return path.basename(this.path);
  }
  get exists() {
    return fs.existsSync(this.path);
  }
  get size() {
    return fs.statSync(this.path).size;
  }
  create() {
    fs.writeFileSync(this.path, "", { flag: "wx" });
  }
  delete() {
    fs.unlinkSync(this.path);
  }
  async digest(algorithm) {
    if (algorithm !== "SHA-256") throw Error("Unexpected file digest");
    const digest = require("node:crypto").createHash("sha256");
    for await (const chunk of fs.createReadStream(this.path))
      digest.update(chunk);
    return digest.digest("hex");
  }
  bytes() {
    return fs.promises.readFile(this.path);
  }
  move(dest) {
    return fs.promises.rename(this.path, dest.path);
  }
  open(mode) {
    const fd = fs.openSync(this.path, mode === "r" ? "r" : "r+");
    return {
      offset: 0,
      close() {
        fs.closeSync(fd);
      },
      async readBytes(n) {
        const buf = Buffer.alloc(n);
        const count = fs.readSync(fd, buf, 0, n, this.offset);
        this.offset += count;
        return buf.subarray(0, count);
      },
      writeBytesSync(buf) {
        this.offset += fs.writeSync(fd, buf, 0, buf.length, this.offset);
      },
      async writeBytes(buf) {
        this.writeBytesSync(buf);
      },
    };
  }
  static async downloadFileAsync(url, file, options) {
    state.downloadCalls++;
    await fs.promises.copyFile(state.copy.get(url), file.path);
    options.onProgress({ bytesWritten: file.size });
    state.onDownload?.();
    if (options.signal.aborted) throw Error("cancelled");
  }
}
const Files = {
  Directory,
  File,
  FileMode: { ReadOnly: "r", ReadWrite: "rw" },
  Paths: {
    document: root,
    get availableDiskSpace() {
      return state.space;
    },
  },
};
const original = Module._load;
Module._load = function (id, parent, ...args) {
  if (parent?.filename.includes("/src/services/")) {
    if (id === "expo-file-system") return Files;
    if (id === "./private-storage")
      return { excludeFromBackup: async () => {} };
  }
  return original.call(this, id, parent, ...args);
};
module.exports = state;
