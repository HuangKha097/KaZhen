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
import { DailyActivitiesRepository } from '../dist/progress/daily-activities.repository.js';
import { StreakProtectionsRepository } from '../dist/progress/streak-protections.repository.js';
import { UsersRepository } from '../dist/users/users.repository.js';
import { AuthGuard } from '../dist/auth/auth.guard.js';
import { RolesGuard } from '../dist/auth/roles.guard.js';
import { configureHttpContract } from '../dist/contract/http-contract.js';

test('V2-P1-04 Challenge Submissions: Grading, Transaction Rewards, Clock Boundaries & Secrecy', async (t) => {
  // In-memory databases
  const challengesDb = new Map();
  const attemptsDb = new Map();
  const classesDb = new Map();
  const membershipsDb = new Map();
  const usersDb = new Map();
  const xpEventsDb = [];
  const dailyActivitiesDb = [];

  // Seed users
  usersDb.set('teacher_1', {
    _id: 'db_teacher_1',
    clerkUserId: 'teacher_1',
    role: 'teacher',
    displayName: 'Thầy Trương',
    status: 'active',
  });
  usersDb.set('student_1', {
    _id: 'db_student_1',
    clerkUserId: 'student_1',
    role: 'student',
    displayName: 'Học sinh An',
    status: 'active',
  });
  usersDb.set('student_2', {
    _id: 'db_student_2',
    clerkUserId: 'student_2',
    role: 'student',
    displayName: 'Học sinh Bình',
    status: 'active',
  });
  usersDb.set('student_revoked', {
    _id: 'db_student_revoked',
    clerkUserId: 'student_revoked',
    role: 'student',
    displayName: 'Học sinh Huệ',
    status: 'active',
  });
  usersDb.set('student_stranger', {
    _id: 'db_student_stranger',
    clerkUserId: 'student_stranger',
    role: 'student',
    displayName: 'Học sinh Lạ',
    status: 'active',
  });

  // Seed active class
  classesDb.set('class_1', {
    _id: 'class_1',
    teacherId: 'teacher_1',
    name: 'Lớp Hán Ngữ V2',
    code: 'KZ_V2_01',
    status: 'active',
  });

  // Seed memberships
  membershipsDb.set('student_1:class_1', {
    _id: 'mem_1',
    classId: 'class_1',
    userId: 'student_1',
    status: 'approved',
  });
  membershipsDb.set('student_2:class_1', {
    _id: 'mem_2',
    classId: 'class_1',
    userId: 'student_2',
    status: 'approved',
  });
  membershipsDb.set('student_revoked:class_1', {
    _id: 'mem_revoked',
    classId: 'class_1',
    userId: 'student_revoked',
    status: 'approved', // initially approved, will be revoked mid-test
  });

  // 20 questions for grading test (17/20 = 85.00)
  const twentyQuestions = [];
  for (let i = 1; i <= 20; i++) {
    twentyQuestions.push({
      questionId: `q_${i}`,
      prompt: `Câu hỏi số ${i}: Chọn đáp án đúng`,
      options: ['A', 'B', 'C', 'D'],
      correctIndex: i % 4, // 1: 1, 2: 2, 3: 3, 4: 0...
      explanation: `Giải thích chi tiết cho câu ${i}`,
    });
  }

  // Seed published challenge
  const challengeId = '66f5e1a123456789abcdef01';
  const startAt = new Date(Date.now() - 3600 * 1000); // 1 hour ago
  const deadline = new Date(Date.now() + 3600 * 1000); // 1 hour in future

  challengesDb.set(challengeId, {
    _id: challengeId,
    classId: 'class_1',
    weekNumber: 40,
    year: 2026,
    title: 'Thử thách tuần 40: 20 Câu Hán Ngữ',
    status: 'published',
    startAt,
    deadline,
    questions: twentyQuestions,
    totalQuestions: 20,
    version: 1,
    isLocked: false,
    firstAttemptAt: null,
    createdBy: 'teacher_1',
  });

  // Mock repositories
  const mockWeeklyChallengesRepo = {
    async findById(id) {
      const c = challengesDb.get(id);
      return c ? { ...c } : null;
    },
    async update(id, data) {
      const c = challengesDb.get(id);
      if (!c) return null;
      Object.assign(c, data);
      return { ...c };
    },
    async lockChallenge(id, timestamp) {
      const c = challengesDb.get(id);
      if (!c) return false;
      const wasLocked = c.isLocked;
      if (!c.isLocked) {
        c.isLocked = true;
        c.firstAttemptAt = timestamp;
      }
      return !wasLocked;
    },
  };

  const mockChallengeAttemptsRepo = {
    async create(data) {
      const id = data._id || `att_${Date.now()}_${Math.random()}`;
      const doc = {
        _id: id,
        answers: [],
        revision: 1,
        status: 'in_progress',
        startedAt: data.startedAt || new Date(),
        submittedAt: null,
        durationSeconds: null,
        score: null,
        correctCount: null,
        totalQuestions: 20,
        ...data,
      };
      attemptsDb.set(`${doc.challengeId}:${doc.userId}`, doc);
      attemptsDb.set(id, doc);
      return { ...doc };
    },
    async findById(id) {
      const doc = attemptsDb.get(id);
      return doc ? { ...doc } : null;
    },
    async findByChallengeAndUser(challengeId, userId) {
      const doc = attemptsDb.get(`${challengeId}:${userId}`);
      return doc ? { ...doc } : null;
    },
    async saveAnswersWithRevision(attemptId, revision, answers) {
      const doc = attemptsDb.get(attemptId);
      if (!doc || doc.status !== 'in_progress' || doc.revision !== revision) {
        return null;
      }
      doc.answers = [...answers];
      doc.revision = revision + 1;
      return { ...doc };
    },
    async submitAttempt(attemptId, update) {
      const doc = attemptsDb.get(attemptId);
      if (!doc || doc.status !== 'in_progress') {
        return null;
      }
      Object.assign(doc, update);
      return { ...doc };
    },
  };

  const mockClassesRepo = {
    async findById(id) {
      const cls = classesDb.get(id);
      return cls ? { ...cls } : null;
    },
  };

  const mockMembershipsRepo = {
    async find(userId, classId) {
      const m = membershipsDb.get(`${userId}:${classId}`);
      return m ? { ...m } : null;
    },
    async lockApprovedForSubmit(userId, classId) {
      const membership = membershipsDb.get(`${userId}:${classId}`);
      return membership?.status === 'approved' ? membership : null;
    },
  };

  const mockConnection = {
    async startSession() {
      return {
        async withTransaction(callback) { await callback(); },
        async endSession() {},
      };
    },
  };

  const mockActivitiesRepo = {
    async findById() { return null; },
  };

  const mockUsersRepo = {
    async findByClerkUserId(id) {
      const u = usersDb.get(id);
      return u ? { ...u } : null;
    },
  };

  const mockXpEventsRepo = {
    async recordEvent(userId, attemptId, eventType, amount = 10) {
      const existing = xpEventsDb.find(
        (e) => e.userId === userId && e.attemptId === attemptId && e.eventType === eventType
      );
      if (existing) {
        return { event: existing, isNew: false };
      }
      const newEvent = {
        _id: `xp_${Date.now()}_${Math.random()}`,
        userId,
        attemptId,
        eventType,
        amount,
        createdAt: new Date(),
      };
      xpEventsDb.push(newEvent);
      return { event: newEvent, isNew: true };
    },
  };

  const mockDailyActivitiesRepo = {
    async recordActivity(userId, localDate, completedAt) {
      const existing = dailyActivitiesDb.find(
        (a) => a.userId === userId && a.localDate === localDate
      );
      if (existing) {
        return { activity: existing, isNew: false };
      }
      const newAct = {
        _id: `act_${Date.now()}_${Math.random()}`,
        userId,
        localDate,
        firstCompletedAt: completedAt || new Date(),
      };
      dailyActivitiesDb.push(newAct);
      return { activity: newAct, isNew: true };
    },
  };

  const mockStreakProtectionsRepo = {};

  const streakService = new StreakService(
    mockDailyActivitiesRepo,
    mockStreakProtectionsRepo,
    mockXpEventsRepo
  );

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

  class SubmissionsTestModule {}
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
      { provide: StreakService, useValue: streakService },
      { provide: getConnectionToken(), useValue: mockConnection },
    ],
  })(SubmissionsTestModule);

  const app = await NestFactory.create(SubmissionsTestModule, { logger: false });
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

  // --- Sub-test 1: Membership & Authorization on Submit ---
  await t.test('1. Role & membership authorization on submission', async () => {
    // 1.1. Stranger cannot submit (no attempt)
    currentAuthToken = 'student_stranger';
    let res = await req(`/challenges/${challengeId}/submit`, {
      method: 'POST',
      body: JSON.stringify({ operationKey: 'op_stranger_1', answers: [] }),
    });
    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, 'FORBIDDEN_CLASS_ACCESS');

    // 1.2. Teacher cannot submit
    currentAuthToken = 'teacher_1';
    res = await req(`/challenges/${challengeId}/submit`, {
      method: 'POST',
      body: JSON.stringify({ operationKey: 'op_teacher_1', answers: [] }),
    });
    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, 'TEACHER_CANNOT_ATTEMPT');

    // 1.3. Student without started attempt -> 404
    currentAuthToken = 'student_1';
    res = await req(`/challenges/${challengeId}/submit`, {
      method: 'POST',
      body: JSON.stringify({ operationKey: 'op_not_started_1', answers: [] }),
    });
    assert.equal(res.status, 404);
    assert.equal(res.body.error.code, 'CHALLENGE_ATTEMPT_NOT_FOUND');

    // 1.4. Start attempt for student_revoked while approved
    currentAuthToken = 'student_revoked';
    res = await req(`/challenges/${challengeId}/start`, { method: 'POST' });
    assert.equal(res.status, 201);

    // Now teacher revokes membership for student_revoked
    membershipsDb.set('student_revoked:class_1', {
      _id: 'mem_revoked',
      classId: 'class_1',
      userId: 'student_revoked',
      status: 'revoked',
    });

    // Student_revoked tries to submit -> 403 FORBIDDEN_CLASS_ACCESS (revoke/submit scenario)
    res = await req(`/challenges/${challengeId}/submit`, {
      method: 'POST',
      body: JSON.stringify({ operationKey: 'op_revoked_1', answers: [] }),
    });
    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, 'FORBIDDEN_CLASS_ACCESS');
  });

  // --- Sub-test 2: Completeness Validation (100% Questions Required) ---
  await t.test('2. Completeness validation: 100% of questions must be answered', async () => {
    currentAuthToken = 'student_1';
    // Start attempt
    let res = await req(`/challenges/${challengeId}/start`, { method: 'POST' });
    assert.equal(res.status, 201);

    // Submit with partial answers (only 19/20)
    const nineteenAnswers = [];
    for (let i = 1; i <= 19; i++) {
      nineteenAnswers.push({ questionId: `q_${i}`, selectedIndex: 0 });
    }

    res = await req(`/challenges/${challengeId}/submit`, {
      method: 'POST',
      body: JSON.stringify({
        operationKey: 'op_incomplete_1',
        answers: nineteenAnswers,
      }),
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'CHALLENGE_INCOMPLETE_SUBMISSION');

    // Submit with invalid question ID
    res = await req(`/challenges/${challengeId}/submit`, {
      method: 'POST',
      body: JSON.stringify({
        operationKey: 'op_invalid_q',
        answers: [{ questionId: 'non_existent_question', selectedIndex: 0 }],
      }),
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'CHALLENGE_INVALID_QUESTION_ID');

    // Submit with out-of-bounds selectedIndex (e.g. 4 for 4-option question)
    res = await req(`/challenges/${challengeId}/submit`, {
      method: 'POST',
      body: JSON.stringify({
        operationKey: 'op_invalid_idx',
        answers: [{ questionId: 'q_1', selectedIndex: 4 }],
      }),
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'CHALLENGE_INVALID_SELECTED_INDEX');
  });

  // --- Sub-test 3: Grading 17/20 = 85.00, Sửa trước nộp tính bộ cuối ---
  await t.test('3. Grading 17/20 = 85.00, sửa trước nộp tính bộ cuối & response secrecy', async () => {
    currentAuthToken = 'student_1';

    // Student autosaves initial 10 answers with some wrong answers
    await req(`/challenges/${challengeId}/attempt`, {
      method: 'PATCH',
      body: JSON.stringify({
        revision: 1,
        answers: [
          { questionId: 'q_1', selectedIndex: 3 }, // wrong
          { questionId: 'q_2', selectedIndex: 0 }, // wrong
        ],
      }),
    });

    // Student now submits all 20 questions: exactly 17 correct and 3 wrong (e.g. q_1, q_2, q_3 wrong, q_4..q_20 correct)
    const finalTwentyAnswers = [];
    for (let i = 1; i <= 20; i++) {
      const q = twentyQuestions.find((item) => item.questionId === `q_${i}`);
      if (i <= 3) {
        // wrong answer
        finalTwentyAnswers.push({
          questionId: `q_${i}`,
          selectedIndex: (q.correctIndex + 1) % 4,
        });
      } else {
        // correct answer
        finalTwentyAnswers.push({
          questionId: `q_${i}`,
          selectedIndex: q.correctIndex,
        });
      }
    }

    const opKeyStudent1 = 'op_submit_student_1_unique';
    const res = await req(`/challenges/${challengeId}/submit`, {
      method: 'POST',
      body: JSON.stringify({
        operationKey: opKeyStudent1,
        answers: finalTwentyAnswers,
      }),
    });

    assert.equal(res.status, 200);
    assert.equal(res.body.data.status, 'submitted');
    assert.equal(res.body.data.challengeId, challengeId);
    assert.ok(res.body.data.submittedAt);
    assert.ok(res.body.data.publishAt);

    // Reward: 10 XP awarded
    assert.equal(res.body.data.reward.xpAwarded, 10);
    assert.equal(res.body.data.reward.isNewReward, true);
    assert.equal(res.body.data.reward.streakActive, true);

    // STRICT DATA SECRECY: response must NOT contain secret fields
    assert.equal(res.body.data.score, undefined, 'Must not leak score before deadline');
    assert.equal(res.body.data.rank, undefined, 'Must not leak rank before deadline');
    assert.equal(res.body.data.correctCount, undefined, 'Must not leak correctCount');
    assert.equal(res.body.data.correctIndex, undefined, 'Must not leak correctIndex');
    assert.equal(res.body.data.explanation, undefined, 'Must not leak explanation');

    // Check attempt in DB: 17/20 = 85.00
    const dbAttempt = attemptsDb.get(`${challengeId}:student_1`);
    assert.equal(dbAttempt.status, 'submitted');
    assert.equal(dbAttempt.correctCount, 17);
    assert.equal(dbAttempt.totalQuestions, 20);
    assert.equal(dbAttempt.score, 85); // 17/20 = 85.00
    assert.equal(dbAttempt.operationKey, opKeyStudent1);

    // Check XP event recorded in DB
    const userXp = xpEventsDb.filter((x) => x.userId === 'student_1');
    assert.equal(userXp.length, 1);
    assert.equal(userXp[0].amount, 10);
    assert.equal(userXp[0].eventType, 'challenge_completion');

    // Check Daily Activity recorded in DB
    const userAct = dailyActivitiesDb.filter((a) => a.userId === 'student_1');
    assert.equal(userAct.length, 1);
  });

  // --- Sub-test 4: Idempotent Replay (Submit Replay Protection) ---
  await t.test('4. Idempotent replay: delta XP = 10 then 0, same operationKey succeeds', async () => {
    currentAuthToken = 'student_1';
    const opKeyStudent1 = 'op_submit_student_1_unique';

    // Student re-submits with the same operationKey (e.g. double-click, retry after network loss)
    const replayRes = await req(`/challenges/${challengeId}/submit`, {
      method: 'POST',
      body: JSON.stringify({
        operationKey: opKeyStudent1,
        answers: [],
      }),
    });

    assert.equal(replayRes.status, 200);
    assert.equal(replayRes.body.data.status, 'submitted');
    // Delta XP = 0 on replay!
    assert.equal(replayRes.body.data.reward.xpAwarded, 0);
    assert.equal(replayRes.body.data.reward.isNewReward, false);
    assert.equal(replayRes.body.data.reward.streakActive, true);

    // Total XP in DB remains exactly 10 (not duplicated)
    const userXp = xpEventsDb.filter((x) => x.userId === 'student_1');
    assert.equal(userXp.length, 1);
    assert.equal(userXp[0].amount, 10);

    // Student re-submits with DIFFERENT operationKey -> 409 Conflict
    const conflictRes = await req(`/challenges/${challengeId}/submit`, {
      method: 'POST',
      body: JSON.stringify({
        operationKey: 'op_different_key_second_try',
        answers: [],
      }),
    });
    assert.equal(conflictRes.status, 409);
    assert.equal(conflictRes.body.error.code, 'CHALLENGE_ALREADY_SUBMITTED');
  });

  // --- Sub-test 5: save/submit & sửa đề/submit ---
  await t.test('5. save/submit and sửa đề/submit protections', async () => {
    currentAuthToken = 'student_1';

    // Student tries to autosave answers after submission -> 409
    const saveRes = await req(`/challenges/${challengeId}/attempt`, {
      method: 'PATCH',
      body: JSON.stringify({
        revision: 2,
        answers: [{ questionId: 'q_1', selectedIndex: 0 }],
      }),
    });
    assert.equal(saveRes.status, 409);
    assert.equal(saveRes.body.error.code, 'CHALLENGE_ATTEMPT_ALREADY_SUBMITTED');

    // Teacher tries to modify challenge questions -> 409
    currentAuthToken = 'teacher_1';
    const updateRes = await req(`/classes/class_1/challenges/${challengeId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        title: 'Thử thách đã sửa đổi lén',
      }),
    });
    assert.equal(updateRes.status, 409);
    assert.equal(updateRes.body.error.code, 'CHALLENGE_LOCKED_ATTEMPTS_EXIST');
  });

  // --- Sub-test 6: Deadline Clock Boundaries (deadline - 1ms, đúng hạn, deadline + 1ms) ---
  await t.test('6. Deadline boundaries: deadline - 1ms, đúng hạn, deadline + 1ms', async () => {
    // We create a specific challenge for boundary testing
    const boundaryChallengeId = '66f5e1a123456789abcdef02';
    const fixedDeadline = new Date('2026-10-04T16:59:59.999Z');
    const fixedStartAt = new Date('2026-09-28T00:00:00.000Z');

    challengesDb.set(boundaryChallengeId, {
      _id: boundaryChallengeId,
      classId: 'class_1',
      weekNumber: 40,
      year: 2026,
      title: 'Boundary Challenge',
      status: 'published',
      startAt: fixedStartAt,
      deadline: fixedDeadline,
      questions: twentyQuestions.slice(0, 2),
      totalQuestions: 2,
      version: 1,
      isLocked: true,
      firstAttemptAt: null,
      createdBy: 'teacher_1',
    });

    const challengesService = new ChallengesService(
      mockWeeklyChallengesRepo,
      mockChallengeAttemptsRepo,
      mockClassesRepo,
      mockMembershipsRepo,
      mockActivitiesRepo,
      mockXpEventsRepo,
      streakService,
      mockConnection
    );

    // Setup attempt for student_2
    await mockChallengeAttemptsRepo.create({
      challengeId: boundaryChallengeId,
      classId: 'class_1',
      userId: 'student_2',
      status: 'in_progress',
      startedAt: new Date(fixedStartAt.getTime() + 1000),
      totalQuestions: 2,
    });

    const boundaryAnswers = [
      { questionId: 'q_1', selectedIndex: 1 },
      { questionId: 'q_2', selectedIndex: 2 },
    ];

    // Case A: deadline - 1ms (Valid submission)
    const validTime = new Date(fixedDeadline.getTime() - 1);
    const validRes = await challengesService.submitChallenge(
      'student_2',
      boundaryChallengeId,
      { operationKey: 'op_boundary_minus_1ms', answers: boundaryAnswers },
      undefined,
      validTime
    );
    assert.equal(validRes.status, 'submitted');
    assert.equal(validRes.reward.xpAwarded, 10);

    // Case B: Replay of already submitted attempt even AFTER deadline -> succeeds
    const afterDeadlineTime = new Date(fixedDeadline.getTime() + 5000);
    const replayAfterDeadline = await challengesService.submitChallenge(
      'student_2',
      boundaryChallengeId,
      { operationKey: 'op_boundary_minus_1ms' },
      undefined,
      afterDeadlineTime
    );
    assert.equal(replayAfterDeadline.status, 'submitted');
    assert.equal(replayAfterDeadline.reward.xpAwarded, 0);

    // Setup another unsubmitted attempt for testing expiration
    const unsubmittedAttemptId = 'att_unsubmitted';
    const unsubmittedStudent = 'student_unsubmitted';
    usersDb.set(unsubmittedStudent, {
      _id: 'db_student_unsub',
      clerkUserId: unsubmittedStudent,
      role: 'student',
      displayName: 'Học sinh Trễ',
      status: 'active',
    });
    membershipsDb.set(`${unsubmittedStudent}:class_1`, {
      _id: 'mem_unsub',
      classId: 'class_1',
      userId: unsubmittedStudent,
      status: 'approved',
    });
    await mockChallengeAttemptsRepo.create({
      _id: unsubmittedAttemptId,
      challengeId: boundaryChallengeId,
      classId: 'class_1',
      userId: unsubmittedStudent,
      status: 'in_progress',
      startedAt: new Date(fixedStartAt.getTime() + 1000),
      totalQuestions: 2,
    });

    // Case C: Đúng thời điểm hết hạn (now === deadline) -> Rejected (BR-07: Đúng thời điểm hết hạn đã không còn nhận nộp)
    const exactlyDeadline = new Date(fixedDeadline.getTime());
    await assert.rejects(
      async () => {
        await challengesService.submitChallenge(
          unsubmittedStudent,
          boundaryChallengeId,
          { operationKey: 'op_boundary_exact', answers: boundaryAnswers },
          undefined,
          exactlyDeadline
        );
      },
      (err) => {
        assert.equal(err.status, 400);
        assert.equal(err.response?.code, 'CHALLENGE_DEADLINE_PASSED');
        return true;
      }
    );

    // Case D: Sau thời điểm hết hạn 1ms (now === deadline + 1ms) -> Rejected
    const plus1ms = new Date(fixedDeadline.getTime() + 1);
    await assert.rejects(
      async () => {
        await challengesService.submitChallenge(
          unsubmittedStudent,
          boundaryChallengeId,
          { operationKey: 'op_boundary_plus1ms', answers: boundaryAnswers },
          undefined,
          plus1ms
        );
      },
      (err) => {
        assert.equal(err.status, 400);
        assert.equal(err.response?.code, 'CHALLENGE_DEADLINE_PASSED');
        return true;
      }
    );

    // Unsubmitted attempt status remains in_progress or unsubmitted; NO score/rank/XP awarded
    const unsubmittedDoc = attemptsDb.get(`${boundaryChallengeId}:${unsubmittedStudent}`);
    assert.equal(unsubmittedDoc.status, 'in_progress');
    assert.equal(unsubmittedDoc.score, null);
    assert.equal(unsubmittedDoc.submittedAt, null);
    const unsubmittedXp = xpEventsDb.filter((x) => x.userId === unsubmittedStudent);
    assert.equal(unsubmittedXp.length, 0);
  });

  await app.close();
});
