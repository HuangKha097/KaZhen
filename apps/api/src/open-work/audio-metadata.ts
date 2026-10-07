import { BadRequestException, HttpException } from "@nestjs/common";

export function inspectStoredAudio(buffer: Buffer, format: string, providerCodec: string | null, providerDuration: number | null) {
  let codec = providerCodec, durationSeconds = providerDuration;
  const invalid = () => { throw new BadRequestException({ code: "OPEN_CONTENT_INVALID", message: "Stored audio could not be decoded." }); };
  if (format === "wav") {
    if (buffer.length < 44 || buffer.toString("ascii", 0, 4) !== "RIFF" || buffer.toString("ascii", 8, 12) !== "WAVE") invalid();
    let blockAlign = 0, sampleRate = 0, dataBytes = 0;
    for (let at = 12; at + 8 <= buffer.length;) {
      const chunk = buffer.toString("ascii", at, at + 4), length = buffer.readUInt32LE(at + 4), start = at + 8;
      if (start + length > buffer.length) invalid();
      if (chunk === "fmt ") {
        if (length < 16) invalid();
        let encoding = buffer.readUInt16LE(start);
        const channels = buffer.readUInt16LE(start + 2), bits = buffer.readUInt16LE(start + 14);
        sampleRate = buffer.readUInt32LE(start + 4); blockAlign = buffer.readUInt16LE(start + 12);
        if (encoding === 0xfffe && length >= 40) encoding = buffer.readUInt16LE(start + 24);
        codec = encoding === 1 && bits === 16 ? "pcm_s16le" : encoding === 1 && bits === 24 ? "pcm_s24le" : encoding === 3 && bits === 32 ? "pcm_f32le" : null;
        if (!channels || !sampleRate || blockAlign !== channels * bits / 8) invalid();
      }
      if (chunk === "data") dataBytes += length;
      at = start + length + (length % 2);
    }
    if (!blockAlign || !dataBytes || dataBytes % blockAlign) invalid();
    durationSeconds = dataBytes / blockAlign / sampleRate;
  } else if (format === "webm" || format === "mka") {
    // Cloudinary may classify a browser WebM as MKA. Verify the original's
    // DocType and Opus codec signature instead of inventing metadata.
    if (!buffer.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])) || !buffer.subarray(0, 256).includes(Buffer.from("webm")) || !buffer.includes(Buffer.from("OpusHead"))) invalid();
    codec = "opus";
  } else if (!codec && format === "mp3") codec = "mp3";
  else if (!codec && ["mp4", "m4a"].includes(format)) {
    // Provider has already decoded the file. Inspect the stored audio sample
    // description when its Admin response omits the codec.
    const walk = (start: number, end: number): string | null => {
      for (let at = start; at + 8 <= end;) {
        const size = buffer.readUInt32BE(at), type = buffer.toString("ascii", at + 4, at + 8);
        if (size < 8 || at + size > end) return null;
        if (["moov", "trak", "mdia", "minf", "stbl"].includes(type)) { const found = walk(at + 8, at + size); if (found) return found; }
        if (type === "stsd" && size >= 24) {
          const sample = buffer.toString("ascii", at + 20, at + 24);
          if (sample === "mp4a") return "aac";
          if (sample === "Opus") return "opus";
        }
        at += size;
      }
      return null;
    };
    codec = walk(0, buffer.length);
  }
  if (!codec) throw new HttpException({ code: "OPEN_MEDIA_TYPE_UNSUPPORTED", message: "Audio codec is unsupported." }, 415);
  if (!Number.isFinite(durationSeconds) || !durationSeconds || durationSeconds <= 0) invalid();
  return { codec, durationSeconds };
}
