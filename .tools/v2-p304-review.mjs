// Review saved evidence only. This does not run application QA or contact providers.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = path => readFileSync(resolve(root, path), 'utf8').replace(/^\uFEFF/, '');
const json = path => JSON.parse(read(path)); // Preserve case-sensitive collection names.
const evidence = name => json(`docs/validation/${name}.json`);
const reviewedAt = new Date().toISOString();
const raw = evidence('V2-P3-02-load-v2p302_mutpnyhw_eb2351');
const summary = evidence('V2-P3-02-performance-v2p302_mutpnyhw_eb2351');
const drill = evidence('V2-P3-03-actions-drill');
const retention = evidence('V2-P3-03-final-retention-evidence');
const deployment = evidence('V2-P3-03-deployment-preservation');
const provider = evidence('V2-P3-04-backup-provider-review');
const archive = evidence('V2-P3-04-review-2026-10-04');

function stats(samples) {
  const values = samples.map(s => s.elapsedMs).sort((a, b) => a - b);
  assert(values.length > 0 && values.every(v => Number.isFinite(v) && v >= 0));
  const percentile = p => {
    const index = (values.length - 1) * p;
    const low = Math.floor(index), high = Math.ceil(index);
    return values[low] + (values[high] - values[low]) * (index - low);
  };
  return { count: values.length, p50Ms: percentile(.5), p75Ms: percentile(.75),
    p95Ms: percentile(.95), errors: samples.filter(s => s.status >= 400 || s.error).length };
}
const phase = name => raw.samples.filter(s => s.phase === name);
const seen = new Set(), first = [], replay = [];
for (const sample of phase('submit-near-deadline').filter(s => s.status < 400)) {
  (seen.has(sample.actor) ? replay : first).push(sample);
  seen.add(sample.actor);
}
const streams = phase('audio-gateway-bytes').filter(s => s.path === '/media/stream/[redacted-grant]');
const groups = {
  startRace: stats(phase('start-race')), save: stats(phase('save')),
  resume: stats(phase('resume')), firstValidSubmission: stats(first),
  submissionReplay: stats(replay), audioGrantThroughFirstRangeBytesAll: stats(streams),
  audioGrantThroughFirstRangeBytesSuccessful: stats(streams.filter(s => s.status === 206)),
  beforePublication: stats(phase('publication-before-deadline')),
  afterPublication: stats(phase('publication-after-deadline')),
};
for (const [name, values] of Object.entries(groups)) {
  for (const [key, value] of Object.entries(values)) {
    assert(Math.abs(value - summary.groups[name][key]) < 1e-6, `${name}.${key} differs`);
  }
}
const unexpected = raw.samples.filter(s => s.status >= 500 || s.error).length;
const rejected = raw.samples.filter(s => s.status === 400);
assert.equal(raw.runId, summary.runId);
assert.equal(raw.samples.length, summary.totalHttpSamples);
assert.equal(raw.samples.length, 400);
assert.equal(unexpected, summary.unexpectedHttpErrors);
assert.equal(unexpected, 0);
assert.equal(rejected.length, summary.expectedValidationRejects);
assert.equal(rejected.length, 8);
assert.equal(rejected.filter(s => s.errorCode === 'CHALLENGE_INCOMPLETE_SUBMISSION').length, 2);
assert.equal(streams.length, 30);
assert(streams.every(s => s.status === 206 && s.bytes === 101));
assert.equal(groups.save.count, 30);
assert.equal(first.length, 28);
assert.equal(replay.length, 28);
assert.equal(raw.functionalPassed, true);
assert.equal(summary.thresholds18A.formalGatePassed, false);
assert.equal(summary.thresholds18A.conditionsMet, false);
assert(groups.save.p95Ms > 1500 && groups.firstValidSubmission.p95Ms > 1500);
for (const key of ['audioPlaying', 'lcp', 'inp', 'cls']) {
  assert.equal(summary.thresholds18A[key], 'NOT_MEASURED');
}
assert.equal(raw.identities.length, 30);
assert.equal(raw.identities.filter(i => /^s\d+$/.test(i.alias)).length, 30);
assert.equal(new Set(raw.identities.map(i => i.clerkUserHash)).size, 30);
assert.equal(new Set(raw.identities.map(i => i.clerkSessionHash)).size, 30);
const ledger = raw.checks.find(c => c.name === 'Atlas ledger and real timestamps verified');
for (const [key, value] of Object.entries(raw.integrity)) assert.equal(ledger[key], value);
assert.equal(raw.integrity.attempts, raw.integrity.uniqueAttemptUsers);
assert.equal(raw.integrity.submitted, first.length);
assert.equal(raw.integrity.rewardEvents, first.length);
assert.equal(raw.integrity.dailyActivities, first.length);
assert.equal(raw.integrity.xpSum, first.length * 10);
assert.equal(raw.integrity.duplicateAttempts, 0);
assert.equal(raw.integrity.duplicateRewards, 0);
assert.deepEqual(raw.cleanup.errors, []);
// The cleanup also revokes the teacher fixture session; identities lists students only.
assert.equal(raw.cleanup.sessionsRevoked, raw.identities.length + 1);
assert.equal(raw.cleanup.qaUsersDeleted, 30);

