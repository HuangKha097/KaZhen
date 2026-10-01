import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Module } from '@nestjs/common';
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

test('P3-04 Matching Game UI integration & contract: Hanzi to meaning/pinyin, pair feedback, first-choice scoring, no timer or error limit, and reload progress (FR-05, AC-04, BR-01, BR-06)', async (t) => {
  // In-memory repositories
  const attemptsDb = new Map();
  const answersDb = new Map();
  const activitiesDb = new Map();
  const lessonsDb = new Map();
  const versionsDb = new Map();

  const activityId = '66f300000000000000000001';
  const lessonId = '66f300000000000000000002';
  const lessonVersionId = '66f300000000000000000003';

  // Seed Lesson & Published Version
  lessonsDb.set(lessonId, {
    _id: lessonId,
    title: 'Bài 2: Từ vựng giao tiếp qua Game ghép cặp',
    scope: 'public',
    status: 'published',
    currentVersion: 1,
    publishedVersion: 1,
  });

  versionsDb.set(lessonVersionId, {
    _id: lessonVersionId,
    lessonId,
    title: 'Bài 2: Từ vựng giao tiếp qua Game ghép cặp',
    version: 1,
    status: 'published',
  });

  // Seed Matching Activity with 4 pairs (FR-05, BR-05 requires min 2 pairs)
  activitiesDb.set(activityId, {
    _id: activityId,
    lessonVersionId,
    type: 'matching',
    title: 'Trò chơi Ghép cặp Hanzi - Nghĩa tiếng Việt',
    instructions: 'Ghép mỗi từ chữ Hán ở cột trái với nghĩa tiếng Việt tương ứng ở cột phải.',
    order: 0,
    units: [
      {
        id: 'match_pair_1',
        prompt: '你好',
        pinyin: 'nǐ hǎo',
        translation: 'Xin chào',
        correctAnswer: 'Xin chào',
      },
      {
        id: 'match_pair_2',
        prompt: '谢谢',
        pinyin: 'xièxie',
        translation: 'Cảm ơn',
        correctAnswer: 'Cảm ơn',
      },
      {
        id: 'match_pair_3',
        prompt: '再见',
        pinyin: 'zàijiàn',
        translation: 'Tạm biệt',
        correctAnswer: 'Tạm biệt',
      },
      {
        id: 'match_pair_4',
        prompt: '对不起',
        pinyin: 'duìbuqǐ',
        translation: 'Xin lỗi',
        correctAnswer: 'Xin lỗi',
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
  class TestMatchingModule {}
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
  })(TestMatchingModule);

  const originalAuthGuard = AuthGuard.prototype.canActivate;
  AuthGuard.prototype.canActivate = function (context) {
    const req = context.switchToHttp().getRequest();
    req.user = { clerkUserId: 'student_gamer_1', role: 'student' };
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

  const app = await NestFactory.create(TestMatchingModule, { logger: false });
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

  await t.test('1. Start matching game attempt on activity', async () => {
    const res = await fetch(`${baseUrl}/practice-attempts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        activityId,
        operationKey: 'start_match_001',
      }),
    });

    assert.equal(res.status, 201);
    const body = await res.json();
    assert.ok(body.data.id);
    assert.equal(body.data.activityId, activityId);
    assert.equal(body.data.status, 'in_progress');
    assert.equal(body.data.score, null);
    attemptId = body.data.id;
  });

  await t.test('2. Pair 1 (CORRECT on first choice) -> scoreUnits=1, 100-point scale = 25.00 (1/4)', async () => {
    const res = await fetch(`${baseUrl}/practice-attempts/${attemptId}/answers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        unitId: 'match_pair_1',
        answer: 'Xin chào',
        operationKey: 'pair_1_001',
      }),
    });

    assert.equal(res.status, 201);
    const body = await res.json();
    assert.equal(body.data.unitId, 'match_pair_1');
    assert.equal(body.data.firstAnswer, 'Xin chào');
    assert.equal(body.data.isCorrect, true);
    assert.equal(body.data.scoreUnits, 1);
    assert.equal(body.data.isFirstAnswer, true);

    // 1/4 = 25.00
    assert.equal(body.data.score, 25.00);
    assert.equal(body.data.scoreFormatted, '25.00');
    assert.equal(body.data.progress.totalUnits, 4);
    assert.equal(body.data.progress.answeredUnits, 1);
    assert.equal(body.data.progress.correctUnits, 1);
    assert.equal(body.data.progress.incorrectUnits, 0);
    assert.equal(body.data.progress.isComplete, false);
  });

  await t.test('3. Pair 2 (INCORRECT on first choice) -> scoreUnits=0, no partial credit, score remains 25.00', async () => {
    const res = await fetch(`${baseUrl}/practice-attempts/${attemptId}/answers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        unitId: 'match_pair_2',
        answer: 'Tạm biệt', // Incorrect meaning for 谢谢
        operationKey: 'pair_2_wrong_001',
      }),
    });

    assert.equal(res.status, 201);
    const body = await res.json();
    assert.equal(body.data.unitId, 'match_pair_2');
    assert.equal(body.data.firstAnswer, 'Tạm biệt');
    assert.equal(body.data.isCorrect, false);
    assert.equal(body.data.scoreUnits, 0); // sai = 0
    assert.equal(body.data.isFirstAnswer, true);
    assert.equal(body.data.feedback.isCorrect, false);
    assert.equal(body.data.correctAnswer, 'Cảm ơn');

    // Score remains 1/4 = 25.00
    assert.equal(body.data.score, 25.00);
    assert.equal(body.data.scoreFormatted, '25.00');
    assert.equal(body.data.progress.answeredUnits, 2);
    assert.equal(body.data.progress.correctUnits, 1);
    assert.equal(body.data.progress.incorrectUnits, 1);
  });

  await t.test('4. Retry Pair 2 (No countdown/error limit - FR-05) -> Feedback is correct, but first-choice score 25.00 preserved (BR-01)', async () => {
    // Player tries again to find the correct match for 谢谢
    const res = await fetch(`${baseUrl}/practice-attempts/${attemptId}/answers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        unitId: 'match_pair_2',
        answer: 'Cảm ơn', // Now correct
        operationKey: 'pair_2_retry_002',
      }),
    });

    assert.equal(res.status, 201);
    const body = await res.json();
    assert.equal(body.data.isFirstAnswer, false);
    assert.equal(body.data.firstAnswer, 'Tạm biệt'); // Locked first choice kept!
    assert.equal(body.data.isCorrect, false); // Locked score unit kept!
    assert.equal(body.data.feedback.isCorrect, true); // Visual pair feedback is correct!

    // Score remains strictly unchanged at 25.00 (BR-01)
    assert.equal(body.data.score, 25.00);
    assert.equal(body.data.scoreFormatted, '25.00');
    assert.equal(body.data.progress.correctUnits, 1);
    assert.equal(body.data.progress.incorrectUnits, 1);
  });

  await t.test('5. Pair 3 (CORRECT on first choice) -> score = 50.00 (2/4)', async () => {
    const res = await fetch(`${baseUrl}/practice-attempts/${attemptId}/answers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        unitId: 'match_pair_3',
        answer: 'Tạm biệt',
        operationKey: 'pair_3_001',
      }),
    });

    assert.equal(res.status, 201);
    const body = await res.json();
    assert.equal(body.data.isCorrect, true);
    assert.equal(body.data.scoreUnits, 1);

    // 2/4 = 50.00
    assert.equal(body.data.score, 50.00);
    assert.equal(body.data.scoreFormatted, '50.00');
    assert.equal(body.data.progress.answeredUnits, 3);
    assert.equal(body.data.progress.correctUnits, 2);
    assert.equal(body.data.progress.incorrectUnits, 1);
  });

  await t.test('6. Pair 4 (CORRECT on first choice) -> score = 75.00 (3/4), completion reached', async () => {
    const res = await fetch(`${baseUrl}/practice-attempts/${attemptId}/answers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        unitId: 'match_pair_4',
        answer: 'Xin lỗi',
        operationKey: 'pair_4_001',
      }),
    });

    assert.equal(res.status, 201);
    const body = await res.json();
    assert.equal(body.data.isCorrect, true);
    assert.equal(body.data.scoreUnits, 1);

    // 3/4 = 75.00
    assert.equal(body.data.score, 75.00);
    assert.equal(body.data.scoreFormatted, '75.00');
    assert.equal(body.data.progress.answeredUnits, 4);
    assert.equal(body.data.progress.correctUnits, 3);
    assert.equal(body.data.progress.incorrectUnits, 1);
    assert.equal(body.data.progress.isComplete, true);
  });

  await t.test('7. Reload / Resume game state via GET /practice-attempts/:attemptId (BR-06 & AC-10)', async () => {
    const res = await fetch(`${baseUrl}/practice-attempts/${attemptId}`);
    assert.equal(res.status, 200);
    const body = await res.json();

    assert.equal(body.data.attempt.id, attemptId);
    assert.equal(body.data.attempt.score, 75.00);
    assert.equal(body.data.attempt.scoreFormatted, '75.00');

    // 4 units returned
    assert.equal(body.data.activity.units.length, 4);
    assert.equal(body.data.answers.length, 4);

    // Pair 2 locked firstAnswer is 'Tạm biệt'
    const pair2Ans = body.data.answers.find((a) => a.unitId === 'match_pair_2');
    assert.equal(pair2Ans.firstAnswer, 'Tạm biệt');
    assert.equal(pair2Ans.isCorrect, false);

    // Progress
    assert.equal(body.data.progress.isComplete, true);
    assert.equal(body.data.progress.score, 75.00);
    assert.equal(body.data.progress.scoreFormatted, '75.00');
    assert.equal(body.data.progress.correctUnits, 3);
    assert.equal(body.data.progress.totalUnits, 4);
  });

  await t.test('8. Operation key replay idempotency for matching game (BR-06)', async () => {
    const res = await fetch(`${baseUrl}/practice-attempts/${attemptId}/answers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        unitId: 'match_pair_1',
        answer: 'Xin chào',
        operationKey: 'pair_1_001', // Identical key and payload
      }),
    });

    assert.equal(res.status, 201);
    const body = await res.json();
    assert.equal(body.data.firstAnswer, 'Xin chào');
    assert.equal(body.data.isCorrect, true);
  });
});
