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
import { ChallengeAttemptsRepository } from '../dist/challenges/challenge-attempts.repository.js';
import { assertFixtureDatabase } from '../dist/database/database-config.js';

test('V2-P1-03 Atlas live cluster: Start race, Atomic lock & OCC Save race', { timeout: 60000 }, async () => {
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing production fixture.');
  process.loadEnvFile(new URL('../.env', import.meta.url));
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing production fixture.');

  const dbName = `kazhen_test_v2p103_${Date.now().toString(36)}_${randomBytes(3).toString('hex')}`;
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

    // 1. Create collections and real indexes on Atlas replica set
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

    const challengesRepo = new WeeklyChallengesRepository(ChallengeModel);
    const attemptsRepo = new ChallengeAttemptsRepository(AttemptModel);

    // 2. Seed class & published challenge
    const teacherId = 'teacher_atlas_v2p103';
    const classId = new Types.ObjectId();
    await ClassModel.create({
      _id: classId,
      teacherId,
      name: 'Lớp Kiểm Thử V2-P1-03 Atlas',
      code: 'KZP103',
      status: 'active',
    });

    const now = new Date();
    const challengeDoc = await challengesRepo.create({
      classId: classId.toString(),
      weekNumber: 40,
      year: 2026,
      title: 'Đề thi Atlas Tuần 40',
      status: 'published',
      startAt: new Date(Date.now() - 3600 * 1000),
      deadline: new Date(Date.now() + 3600 * 1000),
      questions: [
        {
          questionId: 'q-atlas-1',
          prompt: '你好?',
          options: ['Xin chào', 'Tạm biệt'],
          correctIndex: 0,
          explanation: 'Chào hỏi.',
        },
      ],
      version: 1,
      isLocked: false,
      firstAttemptAt: null,
      createdBy: teacherId,
    });

    const challengeId = challengeDoc._id.toString();

    // 3. Test Immutability Atomic Lock on first start
    assert.equal(challengeDoc.isLocked, false);
    const lockedFirst = await challengesRepo.lockChallenge(challengeId, now);
    assert.equal(lockedFirst, true, 'First lock invocation must return true');

    const lockedSecond = await challengesRepo.lockChallenge(challengeId, now);
    assert.equal(lockedSecond, false, 'Subsequent lock invocation must return false (idempotent)');

    const refreshedChallenge = await challengesRepo.findById(challengeId);
    assert.equal(refreshedChallenge.isLocked, true);
    assert.ok(refreshedChallenge.firstAttemptAt instanceof Date);

    recordedSteps.push({
      step: 'atomic_immutability_lock_verified',
      isLocked: refreshedChallenge.isLocked,
      firstAttemptAt: refreshedChallenge.firstAttemptAt,
    });

    // 4. Test Concurrent Start Race (Atlas compound unique index: challengeId + userId)
    const studentId = 'student_atlas_race';
    const startPromises = [
      attemptsRepo.create({
        challengeId,
        classId: classId.toString(),
        userId: studentId,
        status: 'in_progress',
        startedAt: now,
        answers: [],
        revision: 1,
        totalQuestions: 1,
      }),
      attemptsRepo.create({
        challengeId,
        classId: classId.toString(),
        userId: studentId,
        status: 'in_progress',
        startedAt: now,
        answers: [],
        revision: 1,
        totalQuestions: 1,
      }),
    ];

    const startResults = await Promise.allSettled(startPromises);
    const fulfilledStarts = startResults.filter((r) => r.status === 'fulfilled');
    const rejectedStarts = startResults.filter((r) => r.status === 'rejected');

    assert.equal(fulfilledStarts.length, 1, 'Exactly one start insert must succeed');
    assert.equal(rejectedStarts.length, 1, 'Exactly one start insert must be rejected by unique index');
    assert.equal(rejectedStarts[0].reason?.code, 11000, 'Rejection must be E11000 duplicate key error');

    // Verify total attempts in Atlas cluster is strictly 1
    const totalStudentAttempts = await AttemptModel.countDocuments({ challengeId, userId: studentId });
    assert.equal(totalStudentAttempts, 1, 'Only 1 attempt document must exist in Atlas collection');

    const createdAttempt = fulfilledStarts[0].value;
    const attemptId = createdAttempt._id.toString();

    recordedSteps.push({
      step: 'concurrent_start_race_prevented',
      fulfilledCount: fulfilledStarts.length,
      rejectedCount: rejectedStarts.length,
      rejectionCode: rejectedStarts[0].reason?.code,
      totalDocuments: totalStudentAttempts,
    });

    // 5. Test Concurrent Save/Save OCC Race on Atlas replica set
    // Both sessions attempt to update answers starting from revision: 1
    const savePromise1 = attemptsRepo.saveAnswersWithRevision(attemptId, 1, [
      { questionId: 'q-atlas-1', selectedIndex: 0, updatedAt: new Date() },
    ]);
    const savePromise2 = attemptsRepo.saveAnswersWithRevision(attemptId, 1, [
      { questionId: 'q-atlas-1', selectedIndex: 1, updatedAt: new Date() },
    ]);

    const [saveRes1, saveRes2] = await Promise.all([savePromise1, savePromise2]);

    // Exactly one must succeed (returning updated document with revision 2), the other must return null
    const successCount = (saveRes1 !== null ? 1 : 0) + (saveRes2 !== null ? 1 : 0);
    const nullCount = (saveRes1 === null ? 1 : 0) + (saveRes2 === null ? 1 : 0);

    assert.equal(successCount, 1, 'Exactly one concurrent save must succeed at revision 1');
    assert.equal(nullCount, 1, 'The conflicting save must return null (OCC conflict)');

    const updatedDoc = (saveRes1 || saveRes2);
    assert.equal(updatedDoc.revision, 2, 'Revision must be incremented to 2');

    // A subsequent save with the updated revision 2 must succeed and increment to 3
    const nextSave = await attemptsRepo.saveAnswersWithRevision(attemptId, 2, [
      { questionId: 'q-atlas-1', selectedIndex: 0, updatedAt: new Date() },
    ]);
    assert.ok(nextSave !== null);
    assert.equal(nextSave.revision, 3);

    recordedSteps.push({
      step: 'occ_save_race_prevented',
      successCount,
      nullCount,
      finalRevision: nextSave.revision,
    });

    passed = true;
  } finally {
    if (owned && !process.env.KEEP_TEST_DB) {
      await connection.dropDatabase();
      cleaned = true;
    }
    await connection.close();
  }

  assert.equal(passed, true, 'All Atlas database assertions must pass');
  assert.equal(cleaned, true, 'Database fixture must be cleanly dropped');
});
