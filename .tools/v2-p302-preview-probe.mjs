import { writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

// Read-only availability checks of the preview URLs recorded in P5-01.
// This does not assert deployment provenance, performance or authenticated QA.
const web = 'https://ka-zhen.vercel.app';
const api = 'https://kazhen-api.onrender.com/api/v1';
const evidence = {
  ticket: 'V2-P3-02', timestamp: new Date().toISOString(),
  scope: 'Read-only preview prerequisite probes', samples: [],
  network: 'Workstation network; 4G and backend warm/cold state not verified',
  deploymentVerified: false, authenticatedStudents: 0, thresholds18A: 'NOT_MEASURED',
};
async function probe(name, url, options = {}) {
  const startedAt = new Date().toISOString();
  const started = performance.now();
  try {
    const response = await fetch(url, { ...options, signal: AbortSignal.timeout(60000) });
    const body = await response.text();
    let errorCode = null;
    try { errorCode = JSON.parse(body)?.error?.code ?? null; } catch {}
    evidence.samples.push({ name, url, method: options.method ?? 'GET', startedAt,
      status: response.status, elapsedMs: Math.round((performance.now() - started) * 100) / 100,
      bytes: Buffer.byteLength(body), bodySha256: createHash('sha256').update(body).digest('hex'), errorCode,
      contentType: response.headers.get('content-type'), cacheControl: response.headers.get('cache-control'),
      allowedOrigin: response.headers.get('access-control-allow-origin'),
      v2MentionInHtml: name === 'web' ? /weekly-challenges|Weekly Challenge|Thử thách tuần/.test(body) : undefined,
    });
  } catch (error) {
    evidence.samples.push({ name, url, startedAt, elapsedMs: Math.round(performance.now() - started),
      error: error.name, cause: error.cause?.code ?? null });
  }
}
// Initial and subsequent samples remain separate; latency alone cannot prove cold start.
await probe('api-initial-health', `${api}/health`, { headers: { Origin: web } });
await probe('api-subsequent-health', `${api}/health`, { headers: { Origin: web } });
await probe('web', web);
await probe('web-sign-in', `${web}/sign-in`);
await probe('v2-route-unauthenticated', `${api}/challenges/000000000000000000000000/attempt`);
await probe('cors-preflight', `${api}/health`, { method: 'OPTIONS', headers: {
  Origin: web, 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'Authorization',
} });
writeFileSync('docs/validation/V2-P3-02-preview-probe-evidence.json', JSON.stringify(evidence, null, 2) + '\n');
console.log(JSON.stringify(evidence, null, 2));
