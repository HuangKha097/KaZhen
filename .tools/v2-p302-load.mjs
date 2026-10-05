import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, unlinkSync, existsSync } from 'node:fs';
import { createChallengeSubmission } from '../apps/web/app/challenge-submission.ts';

// Explicitly targets the single verified development preview; never production.
process.loadEnvFile('apps/api/.env');
assert.notEqual(process.env.NODE_ENV, 'production');
const deploymentFile = process.argv[2] ?? 'docs/validation/V2-P3-02-deployment-evidence.json';
assert.match(deploymentFile, /^docs\/validation\/V2-P3-02-[a-z0-9-]+\.json$/);
const deployment = JSON.parse(readFileSync(deploymentFile, 'utf8'));
assert.equal(deployment.backend.status, 'LIVE');
assert.equal(deployment.backend.dbName, 'kazhen_dev');
assert.equal(deployment.backend.nodeEnv, 'preview');
for (const commit of [deployment.backend.commit, deployment.frontend.commit]) assert.match(commit, /^[a-f0-9]{40}$/);
// Backend-only fixes may keep the already deployed frontend. Prove exact source
// identity locally rather than claiming both providers deployed the same commit.
for (const path of ['apps/web', 'package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml']) {
  const object = commit => execFileSync('git', ['rev-parse', `${commit}:${path}`], { encoding: 'utf8' }).trim();
  assert.equal(object(deployment.backend.commit), object(deployment.frontend.commit), `Frontend build input differs: ${path}`);
}
// A historical manifest cannot authorize a new cohort against a changed live deployment.
assert.ok(Date.now() - Date.parse(deployment.recordedAt) >= 0 &&
  Date.now() - Date.parse(deployment.recordedAt) < 15 * 60 * 1000,
  'Reverify live deployment/environment in dashboards and record a fresh manifest before running');
const require = createRequire(resolve('apps/api/package.json'));
const mongoose = require('mongoose');
const { createClerkClient } = require('@clerk/backend');
const cloudinary = require('cloudinary').v2;
const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
assert.ok(process.env.CLERK_SECRET_KEY.startsWith('sk_test_'));
cloudinary.config({ cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY, api_secret: process.env.CLOUDINARY_API_SECRET });
const API = 'https://kazhen-api.onrender.com/api/v1';
const WEB = 'https://ka-zhen.vercel.app';
const runId = `v2p302_${Date.now().toString(36)}_${randomBytes(3).toString('hex')}`;
const evidenceFile = `docs/validation/V2-P3-02-load-${runId}.json`;
const evidence = { ticket: 'V2-P3-02', runId, timestamp: new Date().toISOString(),
  deploymentCommit: deployment.backend.commit, deploymentFile, environment: { api: API, web: WEB, dbName: 'kazhen_dev',
    network: 'Workstation connection, 4G not verified; no throttling',
    client: 'Node HTTP workload, not 30 physical browser/device clients', backendState: 'Warm after deployment and setup' },
  dataset: { students: 30, questions: 3, audio: 'Generated 1-second WAV, real authenticated Cloudinary conversion',
    validSubmitStudents: 28, lateSubmitStudents: 2 }, samples: [], checks: [], phases: [], quota: {}, cleanup: {} };
