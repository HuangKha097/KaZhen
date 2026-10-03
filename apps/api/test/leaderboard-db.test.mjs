import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomBytes } from 'node:crypto';
import mongoose, { Types } from 'mongoose';
import { WeeklyChallengeSchema } from '../dist/challenges/schemas/weekly-challenge.schema.js';
import { ChallengeAttemptSchema } from '../dist/challenges/schemas/challenge-attempt.schema.js';
import { LearningClassSchema } from '../dist/classes/schemas/class.schema.js';
import { ClassMembershipSchema } from '../dist/classes/schemas/membership.schema.js';
import { UserSchema } from '../dist/users/schemas/user.schema.js';
import { XpEventSchema } from '../dist/progress/schemas/xp-event.schema.js';
import { DailyActivitySchema } from '../dist/progress/schemas/daily-activity.schema.js';
import { WeeklyChallengesRepository } from '../dist/challenges/weekly-challenges.repository.js';
import { ChallengeAttemptsRepository } from '../dist/challenges/challenge-attempts.repository.js';
import { ClassesRepository } from '../dist/classes/classes.repository.js';
import { MembershipsRepository } from '../dist/classes/memberships.repository.js';
import { UsersRepository } from '../dist/users/users.repository.js';
import { XpEventsRepository } from '../dist/progress/xp-events.repository.js';
import { DailyActivitiesRepository } from '../dist/progress/daily-activities.repository.js';
import { StreakService } from '../dist/progress/streak.service.js';
import { ChallengesService } from '../dist/challenges/challenges.service.js';
import { assertFixtureDatabase } from '../dist/database/database-config.js';

