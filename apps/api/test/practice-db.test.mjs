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

test('P3-01 Atlas practice attempts, answers, unique race protection, version snapshots & reload/resume (BR-01, BR-06)', { timeout: 60000 }, async () => {
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing production fixture.');
  process.loadEnvFile(new URL('../.env', import.meta.url));
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing production fixture.');

  const dbName = `kazhen_test_p301_${Date.now().toString(36)}_${randomBytes(3).toString('hex')}`;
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

    // 1. Register Models & Create Collections/Indexes in Atlas
    const UserModel = connection.model('User', UserSchema);
    const ClassModel = connection.model('LearningClass', LearningClassSchema);
    const MembershipModel = connection.model('ClassMembership', ClassMembershipSchema);
    const LessonModel = connection.model('Lesson', LessonSchema);
    const LessonVersionModel = connection.model('LessonVersion', LessonVersionSchema);
    const ActivityModel = connection.model('Activity', ActivitySchema);
    const AttemptModel = connection.model('PracticeAttempt', PracticeAttemptSchema);
    const AnswerModel = connection.model('PracticeAnswer', PracticeAnswerSchema);

    await UserModel.createCollection();
    await UserModel.createIndexes();
    await ClassModel.createCollection();
    await ClassModel.createIndexes();
    await MembershipModel.createCollection();
    await MembershipModel.createIndexes();
    await LessonModel.createCollection();
    await LessonModel.createIndexes();
    await LessonVersionModel.createCollection();
    await LessonVersionModel.createIndexes();
    await ActivityModel.createCollection();
    await ActivityModel.createIndexes();
    await AttemptModel.createCollection();
    await AttemptModel.createIndexes();
    await AnswerModel.createCollection();
    await AnswerModel.createIndexes();

    // 2. Verify declared indexes on Atlas replica set
    const attemptIndexes = await AttemptModel.listIndexes();
    assert.ok(
      attemptIndexes.some(
        (idx) => idx.unique && idx.key?.userId === 1 && idx.key?.creationKey === 1
      ),
      'practiceattempts must have unique compound index on (userId, creationKey)'
    );
    assert.ok(
      attemptIndexes.some(
        (idx) => idx.key?.userId === 1 && idx.key?.createdAt === -1 && idx.key?._id === -1
      ),
      'practiceattempts must have compound history query index on (userId, createdAt, _id)'
    );

    const answerIndexes = await AnswerModel.listIndexes();
    assert.ok(
      answerIndexes.some(
        (idx) => idx.unique && idx.key?.attemptId === 1 && idx.key?.unitId === 1
      ),
      'practiceanswers must have unique compound index on (attemptId, unitId) to lock firstAnswer'
    );
    assert.ok(
      answerIndexes.some(
        (idx) => idx.unique && idx.key?.attemptId === 1 && idx.key?.operationKey === 1
      ),
      'practiceanswers must have unique compound index on (attemptId, operationKey)'
    );

    recordedSteps.push({
      step: 'atlas_indexes_verified',
      attemptIndexes: attemptIndexes.map((i) => i.name),
      answerIndexes: answerIndexes.map((i) => i.name),
    });

    // 3. Initialize Repositories and Services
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

    // 4. Seed Users and Class
    const teacher = await UserModel.create({
      clerkUserId: 'teacher_atlas_p301',
      role: 'teacher',
      displayName: 'Thầy Giáo Atlas',
      locale: 'vi',
      status: 'active',
    });
    const student1 = await UserModel.create({
      clerkUserId: 'student_atlas_p301_1',
      role: 'student',
      displayName: 'Học sinh Atlas 1 (Lớp)',
      locale: 'vi',
      status: 'active',
    });
    const student2 = await UserModel.create({
      clerkUserId: 'student_atlas_p301_2',
      role: 'student',
      displayName: 'Học sinh Atlas 2 (Ngoài lớp)',
      locale: 'vi',
      status: 'active',
    });

    const cls = await ClassModel.create({
      teacherId: teacher.clerkUserId,
      name: 'Lớp Hán Ngữ P3',
      code: 'P30101',
      status: 'active',
    });

    await MembershipModel.create({
      userId: student1.clerkUserId,
      classId: cls._id.toString(),
      status: 'approved',
      statusHistory: [{ status: 'approved', changedAt: new Date(), changedBy: teacher.clerkUserId }],
    });

    // 5. Seed Published Public Lesson with Quiz Activity
    const publicLesson = await LessonModel.create({
      teacherId: teacher.clerkUserId,
      title: 'Bài Học Khởi Đầu',
      slug: 'bai-hoc-khoi-dau',
      description: 'Luyện tập phát âm và chào hỏi',
      scope: 'public',
      classId: null,
      status: 'published',
      currentVersion: 1,
      publishedVersion: 1,
    });

    const publicVersion = await LessonVersionModel.create({
      lessonId: publicLesson._id.toString(),
      version: 1,
      status: 'published',
      title: publicLesson.title,
      description: publicLesson.description,
      visibility: 'public',
      allowedClassIds: [],
      content: { text: '你好' },
      publishedAt: new Date(),
    });

    const publicActivity = await ActivityModel.create({
      lessonVersionId: publicVersion._id.toString(),
      type: 'quiz',
      title: 'Trắc nghiệm Chào Hỏi',
      instructions: 'Chọn đáp án đúng',
      order: 0,
      units: [
        {
          id: 'u1',
          prompt: '你好 là gì?',
          pinyin: 'nǐ hǎo',
          options: ['Xin chào', 'Tạm biệt'],
          correctAnswer: 'Xin chào',
          explanation: 'Lời chào cơ bản trong tiếng Trung.',
          requiresAudio: false,
        },
        {
          id: 'u2',
          prompt: '谢谢 là gì?',
          pinyin: 'xièxie',
          options: ['Cảm ơn', 'Xin lỗi'],
          correctAnswer: 'Cảm ơn',
          explanation: 'Lời cảm ơn trong tiếng Trung.',
          requiresAudio: false,
        },
      ],
    });

    // 6. Test Start Attempt on Atlas
    const startResult = await practiceService.startAttempt(student1.clerkUserId, {
      activityId: publicActivity._id.toString(),
      operationKey: 'atlas_start_key_1',
    });
    assert.ok(startResult.id);
    assert.equal(startResult.userId, student1.clerkUserId);
    assert.equal(startResult.version, 1);
    assert.equal(startResult.status, 'in_progress');
    assert.equal(startResult.score, null);
    recordedSteps.push({ step: 'atlas_start_attempt_success', attemptId: startResult.id });

    // 7. Verify Idempotent Replay on Atlas
    const replayResult = await practiceService.startAttempt(student1.clerkUserId, {
      activityId: publicActivity._id.toString(),
      operationKey: 'atlas_start_key_1',
    });
    assert.equal(replayResult.id, startResult.id);
    const totalAttemptsInDb = await AttemptModel.countDocuments();
    assert.equal(totalAttemptsInDb, 1, 'Replay with same operationKey must not duplicate attempt');
    recordedSteps.push({ step: 'atlas_start_attempt_replay_idempotent' });

    // 8. Verify Conflict on Same Key With Different Payload
    await assert.rejects(
      () =>
        practiceService.startAttempt(student1.clerkUserId, {
          activityId: publicActivity._id.toString(),
          operationKey: 'atlas_start_key_1',
          version: 99, // different version payload
        }),
      (err) => err.status === 409 && err.response?.code === 'OPERATION_KEY_CONFLICT',
      'Different payload with same operation key must throw 409'
    );
    recordedSteps.push({ step: 'atlas_operation_key_conflict_detected' });

    // 9. Atlas Concurrency Race Test on (userId, creationKey)
    const raceKey = 'atlas_race_start_key';
    const racePromises = Array.from({ length: 5 }, () =>
      AttemptModel.create({
        userId: student1.clerkUserId,
        activityId: publicActivity._id.toString(),
        lessonId: publicLesson._id.toString(),
        lessonVersionId: publicVersion._id.toString(),
        version: 1,
        creationKey: raceKey,
        requestFingerprint: 'race_fingerprint',
        status: 'in_progress',
        score: null,
      })
    );
    const raceResults = await Promise.allSettled(racePromises);
    const fulfilled = raceResults.filter((r) => r.status === 'fulfilled');
    const rejected = raceResults.filter((r) => r.status === 'rejected');
    assert.equal(fulfilled.length, 1, 'Exactly one concurrent start attempt must succeed');
    assert.equal(rejected.length, 4, 'Remaining 4 concurrent attempts must fail');
    for (const r of rejected) {
      assert.equal(r.reason?.code, 11000, 'Error must be E11000 duplicate key');
    }
    recordedSteps.push({ step: 'atlas_unique_race_protection_attempts_verified', fulfilled: 1, rejected: 4 });

    // 10. Submit First Answer (BR-01)
    const ans1 = await practiceService.submitAnswer(student1.clerkUserId, startResult.id, {
      unitId: 'u1',
      answer: 'Xin chào',
      operationKey: 'atlas_ans_key_u1',
    });
    assert.equal(ans1.unitId, 'u1');
    assert.equal(ans1.firstAnswer, 'Xin chào');
    assert.equal(ans1.isCorrect, true);
    assert.equal(ans1.isFirstAnswer, true);
    recordedSteps.push({ step: 'atlas_submit_first_answer_success', unitId: 'u1', isCorrect: true });

    // 11. Answer Replay with Same Operation Key
    const ansReplay = await practiceService.submitAnswer(student1.clerkUserId, startResult.id, {
      unitId: 'u1',
      answer: 'Xin chào',
      operationKey: 'atlas_ans_key_u1',
    });
    assert.equal(ansReplay.id, ans1.id);
    assert.equal(ansReplay.firstAnswer, 'Xin chào');
    recordedSteps.push({ step: 'atlas_submit_answer_replay_idempotent' });

    // 12. BR-01 First-Answer Locking on Atlas: retry does NOT overwrite firstAnswer
    const retryAns = await practiceService.submitAnswer(student1.clerkUserId, startResult.id, {
      unitId: 'u1',
      answer: 'Tạm biệt', // different answer
      operationKey: 'atlas_ans_key_u1_retry',
    });
    assert.equal(retryAns.firstAnswer, 'Xin chào', 'First answer in Atlas must not be overwritten (BR-01)');
    assert.equal(retryAns.isFirstAnswer, false);
    const dbAnswer = await AnswerModel.findOne({ attemptId: startResult.id, unitId: 'u1' });
    assert.equal(dbAnswer?.firstAnswer, 'Xin chào', 'DB record must preserve original firstAnswer');
    recordedSteps.push({ step: 'atlas_first_answer_locking_verified', originalAnswerPreserved: 'Xin chào' });

    // 13. Atlas Concurrency Race Test on (attemptId, unitId) unique index
    const raceUnitPromises = Array.from({ length: 5 }, (_, i) =>
      AnswerModel.create({
        attemptId: startResult.id,
        unitId: 'u2',
        firstAnswer: `Option_${i}`,
        isCorrect: i === 0,
        acceptedAt: new Date(),
        operationKey: `race_op_u2_${i}`,
        requestFingerprint: `race_fingerprint_${i}`,
      })
    );
    const raceUnitResults = await Promise.allSettled(raceUnitPromises);
    const unitFulfilled = raceUnitResults.filter((r) => r.status === 'fulfilled');
    const unitRejected = raceUnitResults.filter((r) => r.status === 'rejected');
    assert.equal(unitFulfilled.length, 1, 'Only one answer document per unit can be inserted in Atlas');
    assert.equal(unitRejected.length, 4, 'Remaining 4 concurrent answer insertions must be rejected');
    for (const r of unitRejected) {
      assert.equal(r.reason?.code, 11000, 'Error must be E11000 duplicate key');
    }
    recordedSteps.push({ step: 'atlas_unique_race_protection_answers_verified', fulfilled: 1, rejected: 4 });

    // 14. Reload and Resume (BR-06)
    const resumeState = await practiceService.getAttempt(student1.clerkUserId, startResult.id);
    assert.equal(resumeState.attempt.id, startResult.id);
    assert.equal(resumeState.attempt.status, 'in_progress');
    assert.equal(resumeState.progress.totalUnits, 2);
    assert.equal(resumeState.progress.answeredUnits, 2);
    assert.equal(resumeState.progress.isComplete, true);
    assert.equal(resumeState.answers.length, 2);
    recordedSteps.push({ step: 'atlas_reload_resume_verified', totalUnits: 2, answeredUnits: 2, isComplete: true });

    // 15. Ownership Protection
    await assert.rejects(
      () => practiceService.getAttempt(student2.clerkUserId, startResult.id),
      (err) => err.status === 403 && err.response?.code === 'FORBIDDEN',
      'Non-owner student must be forbidden from reading attempt (403)'
    );
    recordedSteps.push({ step: 'atlas_ownership_protection_verified' });

    // 16. Class Scope Authorization on Atlas (BR-04)
    const classLesson = await LessonModel.create({
      teacherId: teacher.clerkUserId,
      title: 'Bài Học Riêng Của Lớp',
      slug: 'bai-rieng-lop',
      scope: 'class',
      classId: cls._id.toString(),
      status: 'published',
      currentVersion: 1,
      publishedVersion: 1,
    });
    const classVersion = await LessonVersionModel.create({
      lessonId: classLesson._id.toString(),
      version: 1,
      status: 'published',
      title: classLesson.title,
      visibility: 'class',
      allowedClassIds: [cls._id.toString()],
      publishedAt: new Date(),
    });
    const classAct = await ActivityModel.create({
      lessonVersionId: classVersion._id.toString(),
      type: 'matching',
      title: 'Ghép cặp bài lớp',
      order: 0,
      units: [
        { id: 'm1', prompt: '一', correctAnswer: 'Một' },
        { id: 'm2', prompt: '二', correctAnswer: 'Hai' },
      ],
    });

    // Student 2 (outsider) -> 403 Forbidden
    await assert.rejects(
      () =>
        practiceService.startAttempt(student2.clerkUserId, {
          activityId: classAct._id.toString(),
          operationKey: 'outsider_attempt_key',
        }),
      (err) => err.status === 403 && err.response?.code === 'FORBIDDEN',
      'Non-enrolled student must be forbidden from starting class attempt'
    );

    // Student 1 (approved) -> 201 Created
    const classAttempt = await practiceService.startAttempt(student1.clerkUserId, {
      activityId: classAct._id.toString(),
      operationKey: 'approved_class_attempt_key',
    });
    assert.equal(classAttempt.activityId, classAct._id.toString());
    assert.equal(classAttempt.version, 1);
    recordedSteps.push({ step: 'atlas_class_scope_protection_verified' });

    passed = true;
  } finally {
    if (owned) {
      await connection.dropDatabase();
      cleaned = true;
    }
    await connection.close();
  }

  assert.equal(passed, true, 'All Atlas practice attempt & answer checks must pass');
  assert.equal(cleaned, true, 'Atlas test database must be dropped and cleaned up');

  await writeFile(
    new URL('../../../docs/validation/P3-01-db-evidence.json', import.meta.url),
    JSON.stringify(
      {
        scope: 'P3-01 MongoDB Atlas Replica Set live validation for practice attempts, answers, unique race protection, version snapshots, and reload/resume (BR-01, BR-06)',
        recordedAt: new Date().toISOString(),
        database: dbName,
        passed,
        steps: recordedSteps,
      },
      null,
      2
    )
  );
});
