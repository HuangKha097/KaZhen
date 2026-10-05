import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Module, UnauthorizedException } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { getConnectionToken } from '@nestjs/mongoose';
import { ChallengesController } from '../dist/challenges/challenges.controller.js';
import { ChallengeAttemptsController } from '../dist/challenges/challenge-attempts.controller.js';
import { ChallengesService } from '../dist/challenges/challenges.service.js';
import { WeeklyChallengesRepository } from '../dist/challenges/weekly-challenges.repository.js';
import { ChallengeAttemptsRepository } from '../dist/challenges/challenge-attempts.repository.js';
import { ClassesRepository } from '../dist/classes/classes.repository.js';
import { MembershipsRepository } from '../dist/classes/memberships.repository.js';
import { ActivitiesRepository } from '../dist/lessons/activities.repository.js';
import { XpEventsRepository } from '../dist/progress/xp-events.repository.js';
import { StreakService } from '../dist/progress/streak.service.js';
import { UsersRepository } from '../dist/users/users.repository.js';
import { AuthGuard } from '../dist/auth/auth.guard.js';
import { RolesGuard } from '../dist/auth/roles.guard.js';
import { configureHttpContract } from '../dist/contract/http-contract.js';

test('V2-P2-01 Leaderboard & Results Publication: 1-1-3 tie-break, dynamic membership, secrecy & privacy', async (t) => {
  const previousEnv = { NODE_ENV: process.env.NODE_ENV, ENABLE_TEST_CLOCK: process.env.ENABLE_TEST_CLOCK };
  process.env.NODE_ENV = 'test';
  process.env.ENABLE_TEST_CLOCK = 'true';
  t.after(() => { for (const [key, value] of Object.entries(previousEnv)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } });
  // In-memory databases
  const challengesDb = new Map();
  const attemptsDb = new Map();
  const classesDb = new Map();
  const membershipsDb = new Map();
  const usersDb = new Map();

  // Users
  usersDb.set('teacher_owner', {
    _id: 'db_teacher_owner',
    clerkUserId: 'teacher_owner',
    role: 'teacher',
    displayName: 'Thầy Chủ Nhiệm',
    status: 'active',
  });
  usersDb.set('teacher_other', {
    _id: 'db_teacher_other',
    clerkUserId: 'teacher_other',
    role: 'teacher',
    displayName: 'Cô Lớp Khác',
    status: 'active',
  });
  usersDb.set('student_a', {
    _id: 'db_student_a',
    clerkUserId: 'student_a',
    role: 'student',
    displayName: 'Nguyễn Văn An',
    status: 'active',
  });
  usersDb.set('student_b', {
    _id: 'db_student_b',
    clerkUserId: 'student_b',
    role: 'student',
    displayName: 'Trần Thị Bình',
    status: 'active',
  });
  usersDb.set('student_c', {
    _id: 'db_student_c',
    clerkUserId: 'student_c',
    role: 'student',
    displayName: 'Lê Văn Cường',
    status: 'active',
  });
  usersDb.set('student_d_fast', {
    _id: 'db_student_d',
    clerkUserId: 'student_d_fast',
    role: 'student',
    displayName: 'Phạm Dũng Nhanh',
    status: 'active',
  });
  usersDb.set('student_e_slow', {
    _id: 'db_student_e',
    clerkUserId: 'student_e_slow',
    role: 'student',
    displayName: 'Hoàng Em Chậm',
    status: 'active',
  });
  usersDb.set('student_f_raw_high', {
    _id: 'db_student_f',
    clerkUserId: 'student_f_raw_high',
    role: 'student',
    displayName: 'Đỗ Phúc Cao',
    status: 'active',
  });
  usersDb.set('student_g_raw_low', {
    _id: 'db_student_g',
    clerkUserId: 'student_g_raw_low',
    role: 'student',
    displayName: 'Vũ Giang Thấp',
    status: 'active',
  });
  usersDb.set('student_revoked', {
    _id: 'db_student_revoked',
    clerkUserId: 'student_revoked',
    role: 'student',
    displayName: 'Học sinh Bị Thu Hồi',
    status: 'active',
  });
  usersDb.set('student_pending', {
    _id: 'db_student_pending',
    clerkUserId: 'student_pending',
    role: 'student',
    displayName: 'Học sinh Chờ Duyệt',
    status: 'active',
  });
  usersDb.set('student_stranger', {
    _id: 'db_student_stranger',
    clerkUserId: 'student_stranger',
    role: 'student',
    displayName: 'Học sinh Ngoài Lớp',
    status: 'active',
  });

  // Active Class
  const classId = 'class_leaderboard_1';
  classesDb.set(classId, {
    _id: classId,
    teacherId: 'teacher_owner',
    name: 'Lớp Tiếng Trung Thi Đua',
    code: 'KZ_LB_01',
    status: 'active',
  });

  // Memberships
  const addMembership = (userId, status) => {
    membershipsDb.set(`${userId}:${classId}`, {
      _id: `mem_${userId}`,
      classId,
      userId,
      status,
    });
  };

  addMembership('student_a', 'approved');
  addMembership('student_b', 'approved');
  addMembership('student_c', 'approved');
  addMembership('student_d_fast', 'approved');
  addMembership('student_e_slow', 'approved');
  addMembership('student_f_raw_high', 'approved');
  addMembership('student_g_raw_low', 'approved');
  addMembership('student_revoked', 'approved'); // initially approved
  addMembership('student_pending', 'pending');

  // Challenge
  const challengeId = '66f5e1a123456789abcdef99';
  const deadline = new Date('2026-10-04T16:59:59.999Z');
  const startAt = new Date('2026-09-28T00:00:00.000Z');

  const questions = [
    {
      questionId: 'q_lb_1',
      prompt: 'Từ "你好" có nghĩa là gì?',
      audioAssetId: null,
      options: ['Xin chào', 'Tạm biệt', 'Cảm ơn'],
      correctIndex: 0,
      explanation: '"你好" (nǐ hǎo) nghĩa là "Xin chào".',
    },
    {
      questionId: 'q_lb_2',
      prompt: 'Từ "谢谢" có nghĩa là gì?',
      audioAssetId: null,
      options: ['Xin lỗi', 'Cảm ơn', 'Không có gì'],
      correctIndex: 1,
      explanation: '"谢谢" (xièxie) nghĩa là "Cảm ơn".',
    },
    {
      questionId: 'q_lb_3',
      prompt: 'Từ "再见" có nghĩa là gì?',
      audioAssetId: null,
      options: ['Hẹn gặp lại / Tạm biệt', 'Xin chào', 'Đúng rồi'],
      correctIndex: 0,
      explanation: '"再见" (zàijiàn) nghĩa là "Tạm biệt".',
    },
  ];

  challengesDb.set(challengeId, {
    _id: challengeId,
    classId,
    weekNumber: 40,
    year: 2026,
    title: 'Thử thách tuần 40 - Xếp hạng lớp',
    status: 'published',
    startAt,
    deadline,
    questions,
    totalQuestions: questions.length,
    version: 1,
    isLocked: true,
    firstAttemptAt: startAt,
    createdBy: 'teacher_owner',
  });

  // Seed Attempts
  const seedSubmittedAttempt = (userId, score, durationSeconds, submittedAt, answers = []) => {
    const key = `${challengeId}:${userId}`;
    attemptsDb.set(key, {
      _id: `att_${userId}`,
      challengeId,
      classId,
      userId,
      status: 'submitted',
      startedAt: new Date(submittedAt.getTime() - durationSeconds * 1000),
      submittedAt,
      durationSeconds,
      score,
      correctCount: Math.round((score * questions.length) / 100),
      totalQuestions: questions.length,
      revision: 1,
      answers,
      operationKey: `op_${userId}`,
    });
  };

  // Student A & B: EXACT SAME score (100) and EXACT SAME duration (60s) -> Must tie for rank 1
  seedSubmittedAttempt(
    'student_a',
    100,
    60,
    new Date('2026-09-29T10:00:00.000Z'),
    [
      { questionId: 'q_lb_1', selectedIndex: 0, updatedAt: new Date() },
      { questionId: 'q_lb_2', selectedIndex: 1, updatedAt: new Date() },
      { questionId: 'q_lb_3', selectedIndex: 0, updatedAt: new Date() },
    ]
  );

  seedSubmittedAttempt(
    'student_b',
    100,
    60,
    new Date('2026-09-29T10:05:00.000Z'),
    [
      { questionId: 'q_lb_1', selectedIndex: 0, updatedAt: new Date() },
      { questionId: 'q_lb_2', selectedIndex: 1, updatedAt: new Date() },
      { questionId: 'q_lb_3', selectedIndex: 0, updatedAt: new Date() },
    ]
  );

  // Student C: Score 80, duration 40s -> Standard competition rank: must be rank 3 (1, 1, 3)!
  seedSubmittedAttempt(
    'student_c',
    80,
    40,
    new Date('2026-09-29T11:00:00.000Z'),
    [
      { questionId: 'q_lb_1', selectedIndex: 0, updatedAt: new Date() },
      { questionId: 'q_lb_2', selectedIndex: 1, updatedAt: new Date() },
      { questionId: 'q_lb_3', selectedIndex: 1, updatedAt: new Date() },
    ]
  );

  // Student D & E: Both score 70. Student D took 50s (faster) -> Rank 4. Student E took 90s (slower) -> Rank 5.
  seedSubmittedAttempt(
    'student_d_fast',
    70,
    50,
    new Date('2026-09-29T12:00:00.000Z'),
    []
  );
  seedSubmittedAttempt(
    'student_e_slow',
    70,
    90,
    new Date('2026-09-29T12:05:00.000Z'),
    []
  );

  // Student F & G:
  // Student F: 66.66666666666667 (e.g. 2/3 correct)
  // Student G: 66.66666666666666 (infinitesimally lower raw float)
  // Both round to 66.67, but raw score priority gives Student F rank 6, Student G rank 7 (NOT tied)!
  seedSubmittedAttempt(
    'student_f_raw_high',
    66.66666666666667,
    100,
    new Date('2026-09-29T13:00:00.000Z'),
    []
  );
  seedSubmittedAttempt(
    'student_g_raw_low',
    66.66666666666666,
    100,
    new Date('2026-09-29T13:05:00.000Z'),
    []
  );

  // Student Revoked: initially approved and submitted, score 95
  seedSubmittedAttempt(
    'student_revoked',
    95,
    55,
    new Date('2026-09-29T09:00:00.000Z'),
    []
  );

  // Mocks
  const mockWeeklyChallengesRepo = {
    async findById(id) {
      return challengesDb.get(id) || null;
    },
  };

  const mockChallengeAttemptsRepo = {
    async findByChallengeAndUser(chalId, userId) {
      return attemptsDb.get(`${chalId}:${userId}`) || null;
    },
    async findSubmittedByChallenge(chalId) {
      const results = [];
      for (const att of attemptsDb.values()) {
        if (att.challengeId === chalId && att.status === 'submitted') {
          results.push(att);
        }
      }
      return results;
    },
  };

  const mockClassesRepo = {
    async findById(id) {
      return classesDb.get(id) || null;
    },
  };

  const mockMembershipsRepo = {
    async find(userId, clsId) {
      return membershipsDb.get(`${userId}:${clsId}`) || null;
    },
    async findApprovedByClassId(clsId) {
      const results = [];
      for (const mem of membershipsDb.values()) {
        if (mem.classId === clsId && mem.status === 'approved') {
          results.push(mem);
        }
      }
      return results;
    },
  };

  const mockUsersRepo = {
    async findByClerkId(id) {
      return usersDb.get(id) || null;
    },
    async findByClerkIds(clerkUserIds) {
      const docs = [];
      for (const id of clerkUserIds) {
        const u = usersDb.get(id);
        if (u) docs.push(u);
      }
      return docs;
    },
  };

  const mockActivitiesRepo = {
    async getPracticePrompts() {
      return [];
    },
  };

  const mockXpEventsRepo = {
    async recordEvent() {
      return { isNew: true };
    },
  };

  const mockStreakService = {
    async recordDailyActivity() {},
  };

  const mockConnection = {
    async startSession() {
      return {
        async withTransaction(fn) {
          return fn();
        },
        async endSession() {},
      };
    },
  };

  let currentAuthToken = '';

  const originalGuard = AuthGuard.prototype.canActivate;
  AuthGuard.prototype.canActivate = function (context) {
    const req = context.switchToHttp().getRequest();
    const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
    const user = usersDb.get(token);
    if (!user) throw new UnauthorizedException('Authentication is required');
    req.user = { clerkUserId: token };
    req.dbUser = user;
    return true;
  };
  t.after(() => {
    AuthGuard.prototype.canActivate = originalGuard;
  });

  class LeaderboardTestModule {}
  Module({
    controllers: [ChallengesController, ChallengeAttemptsController],
    providers: [
      ChallengesService,
      RolesGuard,
      { provide: WeeklyChallengesRepository, useValue: mockWeeklyChallengesRepo },
      { provide: ChallengeAttemptsRepository, useValue: mockChallengeAttemptsRepo },
      { provide: ClassesRepository, useValue: mockClassesRepo },
      { provide: MembershipsRepository, useValue: mockMembershipsRepo },
      { provide: ActivitiesRepository, useValue: mockActivitiesRepo },
      { provide: UsersRepository, useValue: mockUsersRepo },
      { provide: XpEventsRepository, useValue: mockXpEventsRepo },
      { provide: StreakService, useValue: mockStreakService },
      { provide: getConnectionToken(), useValue: mockConnection },
    ],
  })(LeaderboardTestModule);

  const app = await NestFactory.create(LeaderboardTestModule, { logger: false });
  configureHttpContract(app);

  await app.listen(0, '127.0.0.1');
  t.after(() => app.close());
  const serverUrl = await app.getUrl();

  const req = async (path, options = {}) => {
    const res = await fetch(`${serverUrl}/api/v1${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${currentAuthToken}`,
        ...(options.headers || {}),
      },
    });
    const text = await res.text();
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
    return { status: res.status, body, headers: res.headers };
  };

  // --- Sub-test 1: Access Control (403 for stranger, pending, other teacher) ---
  await t.test('1. Access control: 403 for stranger, pending member, other teacher', async () => {
    // Stranger
    currentAuthToken = 'student_stranger';
    const strangerRes = await req(`/challenges/${challengeId}/leaderboard`);
    assert.equal(strangerRes.status, 403);
    assert.equal(strangerRes.body.error.code, 'FORBIDDEN_CLASS_ACCESS');

    // Pending member
    currentAuthToken = 'student_pending';
    const pendingRes = await req(`/challenges/${challengeId}/leaderboard`);
    assert.equal(pendingRes.status, 403);
    assert.equal(pendingRes.body.error.code, 'FORBIDDEN_CLASS_ACCESS');

    // Teacher of another class
    currentAuthToken = 'teacher_other';
    const otherTeacherRes = await req(`/challenges/${challengeId}/leaderboard`);
    assert.equal(otherTeacherRes.status, 403);
    assert.equal(otherTeacherRes.body.error.code, 'FORBIDDEN_CLASS_ACCESS');

    // Non-existent challenge -> 404
    currentAuthToken = 'student_a';
    const notFoundRes = await req('/challenges/66f5e1a123456789abcdef00/leaderboard');
    assert.equal(notFoundRes.status, 404);
  });

  // --- Sub-test 2: Secrecy before deadline (pending_deadline, no leakage) ---
  await t.test('2. Secrecy before deadline: returns pending_deadline with zero data leaked', async () => {
    currentAuthToken = 'student_a';
    const beforeDeadlineTime = new Date('2026-10-01T12:00:00.000Z').toISOString();

    const res = await req(`/challenges/${challengeId}/leaderboard`, {
      headers: { 'x-test-as-of-date': beforeDeadlineTime },
    });

    assert.equal(res.status, 200);
    const data = res.body.data;
    assert.equal(data.status, 'pending_deadline');
    assert.equal(data.isPublished, false);
    assert.equal(data.totalSubmissions, 0);
    assert.deepEqual(data.items, []);
    assert.equal(data.myResult, null);
    assert.equal(data.questions, undefined);

    // Also verify getAttempt does not disclose score or correctCount before deadline
    const attemptRes = await req(`/challenges/${challengeId}/attempt`, {
      headers: { 'x-test-as-of-date': beforeDeadlineTime },
    });
    assert.equal(attemptRes.status, 200);
    assert.equal(attemptRes.body.data.score, undefined);
    assert.equal(attemptRes.body.data.correctCount, undefined);
  });

  // --- Sub-test 3: Leaderboard publication after deadline, 1-1-3 tie break, duration sorting, raw score precedence ---
  await t.test('3. Publication after deadline: 1, 1, 3 ranking, duration tie-break, raw score precedence', async () => {
    currentAuthToken = 'student_a';
    const afterDeadlineTime = new Date('2026-10-05T00:00:00.000Z').toISOString();

    const res = await req(`/challenges/${challengeId}/leaderboard`, {
      headers: { 'x-test-as-of-date': afterDeadlineTime },
    });

    assert.equal(res.status, 200);
    const data = res.body.data;
    assert.equal(data.status, 'published');
    assert.equal(data.isPublished, true);

    // Initial total submissions (including student_revoked who is still approved)
    // student_a (100, 60s), student_b (100, 60s), student_revoked (95, 55s), student_c (80, 40s),
    // student_d_fast (70, 50s), student_e_slow (70, 90s), student_f (66.66666666666667), student_g (66.66666666666666)
    // -> Total 8
    assert.equal(data.totalSubmissions, 8);
    const items = data.items;

    // 1 & 2: Student A and Student B tied (score 100, duration 60s) -> both rank 1
    assert.equal(items[0].rank, 1);
    assert.equal(items[0].score, 100);
    assert.equal(items[0].durationSeconds, 60);

    assert.equal(items[1].rank, 1);
    assert.equal(items[1].score, 100);
    assert.equal(items[1].durationSeconds, 60);

    // 3: Next student is student_revoked with score 95 -> rank 3 (Standard Competition Ranking 1, 1, 3!)
    assert.equal(items[2].rank, 3);
    assert.equal(items[2].score, 95);

    // 4: Student C with score 80 -> rank 4
    assert.equal(items[3].rank, 4);
    assert.equal(items[3].score, 80);

    // 5 & 6: Student D (70, 50s) and Student E (70, 90s)
    // Same score 70, but D took 50s < E took 90s -> D is rank 5, E is rank 6
    assert.equal(items[4].rank, 5);
    assert.equal(items[4].score, 70);
    assert.equal(items[4].durationSeconds, 50);

    assert.equal(items[5].rank, 6);
    assert.equal(items[5].score, 70);
    assert.equal(items[5].durationSeconds, 90);

    // 7 & 8: Student F (66.66666666666667) and Student G (66.66666666666666)
    // Raw score precedence: F > G even though both round to 66.67
    assert.equal(items[6].rank, 7);
    assert.equal(items[6].score, 66.66666666666667);

    assert.equal(items[7].rank, 8);
    assert.equal(items[7].score, 66.66666666666666);

    // Questions and explanations are disclosed after deadline
    assert.ok(Array.isArray(data.questions));
    assert.equal(data.questions.length, 3);
    assert.equal(data.questions[0].correctIndex, 0);
    assert.ok(data.questions[0].explanation.includes('你好'));

    // Check student_a personal result (myResult)
    assert.ok(data.myResult);
    assert.equal(data.myResult.rank, 1);
    assert.equal(data.myResult.score, 100);
    assert.equal(data.myResult.answers.length, 3);
    assert.equal(data.myResult.answers[0].isCorrect, true);
    assert.equal(data.myResult.correctCount, 3);
    assert.equal(data.myResult.totalQuestions, 3);

    // Verify isMe flag
    assert.equal(items[0].isMe, true); // student_a
    assert.equal(items[1].isMe, false);
  });

  // --- Sub-test 4: Privacy & Secrecy (no email, no clerkUserId, no answers of others) ---
  await t.test('4. Privacy: no emails, clerkUserIds, or other students answers exposed', async () => {
    currentAuthToken = 'student_c';
    const afterDeadlineTime = new Date('2026-10-05T00:00:00.000Z').toISOString();

    const res = await req(`/challenges/${challengeId}/leaderboard`, {
      headers: { 'x-test-as-of-date': afterDeadlineTime },
    });
    assert.equal(res.status, 200);

    for (const item of res.body.data.items) {
      assert.equal(item.email, undefined);
      assert.equal(item.clerkUserId, undefined);
      assert.equal(item.userId, undefined);
      assert.equal(item.answers, undefined);
      assert.ok(typeof item.displayName === 'string' && item.displayName.length > 0);
    }

    // Student C sees their own answers in myResult, but not in items
    assert.equal(res.body.data.myResult.rank, 4);
    assert.equal(res.body.data.myResult.answers.length, 3);
    assert.equal(res.body.data.myResult.answers[2].isCorrect, false); // question 3 wrong
  });

  // --- Sub-test 5: Pagination preserves ranking over tied groups ---
  await t.test('5. Pagination: rank is computed over entire dataset before page slice', async () => {
    currentAuthToken = 'student_a';
    const afterDeadlineTime = new Date('2026-10-05T00:00:00.000Z').toISOString();

    // Query Page 1 with limit 1
    const p1 = await req(`/challenges/${challengeId}/leaderboard?page=1&limit=1`, {
      headers: { 'x-test-as-of-date': afterDeadlineTime },
    });
    assert.equal(p1.status, 200);
    assert.equal(p1.body.data.pagination.page, 1);
    assert.equal(p1.body.data.pagination.limit, 1);
    assert.equal(p1.body.data.items.length, 1);
    assert.equal(p1.body.data.items[0].rank, 1);
    assert.equal(p1.body.data.items[0].displayName, 'Nguyễn Văn An');

    // Query Page 2 with limit 1
    // Must return the SECOND tied student with rank 1 (preserved across page boundary!)
    const p2 = await req(`/challenges/${challengeId}/leaderboard?page=2&limit=1`, {
      headers: { 'x-test-as-of-date': afterDeadlineTime },
    });
    assert.equal(p2.status, 200);
    assert.equal(p2.body.data.pagination.page, 2);
    assert.equal(p2.body.data.pagination.limit, 1);
    assert.equal(p2.body.data.items.length, 1);
    assert.equal(p2.body.data.items[0].rank, 1);
    assert.equal(p2.body.data.items[0].displayName, 'Trần Thị Bình');

    // Query Page 3 with limit 1
    // Must return rank 3 student
    const p3 = await req(`/challenges/${challengeId}/leaderboard?page=3&limit=1`, {
      headers: { 'x-test-as-of-date': afterDeadlineTime },
    });
    assert.equal(p3.status, 200);
    assert.equal(p3.body.data.pagination.page, 3);
    assert.equal(p3.body.data.items.length, 1);
    assert.equal(p3.body.data.items[0].rank, 3);
  });

  // --- Sub-test 6: Dynamic membership filtering (revoking & re-approving) ---
  await t.test('6. Dynamic membership: revoked student excluded, re-approved student restored', async () => {
    const afterDeadlineTime = new Date('2026-10-05T00:00:00.000Z').toISOString();

    // Teacher revokes student_revoked
    membershipsDb.set(`student_revoked:${classId}`, {
      _id: 'mem_student_revoked',
      classId,
      userId: 'student_revoked',
      status: 'revoked',
    });

    currentAuthToken = 'student_a';
    const resRevoked = await req(`/challenges/${challengeId}/leaderboard`, {
      headers: { 'x-test-as-of-date': afterDeadlineTime },
    });
    assert.equal(resRevoked.status, 200);
    // Total submissions decreased from 8 to 7!
    assert.equal(resRevoked.body.data.totalSubmissions, 7);
    const itemsRevoked = resRevoked.body.data.items;
    assert.equal(itemsRevoked.find((it) => it.displayName === 'Học sinh Bị Thu Hồi'), undefined);

    // Now Student C becomes rank 3 instead of rank 4!
    const studentCItem = itemsRevoked.find((it) => it.displayName === 'Lê Văn Cường');
    assert.ok(studentCItem);
    assert.equal(studentCItem.rank, 3);

    // Revoked student tries to view leaderboard -> 403 Forbidden!
    currentAuthToken = 'student_revoked';
    const revokedViewRes = await req(`/challenges/${challengeId}/leaderboard`, {
      headers: { 'x-test-as-of-date': afterDeadlineTime },
    });
    assert.equal(revokedViewRes.status, 403);
    assert.equal(revokedViewRes.body.error.code, 'FORBIDDEN_CLASS_ACCESS');

    // Teacher re-approves student_revoked
    membershipsDb.set(`student_revoked:${classId}`, {
      _id: 'mem_student_revoked',
      classId,
      userId: 'student_revoked',
      status: 'approved',
    });

    // Student A checks leaderboard again: student_revoked is restored!
    currentAuthToken = 'student_a';
    const resRestored = await req(`/challenges/${challengeId}/leaderboard`, {
      headers: { 'x-test-as-of-date': afterDeadlineTime },
    });
    assert.equal(resRestored.status, 200);
    assert.equal(resRestored.body.data.totalSubmissions, 8);
    const restoredItem = resRestored.body.data.items.find(
      (it) => it.displayName === 'Học sinh Bị Thu Hồi'
    );
    assert.ok(restoredItem);
    assert.equal(restoredItem.rank, 3);
  });

  // --- Sub-test 7: Teacher View & Class Route Alias ---
  await t.test('7. Teacher view: can view leaderboard, myResult is null; alias route works', async () => {
    currentAuthToken = 'teacher_owner';
    const afterDeadlineTime = new Date('2026-10-05T00:00:00.000Z').toISOString();

    // Call through class route alias: /classes/:classId/challenges/:id/leaderboard
    const res = await req(`/classes/${classId}/challenges/${challengeId}/leaderboard`, {
      headers: { 'x-test-as-of-date': afterDeadlineTime },
    });

    assert.equal(res.status, 200);
    assert.equal(res.body.data.status, 'published');
    assert.equal(res.body.data.totalSubmissions, 8);
    // Teacher did not submit an attempt, so myResult is null
    assert.equal(res.body.data.myResult, null);
    // None of the items have isMe: true for teacher
    assert.ok(res.body.data.items.every((it) => it.isMe === false));
  });

  await app.close();
});
