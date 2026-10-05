import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { readFileSync, writeFileSync } from 'node:fs';
process.loadEnvFile('apps/api/.env');
assert.ok(process.env.CLERK_SECRET_KEY.startsWith('sk_test_'));
const require = createRequire(resolve('apps/api/package.json'));
const { createClerkClient } = require('@clerk/backend');
const mongoose = require('mongoose');
const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
const users = await clerk.users.getUserList({ limit: 100 });
const extraFile = process.argv[2];
if (extraFile) assert.match(extraFile, /^docs\/validation\/V2-P3-02-load-v2p302_[a-z0-9]+_[a-f0-9]{6}\.json$/);
const runs = ['V2-P3-02-load-setup-failure-evidence.json', 'V2-P3-02-load-audio-failure-evidence.json', 'V2-P3-02-load-evidence.json']
  .map(file => JSON.parse(readFileSync(`docs/validation/${file}`, 'utf8')));
if (extraFile) runs.push(JSON.parse(readFileSync(extraFile, 'utf8')));
const runIds = new Set(runs.map(run => run.runId));
const ownedUsers = users.data.filter(user => runIds.has(user.privateMetadata.qaRunId));
assert.equal(ownedUsers.length, 0);
const conn = await mongoose.createConnection(process.env.MONGODB_URI,
  { dbName: 'kazhen_dev', serverSelectionTimeoutMS: 15000 }).asPromise();
try {
  assert.equal(conn.name, 'kazhen_dev');
  const classCount = await conn.db.collection('classes').countDocuments({ name: { $in: runs.map(r => `V2-P3-02 QA ${r.runId}`) } });
  const challengeCount = await conn.db.collection('weeklychallenges').countDocuments({ title: { $in: runs.map(r => `V2-P3-02 QA ${r.runId}`) } });
  assert.equal(classCount, 0); assert.equal(challengeCount, 0);
  const evidence = { ticket: 'V2-P3-02', verifiedAt: new Date().toISOString(),
    clerkUsersAfter: users.totalCount, ownedQaUsersRemaining: ownedUsers.length,
    ownedClassesRemaining: classCount, ownedChallengesRemaining: challengeCount,
    detailedDeletions: runs.map(r => ({ runId: r.runId, cleanup: r.cleanup })) };
  const output = extraFile ? extraFile.replace('V2-P3-02-load-', 'V2-P3-02-cleanup-')
    : 'docs/validation/V2-P3-02-cleanup-evidence.json';
  writeFileSync(output, JSON.stringify(evidence, null, 2) + '\n');
  console.log(JSON.stringify({ clerkUsersAfter: users.totalCount, classCount, challengeCount }));
} finally { await conn.close(); }
