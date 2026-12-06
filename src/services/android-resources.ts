import { Platform } from "react-native";
import { requireOptionalNativeModule } from "expo-modules-core";
import type { Resources } from "./diagnostics";
export function androidResources(): Resources | null {
  if (Platform.OS !== "android") return null;
  try {
    return (
      requireOptionalNativeModule<{ resources(): Resources }>(
        "QuranAudioStream",
      )?.resources() ?? null
    );
  } catch {
    return null;
  }
}
