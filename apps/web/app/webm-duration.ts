/** MediaRecorder WebM commonly omits Duration. Add it to Info for local playback.
 * Provider metadata remains authoritative for submission validation.
 */
export async function addRecordedWebmDuration(blob: Blob, durationMs: number): Promise<Blob> {
  if (!blob.type.includes("webm") || !Number.isFinite(durationMs) || durationMs <= 0) return blob;
  const bytes = new Uint8Array(await blob.arrayBuffer());
  function element(at: number) {
    if (at >= bytes.length || !bytes[at]) return null;
    let idBytes = 1; while (idBytes <= 4 && !(bytes[at] & (0x80 >> (idBytes - 1)))) idBytes++;
    if (idBytes > 4 || at + idBytes >= bytes.length) return null;
    let id = 0; for (let i = 0; i < idBytes; i++) id = id * 256 + bytes[at + i];
    const sizeAt = at + idBytes; let sizeBytes = 1;
    while (sizeBytes <= 8 && !(bytes[sizeAt] & (0x80 >> (sizeBytes - 1)))) sizeBytes++;
    if (sizeBytes > 8 || sizeAt + sizeBytes > bytes.length) return null;
    let size = BigInt(bytes[sizeAt] & (0xff >> sizeBytes));
    for (let i = 1; i < sizeBytes; i++) size = size * 256n + BigInt(bytes[sizeAt + i]);
    const unknown = size === (1n << BigInt(7 * sizeBytes)) - 1n;
    const body = sizeAt + sizeBytes, end = unknown ? bytes.length : body + Number(size);
    if (!Number.isSafeInteger(end) || end > bytes.length) return null;
    return { id, sizeAt, sizeBytes, body, end, unknown };
  }
  function sizeBytes(value: number, count: number) {
    if (BigInt(value) >= (1n << BigInt(7 * count)) - 1n) return null;
    let remaining = BigInt(value); const result = new Uint8Array(count);
    for (let i = count - 1; i >= 0; i--) { result[i] = Number(remaining & 255n); remaining >>= 8n; }
    result[0] |= 0x80 >> (count - 1); return result;
  }
  let segment: ReturnType<typeof element> = null;
  for (let at = 0; at < bytes.length;) { const e = element(at); if (!e) return blob; if (e.id === 0x18538067) { segment = e; break; } at = e.end; }
  if (!segment) return blob;
  for (let at = segment.body; at < segment.end;) {
    const info = element(at); if (!info || info.unknown) return blob;
    // Offsets in SeekHead would need rebuilding. Recorder output needs no SeekHead.
    if (info.id === 0x114d9b74) return blob;
    if (info.id === 0x1549a966) {
      let timecodeScale = 1_000_000;
      for (let childAt = info.body; childAt < info.end;) {
        const child = element(childAt); if (!child || child.end > info.end || child.unknown) return blob;
        if (child.id === 0x4489) return blob; // Existing metadata stays intact.
        if (child.id === 0x2ad7b1) { timecodeScale = 0; for (let i = child.body; i < child.end; i++) timecodeScale = timecodeScale * 256 + bytes[i]; }
        childAt = child.end;
      }
      if (!timecodeScale) return blob;
      const duration = new Uint8Array(11); duration.set([0x44, 0x89, 0x88]);
      new DataView(duration.buffer).setFloat64(3, durationMs * 1_000_000 / timecodeScale, false);
      const newInfoSize = sizeBytes(info.end - info.body + duration.length, info.sizeBytes);
      if (!newInfoSize) return blob;
      const copy = bytes.slice(); copy.set(newInfoSize, info.sizeAt);
      if (!segment.unknown) { const newSegmentSize = sizeBytes(segment.end - segment.body + duration.length, segment.sizeBytes); if (!newSegmentSize) return blob; copy.set(newSegmentSize, segment.sizeAt); }
      return new Blob([copy.slice(0, info.end), duration, copy.slice(info.end)], { type: blob.type });
    }
    at = info.end;
  }
  return blob;
}
