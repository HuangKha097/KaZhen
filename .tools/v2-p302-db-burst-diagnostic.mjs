import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';

process.loadEnvFile('apps/api/.env');
assert.notEqual(process.env.NODE_ENV, 'production');
const require = createRequire(resolve('apps/api/package.json'));
const { MongoClient } = require('mongoose').mongo;
const { assertFixtureDatabase } = await import('../apps/api/dist/database/database-config.js');
const runId = `${Date.now().toString(36)}_${randomBytes(3).toString('hex')}`;
const dbName = `kazhen_test_v2p302_${runId}`;
assert.ok(Buffer.byteLength(dbName) <= 38, 'Atlas Free database name limit');
assertFixtureDatabase(dbName, { NODE_ENV: 'test', ENABLE_DB_FIXTURES: 'true' });
assert.notEqual(dbName, process.env.MONGODB_DB_NAME);
const report = { ticket: 'V2-P3-02', runId, at: new Date().toISOString(), dbName,
  environment: 'Controlled indexed DB reads on workstation + actual Atlas; no HTTP, Clerk, application transaction, browser or 4G; diagnostic only',
  phases: [], commands: [], checkoutWaitMs: [], cleanup: {}, gatePassed: false };
const client = new MongoClient(process.env.MONGODB_URI, { monitorCommands: true,
  dbName, maxPoolSize: 30, minPoolSize: 30, serverSelectionTimeoutMS: 15000 });
let phase = 'setup', owned = false;
const pending = new Map(), checkouts = [];
client.on('connectionCheckOutStarted', () => checkouts.push(performance.now()));
client.on('connectionCheckedOut', () => { const start = checkouts.shift(); if (start != null && phase !== 'setup') report.checkoutWaitMs.push(performance.now() - start); });
client.on('commandStarted', e => { if (e.commandName === 'find') pending.set(e.requestId, { phase, start: performance.now() }); });
const finish = (e, failed) => {
  const entry = pending.get(e.requestId); if (!entry) return;
  pending.delete(e.requestId);
  if (entry.phase === 'setup') return;
  report.commands.push({ phase: entry.phase, elapsedMs: performance.now() - entry.start, failed, code: e.failure?.code ?? null });
};
client.on('commandSucceeded', e => finish(e, false));
client.on('commandFailed', e => finish(e, true));
function summary(values) {
  const sorted = values.slice().sort((a, b) => a - b);
  const p = x => { const i = (sorted.length - 1) * x; return sorted.length ? sorted[Math.floor(i)] + (sorted[Math.ceil(i)] - sorted[Math.floor(i)]) * (i % 1) : null; };
  return { count: sorted.length, p50Ms: p(.5), p95Ms: p(.95), maxMs: sorted.at(-1) ?? null };
}
try {
  await client.connect();
  const db = client.db(dbName);
  assert.deepEqual(await db.listCollections().toArray(), []);
  owned = true;
  const rows = db.collection('probe');
  await rows.insertMany(Array.from({ length: 30 }, (_, i) => ({ _id: i, value: `QA_${i}` })));
  const explain = await rows.find({ _id: 0 }).explain('executionStats');
  assert.equal(explain.executionStats.nReturned, 1);
  assert.equal(explain.executionStats.totalDocsExamined, 1);
  report.queryPlan = { winningPlan: explain.queryPlanner.winningPlan, nReturned: explain.executionStats.nReturned,
    docsExamined: explain.executionStats.totalDocsExamined, keysExamined: explain.executionStats.totalKeysExamined,
    executionTimeMillis: explain.executionStats.executionTimeMillis };
  // Prime 30 connections. Each later phase uses the same indexed query and documents.
  await Promise.all(Array.from({ length: 30 }, (_, i) => rows.findOne({ _id: i })));
  for (const [name, concurrency, rounds] of [['serial-30x1', 1, 30], ['burst-30x1', 30, 1], ['burst-30x4', 30, 4], ['burst-30x11', 30, 11], ['burst-30x1-after-idle', 30, 1]]) {
    phase = 'idle';
    await delay(1500); // Explicit diagnostic control, not a user-load pacing workaround.
    phase = name;
    const startedAt = new Date().toISOString(), begin = performance.now();
    const actors = await Promise.all(Array.from({ length: concurrency }, async (_, actor) => {
      const start = performance.now();
      for (let round = 0; round < rounds; round++) {
        const i = concurrency === 1 ? round : actor;
        assert.equal((await rows.findOne({ _id: i })).value, `QA_${i}`);
      }
      return { actor, elapsedMs: performance.now() - start };
    }));
    const commands = report.commands.filter(x => x.phase === name);
    assert.equal(commands.length, concurrency * rounds);
    assert.ok(commands.every(x => !x.failed));
    const result = { name, startedAt, concurrency, rounds, commands: commands.length,
      wallMs: performance.now() - begin, actors, actorTiming: summary(actors.map(x => x.elapsedMs)),
      commandTiming: summary(commands.map(x => x.elapsedMs)), failedCommands: 0 };
    report.phases.push(result);
    console.log(JSON.stringify({ phase: name, wallMs: result.wallMs, actorTiming: result.actorTiming, commandTiming: result.commandTiming }));
  }
  report.passed = true;
} catch (error) {
  report.passed = false;
  report.failure = { name: error.name, code: error.code ?? null,
    authenticationFailure: /auth|authentication/i.test(error.message ?? ''),
    namespaceFailure: /namespace|database name/i.test(error.message ?? '') };
  process.exitCode = 1;
} finally {
  phase = 'cleanup';
  try {
    if (owned) {
      assert.equal(dbName, `kazhen_test_v2p302_${runId}`);
      await client.db(dbName).dropDatabase();
      assert.deepEqual(await client.db(dbName).listCollections().toArray(), []);
      report.cleanup.databaseDropped = true;
    }
  } catch (error) { report.cleanup.error = { name: error.name, code: error.code ?? null }; process.exitCode = 1; }
  await client.close();
  report.checkoutTiming = summary(report.checkoutWaitMs);
  const file = `docs/validation/V2-P3-02-db-burst-${runId}.json`;
  writeFileSync(file, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ file, passed: report.passed, gatePassed: report.gatePassed, cleanup: report.cleanup, checkoutTiming: report.checkoutTiming }));
}
