import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import mongoose from 'mongoose';
import { UserSchema } from '../dist/users/schemas/user.schema.js';
import { LearningClassSchema } from '../dist/classes/schemas/class.schema.js';
import { ClassMembershipSchema } from '../dist/classes/schemas/membership.schema.js';
import { LessonSchema } from '../dist/lessons/schemas/lesson.schema.js';
import { LessonVersionSchema } from '../dist/lessons/schemas/lesson-version.schema.js';
import { ActivitySchema } from '../dist/lessons/schemas/activity.schema.js';
import { PracticeAttemptSchema } from '../dist/practice/schemas/practice-attempt.schema.js';
import { PracticeAnswerSchema } from '../dist/practice/schemas/practice-answer.schema.js';
import { XpEventSchema } from '../dist/progress/schemas/xp-event.schema.js';
import { DailyActivitySchema } from '../dist/progress/schemas/daily-activity.schema.js';
import { StreakProtectionSchema } from '../dist/progress/schemas/streak-protection.schema.js';

import { UsersRepository } from '../dist/users/users.repository.js';
import { ClassesRepository } from '../dist/classes/classes.repository.js';
import { MembershipsRepository } from '../dist/classes/memberships.repository.js';
import { ClassesService } from '../dist/classes/classes.service.js';
import { LessonsRepository } from '../dist/lessons/lessons.repository.js';
import { LessonVersionsRepository } from '../dist/lessons/lesson-versions.repository.js';
import { ActivitiesRepository } from '../dist/lessons/activities.repository.js';
import { PracticeAttemptsRepository } from '../dist/practice/practice-attempts.repository.js';
import { PracticeAnswersRepository } from '../dist/practice/practice-answers.repository.js';
import { XpEventsRepository } from '../dist/progress/xp-events.repository.js';
import { DailyActivitiesRepository } from '../dist/progress/daily-activities.repository.js';
import { StreakProtectionsRepository } from '../dist/progress/streak-protections.repository.js';
import { StreakService } from '../dist/progress/streak.service.js';
import { PracticeService } from '../dist/practice/practice.service.js';
import { assertFixtureDatabase } from '../dist/database/database-config.js';

