import { Platform } from "react-native";
import { requireNativeModule } from "expo-modules-core";

export async function excludeFromBackup(name: "recitations" | "tilawa-v2") {
  if (Platform.OS === "ios") {
    const storage = requireNativeModule<{
      excludeFromBackupAsync(folder: string): Promise<void>;
    }>("QuranAudioStream");
    await storage.excludeFromBackupAsync(name);
  }
}
