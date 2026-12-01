import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Module, UnauthorizedException } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { getConnectionToken } from '@nestjs/mongoose';
import { XpEventsRepository } from '../dist/progress/xp-events.repository.js';
import { StreakService } from '../dist/progress/streak.service.js';
import { ChallengesController } from '../dist/challenges/challenges.controller.js';
import { ChallengesService } from '../dist/challenges/challenges.service.js';
import { WeeklyChallengesRepository } from '../dist/challenges/weekly-challenges.repository.js';
import { ChallengeAttemptsRepository } from '../dist/challenges/challenge-attempts.repository.js';
import { ClassesRepository } from '../dist/classes/classes.repository.js';
import { MembershipsRepository } from '../dist/classes/memberships.repository.js';
import { ActivitiesRepository } from '../dist/lessons/activities.repository.js';
import { UsersRepository } from '../dist/users/users.repository.js';
import { AuthGuard } from '../dist/auth/auth.guard.js';
import { RolesGuard } from '../dist/auth/roles.guard.js';
import { configureHttpContract } from '../dist/contract/http-contract.js';
import { getVietnamWeekDateRange } from '../dist/progress/vietnam-time.js';

test('V2-P1-01 Weekly Challenges HTTP contract, authoring, schedule & privacy validation', async (t) => {
  // In-memory mock repositories
  const challengesDb = new Map();
  const classesDb = new Map();
  const membershipsDb = new Map();
  const usersDb = new Map();
  const publishedPracticePrompts = new Set(['xin chào', 'cảm ơn', 'tạm biệt']);

  // Seed users
  usersDb.set('teacher_1', {
    _id: 'db_teacher_1',
    clerkUserId: 'teacher_1',
    role: 'teacher',
    displayName: 'Thầy Trương',
    status: 'active',
  });
  usersDb.set('teacher_2', {
    _id: 'db_teacher_2',
    clerkUserId: 'teacher_2',
    role: 'teacher',
    displayName: 'Cô Vương',
    status: 'active',
  });
  usersDb.set('student_approved', {
    _id: 'db_student_1',
    clerkUserId: 'student_approved',
    role: 'student',
    displayName: 'Học sinh An',
    status: 'active',
  });
  usersDb.set('student_pending', {
    _id: 'db_student_2',
    clerkUserId: 'student_pending',
    role: 'student',
    displayName: 'Học sinh Bình',
    status: 'active',
  });
  usersDb.set('student_revoked', {
    _id: 'db_student_3',
    clerkUserId: 'student_revoked',
    role: 'student',
    displayName: 'Học sinh Cường',
    status: 'active',
  });
  usersDb.set('student_stranger', {
    _id: 'db_student_4',
    clerkUserId: 'student_stranger',
    role: 'student',
    displayName: 'Học sinh Dũng',
    status: 'active',
  });

  // Seed classes
  classesDb.set('class_1', {
    _id: 'class_1',
    teacherId: 'teacher_1',
    name: 'Lớp Tiếng Trung Sơ Cấp 1',
    code: 'KZ0001',
    status: 'active',
  });
  classesDb.set('class_inactive', {
    _id: 'class_inactive',
    teacherId: 'teacher_1',
    name: 'Lớp Đã Đóng',
    code: 'KZ0002',
    status: 'archived',
  });

  // Seed memberships for class_1
  membershipsDb.set('student_approved_class_1', {
    _id: 'mem_1',
    userId: 'student_approved',
    classId: 'class_1',
    status: 'approved',
  });
  membershipsDb.set('student_pending_class_1', {
    _id: 'mem_2',
    userId: 'student_pending',
    classId: 'class_1',
    status: 'pending',
  });
  membershipsDb.set('student_revoked_class_1', {
    _id: 'mem_3',
    userId: 'student_revoked',
    classId: 'class_1',
    status: 'revoked',
  });

  let challengeIdCounter = 1;
  let beforeConditionalUpdate;
  const mockChallengesRepository = {
    async create(data) {
      const id = `ch_${challengeIdCounter++}`;
      const record = {
        _id: id,
        classId: data.classId,
        weekNumber: data.weekNumber,
        year: data.year,
        title: data.title,
        status: data.status || 'draft',
        startAt: new Date(data.startAt),
        deadline: new Date(data.deadline),
        questions: (data.questions || []).map((q) => ({ ...q })),
        version: data.version || 1,
        isLocked: data.isLocked || false,
        firstAttemptAt: data.firstAttemptAt || null,
        createdBy: data.createdBy,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      challengesDb.set(id, record);
      return record;
    },
    async findById(id) {
      return structuredClone(challengesDb.get(id) || null);
    },
    async findByClassAndWeek(classId, weekNumber, year) {
      for (const ch of challengesDb.values()) {
        if (
          ch.classId.toString() === classId.toString() &&
          ch.weekNumber === weekNumber &&
          ch.year === year
        ) {
          return ch;
        }
      }
      return null;
    },
    async findByClassId(classId) {
      const list = [];
      for (const ch of challengesDb.values()) {
        if (ch.classId.toString() === classId.toString()) list.push(ch);
      }
      return list;
    },
    async findCurrentPublishedForClass(classId, weekNumber, year) {
      for (const ch of challengesDb.values()) {
        if (
          ch.classId.toString() === classId.toString() &&
          ch.weekNumber === weekNumber &&
          ch.year === year &&
          (ch.status === 'published' || ch.status === 'closed')
        ) {
          return ch;
        }
      }
      return null;
    },
    async update(id, updateData) {
      const ch = challengesDb.get(id);
      if (!ch) return null;
      Object.assign(ch, updateData, { updatedAt: new Date().toISOString() });
      return ch;
    },
    async updateIfUnlocked(id, updateData, expectedVersion) {
      const hook = beforeConditionalUpdate;
      beforeConditionalUpdate = undefined;
      if (hook) await hook(id);
      const ch = challengesDb.get(id);
      if (!ch || ch.isLocked || ch.version !== expectedVersion) return null;
      Object.assign(ch, updateData, { updatedAt: new Date().toISOString() });
      return structuredClone(ch);
    },
    async lockChallenge(id, attemptTime = new Date()) {
      const ch = challengesDb.get(id);
      if (!ch || ch.isLocked) return false;
      ch.isLocked = true;
      ch.firstAttemptAt = attemptTime;
      return true;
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
  };

  const mockActivitiesRepository = {
    async getPracticePrompts() {
      return Array.from(publishedPracticePrompts);
    },
  };

  const mockUsersRepository = {
    async findByClerkId(clerkUserId) {
      return usersDb.get(clerkUserId) || null;
    },
  };

  // Mock AuthGuard
  const originalGuard = AuthGuard.prototype.canActivate;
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
    AuthGuard.prototype.canActivate = originalGuard;
  });

  class ChallengesTestModule {}
  Module({
    controllers: [ChallengesController],
    providers: [
      ChallengesService,
      RolesGuard,
      { provide: WeeklyChallengesRepository, useValue: mockChallengesRepository },
      { provide: ChallengeAttemptsRepository, useValue: {} },
      { provide: ClassesRepository, useValue: mockClassesRepository },
      { provide: MembershipsRepository, useValue: mockMembershipsRepository },
      { provide: ActivitiesRepository, useValue: mockActivitiesRepository },
      { provide: UsersRepository, useValue: mockUsersRepository },
      { provide: XpEventsRepository, useValue: {} },
      { provide: StreakService, useValue: {} },
      {
        provide: getConnectionToken(),
        useValue: {
          startSession: async () => ({
            withTransaction: async (cb) => cb(),
            endSession: async () => {},
          }),
        },
      },
    ],
  })(ChallengesTestModule);

  const app = await NestFactory.create(ChallengesTestModule, { logger: false });
  configureHttpContract(app);
  await app.listen(0, '127.0.0.1');
  t.after(() => app.close());

  const base = await app.getUrl();

  async function apiRequest(path, { method = 'GET', user, body } = {}) {
    const options = {
      method,
      headers: {
        ...(user ? { Authorization: `Bearer ${user}` } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    };
    const res = await fetch(`${base}/api/v1${path}`, options);
    const text = await res.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    return { status: res.status, json, text };
  }

  // Week 40 of 2026 bounds
  const week40Bounds = getVietnamWeekDateRange(2026, 40);
  const validStartAt = week40Bounds.startAtWindow.toISOString();
  const validDeadline = week40Bounds.deadlineWindow.toISOString();

  await t.test('1. Authentication and role-based access control', async () => {
    // Unauthenticated -> 401
    const noAuth = await apiRequest('/classes/class_1/challenges', { method: 'POST', body: {} });
    assert.equal(noAuth.status, 401);

    // Student calling teacher endpoint -> 403
    const studentCall = await apiRequest('/classes/class_1/challenges', {
      method: 'POST',
      user: 'student_approved',
      body: {},
    });
    assert.equal(studentCall.status, 403);

    // Teacher 2 (not owner of class_1) -> 403
    const otherTeacher = await apiRequest('/classes/class_1/challenges', {
      method: 'POST',
      user: 'teacher_2',
      body: {
        weekNumber: 40,
        year: 2026,
        title: 'Đề thi thử',
        startAt: validStartAt,
        deadline: validDeadline,
      },
    });
    assert.equal(otherTeacher.status, 403);

    // Inactive class -> 400
    const inactive = await apiRequest('/classes/class_inactive/challenges', {
      method: 'POST',
      user: 'teacher_1',
      body: {
        weekNumber: 40,
        year: 2026,
        title: 'Đề thi thử',
        startAt: validStartAt,
        deadline: validDeadline,
      },
    });
    assert.equal(inactive.status, 400);

    // Non-existent class -> 404
    const notFoundClass = await apiRequest('/classes/class_nonexistent/challenges', {
      method: 'POST',
      user: 'teacher_1',
      body: {
        weekNumber: 40,
        year: 2026,
        title: 'Đề thi thử',
        startAt: validStartAt,
        deadline: validDeadline,
      },
    });
    assert.equal(notFoundClass.status, 404);
  });

  await t.test('2. Vietnam calendar week & schedule boundaries validation', async () => {
    // Invalid schedule: startAt >= deadline
    const reversedDates = await apiRequest('/classes/class_1/challenges', {
      method: 'POST',
      user: 'teacher_1',
      body: {
        weekNumber: 40,
        year: 2026,
        title: 'Đề thi',
        startAt: validDeadline,
        deadline: validStartAt,
      },
    });
    assert.equal(reversedDates.status, 400);
    assert.equal(reversedDates.json.error.code, 'CHALLENGE_INVALID_SCHEDULE');

    // 1 ms before week start (Sunday 23:59:59.999 UTC+7 of week 39)
    const beforeStart = new Date(week40Bounds.startAtWindow.getTime() - 1).toISOString();
    const tooEarly = await apiRequest('/classes/class_1/challenges', {
      method: 'POST',
      user: 'teacher_1',
      body: {
        weekNumber: 40,
        year: 2026,
        title: 'Đề thi sớm',
        startAt: beforeStart,
        deadline: validDeadline,
      },
    });
    assert.equal(tooEarly.status, 400);
    assert.equal(tooEarly.json.error.code, 'CHALLENGE_START_BEFORE_WEEK_START');

    // 1 ms after week end (Monday 00:00:00.000 UTC+7 of week 41)
    const afterEnd = new Date(week40Bounds.deadlineWindow.getTime() + 1).toISOString();
    const tooLate = await apiRequest('/classes/class_1/challenges', {
      method: 'POST',
      user: 'teacher_1',
      body: {
        weekNumber: 40,
        year: 2026,
        title: 'Đề thi muộn',
        startAt: validStartAt,
        deadline: afterEnd,
      },
    });
    assert.equal(tooLate.status, 400);
    assert.equal(tooLate.json.error.code, 'CHALLENGE_DEADLINE_AFTER_WEEK_END');

    // Week number out of range (0 or 54)
    const badWeek = await apiRequest('/classes/class_1/challenges', {
      method: 'POST',
      user: 'teacher_1',
      body: {
        weekNumber: 54,
        year: 2026,
        title: 'Đề thi tuần sai',
        startAt: validStartAt,
        deadline: validDeadline,
      },
    });
    assert.equal(badWeek.status, 400);
  });

  await t.test('3. Question validation and public practice question reuse prevention', async () => {
    // Reusing published practice question prompt -> 400 CHALLENGE_QUESTION_ALREADY_PUBLIC
    const reusePrompt = await apiRequest('/classes/class_1/challenges', {
      method: 'POST',
      user: 'teacher_1',
      body: {
        weekNumber: 40,
        year: 2026,
        title: 'Đề thi từ vựng',
        startAt: validStartAt,
        deadline: validDeadline,
        questions: [
          {
            prompt: 'Xin chào', // Matches publishedPracticePrompts ('xin chào')
            options: ['Hello', 'Goodbye'],
            correctIndex: 0,
            explanation: 'Chào hỏi',
          },
        ],
      },
    });
    assert.equal(reusePrompt.status, 400);
    assert.equal(reusePrompt.json.error.code, 'CHALLENGE_QUESTION_ALREADY_PUBLIC');

    // Duplicate questionId
    const dupQuestionId = await apiRequest('/classes/class_1/challenges', {
      method: 'POST',
      user: 'teacher_1',
      body: {
        weekNumber: 40,
        year: 2026,
        title: 'Đề thi từ vựng',
        startAt: validStartAt,
        deadline: validDeadline,
        questions: [
          {
            questionId: 'q_same_id',
            prompt: 'Từ mới 1',
            options: ['A', 'B'],
            correctIndex: 0,
            explanation: 'Giải thích 1',
          },
          {
            questionId: 'q_same_id',
            prompt: 'Từ mới 2',
            options: ['C', 'D'],
            correctIndex: 1,
            explanation: 'Giải thích 2',
          },
        ],
      },
    });
    assert.equal(dupQuestionId.status, 400);
    assert.equal(dupQuestionId.json.error.code, 'DUPLICATE_QUESTION_ID');

    // Invalid options count (< 2)
    const tooFewOptions = await apiRequest('/classes/class_1/challenges', {
      method: 'POST',
      user: 'teacher_1',
      body: {
        weekNumber: 40,
        year: 2026,
        title: 'Đề thi từ vựng',
        startAt: validStartAt,
        deadline: validDeadline,
        questions: [
          {
            prompt: 'Từ mới 1',
            options: ['Duy nhất 1 lựa chọn'],
            correctIndex: 0,
            explanation: 'Giải thích',
          },
        ],
      },
    });
    assert.equal(tooFewOptions.status, 400);

    // Invalid correctIndex out of bounds
    const badIndex = await apiRequest('/classes/class_1/challenges', {
      method: 'POST',
      user: 'teacher_1',
      body: {
        weekNumber: 40,
        year: 2026,
        title: 'Đề thi từ vựng',
        startAt: validStartAt,
        deadline: validDeadline,
        questions: [
          {
            prompt: 'Từ mới 1',
            options: ['A', 'B'],
            correctIndex: 2, // only 0 and 1 allowed
            explanation: 'Giải thích',
          },
        ],
      },
    });
    assert.equal(badIndex.status, 400);
    assert.equal(badIndex.json.error.code, 'CHALLENGE_INVALID_CORRECT_INDEX');
  });

  let createdChallengeId;
  await t.test('4. Successful creation of draft challenge & week uniqueness enforcement', async () => {
    const validCreate = await apiRequest('/classes/class_1/challenges', {
      method: 'POST',
      user: 'teacher_1',
      body: {
        weekNumber: 40,
        year: 2026,
        title: 'Thử thách Tuần 40: Chữ Hán Cơ Bản',
        startAt: validStartAt,
        deadline: validDeadline,
        questions: [
          {
            prompt: 'Chữ "你" có nghĩa là gì?',
            options: ['Bạn, anh, chị', 'Tôi', 'Họ', 'Chúng tôi'],
            correctIndex: 0,
            explanation: '"你" (nǐ) là đại từ nhân xưng ngôi thứ hai số ít.',
          },
          {
            prompt: 'Chữ "好" có nghĩa là gì?',
            options: ['Tốt, đẹp', 'Xấu', 'Lớn', 'Nhỏ'],
            correctIndex: 0,
            explanation: '"好" (hǎo) nghĩa là tốt, đẹp, hay.',
          },
        ],
      },
    });
    assert.equal(validCreate.status, 201);
    assert.ok(validCreate.json.data.id);
    assert.equal(validCreate.json.data.status, 'draft');
    assert.equal(validCreate.json.data.version, 1);
    assert.equal(validCreate.json.data.isLocked, false);
    assert.equal(validCreate.json.data.totalQuestions, 2);
    assert.equal(validCreate.json.data.questions[0].correctIndex, 0);
    assert.ok(validCreate.json.data.questions[0].explanation);
    createdChallengeId = validCreate.json.data.id;

    // Creating second challenge for same class, week 40, 2026 -> 409 Conflict
    const dupWeek = await apiRequest('/classes/class_1/challenges', {
      method: 'POST',
      user: 'teacher_1',
      body: {
        weekNumber: 40,
        year: 2026,
        title: 'Thử thách trùng tuần',
        startAt: validStartAt,
        deadline: validDeadline,
      },
    });
    assert.equal(dupWeek.status, 409);
    assert.equal(dupWeek.json.error.code, 'CHALLENGE_ALREADY_EXISTS_FOR_WEEK');
  });

  await t.test('5. Teacher list, get and update challenge', async () => {
    // List challenges in class
    const list = await apiRequest('/classes/class_1/challenges', { user: 'teacher_1' });
    assert.equal(list.status, 200);
    assert.equal(list.json.data.length, 1);
    assert.equal(list.json.data[0].id, createdChallengeId);

    // Get single challenge
    const single = await apiRequest(`/classes/class_1/challenges/${createdChallengeId}`, {
      user: 'teacher_1',
    });
    assert.equal(single.status, 200);
    assert.equal(single.json.data.title, 'Thử thách Tuần 40: Chữ Hán Cơ Bản');
    assert.equal(single.json.data.questions.length, 2);

    // Update challenge title and questions
    const update = await apiRequest(`/classes/class_1/challenges/${createdChallengeId}`, {
      method: 'PATCH',
      user: 'teacher_1',
      body: {
        title: 'Thử thách Tuần 40: Cập nhật mới',
      },
    });
    assert.equal(update.status, 200);
    assert.equal(update.json.data.title, 'Thử thách Tuần 40: Cập nhật mới');
    assert.equal(update.json.data.version, 2); // Monotonically incremented
  });

  await t.test('6. Student privacy: student cannot view draft challenge', async () => {
    // Approved student calls current -> returns null (or no challenge published yet)
    const studentViewDraft = await apiRequest('/classes/class_1/challenges/current', {
      user: 'student_approved',
    });
    assert.equal(studentViewDraft.status, 200);
    assert.equal(studentViewDraft.json.data, null); // Cannot view draft!

    // Unapproved student -> 403 Forbidden
    const pendingStudent = await apiRequest('/classes/class_1/challenges/current', {
      user: 'student_pending',
    });
    assert.equal(pendingStudent.status, 403);
    assert.equal(pendingStudent.json.error.code, 'FORBIDDEN_CLASS_ACCESS');

    // Revoked student -> 403 Forbidden
    const revokedStudent = await apiRequest('/classes/class_1/challenges/current', {
      user: 'student_revoked',
    });
    assert.equal(revokedStudent.status, 403);
    assert.equal(revokedStudent.json.error.code, 'FORBIDDEN_CLASS_ACCESS');

    // Stranger -> 403 Forbidden
    const strangerStudent = await apiRequest('/classes/class_1/challenges/current', {
      user: 'student_stranger',
    });
    assert.equal(strangerStudent.status, 403);
    assert.equal(strangerStudent.json.error.code, 'FORBIDDEN_CLASS_ACCESS');
  });

  await t.test('7. Publishing challenge & publishing validation (BR-05/BR-07)', async () => {
    // Publish empty questions challenge test: create an empty draft first
    const emptyDraft = await mockChallengesRepository.create({
      classId: 'class_1',
      weekNumber: 41,
      year: 2026,
      title: 'Tuần 41 Đề rỗng',
      status: 'draft',
      startAt: getVietnamWeekDateRange(2026, 41).startAtWindow,
      deadline: getVietnamWeekDateRange(2026, 41).deadlineWindow,
      questions: [],
      version: 1,
      isLocked: false,
      createdBy: 'teacher_1',
    });

    const publishEmpty = await apiRequest(`/classes/class_1/challenges/${emptyDraft._id}/publish`, {
      method: 'POST',
      user: 'teacher_1',
    });
    assert.equal(publishEmpty.status, 400);
    assert.equal(publishEmpty.json.error.code, 'CHALLENGE_NO_QUESTIONS');

    // Publish valid createdChallenge
    const published = await apiRequest(`/classes/class_1/challenges/${createdChallengeId}/publish`, {
      method: 'POST',
      user: 'teacher_1',
    });
    assert.equal(published.status, 200);
    assert.equal(published.json.data.status, 'published');
    assert.equal(published.json.data.version, 3);
  });

  await t.test('8. Student privacy: published view projection strictly hides answers and explanations', async (currentWeek) => {
    currentWeek.mock.timers.enable({ apis: ['Date'], now: new Date(validStartAt) });
    const studentView = await apiRequest('/classes/class_1/challenges/current', {
      user: 'student_approved',
    });
    assert.equal(studentView.status, 200);
    assert.ok(studentView.json.data);
    assert.equal(studentView.json.data.id, createdChallengeId);
    assert.equal(studentView.json.data.status, 'published');
    assert.equal(studentView.json.data.questions.length, 2);

    // CRITICAL: Ensure neither correctIndex nor explanation is leaked to the student!
    for (const q of studentView.json.data.questions) {
      assert.equal(q.correctIndex, undefined, 'Student question MUST NOT leak correctIndex');
      assert.equal(q.explanation, undefined, 'Student question MUST NOT leak explanation');
      assert.ok(q.questionId);
      assert.ok(q.prompt);
      assert.ok(Array.isArray(q.options));
    }

    // JSON response body as a whole must NOT contain the explanation text
    assert.equal(
      studentView.text.includes('đại từ nhân xưng'),
      false,
      'Response body string must not contain explanation text'
    );
  });

  await t.test('9. Immutability and Atomic Locking (Plan 10.3 / BR-07)', async () => {
    // Simulate first student started an attempt -> challenge gets locked
    const locked = await mockChallengesRepository.lockChallenge(createdChallengeId, new Date());
    assert.equal(locked, true);

    const challengeAfterLock = await mockChallengesRepository.findById(createdChallengeId);
    assert.equal(challengeAfterLock.isLocked, true);
    assert.ok(challengeAfterLock.firstAttemptAt);

    // Any teacher PATCH on locked challenge MUST be rejected with 409 Conflict
    const tryPatch = await apiRequest(`/classes/class_1/challenges/${createdChallengeId}`, {
      method: 'PATCH',
      user: 'teacher_1',
      body: {
        title: 'Cố tình sửa đề sau khi đã có người thi',
      },
    });
    assert.equal(tryPatch.status, 409);
    assert.equal(tryPatch.json.error.code, 'CHALLENGE_LOCKED_ATTEMPTS_EXIST');
    assert.equal(
      tryPatch.json.error.message,
      'Không thể chỉnh sửa đề thi vì đã có học sinh bắt đầu làm bài.'
    );

    // Re-publishing a locked challenge is also rejected with 409 Conflict
    const tryRepublish = await apiRequest(`/classes/class_1/challenges/${createdChallengeId}/publish`, {
      method: 'POST',
      user: 'teacher_1',
    });
    assert.equal(tryRepublish.status, 409);
    assert.equal(tryRepublish.json.error.code, 'CHALLENGE_LOCKED_ATTEMPTS_EXIST');
  });

  await t.test('10. Projection isolation: weekly challenges never leak through public routes', async () => {
    // Calling non-existent or public endpoints does not leak weekly challenges
    const publicLesson = await apiRequest(`/lessons/${createdChallengeId}`);
    assert.equal(publicLesson.status, 404, 'Public lesson endpoint must not expose challenge ID');

    // Guest or public route without membership cannot access challenge
    const guestAccess = await apiRequest(`/classes/class_1/challenges/current`);
    assert.equal(guestAccess.status, 401, 'Guest cannot access challenge');
  });

  await t.test('11. Teacher stale update cannot overwrite a concurrent start lock', async () => {
    const id = 'ch_cas_lock';
    challengesDb.set(id, { ...structuredClone(challengesDb.get(createdChallengeId)), _id: id, isLocked: false });
    const original = structuredClone(challengesDb.get(id));
    beforeConditionalUpdate = async (challengeId) => {
      assert.equal(challengeId, id);
      await mockChallengesRepository.lockChallenge(id, new Date());
    };
    const result = await apiRequest(`/classes/class_1/challenges/${id}`, {
      method: 'PATCH', user: 'teacher_1', body: { title: 'Stale write must not win' },
    });
    assert.equal(result.status, 409);
    const stored = challengesDb.get(id);
    assert.equal(stored.isLocked, true);
    assert.equal(stored.title, original.title);
    assert.equal(stored.version, original.version);
    assert.deepEqual(stored.questions, original.questions);
    assert.equal(stored.deadline.toISOString(), original.deadline.toISOString());
  });

  await t.test('12. Stale edit and publish cannot overwrite a concurrent teacher version', async () => {
    for (const action of ['edit', 'publish']) {
      const id = `ch_cas_version_${action}`;
      const original = { ...structuredClone(challengesDb.get(createdChallengeId)), _id: id, isLocked: false, status: 'draft' };
      challengesDb.set(id, original);
      const initialVersion = original.version;
      beforeConditionalUpdate = async (challengeId) => {
        assert.equal(challengeId, id);
        const stored = challengesDb.get(id);
        stored.title = 'Concurrent teacher winner';
        stored.version += 1;
      };
      const result = await apiRequest(`/classes/class_1/challenges/${id}${action === 'publish' ? '/publish' : ''}`, {
        method: action === 'publish' ? 'POST' : 'PATCH', user: 'teacher_1',
        ...(action === 'edit' ? { body: { title: 'Stale loser' } } : {}),
      });
      assert.equal(result.status, 409);
      assert.equal(challengesDb.get(id).title, 'Concurrent teacher winner');
      assert.equal(challengesDb.get(id).version, initialVersion + 1);
      assert.equal(challengesDb.get(id).status, 'draft');
    }
  });

  await t.test('13. ISO week 53 is rejected for a 52-week year', async () => {
    const bounds = getVietnamWeekDateRange(2025, 53);
    const result = await apiRequest('/classes/class_1/challenges', {
      method: 'POST', user: 'teacher_1', body: {
        year: 2025, weekNumber: 53, title: 'Invalid ISO week fixture',
        startAt: bounds.startAtWindow.toISOString(), deadline: bounds.deadlineWindow.toISOString(),
        questions: structuredClone(challengesDb.get(createdChallengeId).questions),
      },
    });
    assert.equal(result.status, 400);
    assert.equal(result.json.error.code, 'CHALLENGE_INVALID_WEEK');
    assert.equal([...challengesDb.values()].filter((c) => c.year === 2025 && c.weekNumber === 53).length, 0);
  });
});
