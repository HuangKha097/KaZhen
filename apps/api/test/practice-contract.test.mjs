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
import { LessonVersionsRepository } from '../dist/lessons/lesson-versions.repository.js';
import { LessonsRepository } from '../dist/lessons/lessons.repository.js';
import { ClassesRepository } from '../dist/classes/classes.repository.js';
import { ClassesService } from '../dist/classes/classes.service.js';
import { MembershipsRepository } from '../dist/classes/memberships.repository.js';
import { UsersRepository } from '../dist/users/users.repository.js';
import { AuthGuard } from '../dist/auth/auth.guard.js';
import { RolesGuard } from '../dist/auth/roles.guard.js';
import { configureHttpContract } from '../dist/contract/http-contract.js';

test('P3-01 Practice attempts, answers, version snapshot, ownership, and operation keys (BR-01, BR-06)', async (t) => {
  // In-memory mock repositories
  const attemptsDb = new Map();
  const answersDb = new Map();
  const activitiesDb = new Map();
  const lessonVersionsDb = new Map();
  const lessonsDb = new Map();
  const classesDb = new Map();
  const membershipsDb = new Map();
  const usersDb = new Map();

  // Seed Users
  usersDb.set('teacher_1', {
    _id: 'db_teacher_1',
    clerkUserId: 'teacher_1',
    role: 'teacher',
    displayName: 'Thầy Trương',
    locale: 'vi',
    status: 'active',
  });
  usersDb.set('student_1', {
    _id: 'db_student_1',
    clerkUserId: 'student_1',
    role: 'student',
    displayName: 'Học sinh An',
    locale: 'vi',
    status: 'active',
  });
  usersDb.set('student_2', {
    _id: 'db_student_2',
    clerkUserId: 'student_2',
    role: 'student',
    displayName: 'Học sinh Bình',
    locale: 'vi',
    status: 'active',
  });
  usersDb.set('outsider_student', {
    _id: 'db_outsider',
    clerkUserId: 'outsider_student',
    role: 'student',
    displayName: 'Học sinh Cường (Ngoài lớp)',
    locale: 'vi',
    status: 'active',
  });

  // Seed Class owned by teacher_1
  classesDb.set('cls_1', {
    _id: 'cls_1',
    teacherId: 'teacher_1',
    name: 'Lớp HSK 1',
    code: 'HSK101',
    status: 'active',
  });

  // Seed Membership: student_1 is approved in cls_1
  membershipsDb.set('student_1_cls_1', {
    _id: 'mem_1',
    userId: 'student_1',
    classId: 'cls_1',
    status: 'approved',
    statusHistory: [],
  });

  // Seed Public Published Lesson with Quiz Activity
  const publicLessonId = '660000000000000000000001';
  const publicVersionId = '660000000000000000000002';
  const publicActivityId = '660000000000000000000003';

  lessonsDb.set(publicLessonId, {
    _id: publicLessonId,
    teacherId: 'teacher_1',
    title: 'Bài 1: Chào hỏi',
    slug: 'bai-1-chao-hoi',
    description: 'Từ vựng chào hỏi',
    scope: 'public',
    classId: null,
    status: 'published',
    currentVersion: 1,
    publishedVersion: 1,
  });

  lessonVersionsDb.set(publicVersionId, {
    _id: publicVersionId,
    lessonId: publicLessonId,
    version: 1,
    status: 'published',
    title: 'Bài 1: Chào hỏi',
    description: '',
    visibility: 'public',
    allowedClassIds: [],
    content: {},
    publishedAt: new Date(),
  });

  activitiesDb.set(publicActivityId, {
    _id: publicActivityId,
    lessonVersionId: publicVersionId,
    type: 'quiz',
    title: 'Trắc nghiệm Chào hỏi',
    instructions: 'Chọn đáp án đúng nhất',
    order: 0,
    units: [
      {
        id: 'q1',
        prompt: '你好 nghĩa là gì?',
        pinyin: 'nǐ hǎo',
        translation: '',
        options: ['Tạm biệt', 'Xin chào', 'Cảm ơn'],
        correctAnswer: 'Xin chào',
        explanation: '你好 (nǐ hǎo) nghĩa là xin chào.',
        requiresAudio: false,
      },
      {
        id: 'q2',
        prompt: '谢谢 nghĩa là gì?',
        pinyin: 'xièxie',
        translation: '',
        options: ['Xin lỗi', 'Cảm ơn', 'Không có chi'],
        correctAnswer: 'Cảm ơn',
        explanation: '谢谢 (xièxie) nghĩa là cảm ơn.',
        requiresAudio: false,
      },
      {
        id: 'q3',
        prompt: '再见 nghĩa là gì?',
        pinyin: 'zàijiàn',
        translation: '',
        options: ['Hẹn gặp lại', 'Xin chào', 'Cảm ơn'],
        correctAnswer: 'Hẹn gặp lại',
        explanation: '再见 (zàijiàn) nghĩa là tạm biệt/hẹn gặp lại.',
        requiresAudio: false,
      },
    ],
  });

  // Seed Class-scoped Published Lesson with Matching Activity
  const classLessonId = '660000000000000000000010';
  const classVersionId = '660000000000000000000011';
  const classActivityId = '660000000000000000000012';

  lessonsDb.set(classLessonId, {
    _id: classLessonId,
    teacherId: 'teacher_1',
    title: 'Bài Lớp: Số đếm',
    slug: 'bai-lop-so-dem',
    description: '',
    scope: 'class',
    classId: 'cls_1',
    status: 'published',
    currentVersion: 1,
    publishedVersion: 1,
  });

  lessonVersionsDb.set(classVersionId, {
    _id: classVersionId,
    lessonId: classLessonId,
    version: 1,
    status: 'published',
    title: 'Bài Lớp: Số đếm',
    visibility: 'class',
    allowedClassIds: ['cls_1'],
    content: {},
    publishedAt: new Date(),
  });

  activitiesDb.set(classActivityId, {
    _id: classActivityId,
    lessonVersionId: classVersionId,
    type: 'matching',
    title: 'Ghép cặp số đếm',
    instructions: 'Nối Hán tự với pinyin',
    order: 0,
    units: [
      { id: 'm1', prompt: '一', correctAnswer: 'yī' },
      { id: 'm2', prompt: '二', correctAnswer: 'èr' },
    ],
  });

  // Seed Archived Lesson
  const archivedLessonId = '660000000000000000000020';
  const archivedVersionId = '660000000000000000000021';
  const archivedActivityId = '660000000000000000000022';

  lessonsDb.set(archivedLessonId, {
    _id: archivedLessonId,
    teacherId: 'teacher_1',
    title: 'Bài cũ đã lưu trữ',
    slug: 'bai-cu',
    scope: 'public',
    classId: null,
    status: 'archived',
    currentVersion: 1,
    publishedVersion: 1,
  });

  lessonVersionsDb.set(archivedVersionId, {
    _id: archivedVersionId,
    lessonId: archivedLessonId,
    version: 1,
    status: 'archived',
    title: 'Bài cũ đã lưu trữ',
  });

  activitiesDb.set(archivedActivityId, {
    _id: archivedActivityId,
    lessonVersionId: archivedVersionId,
    type: 'quiz',
    title: 'Quiz cũ',
    units: [{ id: 'old_1', prompt: 'Old?', options: ['A', 'B'], correctAnswer: 'A' }],
  });

  // Seed Draft Lesson
  const draftLessonId = '660000000000000000000030';
  const draftVersionId = '660000000000000000000031';
  const draftActivityId = '660000000000000000000032';

  lessonsDb.set(draftLessonId, {
    _id: draftLessonId,
    teacherId: 'teacher_1',
    title: 'Bài nháp chưa xuất bản',
    slug: 'bai-nhap',
    scope: 'public',
    status: 'draft',
    currentVersion: 1,
    publishedVersion: null,
  });

  lessonVersionsDb.set(draftVersionId, {
    _id: draftVersionId,
    lessonId: draftLessonId,
    version: 1,
    status: 'draft',
    title: 'Bài nháp',
  });

  activitiesDb.set(draftActivityId, {
    _id: draftActivityId,
    lessonVersionId: draftVersionId,
    type: 'quiz',
    title: 'Quiz nháp',
    units: [{ id: 'draft_1', prompt: 'Draft?', options: ['A', 'B'], correctAnswer: 'A' }],
  });

  // ID counters for generated entities
  let attemptIdCounter = 1;
  let answerIdCounter = 1;

  const mockPracticeAttemptsRepository = {
    async create(data) {
      // Validate unique (userId, creationKey)
      for (const a of attemptsDb.values()) {
        if (a.userId === data.userId && a.creationKey === data.creationKey) {
          const err = new Error('E11000 duplicate key error collection: practiceattempts');
          err.code = 11000;
          throw err;
        }
      }
      const hex = (attemptIdCounter++).toString(16).padStart(24, '0');
      const id = hex;
      const record = {
        _id: id,
        userId: data.userId,
        activityId: data.activityId,
        lessonId: data.lessonId,
        lessonVersionId: data.lessonVersionId,
        version: data.version,
        creationKey: data.creationKey,
        requestFingerprint: data.requestFingerprint,
        status: data.status || 'in_progress',
        score: data.score ?? null,
        completedAt: data.completedAt ?? null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      attemptsDb.set(id, record);
      return record;
    },
    async findById(id) {
      return attemptsDb.get(id) || null;
    },
    async findByCreationKey(userId, creationKey) {
      for (const a of attemptsDb.values()) {
        if (a.userId === userId && a.creationKey === creationKey) {
          return a;
        }
      }
      return null;
    },
    async findByCompletionOperationKey(userId, key) {
      return [...attemptsDb.values()].find(attempt => attempt.userId === userId && attempt.completionOperationKey === key) ?? null;
    },
    async findByUserId(userId, options) {
      const results = [];
      for (const a of attemptsDb.values()) {
        if (a.userId === userId) results.push(a);
      }
      results.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      const page = options?.page ?? 1;
      const limit = options?.limit ?? 20;
      return results.slice((page - 1) * limit, page * limit);
    },
    async update(id, data) {
      const a = attemptsDb.get(id);
      if (!a) return null;
      Object.assign(a, data, { updatedAt: new Date().toISOString() });
      return a;
    },
  };

  const mockPracticeAnswersRepository = {
    async create(data) {
      // Validate unique (attemptId, unitId)
      for (const ans of answersDb.values()) {
        if (ans.attemptId === data.attemptId && ans.unitId === data.unitId) {
          const err = new Error('E11000 duplicate key error collection: practiceanswers unitId');
          err.code = 11000;
          throw err;
        }
        if (ans.attemptId === data.attemptId && ans.operationKey === data.operationKey) {
          const err = new Error('E11000 duplicate key error collection: practiceanswers operationKey');
          err.code = 11000;
          throw err;
        }
      }
      const hex = (answerIdCounter++).toString(16).padStart(24, '0');
      const id = hex;
      const record = {
        _id: id,
        attemptId: data.attemptId,
        unitId: data.unitId,
        firstAnswer: data.firstAnswer,
        isCorrect: data.isCorrect ?? null,
        acceptedAt: data.acceptedAt || new Date(),
        operationKey: data.operationKey,
        requestFingerprint: data.requestFingerprint,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      answersDb.set(id, record);
      return record;
    },
    async findByAttemptId(attemptId) {
      const results = [];
      for (const ans of answersDb.values()) {
        if (ans.attemptId === attemptId) results.push(ans);
      }
      return results.sort((a, b) => new Date(a.acceptedAt).getTime() - new Date(b.acceptedAt).getTime());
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
  };

  const mockActivitiesRepository = {
    async findById(id) {
      return activitiesDb.get(id) || null;
    },
  };

  const mockLessonVersionsRepository = {
    async findById(id) {
      return lessonVersionsDb.get(id) || null;
    },
  };

  const mockLessonsRepository = {
    async findById(id) {
      return lessonsDb.get(id) || null;
    },
  };

  const mockClassesRepository = {
    async findById(id) {
      return classesDb.get(id) || null;
    },
  };

  const mockMembershipsRepository = {
    async find(userId, classId) {
      return membershipsDb.get(`${userId}_${classId}`) || null;
    },
    async findByUserId(userId) {
      const results = [];
      for (const m of membershipsDb.values()) {
        if (m.userId === userId) results.push(m);
      }
      return results;
    },
  };

  const mockUsersRepository = {
    async findByClerkId(clerkUserId) {
      return usersDb.get(clerkUserId) || null;
    },
  };

  // Mock guards
  const originalAuthGuard = AuthGuard.prototype.canActivate;
  AuthGuard.prototype.canActivate = function (context) {
    const request = context.switchToHttp().getRequest();
    const token = request.headers.authorization?.replace(/^Bearer\s+/i, '');
    if (!token || !usersDb.has(token)) {
      throw new UnauthorizedException('Authentication is required');
    }
    request.user = { clerkUserId: token };
    request.dbUser = usersDb.get(token);
    return true;
  };

  t.after(() => {
    AuthGuard.prototype.canActivate = originalAuthGuard;
  });

  class PracticeTestModule {}
  Module({
    controllers: [PracticeAttemptsController],
    providers: [
      PracticeService,
      ClassesService,
      RolesGuard,
      { provide: PracticeAttemptsRepository, useValue: mockPracticeAttemptsRepository },
      { provide: PracticeAnswersRepository, useValue: mockPracticeAnswersRepository },
      { provide: ActivitiesRepository, useValue: mockActivitiesRepository },
      { provide: LessonVersionsRepository, useValue: mockLessonVersionsRepository },
      { provide: LessonsRepository, useValue: mockLessonsRepository },
      { provide: ClassesRepository, useValue: mockClassesRepository },
      { provide: MembershipsRepository, useValue: mockMembershipsRepository },
      { provide: UsersRepository, useValue: mockUsersRepository },
    ],
  })(PracticeTestModule);

  const app = await NestFactory.create(PracticeTestModule, { logger: false });
  configureHttpContract(app);
  await app.init();
  const server = app.getHttpServer();
  await new Promise((resolve) => server.listen(0, resolve));
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}/api/v1`;

  t.after(async () => {
    await app.close();
  });

  async function apiRequest(path, { method = 'GET', user = null, body = null } = {}) {
    const headers = {};
    if (user) {
      headers['Authorization'] = `Bearer ${user}`;
    }
    if (body !== null) {
      headers['Content-Type'] = 'application/json';
    }
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body !== null ? JSON.stringify(body) : undefined,
    });
    let resBody = null;
    const text = await res.text();
    try {
      resBody = JSON.parse(text);
    } catch {
      resBody = text;
    }
    return { status: res.status, body: resBody };
  }

  let attemptId = null;

  // 1. Unauthenticated start attempt rejected
  await t.test('1. POST /practice-attempts rejects unauthenticated request (401)', async () => {
    const res = await apiRequest('/practice-attempts', {
      method: 'POST',
      body: { activityId: publicActivityId, operationKey: 'op_start_1' },
    });
    assert.equal(res.status, 401);
  });

  // 2. Whitelist validation: unexpected properties rejected before service
  await t.test('2. POST /practice-attempts rejects unwhitelisted fields (score, xp, role) with 400', async () => {
    const res = await apiRequest('/practice-attempts', {
      method: 'POST',
      user: 'student_1',
      body: {
        activityId: publicActivityId,
        operationKey: 'op_start_bad_1',
        score: 100, // forbidden unwhitelisted field
      },
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.error?.code, 'VALIDATION_ERROR');
  });

  // 3. Validation: malformed activityId or operationKey rejected
  await t.test('3. POST /practice-attempts rejects malformed activityId and operationKey', async () => {
    const res1 = await apiRequest('/practice-attempts', {
      method: 'POST',
      user: 'student_1',
      body: { activityId: 'invalid-id', operationKey: 'valid_key_1' },
    });
    assert.equal(res1.status, 400);

    const res2 = await apiRequest('/practice-attempts', {
      method: 'POST',
      user: 'student_1',
      body: { activityId: publicActivityId, operationKey: 'bad key with spaces!' },
    });
    assert.equal(res2.status, 400);
  });

  // 4. Successful start attempt on public activity
  await t.test('4. POST /practice-attempts successfully starts an attempt with version snapshot', async () => {
    const res = await apiRequest('/practice-attempts', {
      method: 'POST',
      user: 'student_1',
      body: {
        activityId: publicActivityId,
        operationKey: 'op_start_success_1',
      },
    });
    assert.equal(res.status, 201);
    assert.ok(res.body.data?.id);
    attemptId = res.body.data.id;
    assert.equal(res.body.data.userId, 'student_1');
    assert.equal(res.body.data.activityId, publicActivityId);
    assert.equal(res.body.data.lessonId, publicLessonId);
    assert.equal(res.body.data.version, 1);
    assert.equal(res.body.data.status, 'in_progress');
    assert.equal(res.body.data.score, null);
  });

  // 5. Operation key idempotency: Replaying with same key returns identical attempt without duplicating
  await t.test('5. POST /practice-attempts with same operationKey returns cached attempt (idempotent)', async () => {
    const res = await apiRequest('/practice-attempts', {
      method: 'POST',
      user: 'student_1',
      body: {
        activityId: publicActivityId,
        operationKey: 'op_start_success_1',
      },
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.data?.id, attemptId);
    assert.equal(attemptsDb.size, 1); // no duplicate attempt document created
  });

  // 6. Operation key conflict: Same key with different payload throws 409
  await t.test('6. POST /practice-attempts with same operationKey but different payload returns 409', async () => {
    const res = await apiRequest('/practice-attempts', {
      method: 'POST',
      user: 'student_1',
      body: {
        activityId: classActivityId, // different activity!
        operationKey: 'op_start_success_1',
      },
    });
    assert.equal(res.status, 409);
    assert.equal(res.body.error?.code, 'OPERATION_KEY_CONFLICT');
  });

  // 7. BR-05: Archived lessons cannot start new attempts
  await t.test('7. POST /practice-attempts rejects starting attempt on archived lesson (400)', async () => {
    const res = await apiRequest('/practice-attempts', {
      method: 'POST',
      user: 'student_1',
      body: {
        activityId: archivedActivityId,
        operationKey: 'op_archived_attempt',
      },
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.error?.code, 'VALIDATION_ERROR');
  });

  // 8. BR-05: Draft lessons hidden from student
  await t.test('8. POST /practice-attempts rejects starting attempt on draft lesson by student (404)', async () => {
    const res = await apiRequest('/practice-attempts', {
      method: 'POST',
      user: 'student_1',
      body: {
        activityId: draftActivityId,
        operationKey: 'op_draft_attempt',
      },
    });
    assert.equal(res.status, 404);
  });

  // 9. BR-04: Class lesson rejects outsider student
  await t.test('9. POST /practice-attempts rejects starting class attempt for non-member (403)', async () => {
    const res = await apiRequest('/practice-attempts', {
      method: 'POST',
      user: 'outsider_student',
      body: {
        activityId: classActivityId,
        operationKey: 'op_class_outsider',
      },
    });
    assert.equal(res.status, 403);
    assert.equal(res.body.error?.code, 'FORBIDDEN');
  });

  // 10. BR-04: Class lesson allows approved student
  await t.test('10. POST /practice-attempts allows approved class student (201)', async () => {
    const res = await apiRequest('/practice-attempts', {
      method: 'POST',
      user: 'student_1',
      body: {
        activityId: classActivityId,
        operationKey: 'op_class_approved',
      },
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.data.activityId, classActivityId);
    assert.equal(res.body.data.status, 'in_progress');
  });

  await t.test('Scheduled practice rejects new attempts before opening and after closing', async () => {
    const lesson = [...lessonsDb.values()].find(item => item.scope === 'class');
    assert.ok(lesson);
    try {
      for (const [field, value] of [['opensAt', new Date(Date.now() + 3_600_000)], ['closesAt', new Date(Date.now() - 3_600_000)]]) {
        lesson[field] = value;
        const res = await apiRequest('/practice-attempts', {
          method: 'POST', user: 'student_1', body: { activityId: classActivityId, operationKey: 'scheduled_' + field },
        });
        assert.equal(res.status, 400);
        assert.equal(res.body.error?.code, 'LESSON_REVIEW_CLOSED');
        delete lesson[field];
      }
    } finally {
      delete lesson.opensAt;
      delete lesson.closesAt;
    }
  });

  // 11. Answers: Unauthenticated rejected
  await t.test('11. POST /practice-attempts/:id/answers rejects unauthenticated (401)', async () => {
    const res = await apiRequest(`/practice-attempts/${attemptId}/answers`, {
      method: 'POST',
      body: { unitId: 'q1', answer: 'Xin chào', operationKey: 'op_ans_1' },
    });
    assert.equal(res.status, 401);
  });

  // 12. Ownership: Non-owner student cannot answer someone else\'s attempt
  await t.test('12. POST /practice-attempts/:id/answers rejects non-owner student (403)', async () => {
    const res = await apiRequest(`/practice-attempts/${attemptId}/answers`, {
      method: 'POST',
      user: 'student_2', // student_2 does not own attemptId
      body: { unitId: 'q1', answer: 'Xin chào', operationKey: 'op_ans_student2' },
    });
    assert.equal(res.status, 403);
    assert.equal(res.body.error?.code, 'FORBIDDEN');
  });

  // 13. Unit not in activity rejected
  await t.test('13. POST /practice-attempts/:id/answers rejects non-existent unitId (400)', async () => {
    const res = await apiRequest(`/practice-attempts/${attemptId}/answers`, {
      method: 'POST',
      user: 'student_1',
      body: { unitId: 'non_existent_unit', answer: 'Xin chào', operationKey: 'op_ans_invalid_unit' },
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.error?.code, 'VALIDATION_ERROR');
  });

  // 14. Whitelist validation: unwhitelisted fields in answer body rejected
  await t.test('14. POST /practice-attempts/:id/answers rejects unwhitelisted fields (isCorrect, score) (400)', async () => {
    const res = await apiRequest(`/practice-attempts/${attemptId}/answers`, {
      method: 'POST',
      user: 'student_1',
      body: {
        unitId: 'q1',
        answer: 'Xin chào',
        operationKey: 'op_ans_bad_fields',
        isCorrect: true, // forbidden unwhitelisted field
      },
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.error?.code, 'VALIDATION_ERROR');
  });

  // 15. Valid first answer submission (BR-01)
  await t.test('15. POST /practice-attempts/:id/answers successfully records first answer', async () => {
    const res = await apiRequest(`/practice-attempts/${attemptId}/answers`, {
      method: 'POST',
      user: 'student_1',
      body: {
        unitId: 'q1',
        answer: 'Xin chào',
        operationKey: 'op_ans_q1_1',
      },
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.data.unitId, 'q1');
    assert.equal(res.body.data.firstAnswer, 'Xin chào');
    assert.equal(res.body.data.isCorrect, true);
    assert.equal(res.body.data.isFirstAnswer, true);
    assert.ok(res.body.data.acceptedAt);
  });

  // 16. Answer operationKey replay: same operationKey & same answer returns identical result
  await t.test('16. POST /practice-attempts/:id/answers replay with same operationKey returns cached result', async () => {
    const res = await apiRequest(`/practice-attempts/${attemptId}/answers`, {
      method: 'POST',
      user: 'student_1',
      body: {
        unitId: 'q1',
        answer: 'Xin chào',
        operationKey: 'op_ans_q1_1',
      },
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.data.firstAnswer, 'Xin chào');
    assert.equal(res.body.data.isFirstAnswer, true);
    assert.equal(answersDb.size, 1);
  });

  // 17. Answer operationKey conflict: same operationKey with different answer throws 409
  await t.test('17. POST /practice-attempts/:id/answers with same operationKey but different answer returns 409', async () => {
    const res = await apiRequest(`/practice-attempts/${attemptId}/answers`, {
      method: 'POST',
      user: 'student_1',
      body: {
        unitId: 'q1',
        answer: 'Tạm biệt', // different answer!
        operationKey: 'op_ans_q1_1',
      },
    });
    assert.equal(res.status, 409);
    assert.equal(res.body.error?.code, 'OPERATION_KEY_CONFLICT');
  });

  // 18. BR-01: First-Answer Locking — Retrying or correcting after feedback does NOT overwrite firstAnswer
  await t.test('18. BR-01 First-Answer Locking: changing answer with a new key preserves firstAnswer (isFirstAnswer=false)', async () => {
    // Student resubmits a different answer to q1 with a new operation key
    const res = await apiRequest(`/practice-attempts/${attemptId}/answers`, {
      method: 'POST',
      user: 'student_1',
      body: {
        unitId: 'q1',
        answer: 'Tạm biệt',
        operationKey: 'op_ans_q1_retry',
      },
    });
    assert.equal(res.status, 201);
    // firstAnswer must still be 'Xin chào', NOT overwritten!
    assert.equal(res.body.data.firstAnswer, 'Xin chào');
    assert.equal(res.body.data.isFirstAnswer, false);
    assert.equal(res.body.data.isCorrect, true);
  });

  // 19. Record incorrect first answer
  await t.test('19. Recording incorrect first answer sets isCorrect=false and locks it', async () => {
    const res = await apiRequest(`/practice-attempts/${attemptId}/answers`, {
      method: 'POST',
      user: 'student_1',
      body: {
        unitId: 'q2',
        answer: 'Xin lỗi', // Wrong answer (correct is 'Cảm ơn')
        operationKey: 'op_ans_q2_1',
      },
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.data.unitId, 'q2');
    assert.equal(res.body.data.firstAnswer, 'Xin lỗi');
    assert.equal(res.body.data.isCorrect, false);
    assert.equal(res.body.data.isFirstAnswer, true);

    // Resubmitting correct answer later preserves firstAnswer='Xin lỗi' and isCorrect=false (BR-01)
    const retryRes = await apiRequest(`/practice-attempts/${attemptId}/answers`, {
      method: 'POST',
      user: 'student_1',
      body: {
        unitId: 'q2',
        answer: 'Cảm ơn',
        operationKey: 'op_ans_q2_retry',
      },
    });
    assert.equal(retryRes.status, 201);
    assert.equal(retryRes.body.data.firstAnswer, 'Xin lỗi');
    assert.equal(retryRes.body.data.isFirstAnswer, false);
    assert.equal(retryRes.body.data.isCorrect, false);
  });

  // 20. Read attempt: Unauthenticated rejected
  await t.test('20. GET /practice-attempts/:id rejects unauthenticated (401)', async () => {
    const res = await apiRequest(`/practice-attempts/${attemptId}`);
    assert.equal(res.status, 401);
  });

  // 21. Read attempt: Non-owner rejected
  await t.test('21. GET /practice-attempts/:id rejects non-owner student (403)', async () => {
    const res = await apiRequest(`/practice-attempts/${attemptId}`, {
      user: 'student_2',
    });
    assert.equal(res.status, 403);
    assert.equal(res.body.error?.code, 'FORBIDDEN');
  });

  // 22. Read attempt: Owner reads attempt for reload and resume (BR-06)
  await t.test('22. GET /practice-attempts/:id returns full state, answers, and progress for reload/resume', async () => {
    const res = await apiRequest(`/practice-attempts/${attemptId}`, {
      user: 'student_1',
    });
    assert.equal(res.status, 200);
    assert.ok(res.body.data?.attempt);
    assert.equal(res.body.data.attempt.id, attemptId);
    assert.equal(res.body.data.attempt.status, 'in_progress');
    assert.equal(res.body.data.attempt.version, 1);

    // Progress
    assert.equal(res.body.data.progress.totalUnits, 3);
    assert.equal(res.body.data.progress.answeredUnits, 2);
    assert.equal(res.body.data.progress.isComplete, false);

    // Answers
    assert.equal(res.body.data.answers.length, 2);
    const q1Ans = res.body.data.answers.find((a) => a.unitId === 'q1');
    assert.equal(q1Ans?.firstAnswer, 'Xin chào');
    assert.equal(q1Ans?.isCorrect, true);

    const q2Ans = res.body.data.answers.find((a) => a.unitId === 'q2');
    assert.equal(q2Ans?.firstAnswer, 'Xin lỗi');
    assert.equal(q2Ans?.isCorrect, false);

    // Sanitization: answered units (q1, q2) have correctAnswer/explanation; unanswered (q3) does NOT expose them
    const q1Unit = res.body.data.activity.units.find((u) => u.id === 'q1');
    assert.equal(q1Unit?.answered, true);
    assert.ok(q1Unit?.correctAnswer);
    assert.ok(q1Unit?.explanation);

    const q3Unit = res.body.data.activity.units.find((u) => u.id === 'q3');
    assert.equal(q3Unit?.answered, false);
    assert.equal(q3Unit?.correctAnswer, undefined);
    assert.equal(q3Unit?.explanation, undefined);
  });

  // 23. Complete remaining units and verify resume progress completion
  await t.test('23. Answering final unit updates progress to isComplete=true across reloads', async () => {
    const ansRes = await apiRequest(`/practice-attempts/${attemptId}/answers`, {
      method: 'POST',
      user: 'student_1',
      body: {
        unitId: 'q3',
        answer: 'Hẹn gặp lại',
        operationKey: 'op_ans_q3_1',
      },
    });
    assert.equal(ansRes.status, 201);
    assert.equal(ansRes.body.data.isCorrect, true);

    const reloadRes = await apiRequest(`/practice-attempts/${attemptId}`, {
      user: 'student_1',
    });
    assert.equal(reloadRes.status, 200);
    assert.equal(reloadRes.body.data.progress.answeredUnits, 3);
    assert.equal(reloadRes.body.data.progress.totalUnits, 3);
    assert.equal(reloadRes.body.data.progress.isComplete, true);
    assert.equal(reloadRes.body.data.answers.length, 3);
  });

  await t.test('Sentence ordering, dictation and flashcards reuse practice attempts', async () => {
    const units = {
      sentence_order: { id: 'new-unit', prompt: 'Xếp các thẻ', options: ['我', '想', '喝', '茶', '。'], correctAnswer: '我想喝茶。' },
      dictation: { id: 'new-unit', prompt: 'Nghe và chép', audioAssetId: 'ready', pinyin: 'wǒ xiǎng hē chá', translation: 'Tôi muốn uống trà', correctAnswer: '我想喝茶。' },
      flashcard: { id: 'new-unit', prompt: '谢谢', pinyin: 'xièxie', correctAnswer: 'Cảm ơn' },
    };
    const post = (path, body) => apiRequest(path, { method: 'POST', user: 'student_1', body });
    let index = 1;
    for (const [type, unit] of Object.entries(units)) {
      const activityId = String(index++).padStart(24, '8');
      activitiesDb.set(activityId, { _id: activityId, lessonVersionId: publicVersionId, type, title: type, units: [unit] });
      const started = await post('/practice-attempts', { activityId, operationKey: `start_${type}` });
      assert.equal(started.status, 201, JSON.stringify(started.body));
      const path = `/practice-attempts/${started.body.data.id}`;
      const read = () => apiRequest(path, { user: 'student_1' });
      const answer = (value, key) => post(`${path}/answers`, { unitId: unit.id, answer: value, operationKey: key });
      const { activity } = (await read()).body.data;
      assert.equal(activity.units[0].correctAnswer, undefined);
      if (type === 'sentence_order') {
        assert.notEqual(activity.units[0].options.join(''), unit.correctAnswer);
        assert.deepEqual([...activity.units[0].options].sort(), [...unit.options].sort());
        assert.equal((await answer('我喝想茶。', 'wrong')).body.data.isCorrect, false);
        const retry = (await answer(unit.correctAnswer, 'retry')).body.data;
        assert.equal(retry.feedback.isCorrect, true);
        assert.equal(retry.score, 0);
      } else if (type === 'dictation') {
        assert.deepEqual(activity.playbackRates, [1, 0.75]);
        assert.equal(activity.units[0].pinyin, '');
        assert.equal(activity.units[0].translation, '');
        assert.equal((await answer('我 想喝 茶!', 'dictate')).body.data.score, 100);
      } else {
        assert.equal(activity.units[0].pinyin, 'xièxie');
        assert.equal(activity.units[0].translation, 'Cảm ơn');
        assert.equal((await answer('invalid', 'invalid')).status, 400);
        const rated = (await answer('review', 'rate')).body.data;
        assert.equal(rated.rating, 'review');
        assert.equal(rated.isCorrect, null);
        assert.equal(rated.score, null);
        assert.equal((await answer('review', 'rate')).body.data.id, rated.id);
        assert.equal((await answer('remembered', 'other')).status, 409);
        assert.equal((await read()).body.data.answers[0].rating, 'review');
        const completion = await post(`${path}/complete`, { operationKey: 'done' });
        assert.equal(completion.status, 201, JSON.stringify(completion.body));
        const completed = completion.body.data;
        assert.equal(completed.attempt.status, 'completed');
        assert.equal(completed.score, null);
        assert.equal(completed.progress.incorrectUnits, 0);
      }
    }
  });
});
