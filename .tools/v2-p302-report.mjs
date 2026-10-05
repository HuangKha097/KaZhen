import { readFileSync, writeFileSync } from 'node:fs';
const rawFile = process.argv[2] ?? 'docs/validation/V2-P3-02-load-evidence.json';
if (!/^docs\/validation\/V2-P3-02-load[-_a-z0-9]*\.json$/.test(rawFile)) throw new Error('Expected ticket-local load evidence');
const raw = JSON.parse(readFileSync(rawFile, 'utf8'));
function summarize(samples) {
  const values = samples.map(s => s.elapsedMs).sort((a, b) => a - b);
  const percentile = p => {
    if (!values.length) return null;
    const index = (values.length - 1) * p;
    const low = Math.floor(index), high = Math.ceil(index);
    return values[low] + (values[high] - values[low]) * (index - low);
  };
  return { count: values.length, p50Ms: percentile(.5), p75Ms: percentile(.75),
    p95Ms: percentile(.95), errors: samples.filter(s => s.status >= 400 || s.error).length };
}
const phase = name => raw.samples.filter(s => s.phase === name);
const submit = phase('submit-near-deadline').filter(s => s.status < 400);
const seen = new Set();
const firstSubmit = [], replaySubmit = [];
for (const sample of submit) {
  (seen.has(sample.actor) ? replaySubmit : firstSubmit).push(sample);
  seen.add(sample.actor);
}
const stream = phase('audio-gateway-bytes').filter(s => s.path === '/media/stream/[redacted-grant]');
const unexpected = raw.samples.filter(s => s.status >= 500 || s.error);
const output = { ticket: 'V2-P3-02', source: rawFile, runId: raw.runId,
  generatedAt: new Date().toISOString(),
  method: 'Linear interpolation at index (n-1)*p; no outliers removed; all HTTP statuses retained',
  environment: raw.environment, totalHttpSamples: raw.samples.length,
  unexpectedHttpErrors: unexpected.length,
  expectedValidationRejects: raw.samples.filter(s => s.status === 400).length,
  unexpectedErrorRate: unexpected.length / raw.samples.length,
  groups: { startRace: summarize(phase('start-race')), save: summarize(phase('save')),
    resume: summarize(phase('resume')), firstValidSubmission: summarize(firstSubmit),
    submissionReplay: summarize(replaySubmit),
    audioGrantThroughFirstRangeBytesAll: summarize(stream),
    audioGrantThroughFirstRangeBytesSuccessful: summarize(stream.filter(s => s.status === 206)),
    beforePublication: summarize(phase('publication-before-deadline')),
    afterPublication: summarize(phase('publication-after-deadline')) },
  audioErrorRate: stream.filter(s => s.status >= 400).length / stream.length,
  audioCodes: [...new Set(stream.filter(s => s.status >= 400).map(s => s.errorCode))],
  burstRates: raw.phases.map(p => ({ phase: p.name, clients: p.clients, requests: p.requests,
    elapsedMs: p.elapsedMs, requestsPerSecond: p.requests / (p.elapsedMs / 1000) })),
  thresholds18A: { conditionsMet: false, formalGatePassed: false,
    labSaveWithin1500Ms: phase('save').length === 30 &&
      phase('save').every(s => s.status === 200) && summarize(phase('save')).p95Ms <= 1500,
    labFirstSubmitWithin1500Ms: firstSubmit.length === 28 &&
      summarize(firstSubmit).p95Ms <= 1500,
    audioPlaying: 'NOT_MEASURED', lcp: 'NOT_MEASURED', inp: 'NOT_MEASURED', cls: 'NOT_MEASURED' },
  limitations: ['Single workstation HTTP clients with real Clerk sessions, not physical 4G/device concurrency',
    'Audio elapsed includes grant and full first 101-byte range read, not browser playing event',
    'Response discard after successful server submit is fault injection, not a physical network outage',
    'Cold start and latest two major browser versions not measured'],
};
const outputFile = rawFile === 'docs/validation/V2-P3-02-load-evidence.json'
  ? 'docs/validation/V2-P3-02-performance-summary.json'
  : rawFile.replace('V2-P3-02-load-', 'V2-P3-02-performance-');
writeFileSync(outputFile, JSON.stringify(output, null, 2) + '\n');
console.log(JSON.stringify(output, null, 2));
