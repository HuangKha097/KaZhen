import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomBytes } from 'node:crypto';
import mongoose, { Types } from 'mongoose';
import { WeeklyChallengeSchema } from '../dist/challenges/schemas/weekly-challenge.schema.js';
import { ChallengeAttemptSchema } from '../dist/challenges/schemas/challenge-attempt.schema.js';
import { LearningClassSchema } from '../dist/classes/schemas/class.schema.js';
import { UserSchema } from '../dist/users/schemas/user.schema.js';
import { WeeklyChallengesRepository } from '../dist/challenges/weekly-challenges.repository.js';
import { assertFixtureDatabase } from '../dist/database/database-config.js';
import { getVietnamWeekDateRange } from '../dist/progress/vietnam-time.js';

test('V2-P1-01 Atlas live cluster Weekly Challenges schemas, indexes & concurrency race', { timeout: 60000 }, async () => {
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing production fixture.');
  process.loadEnvFile(new URL('../.env', import.meta.url));
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing production fixture.');

  const dbName = `kazhen_test_v2p101_${Date.now().toString(36)}_${randomBytes(3).toString('hex')}`;
  assert.notEqual(dbName, process.env.MONGODB_DB_NAME);
  assertFixtureDatabase(dbName, { NODE_ENV: 'test', ENABLE_DB_FIXTURES: 'true' });

  const connection = await mongoose.createConnection(process.env.MONGODB_URI, {
    dbName,
    autoCreate: false,
    autoIndex: false,
    serverSelectionTimeoutMS: 15000,
  }).asPromise();

  let owned = false;
  let passed = false;
  let cleaned = false;
  const recordedSteps = [];

  try {
    assert.equal(connection.name, dbName);
    assert.deepEqual(await connection.db.listCollections().toArray(), []);
    owned = true;

    // 1. Create collections and real unique indexes on Atlas replica set
    const UserModel = connection.model('User', UserSchema);
    const ClassModel = connection.model('LearningClass', LearningClassSchema);
    const ChallengeModel = connection.model('WeeklyChallenge', WeeklyChallengeSchema);
    const AttemptModel = connection.model('ChallengeAttempt', ChallengeAttemptSchema);

    await UserModel.createCollection();
    await UserModel.createIndexes();
    await ClassModel.createCollection();
    await ClassModel.createIndexes();
    await ChallengeModel.createCollection();
    await ChallengeModel.createIndexes();
    await AttemptModel.createCollection();
    await AttemptModel.createIndexes();

    // 2. Verify declared indexes on Atlas replica set
    const challengeIndexes = await ChallengeModel.listIndexes();
    assert.ok(
      challengeIndexes.some(
        (idx) =>
          idx.unique &&
          idx.key?.classId === 1 &&
          idx.key?.weekNumber === 1 &&
          idx.key?.year === 1
      ),
      'weeklychallenges must have compound unique index on (classId, weekNumber, year)'
    );

    assert.ok(
      challengeIndexes.some(
        (idx) =>
          idx.key?.classId === 1 &&
          idx.key?.status === 1 &&
          idx.key?.startAt === 1 &&
          idx.key?.deadline === 1
      ),
      'weeklychallenges must have query index on (classId, status, startAt, deadline)'
    );

    const attemptIndexes = await AttemptModel.listIndexes();
    assert.ok(
      attemptIndexes.some(
        (idx) => idx.unique && idx.key?.challengeId === 1 && idx.key?.userId === 1
      ),
      'challengeattempts must have compound unique index on (challengeId, userId)'
    );

    assert.ok(
      attemptIndexes.some(
        (idx) =>
          idx.key?.challengeId === 1 &&
          idx.key?.status === 1 &&
          idx.key?.score === -1 &&
          idx.key?.durationSeconds === 1
      ),
      'challengeattempts must have leaderboard index on (challengeId, status, score: -1, durationSeconds: 1)'
    );

    assert.ok(
      attemptIndexes.some(
        (idx) =>
          idx.key?.classId === 1 &&
          idx.key?.userId === 1 &&
          idx.key?.status === 1
      ),
      'challengeattempts must have history index on (classId, userId, status)'
    );

    recordedSteps.push({
      step: 'atlas_indexes_verified',
      challengeIndexes: challengeIndexes.map((i) => ({ key: i.key, unique: Boolean(i.unique) })),
      attemptIndexes: attemptIndexes.map((i) => ({ key: i.key, unique: Boolean(i.unique) })),
    });

    // 3. Seed teacher and class
    const teacherId = 'teacher_atlas_test';
    const classId = new Types.ObjectId();
    await ClassModel.create({
      _id: classId,
      teacherId,
      name: 'Lớp Thử Nghiệm V2 Atlas',
      code: 'KZV201',
      status: 'active',
    });

    const repo = new WeeklyChallengesRepository(ChallengeModel);
    const { startAtWindow, deadlineWindow } = getVietnamWeekDateRange(2026, 40);

    // 4. Create first challenge for Week 40 of 2026
    const firstChallenge = await repo.create({
      classId: classId.toString(),
      weekNumber: 40,
      year: 2026,
      title: 'Đề thi tuần 40',
      status: 'draft',
      startAt: startAtWindow,
      deadline: deadlineWindow,
      questions: [
        {
          questionId: 'q1',
          prompt: 'Thử nghiệm Atlas 1',
          options: ['A', 'B'],
          correctIndex: 0,
          explanation: 'Giải thích Atlas 1',
        },
      ],
      version: 1,
      isLocked: false,
      firstAttemptAt: null,
      createdBy: teacherId,
    });
    assert.ok(firstChallenge._id);
    recordedSteps.push({ step: 'first_challenge_created', id: firstChallenge._id.toString() });

    // 5. Unique Race Condition Test on Atlas:
    // Attempting concurrent creation with the exact same (classId, weekNumber: 40, year: 2026)
    const raceResults = await Promise.allSettled([
      repo.create({
        classId: classId.toString(),
        weekNumber: 40,
        year: 2026,
        title: 'Đề thi trùng tuần race 1',
        status: 'draft',
        startAt: startAtWindow,
        deadline: deadlineWindow,
        questions: [],
        version: 1,
        isLocked: false,
        createdBy: teacherId,
      }),
      repo.create({
        classId: classId.toString(),
        weekNumber: 40,
        year: 2026,
        title: 'Đề thi trùng tuần race 2',
        status: 'draft',
        startAt: startAtWindow,
        deadline: deadlineWindow,
        questions: [],
        version: 1,
        isLocked: false,
        createdBy: teacherId,
      }),
    ]);

    // Both concurrent attempts MUST be rejected by Atlas unique index
    const rejectedCount = raceResults.filter((r) => r.status === 'rejected').length;
    assert.equal(rejectedCount, 2, 'Both duplicate attempts must be rejected by Atlas unique index');

    for (const r of raceResults) {
      if (r.status === 'rejected') {
        assert.equal(r.reason.code, 11000, 'Rejection must be MongoDB E11000 duplicate key error');
      }
    }
    recordedSteps.push({ step: 'atlas_unique_race_verified', rejectedCount });

    // 6. Test Atomic Locking Immutability on Atlas
    const lockTime = new Date('2026-09-30T10:00:00.000Z');
    const firstLock = await repo.lockChallenge(firstChallenge._id.toString(), lockTime);
    assert.equal(firstLock, true, 'First lock call must atomically lock the challenge');

    const lockedChallenge = await repo.findById(firstChallenge._id.toString());
    assert.equal(lockedChallenge.isLocked, true);
    assert.equal(lockedChallenge.firstAttemptAt.toISOString(), lockTime.toISOString());

    // Subsequent lock call (idempotent atomic operation)
    const secondLock = await repo.lockChallenge(firstChallenge._id.toString(), new Date());
    assert.equal(secondLock, false, 'Second lock call must be a no-op (modifiedCount === 0)');
    recordedSteps.push({ step: 'atomic_locking_verified', isLocked: true });

    passed = true;
  } finally {
    if (owned && connection.name === dbName) {
      await connection.dropDatabase();
      cleaned = true;
    }
    await connection.close();
  }

  assert.equal(passed, true, 'Live Atlas database test suite must pass');
  assert.equal(cleaned, true, 'Test database must be safely dropped after run');
});
