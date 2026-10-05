import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';

process.loadEnvFile('apps/api/.env');
assert.notEqual(process.env.NODE_ENV, 'production');
const require = createRequire(resolve('apps/api/package.json'));
require('reflect-metadata');
const mongoose = require('mongoose');
const load = name => import(`../apps/api/dist/${name}.js`);
const { assertFixtureDatabase } = await load('database/database-config');
const label = process.argv[2] ?? 'baseline';
assert.match(label, /^[a-z0-9-]+$/);
const dbName = `kazhen_test_v2p302_${Date.now().toString(36)}_${randomBytes(3).toString('hex')}`;
assertFixtureDatabase(dbName, { NODE_ENV: 'test', ENABLE_DB_FIXTURES: 'true' });
assert.notEqual(dbName, process.env.MONGODB_DB_NAME);
const report = { ticket: 'V2-P3-02', label, timestamp: new Date().toISOString(), dbName,
  environment: 'Application services on Windows workstation + actual Atlas replica set; synthetic DB-only students, no HTTP/Clerk sessions; not a preview/4G gate',
  dataset: { users: 30, questions: 3 }, commands: [], methods: [], requests: [], cleanup: {} };
let phase = 'setup';
let owned = false;
const conn = await mongoose.createConnection(process.env.MONGODB_URI, { dbName,
  autoCreate: false, autoIndex: false, serverSelectionTimeoutMS: 15000, monitorCommands: true }).asPromise();
const pending = new Map();
conn.getClient().on('commandStarted', event => pending.set(event.requestId,
  { phase, name: event.commandName, collection: event.command[event.commandName], started: performance.now() }));
