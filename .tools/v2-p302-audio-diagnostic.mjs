import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';

process.loadEnvFile('apps/api/.env');
assert.notEqual(process.env.NODE_ENV, 'production');
const require = createRequire(resolve('apps/api/package.json'));
const cloudinary = require('cloudinary').v2;
cloudinary.config({ cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY, api_secret: process.env.CLOUDINARY_API_SECRET });
const runId = `v2p302_audio_${randomUUID()}`;
const report = { ticket: 'V2-P3-02', runId, startedAt: new Date().toISOString(),
  environment: 'Direct Cloudinary from Windows workstation, not Render gateway or browser/4G',
  dataset: 'One newly generated 1-second WAV and its authenticated MP3 rendition', samples: [], cleanup: {} };
const wav = Buffer.alloc(16044);
wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16);
wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16000, 28);
wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(16000, 40);
for (let i = 0; i < 8000; i++) wav.writeInt16LE(Math.round(Math.sin(i * Math.PI * 880 / 8000) * 5000), 44 + i * 2);
let asset;
async function probe(phase, index, delivery = 'download-api') {
  const url = delivery === 'download-api' ? cloudinary.utils.private_download_url(asset.public_id, 'mp3', {
    resource_type: 'video', type: 'authenticated', expires_at: Math.floor(Date.now() / 1000) + 60,
  }) : cloudinary.url(asset.public_id, { resource_type: 'video', type: 'authenticated',
    secure: true, sign_url: delivery !== 'unsigned-cdn', format: 'mp3' });
  const started = performance.now();
  try {
    const response = await fetch(url, { headers: { Range: 'bytes=0-100' }, signal: AbortSignal.timeout(30000) });
    const headersMs = performance.now() - started;
    const body = await response.arrayBuffer();
    // Only safe provider diagnostics; never retain signed URLs, credentials or audio bytes.
    const providerError = response.headers.get('x-cld-error');
    const safeError = providerError?.replace(/https?:\/\/\S+/g, '[redacted-url]').replace(/(?:signature|api_key)=[^\s&]+/g, '[redacted]');
    const sample = { phase, index, delivery, status: response.status, headersMs, elapsedMs: performance.now() - started,
      bytes: body.byteLength, contentRange: response.headers.get('content-range'),
      providerError: safeError ?? null, retryAfter: response.headers.get('retry-after') };
    report.samples.push(sample);
    console.log(JSON.stringify(sample));
  } catch (error) {
    report.samples.push({ phase, index, error: error.name, elapsedMs: performance.now() - started });
  }
}
try {
  asset = await cloudinary.uploader.upload(`data:audio/wav;base64,${wav.toString('base64')}`, {
    resource_type: 'video', type: 'authenticated', public_id: `kazhen_audio/${runId}`, eager: [{ format: 'mp3' }],
  });
  assert.equal(asset.public_id, `kazhen_audio/${runId}`);
  await probe('serial-before', 0);
  await Promise.allSettled(Array.from({ length: 30 }, (_, i) => probe('burst-30', i)));
  await probe('serial-after', 0);
  if (process.argv.includes('--compare-cdn')) {
    await probe('unsigned-cdn-denied', 0, 'unsigned-cdn');
    await probe('signed-cdn-serial', 0, 'signed-cdn');
    await Promise.allSettled(Array.from({ length: 30 }, (_, i) => probe('signed-cdn-burst-30', i, 'signed-cdn')));
  }
} catch (error) {
  report.failure = { name: error.name ?? error.error?.name, status: error.http_code ?? error.error?.http_code,
    code: error.code ?? error.error?.code, type: typeof error,
    message: String(error.message ?? error.error?.message ?? 'No provider message')
      .replace(/https?:\/\/\S+/g, '[redacted-url]').replace(/(?:signature|api_key)=[^\s&]+/g, '[redacted]') };
  process.exitCode = 1;
} finally {
  if (asset) {
    try {
      const result = await cloudinary.uploader.destroy(asset.public_id, { resource_type: 'video', type: 'authenticated', invalidate: true });
      report.cleanup.assetDestroyed = result.result === 'ok';
      assert.equal(result.result, 'ok');
    } catch (error) { report.cleanup.error = { name: error.name, status: error.http_code }; process.exitCode = 1; }
  }
  report.finishedAt = new Date().toISOString();
  report.failures = report.samples.filter(s => s.error || (s.delivery === 'unsigned-cdn'
    ? ![401, 403, 404].includes(s.status) : s.status !== 206 || s.bytes !== 101)).length;
  const suffix = process.argv.includes('--compare-cdn') ? 'audio-delivery-comparison' : 'audio-diagnostic';
  writeFileSync(`docs/validation/V2-P3-02-${suffix}.json`, JSON.stringify(report, null, 2) + '\n');
  if (report.failures) process.exitCode = 1;
}
