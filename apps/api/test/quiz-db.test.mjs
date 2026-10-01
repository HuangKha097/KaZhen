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

test('P3-03 Atlas live probe: Quiz practice UI flow with vocab/reading/listening, immediate feedback, 100-point scale & retry with first-answer locking (BR-01, FR-04, FR-09, AC-04, AC-09, AC-10)', { timeout: 60000 }, async () => {
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing production fixture.');
  process.loadEnvFile(new URL('../.env', import.meta.url));
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing production fixture.');

  const dbName = `kazhen_test_p303_${Date.now().toString(36)}_${randomBytes(3).toString('hex')}`;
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
      clerkUserId: 'clerk_teacher_p303',
      role: 'teacher',
      displayName: 'Cô Trần',
      locale: 'vi',
      status: 'active',
    });

    const student = await UserModel.create({
      clerkUserId: 'clerk_student_p303',
      role: 'student',
      displayName: 'Học sinh Minh',
      locale: 'vi',
      status: 'active',
    });

    // 4. Seed Lesson with 3 Quiz units (Vocabulary, Reading, Listening)
    const lesson = await LessonModel.create({
      teacherId: teacher.clerkUserId,
      title: 'Bài 1: Giao tiếp thường nhật',
      slug: 'bai-1-giao-tiep-thuong-nhat',
      description: 'Luyện tập các mẫu câu cơ bản',
      scope: 'public',
      status: 'published',
      currentVersion: 1,
      publishedVersion: 1,
    });

    const lessonVersion = await LessonVersionModel.create({
      lessonId: lesson._id.toString(),
      title: 'Bài 1: Giao tiếp thường nhật',
      version: 1,
      status: 'published',
      publishedAt: new Date(),
    });

    const quizActivity = await ActivityModel.create({
      lessonVersionId: lessonVersion._id.toString(),
      type: 'quiz',
      title: 'Luyện tập Trắc nghiệm Toàn diện P3-03',
      instructions: 'Chọn một đáp án đúng cho mỗi câu hỏi bên dưới.',
      order: 0,
      units: [
        {
          id: 'unit_vocab_1',
          prompt: '早上好',
          pinyin: 'zǎoshang hǎo',
          translation: 'Chào buổi sáng',
          options: ['Chào buổi sáng', 'Chào buổi tối', 'Tạm biệt', 'Cảm ơn'],
          correctAnswer: 'Chào buổi sáng',
          explanation: '早上好 (zǎoshang hǎo) có nghĩa là chào buổi sáng.',
          requiresAudio: false,
        },
        {
          id: 'unit_reading_2',
          prompt: '请问，图书馆在哪儿？',
          pinyin: 'Qǐngwèn, túshūguǎn zài nǎr?',
          translation: 'Xin hỏi, thư viện ở đâu?',
          options: ['Hỏi đường đến thư viện', 'Chào hỏi bạn bè', 'Mua sắm sách', 'Hỏi giờ mở cửa'],
          correctAnswer: 'Hỏi đường đến thư viện',
          explanation: '在哪儿 (zài nǎr) là câu hỏi vị trí ở đâu.',
          requiresAudio: false,
        },
        {
          id: 'unit_listening_3',
          prompt: 'Nghe phát âm và chọn đáp án chính xác:',
          pinyin: 'Bù kèqi',
          translation: 'Không có gì / Đừng khách sáo',
          options: ['Không có gì', 'Cảm ơn', 'Xin lỗi', 'Tạm biệt'],
          correctAnswer: 'Không có gì',
          explanation: '不客气 (bù kèqi) là câu đáp lại khi ai đó nói cảm ơn.',
          requiresAudio: true,
          audioAssetId: 'audio_bukeqi_p303',
        },
      ],
    });

    // Probe 1: Start Attempt
    const startResult = await practiceService.startAttempt(student.clerkUserId, {
      activityId: quizActivity._id.toString(),
      operationKey: 'start_quiz_p303_live',
    });
    assert.equal(startResult.status, 'in_progress');
    assert.equal(startResult.score, null);
    recordedSteps.push({
      step: '1_START_ATTEMPT',
      attemptId: startResult.id,
      status: startResult.status,
      score: startResult.score,
    });

    // Probe 2: Answer 1 (Vocabulary: CORRECT)
    const ans1 = await practiceService.submitAnswer(student.clerkUserId, startResult.id, {
      unitId: 'unit_vocab_1',
      answer: 'Chào buổi sáng',
      operationKey: 'ans_v1_live',
    });
    assert.equal(ans1.isCorrect, true);
    assert.equal(ans1.scoreUnits, 1);
    assert.equal(ans1.score, 33.33);
    assert.equal(ans1.scoreFormatted, '33.33');
    assert.equal(ans1.isFirstAnswer, true);
    assert.ok(ans1.feedback.isCorrect);
    assert.equal(ans1.feedback.correctAnswer, 'Chào buổi sáng');
    recordedSteps.push({
      step: '2_ANSWER_VOCAB_CORRECT',
      unitId: 'unit_vocab_1',
      isCorrect: ans1.isCorrect,
      scoreUnits: ans1.scoreUnits,
      scoreFormatted: ans1.scoreFormatted,
      feedback: ans1.feedback,
    });

    // Probe 3: Answer 2 (Reading: INCORRECT)
    const ans2 = await practiceService.submitAnswer(student.clerkUserId, startResult.id, {
      unitId: 'unit_reading_2',
      answer: 'Mua sắm sách', // Wrong answer
      operationKey: 'ans_r2_live',
    });
    assert.equal(ans2.isCorrect, false);
    assert.equal(ans2.scoreUnits, 0); // sai = 0, không partial
    assert.equal(ans2.score, 33.33);
    assert.equal(ans2.scoreFormatted, '33.33');
    assert.equal(ans2.isFirstAnswer, true);
    assert.equal(ans2.feedback.isCorrect, false);
    assert.equal(ans2.feedback.correctAnswer, 'Hỏi đường đến thư viện');
    recordedSteps.push({
      step: '3_ANSWER_READING_INCORRECT',
      unitId: 'unit_reading_2',
      isCorrect: ans2.isCorrect,
      scoreUnits: ans2.scoreUnits,
      scoreFormatted: ans2.scoreFormatted,
      feedback: ans2.feedback,
    });

    // Probe 4: Retry Answer 2 for learning (BR-01 first-answer locking)
    const retryAns2 = await practiceService.submitAnswer(student.clerkUserId, startResult.id, {
      unitId: 'unit_reading_2',
      answer: 'Hỏi đường đến thư viện', // Correct answer on retry
      operationKey: 'retry_r2_live',
    });
    assert.equal(retryAns2.isFirstAnswer, false); // Retry flag
    assert.equal(retryAns2.firstAnswer, 'Mua sắm sách'); // Locked on Atlas
    assert.equal(retryAns2.isCorrect, false); // Locked on Atlas
    assert.equal(retryAns2.scoreUnits, 0);
    assert.equal(retryAns2.feedback.isCorrect, true); // Educational retry feedback
    assert.equal(retryAns2.score, 33.33); // Preserved on Atlas!
    assert.equal(retryAns2.scoreFormatted, '33.33');
    recordedSteps.push({
      step: '4_RETRY_READING_LEARNING',
      unitId: 'unit_reading_2',
      isFirstAnswer: retryAns2.isFirstAnswer,
      firstAnswerLocked: retryAns2.firstAnswer,
      scorePreserved: retryAns2.scoreFormatted,
      retryFeedback: retryAns2.feedback,
    });

    // Probe 5: Answer 3 (Listening: CORRECT)
    const ans3 = await practiceService.submitAnswer(student.clerkUserId, startResult.id, {
      unitId: 'unit_listening_3',
      answer: 'Không có gì',
      operationKey: 'ans_l3_live',
    });
    assert.equal(ans3.isCorrect, true);
    assert.equal(ans3.scoreUnits, 1);
    assert.equal(ans3.score, 66.67);
    assert.equal(ans3.scoreFormatted, '66.67');
    assert.equal(ans3.progress.isComplete, true);
    recordedSteps.push({
      step: '5_ANSWER_LISTENING_CORRECT',
      unitId: 'unit_listening_3',
      isCorrect: ans3.isCorrect,
      scoreUnits: ans3.scoreUnits,
      scoreFormatted: ans3.scoreFormatted,
      isComplete: ans3.progress.isComplete,
    });

    // Probe 6: Resume / Reload via getAttempt
    const resume = await practiceService.getAttempt(student.clerkUserId, startResult.id);
    assert.equal(resume.attempt.score, 66.67);
    assert.equal(resume.attempt.scoreFormatted, '66.67');
    assert.equal(resume.progress.isComplete, true);
    assert.equal(resume.progress.correctUnits, 2);
    assert.equal(resume.progress.totalUnits, 3);
    assert.equal(resume.answers.length, 3);
    recordedSteps.push({
      step: '6_RESUME_RELOAD_STATE',
      attempt: resume.attempt,
      progress: resume.progress,
      answersCount: resume.answers.length,
    });

    // Probe 7: Verify directly from Atlas MongoDB Collections
    const dbAttempt = await AttemptModel.findById(startResult.id).lean();
    const dbAnswers = await AnswerModel.find({ attemptId: startResult.id }).lean();
    assert.equal(dbAttempt.score, 66.67);
    assert.equal(dbAnswers.length, 3);
    const readingDbAnswer = dbAnswers.find((a) => a.unitId === 'unit_reading_2');
    assert.equal(readingDbAnswer.firstAnswer, 'Mua sắm sách'); // Preserved on Atlas!
    assert.equal(readingDbAnswer.isCorrect, false);

    recordedSteps.push({
      step: '7_ATLAS_DIRECT_VERIFICATION',
      dbAttemptScore: dbAttempt.score,
      readingFirstAnswer: readingDbAnswer.firstAnswer,
      readingIsCorrect: readingDbAnswer.isCorrect,
    });

    passed = true;

    // Write Evidence JSON
    const evidencePath = new URL('../../../docs/validation/P3-03-db-evidence.json', import.meta.url);
    await writeFile(
      evidencePath,
      JSON.stringify(
        {
          ticket: 'P3-03',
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
