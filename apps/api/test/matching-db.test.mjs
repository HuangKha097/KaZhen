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

test('P3-04 Atlas live probe: Matching game UI flow with Hanzi to meaning/pinyin, pair feedback, first-choice scoring, no timer or error limit, and reload progress (FR-05, AC-04, BR-01, BR-06)', { timeout: 60000 }, async () => {
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing production fixture.');
  process.loadEnvFile(new URL('../.env', import.meta.url));
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing production fixture.');

  const dbName = `kazhen_test_p304_${Date.now().toString(36)}_${randomBytes(3).toString('hex')}`;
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

    // 2. Services & Repositories Setup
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

    // 3. Seed Teacher & Student
    const teacher = await UserModel.create({
      clerkUserId: 'clerk_teacher_p304',
      role: 'teacher',
      displayName: 'Thầy Vương',
      locale: 'vi',
      status: 'active',
    });

    const student = await UserModel.create({
      clerkUserId: 'clerk_student_p304',
      role: 'student',
      displayName: 'Học sinh An',
      locale: 'vi',
      status: 'active',
    });

    // 4. Seed Lesson with Matching activity (4 Hanzi-meaning pairs)
    const lesson = await LessonModel.create({
      teacherId: teacher.clerkUserId,
      title: 'Bài 2: Từ vựng và Ghép thẻ P3-04',
      slug: 'bai-2-tu-vung-va-ghep-the-p3-04',
      description: 'Thực hành nối chữ Hán với phiên âm và ý nghĩa',
      scope: 'public',
      status: 'published',
      currentVersion: 1,
      publishedVersion: 1,
    });

    const lessonVersion = await LessonVersionModel.create({
      lessonId: lesson._id.toString(),
      title: 'Bài 2: Từ vựng và Ghép thẻ P3-04',
      version: 1,
      status: 'published',
      publishedAt: new Date(),
    });

    const matchingActivity = await ActivityModel.create({
      lessonVersionId: lessonVersion._id.toString(),
      type: 'matching',
      title: 'Trò chơi Ghép thẻ Hanzi - Nghĩa (P3-04)',
      instructions: 'Chọn một thẻ chữ Hán rồi ghép với thẻ nghĩa tiếng Việt tương ứng.',
      order: 0,
      units: [
        {
          id: 'pair_1_ni',
          prompt: '你',
          pinyin: 'nǐ',
          translation: 'bạn / anh / chị',
          correctAnswer: 'bạn / anh / chị',
        },
        {
          id: 'pair_2_hao',
          prompt: '好',
          pinyin: 'hǎo',
          translation: 'tốt / khỏe / đẹp',
          correctAnswer: 'tốt / khỏe / đẹp',
        },
        {
          id: 'pair_3_xiexie',
          prompt: '谢谢',
          pinyin: 'xièxie',
          translation: 'cảm ơn',
          correctAnswer: 'cảm ơn',
        },
        {
          id: 'pair_4_zaijian',
          prompt: '再见',
          pinyin: 'zàijiàn',
          translation: 'tạm biệt',
          correctAnswer: 'tạm biệt',
        },
      ],
    });

    // Probe 1: Start Attempt for matching game
    const startResult = await practiceService.startAttempt(student.clerkUserId, {
      activityId: matchingActivity._id.toString(),
      operationKey: 'start_matching_p304_live',
    });
    assert.equal(startResult.status, 'in_progress');
    assert.equal(startResult.score, null);
    recordedSteps.push({
      step: '1_START_MATCHING_ATTEMPT',
      attemptId: startResult.id,
      status: startResult.status,
      score: startResult.score,
    });

    // Probe 2: Pair 1 - Correct on first choice ('你' -> 'bạn / anh / chị')
    const match1 = await practiceService.submitAnswer(student.clerkUserId, startResult.id, {
      unitId: 'pair_1_ni',
      answer: 'bạn / anh / chị',
      operationKey: 'match_1_correct_live',
    });
    assert.equal(match1.isCorrect, true);
    assert.equal(match1.scoreUnits, 1);
    assert.equal(match1.score, 25.00);
    assert.equal(match1.scoreFormatted, '25.00');
    assert.equal(match1.isFirstAnswer, true);
    assert.ok(match1.feedback.isCorrect);
    assert.equal(match1.feedback.correctAnswer, 'bạn / anh / chị');
    recordedSteps.push({
      step: '2_PAIR_1_CORRECT_FIRST_CHOICE',
      unitId: 'pair_1_ni',
      isCorrect: match1.isCorrect,
      scoreUnits: match1.scoreUnits,
      scoreFormatted: match1.scoreFormatted,
      feedback: match1.feedback,
    });

    // Probe 3: Pair 2 - Incorrect on first choice ('好' -> 'cảm ơn')
    const match2Wrong = await practiceService.submitAnswer(student.clerkUserId, startResult.id, {
      unitId: 'pair_2_hao',
      answer: 'cảm ơn', // Wrong match
      operationKey: 'match_2_wrong_live',
    });
    assert.equal(match2Wrong.isCorrect, false);
    assert.equal(match2Wrong.scoreUnits, 0); // sai = 0 đơn vị
    assert.equal(match2Wrong.score, 25.00); // Điểm không tăng
    assert.equal(match2Wrong.scoreFormatted, '25.00');
    assert.equal(match2Wrong.isFirstAnswer, true);
    assert.equal(match2Wrong.feedback.isCorrect, false);
    assert.equal(match2Wrong.feedback.correctAnswer, 'tốt / khỏe / đẹp');
    recordedSteps.push({
      step: '3_PAIR_2_INCORRECT_FIRST_CHOICE',
      unitId: 'pair_2_hao',
      isCorrect: match2Wrong.isCorrect,
      scoreUnits: match2Wrong.scoreUnits,
      scoreFormatted: match2Wrong.scoreFormatted,
      feedback: match2Wrong.feedback,
    });

    // Probe 4: Pair 2 - Retry to clear cards (No timer/limit - FR-05, First-choice locking - BR-01)
    const match2Retry = await practiceService.submitAnswer(student.clerkUserId, startResult.id, {
      unitId: 'pair_2_hao',
      answer: 'tốt / khỏe / đẹp', // Correct match on retry
      operationKey: 'match_2_retry_live',
    });
    assert.equal(match2Retry.isFirstAnswer, false); // Retry flag
    assert.equal(match2Retry.firstAnswer, 'cảm ơn'); // Locked on Atlas
    assert.equal(match2Retry.isCorrect, false); // Locked on Atlas
    assert.equal(match2Retry.scoreUnits, 0);
    assert.equal(match2Retry.feedback.isCorrect, true); // Immediate feedback to clear cards!
    assert.equal(match2Retry.score, 25.00); // Preserved on Atlas!
    assert.equal(match2Retry.scoreFormatted, '25.00');
    recordedSteps.push({
      step: '4_PAIR_2_RETRY_LOCKING_PRESERVED',
      unitId: 'pair_2_hao',
      isFirstAnswer: match2Retry.isFirstAnswer,
      firstAnswerLocked: match2Retry.firstAnswer,
      scorePreserved: match2Retry.scoreFormatted,
      feedbackIsCorrect: match2Retry.feedback.isCorrect,
    });

    // Probe 5: Pair 3 - Correct on first choice ('谢谢' -> 'cảm ơn')
    const match3 = await practiceService.submitAnswer(student.clerkUserId, startResult.id, {
      unitId: 'pair_3_xiexie',
      answer: 'cảm ơn',
      operationKey: 'match_3_correct_live',
    });
    assert.equal(match3.isCorrect, true);
    assert.equal(match3.scoreUnits, 1);
    assert.equal(match3.score, 50.00);
    assert.equal(match3.scoreFormatted, '50.00');
    recordedSteps.push({
      step: '5_PAIR_3_CORRECT_FIRST_CHOICE',
      unitId: 'pair_3_xiexie',
      isCorrect: match3.isCorrect,
      scoreUnits: match3.scoreUnits,
      scoreFormatted: match3.scoreFormatted,
    });

    // Probe 6: Pair 4 - Correct on first choice ('再见' -> 'tạm biệt')
    const match4 = await practiceService.submitAnswer(student.clerkUserId, startResult.id, {
      unitId: 'pair_4_zaijian',
      answer: 'tạm biệt',
      operationKey: 'match_4_correct_live',
    });
    assert.equal(match4.isCorrect, true);
    assert.equal(match4.scoreUnits, 1);
    assert.equal(match4.score, 75.00);
    assert.equal(match4.scoreFormatted, '75.00');
    assert.equal(match4.progress.isComplete, true);
    assert.equal(match4.progress.correctUnits, 3);
    assert.equal(match4.progress.totalUnits, 4);
    recordedSteps.push({
      step: '6_PAIR_4_COMPLETION',
      unitId: 'pair_4_zaijian',
      isCorrect: match4.isCorrect,
      scoreUnits: match4.scoreUnits,
      scoreFormatted: match4.scoreFormatted,
      isComplete: match4.progress.isComplete,
      correctUnits: match4.progress.correctUnits,
      totalUnits: match4.progress.totalUnits,
    });

    // Probe 7: Resume / Reload via getAttempt
    const resume = await practiceService.getAttempt(student.clerkUserId, startResult.id);
    assert.equal(resume.attempt.score, 75.00);
    assert.equal(resume.attempt.scoreFormatted, '75.00');
    assert.equal(resume.progress.isComplete, true);
    assert.equal(resume.progress.correctUnits, 3);
    assert.equal(resume.progress.totalUnits, 4);
    assert.equal(resume.answers.length, 4);
    recordedSteps.push({
      step: '7_RESUME_RELOAD_STATE',
      attempt: resume.attempt,
      progress: resume.progress,
      answersCount: resume.answers.length,
    });

    // Probe 8: Verify directly from Atlas MongoDB Collections
    const dbAttempt = await AttemptModel.findById(startResult.id).lean();
    const dbAnswers = await AnswerModel.find({ attemptId: startResult.id }).lean();
    assert.equal(dbAttempt.score, 75.00);
    assert.equal(dbAnswers.length, 4);
    const haoDbAnswer = dbAnswers.find((a) => a.unitId === 'pair_2_hao');
    assert.equal(haoDbAnswer.firstAnswer, 'cảm ơn'); // First choice locked on Atlas!
    assert.equal(haoDbAnswer.isCorrect, false);

    recordedSteps.push({
      step: '8_ATLAS_DIRECT_VERIFICATION',
      dbAttemptScore: dbAttempt.score,
      haoFirstAnswer: haoDbAnswer.firstAnswer,
      haoIsCorrect: haoDbAnswer.isCorrect,
    });

    passed = true;

    // Write Evidence JSON
    const evidencePath = new URL('../../../docs/validation/P3-04-db-evidence.json', import.meta.url);
    await writeFile(
      evidencePath,
      JSON.stringify(
        {
          ticket: 'P3-04',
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
