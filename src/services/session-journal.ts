import AsyncStorage from "@react-native-async-storage/async-storage";
import { parse, readSession } from "./storage";
import { restoreRecording } from "./recordings";
import type { PracticeSession } from "./recitation-engine";
const prefix = "tilawah:pending:";
export class SessionJournal {
  private pending = Promise.resolve();
  constructor(private id: string) {}
  write(s: PracticeSession) {
    // Serialize the snapshot here so later tracker updates cannot mutate a pending write.
    const bytes = JSON.stringify({ version: 1, session: s });
    const task = this.pending
      .catch(() => {})
      .then(() => AsyncStorage.setItem(prefix + this.id, bytes));
    this.pending = task;
    return task;
  }
  async clear() {
    await this.pending.catch(() => {});
    await AsyncStorage.removeItem(prefix + this.id);
  }
}
export async function recoverSessions() {
  const keys = (await AsyncStorage.getAllKeys()).filter((k) =>
    k.startsWith(prefix),
  );
  for (const key of keys) {
    const s = readSession(parse(await AsyncStorage.getItem(key)));
    if (!s || key !== prefix + s.id) continue;
    const target = "tilawah:session:" + s.id;
    if (!(await AsyncStorage.getItem(target))) {
      const audio = await restoreRecording(s.id);
      if (audio) {
        s.recording = audio.name;
        s.wasRecorded = true;
        s.audioMs = audio.ms;
        s.duration = Math.max(s.duration, audio.ms);
      }
      await AsyncStorage.setItem(
        target,
        JSON.stringify({ version: 1, session: s }),
      );
    }
    await AsyncStorage.removeItem(key);
  }
}
