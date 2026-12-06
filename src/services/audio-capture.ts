import { requireNativeModule } from "expo-modules-core";
import { AppState } from "react-native";
import {
  getRecordingPermissionsAsync,
  requestRecordingPermissionsAsync,
} from "expo-audio";
import { connectCapture, type Stream } from "./pcm-stream";
export async function checkMicrophone(signal: AbortSignal) {
  let permission = await getRecordingPermissionsAsync();
  if (!permission.granted && permission.canAskAgain && !signal.aborted)
    permission = await requestRecordingPermissionsAsync();
  if (signal.aborted) return;
  if (!permission.granted)
    throw Error(
      permission.canAskAgain
        ? "Microphone access is needed to listen. You can continue practising manually."
        : "Enable microphone access in your device settings to listen. Manual practice is available.",
    );
  if (AppState.currentState === "active") return;
  // Permission results and foreground notifications can arrive in either order.
  await new Promise<void>((resolve) => {
    const resume = () => {
      clearTimeout(timer);
      subscription.remove();
      signal.removeEventListener("abort", resume);
      resolve();
    };
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") resume();
    });
    const timer = setTimeout(resume, 5000);
    signal.addEventListener("abort", resume);
    if (signal.aborted || AppState.currentState === "active") resume();
  });
  if (!signal.aborted && AppState.currentState !== "active")
    throw Error("Return to the reader and try listening again.");
}
export async function startCapture(
  consume: (pcm: Float32Array, rate: number) => Promise<void>,
  interrupted: (message: string) => void,
  record?: (pcm: Float32Array, rate: number) => Promise<void>,
  shared?: import("./audio-pipeline").AudioPipeline,
  clock?: (offsetMs: number, wall: number, monotonic?: number) => void,
) {
  return connectCapture(
    requireNativeModule<Stream>("QuranAudioStream"),
    consume,
    interrupted,
    record,
    shared,
    clock,
  );
}
