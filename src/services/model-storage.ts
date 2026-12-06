import { Directory, File, Paths } from "expo-file-system";
import { excludeFromBackup } from "./private-storage";
const id = "tilawa-v2-lite-c16-l128-int8";
export const files = [
  {
    key: id + "@1/model.onnx",
    name: "lite-1.onnx",
    bytes: 24684101,
    sha: "46a9eb19dd20174dd7236364202f98d6f35027c6aba9e1c550d4ad69f34557af",
    url:
      "https://github.com/yazinsai/tilawa/releases/download/models-v2/" +
      id +
      "-1.onnx",
  },
  {
    key: "reference/ref-v3.json",
    name: "ref-v3.json",
    bytes: 8517218,
    sha: "e99a307aec4fd5d5d5bf8f3ad0d9dcb7f6f92c92f3e98c56a0ece874482d1c37",
    url: "https://raw.githubusercontent.com/YusufYacoobali/tilawa-ai/9ac9e4a01c4424718578d11804b57647273afbb3/packages/tilawa-core/assets/ref-v3.json",
  },
] as const;
export const totalBytes = files.reduce((sum, f) => sum + f.bytes, 0);
const directory = () => new Directory(Paths.document, "tilawa-v2");
const file = (name: string) => new File(directory(), name);
function sdkFile(key: string) {
  const spec = files.find((f) => f.key === key);
  if (!spec) throw Error("Unknown SDK file");
  return file(spec.name);
}
export const storage = {
  pathOf: (key: string) =>
    decodeURIComponent(sdkFile(key).uri.replace(/^file:\/\//, "")),
  size: async (key: string) => (sdkFile(key).exists ? sdkFile(key).size : null),
  get: async (key: string) =>
    sdkFile(key).exists ? await sdkFile(key).bytes() : null,
  put: async () => {
    throw Error("SDK files must pass the verified installer");
  },
  delete: async (key: string) => {
    const f = sdkFile(key);
    if (f.exists) f.delete();
  },
  keys: async () => files.filter((s) => file(s.name).exists).map((s) => s.key),
};
export function installedBytes() {
  return files.reduce(
    (total, s) => total + (file(s.name).exists ? file(s.name).size : 0),
    0,
  );
}
let inUse = false;
export function removeModel() {
  if (inUse) throw Error("Finish model preparation first.");
  if (directory().exists) directory().delete();
}
function cancelled(signal: AbortSignal) {
  if (signal.aborted) throw Error("Model preparation cancelled.");
}
async function valid(
  f: File,
  spec: (typeof files)[number],
  signal: AbortSignal,
) {
  if (!f.exists || f.size !== spec.bytes) return false;
  cancelled(signal);
  const digest = await f.digest("SHA-256");
  cancelled(signal);
  return digest === spec.sha;
}
export async function ensureFiles(
  signal: AbortSignal,
  progress: (bytes: number, stage: string) => void,
) {
  if (inUse) throw Error("Model setup is already running.");
  inUse = true;
  try {
    directory().create({ intermediates: true, idempotent: true });
    await excludeFromBackup("tilawa-v2");
    let done = 0;
    for (const spec of files) {
      cancelled(signal);
      const dest = file(spec.name),
        temp = file(spec.name + ".part");
      if (temp.exists) temp.delete();
      progress(done, "Checking local files");
      if (!(await valid(dest, spec, signal))) {
        if (dest.exists) dest.delete();
        if (Paths.availableDiskSpace < spec.bytes + 1024 * 1024)
          throw Error("Free up device storage and try again.");
        try {
          await File.downloadFileAsync(spec.url, temp, {
            signal,
            onProgress: (p) =>
              progress(
                done + Math.min(spec.bytes, p.bytesWritten),
                "Downloading",
              ),
          }).catch((error: unknown) => {
            cancelled(signal);
            const detail = String(error);
            if (/ENOSPC|no space left|not enough (free )?space/i.test(detail))
              throw Error("Free up device storage and try again.");
            if (/certificate|certpath|trust anchor|sslhandshake/i.test(detail))
              throw Error(
                "A trusted connection to the model source could not be established. Try another network.",
              );
            throw Error(
              "The recitation files could not be downloaded. Check your internet connection and retry.",
            );
          });
          cancelled(signal);
          progress(done + spec.bytes, "Checking download");
          if (!(await valid(temp, spec, signal)))
            throw Error(
              "The download failed its integrity check. Please retry.",
            );
          await temp.move(dest);
        } finally {
          const partial = file(spec.name + ".part");
          if (partial.exists) partial.delete();
        }
      }
      done += spec.bytes;
      progress(done, "Verified");
    }
  } finally {
    inUse = false;
  }
}
