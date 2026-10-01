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

test('P3-02 Atlas practice scoring on 100-point scale, trusted feedback, unit grading & 2-decimal display (BR-01, FR-04, FR-09)', { timeout: 60000 }, async () => {
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing production fixture.');
  process.loadEnvFile(new URL('../.env', import.meta.url));
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing production fixture.');

  const dbName = `kazhen_test_p302_${Date.now().toString(36)}_${randomBytes(3).toString('hex')}`;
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

    // 2. Initialize Repositories and Services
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

    // 3. Seed User
    const student = await UserModel.create({
      clerkUserId: 'student_atlas_p302',
      role: 'student',
      displayName: 'Học sinh Thi Thật',
      locale: 'vi',
      status: 'active',
    });

    // 4. Seed Lesson with 20 Units
    const twentyUnits = Array.from({ length: 20 }, (_, i) => {
      const num = i + 1;
      return {
        id: `u${num}`,
        prompt: `Câu hỏi ${num}?`,
        pinyin: `câu ${num}`,
        options: [`Đúng ${num}`, `Sai ${num}`],
        correctAnswer: `Đúng ${num}`,
        explanation: `Giải thích chuẩn xác cho câu ${num}.`,
        requiresAudio: false,
      };
    });

    const lesson = await LessonModel.create({
      teacherId: 'teacher_atlas_p302',
      title: 'Bài luyện 20 câu kiểm tra điểm',
      slug: 'bai-luyen-20-cau',
      description: 'Kiểm tra thang điểm 100 trên Atlas',
      scope: 'public',
      classId: null,
      status: 'published',
      currentVersion: 1,
      publishedVersion: 1,
    });

    const lessonVersion = await LessonVersionModel.create({
      lessonId: lesson._id.toString(),
      version: 1,
      status: 'published',
      title: lesson.title,
      description: lesson.description,
      visibility: 'public',
      allowedClassIds: [],
      content: {},
      publishedAt: new Date(),
    });

    const activity = await ActivityModel.create({
      lessonVersionId: lessonVersion._id.toString(),
      type: 'quiz',
      title: 'Trắc nghiệm 20 câu',
      instructions: 'Trả lời đầy đủ',
      order: 0,
      units: twentyUnits,
    });

    // 5. Start Attempt
    const startResult = await practiceService.startAttempt(student.clerkUserId, {
      activityId: activity._id.toString(),
      operationKey: 'atlas_p302_start_key',
    });
    assert.ok(startResult.id);
    assert.equal(startResult.score, null);
    assert.equal(startResult.scoreFormatted, null);
    recordedSteps.push({ step: 'atlas_start_attempt', attemptId: startResult.id });

    // 6. Submit 17 Correct Answers and 3 Incorrect Answers (17/20 = 85)
    // u1..u17: correct ('Đúng i')
    // u18..u20: incorrect ('Sai i')
    for (let i = 1; i <= 17; i++) {
      const ans = await practiceService.submitAnswer(student.clerkUserId, startResult.id, {
        unitId: `u${i}`,
        answer: `Đúng ${i}`,
        operationKey: `op_ans_u${i}`,
      });
      assert.equal(ans.isCorrect, true);
      assert.equal(ans.scoreUnits, 1);
      assert.equal(ans.correctAnswer, `Đúng ${i}`);
      assert.equal(ans.explanation, `Giải thích chuẩn xác cho câu ${i}.`);
      assert.equal(ans.feedback.isCorrect, true);
    }

    for (let i = 18; i <= 20; i++) {
      const ans = await practiceService.submitAnswer(student.clerkUserId, startResult.id, {
        unitId: `u${i}`,
        answer: `Sai ${i}`,
        operationKey: `op_ans_u${i}`,
      });
      assert.equal(ans.isCorrect, false);
      assert.equal(ans.scoreUnits, 0); // sai = 0, no partial!
      assert.equal(ans.correctAnswer, `Đúng ${i}`);
      assert.equal(ans.feedback.isCorrect, false);
    }

    // 7. Verify score on MongoDB Atlas (17/20 = 85.00)
    const dbAttempt = await AttemptModel.findById(startResult.id);
    assert.equal(dbAttempt.score, 85, 'Attempt score on MongoDB Atlas must be exactly 85');
    recordedSteps.push({
      step: 'atlas_20_units_17_correct_verified',
      scoreInDb: dbAttempt.score,
      expectedScore: 85,
    });

    // 8. Verify getAttempt reload/resume on Atlas
    const resume = await practiceService.getAttempt(student.clerkUserId, startResult.id);
    assert.equal(resume.progress.totalUnits, 20);
    assert.equal(resume.progress.answeredUnits, 20);
    assert.equal(resume.progress.correctUnits, 17);
    assert.equal(resume.progress.incorrectUnits, 3);
    assert.equal(resume.progress.score, 85);
    assert.equal(resume.progress.scoreFormatted, '85.00');
    assert.equal(resume.attempt.score, 85);
    assert.equal(resume.attempt.scoreFormatted, '85.00');
    recordedSteps.push({
      step: 'atlas_resume_progress_and_formatting_verified',
      scoreFormatted: resume.progress.scoreFormatted,
    });

    // 9. Sửa sau feedback không đổi điểm trên Atlas (BR-01):
    // Re-submit u1 with wrong answer
    const retryU1 = await practiceService.submitAnswer(student.clerkUserId, startResult.id, {
      unitId: 'u1',
      answer: 'Sai 1',
      operationKey: 'atlas_retry_u1',
    });
    assert.equal(retryU1.isFirstAnswer, false);
    assert.equal(retryU1.firstAnswer, 'Đúng 1', 'Atlas firstAnswer must NOT be overwritten');
    assert.equal(retryU1.score, 85, 'Score on Atlas must NOT change when editing after feedback');
    assert.equal(retryU1.scoreFormatted, '85.00');

    // Re-submit u18 with correct answer
    const retryU18 = await practiceService.submitAnswer(student.clerkUserId, startResult.id, {
      unitId: 'u18',
      answer: 'Đúng 18',
      operationKey: 'atlas_retry_u18',
    });
    assert.equal(retryU18.isFirstAnswer, false);
    assert.equal(retryU18.firstAnswer, 'Sai 18', 'Atlas firstAnswer must NOT be overwritten');
    assert.equal(retryU18.score, 85, 'Score on Atlas must NOT increase when editing after feedback');
    assert.equal(retryU18.scoreFormatted, '85.00');

    const dbAttemptAfterRetries = await AttemptModel.findById(startResult.id);
    assert.equal(dbAttemptAfterRetries.score, 85, 'Atlas score must remain strictly 85 after retries');
    recordedSteps.push({
      step: 'atlas_retries_preserve_score_verified',
      scoreAfterRetries: dbAttemptAfterRetries.score,
    });

    // 10. Non-Integer Ratio Test on Atlas (1 out of 3 = 33.33)
    const threeAct = await ActivityModel.create({
      lessonVersionId: lessonVersion._id.toString(),
      type: 'quiz',
      title: 'Trắc nghiệm 3 câu',
      order: 1,
      units: [
        { id: 't1', prompt: 'T1', correctAnswer: 'A', explanation: 'E1' },
        { id: 't2', prompt: 'T2', correctAnswer: 'B', explanation: 'E2' },
        { id: 't3', prompt: 'T3', correctAnswer: 'C', explanation: 'E3' },
      ],
    });

    const startThree = await practiceService.startAttempt(student.clerkUserId, {
      activityId: threeAct._id.toString(),
      operationKey: 'atlas_three_start_key',
    });

    await practiceService.submitAnswer(student.clerkUserId, startThree.id, {
      unitId: 't1',
      answer: 'A',
      operationKey: 'atlas_three_ans_1',
    });
    await practiceService.submitAnswer(student.clerkUserId, startThree.id, {
      unitId: 't2',
      answer: 'WRONG',
      operationKey: 'atlas_three_ans_2',
    });
    const ans3 = await practiceService.submitAnswer(student.clerkUserId, startThree.id, {
      unitId: 't3',
      answer: 'WRONG',
      operationKey: 'atlas_three_ans_3',
    });

    assert.equal(ans3.score, 33.33);
    assert.equal(ans3.scoreFormatted, '33.33');
    assert.equal(ans3.rawScore, 33.333333333333336);

    const dbThreeAttempt = await AttemptModel.findById(startThree.id);
    assert.equal(dbThreeAttempt.score, 33.33, '3-unit score with 1 correct must be saved as 33.33 on Atlas');
    recordedSteps.push({
      step: 'atlas_non_integer_2_decimals_verified',
      score: dbThreeAttempt.score,
      scoreFormatted: '33.33',
      rawScore: ans3.rawScore,
    });

    passed = true;
  } finally {
    if (owned) {
      await connection.dropDatabase();
      cleaned = true;
    }
    await connection.close();
  }

  assert.equal(passed, true, 'All Atlas scoring checks must pass');
  assert.equal(cleaned, true, 'Atlas test database must be dropped and cleaned up');

  await writeFile(
    new URL('../../../docs/validation/P3-02-db-evidence.json', import.meta.url),
    JSON.stringify(
      {
        scope: 'P3-02 MongoDB Atlas Replica Set live validation for scoring on 100-point scale, trusted feedback, unit grading, and 2-decimal display (BR-01, FR-04, FR-09)',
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
