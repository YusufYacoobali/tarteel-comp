import { requireNativeModule } from "expo-modules-core";
import { requestRecordingPermissionsAsync } from "expo-audio";
import { connectCapture, type Stream } from "./pcm-stream";
export async function checkMicrophone() {
  const permission = await requestRecordingPermissionsAsync();
  if (!permission.granted)
    throw Error(
      permission.canAskAgain
        ? "Microphone access is needed to listen. You can continue practising manually."
        : "Enable microphone access in your device settings to listen. Manual practice is available.",
    );
}
export async function startCapture(
  consume: (pcm: Float32Array, rate: number) => Promise<void>,
  interrupted: (message: string) => void,
) {
  return connectCapture(
    requireNativeModule<Stream>("QuranAudioStream"),
    consume,
    interrupted,
  );
}
