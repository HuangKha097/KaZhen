import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Module, UnauthorizedException } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  MePracticeAttemptsController,
  PracticeAttemptsController,
} from '../dist/practice/practice.controller.js';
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

test('P3-05 Personal practice history, resume, and private content protection contract (BR-04, BR-05, BR-06)', async (t) => {
  // In-memory databases
  const attemptsDb = new Map();
  const answersDb = new Map();
  const activitiesDb = new Map();
  const lessonsDb = new Map();
  const versionsDb = new Map();
  const classMemberships = new Map(); // key: `${userId}:${classId}` -> status

  // 1. Setup Public Lesson & Activity
  const publicLessonId = '66f500000000000000000001';
  const publicVersionId = '66f500000000000000000002';
  const publicActivityId = '66f500000000000000000003';

  lessonsDb.set(publicLessonId, {
    _id: publicLessonId,
    title: 'Bài công khai: Giao tiếp cơ bản',
    scope: 'public',
    status: 'published',
    currentVersion: 1,
    publishedVersion: 1,
  });

  versionsDb.set(publicVersionId, {
    _id: publicVersionId,
    lessonId: publicLessonId,
    title: 'Bài công khai: Giao tiếp cơ bản',
    version: 1,
    status: 'published',
  });

  activitiesDb.set(publicActivityId, {
    _id: publicActivityId,
    lessonVersionId: publicVersionId,
    type: 'quiz',
    title: 'Trắc nghiệm công khai',
    instructions: 'Chọn đáp án đúng',
    order: 0,
    units: [
      {
        id: 'pub_u1',
        prompt: '你好',
        pinyin: 'nǐ hǎo',
        translation: 'Xin chào',
        options: ['Xin chào', 'Tạm biệt'],
        correctAnswer: 'Xin chào',
        explanation: 'Lời chào phổ biến',
      },
      {
        id: 'pub_u2',
        prompt: '谢谢',
        pinyin: 'xièxie',
        translation: 'Cảm ơn',
        options: ['Cảm ơn', 'Xin lỗi'],
        correctAnswer: 'Cảm ơn',
        explanation: 'Lời cảm ơn',
      },
    ],
  });

  // 2. Setup Class-Scoped Private Lesson & Activity
  const classId = '66f500000000000000000010';
  const classLessonId = '66f500000000000000000011';
  const classVersionId = '66f500000000000000000012';
  const classActivityId = '66f500000000000000000013';

  lessonsDb.set(classLessonId, {
    _id: classLessonId,
    classId,
    title: 'Bài học riêng của Lớp VIP HSK3',
    scope: 'class',
    status: 'published',
    currentVersion: 1,
    publishedVersion: 1,
  });

  versionsDb.set(classVersionId, {
    _id: classVersionId,
    lessonId: classLessonId,
    title: 'Bài học riêng của Lớp VIP HSK3',
    version: 1,
    status: 'published',
  });

  activitiesDb.set(classActivityId, {
    _id: classActivityId,
    lessonVersionId: classVersionId,
    type: 'quiz',
    title: 'Đề kiểm tra bí mật lớp HSK3',
    instructions: 'Đề riêng nội bộ cho thành viên lớp',
    order: 0,
    units: [
      {
        id: 'priv_u1',
        prompt: '尽管...但是...',
        pinyin: 'Jǐnguǎn... dànshì...',
        translation: 'Mặc dù... nhưng...',
        options: ['Mặc dù... nhưng...', 'Bởi vì... cho nên...'],
        correctAnswer: 'Mặc dù... nhưng...',
        explanation: 'Cấu trúc chuyển tiếp nhượng bộ',
      },
      {
        id: 'priv_u2',
        prompt: '不仅...而且...',
        pinyin: 'Bùjǐn... érqiě...',
        translation: 'Không những... mà còn...',
        options: ['Không những... mà còn...', 'Nếu... thì...'],
        correctAnswer: 'Không những... mà còn...',
        explanation: 'Cấu trúc tăng tiến',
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
    async findByUserId(userId, filter, options) {
      const limit = options?.limit ?? 20;
      const page = options?.page ?? 1;
      const skip = (page - 1) * limit;
      let items = Array.from(attemptsDb.values()).filter((a) => a.userId === userId);
      if (filter?.activityId) items = items.filter((a) => a.activityId === filter.activityId);
      if (filter?.lessonId) items = items.filter((a) => a.lessonId === filter.lessonId);
      if (filter?.status) items = items.filter((a) => a.status === filter.status);
      items.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      return items.slice(skip, skip + limit);
    },
    async countByUserId(userId, filter) {
      let items = Array.from(attemptsDb.values()).filter((a) => a.userId === userId);
      if (filter?.activityId) items = items.filter((a) => a.activityId === filter.activityId);
      if (filter?.lessonId) items = items.filter((a) => a.lessonId === filter.lessonId);
      if (filter?.status) items = items.filter((a) => a.status === filter.status);
      return items.length;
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
    async findByUnit(attemptId, unitId) {
      for (const ans of answersDb.values()) {
        if (ans.attemptId === attemptId && ans.unitId === unitId) return ans;
      }
      return null;
    },
    async findByOperationKey(attemptId, operationKey) {
      for (const ans of answersDb.values()) {
        if (ans.attemptId === attemptId && ans.operationKey === operationKey) return ans;
      }
      return null;
    },
    async create(data) {
      const id = (answerCounter++).toString(16).padStart(24, '0');
      const doc = {
        _id: id,
        ...data,
        createdAt: new Date(),
        updatedAt: new Date(),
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

  const mockLessonVersionsRepo = {
    async findById(id) {
      return versionsDb.get(id) || null;
    },
  };

  const mockClassesService = {
    async canAccessClassContent(userId, targetClassId) {
      const mem = classMemberships.get(`${userId}:${targetClassId}`);
      return mem?.status === 'approved';
    },
  };

  const mockUsersRepo = {
    async findByClerkId(clerkUserId) {
      return {
        clerkUserId,
        role: 'student',
        displayName: 'Test Student',
        status: 'active',
      };
    },
  };

  const originalAuthGuard = AuthGuard.prototype.canActivate;
  AuthGuard.prototype.canActivate = function (context) {
    const req = context.switchToHttp().getRequest();
    const authHeader = req.headers['authorization'];
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Token missing or malformed');
    }
    const token = authHeader.replace('Bearer ', '');
    req.user = { clerkUserId: token, role: 'student' };
    return true;
  };


  const originalRolesGuard = RolesGuard.prototype.canActivate;
  RolesGuard.prototype.canActivate = function () {
    return true;
  };


  function TestModule() {}

  Module({
    controllers: [PracticeAttemptsController, MePracticeAttemptsController],
    providers: [
      PracticeService,
      RolesGuard,
      { provide: PracticeAttemptsRepository, useValue: mockAttemptsRepo },
      { provide: PracticeAnswersRepository, useValue: mockAnswersRepo },
      { provide: ActivitiesRepository, useValue: mockActivitiesRepo },
      { provide: LessonsRepository, useValue: mockLessonsRepo },
      { provide: LessonVersionsRepository, useValue: mockLessonVersionsRepo },
      { provide: ClassesService, useValue: mockClassesService },
      { provide: UsersRepository, useValue: mockUsersRepo },
    ],
  })(TestModule);


  const app = await NestFactory.create(TestModule, { logger: false });
  configureHttpContract(app);
  await app.init();
  const server = app.getHttpServer();
  await server.listen(0);
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}/api/v1`;

  // Student identities
  const studentA = 'clerk_student_alice';
  const studentB = 'clerk_student_bob';
  let mockAuthHeader = '';

  try {
    // -------------------------------------------------------------
    // Test 1: Unauthenticated requests are rejected (401)
    // -------------------------------------------------------------
    await t.test('1. GET /practice-attempts and /me/practice-attempts rejects unauthenticated (401)', async () => {
      mockAuthHeader = '';
      const res1 = await fetch(`${baseUrl}/practice-attempts`);
      assert.equal(res1.status, 401);

      const res2 = await fetch(`${baseUrl}/me/practice-attempts`);
      assert.equal(res2.status, 401);
    });

    // -------------------------------------------------------------
    // Test 2: Student A starts an attempt on public lesson and answers Q1
    // -------------------------------------------------------------
    let studentA_pubAttemptId = '';
    await t.test('2. Student A starts public attempt and answers 1 unit -> score 50.00', async () => {
      mockAuthHeader = `Bearer ${studentA}`;
      const startRes = await fetch(`${baseUrl}/practice-attempts`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: mockAuthHeader,
        },
        body: JSON.stringify({
          activityId: publicActivityId,
          operationKey: 'alice_pub_start',
        }),
      });
      assert.equal(startRes.status, 201);
      const startJson = await startRes.json();
      studentA_pubAttemptId = startJson.data.id;

      // Answer Q1 correctly (Xin chào)
      const ansRes = await fetch(`${baseUrl}/practice-attempts/${studentA_pubAttemptId}/answers`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: mockAuthHeader,
        },
        body: JSON.stringify({
          unitId: 'pub_u1',
          answer: 'Xin chào',
          operationKey: 'alice_pub_ans1',
        }),
      });
      assert.equal(ansRes.status, 201);
      const ansJson = await ansRes.json();
      assert.equal(ansJson.data.scoreFormatted, '50.00');
    });

    // -------------------------------------------------------------
    // Test 3: Strict Ownership - Student B CANNOT read Student A's attempt
    // -------------------------------------------------------------
    await t.test('3. Student B cannot read Student A attempt via GET /practice-attempts/:id (403 Forbidden)', async () => {
      mockAuthHeader = `Bearer ${studentB}`;
      const res = await fetch(`${baseUrl}/practice-attempts/${studentA_pubAttemptId}`, {
        headers: { Authorization: mockAuthHeader },
      });
      assert.equal(res.status, 403);
      const json = await res.json();
      assert.equal(json.error.code, 'FORBIDDEN');
    });

    // -------------------------------------------------------------
    // Test 4: Student B starts their own attempt -> Personal History Isolation
    // -------------------------------------------------------------
    let studentB_pubAttemptId = '';
    await t.test('4. Personal History isolation: Student B history only shows B attempts', async () => {
      mockAuthHeader = `Bearer ${studentB}`;
      const startRes = await fetch(`${baseUrl}/practice-attempts`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: mockAuthHeader,
        },
        body: JSON.stringify({
          activityId: publicActivityId,
          operationKey: 'bob_pub_start',
        }),
      });
      assert.equal(startRes.status, 201);
      const startJson = await startRes.json();
      studentB_pubAttemptId = startJson.data.id;

      // Query Student B history via /practice-attempts
      const bHistoryRes = await fetch(`${baseUrl}/practice-attempts`, {
        headers: { Authorization: mockAuthHeader },
      });
      assert.equal(bHistoryRes.status, 200);
      const bHistoryJson = await bHistoryRes.json();
      assert.equal(bHistoryJson.data.length, 1);
      assert.equal(bHistoryJson.data[0].id, studentB_pubAttemptId);
      assert.equal(bHistoryJson.data[0].userId, studentB);

      // Query Student A history via /me/practice-attempts
      mockAuthHeader = `Bearer ${studentA}`;
      const aHistoryRes = await fetch(`${baseUrl}/me/practice-attempts`, {
        headers: { Authorization: mockAuthHeader },
      });
      assert.equal(aHistoryRes.status, 200);
      const aHistoryJson = await aHistoryRes.json();
      assert.equal(aHistoryJson.data.length, 1);
      assert.equal(aHistoryJson.data[0].id, studentA_pubAttemptId);
      assert.equal(aHistoryJson.data[0].userId, studentA);
      assert.equal(aHistoryJson.data[0].scoreFormatted, '50.00');
    });

    // -------------------------------------------------------------
    // Test 5: Class Lesson Flow - Student A is approved in Class VIP
    // -------------------------------------------------------------
    let studentA_classAttemptId = '';
    await t.test('5. Student A approved in class starts private class attempt and answers Q1', async () => {
      // Approve membership
      classMemberships.set(`${studentA}:${classId}`, { status: 'approved' });

      mockAuthHeader = `Bearer ${studentA}`;
      const startRes = await fetch(`${baseUrl}/practice-attempts`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: mockAuthHeader,
        },
        body: JSON.stringify({
          activityId: classActivityId,
          operationKey: 'alice_class_start',
        }),
      });
      assert.equal(startRes.status, 201);
      const startJson = await startRes.json();
      studentA_classAttemptId = startJson.data.id;

      // Alice answers Q1 correctly -> 1/2 = 50.00
      const ansRes = await fetch(`${baseUrl}/practice-attempts/${studentA_classAttemptId}/answers`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: mockAuthHeader,
        },
        body: JSON.stringify({
          unitId: 'priv_u1',
          answer: 'Mặc dù... nhưng...',
          operationKey: 'alice_class_ans1',
        }),
      });
      assert.equal(ansRes.status, 201);
      const ansJson = await ansRes.json();
      assert.equal(ansJson.data.scoreFormatted, '50.00');

      // Check GET attempt while in class -> units are accessible
      const readRes = await fetch(`${baseUrl}/practice-attempts/${studentA_classAttemptId}`, {
        headers: { Authorization: mockAuthHeader },
      });
      assert.equal(readRes.status, 200);
      const readJson = await readRes.json();
      assert.equal(readJson.data.hasContentAccess, true);
      assert.equal(readJson.data.contentRestricted, false);
      assert.equal(readJson.data.activity.units.length, 2);
    });

    // -------------------------------------------------------------
    // Test 6: Student A leaves the class (BR-04)
    // -------------------------------------------------------------
    await t.test('6. Student A leaves class: Results are retained, but private content is redacted (BR-04/05/06)', async () => {
      // Alice leaves class
      classMemberships.set(`${studentA}:${classId}`, { status: 'left' });

      mockAuthHeader = `Bearer ${studentA}`;

      // A) Resume / Read attempt:
      const readRes = await fetch(`${baseUrl}/practice-attempts/${studentA_classAttemptId}`, {
        headers: { Authorization: mockAuthHeader },
      });
      assert.equal(readRes.status, 200);
      const readJson = await readRes.json();

      // Student STILL RETAINS their results:
      assert.equal(readJson.data.attempt.score, 50);
      assert.equal(readJson.data.attempt.scoreFormatted, '50.00');
      assert.equal(readJson.data.progress.correctUnits, 1);
      assert.equal(readJson.data.progress.totalUnits, 2);
      assert.equal(readJson.data.answers.length, 1);

      // BUT private content is PROTECTED and NOT LEAKED:
      assert.equal(readJson.data.hasContentAccess, false);
      assert.equal(readJson.data.contentRestricted, true);
      assert.ok(readJson.data.restrictionNotice);
      // Private questions are stripped!
      assert.equal(readJson.data.activity.units.length, 0);

      // B) Trying to submit an answer after leaving class is rejected (403 Forbidden):
      const ansRes = await fetch(`${baseUrl}/practice-attempts/${studentA_classAttemptId}/answers`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: mockAuthHeader,
        },
        body: JSON.stringify({
          unitId: 'priv_u2',
          answer: 'Không những... mà còn...',
          operationKey: 'alice_class_ans2_after_leave',
        }),
      });
      assert.equal(ansRes.status, 403);
      const ansJson = await ansRes.json();
      assert.equal(ansJson.error.code, 'FORBIDDEN');
    });

    // -------------------------------------------------------------
    // Test 7: Personal History lists attempts with contentRestricted flag
    // -------------------------------------------------------------
    await t.test('7. Personal History reflects content access status and pagination', async () => {
      mockAuthHeader = `Bearer ${studentA}`;

      const historyRes = await fetch(`${baseUrl}/practice-attempts?limit=10&page=1`, {
        headers: { Authorization: mockAuthHeader },
      });
      assert.equal(historyRes.status, 200);
      const historyJson = await historyRes.json();

      assert.equal(historyJson.data.length, 2);
      assert.equal(historyJson.meta.total, 2);
      assert.equal(historyJson.meta.page, 1);

      // Class attempt has contentRestricted = true
      const classAttemptSummary = historyJson.data.find((a) => a.id === studentA_classAttemptId);
      assert.ok(classAttemptSummary);
      assert.equal(classAttemptSummary.scope, 'class');
      assert.equal(classAttemptSummary.hasContentAccess, false);
      assert.equal(classAttemptSummary.contentRestricted, true);
      assert.equal(classAttemptSummary.scoreFormatted, '50.00');

      // Public attempt has contentRestricted = false
      const pubAttemptSummary = historyJson.data.find((a) => a.id === studentA_pubAttemptId);
      assert.ok(pubAttemptSummary);
      assert.equal(pubAttemptSummary.scope, 'public');
      assert.equal(pubAttemptSummary.hasContentAccess, true);
      assert.equal(pubAttemptSummary.contentRestricted, false);
    });

    // -------------------------------------------------------------
    // Test 8: Filter practice history by lessonId, activityId, and status
    // -------------------------------------------------------------
    await t.test('8. Filter practice history by lessonId and status', async () => {
      mockAuthHeader = `Bearer ${studentA}`;

      const filterRes = await fetch(`${baseUrl}/practice-attempts?lessonId=${classLessonId}`, {
        headers: { Authorization: mockAuthHeader },
      });
      assert.equal(filterRes.status, 200);
      const filterJson = await filterRes.json();
      assert.equal(filterJson.data.length, 1);
      assert.equal(filterJson.data[0].id, studentA_classAttemptId);
      assert.equal(filterJson.meta.total, 1);
    });
  } finally {
    AuthGuard.prototype.canActivate = originalAuthGuard;
    RolesGuard.prototype.canActivate = originalRolesGuard;
    await app.close();
  }
});