const finish = (event, failed) => {
  const entry = pending.get(event.requestId); if (!entry) return;
  pending.delete(event.requestId);
  if (entry.phase === 'setup' || entry.phase === 'cleanup') return;
  report.commands.push({ phase: entry.phase, name: entry.name,
    collection: typeof entry.collection === 'string' ? entry.collection : null,
    elapsedMs: performance.now() - entry.started, failed, code: event.failure?.code ?? null });
};
conn.getClient().on('commandSucceeded', event => finish(event, false));
conn.getClient().on('commandFailed', event => finish(event, true));
function instrument(repository, name) {
  for (const method of Object.getOwnPropertyNames(Object.getPrototypeOf(repository))) {
    if (method === 'constructor' || typeof repository[method] !== 'function') continue;
    const original = repository[method].bind(repository);
    repository[method] = async (...args) => {
      const started = performance.now(), atPhase = phase;
      try { return await original(...args); }
      finally { report.methods.push({ phase: atPhase, method: `${name}.${method}`, elapsedMs: performance.now() - started }); }
    };
  }
  return repository;
}
async function burst(name, action) {
  phase = name;
  const results = await Promise.allSettled(Array.from({ length: 30 }, async (_, i) => {
    const started = performance.now();
    try { const result = await action(i); report.requests.push({ phase: name, actor: i, elapsedMs: performance.now() - started, passed: true }); return result; }
    catch (error) { report.requests.push({ phase: name, actor: i, elapsedMs: performance.now() - started, passed: false, code: error.code ?? error.name }); throw error; }
  }));
  const failure = results.find(r => r.status === 'rejected');
  if (failure) throw failure.reason;
  return results.map(r => r.value);
}
try {
  assert.deepEqual(await conn.db.listCollections().toArray(), []); owned = true;
  const definitions = [
    ['Class', 'LearningClass', 'classes/schemas/class.schema', 'LearningClassSchema'],
    ['Membership', 'ClassMembership', 'classes/schemas/membership.schema', 'ClassMembershipSchema'],
    ['Challenge', 'WeeklyChallenge', 'challenges/schemas/weekly-challenge.schema', 'WeeklyChallengeSchema'],
    ['Attempt', 'ChallengeAttempt', 'challenges/schemas/challenge-attempt.schema', 'ChallengeAttemptSchema'],
    ['Xp', 'XpEvent', 'progress/schemas/xp-event.schema', 'XpEventSchema'],
    ['Activity', 'DailyActivity', 'progress/schemas/daily-activity.schema', 'DailyActivitySchema'],
  ];
  const models = {};
  for (const [alias, name, path, schema] of definitions) {
    models[alias] = conn.model(name, (await load(path))[schema]);
    await models[alias].createCollection(); await models[alias].createIndexes();
  }
  const make = async (path, name, model) => instrument(new (await load(path))[name](model), name);
  const weekly = await make('challenges/weekly-challenges.repository', 'WeeklyChallengesRepository', models.Challenge);
  const attempts = await make('challenges/challenge-attempts.repository', 'ChallengeAttemptsRepository', models.Attempt);
  const classes = await make('classes/classes.repository', 'ClassesRepository', models.Class);
  const memberships = await make('classes/memberships.repository', 'MembershipsRepository', models.Membership);
  const xp = await make('progress/xp-events.repository', 'XpEventsRepository', models.Xp);
  const activities = await make('progress/daily-activities.repository', 'DailyActivitiesRepository', models.Activity);
  const { StreakService } = await load('progress/streak.service');
  const { ChallengesService } = await load('challenges/challenges.service');
  const service = new ChallengesService(weekly, attempts, classes, memberships,
    { getPracticePrompts: async () => [] }, xp, new StreakService(activities, {}, xp), conn);
  const cls = await models.Class.create({ teacherId: 'teacher_qa', name: dbName, code: 'TIMING', status: 'active' });
  const classId = cls._id.toString();
  const users = Array.from({ length: 30 }, (_, i) => `fixture_${i}`);
  await models.Membership.insertMany(users.map(userId => ({ userId, classId, status: 'approved' })));
  const questions = Array.from({ length: 3 }, (_, i) => ({ questionId: `q${i}`, prompt: '你好 nǐ hǎo', options: ['A', 'B'], correctIndex: 0, explanation: 'QA' }));
  const challenge = await models.Challenge.create({ classId, weekNumber: 40, year: 2026, title: dbName,
    status: 'published', startAt: new Date(Date.now() - 60000), deadline: new Date(Date.now() + 300000),
    questions, version: 1, isLocked: false, createdBy: 'teacher_qa' });
  const challengeId = challenge._id.toString();
  const answers = questions.map(q => ({ questionId: q.questionId, selectedIndex: 0 }));
  const started = await burst('start-race', i => Promise.all([service.startChallenge(users[i], challengeId), service.startChallenge(users[i], challengeId)]));
  started.forEach(pair => { assert.equal(pair[0].attempt.id, pair[1].attempt.id); assert.equal(String(pair[0].attempt.startedAt), String(pair[1].attempt.startedAt)); });
  await burst('save', i => service.saveAnswers(users[i], challengeId, { revision: 1, answers }));
  await burst('resume', i => service.getAttempt(users[i], challengeId));
  const keys = users.map(() => randomUUID());
  const submitted = await burst('submit', i => service.submitChallenge(users[i], challengeId, { operationKey: keys[i], answers }));
  submitted.forEach(r => assert.equal(r.reward.xpAwarded, 10));
  const replay = await burst('replay', i => service.submitChallenge(users[i], challengeId, { operationKey: keys[i], answers }));
  replay.forEach(r => assert.equal(r.reward.xpAwarded, 0));
  const stored = await models.Attempt.find().lean();
  assert.equal(stored.length, 30); assert.equal(new Set(stored.map(x => x.userId)).size, 30);
  assert.ok(stored.every(x => x.status === 'submitted' && x.score === 100));
  assert.equal(await models.Xp.countDocuments(), 30); assert.equal(await models.Activity.countDocuments(), 30);
  report.integrity = { attempts: 30, submitted: 30, xpEvents: 30, xpSum: 300, dailyActivities: 30, duplicateAttempts: 0, duplicateRewards: 0 };
  report.passed = true;
} catch (error) { report.passed = false; report.failure = { name: error.name, code: error.code }; process.exitCode = 1; }
finally {
  phase = 'cleanup';
  try {
    if (owned) { assert.equal(conn.name, dbName); await conn.dropDatabase(); assert.deepEqual(await conn.db.listCollections().toArray(), []); report.cleanup.databaseDropped = true; }
  } finally { await conn.close(); }
  const summary = values => {
    const sorted = values.slice().sort((a,b) => a-b);
    const p = fraction => { if (!sorted.length) return null; const x = (sorted.length-1)*fraction; return sorted[Math.floor(x)] + (sorted[Math.ceil(x)]-sorted[Math.floor(x)])*(x%1); };
    return { count: sorted.length, p50Ms: p(.5), p95Ms: p(.95) };
  };
  report.summary = Object.fromEntries([...new Set(report.requests.map(r => r.phase))].map(name => [name, {
    ...summary(report.requests.filter(r => r.phase === name).map(r => r.elapsedMs)),
    commands: report.commands.filter(r => r.phase === name).length,
    failedCommands: report.commands.filter(r => r.phase === name && r.failed).length,
  }]));
  report.methodSummary = Object.fromEntries([...new Set(report.methods.map(r => r.method))].map(name => [name, summary(report.methods.filter(r => r.method === name).map(r => r.elapsedMs))]));
  writeFileSync(`docs/validation/V2-P3-02-db-timing-${label}.json`, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ passed: report.passed, summary: report.summary, methods: report.methodSummary, cleanup: report.cleanup }));
}