test('V2-P2-01 Live Atlas: leaderboard calculation, 1-1-3 ranking, dynamic membership & pagination', { timeout: 90000 }, async () => {
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing production fixture');
  process.loadEnvFile(new URL('../.env', import.meta.url));
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing production fixture');

  const dbName = `kazhen_test_v2p201_${Date.now().toString(36)}_${randomBytes(3).toString('hex')}`;
  assert.notEqual(dbName, process.env.MONGODB_DB_NAME);
  assertFixtureDatabase(dbName, { NODE_ENV: 'test', ENABLE_DB_FIXTURES: 'true' });

  const connection = await mongoose.createConnection(process.env.MONGODB_URI, {
    dbName,
    autoCreate: false,
    autoIndex: false,
    serverSelectionTimeoutMS: 15000,
  }).asPromise();

  let owned = false;
  try {
    assert.equal(connection.name, dbName);
    assert.deepEqual(await connection.db.listCollections().toArray(), []);
    owned = true;

    const Class = connection.model('LearningClass', LearningClassSchema);
    const Membership = connection.model('ClassMembership', ClassMembershipSchema);
    const Challenge = connection.model('WeeklyChallenge', WeeklyChallengeSchema);
    const Attempt = connection.model('ChallengeAttempt', ChallengeAttemptSchema);
    const User = connection.model('User', UserSchema);
    const Xp = connection.model('XpEvent', XpEventSchema);
    const Activity = connection.model('DailyActivity', DailyActivitySchema);

    for (const model of [Class, Membership, Challenge, Attempt, User, Xp, Activity]) {
      await model.createCollection();
      await model.createIndexes();
    }

    // 1. Seed Teacher and Class
    const classId = new Types.ObjectId();
    const teacherId = 'teacher_db_atlas';
    await User.create({
      clerkUserId: teacherId,
      role: 'teacher',
      displayName: 'Cô Giáo Atlas',
      status: 'active',
      locale: 'vi',
      lastEventTimestamp: Date.now(),
    });

    await Class.create({
      _id: classId,
      teacherId,
      name: 'Lớp Atlas Thi Đua V2',
      code: 'V2P201',
      status: 'active',
    });

    // 2. Seed Challenge Questions & Challenge
    const questions = [
      {
        questionId: 'q_db_1',
        prompt: 'Nghĩa của từ "学习" là gì?',
        options: ['Học tập', 'Nghỉ ngơi', 'Làm việc'],
        correctIndex: 0,
        explanation: '学习 (xuéxí) nghĩa là học tập.',
      },
      {
        questionId: 'q_db_2',
        prompt: 'Nghĩa của từ "老师" là gì?',
        options: ['Học sinh', 'Thầy cô giáo', 'Bạn bè'],
        correctIndex: 1,
        explanation: '老师 (lǎoshī) nghĩa là thầy cô giáo.',
      },
    ];

    const startAt = new Date('2026-09-28T00:00:00.000Z');
    const deadline = new Date('2026-10-04T16:59:59.999Z');

    const challenge = await Challenge.create({
      classId,
      weekNumber: 40,
      year: 2026,
      title: 'Thử thách tuần 40 trên Atlas',
      status: 'published',
      startAt,
      deadline,
      questions,
      version: 1,
      isLocked: true,
      firstAttemptAt: startAt,
      createdBy: teacherId,
    });
    const challengeId = challenge._id.toString();

    // 3. Seed Students and Memberships
    const students = [
      { id: 'student_db_a', name: 'Nguyễn Văn A', score: 100, duration: 50 },
      { id: 'student_db_b', name: 'Trần Thị B', score: 100, duration: 50 }, // Tied with A for rank 1
      { id: 'student_db_c', name: 'Lê Văn C', score: 80, duration: 40 },    // Lower score -> Rank 4 when revoked is present
      { id: 'student_db_revoked', name: 'Học sinh Bị Thu Hồi', score: 90, duration: 30 }, // Rank 3
    ];

    for (const s of students) {
      await User.create({
        clerkUserId: s.id,
        role: 'student',
        displayName: s.name,
        status: 'active',
        locale: 'vi',
        lastEventTimestamp: Date.now(),
      });

      await Membership.create({
        classId: classId.toString(),
        userId: s.id,
        status: 'approved',
      });

      await Attempt.create({
        challengeId,
        classId: classId.toString(),
        userId: s.id,
        status: 'submitted',
        startedAt: startAt,
        submittedAt: new Date(startAt.getTime() + s.duration * 1000),
        durationSeconds: s.duration,
        score: s.score,
        correctCount: s.score === 100 ? 2 : s.score === 90 ? 1 : 1,
        totalQuestions: 2,
        revision: 1,
        answers: [
          { questionId: 'q_db_1', selectedIndex: 0, updatedAt: startAt },
          { questionId: 'q_db_2', selectedIndex: s.score === 100 ? 1 : 0, updatedAt: startAt },
        ],
        operationKey: `op_${s.id}`,
      });
    }

    // 4. Initialize Repositories and Service
    const weeklyRepo = new WeeklyChallengesRepository(Challenge);
    const attemptRepo = new ChallengeAttemptsRepository(Attempt);
    const classRepo = new ClassesRepository(Class);
    const membershipRepo = new MembershipsRepository(Membership);
    const usersRepo = new UsersRepository(User);
    const xpRepo = new XpEventsRepository(Xp);
    const dailyRepo = new DailyActivitiesRepository(Activity);
    const streakService = new StreakService(dailyRepo, { findByUser: async () => [] }, xpRepo);

    const service = new ChallengesService(
      weeklyRepo,
      attemptRepo,
      classRepo,
      membershipRepo,
      { getPracticePrompts: async () => [] },
      xpRepo,
      streakService,
      connection,
      usersRepo
    );

    // --- Verification 1: Secrecy before deadline ---
    const beforeDeadline = new Date('2026-10-01T00:00:00.000Z');
    const secretLb = await service.getLeaderboard('student_db_a', challengeId, undefined, beforeDeadline);
    assert.equal(secretLb.status, 'pending_deadline');
    assert.equal(secretLb.isPublished, false);
    assert.equal(secretLb.totalSubmissions, 0);
    assert.deepEqual(secretLb.items, []);
    assert.equal(secretLb.myResult, null);
    assert.equal(secretLb.questions, undefined);

    // --- Verification 2: Standard Competition Ranking after deadline (1, 1, 3, 4) ---
    const afterDeadline = new Date('2026-10-05T00:00:00.000Z');
    const publishedLb = await service.getLeaderboard('student_db_a', challengeId, undefined, afterDeadline);
    assert.equal(publishedLb.status, 'published');
    assert.equal(publishedLb.isPublished, true);
    assert.equal(publishedLb.totalSubmissions, 4);

    // Standard Competition Ranking 1, 1, 3, 4
    assert.equal(publishedLb.items[0].rank, 1);
    assert.equal(publishedLb.items[0].score, 100);
    assert.equal(publishedLb.items[0].durationSeconds, 50);

    assert.equal(publishedLb.items[1].rank, 1);
    assert.equal(publishedLb.items[1].score, 100);
    assert.equal(publishedLb.items[1].durationSeconds, 50);

    assert.equal(publishedLb.items[2].rank, 3);
    assert.equal(publishedLb.items[2].score, 90);

    assert.equal(publishedLb.items[3].rank, 4);
    assert.equal(publishedLb.items[3].score, 80);

    // Check display names resolved from Atlas User collection
    assert.equal(publishedLb.items[0].displayName, 'Nguyễn Văn A');
    assert.equal(publishedLb.items[1].displayName, 'Trần Thị B');

    // Check myResult for student_db_a
    assert.ok(publishedLb.myResult);
    assert.equal(publishedLb.myResult.rank, 1);
    assert.equal(publishedLb.myResult.score, 100);
    assert.equal(publishedLb.myResult.answers.length, 2);
    assert.equal(publishedLb.myResult.answers[0].isCorrect, true);
    assert.equal(publishedLb.myResult.answers[1].isCorrect, true);

    // Questions disclosed after deadline
    assert.ok(publishedLb.questions);
    assert.equal(publishedLb.questions.length, 2);
    assert.equal(publishedLb.questions[0].correctIndex, 0);

    // --- Verification 3: Pagination over tied group ---
    const page1 = await service.getLeaderboard('student_db_a', challengeId, { page: 1, limit: 1 }, afterDeadline);
    assert.equal(page1.items.length, 1);
    assert.equal(page1.items[0].rank, 1);
    assert.equal(page1.items[0].displayName, 'Nguyễn Văn A');

    const page2 = await service.getLeaderboard('student_db_a', challengeId, { page: 2, limit: 1 }, afterDeadline);
    assert.equal(page2.items.length, 1);
    assert.equal(page2.items[0].rank, 1);
    assert.equal(page2.items[0].displayName, 'Trần Thị B');

    // --- Verification 4: Dynamic membership update on live Atlas ---
    await Membership.updateOne(
      { classId: classId.toString(), userId: 'student_db_revoked' },
      { $set: { status: 'revoked' } }
    );

    const dynamicLb = await service.getLeaderboard('student_db_a', challengeId, undefined, afterDeadline);
    assert.equal(dynamicLb.totalSubmissions, 3);
    // Student Revoked must not appear
    assert.equal(dynamicLb.items.find((it) => it.displayName === 'Học sinh Bị Thu Hồi'), undefined);
    // Student C now has rank 3!
    const studentC = dynamicLb.items.find((it) => it.displayName === 'Lê Văn C');
    assert.ok(studentC);
    assert.equal(studentC.rank, 3);
  } finally {
    if (owned) {
      await connection.dropDatabase();
    }
    await connection.close();
  }
});
