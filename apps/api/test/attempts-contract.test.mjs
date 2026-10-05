import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Module, UnauthorizedException } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { getConnectionToken } from '@nestjs/mongoose';
import { XpEventsRepository } from '../dist/progress/xp-events.repository.js';
import { StreakService } from '../dist/progress/streak.service.js';
import { ChallengesController } from '../dist/challenges/challenges.controller.js';
import { ChallengeAttemptsController } from '../dist/challenges/challenge-attempts.controller.js';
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

test('V2-P1-03 Challenge Attempts: Start/Resume, OCC Save, Lock Immutability & Secrecy', async (t) => {
  // In-memory mock repositories
  const challengesDb = new Map();
  const attemptsDb = new Map();
  const classesDb = new Map();
  const membershipsDb = new Map();
  const usersDb = new Map();

  // Seed users
  usersDb.set('teacher_1', {
    _id: 'db_teacher_1',
    clerkUserId: 'teacher_1',
    role: 'teacher',
    displayName: 'Thầy Trương',
    status: 'active',
  });
  usersDb.set('student_approved_1', {
    _id: 'db_student_1',
    clerkUserId: 'student_approved_1',
    role: 'student',
    displayName: 'Học sinh An',
    status: 'active',
  });
  usersDb.set('student_approved_2', {
    _id: 'db_student_2',
    clerkUserId: 'student_approved_2',
    role: 'student',
    displayName: 'Học sinh Bình',
    status: 'active',
  });
  usersDb.set('student_pending', {
    _id: 'db_student_3',
    clerkUserId: 'student_pending',
    role: 'student',
    displayName: 'Học sinh Cường',
    status: 'active',
  });
  usersDb.set('student_revoked', {
    _id: 'db_student_4',
    clerkUserId: 'student_revoked',
    role: 'student',
    displayName: 'Học sinh Dũng',
    status: 'active',
  });
  usersDb.set('student_stranger', {
    _id: 'db_student_5',
    clerkUserId: 'student_stranger',
    role: 'student',
    displayName: 'Học sinh Giang',
    status: 'active',
  });

  // Seed active class
  classesDb.set('class_1', {
    _id: 'class_1',
    teacherId: 'teacher_1',
    name: 'Lớp Hán Ngữ 1',
    code: 'KZ0001',
    status: 'active',
  });

  // Seed memberships
  membershipsDb.set('student_approved_1_class_1', {
    _id: 'mem_1',
    userId: 'student_approved_1',
    classId: 'class_1',
    status: 'approved',
  });
  membershipsDb.set('student_approved_2_class_1', {
    _id: 'mem_2',
    userId: 'student_approved_2',
    classId: 'class_1',
    status: 'approved',
  });
  membershipsDb.set('student_pending_class_1', {
    _id: 'mem_3',
    userId: 'student_pending',
    classId: 'class_1',
    status: 'pending',
  });
  membershipsDb.set('student_revoked_class_1', {
    _id: 'mem_4',
    userId: 'student_revoked',
    classId: 'class_1',
    status: 'revoked',
  });

  const startAt = new Date(Date.now() - 3600 * 1000); // started 1 hour ago
  const deadline = new Date(Date.now() + 3600 * 1000); // ends in 1 hour

  // Seed published challenge
  const challenge1 = {
    _id: 'chal_published_1',
    classId: 'class_1',
    weekNumber: 40,
    year: 2026,
    title: 'Thử thách tuần 40: Từ vựng HSK1',
    status: 'published',
    startAt,
    deadline,
    questions: [
      {
        questionId: 'q-101',
        prompt: '你好 nghĩa là gì?',
        audioAssetId: null,
        options: ['Xin chào', 'Tạm biệt', 'Cảm ơn'],
        correctIndex: 0,
        explanation: '你好 (nǐ hǎo) là lời chào thông dụng nhất.',
      },
      {
        questionId: 'q-102',
        prompt: '谢谢 nghĩa là gì?',
        audioAssetId: null,
        options: ['Xin lỗi', 'Cảm ơn', 'Không có gì'],
        correctIndex: 1,
        explanation: '谢谢 (xièxie) biểu thị sự biết ơn.',
      },
    ],
    version: 1,
    isLocked: false,
    firstAttemptAt: null,
    createdBy: 'teacher_1',
  };
  challengesDb.set('chal_published_1', challenge1);

  // Seed draft challenge
  const challengeDraft = {
    _id: 'chal_draft_1',
    classId: 'class_1',
    weekNumber: 41,
    year: 2026,
    title: 'Thử thách tuần 41: Chưa xuất bản',
    status: 'draft',
    startAt,
    deadline,
    questions: [
      {
        questionId: 'q-201',
        prompt: '再见 nghĩa là gì?',
        options: ['Tạm biệt', 'Xin chào'],
        correctIndex: 0,
        explanation: '再见 là tạm biệt.',
      },
    ],
    version: 1,
    isLocked: false,
    firstAttemptAt: null,
    createdBy: 'teacher_1',
  };
  challengesDb.set('chal_draft_1', challengeDraft);

  // Future challenge (not started)
  const challengeFuture = {
    _id: 'chal_future_1',
    classId: 'class_1',
    weekNumber: 42,
    year: 2026,
    title: 'Thử thách tương lai',
    status: 'published',
    startAt: new Date(Date.now() + 86400 * 1000), // starts tomorrow
    deadline: new Date(Date.now() + 2 * 86400 * 1000),
    questions: [
      {
        questionId: 'q-301',
        prompt: 'Câu hỏi tương lai',
        options: ['A', 'B'],
        correctIndex: 0,
        explanation: 'Giải thích tương lai',
      },
    ],
    version: 1,
    isLocked: false,
    firstAttemptAt: null,
    createdBy: 'teacher_1',
  };
  challengesDb.set('chal_future_1', challengeFuture);

  // Expired challenge
  const challengeExpired = {
    _id: 'chal_expired_1',
    classId: 'class_1',
    weekNumber: 39,
    year: 2026,
    title: 'Thử thách quá hạn',
    status: 'published',
    startAt: new Date(Date.now() - 2 * 86400 * 1000),
    deadline: new Date(Date.now() - 3600 * 1000), // ended 1 hour ago
    questions: [
      {
        questionId: 'q-401',
        prompt: 'Câu hỏi quá hạn',
        options: ['A', 'B'],
        correctIndex: 0,
        explanation: 'Giải thích quá hạn',
      },
    ],
    version: 1,
    isLocked: true,
    firstAttemptAt: new Date(Date.now() - 2 * 86400 * 1000),
    createdBy: 'teacher_1',
  };
  challengesDb.set('chal_expired_1', challengeExpired);

  // Mock repository implementations
  let activeSession;
  let failAttemptCreate = false;
  let completedTransactions = 0;
  let abortedTransactions = 0;
  const mockWeeklyChallengesRepo = {
    async findById(id) {
      const c = challengesDb.get(id);
      return c ? structuredClone(c) : null;
    },
    async lockChallenge(id, attemptTime = new Date(), session) {
      assert.equal(session, activeSession, 'Challenge lock must use the attempt transaction session');
      const c = challengesDb.get(id);
      if (!c || c.isLocked) return false;
      c.isLocked = true;
      c.firstAttemptAt = attemptTime;
      return true;
    },
    async update(id, updateData) {
      const c = challengesDb.get(id);
      if (!c) return null;
      Object.assign(c, updateData);
      return JSON.parse(JSON.stringify(c));
    },
    async updateIfUnlocked(id, updateData, expectedVersion) {
      const c = challengesDb.get(id);
      if (!c || c.isLocked || c.version !== expectedVersion) return null;
      Object.assign(c, updateData);
      return structuredClone(c);
    },
    async findByClassAndWeek(classId, weekNumber, year) {
      for (const c of challengesDb.values()) {
        if (c.classId === classId && c.weekNumber === weekNumber && c.year === year) {
          return JSON.parse(JSON.stringify(c));
        }
      }
      return null;
    },
    async findByClassId(classId) {
      const list = [];
      for (const c of challengesDb.values()) {
        if (c.classId === classId) list.push(JSON.parse(JSON.stringify(c)));
      }
      return list;
    },
    async findCurrentPublishedForClass(classId, weekNumber, year) {
      for (const c of challengesDb.values()) {
        if (c.classId === classId && c.weekNumber === weekNumber && c.year === year && ['published', 'closed'].includes(c.status)) {
          return JSON.parse(JSON.stringify(c));
        }
      }
      return null;
    },
  };

  const mockAttemptsRepo = {
    async create(data, session) {
      assert.equal(session, activeSession, 'Attempt insert must use the challenge lock transaction session');
      if (failAttemptCreate) throw new Error('Injected attempt insert failure');
      const id = `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const doc = {
        _id: id,
        ...data,
        answers: data.answers ? JSON.parse(JSON.stringify(data.answers)) : [],
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      // Check compound unique constraint { challengeId: 1, userId: 1 }
      for (const existing of attemptsDb.values()) {
        if (existing.challengeId === data.challengeId && existing.userId === data.userId) {
          const err = new Error('E11000 duplicate key error');
          err.code = 11000;
          throw err;
        }
      }
      attemptsDb.set(id, doc);
      return JSON.parse(JSON.stringify(doc));
    },
    async findById(id) {
      const a = attemptsDb.get(id);
      return a ? JSON.parse(JSON.stringify(a)) : null;
    },
    async findByChallengeAndUser(challengeId, userId) {
      for (const a of attemptsDb.values()) {
        if (a.challengeId === challengeId && a.userId === userId) {
          return JSON.parse(JSON.stringify(a));
        }
      }
      return null;
    },
    async saveAnswersWithRevision(attemptId, revision, answers) {
      const a = attemptsDb.get(attemptId);
      if (!a || a.status !== 'in_progress' || a.revision !== revision) {
        return null; // OCC conflict!
      }
      a.answers = JSON.parse(JSON.stringify(answers));
      a.revision = revision + 1;
      a.updatedAt = new Date();
      return JSON.parse(JSON.stringify(a));
    },
    async findByClassAndUser(classId, userId) {
      const res = [];
      for (const a of attemptsDb.values()) {
        if (a.classId === classId && a.userId === userId) res.push(JSON.parse(JSON.stringify(a)));
      }
      return res;
    },
  };

  const mockClassesRepo = {
    async findById(id) {
      const c = classesDb.get(id);
      return c ? JSON.parse(JSON.stringify(c)) : null;
    },
  };

  const mockMembershipsRepo = {
    async find(userId, classId) {
      const key = `${userId}_${classId}`;
      const m = membershipsDb.get(key);
      return m ? JSON.parse(JSON.stringify(m)) : null;
    },
    async lockApprovedForSubmit(userId, classId, session) {
      assert.equal(session, activeSession, 'Membership fence must share the start transaction');
      const membership = membershipsDb.get(`${userId}_${classId}`);
      return membership?.status === 'approved' ? structuredClone(membership) : null;
    },
  };

  const mockActivitiesRepo = {
    async getPracticePrompts() {
      return [];
    },
  };

  const mockUsersRepo = {
    async findByClerkId(clerkUserId) {
      const u = usersDb.get(clerkUserId);
      return u ? JSON.parse(JSON.stringify(u)) : null;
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

  class AttemptsTestModule {}
  Module({
    controllers: [ChallengesController, ChallengeAttemptsController],
    providers: [
      ChallengesService,
      RolesGuard,
      { provide: WeeklyChallengesRepository, useValue: mockWeeklyChallengesRepo },
      { provide: ChallengeAttemptsRepository, useValue: mockAttemptsRepo },
      { provide: ClassesRepository, useValue: mockClassesRepo },
      { provide: MembershipsRepository, useValue: mockMembershipsRepo },
      { provide: ActivitiesRepository, useValue: mockActivitiesRepo },
      { provide: UsersRepository, useValue: mockUsersRepo },
      { provide: XpEventsRepository, useValue: {} },
      { provide: StreakService, useValue: {} },
      {
        provide: getConnectionToken(),
        useValue: {
          startSession: async () => {
            const session = {
              async withTransaction(cb) {
                activeSession = session;
                const snapshots = [challengesDb, attemptsDb, membershipsDb].map((map) => structuredClone(map));
                try {
                  const result = await cb();
                  completedTransactions += 1;
                  return result;
                } catch (error) {
                  for (const [index, map] of [challengesDb, attemptsDb, membershipsDb].entries()) {
                    map.clear();
                    for (const [key, value] of snapshots[index]) map.set(key, value);
                  }
                  abortedTransactions += 1;
                  throw error;
                } finally {
                  activeSession = undefined;
                }
              },
              async endSession() {},
            };
            return session;
          },
        },
      },
    ],
  })(AttemptsTestModule);

  const app = await NestFactory.create(AttemptsTestModule, { logger: false });
  configureHttpContract(app);
  await app.listen(0, '127.0.0.1');
  t.after(() => app.close());

  const base = await app.getUrl();

  async function api(method, path, user, body = undefined) {
    const options = {
      method,
      headers: {
        ...(user ? { Authorization: `Bearer ${user}` } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    };
    const res = await fetch(`${base}/api/v1${path}`, options);
    const json = await res.json().catch(() => null);
    return { status: res.status, headers: res.headers, body: json };
  }

  // =========================================================================
  // SUB-TEST 1: Membership Authorization & Time Window Guard Checks
  // =========================================================================
  await t.test('1. Membership status & time window validation for starting challenge', async () => {
    // 1.1. Stranger (not in class) -> 403 FORBIDDEN_CLASS_ACCESS
    const strangerRes = await api('POST', '/challenges/chal_published_1/start', 'student_stranger');
    assert.equal(strangerRes.status, 403);
    assert.equal(strangerRes.body.error.code, 'FORBIDDEN_CLASS_ACCESS');

    // 1.2. Pending member -> 403 FORBIDDEN_CLASS_ACCESS
    const pendingRes = await api('POST', '/challenges/chal_published_1/start', 'student_pending');
    assert.equal(pendingRes.status, 403);
    assert.equal(pendingRes.body.error.code, 'FORBIDDEN_CLASS_ACCESS');

    // 1.3. Revoked member -> 403 FORBIDDEN_CLASS_ACCESS
    const revokedRes = await api('POST', '/challenges/chal_published_1/start', 'student_revoked');
    assert.equal(revokedRes.status, 403);
    assert.equal(revokedRes.body.error.code, 'FORBIDDEN_CLASS_ACCESS');

    // 1.4. Class teacher attempting to take test as a student -> 403 TEACHER_CANNOT_ATTEMPT
    const teacherRes = await api('POST', '/challenges/chal_published_1/start', 'teacher_1');
    assert.equal(teacherRes.status, 403);
    assert.equal(teacherRes.body.error.code, 'TEACHER_CANNOT_ATTEMPT');

    // 1.5. Draft challenge -> 400 CHALLENGE_NOT_PUBLISHED
    const draftRes = await api('POST', '/challenges/chal_draft_1/start', 'student_approved_1');
    assert.equal(draftRes.status, 400);
    assert.equal(draftRes.body.error.code, 'CHALLENGE_NOT_PUBLISHED');

    // 1.6. Future challenge -> 400 CHALLENGE_NOT_STARTED
    const futureRes = await api('POST', '/challenges/chal_future_1/start', 'student_approved_1');
    assert.equal(futureRes.status, 400);
    assert.equal(futureRes.body.error.code, 'CHALLENGE_NOT_STARTED');

    // 1.7. Expired challenge -> 400 CHALLENGE_DEADLINE_PASSED
    const expiredRes = await api('POST', '/challenges/chal_expired_1/start', 'student_approved_1');
    assert.equal(expiredRes.status, 400);
    assert.equal(expiredRes.body.error.code, 'CHALLENGE_DEADLINE_PASSED');
  });

  // =========================================================================
  // SUB-TEST 2: Start First Attempt, Atomic Lock & Immutability Enforcement
  // =========================================================================
  let attempt1Id;
  let attempt1StartedAt;

  await t.test('2. Starting first attempt atomically locks challenge and prevents teacher modifications', async () => {
    // Verify challenge is not locked before first student starts
    assert.equal(challengesDb.get('chal_published_1').isLocked, false);

    // Student 1 starts challenge
    const startRes = await api('POST', '/challenges/chal_published_1/start', 'student_approved_1');
    assert.equal(startRes.status, 201);
    assert.ok(startRes.body.data.id);
    assert.equal(startRes.body.data.status, 'in_progress');
    assert.equal(startRes.body.data.revision, 1);
    assert.equal(startRes.body.data.totalQuestions, 2);
    assert.deepEqual(startRes.body.data.answers, []);
    assert.equal(completedTransactions, 1, 'First start commits a transaction');

    attempt1Id = startRes.body.data.id;
    attempt1StartedAt = startRes.body.data.startedAt;

    // Verify challenge is now ATOMICALLY LOCKED in repository (BR-07, Plan 10.3)
    const lockedChal = challengesDb.get('chal_published_1');
    assert.equal(lockedChal.isLocked, true);
    assert.ok(lockedChal.firstAttemptAt instanceof Date);

    // Teacher tries to modify the challenge after lock -> 409 CHALLENGE_LOCKED_ATTEMPTS_EXIST
    const patchRes = await api('PATCH', '/classes/class_1/challenges/chal_published_1', 'teacher_1', {
      title: 'Sửa tiêu đề khi đã khóa',
    });
    assert.equal(patchRes.status, 409);
    assert.equal(patchRes.body.error.code, 'CHALLENGE_LOCKED_ATTEMPTS_EXIST');
  });

  // =========================================================================
  // SUB-TEST 3: Resume Idempotency, Single Attempt & Clock Preservation
  // =========================================================================
  await t.test('3. Reload or second device resumes existing attempt without resetting clock', async () => {
    // Student 1 calls start again (e.g. reload or open another tab)
    const resumeRes = await api('POST', '/challenges/chal_published_1/start', 'student_approved_1');
    assert.equal(resumeRes.status, 200);
    assert.equal(resumeRes.body.data.id, attempt1Id);
    assert.equal(resumeRes.body.data.status, 'in_progress');
    // startedAt timestamp MUST NOT BE CHANGED!
    assert.equal(resumeRes.body.data.startedAt, attempt1StartedAt);

    // Read attempt via GET /challenges/:id/attempt
    const getRes = await api('GET', '/challenges/chal_published_1/attempt', 'student_approved_1');
    assert.equal(getRes.status, 200);
    assert.equal(getRes.body.data.id, attempt1Id);
    assert.equal(getRes.body.data.startedAt, attempt1StartedAt);
    assert.equal(getRes.body.data.revision, 1);

    // Also verify alias GET /classes/:classId/challenges/:id/attempt works
    const aliasGetRes = await api('GET', '/classes/class_1/challenges/chal_published_1/attempt', 'student_approved_1');
    assert.equal(aliasGetRes.status, 200);
    assert.equal(aliasGetRes.body.data.id, attempt1Id);

    // Student 2 starts -> gets their OWN distinct attempt
    const student2Res = await api('POST', '/challenges/chal_published_1/start', 'student_approved_2');
    assert.equal(student2Res.status, 201);
    assert.notEqual(student2Res.body.data.id, attempt1Id);
    assert.equal(student2Res.body.data.userId, 'student_approved_2');
  });

  // =========================================================================
  // SUB-TEST 4: Optimistic Concurrency Control (OCC) Autosave & Conflicts
  // =========================================================================
  await t.test('4. Autosave choices with revision OCC and payload validation', async () => {
    // 4.1. Invalid questionId -> 400 CHALLENGE_INVALID_QUESTION_ID
    const badQRes = await api('PATCH', '/challenges/chal_published_1/attempt', 'student_approved_1', {
      revision: 1,
      answers: [{ questionId: 'unknown_question_id', selectedIndex: 0 }],
    });
    assert.equal(badQRes.status, 400);
    assert.equal(badQRes.body.error.code, 'CHALLENGE_INVALID_QUESTION_ID');

    // 4.2. Invalid selectedIndex out of range -> 400 CHALLENGE_INVALID_SELECTED_INDEX
    const badOptRes = await api('PATCH', '/challenges/chal_published_1/attempt', 'student_approved_1', {
      revision: 1,
      answers: [{ questionId: 'q-101', selectedIndex: 99 }],
    });
    assert.equal(badOptRes.status, 400);
    assert.equal(badOptRes.body.error.code, 'CHALLENGE_INVALID_SELECTED_INDEX');

    // 4.3. Valid save with revision 1 -> succeeds and increments revision to 2
    const save1Res = await api('PATCH', '/challenges/chal_published_1/attempt', 'student_approved_1', {
      revision: 1,
      answers: [{ questionId: 'q-101', selectedIndex: 0 }],
    });
    assert.equal(save1Res.status, 200);
    assert.equal(save1Res.body.data.revision, 2);
    assert.equal(save1Res.body.data.answers.length, 1);
    assert.equal(save1Res.body.data.answers[0].questionId, 'q-101');
    assert.equal(save1Res.body.data.answers[0].selectedIndex, 0);

    // 4.4. Concurrent save with old revision 1 -> 409 CHALLENGE_ATTEMPT_REVISION_CONFLICT
    const conflictRes = await api('PATCH', '/challenges/chal_published_1/attempt', 'student_approved_1', {
      revision: 1, // Stale revision!
      answers: [{ questionId: 'q-101', selectedIndex: 1 }],
    });
    assert.equal(conflictRes.status, 409);
    assert.equal(conflictRes.body.error.code, 'CHALLENGE_ATTEMPT_REVISION_CONFLICT');
    assert.equal(conflictRes.body.error.currentRevision, 2);

    // 4.5. Valid save with updated revision 2 -> succeeds and increments to 3
    const save2Res = await api('PATCH', '/challenges/chal_published_1/attempt', 'student_approved_1', {
      revision: 2,
      answers: [
        { questionId: 'q-101', selectedIndex: 0 },
        { questionId: 'q-102', selectedIndex: 1 },
      ],
    });
    assert.equal(save2Res.status, 200);
    assert.equal(save2Res.body.data.revision, 3);
    assert.equal(save2Res.body.data.answers.length, 2);
  });

  // =========================================================================
  // SUB-TEST 5: Strict Payload Secrecy (BR-07, AC-07)
  // =========================================================================
  await t.test('5. Student responses strictly never leak secret evaluation fields before deadline', async () => {
    const endpointsToTest = [
      await api('POST', '/challenges/chal_published_1/start', 'student_approved_1'),
      await api('GET', '/challenges/chal_published_1/attempt', 'student_approved_1'),
      await api('PATCH', '/challenges/chal_published_1/attempt', 'student_approved_1', {
        revision: 3,
        answers: [{ questionId: 'q-101', selectedIndex: 0 }],
      }),
    ];

    const forbiddenFields = [
      'correctIndex',
      'isCorrect',
      'score',
      'rank',
      'correctCount',
      'explanation',
    ];

    for (const res of endpointsToTest) {
      assert.equal(res.status, 200);
      const data = res.body.data;
      for (const field of forbiddenFields) {
        assert.equal(
          data[field],
          undefined,
          `Response payload must not contain secret field '${field}'`
        );
      }
      if (Array.isArray(data.answers)) {
        for (const ans of data.answers) {
          assert.equal(ans.isCorrect, undefined);
          assert.equal(ans.score, undefined);
        }
      }
    }
  });

  await t.test('6. Failed attempt insert rolls back first-start lock and retry creates one attempt', async () => {
    const id = 'chal_start_rollback';
    challengesDb.set(id, {
      ...structuredClone(challengesDb.get('chal_published_1')),
      _id: id, isLocked: false, firstAttemptAt: null,
    });
    const originalVersion = challengesDb.get(id).version;
    const initialAborts = abortedTransactions;
    failAttemptCreate = true;
    try {
      const failed = await api('POST', `/challenges/${id}/start`, 'student_approved_1');
      assert.equal(failed.status, 500);
    } finally {
      failAttemptCreate = false;
    }
    assert.equal(abortedTransactions, initialAborts + 1);
    assert.equal(challengesDb.get(id).isLocked, false);
    assert.equal(challengesDb.get(id).firstAttemptAt, null);
    assert.equal(challengesDb.get(id).version, originalVersion);
    assert.equal([...attemptsDb.values()].filter((a) => a.challengeId === id).length, 0);
    const retry = await api('POST', `/challenges/${id}/start`, 'student_approved_1');
    assert.equal(retry.status, 201);
    const resumed = await api('POST', `/challenges/${id}/start`, 'student_approved_1');
    assert.equal(resumed.status, 200);
    assert.equal(resumed.body.data.id, retry.body.data.id);
    assert.equal(resumed.body.data.startedAt, retry.body.data.startedAt);
    assert.equal([...attemptsDb.values()].filter((a) => a.challengeId === id).length, 1);
    assert.equal(challengesDb.get(id).isLocked, true);
  });
});