const owned = { runId, dbName: 'kazhen_dev', users: [], sessions: [], classIds: [], challengeIds: [], assets: [] };
mkdirSync('artifacts', { recursive: true });
const ownershipFile = resolve('artifacts', `${runId}-owned.json`);
const saveOwned = () => writeFileSync(ownershipFile, JSON.stringify(owned, null, 2));
saveOwned();
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const hash = value => createHash('sha256').update(value).digest('hex');
let conn;
let phase = 'setup';
let students = [];
let teacher;
const accounts = new Map();
const check = (name, details = {}) => { evidence.checks.push({ name, ...details }); console.log(name, JSON.stringify(details)); };
function noSecrets(value, fields = ['score', 'rank', 'correctCount', 'correctIndex', 'explanation']) {
  if (!value || typeof value !== 'object') return;
  for (const [key, child] of Object.entries(value)) { assert.ok(!fields.includes(key), `Leaked field: ${key}`); noSecrets(child, fields); }
}
async function token(actor) {
  const account = accounts.get(actor.id);
  if (!account.jwt || JSON.parse(Buffer.from(account.jwt.split('.')[1], 'base64url').toString()).exp * 1000 - Date.now() < 15000) {
    account.jwt = (await clerk.sessions.getToken(account.sessionId)).jwt;
  }
  return account.jwt;
}
async function request(actor, path, method = 'GET', body, expected = 200, extraHeaders = {}) {
  const startedAt = new Date().toISOString();
  const start = performance.now();
  const headers = { 'Content-Type': 'application/json', Origin: WEB,
    ...(actor ? { Authorization: `Bearer ${await token(actor)}` } : {}), ...extraHeaders };
  let response;
  try {
    response = await fetch(API + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(60000) });
    const json = await response.json();
    const result = { status: response.status, data: json.data, error: json.error,
      cacheControl: response.headers.get('cache-control') };
    evidence.samples.push({ phase, actor: actor?.alias ?? 'guest', method, path, startedAt,
      elapsedMs: performance.now() - start, status: response.status, errorCode: json.error?.code ?? null,
      cacheControl: result.cacheControl });
    if (expected !== null) assert.equal(response.status, expected, `${method} ${path} ${json.error?.code ?? response.status}`);
    return result;
  } catch (error) {
    if (!response) evidence.samples.push({ phase, actor: actor?.alias ?? 'guest', method, path, startedAt,
      elapsedMs: performance.now() - start, error: error.name });
    throw error;
  }
}
async function session(actor) {
  const s = await clerk.sessions.createSession({ userId: actor.id });
  owned.sessions.push(s.id); saveOwned(); accounts.set(actor.id, { sessionId: s.id });
  const jwt = await token(actor);
  const claims = JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString());
  assert.equal(new URL(claims.iss).hostname, 'fleet-urchin-2503.clerk.accounts.dev');
}
async function burst(name, action, allowFailures = false) {
  phase = name;
  const started = performance.now();
  const sampleStart = evidence.samples.length;
  const results = await Promise.allSettled(students.map(action));
  evidence.phases.push({ name, clients: students.length, elapsedMs: performance.now() - started,
    requests: evidence.samples.length - sampleStart, fulfilled: results.filter(r => r.status === 'fulfilled').length,
    rejected: results.filter(r => r.status === 'rejected').length });
  const failed = results.find(result => result.status === 'rejected');
  if (failed && !allowFailures) throw failed.reason;
  if (failed) evidence.functionalFailures = [...(evidence.functionalFailures ?? []), {
    phase: name, errors: results.flatMap((r, i) => r.status === 'rejected' ? [{ actor: students[i].alias, error: r.reason.name, message: r.reason.message }] : []),
  }];
  return results.map(result => result.status === 'fulfilled' ? result.value : null);
}
async function until(time) {
  while (Date.now() < time) {
    const remaining = time - Date.now();
    console.log('Waiting for real deadline', Math.ceil(remaining / 1000), 'seconds');
    await delay(Math.min(remaining, 15000));
  }
}
function stats(samples) {
  const a = samples.map(s => s.elapsedMs).sort((a, b) => a - b);
  const p = fraction => { const i = (a.length - 1) * fraction; return a[Math.floor(i)] + (a[Math.ceil(i)] - a[Math.floor(i)]) * (i % 1); };
  return a.length ? { count: a.length, min: a[0], p50: p(.5), p75: p(.75), p95: p(.95), max: a.at(-1) } : { count: 0 };
}
try {
  conn = await mongoose.createConnection(process.env.MONGODB_URI, { dbName: 'kazhen_dev', serverSelectionTimeoutMS: 15000 }).asPromise();
  assert.equal(conn.name, 'kazhen_dev');
  const existing = await clerk.users.getUserList({ limit: 100 });
  evidence.quota.clerkUsersBefore = existing.totalCount;
  try {
    const usage = await cloudinary.api.usage();
    evidence.quota.cloudinaryBefore = { credits: usage.credits, plan: usage.plan, lastUpdated: usage.last_updated };
  } catch (error) { evidence.quota.cloudinaryUsage = { verified: false, status: error.http_code }; }
  const candidates = existing.data.filter(u => ['maven', 'admin'].includes(u.username));
  for (const candidate of candidates) {
    const profile = await conn.db.collection('users').findOne({ clerkUserId: candidate.id, role: 'teacher', status: 'active' });
    if (profile) { teacher = { id: candidate.id, alias: 'teacher' }; break; }
  }
  assert.ok(teacher, 'Existing active QA teacher required; roles are not changed');
  await session(teacher);
  assert.equal((await request(teacher, '/users/me')).data.user.role, 'teacher');
  for (let i = 0; i < 30; i++) {
    const username = `${runId}_${String(i + 1).padStart(2, '0')}`;
    const user = await clerk.users.createUser({ username, password: randomBytes(24).toString('base64url'),
      emailAddress: [`${username}+clerk_test@example.com`],
      firstName: `QA ${i + 1}`, lastName: 'Validation', privateMetadata: { qaTicket: 'V2-P3-02', qaRunId: runId } });
    owned.users.push({ id: user.id, username }); saveOwned();
    const actor = { id: user.id, alias: `s${String(i + 1).padStart(2, '0')}` };
    students.push(actor); await session(actor);
    await request(actor, '/users/me');
    await delay(350);
  }
  assert.equal(new Set(students.map(s => s.id)).size, 30);
  evidence.identities = students.map(actor => ({ alias: actor.alias, clerkUserHash: hash(actor.id),
    clerkSessionHash: hash(accounts.get(actor.id).sessionId) }));
  evidence.quota.clerkUsersWithCohort = (await clerk.users.getUserList({ limit: 1 })).totalCount;
  const cls = (await request(teacher, '/classes', 'POST', { name: `V2-P3-02 QA ${runId}` }, 201)).data;
  owned.classIds.push(cls.id); saveOwned();
  const classId = cls.id;
  await burst('join', actor => request(actor, '/classes/join', 'POST', { code: cls.code }, 201));
  const members = (await request(teacher, `/classes/${classId}/members`)).data;
  assert.equal(members.length, 30);
  for (const member of members) await request(teacher, `/classes/${classId}/members/${member.id}`, 'PATCH', { status: 'approved' });
  const wav = Buffer.alloc(16044);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16000, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(16000, 40);
  for (let i = 0; i < 8000; i++) wav.writeInt16LE(Math.round(Math.sin(i * Math.PI * 880 / 8000) * 5000), 44 + i * 2);
  const asset = (await request(teacher, '/media/upload', 'POST', { fileBase64: wav.toString('base64'),
    mimetype: 'audio/wav', scope: 'class', classId, ownerId: teacher.id }, 201)).data.asset;
  owned.assets.push({ assetId: asset.assetId, publicId: asset.publicId }); saveOwned();
  const { getVietnamIsoWeekAndYear } = await import('../apps/api/dist/progress/vietnam-time.js');
  const now = new Date();
  const deadline = new Date(Math.ceil((now.getTime() + 240000) / 60000) * 60000);
  const questions = [0, 1, 2].map(i => ({ questionId: `q${i + 1}`, prompt: `QA ${i + 1}: 你好 nǐ hǎo`,
    options: ['Xin chào', 'Tạm biệt'], correctIndex: 0, explanation: `Private QA explanation ${i + 1}`,
    ...(i === 0 ? { audioAssetId: asset.assetId } : {}) }));
  const challenge = (await request(teacher, `/classes/${classId}/challenges`, 'POST', {
    ...getVietnamIsoWeekAndYear(now), title: `V2-P3-02 QA ${runId}`, startAt: new Date(now.getTime() - 60000).toISOString(),
    deadline: deadline.toISOString(), questions }, 201)).data;
  owned.challengeIds.push(challenge.id); saveOwned();
  evidence.dataset = { ...evidence.dataset, classId, challengeId: challenge.id, deadline: deadline.toISOString(),
    startAt: challenge.startAt, audioBytes: asset.bytes, audioDuration: asset.duration };
  await request(teacher, `/classes/${classId}/challenges/${challenge.id}/publish`, 'POST', {});
  const path = `/challenges/${challenge.id}`;
  const answerList = questions.map((q, i) => ({ questionId: q.questionId, selectedIndex: i === 2 ? 1 : 0 }));
  const attempts = new Map();
  await burst('start-race', async actor => {
    const both = await Promise.all([request(actor, `${path}/start`, 'POST', {}, null), request(actor, `${path}/start`, 'POST', {}, null)]);
    for (const r of both) { assert.ok([200, 201].includes(r.status)); noSecrets(r.data); assert.equal(r.cacheControl, 'no-store'); }
    assert.equal(both[0].data.id, both[1].data.id); assert.equal(both[0].data.startedAt, both[1].data.startedAt);
    attempts.set(actor.id, both[0].data);
  });
  check('30 distinct students: concurrent start/resume shares one attempt each');
  await burst('save', async (actor, i) => {
    const result = await request(actor, `${path}/attempt`, 'PATCH', { revision: attempts.get(actor.id).revision, answers: i < 28 ? answerList : answerList.slice(0, 2) });
    noSecrets(result.data); assert.equal(result.cacheControl, 'no-store'); attempts.set(actor.id, result.data);
  });
  await burst('resume', async (actor, i) => {
    const result = await request(actor, `${path}/attempt`); noSecrets(result.data);
    assert.equal(result.data.id, attempts.get(actor.id).id); assert.equal(result.data.answers.length, i < 28 ? 3 : 2);
    assert.equal(result.data.startedAt, attempts.get(actor.id).startedAt);
  });
  await burst('audio-gateway-bytes', async actor => {
    const start = performance.now();
    const grant = (await request(actor, `/media/${encodeURIComponent(asset.assetId)}/grant`, 'POST', { userId: actor.id }, 201)).data;
    const url = new URL(grant.streamUrl, new URL(API).origin); assert.equal(url.origin, new URL(API).origin);
    const response = await fetch(url, { headers: { Range: 'bytes=0-100' }, signal: AbortSignal.timeout(30000) });
    const bytes = await response.arrayBuffer();
    let errorCode = null;
    let upstreamStatus = null;
    if (response.status >= 400) {
      try { const body = JSON.parse(Buffer.from(bytes).toString()); errorCode = body.error?.code;
        upstreamStatus = body.error?.message?.match(/status ([0-9]+)/)?.[1] ?? null;
      } catch {}
    }
    evidence.samples.push({ phase, actor: actor.alias, method: 'GET', path: '/media/stream/[redacted-grant]',
      elapsedMs: performance.now() - start, status: response.status, bytes: bytes.byteLength,
      contentRange: response.headers.get('content-range'), errorCode, upstreamStatus });
    assert.equal(response.status, 206); assert.equal(bytes.byteLength, 101);
  }, true);
  check('Audio grant + gateway measured for 30; errors retained; browser playing event NOT_MEASURED');
  await burst('publication-before-deadline', async actor => {
    const result = await request(actor, `${path}/leaderboard`); noSecrets(result.data);
    assert.equal(result.cacheControl, 'no-store'); assert.equal(result.data.status, 'pending_deadline');
    assert.equal(result.data.items.length, 0);
  });
  await until(deadline.getTime() - 25000);
  await Promise.all(students.map(actor => token(actor)));
  await burst('submit-near-deadline', async (actor, i) => {
    if (i >= 28) {
      const incomplete = await request(actor, `${path}/submit`, 'POST', { operationKey: randomUUID(), answers: [] }, 400);
      assert.equal(incomplete.error.code, 'CHALLENGE_INCOMPLETE_SUBMISSION'); return;
    }
    let dropped = false;
    const submission = createChallengeSubmission(async (operationKey, snapshot) => {
      const result = (await request(actor, `${path}/submit`, 'POST', { operationKey, answers: snapshot })).data;
      noSecrets(result);
      if (!dropped) { dropped = true; throw new TypeError('Injected response loss after received committed HTTP response'); }
      return result;
    });
    await assert.rejects(submission.submit(answerList), TypeError);
    const replay = await submission.submit(answerList);
    assert.equal(replay.reward.xpAwarded, 0); assert.equal(replay.reward.isNewReward, false);
  });
  check('30-session submit burst: 28 valid + same-key lost-response retry, 2 incomplete rejects');
  await until(deadline.getTime() + 250);
  phase = 'late-submit';
  for (const actor of students.slice(28)) {
    const late = await request(actor, `${path}/submit`, 'POST', { operationKey: randomUUID(), answers: answerList }, 400);
    assert.equal(late.error.code, 'CHALLENGE_DEADLINE_PASSED');
    const lateSave = await request(actor, `${path}/attempt`, 'PATCH', { revision: attempts.get(actor.id).revision, answers: answerList }, 400);
    assert.equal(lateSave.error.code, 'CHALLENGE_DEADLINE_PASSED');
    const lateStart = await request(actor, `${path}/start`, 'POST', {}, 400);
    assert.equal(lateStart.error.code, 'CHALLENGE_DEADLINE_PASSED');
  }
  await burst('publication-after-deadline', async (actor, i) => {
    const result = await request(actor, `${path}/leaderboard?limit=50`);
    assert.equal(result.cacheControl, 'no-store'); assert.equal(result.data.status, 'published');
    assert.equal(result.data.totalSubmissions, 28); assert.equal(result.data.items.length, 28);
    noSecrets(result.data.items, ['email', 'emailAddress', 'clerkUserId', 'userId', 'answers', 'correctIndex']);
    if (i < 28) assert.equal(result.data.myResult.correctCount, 2);
  });
  const ids = students.map(s => s.id);
  const stored = await conn.db.collection('challengeattempts').find({ challengeId: new mongoose.Types.ObjectId(challenge.id) }).toArray();
  assert.equal(stored.length, 30); assert.equal(new Set(stored.map(a => a.userId)).size, 30);
  const submitted = stored.filter(a => a.status === 'submitted'); assert.equal(submitted.length, 28);
  for (const attempt of submitted) {
    assert.equal(attempt.correctCount, 2); assert.equal(attempt.score, 100 * 2 / 3);
    assert.ok(attempt.submittedAt < deadline);
    assert.equal(attempt.durationSeconds, Math.round((attempt.submittedAt - attempt.startedAt) / 1000));
  }
  const rewards = await conn.db.collection('xpEvents').find({ userId: { $in: ids } }).toArray();
  const daily = await conn.db.collection('dailyActivities').find({ userId: { $in: ids } }).toArray();
  assert.equal(rewards.length, 28); assert.equal(rewards.reduce((sum, r) => sum + r.amount, 0), 280);
  assert.equal(daily.length, 28);
  evidence.integrity = { attempts: stored.length, uniqueAttemptUsers: 30, submitted: submitted.length,
    rewardEvents: rewards.length, xpSum: 280, dailyActivities: daily.length, duplicateAttempts: 0, duplicateRewards: 0 };
  check('Atlas ledger and real timestamps verified', evidence.integrity);
  evidence.functionalPassed = !(evidence.functionalFailures?.length);
  if (!evidence.functionalPassed) process.exitCode = 1;
} catch (error) {
  evidence.functionalPassed = false;
  evidence.failure = { name: error.name, message: error.message, providerStatus: error.status,
    providerCodes: error.errors?.map(e => ({ code: e.code, parameter: e.meta?.paramName })) };
  console.log('QA failed', JSON.stringify(evidence.failure));
  process.exitCode = 1;
} finally {
  const errors = [];
  const clean = async (name, action) => { try { await action(); } catch (e) { errors.push({ name, error: e.name, status: e.status }); } };
  let revoked = 0;
  for (const id of owned.sessions) await clean('owned Clerk session', async () => { await clerk.sessions.revokeSession(id); revoked++; await delay(120); });
  evidence.cleanup.sessionsRevoked = revoked;
  let deletedUsers = 0;
  for (const user of owned.users) await clean('owned Clerk user', async () => {
    const current = await clerk.users.getUser(user.id);
    assert.equal(current.username, user.username); assert.equal(current.privateMetadata.qaRunId, runId);
    await clerk.users.deleteUser(user.id); deletedUsers++; await delay(180);
  });
  evidence.cleanup.qaUsersDeleted = deletedUsers;
  let destroyed = 0;
  for (const asset of owned.assets) await clean('owned Cloudinary audio', async () => {
    const result = await cloudinary.uploader.destroy(asset.publicId, { resource_type: 'video', type: 'authenticated', invalidate: true });
    assert.equal(result.result, 'ok'); destroyed++;
  });
  evidence.cleanup.audioDestroyed = destroyed;
  if (conn) await clean('owned preview records', async () => {
    assert.equal(conn.name, 'kazhen_dev');
    const classIds = owned.classIds.map(id => new mongoose.Types.ObjectId(id));
    const challengeIds = owned.challengeIds.map(id => new mongoose.Types.ObjectId(id));
    for (const id of classIds) {
      const cls = await conn.db.collection('classes').findOne({ _id: id });
      assert.ok(cls?.name.includes(runId)); assert.equal(cls.teacherId, teacher.id);
    }
    const ids = owned.users.map(u => u.id);
    const removals = {};
    for (const [collection, filter] of [
      ['challengeattempts', { challengeId: { $in: challengeIds } }],
      ['weeklychallenges', { _id: { $in: challengeIds } }],
      ['classmemberships', { classId: { $in: owned.classIds } }],
      ['classes', { _id: { $in: classIds } }],
      ['xpEvents', { userId: { $in: ids } }], ['dailyActivities', { userId: { $in: ids } }],
      ['mediagrants', { assetId: { $in: owned.assets.map(a => a.assetId) } }],
      ['mediaassets', { publicId: { $in: owned.assets.map(a => a.publicId) } }],
      ['users', { clerkUserId: { $in: ids } }],
    ]) removals[collection] = (await conn.db.collection(collection).deleteMany(filter)).deletedCount;
    evidence.cleanup.previewRecordsRemoved = removals;
    await conn.close();
  });
  evidence.cleanup.errors = errors;
  const uiCredentialFile = resolve('artifacts', `${runId}-ui.json`);
  if (existsSync(uiCredentialFile)) unlinkSync(uiCredentialFile);
  evidence.statistics = Object.fromEntries([...new Set(evidence.samples.map(s => s.phase))].map(name => [name, stats(evidence.samples.filter(s => s.phase === name))]));
  evidence.httpErrors = evidence.samples.filter(s => s.status >= 400 || s.error).map(s => ({ phase: s.phase, actor: s.actor, status: s.status, code: s.errorCode ?? s.error }));
  evidence.quota.http429 = evidence.samples.filter(s => s.status === 429).length;
  evidence.thresholds18A = { scoringSavingTargetMs: 1500, audioTargetMs: 2000,
    lcp: 'NOT_MEASURED', inp: 'NOT_MEASURED', cls: 'NOT_MEASURED',
    audioPlayingEvent: 'NOT_MEASURED', conditionsMet: false, note: 'HTTP lab measurements; physical 4G/device matrix missing' };
  evidence.finishedAt = new Date().toISOString();
  // Keep every run, including failures; never overwrite the earlier QA evidence.
  writeFileSync(evidenceFile, JSON.stringify(evidence, null, 2) + '\n');
  if (!errors.length) unlinkSync(ownershipFile); else process.exitCode = 1;
  console.log('QA evidence written', JSON.stringify({ evidenceFile, functionalPassed: evidence.functionalPassed, cleanup: evidence.cleanup, statistics: evidence.statistics }));
}
