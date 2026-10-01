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
import { UsersRepository } from '../dist/users/users.repository.js';
import { ClassesRepository } from '../dist/classes/classes.repository.js';
import { MembershipsRepository } from '../dist/classes/memberships.repository.js';
import { ClassesService } from '../dist/classes/classes.service.js';
import { LessonsRepository } from '../dist/lessons/lessons.repository.js';
import { LessonVersionsRepository } from '../dist/lessons/lesson-versions.repository.js';
import { ActivitiesRepository } from '../dist/lessons/activities.repository.js';
import { PracticeAttemptsRepository } from '../dist/practice/practice-attempts.repository.js';
import { PracticeAnswersRepository } from '../dist/practice/practice-answers.repository.js';
import { PracticeService } from '../dist/practice/practice.service.js';
import { assertFixtureDatabase } from '../dist/database/database-config.js';

test('P3-05 Atlas live probe: Personal practice history, resume, and private content protection on class exit (BR-04, BR-05, BR-06)', { timeout: 60000 }, async () => {
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing production fixture.');
  process.loadEnvFile(new URL('../.env', import.meta.url));
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing production fixture.');

  const dbName = `kazhen_test_p305_${Date.now().toString(36)}_${randomBytes(3).toString('hex')}`;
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

    await UserModel.createCollection();
    await ClassModel.createCollection();
    await MembershipModel.createCollection();
    await LessonModel.createCollection();
    await LessonVersionModel.createCollection();
    await ActivityModel.createCollection();
    await AttemptModel.createCollection();
    await AnswerModel.createCollection();

    await UserModel.syncIndexes();
    await ClassModel.syncIndexes();
    await MembershipModel.syncIndexes();
    await LessonModel.syncIndexes();
    await LessonVersionModel.syncIndexes();
    await ActivityModel.syncIndexes();
    await AttemptModel.syncIndexes();
    await AnswerModel.syncIndexes();

    // 2. Repositories & Services Setup
    const usersRepo = new UsersRepository(UserModel);
    const classesRepo = new ClassesRepository(ClassModel);
    const membershipsRepo = new MembershipsRepository(MembershipModel);
    const classesService = new ClassesService(classesRepo, membershipsRepo, usersRepo);
    const lessonsRepo = new LessonsRepository(LessonModel);
    const lessonVersionsRepo = new LessonVersionsRepository(LessonVersionModel);
    const activitiesRepo = new ActivitiesRepository(ActivityModel);
    const attemptsRepo = new PracticeAttemptsRepository(AttemptModel);
    const answersRepo = new PracticeAnswersRepository(AnswerModel);
    const practiceService = new PracticeService(
      attemptsRepo,
      answersRepo,
      activitiesRepo,
      lessonVersionsRepo,
      lessonsRepo,
      classesService
    );

    // 3. Seed Users
    const teacher = await UserModel.create({
      clerkUserId: 'clerk_teacher_p305',
      role: 'teacher',
      displayName: 'Thầy Lâm',
      locale: 'vi',
      status: 'active',
    });

    const studentAlice = await UserModel.create({
      clerkUserId: 'clerk_alice_p305',
      role: 'student',
      displayName: 'Học sinh Mai',
      locale: 'vi',
      status: 'active',
    });

    const studentBob = await UserModel.create({
      clerkUserId: 'clerk_bob_p305',
      role: 'student',
      displayName: 'Học sinh Dũng',
      locale: 'vi',
      status: 'active',
    });

    // 4. Seed Class & Membership
    const classVip = await ClassModel.create({
      teacherId: teacher.clerkUserId,
      name: 'Lớp Luyện Thi HSK3 VIP',
      code: 'KZVIP3',
      status: 'active',
    });

    await MembershipModel.create({
      userId: studentAlice.clerkUserId,
      classId: classVip._id.toString(),
      status: 'approved',
      statusHistory: [
        {
          status: 'approved',
          changedAt: new Date(),
          changedBy: teacher.clerkUserId,
        },
      ],
    });

    // 5. Seed Public Lesson
    const publicLesson = await LessonModel.create({
      teacherId: teacher.clerkUserId,
      title: 'Bài 1: Chào hỏi công khai P3-05',
      slug: 'bai-1-chao-hoi-cong-khai-p305',
      description: 'Dành cho mọi học sinh',
      scope: 'public',
      status: 'published',
      currentVersion: 1,
      publishedVersion: 1,
    });

    const publicVersion = await LessonVersionModel.create({
      lessonId: publicLesson._id.toString(),
      title: 'Bài 1: Chào hỏi công khai P3-05',
      version: 1,
      status: 'published',
      publishedAt: new Date(),
    });

    const publicActivity = await ActivityModel.create({
      lessonVersionId: publicVersion._id.toString(),
      type: 'quiz',
      title: 'Trắc nghiệm Chào hỏi',
      instructions: 'Chọn đáp án đúng',
      order: 0,
      units: [
        {
          id: 'pub_q1',
          prompt: '你好',
          pinyin: 'nǐ hǎo',
          translation: 'Xin chào',
          options: ['Xin chào', 'Tạm biệt'],
          correctAnswer: 'Xin chào',
          explanation: 'Chào hỏi',
        },
      ],
    });

    // 6. Seed Class-Scoped Private Lesson
    const classLesson = await LessonModel.create({
      teacherId: teacher.clerkUserId,
      classId: classVip._id.toString(),
      title: 'Bài riêng: Ngữ pháp HSK3 Lớp VIP',
      slug: 'bai-rieng-ngu-phap-hsk3-lop-vip-p305',
      description: 'Học liệu độc quyền của lớp',
      scope: 'class',
      status: 'published',
      currentVersion: 1,
      publishedVersion: 1,
    });

    const classVersion = await LessonVersionModel.create({
      lessonId: classLesson._id.toString(),
      title: 'Bài riêng: Ngữ pháp HSK3 Lớp VIP',
      version: 1,
      status: 'published',
      publishedAt: new Date(),
    });

    const classActivity = await ActivityModel.create({
      lessonVersionId: classVersion._id.toString(),
      type: 'quiz',
      title: 'Đề thi VIP lớp HSK3',
      instructions: 'Đề độc quyền thành viên lớp',
      order: 0,
      units: [
        {
          id: 'vip_q1',
          prompt: '越来越好',
          pinyin: 'yuè lái yuè hǎo',
          translation: 'Ngày càng tốt',
          options: ['Ngày càng tốt', 'Rất tệ'],
          correctAnswer: 'Ngày càng tốt',
          explanation: 'Cấu trúc 越来越',
        },
        {
          id: 'vip_q2',
          prompt: '一边...一边...',
          pinyin: 'yībiān... yībiān...',
          translation: 'Vừa... vừa...',
          options: ['Vừa... vừa...', 'Trước... sau...'],
          correctAnswer: 'Vừa... vừa...',
          explanation: 'Hành động song song',
        },
      ],
    });

    // Probe 1: Alice completes public attempt -> score 100.00
    const alicePubAttempt = await practiceService.startAttempt(studentAlice.clerkUserId, {
      activityId: publicActivity._id.toString(),
      operationKey: 'alice_pub_start_db',
    });
    const ansPub = await practiceService.submitAnswer(
      studentAlice.clerkUserId,
      alicePubAttempt.id,
      {
        unitId: 'pub_q1',
        answer: 'Xin chào',
        operationKey: 'alice_pub_ans1_db',
      }
    );
    assert.equal(ansPub.scoreFormatted, '100.00');
    recordedSteps.push({
      step: '1_ALICE_PUBLIC_ATTEMPT_COMPLETE',
      attemptId: alicePubAttempt.id,
      score: ansPub.scoreFormatted,
    });

    // Probe 2: Alice starts class attempt while member, answers Q1 -> score 50.00
    const aliceClassAttempt = await practiceService.startAttempt(studentAlice.clerkUserId, {
      activityId: classActivity._id.toString(),
      operationKey: 'alice_class_start_db',
    });
    const ansClass1 = await practiceService.submitAnswer(
      studentAlice.clerkUserId,
      aliceClassAttempt.id,
      {
        unitId: 'vip_q1',
        answer: 'Ngày càng tốt',
        operationKey: 'alice_vip_ans1_db',
      }
    );
    assert.equal(ansClass1.scoreFormatted, '50.00');
    recordedSteps.push({
      step: '2_ALICE_CLASS_ATTEMPT_IN_PROGRESS',
      attemptId: aliceClassAttempt.id,
      score: ansClass1.scoreFormatted,
    });

    // Probe 3: Strict Ownership - Bob cannot read Alice's attempts
    let bobBlocked = false;
    try {
      await practiceService.getAttempt(studentBob.clerkUserId, aliceClassAttempt.id);
    } catch (err) {
      if (err.status === 403) bobBlocked = true;
    }
    assert.equal(bobBlocked, true);
    recordedSteps.push({
      step: '3_STRICT_OWNERSHIP_NON_OWNER_BLOCKED',
      bobBlocked,
    });

    // Probe 4: Alice lists personal history (both public & class accessible)
    const historyBeforeLeave = await practiceService.listUserAttempts(
      studentAlice.clerkUserId,
      { limit: 10, page: 1 }
    );
    assert.equal(historyBeforeLeave.data.length, 2);
    assert.equal(historyBeforeLeave.meta.total, 2);
    const classBefore = historyBeforeLeave.data.find((a) => a.id === aliceClassAttempt.id);
    assert.equal(classBefore.hasContentAccess, true);
    assert.equal(classBefore.contentRestricted, false);
    recordedSteps.push({
      step: '4_HISTORY_BEFORE_LEAVING_CLASS',
      totalAttempts: historyBeforeLeave.meta.total,
      classHasContentAccess: classBefore.hasContentAccess,
    });

    // Probe 5: Alice leaves Class VIP (BR-04)
    await classesService.leaveClass(studentAlice.clerkUserId, classVip._id.toString());
    const membershipDoc = await MembershipModel.findOne({
      userId: studentAlice.clerkUserId,
      classId: classVip._id.toString(),
    }).lean();
    assert.equal(membershipDoc.status, 'left');
    recordedSteps.push({
      step: '5_ALICE_LEAVES_CLASS',
      membershipStatus: membershipDoc.status,
    });

    // Probe 6: Alice resumes/reads class attempt after leaving (BR-04, BR-05, BR-06)
    // Results ARE RETAINED, but private learning material IS REDACTED!
    const attemptAfterLeave = await practiceService.getAttempt(
      studentAlice.clerkUserId,
      aliceClassAttempt.id
    );
    // Preserved student results:
    assert.equal(attemptAfterLeave.attempt.score, 50);
    assert.equal(attemptAfterLeave.attempt.scoreFormatted, '50.00');
    assert.equal(attemptAfterLeave.progress.correctUnits, 1);
    assert.equal(attemptAfterLeave.answers.length, 1);
    // Content protection:
    assert.equal(attemptAfterLeave.hasContentAccess, false);
    assert.equal(attemptAfterLeave.contentRestricted, true);
    assert.ok(attemptAfterLeave.restrictionNotice);
    assert.equal(attemptAfterLeave.activity.units.length, 0); // No questions leaked!
    recordedSteps.push({
      step: '6_RESUME_ATTEMPT_AFTER_LEAVING_PROTECTED',
      scorePreserved: attemptAfterLeave.attempt.scoreFormatted,
      contentRestricted: attemptAfterLeave.contentRestricted,
      unitsLeakedCount: attemptAfterLeave.activity.units.length,
    });

    // Probe 7: Alice cannot submit new answers to private class activity after leaving
    let submitBlockedAfterLeave = false;
    try {
      await practiceService.submitAnswer(studentAlice.clerkUserId, aliceClassAttempt.id, {
        unitId: 'vip_q2',
        answer: 'Vừa... vừa...',
        operationKey: 'alice_after_leave_ans',
      });
    } catch (err) {
      if (err.status === 403) submitBlockedAfterLeave = true;
    }
    assert.equal(submitBlockedAfterLeave, true);
    recordedSteps.push({
      step: '7_SUBMIT_AFTER_LEAVING_BLOCKED',
      submitBlockedAfterLeave,
    });

    // Probe 8: Alice lists personal history after leaving
    const historyAfterLeave = await practiceService.listUserAttempts(
      studentAlice.clerkUserId,
      { limit: 10, page: 1 }
    );
    assert.equal(historyAfterLeave.data.length, 2);
    const classAfter = historyAfterLeave.data.find((a) => a.id === aliceClassAttempt.id);
    assert.equal(classAfter.hasContentAccess, false);
    assert.equal(classAfter.contentRestricted, true);
    assert.equal(classAfter.scoreFormatted, '50.00');
    recordedSteps.push({
      step: '8_HISTORY_AFTER_LEAVING_REFLECTS_RESTRICTION',
      classScoreFormatted: classAfter.scoreFormatted,
      classContentRestricted: classAfter.contentRestricted,
    });

    // Probe 9: Direct verification on Atlas MongoDB Collections
    const dbAliceAttempts = await AttemptModel.find({ userId: studentAlice.clerkUserId }).lean();
    assert.equal(dbAliceAttempts.length, 2);
    const dbClassAttempt = dbAliceAttempts.find((a) => a._id.toString() === aliceClassAttempt.id);
    assert.equal(dbClassAttempt.score, 50);

    recordedSteps.push({
      step: '9_ATLAS_DIRECT_VERIFICATION',
      totalDbAttempts: dbAliceAttempts.length,
      dbClassAttemptScore: dbClassAttempt.score,
    });

    passed = true;

    // Write Evidence JSON
    const evidencePath = new URL('../../../docs/validation/P3-05-db-evidence.json', import.meta.url);
    await writeFile(
      evidencePath,
      JSON.stringify(
        {
          ticket: 'P3-05',
          timestamp: new Date().toISOString(),
          database: dbName,
          passed: true,
          recordedSteps,
        },
        null,
        2
      ),
      'utf8'
    );
  } finally {
    if (owned && !cleaned) {
      await connection.dropDatabase();
      cleaned = true;
    }
    await connection.close();
  }

  assert.equal(passed, true);
  assert.equal(cleaned, true);
});