const autosave = evidence('V2-P3-02-autosave-preview-evidence');
const liveUi = evidence('V2-P3-02-resume-live-ui-evidence');
assert.equal(autosave.passed, true);
assert.equal(autosave.checks[0].remainingAnswers, 1);
assert.equal(autosave.checks[1].answers, 3);
assert.equal(autosave.checks[1].attemptIdUnchanged, true);
assert.equal(autosave.checks[1].startedAtUnchanged, true);
assert.equal(autosave.checks[2].answers, 3);
assert.deepEqual(autosave.cleanup.errors, []);
assert.equal(autosave.cleanup.operatorFixtureUntouched, true);
assert.equal(liveUi.questions.length, 3);
assert(liveUi.questions.every(q => q.selected === 'true'));
assert.equal(liveUi.resumeButton.hitIsButton, true);
assert.equal(liveUi.resumeButton.visibleAboveNav, true);
assert(liveUi.resumeButton.buttonBottom < liveUi.resumeButton.navTop);
assert.equal(liveUi.commit, deployment.vercel.restoredCommit);
assert(deployment.render.liveCommitHref.endsWith(raw.deploymentCommit));

const totals = collections => Object.values(collections).reduce((a, c) => ({
  records: a.records + c.documents, indexes: a.indexes + c.indexes,
}), { records: 0, indexes: 0 });
assert.equal(drill.status, 'PASS');
assert.equal(drill.runId, '37204317369');
assert.equal(drill.previewRestore.sourceDatabase, 'kazhen_dev');
assert.equal(drill.previewRestore.sourceFormat, '2.0');
assert.equal(drill.previewRestore.canonicalTypeFidelity, true);
assert.equal(Object.keys(drill.previewRestore.collections).length, 20);
assert.deepEqual(totals(drill.previewRestore.collections), { records: 274, indexes: 61 });
assert.deepEqual(totals(drill.fixtureRestore.collections), { records: 30, indexes: 27 });
assert.deepEqual(drill.fixtureRestore.collections, drill.fixtureBackup.collections);
assert.equal(drill.fixtureRestore.canonicalTypeFidelity, true);
assert.deepEqual(drill.ranking.map(r => r.rank), [1, 1, 3]);
assert.equal(drill.ranking[2].score, 200 / 3);
assert.equal(drill.cleanup.length, 3);
assert(drill.cleanup.every(c => c.dropped && c.namespace.startsWith('kazhen_test_')));
assert(drill.previewRestore.durationMs <= 4 * 3600_000);
assert(drill.previewRestore.rpoAgeMs <= 24 * 3600_000);
assert.equal(retention.successfulCopies, 7);
assert.equal(retention.verified.length, 7);
assert.equal(new Set(retention.verified.map(v => v.artifactId)).size, 7);
assert.equal(new Set(retention.verified.map(v => v.checksum)).size, 7);
assert(retention.verified.every(v => v.sourceDatabase === 'kazhen_dev' &&
  v.authentication === 'AES-256-GCM and SHA256 PASS' && v.workflowConclusion === 'success'));
const restoredArtifact = retention.verified.find(v => String(v.runId) === drill.runId);
assert.equal(restoredArtifact.checksum, drill.previewRestore.checksum);
assert.equal(restoredArtifact.commit, drill.commit);
const latest = retention.verified.reduce((a, b) => Date.parse(a.snapshotStartedAt) >
  Date.parse(b.snapshotStartedAt) ? a : b);
