type Input = {
  offset: number | null;
  size: number | null;
  readBytes(length: number): Promise<Uint8Array>;
};
function tag(b: Uint8Array, i = 0) {
  return String.fromCharCode(...b.subarray(i, i + 4));
}
const view = (b: Uint8Array) =>
  new DataView(b.buffer, b.byteOffset, b.byteLength);
export async function openWav(h: Input) {
  const header = await h.readBytes(12);
  if (
    header.length !== 12 ||
    tag(header) !== "RIFF" ||
    tag(header, 8) !== "WAVE"
  )
    throw Error("Choose a RIFF/WAVE recording.");
  let rate = 0,
    channels = 0,
    bits = 0,
    format = 0;
  const size = Math.min(
    h.size ?? Infinity,
    8 + view(header).getUint32(4, true),
  );
  while (h.offset !== null && h.offset + 8 <= size) {
    const chunk = await h.readBytes(8);
    if (chunk.length !== 8) break;
    const len = view(chunk).getUint32(4, true),
      begin = h.offset;
    if (begin + len > size) throw Error("Truncated WAV chunk.");
    if (tag(chunk) === "fmt ") {
      const b = await h.readBytes(Math.min(16, len));
      if (b.length < 16) throw Error("Incomplete WAV format.");
      const v = view(b);
      format = v.getUint16(0, true);
      channels = v.getUint16(2, true);
      rate = v.getUint32(4, true);
      bits = v.getUint16(14, true);
      if (
        ![1, 2].includes(channels) ||
        rate < 8000 ||
        rate > 192000 ||
        !((format === 1 && bits === 16) || (format === 3 && bits === 32))
      )
        throw Error(
          "Use mono or stereo 16-bit PCM or 32-bit float WAV, 8–192 kHz.",
        );
    } else if (tag(chunk) === "data") {
      if (!rate || !len) throw Error("Missing WAV format or audio.");
      const stride = (channels * bits) / 8;
      if (len % stride) throw Error("Incomplete WAV frame.");
      let left = len;
      return {
        rate,
        frames: len / stride,
        async read() {
          if (!left) return null;
          const n = Math.min(left, Math.round(rate / 10) * stride);
          const b = await h.readBytes(n);
          if (b.length !== n) throw Error("Incomplete WAV data.");
          left -= n;
          const v = view(b),
            pcm = new Float32Array(n / stride);
          for (let i = 0; i < pcm.length; i++)
            for (let c = 0; c < channels; c++) {
              const k = i * stride + (c * bits) / 8;
              pcm[i] +=
                (format === 1
                  ? v.getInt16(k, true) / 32768
                  : v.getFloat32(k, true)) / channels;
            }
          return pcm;
        },
      };
    }
    h.offset = begin + len + (len % 2);
  }
  throw Error("WAV has no audio data.");
}