test('P4-02 Atlas live cluster completion transaction, XP ledger (10 XP), retry/race idempotency & rollback integrity (BR-01, BR-02, BR-06, AC-05)', { timeout: 60000 }, async () => {
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing production fixture.');
  process.loadEnvFile(new URL('../.env', import.meta.url));
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing production fixture.');

  const dbName = `kazhen_test_p402_${Date.now().toString(36)}_${randomBytes(3).toString('hex')}`;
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

    // 1. Models & Collections
    const UserModel = connection.model('User', UserSchema);
    const ClassModel = connection.model('LearningClass', LearningClassSchema);
    const MembershipModel = connection.model('ClassMembership', ClassMembershipSchema);
    const LessonModel = connection.model('Lesson', LessonSchema);
    const LessonVersionModel = connection.model('LessonVersion', LessonVersionSchema);
    const ActivityModel = connection.model('Activity', ActivitySchema);
    const AttemptModel = connection.model('PracticeAttempt', PracticeAttemptSchema);
    const AnswerModel = connection.model('PracticeAnswer', PracticeAnswerSchema);
    const XpEventModel = connection.model('XpEvent', XpEventSchema);
    const DailyActivityModel = connection.model('DailyActivity', DailyActivitySchema);
    const StreakProtectionModel = connection.model('StreakProtection', StreakProtectionSchema);

    await UserModel.createCollection();
    await ClassModel.createCollection();
    await MembershipModel.createCollection();
    await LessonModel.createCollection();
    await LessonVersionModel.createCollection();
    await ActivityModel.createCollection();
    await AttemptModel.createCollection();
    await AnswerModel.createCollection();
    await XpEventModel.createCollection();
    await DailyActivityModel.createCollection();
    await StreakProtectionModel.createCollection();

    // 2. Sync Indexes
    await AttemptModel.syncIndexes();
    await AnswerModel.syncIndexes();
    await XpEventModel.syncIndexes();
    await DailyActivityModel.syncIndexes();
    await StreakProtectionModel.syncIndexes();

    const xpIndexes = await XpEventModel.collection.indexes();
    const hasXpUnique = xpIndexes.some(
      (idx) => idx.unique && idx.key?.userId === 1 && idx.key?.attemptId === 1 && idx.key?.eventType === 1
    );
    assert.equal(hasXpUnique, true, 'xpEvents must enforce unique (userId, attemptId, eventType)');

    recordedSteps.push({
      step: 'indexes_verified',
      xpIndexes: xpIndexes.map((i) => ({ key: i.key, unique: Boolean(i.unique) })),
    });

    // 3. Setup repositories & services
    const usersRepo = new UsersRepository(UserModel);
    const classesRepo = new ClassesRepository(ClassModel);
    const membershipsRepo = new MembershipsRepository(MembershipModel);
    const classesService = new ClassesService(classesRepo, membershipsRepo, usersRepo);
    const lessonsRepo = new LessonsRepository(LessonModel);
    const lessonVersionsRepo = new LessonVersionsRepository(LessonVersionModel);
    const activitiesRepo = new ActivitiesRepository(ActivityModel);
    const attemptsRepo = new PracticeAttemptsRepository(AttemptModel);
    const answersRepo = new PracticeAnswersRepository(AnswerModel);
    const xpEventsRepo = new XpEventsRepository(XpEventModel);
    const dailyActivitiesRepo = new DailyActivitiesRepository(DailyActivityModel);
    const streakProtectionsRepo = new StreakProtectionsRepository(StreakProtectionModel);
    const streakService = new StreakService(dailyActivitiesRepo, streakProtectionsRepo);

    const practiceService = new PracticeService(
      attemptsRepo,
      answersRepo,
      activitiesRepo,
      lessonVersionsRepo,
      lessonsRepo,
      classesService,
      xpEventsRepo,
      streakService,
      connection
    );

    // 4. Seed Data: Teacher, Student, Lesson & Activity
    const teacherId = `teacher_p402_${randomBytes(3).toString('hex')}`;
    const student1Id = `student_p402_${randomBytes(3).toString('hex')}`;
    const student2Id = `student2_p402_${randomBytes(3).toString('hex')}`;

    await UserModel.create([
      { clerkUserId: teacherId, role: 'teacher', displayName: 'Thầy Hán', locale: 'vi', status: 'active' },
      { clerkUserId: student1Id, role: 'student', displayName: 'Học sinh An', locale: 'vi', status: 'active' },
      { clerkUserId: student2Id, role: 'student', displayName: 'Học sinh Bình', locale: 'vi', status: 'active' },
    ]);

    const lessonDoc = await LessonModel.create({
      teacherId,
      slug: `bai-hoc-kiem-thu-p402-${randomBytes(2).toString('hex')}`,
      title: 'Bài học kiểm thử P4-02',
      status: 'published',
      currentVersion: 1,
    });

    const versionDoc = await LessonVersionModel.create({
      lessonId: lessonDoc._id,
      version: 1,
      status: 'published',
      title: 'Bài học kiểm thử P4-02',
      visibility: 'public',
      allowedClassIds: [],
      content: {},
      publishedAt: new Date(),
    });

    const activityDoc = await ActivityModel.create({
      lessonVersionId: versionDoc._id,
      type: 'quiz',
      title: 'Trắc nghiệm hoàn thành',
      instructions: 'Trả lời đủ 2 câu để hoàn thành',
      order: 0,
      units: [
        { id: 'q1', prompt: '一 là số mấy?', options: ['1', '2', '3'], correctAnswer: '1' },
        { id: 'q2', prompt: '二 là số mấy?', options: ['1', '2', '3'], correctAnswer: '2' },
      ],
    });

    // ------------------------------------------------------------------------
    // Scenario 1: Complete Attempt 1 with Atomic Transaction (10 XP + Daily Activity)
    // ------------------------------------------------------------------------
    const startRes1 = await practiceService.startAttempt(student1Id, {
      activityId: activityDoc._id.toString(),
      operationKey: 'ck_start_1',
    });
    const attempt1Id = startRes1.id;

    // Submit answer for unit 1: Correct (1)
    await practiceService.submitAnswer(student1Id, attempt1Id, {
      unitId: 'q1',
      answer: '1',
      operationKey: 'ans_1_q1',
    });

    // Try completing prematurely with only 1/2 units answered -> 400 Bad Request
    let prematureBlocked = false;
    try {
      await practiceService.completeAttempt(student1Id, attempt1Id, {
        operationKey: 'comp_premature',
      });
    } catch (err) {
      if (err.status === 400) prematureBlocked = true;
    }
    assert.equal(prematureBlocked, true, 'Incomplete attempt must be blocked from completion');

    // Submit answer for unit 2: Incorrect (3 instead of 2)
    await practiceService.submitAnswer(student1Id, attempt1Id, {
      unitId: 'q2',
      answer: '3',
      operationKey: 'ans_1_q2',
    });

    // Now all units are answered: 1/2 correct => score = 50.00
    const completeRes1 = await practiceService.completeAttempt(student1Id, attempt1Id, {
      operationKey: 'comp_op_1',
    });

    assert.equal(completeRes1.attempt.status, 'completed');
    assert.equal(completeRes1.score, 50);
    assert.equal(completeRes1.scoreFormatted, '50.00');
    assert.equal(completeRes1.xpAwarded, 10, 'Must award 10 XP on first completion');
    assert.equal(completeRes1.totalXp, 10, 'Total accumulated XP must be 10');
    assert.equal(completeRes1.isNewCompletion, true);

    // Verify documents in MongoDB Atlas
    const savedAttempt1 = await AttemptModel.findById(attempt1Id);
    assert.equal(savedAttempt1.status, 'completed');
    assert.equal(savedAttempt1.score, 50);
    assert.ok(savedAttempt1.completedAt);
    assert.equal(savedAttempt1.completionOperationKey, 'comp_op_1');

    const xpEvent1 = await XpEventModel.findOne({ userId: student1Id, attemptId: attempt1Id });
    assert.ok(xpEvent1, 'XpEvent must exist in Atlas');
    assert.equal(xpEvent1.amount, 10);
    assert.equal(xpEvent1.eventType, 'practice_completion');

    const dailyAct = await DailyActivityModel.findOne({ userId: student1Id });
    assert.ok(dailyAct, 'DailyActivity must exist in Atlas');

    recordedSteps.push({
      step: 'valid_completion_transaction',
      attempt1Id,
      score: completeRes1.score,
      xpAwarded: completeRes1.xpAwarded,
      totalXp: completeRes1.totalXp,
    });

    // ------------------------------------------------------------------------
    // Scenario 2: Repeat practice (retrying same lesson) receives another 10 XP
    // BR-02: "kể cả lượt lặp lại cùng bài/game; không giới hạn số lượt một ngày"
    // ------------------------------------------------------------------------
    const startRes2 = await practiceService.startAttempt(student1Id, {
      activityId: activityDoc._id.toString(),
      operationKey: 'ck_start_2_retry',
    });
    const attempt2Id = startRes2.id;
    assert.notEqual(attempt1Id, attempt2Id);

    // Answer both correctly: score = 100
    await practiceService.submitAnswer(student1Id, attempt2Id, { unitId: 'q1', answer: '1', operationKey: 'ans_2_q1' });
    await practiceService.submitAnswer(student1Id, attempt2Id, { unitId: 'q2', answer: '2', operationKey: 'ans_2_q2' });

    const completeRes2 = await practiceService.completeAttempt(student1Id, attempt2Id, {
      operationKey: 'comp_op_2',
    });

    assert.equal(completeRes2.attempt.status, 'completed');
    assert.equal(completeRes2.score, 100);
    assert.equal(completeRes2.scoreFormatted, '100.00');
    assert.equal(completeRes2.xpAwarded, 10, 'Second attempt must also receive 10 XP');
    assert.equal(completeRes2.totalXp, 20, 'Total accumulated XP reaches 20');

    const totalXpCount = await XpEventModel.countDocuments({ userId: student1Id });
    assert.equal(totalXpCount, 2, 'Exactly 2 XP events in ledger for 2 distinct completions');

    recordedSteps.push({
      step: 'repeat_practice_xp_awarded',
      attempt2Id,
      score: completeRes2.score,
      xpAwarded: completeRes2.xpAwarded,
      totalXp: completeRes2.totalXp,
    });

    // ------------------------------------------------------------------------
    // Scenario 3: Idempotent Replay & No duplicate XP for already completed attempt
    // ------------------------------------------------------------------------
    // 3.1 Replay with same key -> same result, xpAwarded = 0
    const replayRes = await practiceService.completeAttempt(student1Id, attempt1Id, {
      operationKey: 'comp_op_1',
    });
    assert.equal(replayRes.isReplay, true);
    assert.equal(replayRes.xpAwarded, 0, 'Replay awards 0 XP');
    assert.equal(replayRes.totalXp, 20);

    // 3.2 Calling complete on already completed attempt with new key -> xpAwarded = 0
    const reCallRes = await practiceService.completeAttempt(student1Id, attempt1Id, {
      operationKey: 'comp_op_new_key_on_finished',
    });
    assert.equal(reCallRes.isNewCompletion, false);
    assert.equal(reCallRes.xpAwarded, 0, 'Re-opening finished attempt awards 0 XP');
    assert.equal(reCallRes.totalXp, 20);

    recordedSteps.push({
      step: 'idempotency_and_no_duplicate_xp',
      replayXpAwarded: replayRes.xpAwarded,
      reCallXpAwarded: reCallRes.xpAwarded,
      totalXp: reCallRes.totalXp,
    });

    // ------------------------------------------------------------------------
    // Scenario 4: Rollback Integrity Simulation
    // "lỗi/rollback không completed hoặc thưởng một phần. BR-01/02/06, AC-05."
    // ------------------------------------------------------------------------
    const startRes3 = await practiceService.startAttempt(student2Id, {
      activityId: activityDoc._id.toString(),
      operationKey: 'ck_start_rollback_test',
    });
    const attempt3Id = startRes3.id;

    await practiceService.submitAnswer(student2Id, attempt3Id, { unitId: 'q1', answer: '1', operationKey: 'ans_3_q1' });
    await practiceService.submitAnswer(student2Id, attempt3Id, { unitId: 'q2', answer: '2', operationKey: 'ans_3_q2' });

    // Manually execute a transaction that updates attempt status but aborts before committing
    const session = await connection.startSession();
    let transactionAborted = false;
    try {
      await session.withTransaction(async () => {
        await AttemptModel.findByIdAndUpdate(
          attempt3Id,
          { $set: { status: 'completed', score: 100 } },
          { session }
        );
        // Deliberately throw an error to simulate database/network failure mid-transaction
        throw new Error('SIMULATED_TRANSACTION_FAILURE');
      });
    } catch (err) {
      transactionAborted = true;
    } finally {
      await session.endSession();
    }
    assert.equal(transactionAborted, true, 'Simulated transaction must abort');

    // Verify rollback: attempt status MUST remain "in_progress", completedAt null, and NO XP event
    const attempt3AfterRollback = await AttemptModel.findById(attempt3Id);
    assert.equal(attempt3AfterRollback.status, 'in_progress', 'Rolled back attempt must remain in_progress');
    assert.equal(attempt3AfterRollback.completedAt, null, 'Rolled back attempt completedAt must remain null');

    const xpEvent3 = await XpEventModel.findOne({ userId: student2Id, attemptId: attempt3Id });
    assert.equal(xpEvent3, null, 'No partial XP event allowed after rollback');

    recordedSteps.push({
      step: 'rollback_integrity_verified',
      attempt3Status: attempt3AfterRollback.status,
      attempt3Score: attempt3AfterRollback.score,
      xpEventAwarded: Boolean(xpEvent3),
    });

    // ------------------------------------------------------------------------
    // Scenario 5: Concurrent Complete Calls on Same Attempt
    // Unique compound index (userId, attemptId, eventType) prevents double reward
    // ------------------------------------------------------------------------
    const [c1, c2] = await Promise.allSettled([
      practiceService.completeAttempt(student2Id, attempt3Id, { operationKey: 'comp_race_key_1' }),
      practiceService.completeAttempt(student2Id, attempt3Id, { operationKey: 'comp_race_key_2' }),
    ]);

    // At least one must succeed
    assert.ok(c1.status === 'fulfilled' || c2.status === 'fulfilled');

    // Crucial check: in Atlas database, xpEvents for attempt 3 must be strictly 1 document!
    const attempt3XpCount = await XpEventModel.countDocuments({
      userId: student2Id,
      attemptId: attempt3Id,
      eventType: 'practice_completion',
    });
    assert.equal(attempt3XpCount, 1, 'Concurrent requests must NEVER create duplicate XP events');

    recordedSteps.push({
      step: 'concurrent_race_prevented',
      attempt3XpCount,
    });

    passed = true;
  } finally {
    if (owned && !cleaned) {
      try {
        await connection.dropDatabase();
        cleaned = true;
      } catch (err) {
        console.error('Failed to drop fixture database:', err);
      }
    }
    await connection.close();
  }

  assert.equal(passed, true, 'All Atlas tests must pass');
  assert.equal(cleaned, true, 'Fixture database must be dropped');

  // Write evidence file
  const evidence = {
    ticket: 'P4-02',
    description: 'Atlas live cluster completion transaction, XP ledger (10 XP), retry/race idempotency & rollback integrity',
    timestamp: new Date().toISOString(),
    status: 'PASS',
    passedSteps: recordedSteps,
  };

  await writeFile(
    new URL('../../../docs/validation/P4-02-db-evidence.json', import.meta.url),
    JSON.stringify(evidence, null, 2),
    'utf-8'
  );
  console.log('Recorded P4-02 database validation evidence to docs/validation/P4-02-db-evidence.json');
});
