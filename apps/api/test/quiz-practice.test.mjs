import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Module, UnauthorizedException } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { PracticeAttemptsController } from '../dist/practice/practice.controller.js';
import { PracticeService } from '../dist/practice/practice.service.js';
import { PracticeAttemptsRepository } from '../dist/practice/practice-attempts.repository.js';
import { PracticeAnswersRepository } from '../dist/practice/practice-answers.repository.js';
import { ActivitiesRepository } from '../dist/lessons/activities.repository.js';
import { LessonsRepository } from '../dist/lessons/lessons.repository.js';
import { LessonVersionsRepository } from '../dist/lessons/lesson-versions.repository.js';
import { ClassesService } from '../dist/classes/classes.service.js';
import { UsersRepository } from '../dist/users/users.repository.js';
import { AuthGuard } from '../dist/auth/auth.guard.js';
import { RolesGuard } from '../dist/auth/roles.guard.js';
import { configureHttpContract } from '../dist/contract/http-contract.js';

test('P3-03 Quiz practice UI integration & contract: vocab/reading/listening, immediate feedback, 100-point scale, and retry with first-answer locking (FR-04, FR-09, BR-01, BR-06, AC-04, AC-09, AC-10)', async (t) => {
  // In-memory repositories
  const attemptsDb = new Map();
  const answersDb = new Map();
  const activitiesDb = new Map();
  const lessonsDb = new Map();
  const versionsDb = new Map();

  const activityId = '66f200000000000000000001';
  const lessonId = '66f200000000000000000002';
  const lessonVersionId = '66f200000000000000000003';

  // Seed Lesson & Published Version
  lessonsDb.set(lessonId, {
    _id: lessonId,
    title: 'Học tiếng Trung sơ cấp - Bài 1',
    scope: 'public',
    status: 'published',
    currentVersion: 1,
    publishedVersion: 1,
  });

  versionsDb.set(lessonVersionId, {
    _id: lessonVersionId,
    lessonId,
    version: 1,
    status: 'published',
  });

  // Seed Activity with Quiz units: Vocabulary, Reading, Listening
  activitiesDb.set(activityId, {
    _id: activityId,
    lessonVersionId,
    type: 'quiz',
    title: 'Luyện tập Trắc nghiệm Toàn diện',
    instructions: 'Chọn một đáp án chính xác nhất cho mỗi câu hỏi bên dưới.',
    order: 0,
    units: [
      {
        id: 'unit_vocab_1',
        prompt: '你好',
        pinyin: 'nǐ hǎo',
        translation: 'Xin chào',
        options: ['Xin chào', 'Tạm biệt', 'Cảm ơn', 'Không có gì'],
        correctAnswer: 'Xin chào',
        explanation: '你好 (nǐ hǎo) là lời chào thông dụng nhất trong tiếng Trung.',
        requiresAudio: false,
      },
      {
        id: 'unit_reading_2',
        prompt: '谢谢你的帮助！',
        pinyin: 'xièxie nǐ de bāngzhù!',
        translation: 'Cảm ơn sự giúp đỡ của bạn!',
        options: ['Bất lịch sự', 'Lời cảm ơn', 'Lời xin lỗi', 'Lời từ chối'],
        correctAnswer: 'Lời cảm ơn',
        explanation: '谢谢 (xièxie) biểu thị sự biết ơn và cảm ơn.',
        requiresAudio: false,
      },
      {
        id: 'unit_listening_3',
        prompt: 'Nghe đoạn âm thanh và chọn câu trả lời đúng:',
        pinyin: 'Zàijiàn',
        translation: 'Tạm biệt',
        options: ['Hẹn gặp lại (Tạm biệt)', 'Xin chào', 'Mời vào', 'Xin lỗi'],
        correctAnswer: 'Hẹn gặp lại (Tạm biệt)',
        explanation: '再见 (zàijiàn) có nghĩa là tạm biệt hoặc hẹn gặp lại.',
        requiresAudio: true,
        audioAssetId: 'audio_zaijian_123',
      },
    ],
  });

  let attemptCounter = 1;
  let answerCounter = 1;

  // Mock Repositories
  const mockAttemptsRepo = {
    async findById(id) {
      return attemptsDb.get(id) || null;
    },
    async findByCreationKey(userId, creationKey) {
      for (const a of attemptsDb.values()) {
        if (a.userId === userId && a.creationKey === creationKey) return a;
      }
      return null;
    },
    async create(data) {
      const id = (attemptCounter++).toString(16).padStart(24, '0');
      const doc = {
        _id: id,
        ...data,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      attemptsDb.set(id, doc);
      return doc;
    },
    async update(id, updateData) {
      const doc = attemptsDb.get(id);
      if (!doc) return null;
      Object.assign(doc, updateData, { updatedAt: new Date() });
      return doc;
    },
  };

  const mockAnswersRepo = {
    async findByAttemptId(attemptId) {
      return Array.from(answersDb.values()).filter((a) => a.attemptId === attemptId);
    },
    async findByUnit(attemptId, unitId) {
      for (const a of answersDb.values()) {
        if (a.attemptId === attemptId && a.unitId === unitId) return a;
      }
      return null;
    },
    async findByOperationKey(attemptId, operationKey) {
      for (const a of answersDb.values()) {
        if (a.attemptId === attemptId && a.operationKey === operationKey) return a;
      }
      return null;
    },
    async create(data) {
      const id = (answerCounter++).toString(16).padStart(24, '0');
      const doc = {
        _id: id,
        ...data,
      };
      answersDb.set(id, doc);
      return doc;
    },
  };

  const mockActivitiesRepo = {
    async findById(id) {
      return activitiesDb.get(id) || null;
    },
  };

  const mockLessonsRepo = {
    async findById(id) {
      return lessonsDb.get(id) || null;
    },
  };

  const mockVersionsRepo = {
    async findActiveByLessonId(lId) {
      return versionsDb.get(lessonVersionId) || null;
    },
    async findById(id) {
      return versionsDb.get(id) || null;
    },
  };

  const mockClassesService = {
    async canAccessClassContent() {
      return true;
    },
  };

  const mockUsersRepo = {
    async findByClerkId(clerkUserId) {
      return { clerkUserId, role: 'student', status: 'active' };
    },
  };

  // Nest Module Setup using ESM function decorator
  class TestPracticeModule {}
  Module({
    controllers: [PracticeAttemptsController],
    providers: [
      PracticeService,
      RolesGuard,
      { provide: PracticeAttemptsRepository, useValue: mockAttemptsRepo },
      { provide: PracticeAnswersRepository, useValue: mockAnswersRepo },
      { provide: ActivitiesRepository, useValue: mockActivitiesRepo },
      { provide: LessonsRepository, useValue: mockLessonsRepo },
      { provide: LessonVersionsRepository, useValue: mockVersionsRepo },
      { provide: ClassesService, useValue: mockClassesService },
      { provide: UsersRepository, useValue: mockUsersRepo },
    ],
  })(TestPracticeModule);

  const originalAuthGuard = AuthGuard.prototype.canActivate;
  AuthGuard.prototype.canActivate = function (context) {
    const req = context.switchToHttp().getRequest();
    req.user = { clerkUserId: 'student_123', role: 'student' };
    return true;
  };

  const originalRolesGuard = RolesGuard.prototype.canActivate;
  RolesGuard.prototype.canActivate = function () {
    return true;
  };

  t.after(() => {
    AuthGuard.prototype.canActivate = originalAuthGuard;
    RolesGuard.prototype.canActivate = originalRolesGuard;
  });

  const app = await NestFactory.create(TestPracticeModule, { logger: false });
  configureHttpContract(app);
  await app.init();
  const server = app.getHttpServer();
  await new Promise((resolve) => server.listen(0, resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}/api/v1`;

  t.after(async () => {
    await app.close();
  });

  let attemptId = '';

  await t.test('1. Start practice attempt on quiz activity (Vocabulary/Reading/Listening)', async () => {
    const res = await fetch(`${baseUrl}/practice-attempts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        activityId,
        operationKey: 'start_quiz_p303_001',
      }),
    });

    const body = await res.json();
    if (res.status !== 201) {
      console.error('STEP 1 FAILED:', res.status, body);
    }
    assert.equal(res.status, 201);
    assert.ok(body.data.id);
    assert.equal(body.data.activityId, activityId);
    assert.equal(body.data.status, 'in_progress');
    assert.equal(body.data.version, 1);
    assert.equal(body.data.score, null);
    assert.equal(body.data.scoreFormatted, null);
    attemptId = body.data.id;
  });

  await t.test('2. Submit first answer (Vocabulary Question: CORRECT) - Atomic score 1 unit, 100-point scale 33.33', async () => {
    const res = await fetch(`${baseUrl}/practice-attempts/${attemptId}/answers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        unitId: 'unit_vocab_1',
        answer: 'Xin chào',
        operationKey: 'ans_vocab_1_001',
      }),
    });

    assert.equal(res.status, 201);
    const body = await res.json();

    // Feedback contract
    assert.equal(body.data.unitId, 'unit_vocab_1');
    assert.equal(body.data.firstAnswer, 'Xin chào');
    assert.equal(body.data.isCorrect, true);
    assert.equal(body.data.scoreUnits, 1);
    assert.equal(body.data.isFirstAnswer, true);
    assert.equal(body.data.correctAnswer, 'Xin chào');
    assert.ok(body.data.explanation.includes('你好'));

    // Feedback object
    assert.equal(body.data.feedback.isCorrect, true);
    assert.equal(body.data.feedback.correctAnswer, 'Xin chào');
    assert.ok(body.data.feedback.explanation.includes('你好'));

    // 100-point scale formatting: 1/3 = 33.33
    assert.equal(body.data.score, 33.33);
    assert.equal(body.data.scoreFormatted, '33.33');
    assert.equal(body.data.progress.totalUnits, 3);
    assert.equal(body.data.progress.answeredUnits, 1);
    assert.equal(body.data.progress.correctUnits, 1);
    assert.equal(body.data.progress.incorrectUnits, 0);
    assert.equal(body.data.progress.isComplete, false);
  });

  await t.test('3. Submit second answer (Reading Question: INCORRECT) - Atomic score 0 units, no partial credit, score remains 33.33', async () => {
    const res = await fetch(`${baseUrl}/practice-attempts/${attemptId}/answers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        unitId: 'unit_reading_2',
        answer: 'Lời xin lỗi', // Wrong answer
        operationKey: 'ans_reading_2_001',
      }),
    });

    assert.equal(res.status, 201);
    const body = await res.json();

    // Feedback contract for incorrect answer
    assert.equal(body.data.unitId, 'unit_reading_2');
    assert.equal(body.data.firstAnswer, 'Lời xin lỗi');
    assert.equal(body.data.isCorrect, false);
    assert.equal(body.data.scoreUnits, 0); // sai = 0, no partial credit
    assert.equal(body.data.isFirstAnswer, true);
    assert.equal(body.data.correctAnswer, 'Lời cảm ơn');
    assert.ok(body.data.explanation.includes('谢谢'));

    // Score remains 1/3 = 33.33
    assert.equal(body.data.score, 33.33);
    assert.equal(body.data.scoreFormatted, '33.33');
    assert.equal(body.data.progress.totalUnits, 3);
    assert.equal(body.data.progress.answeredUnits, 2);
    assert.equal(body.data.progress.correctUnits, 1);
    assert.equal(body.data.progress.incorrectUnits, 1);
  });

  await t.test('4. Retry second answer for learning (BR-01 First-Answer Locking) - Learning feedback is CORRECT, but attempt score is NOT changed', async () => {
    // Student reviews feedback and retries with the correct answer
    const res = await fetch(`${baseUrl}/practice-attempts/${attemptId}/answers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        unitId: 'unit_reading_2',
        answer: 'Lời cảm ơn', // Correct answer on retry
        operationKey: 'retry_reading_2_002',
      }),
    });

    assert.equal(res.status, 201);
    const body = await res.json();

    // BR-01: First answer is preserved
    assert.equal(body.data.isFirstAnswer, false);
    assert.equal(body.data.firstAnswer, 'Lời xin lỗi'); // Original first answer kept!
    assert.equal(body.data.isCorrect, false); // Original score unit is false
    assert.equal(body.data.scoreUnits, 0);

    // Learning feedback reflects current retry accuracy
    assert.equal(body.data.feedback.isCorrect, true); // Retry answer was correct!
    assert.equal(body.data.feedback.submittedAnswer, 'Lời cảm ơn');
    assert.equal(body.data.feedback.correctAnswer, 'Lời cảm ơn');

    // Attempt score is NOT increased by retry (BR-01)
    assert.equal(body.data.score, 33.33);
    assert.equal(body.data.scoreFormatted, '33.33');
    assert.equal(body.data.progress.correctUnits, 1);
    assert.equal(body.data.progress.incorrectUnits, 1);
  });

  await t.test('5. Submit third answer (Listening Question: CORRECT) - Total 2/3 = 66.67, completion reached', async () => {
    const res = await fetch(`${baseUrl}/practice-attempts/${attemptId}/answers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        unitId: 'unit_listening_3',
        answer: 'Hẹn gặp lại (Tạm biệt)',
        operationKey: 'ans_listening_3_001',
      }),
    });

    assert.equal(res.status, 201);
    const body = await res.json();

    assert.equal(body.data.unitId, 'unit_listening_3');
    assert.equal(body.data.isCorrect, true);
    assert.equal(body.data.scoreUnits, 1);

    // 2/3 = 66.67
    assert.equal(body.data.score, 66.67);
    assert.equal(body.data.scoreFormatted, '66.67');
    assert.equal(body.data.progress.totalUnits, 3);
    assert.equal(body.data.progress.answeredUnits, 3);
    assert.equal(body.data.progress.correctUnits, 2);
    assert.equal(body.data.progress.incorrectUnits, 1);
    assert.equal(body.data.progress.isComplete, true);
  });

  await t.test('6. Reload/Resume attempt state via GET /practice-attempts/:attemptId (BR-06 & AC-10)', async () => {
    const res = await fetch(`${baseUrl}/practice-attempts/${attemptId}`);
    assert.equal(res.status, 200);
    const body = await res.json();

    assert.equal(body.data.attempt.id, attemptId);
    assert.equal(body.data.attempt.score, 66.67);
    assert.equal(body.data.attempt.scoreFormatted, '66.67');

    // All units have answered: true and feedback is revealed
    assert.equal(body.data.activity.units.length, 3);
    for (const u of body.data.activity.units) {
      assert.equal(u.answered, true);
      assert.ok(u.correctAnswer);
      assert.ok(u.explanation);
    }

    // Answers array preserved exactly with firstAnswer
    assert.equal(body.data.answers.length, 3);
    const vocabAns = body.data.answers.find((a) => a.unitId === 'unit_vocab_1');
    const readingAns = body.data.answers.find((a) => a.unitId === 'unit_reading_2');
    const listeningAns = body.data.answers.find((a) => a.unitId === 'unit_listening_3');

    assert.equal(vocabAns.firstAnswer, 'Xin chào');
    assert.equal(vocabAns.isCorrect, true);
    assert.equal(readingAns.firstAnswer, 'Lời xin lỗi'); // First answer preserved!
    assert.equal(readingAns.isCorrect, false);
    assert.equal(listeningAns.firstAnswer, 'Hẹn gặp lại (Tạm biệt)');
    assert.equal(listeningAns.isCorrect, true);

    // Progress
    assert.equal(body.data.progress.isComplete, true);
    assert.equal(body.data.progress.correctUnits, 2);
    assert.equal(body.data.progress.totalUnits, 3);
    assert.equal(body.data.progress.score, 66.67);
    assert.equal(body.data.progress.scoreFormatted, '66.67');
  });

  await t.test('7. Operation key replay idempotency (BR-06)', async () => {
    // Replay the first submission
    const res = await fetch(`${baseUrl}/practice-attempts/${attemptId}/answers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        unitId: 'unit_vocab_1',
        answer: 'Xin chào',
        operationKey: 'ans_vocab_1_001', // Identical key and payload
      }),
    });

    assert.equal(res.status, 201);
    const body = await res.json();
    assert.equal(body.data.firstAnswer, 'Xin chào');
    assert.equal(body.data.isCorrect, true);
  });
});
