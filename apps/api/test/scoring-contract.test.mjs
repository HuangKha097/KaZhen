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
import { calculateScore, evaluateUnitAnswer } from '../dist/practice/scoring.js';

test('P3-02 Scoring on 100-point scale, trusted feedback, unit grading & 2-decimal display (BR-01, FR-04, FR-09)', async (t) => {
  // 1. Direct Unit Tests for calculateScore and evaluateUnitAnswer
  await t.test('1. calculateScore edge cases and exact formula (17/20 = 85, 1/3 = 33.33, 2/3 = 66.67, 0/20 = 0.00)', () => {
    // 17/20 = 85.00
    const res17_20 = calculateScore(17, 20);
    assert.equal(res17_20.score, 85);
    assert.equal(res17_20.scoreFormatted, '85.00');
    assert.equal(res17_20.rawScore, 85);
    assert.equal(res17_20.correctUnits, 17);
    assert.equal(res17_20.totalUnits, 20);
    assert.equal(res17_20.incorrectUnits, 3);

    // 20/20 = 100.00
    const res20_20 = calculateScore(20, 20);
    assert.equal(res20_20.score, 100);
    assert.equal(res20_20.scoreFormatted, '100.00');

    // 0/20 = 0.00
    const res0_20 = calculateScore(0, 20);
    assert.equal(res0_20.score, 0);
    assert.equal(res0_20.scoreFormatted, '0.00');

    // 1/3 = 33.33 (display 2 decimal places, raw unrounded for ranking)
    const res1_3 = calculateScore(1, 3);
    assert.equal(res1_3.score, 33.33);
    assert.equal(res1_3.scoreFormatted, '33.33');
    assert.equal(res1_3.rawScore, 33.333333333333336);

    // 2/3 = 66.67
    const res2_3 = calculateScore(2, 3);
    assert.equal(res2_3.score, 66.67);
    assert.equal(res2_3.scoreFormatted, '66.67');

    // 0 total units
    const res0_0 = calculateScore(0, 0);
    assert.equal(res0_0.score, 0);
    assert.equal(res0_0.scoreFormatted, '0.00');
    assert.equal(res0_0.rawScore, 0);
  });

  await t.test('2. evaluateUnitAnswer normalization and no partial credit (sai = 0)', () => {
    assert.equal(evaluateUnitAnswer('  Xin Chào ', 'xin chào'), true);
    assert.equal(evaluateUnitAnswer('Tạm biệt', 'xin chào'), false);
    assert.equal(evaluateUnitAnswer('Xin', 'xin chào'), false); // no partial match
    assert.equal(evaluateUnitAnswer('', 'xin chào'), false);
    assert.equal(evaluateUnitAnswer(null, 'xin chào'), false);
  });

  // 2. Set up In-Memory Repositories for 20-unit activity
  const attemptsDb = new Map();
  const answersDb = new Map();
  const activitiesDb = new Map();
  const lessonVersionsDb = new Map();
  const lessonsDb = new Map();
  const classesDb = new Map();
  const membershipsDb = new Map();
  const usersDb = new Map();

  let attemptIdCounter = 1;
  let answerIdCounter = 1;

  usersDb.set('student_scoring_1', {
    _id: 'db_student_scoring_1',
    clerkUserId: 'student_scoring_1',
    role: 'student',
    displayName: 'Học sinh Thi Thử',
    locale: 'vi',
    status: 'active',
  });

  // Create 20 units: q1..q20
  const twentyUnits = Array.from({ length: 20 }, (_, i) => {
    const num = i + 1;
    return {
      id: `q${num}`,
      prompt: `Câu hỏi số ${num}?`,
      pinyin: `câu ${num}`,
      translation: `Question ${num}`,
      options: [`Đáp án đúng ${num}`, `Sai A ${num}`, `Sai B ${num}`],
      correctAnswer: `Đáp án đúng ${num}`,
      explanation: `Giải thích chi tiết cho câu hỏi ${num}.`,
      requiresAudio: false,
    };
  });

  const lessonId = '670000000000000000000001';
  const versionId = '670000000000000000000002';
  const activityId = '670000000000000000000003';

  lessonsDb.set(lessonId, {
    _id: lessonId,
    teacherId: 'teacher_1',
    title: 'Bài kiểm tra 20 câu',
    slug: 'bai-kiem-tra-20-cau',
    description: 'Kiểm tra chấm điểm thang 100',
    scope: 'public',
    classId: null,
    status: 'published',
    currentVersion: 1,
    publishedVersion: 1,
  });

  lessonVersionsDb.set(versionId, {
    _id: versionId,
    lessonId,
    version: 1,
    status: 'published',
    title: 'Bài kiểm tra 20 câu',
    description: '',
    visibility: 'public',
    allowedClassIds: [],
    content: {},
    publishedAt: new Date(),
  });

  activitiesDb.set(activityId, {
    _id: activityId,
    lessonVersionId: versionId,
    type: 'quiz',
    title: 'Bài trắc nghiệm 20 câu',
    instructions: 'Chọn đáp án đúng',
    order: 0,
    units: twentyUnits,
  });

  const mockPracticeAttemptsRepository = {
    async create(data) {
      const hex = (attemptIdCounter++).toString(16).padStart(24, '0');
      const record = {
        _id: hex,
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
      attemptsDb.set(hex, record);
      return record;
    },
    async findById(id) {
      return attemptsDb.get(id) || null;
    },
    async findByCreationKey(userId, creationKey) {
      for (const a of attemptsDb.values()) {
        if (a.userId === userId && a.creationKey === creationKey) return a;
      }
      return null;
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
      const hex = (answerIdCounter++).toString(16).padStart(24, '0');
      const record = {
        _id: hex,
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
      answersDb.set(hex, record);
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

  const mockClassesRepository = { async findById() { return null; } };
  const mockMembershipsRepository = { async findByUserAndClass() { return null; } };
  const mockUsersRepository = { async findByClerkUserId(id) { return usersDb.get(id) || null; } };
  const mockClassesService = new ClassesService(
    mockClassesRepository,
    mockMembershipsRepository,
    mockUsersRepository
  );

  const practiceService = new PracticeService(
    mockPracticeAttemptsRepository,
    mockPracticeAnswersRepository,
    mockActivitiesRepository,
    mockLessonVersionsRepository,
    mockLessonsRepository,
    mockClassesService
  );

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

  class TestScoringModule {}
  Module({
    controllers: [PracticeAttemptsController],
    providers: [
      { provide: PracticeService, useValue: practiceService },
      { provide: UsersRepository, useValue: mockUsersRepository },
      RolesGuard,
    ],
  })(TestScoringModule);

  const app = await NestFactory.create(TestScoringModule, { logger: false });
  configureHttpContract(app);
  await app.init();
  const server = app.getHttpServer();
  await new Promise((resolve) => server.listen(0, resolve));
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}/api/v1`;

  async function apiRequest(path, options = {}) {
    const url = `${baseUrl}${path}`;
    const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
    if (options.user) {
      headers['authorization'] = `Bearer ${options.user}`;
    }
    const res = await fetch(url, {
      method: options.method || 'GET',
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
    const text = await res.text();
    let body = null;
    try { body = JSON.parse(text); } catch {}
    return { status: res.status, headers: res.headers, body };
  }

  t.after(async () => {
    await app.close();
  });

  let testAttemptId = '';

  // 3. Start attempt on 20-unit activity
  await t.test('3. Start attempt: initial score is null and progress is empty', async () => {
    const res = await apiRequest('/practice-attempts', {
      method: 'POST',
      user: 'student_scoring_1',
      body: { activityId, operationKey: 'op_start_20_units' },
    });
    assert.equal(res.status, 201);
    testAttemptId = res.body.data.id;
    assert.equal(res.body.data.score, null);
    assert.equal(res.body.data.scoreFormatted, null);
  });

  // 4. Submit first unit correctly -> scoreUnits = 1, score = 5.00 (1/20 = 5%)
  await t.test('4. Correct answer gives scoreUnits=1, trusted feedback and 2 decimal display (5.00)', async () => {
    const res = await apiRequest(`/practice-attempts/${testAttemptId}/answers`, {
      method: 'POST',
      user: 'student_scoring_1',
      body: {
        unitId: 'q1',
        answer: 'Đáp án đúng 1',
        operationKey: 'op_ans_q1',
      },
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.data.unitId, 'q1');
    assert.equal(res.body.data.isCorrect, true);
    assert.equal(res.body.data.scoreUnits, 1);
    assert.equal(res.body.data.isFirstAnswer, true);

    // Feedback from trusted answer
    assert.equal(res.body.data.correctAnswer, 'Đáp án đúng 1');
    assert.equal(res.body.data.explanation, 'Giải thích chi tiết cho câu hỏi 1.');
    assert.deepEqual(res.body.data.feedback, {
      isCorrect: true,
      correctAnswer: 'Đáp án đúng 1',
      explanation: 'Giải thích chi tiết cho câu hỏi 1.',
      submittedAnswer: 'Đáp án đúng 1',
    });

    // Score on 100-point scale: 1/20 = 5.00
    assert.equal(res.body.data.score, 5);
    assert.equal(res.body.data.scoreFormatted, '5.00');
    assert.equal(res.body.data.rawScore, 5);
    assert.equal(res.body.data.progress.correctUnits, 1);
    assert.equal(res.body.data.progress.totalUnits, 20);
    assert.equal(res.body.data.progress.answeredUnits, 1);
    assert.equal(res.body.data.progress.isComplete, false);
  });

  // 5. Submit second unit incorrectly -> sai = 0, no partial credit, score remains 5.00 (1/20)
  await t.test('5. Incorrect answer gives scoreUnits=0 (no partial points), score remains 5.00 (1/20)', async () => {
    const res = await apiRequest(`/practice-attempts/${testAttemptId}/answers`, {
      method: 'POST',
      user: 'student_scoring_1',
      body: {
        unitId: 'q2',
        answer: 'Sai A 2',
        operationKey: 'op_ans_q2',
      },
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.data.unitId, 'q2');
    assert.equal(res.body.data.isCorrect, false);
    assert.equal(res.body.data.scoreUnits, 0); // sai = 0, không partial!
    assert.equal(res.body.data.isFirstAnswer, true);

    // Trusted feedback shows correct answer and explanation
    assert.equal(res.body.data.correctAnswer, 'Đáp án đúng 2');
    assert.equal(res.body.data.explanation, 'Giải thích chi tiết cho câu hỏi 2.');
    assert.equal(res.body.data.feedback.isCorrect, false);

    // Score remains 5.00 (1/20 correct)
    assert.equal(res.body.data.score, 5);
    assert.equal(res.body.data.scoreFormatted, '5.00');
    assert.equal(res.body.data.progress.correctUnits, 1);
    assert.equal(res.body.data.progress.incorrectUnits, 1);
    assert.equal(res.body.data.progress.answeredUnits, 2);
  });

  // 6. Sửa sau feedback không đổi điểm (BR-01): Student re-submits a wrong answer on q1
  await t.test('6. Sửa sau feedback không đổi điểm: Re-submitting q1 with wrong answer does NOT decrease score', async () => {
    const res = await apiRequest(`/practice-attempts/${testAttemptId}/answers`, {
      method: 'POST',
      user: 'student_scoring_1',
      body: {
        unitId: 'q1',
        answer: 'Sai A 1', // wrong retry
        operationKey: 'op_ans_q1_retry_wrong',
      },
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.data.unitId, 'q1');
    assert.equal(res.body.data.firstAnswer, 'Đáp án đúng 1'); // locked first answer
    assert.equal(res.body.data.isCorrect, true); // locked for scoring
    assert.equal(res.body.data.scoreUnits, 1);
    assert.equal(res.body.data.isFirstAnswer, false);

    // Learning feedback tells student their retry attempt was wrong
    assert.equal(res.body.data.feedback.isCorrect, false);
    assert.equal(res.body.data.feedback.submittedAnswer, 'Sai A 1');

    // Score remains 5.00!
    assert.equal(res.body.data.score, 5);
    assert.equal(res.body.data.scoreFormatted, '5.00');
    assert.equal(res.body.data.progress.correctUnits, 1);
  });

  // 7. Sửa sau feedback không đổi điểm (BR-01): Student re-submits a correct answer on q2 (which was first answered wrong)
  await t.test('7. Sửa sau feedback không đổi điểm: Re-submitting q2 with correct answer does NOT increase score', async () => {
    const res = await apiRequest(`/practice-attempts/${testAttemptId}/answers`, {
      method: 'POST',
      user: 'student_scoring_1',
      body: {
        unitId: 'q2',
        answer: 'Đáp án đúng 2', // correct retry
        operationKey: 'op_ans_q2_retry_correct',
      },
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.data.unitId, 'q2');
    assert.equal(res.body.data.firstAnswer, 'Sai A 2'); // locked first answer
    assert.equal(res.body.data.isCorrect, false); // locked for scoring
    assert.equal(res.body.data.scoreUnits, 0);
    assert.equal(res.body.data.isFirstAnswer, false);

    // Learning feedback encourages student that retry is now correct
    assert.equal(res.body.data.feedback.isCorrect, true);
    assert.equal(res.body.data.feedback.submittedAnswer, 'Đáp án đúng 2');

    // Score remains 5.00! Does NOT increase
    assert.equal(res.body.data.score, 5);
    assert.equal(res.body.data.scoreFormatted, '5.00');
    assert.equal(res.body.data.progress.correctUnits, 1);
  });

  // 8. BR-01 Canonical Example: Complete remaining 18 units with 16 correct and 2 incorrect -> Total 17/20 = 85
  await t.test('8. Complete 20 units with exactly 17 correct -> score = 85 (85/100, scoreFormatted = "85.00")', async () => {
    // We currently have:
    // q1: correct (1)
    // q2: incorrect (0)
    // We answer:
    // q3..q18 (16 units): correct
    // q19..q20 (2 units): incorrect
    // Total correct = 1 + 16 = 17. Total units = 20. Score = 100 * 17 / 20 = 85.

    for (let i = 3; i <= 18; i++) {
      const res = await apiRequest(`/practice-attempts/${testAttemptId}/answers`, {
        method: 'POST',
        user: 'student_scoring_1',
        body: {
          unitId: `q${i}`,
          answer: `Đáp án đúng ${i}`,
          operationKey: `op_ans_q${i}`,
        },
      });
      assert.equal(res.status, 201);
      assert.equal(res.body.data.isCorrect, true);
    }

    for (let i = 19; i <= 20; i++) {
      const res = await apiRequest(`/practice-attempts/${testAttemptId}/answers`, {
        method: 'POST',
        user: 'student_scoring_1',
        body: {
          unitId: `q${i}`,
          answer: `Sai B ${i}`,
          operationKey: `op_ans_q${i}`,
        },
      });
      assert.equal(res.status, 201);
      assert.equal(res.body.data.isCorrect, false);
    }

    // Now reload attempt to verify complete progress and score
    const reload = await apiRequest(`/practice-attempts/${testAttemptId}`, {
      user: 'student_scoring_1',
    });
    assert.equal(reload.status, 200);

    // Verify 17/20 = 85
    assert.equal(reload.body.data.progress.totalUnits, 20);
    assert.equal(reload.body.data.progress.answeredUnits, 20);
    assert.equal(reload.body.data.progress.correctUnits, 17);
    assert.equal(reload.body.data.progress.incorrectUnits, 3);
    assert.equal(reload.body.data.progress.isComplete, true);
    assert.equal(reload.body.data.progress.score, 85);
    assert.equal(reload.body.data.progress.scoreFormatted, '85.00');
    assert.equal(reload.body.data.progress.rawScore, 85);

    // Attempt document has persisted score 85 and 2 decimal formatting
    assert.equal(reload.body.data.attempt.score, 85);
    assert.equal(reload.body.data.attempt.scoreFormatted, '85.00');

    // All units have feedback enabled because all are answered
    for (const u of reload.body.data.activity.units) {
      assert.equal(u.answered, true);
      assert.ok(u.correctAnswer);
      assert.ok(u.explanation);
    }
  });

  // 9. Non-integer score calculation: 1 out of 3 units = 33.33, 2 decimal display
  await t.test('9. Non-integer ratio (1/3) displays 2 decimal places (33.33) and preserves rawScore', async () => {
    // Create 3-unit activity
    const threeUnitsActId = '670000000000000000000010';
    activitiesDb.set(threeUnitsActId, {
      _id: threeUnitsActId,
      lessonVersionId: versionId,
      type: 'quiz',
      title: '3-Unit Quiz',
      units: [
        { id: 'u1', prompt: 'U1', correctAnswer: 'A', explanation: 'Exp1' },
        { id: 'u2', prompt: 'U2', correctAnswer: 'B', explanation: 'Exp2' },
        { id: 'u3', prompt: 'U3', correctAnswer: 'C', explanation: 'Exp3' },
      ],
    });

    const startRes = await apiRequest('/practice-attempts', {
      method: 'POST',
      user: 'student_scoring_1',
      body: { activityId: threeUnitsActId, operationKey: 'op_start_3_units' },
    });
    assert.equal(startRes.status, 201);
    const threeAttemptId = startRes.body.data.id;

    // Answer u1 correctly
    const a1 = await apiRequest(`/practice-attempts/${threeAttemptId}/answers`, {
      method: 'POST',
      user: 'student_scoring_1',
      body: { unitId: 'u1', answer: 'A', operationKey: 'op_ans_3u_1' },
    });
    assert.equal(a1.status, 201);
    assert.equal(a1.body.data.score, 33.33);
    assert.equal(a1.body.data.scoreFormatted, '33.33');
    assert.equal(a1.body.data.rawScore, 33.333333333333336);

    // Answer u2 incorrectly
    const a2 = await apiRequest(`/practice-attempts/${threeAttemptId}/answers`, {
      method: 'POST',
      user: 'student_scoring_1',
      body: { unitId: 'u2', answer: 'WRONG', operationKey: 'op_ans_3u_2' },
    });
    assert.equal(a2.status, 201);
    assert.equal(a2.body.data.score, 33.33);
    assert.equal(a2.body.data.scoreFormatted, '33.33');

    // Answer u3 incorrectly
    const a3 = await apiRequest(`/practice-attempts/${threeAttemptId}/answers`, {
      method: 'POST',
      user: 'student_scoring_1',
      body: { unitId: 'u3', answer: 'WRONG', operationKey: 'op_ans_3u_3' },
    });
    assert.equal(a3.status, 201);
    assert.equal(a3.body.data.score, 33.33);
    assert.equal(a3.body.data.scoreFormatted, '33.33');
    assert.equal(a3.body.data.progress.isComplete, true);

    const reloadThree = await apiRequest(`/practice-attempts/${threeAttemptId}`, {
      user: 'student_scoring_1',
    });
    assert.equal(reloadThree.body.data.attempt.score, 33.33);
    assert.equal(reloadThree.body.data.attempt.scoreFormatted, '33.33');
    assert.equal(reloadThree.body.data.progress.score, 33.33);
    assert.equal(reloadThree.body.data.progress.scoreFormatted, '33.33');
    assert.equal(reloadThree.body.data.progress.rawScore, 33.333333333333336);
  });
});