// The stored checkedAt and age were captured in separate clock reads (1ms apart).
assert(Math.abs(Date.parse(retention.checkedAt) - Date.parse(latest.snapshotStartedAt) -
  retention.latestSnapshotAgeMs) <= 2);
assert(retention.latestSnapshotAgeMs <= 24 * 3600_000);
assert.equal(provider.currentAvailabilityVerified, false);
assert.equal(archive.dependencies['V2-P3-03'], 'Backlog');
assert.equal(archive.performance.audioErrors, 5);

const boardPath = 'docs/kanban-v2.md', progressPath = 'docs/validation/V2-P3-04-progress.md';
const board = read(boardPath);
const rows = [...board.matchAll(/^\| (V2-P\d-\d\d) \|.*\| \*\*(Done|Blocked|Backlog)\*\* \|$/gm),
  ...board.matchAll(/^### (V2-P0-\d\d)[\s\S]*?^\*\*Trạng thái:\*\* (Done|Blocked|Backlog) /gm)];
assert.equal(rows.length, 17);
const statuses = Object.fromEntries(rows.map(r => [r[1], r[2]]));
assert.equal(Object.keys(statuses).length, rows.length);
const statusCounts = rows.reduce((counts, row) => {
  counts[row[2]] = (counts[row[2]] ?? 0) + 1;
  return counts;
}, {});
assert.deepEqual(statusCounts, { Backlog: 2, Done: 13, Blocked: 2 });
assert(board.includes('13 ticket V2-P0/V2-P1/V2-P2/V2-P3 **Done**'));
assert(board.includes('2 ticket V2-P4 còn lại **Backlog**'));
const dependencies = Object.fromEntries(['V2-P3-01', 'V2-P3-02', 'V2-P3-03'].map(id => [id, statuses[id]]));
assert.deepEqual(dependencies, { 'V2-P3-01': 'Done', 'V2-P3-02': 'Blocked', 'V2-P3-03': 'Done' });
assert.equal(statuses['V2-P3-04'], 'Blocked');
assert.equal(statuses['V2-P4-01'], 'Backlog');
assert(read(progressPath).includes('CHƯA ĐẠT, không Done'));

let internalLinksChecked = 0;
for (const file of [boardPath, progressPath]) {
  for (const match of read(file).matchAll(/\[[^\]]+\]\(([^)]+)\)/g)) {
    const target = match[1].replace(/^<|>$/g, '').split('#')[0];
    if (!target || /^[a-z]+:/i.test(target)) continue;
    assert(existsSync(resolve(root, dirname(file), target)), `Broken link in ${file}: ${target}`);
    internalLinksChecked++;
  }
}
execFileSync('git', ['diff', '--check', '--', boardPath, progressPath], { cwd: root, stdio: 'pipe' });
const sourcePaths = [
  'AGENTS.md', 'docs/prd.md', 'docs/plan.md', boardPath, progressPath,
  'docs/validation/v2-document-review.md',
  ...['V2-P1-04-progress', 'V2-P2-01-progress', 'V2-P2-04-progress',
    'V2-P3-01-progress', 'V2-P3-01-attempts-db-evidence', 'V2-P3-01-v1-media-db-evidence',
    'V2-P3-02-progress', 'V2-P3-02-load-v2p302_mutpnyhw_eb2351',
    'V2-P3-02-performance-v2p302_mutpnyhw_eb2351', 'V2-P3-02-autosave-preview-evidence',
    'V2-P3-02-resume-live-ui-evidence', 'V2-P3-02-resume-ui-evidence',
    'V2-P3-02-db-burst-muts086y_b334f7', 'V2-P3-03-progress', 'V2-P3-03-actions-drill',
    'V2-P3-03-final-retention-evidence', 'V2-P3-03-actions-runs',
    'V2-P3-03-deployment-preservation', 'V2-P3-04-backup-provider-review',
    'V2-P3-04-review-2026-10-04'].map(name => `docs/validation/${name}.${name.endsWith('progress') ? 'md' : 'json'}`),
  '.github/workflows/backup.yml', '.tools/backup-core.mjs', '.tools/backup.mjs',
  '.tools/restore.mjs', '.tools/backup-retention.mjs', '.tools/v2-p303-drill.mjs',
  '.tools/v2-p304-review.mjs',
];
const sources = sourcePaths.map(path => ({ path,
  sha256: createHash('sha256').update(readFileSync(resolve(root, path))).digest('hex') }));
