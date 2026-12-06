import {
  Directory,
  File,
  FileMode,
  Paths,
  type FileHandle,
} from "expo-file-system";
import { excludeFromBackup } from "./private-storage";
const directory = () => new Directory(Paths.document, "recitations");
export function recordingFile(name: string) {
  if (!/^s-[a-z0-9-]+\.wav$/.test(name)) throw Error("Invalid recording name");
  return new File(directory(), name);
}
export function wavHeader(rate: number, frames: number) {
  const bytes = new Uint8Array(44),
    v = new DataView(bytes.buffer);
  function tag(at: number, s: string) {
    for (let i = 0; i < s.length; i++) bytes[at + i] = s.charCodeAt(i);
  }
  tag(0, "RIFF");
  v.setUint32(4, 36 + frames * 2, true);
  tag(8, "WAVE");
  tag(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  tag(36, "data");
  v.setUint32(40, frames * 2, true);
  return bytes;
}
export class RecordingWriter {
  private handle: FileHandle;
  private file: File;
  private rate = 0;
  private frames = 0;
  get durationMs() {
    return this.rate ? (this.frames * 1000) / this.rate : 0;
  }
  static async create(id: string) {
    directory().create({ intermediates: true, idempotent: true });
    await excludeFromBackup("recitations");
    return new RecordingWriter(id);
  }
  private constructor(private id: string) {
    this.file = new File(directory(), id + ".part");
    this.file.create();
    this.handle = this.file.open(FileMode.ReadWrite);
    this.handle.writeBytesSync(new Uint8Array(44));
  }
  async append(pcm: Float32Array, rate: number) {
    if (this.rate && this.rate !== rate)
      throw Error("Microphone sample rate changed.");
    if (!this.rate) {
      this.handle.offset = 0;
      this.handle.writeBytesSync(wavHeader(rate, 0));
    }
    this.rate = rate;
    if ((this.frames + pcm.length) * 2 > 0xffffffff - 36)
      throw Error("Recording reached the WAV file limit.");
    const bytes = new Uint8Array(pcm.length * 2),
      view = new DataView(bytes.buffer);
    pcm.forEach((v, i) =>
      view.setInt16(
        i * 2,
        Math.round(Math.max(-1, Math.min(1, v)) * (v < 0 ? 32768 : 32767)),
        true,
      ),
    );
    await this.handle.writeBytes(bytes);
    this.frames += pcm.length;
  }
  async finish() {
    try {
      try {
        if (this.frames) {
          this.handle.offset = 0;
          await this.handle.writeBytes(wavHeader(this.rate, this.frames));
        }
      } finally {
        this.handle.close();
      }
      if (!this.frames) return undefined;
      const target = recordingFile(this.id + ".wav");
      await this.file.move(target);
      return target.name;
    } finally {
      // Expo updates a File's URI after moving it. Only remove the unfinished source.
      if (!this.frames && this.file.name.endsWith(".part") && this.file.exists)
        this.file.delete();
    }
  }
}

// Recover only files whose names match the session journal.
export async function restoreRecording(id: string) {
  const dest = recordingFile(id + ".wav"),
    part = new File(directory(), id + ".part");
  const f = dest.exists ? dest : part;
  if (!f.exists) return undefined;
  if (f.size <= 44) {
    if (f === part) f.delete();
    return undefined;
  }
  const handle = f.open(f === part ? FileMode.ReadWrite : FileMode.ReadOnly);
  let ms = 0;
  let invalid = false;
  try {
    const b = await handle.readBytes(44);
    if (b.length !== 44) {
      invalid = true;
      return undefined;
    }
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const rate = v.getUint32(24, true),
      frames = Math.floor((f.size - 44) / 2);
    if (!rate || frames * 2 > 0xffffffff - 36) {
      invalid = true;
      return undefined;
    }
    const header = wavHeader(rate, frames);
    // Compare the complete PCM format and tags, ignoring only the two size fields.
    if (header.some((x, i) => !((i >= 4 && i < 8) || i >= 40) && b[i] !== x)) {
      invalid = true;
      return undefined;
    }
    if (f === part) {
      handle.offset = 0;
      await handle.writeBytes(header);
    }
    ms = Math.round((frames / rate) * 1000);
  } finally {
    handle.close();
    if (invalid && f === part && part.exists) part.delete();
  }
  if (f === part) await part.move(dest);
  return { name: dest.name, ms };
}
