import { Directory, File, FileMode, Paths } from "expo-file-system";
import { requireNativeModule } from "expo-modules-core";
import { Platform } from "react-native";
import Constants from "expo-constants";
import {
  DiagnosticBundle,
  bufferedOutput,
  type Output,
} from "./ai-diagnostic-bundle";

const root = () => new Directory(Paths.document, "ai-diagnostics");
function directory(id: string) {
  if (!/^[a-zA-Z0-9-]{1,100}$/.test(id))
    throw Error("Invalid diagnostic session ID");
  return new Directory(root(), id);
}
function files(dir: Directory): Output {
  return bufferedOutput((name) => {
    const file = new File(dir, name);
    file.create();
    return file.open(FileMode.ReadWrite);
  });
}
export function createDiagnostic(
  id: string,
  metadata: Record<string, unknown>,
) {
  const dir = directory(id);
  dir.create({ intermediates: true });
  const marker = new File(dir, "capture-status.txt");
  marker.create();
  marker.write(
    "Capture started. If no session.json is present, the session was interrupted before the export was finalized.",
  );
  return new DiagnosticBundle(files(dir), {
    ...runtimeDevice(),
    ...metadata,
    id,
    created: new Date().toISOString(),
  });
}
export function runtimeDevice() {
  const device = Platform.constants as {
    Model?: string;
    Manufacturer?: string;
    Release?: string;
  };
  return {
    appVersion: Constants.expoConfig?.version,
    appRevision: Constants.expoConfig?.extra?.appRevision ?? "unknown",
    pinnedSdkRevision: Constants.expoConfig?.extra?.sdkRevision,
    expectedEngine: Constants.expoConfig?.extra?.expectedEngine,
    expectedSdk: Constants.expoConfig?.extra?.expectedSdk,
    androidVersion: device.Release,
    androidApi: Platform.Version,
    deviceModel: device.Model,
    manufacturer: device.Manufacturer,
  };
}
export function completedDiagnostics() {
  if (!root().exists) return [];
  return root()
    .list()
    .filter(
      (d): d is Directory =>
        d instanceof Directory && new File(d, "capture-status.txt").exists,
    )
    .map((d) => d.name)
    .sort()
    .reverse();
}
export async function exportDiagnostic(id: string) {
  const dir = await Directory.pickDirectoryAsync();
  const dest = dir.createFile(id + "-diagnostics.zip", "application/zip");
  try {
    await requireNativeModule<{
      zipDiagnostics(id: string, uri: string): Promise<void>;
    }>("QuranAudioStream").zipDiagnostics(id, dest.uri);
  } catch (e) {
    await dest.delete();
    throw e;
  }
  return dest.name;
}