const output = {
  ticket: 'V2-P3-04', reviewedAt,
  method: 'Saved evidence review and raw percentile recomputation; new read-only GitHub lookup returned 404',
  status: statuses['V2-P3-04'], previewGate: 'NOT_ACHIEVED', phase3ExitGate: 'NOT_ACHIEVED',
  productionGate: 'NOT_VERIFIED', dependencies,
  preview: { backendCommit: raw.deploymentCommit, frontendCommit: liveUi.commit,
    deploymentObservationAt: deployment.checkedAt, dbName: raw.environment.dbName,
    measurementRun: raw.runId, recordedFunctionalPassed: raw.functionalPassed, integrity: raw.integrity },
  performance: { httpSamples: raw.samples.length, unexpectedHttpErrors: unexpected,
    expectedValidationRejects: rejected.length, groups, audioErrors: 0, audioRange206: streams.length,
    formal18AConditionsMet: summary.thresholds18A.conditionsMet,
    audioMetric: 'Grant through first 101 bytes; browser playing NOT_MEASURED',
    measurementLimitations: summary.limitations },
  autosave: { inheritedApiEvidencePassed: autosave.passed, inheritedEmulatedResumePassed: true,
    realDeviceAfterFixVerified: false },
  backup: { inheritedRestoreStatus: drill.status, sourceDatabase: drill.previewRestore.sourceDatabase,
    runId: drill.runId, collections: 20, ...totals(drill.previewRestore.collections),
    rtoMs: drill.previewRestore.durationMs, rpoMs: drill.previewRestore.rpoAgeMs,
    restoredRanks: drill.ranking.map(r => r.rank), successfulCopiesAtObservation: retention.successfulCopies,
    retentionObservationAt: retention.checkedAt, latestSnapshotAt: latest.snapshotStartedAt,
    savedSnapshotAgeAtReviewMs: Date.parse(reviewedAt) - Date.parse(latest.snapshotStartedAt),
    freshnessLimitation: 'Age computed from saved timestamp; no new artifact availability/authentication check',
    currentProviderAvailabilityVerified: provider.currentAvailabilityVerified,
    previewUniqueIndexesVerified: false, fixtureUniqueIndexEvidenceInherited: true,
    cloudinaryBinariesIncluded: false, clerkIdentitiesIncluded: false },
  production: { readiness: 'NOT_VERIFIED', automaticPromotionPausedAtObservation:
    deployment.vercel.automaticProductionPromotionPaused,
    missing: ['Accepted app snapshot', 'Production domain/Clerk keys and issuer/DB indexes and permissions',
      'Email delivery and current tier/quota', 'Production source backup/DR and rollback data verification'] },
  blockers: ['P3-02 lab save and first submission p95 exceed 1500ms',
    'Real device/two-major-version matrix and 30 browser clients on stable 4G incomplete',
    'Browser playing/Web Vitals and separate cold-start evidence missing'],
  decision: { waiverApproved: false, paidTierApproved: false, prdPlanChanged: false, otherTicketsExecuted: false },
  sources,
  validation: { result: 'PASS evidence consistency; ticket gate remains NOT_ACHIEVED',
    boardTicketCount: rows.length, boardTicketIdsUnique: true, statusCounts,
    rawSummaryCountsAndPercentilesMatch: true, sourceHashCount: sources.length,
    internalLinksChecked, brokenInternalLinks: 0, gitDiffCheck: 'PASS', newApplicationTestsRun: false,
    newWorkloadOrBackupRestoreRun: false, providerMutations: false },
};
writeFileSync(resolve(root, 'docs/validation/V2-P3-04-gate-evidence.json'), JSON.stringify(output, null, 2) + '\n');
console.log(JSON.stringify({ ticket: output.ticket, status: output.status, gate: output.previewGate,
  validation: output.validation, saveP95Ms: groups.save.p95Ms,
  firstSubmitP95Ms: groups.firstValidSubmission.p95Ms, backup: output.backup }, null, 2));
