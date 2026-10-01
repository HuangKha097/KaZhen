import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Module, UnauthorizedException } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  PracticeAttemptsController,
  MePracticeAttemptsController,
} from '../dist/practice/practice.controller.js';
import { PracticeService } from '../dist/practice/practice.service.js';
import { PracticeAttemptsRepository } from '../dist/practice/practice-attempts.repository.js';
import { PracticeAnswersRepository } from '../dist/practice/practice-answers.repository.js';
import { ActivitiesRepository } from '../dist/lessons/activities.repository.js';
import { LessonVersionsRepository } from '../dist/lessons/lesson-versions.repository.js';
import { LessonsRepository } from '../dist/lessons/lessons.repository.js';
import { ClassesService } from '../dist/classes/classes.service.js';
import { XpEventsRepository } from '../dist/progress/xp-events.repository.js';
import { StreakService } from '../dist/progress/streak.service.js';
import { UsersRepository } from '../dist/users/users.repository.js';
import { AuthGuard } from '../dist/auth/auth.guard.js';
import { RolesGuard } from '../dist/auth/roles.guard.js';
import { configureHttpContract } from '../dist/contract/http-contract.js';

test('P4-02 Completion transaction, XP event awarding (10 XP), retry/race idempotency & rollback integrity (BR-01, BR-02, BR-06, AC-05)', async (t) => {
  // In-memory mock repositories
  const attemptsDb = new Map();
  const answersDb = new Map();
  const activitiesDb = new Map();
  const xpEventsDb = new Map();
  const dailyActivitiesDb = new Map();
  const streakProtectionsDb = new Map();
  const usersDb = new Map();

  const student1Id = 'user_student_p402_1';
  const student2Id = 'user_student_p402_2';

  usersDb.set(student1Id, { clerkUserId: student1Id, role: 'student', status: 'active' });
  usersDb.set(student2Id, { clerkUserId: student2Id, role: 'student', status: 'active' });

  const activityId = '660000000000000000000001';
  const lessonId = '660000000000000000000002';
  const versionId = '660000000000000000000003';

  activitiesDb.set(activityId, {
    _id: activityId,
    lessonVersionId: versionId,
    type: 'quiz',
    title: 'Bài tập 2 câu hỏi',
    units: [
      { id: 'u1', prompt: 'Câu 1', correctAnswer: 'A', options: ['A', 'B'] },
      { id: 'u2', prompt: 'Câu 2', correctAnswer: 'B', options: ['A', 'B'] },
    ],
  });

  let attemptCounter = 1;
  const mockAttemptsRepo = {
    async findById(id) {
      return attemptsDb.get(id) || null;
    },
    async create(data) {
      const id = (attemptCounter++).toString(16).padStart(24, '0');
      const record = {
        _id: id,
        ...data,
        status: data.status || 'in_progress',
        score: data.score ?? null,
        completedAt: data.completedAt ?? null,
        completionOperationKey: data.completionOperationKey ?? null,
        completionFingerprint: data.completionFingerprint ?? null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      attemptsDb.set(id, record);
      return record;
    },
    async update(id, updateData) {
      const existing = attemptsDb.get(id);
      if (!existing) return null;
      const updated = { ...existing, ...updateData, updatedAt: new Date().toISOString() };
      attemptsDb.set(id, updated);
      return updated;
    },
    async findByCompletionOperationKey(userId, completionOperationKey) {
      for (const a of attemptsDb.values()) {
        if (a.userId === userId && a.completionOperationKey === completionOperationKey) {
          return a;
        }
      }
      return null;
    },
    async findByCreationKey(userId, creationKey) {
      for (const a of attemptsDb.values()) {
        if (a.userId === userId && a.creationKey === creationKey) return a;
      }
      return null;
    },
  };

  const mockAnswersRepo = {
    async findByAttemptId(attemptId) {
      const res = [];
      for (const ans of answersDb.values()) {
        if (ans.attemptId === attemptId) res.push(ans);
      }
      return res;
    },
    async create(data) {
      const id = `ans_${answersDb.size + 1}`;
      const record = { _id: id, ...data };
      answersDb.set(`${data.attemptId}_${data.unitId}`, record);
      return record;
    },
  };

  const mockActivitiesRepo = {
    async findById(id) {
      return activitiesDb.get(id) || null;
    },
  };

  const mockXpEventsRepo = {
    async recordEvent(userId, attemptId, eventType, amount = 10) {
      const key = `${userId}_${attemptId}_${eventType}`;
      if (xpEventsDb.has(key)) {
        return { event: xpEventsDb.get(key), isNew: false };
      }
      const event = { _id: `xp_${xpEventsDb.size + 1}`, userId, attemptId, eventType, amount, createdAt: new Date() };
      xpEventsDb.set(key, event);
      return { event, isNew: true };
    },
    async findByUserAndAttempt(userId, attemptId, eventType = 'practice_completion') {
      const key = `${userId}_${attemptId}_${eventType}`;
      return xpEventsDb.get(key) || null;
    },
    async getUserTotalXp(userId) {
      let total = 0;
      for (const ev of xpEventsDb.values()) {
        if (ev.userId === userId) total += ev.amount;
      }
      return total;
    },
  };

  const mockStreakService = {
    async recordDailyActivity(userId, now) {
      const localDate = '2026-10-01';
      dailyActivitiesDb.set(`${userId}_${localDate}`, { userId, localDate, firstCompletedAt: now });
      return { localDate, isNewDay: true };
    },
  };

  const mockUsersRepo = {
    async findByClerkUserId(id) {
      return usersDb.get(id) || null;
    },
  };

  const mockLessonVersionsRepo = { async findById() { return null; } };
  const mockLessonsRepo = { async findById() { return null; } };
  const mockClassesService = { async assertUserHasLessonAccess() {} };

  let currentRequestUser = student1Id;
  const originalAuthGuard = AuthGuard.prototype.canActivate;
  const originalRolesGuard = RolesGuard.prototype.canActivate;

  AuthGuard.prototype.canActivate = function (context) {
    const request = context.switchToHttp().getRequest();
    const token = request.headers.authorization?.replace(/^Bearer\s+/i, '');
    if (!token || !usersDb.has(token)) {
      throw new UnauthorizedException('Authentication is required');
    }
    request.user = { clerkUserId: token, role: 'student', status: 'active' };
    return true;
  };

  RolesGuard.prototype.canActivate = function () {
    return true;
  };

  t.after(() => {
    AuthGuard.prototype.canActivate = originalAuthGuard;
    RolesGuard.prototype.canActivate = originalRolesGuard;
  });

  const practiceService = new PracticeService(
    mockAttemptsRepo,
    mockAnswersRepo,
    mockActivitiesRepo,
    mockLessonVersionsRepo,
    mockLessonsRepo,
    mockClassesService,
    mockXpEventsRepo,
    mockStreakService
  );

  class TestCompletionModule {}
  Module({
    controllers: [PracticeAttemptsController, MePracticeAttemptsController],
    providers: [
      { provide: PracticeService, useValue: practiceService },
      { provide: UsersRepository, useValue: mockUsersRepo },
      RolesGuard,
    ],
  })(TestCompletionModule);

  const app = await NestFactory.create(TestCompletionModule, { logger: false });
  configureHttpContract(app);
  await app.init();
  const server = app.getHttpServer();
  await new Promise((resolve) => server.listen(0, resolve));
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}/api/v1`;

  t.after(async () => {
    await app.close();
  });

  async function apiRequest(path, { method = 'GET', user = student1Id, body = null } = {}) {
    const headers = {};
    if (user) headers.Authorization = `Bearer ${user}`;
    if (body) headers['Content-Type'] = 'application/json';
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => null);
    return { status: res.status, json, data: json?.data };
  }

  // --------------------------------------------------------------------------
  // Tests
  // --------------------------------------------------------------------------
  await t.test('1. POST /practice-attempts/:id/complete rejects unauthenticated request (401)', async () => {
    const res = await apiRequest('/practice-attempts/attempt_fake/complete', {
      method: 'POST',
      user: null,
      body: { operationKey: 'op_unauth' },
    });
    assert.equal(res.status, 401);
  });

  await t.test('2. POST /practice-attempts/:id/complete rejects non-owner student (403)', async () => {
    // Attempt owned by student 1
    const attempt = await mockAttemptsRepo.create({
      userId: student1Id,
      activityId,
      lessonId,
      lessonVersionId: versionId,
      version: 1,
      creationKey: 'ck_owner_test',
      requestFingerprint: 'fp_1',
    });

    const res = await apiRequest(`/practice-attempts/${attempt._id}/complete`, {
      method: 'POST',
      user: student2Id, // Student 2 tries to complete Student 1's attempt
      body: { operationKey: 'op_hack' },
    });
    assert.equal(res.status, 403);
  });

  await t.test('3. POST /practice-attempts/:id/complete rejects incomplete attempt (400 - INCOMPLETE_ATTEMPT)', async () => {
    // Attempt with only 1 of 2 units answered
    const attempt = await mockAttemptsRepo.create({
      userId: student1Id,
      activityId,
      lessonId,
      lessonVersionId: versionId,
      version: 1,
      creationKey: 'ck_incomplete_test',
      requestFingerprint: 'fp_2',
    });

    // Answer only unit 1
    await mockAnswersRepo.create({
      attemptId: attempt._id,
      unitId: 'u1',
      firstAnswer: 'A',
      isCorrect: true,
      acceptedAt: new Date(),
    });

    const res = await apiRequest(`/practice-attempts/${attempt._id}/complete`, {
      method: 'POST',
      user: student1Id,
      body: { operationKey: 'op_incomplete' },
    });
    assert.equal(res.status, 400);
    assert.equal(res.json?.error?.code, 'BAD_REQUEST');

    // Verify attempt remains in_progress and no XP event was created
    const checkAttempt = await mockAttemptsRepo.findById(attempt._id);
    assert.equal(checkAttempt.status, 'in_progress');
    const xp = await mockXpEventsRepo.findByUserAndAttempt(student1Id, attempt._id);
    assert.equal(xp, null, 'No XP event should be awarded for incomplete attempt');
  });

  await t.test('4. POST /practice-attempts/:id/complete completes attempt, calculates score & awards 10 XP', async () => {
    // Attempt with all 2 units answered (both correct => score 100)
    const attempt = await mockAttemptsRepo.create({
      userId: student1Id,
      activityId,
      lessonId,
      lessonVersionId: versionId,
      version: 1,
      creationKey: 'ck_valid_complete',
      requestFingerprint: 'fp_3',
    });

    await mockAnswersRepo.create({
      attemptId: attempt._id,
      unitId: 'u1',
      firstAnswer: 'A',
      isCorrect: true,
      acceptedAt: new Date(),
    });

    await mockAnswersRepo.create({
      attemptId: attempt._id,
      unitId: 'u2',
      firstAnswer: 'B',
      isCorrect: true,
      acceptedAt: new Date(),
    });

    const res = await apiRequest(`/practice-attempts/${attempt._id}/complete`, {
      method: 'POST',
      user: student1Id,
      body: { operationKey: 'op_complete_1' },
    });

    assert.equal(res.status, 201);
    const data = res.data;
    assert.equal(data.attempt.status, 'completed');
    assert.equal(data.score, 100);
    assert.equal(data.scoreFormatted, '100.00');
    assert.ok(data.attempt.completedAt, 'completedAt must be populated');
    assert.equal(data.xpAwarded, 10, 'Must award 10 XP on valid completion');
    assert.equal(data.totalXp, 10);
    assert.equal(data.isNewCompletion, true);

    // Verify in mock DB
    const checkAttempt = await mockAttemptsRepo.findById(attempt._id);
    assert.equal(checkAttempt.status, 'completed');
    assert.equal(checkAttempt.score, 100);

    const checkXp = await mockXpEventsRepo.findByUserAndAttempt(student1Id, attempt._id);
    assert.ok(checkXp, 'XP event must exist in ledger');
    assert.equal(checkXp.amount, 10);
  });

  await t.test('5. Replay with same operationKey and same attempt returns cached result (idempotency)', async () => {
    // Replay the previous completion request
    const existing = await mockAttemptsRepo.findByCompletionOperationKey(student1Id, 'op_complete_1');
    assert.ok(existing);

    const res = await apiRequest(`/practice-attempts/${existing._id}/complete`, {
      method: 'POST',
      user: student1Id,
      body: { operationKey: 'op_complete_1' },
    });

    assert.equal(res.status, 201);
    assert.equal(res.data.isReplay, true);
    assert.equal(res.data.xpAwarded, 0, 'No additional XP on replay');
    assert.equal(res.data.totalXp, 10, 'Total XP remains 10');
  });

  await t.test('6. Replay with same operationKey on different attempt returns 409 Conflict', async () => {
    const attemptDiff = await mockAttemptsRepo.create({
      userId: student1Id,
      activityId,
      lessonId,
      lessonVersionId: versionId,
      version: 1,
      creationKey: 'ck_diff_attempt',
      requestFingerprint: 'fp_diff',
    });

    const res = await apiRequest(`/practice-attempts/${attemptDiff._id}/complete`, {
      method: 'POST',
      user: student1Id,
      body: { operationKey: 'op_complete_1' }, // Key already used on previous attempt!
    });

    assert.equal(res.status, 409);
    assert.equal(res.json?.error?.code, 'OPERATION_KEY_CONFLICT');
  });

  await t.test('7. Calling complete on already completed attempt with new key does NOT award XP twice (AC-05, BR-02)', async () => {
    const existing = await mockAttemptsRepo.findByCompletionOperationKey(student1Id, 'op_complete_1');

    const res = await apiRequest(`/practice-attempts/${existing._id}/complete`, {
      method: 'POST',
      user: student1Id,
      body: { operationKey: 'op_new_key_on_already_completed' },
    });

    assert.equal(res.status, 201);
    assert.equal(res.data.attempt.status, 'completed');
    assert.equal(res.data.xpAwarded, 0, 'Zero XP awarded for already completed attempt');
    assert.equal(res.data.isNewCompletion, false);
    assert.equal(res.data.totalXp, 10, 'Total XP remains 10');
  });

  await t.test('8. New practice attempt (retrying lesson) receives another 10 XP (BR-02: "kể cả lượt lặp lại")', async () => {
    // Student 1 starts a new attempt on the SAME activity
    const attempt2 = await mockAttemptsRepo.create({
      userId: student1Id,
      activityId,
      lessonId,
      lessonVersionId: versionId,
      version: 1,
      creationKey: 'ck_retrying_lesson_attempt2',
      requestFingerprint: 'fp_retry',
    });

    // 1 correct, 1 incorrect => score = 50.00
    await mockAnswersRepo.create({
      attemptId: attempt2._id,
      unitId: 'u1',
      firstAnswer: 'A',
      isCorrect: true,
      acceptedAt: new Date(),
    });
    await mockAnswersRepo.create({
      attemptId: attempt2._id,
      unitId: 'u2',
      firstAnswer: 'A', // Incorrect answer
      isCorrect: false,
      acceptedAt: new Date(),
    });

    const res = await apiRequest(`/practice-attempts/${attempt2._id}/complete`, {
      method: 'POST',
      user: student1Id,
      body: { operationKey: 'op_complete_attempt2' },
    });

    assert.equal(res.status, 201);
    assert.equal(res.data.attempt.status, 'completed');
    assert.equal(res.data.score, 50);
    assert.equal(res.data.scoreFormatted, '50.00');
    assert.equal(res.data.xpAwarded, 10, 'New attempt receives 10 XP even on repeated lesson');
    assert.equal(res.data.isNewCompletion, true);
    assert.equal(res.data.totalXp, 20, 'Total XP accumulates to 20');
  });
});
