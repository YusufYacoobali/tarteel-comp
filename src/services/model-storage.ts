import { Directory, File, Paths } from "expo-file-system";
import { excludeFromBackup } from "./private-storage";
import {
  models,
  reference,
  modelFiles,
  downloadSize,
  type Tier,
} from "./model-registry";
export const files = modelFiles("lite");
const allFiles = [...files, models.full];
export const totalBytes = downloadSize("lite");
const directory = () => new Directory(Paths.document, "tilawa-v2");
const file = (name: string) => new File(directory(), name);
function sdkFile(key: string) {
  const spec = allFiles.find((f) => f.key === key);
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
  keys: async () =>
    allFiles.filter((s) => file(s.name).exists).map((s) => s.key),
};
export function installedBytes(tier: Tier = "lite") {
  return modelFiles(tier).reduce(
    (total, s) => total + (file(s.name).exists ? file(s.name).size : 0),
    0,
  );
}
let inUse = false;
let leased: Tier | undefined;
export function leaseModel(tier: Tier) {
  if (leased) throw Error("Another model is already loaded.");
  leased = tier;
  return () => {
    leased = undefined;
  };
}
export function removeModel(tier: Tier = "lite") {
  if (inUse || leased === tier)
    throw Error("Finish the active session or download first.");
  const weight = file(models[tier].name);
  if (weight.exists) weight.delete();
  const other = file(models[tier === "lite" ? "full" : "lite"].name);
  const ref = file(reference.name);
  if (!other.exists && ref.exists) ref.delete();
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
  tier: Tier = "lite",
) {
  if (inUse) throw Error("Model setup is already running.");
  inUse = true;
  try {
    directory().create({ intermediates: true, idempotent: true });
    await excludeFromBackup("tilawa-v2");
    let done = 0;
    for (const spec of modelFiles(tier)) {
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
