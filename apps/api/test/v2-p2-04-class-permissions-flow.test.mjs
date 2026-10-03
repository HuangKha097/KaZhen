import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomBytes, randomUUID } from 'node:crypto';
import mongoose, { Types } from 'mongoose';
import { WeeklyChallengeSchema } from '../dist/challenges/schemas/weekly-challenge.schema.js';
import { ChallengeAttemptSchema } from '../dist/challenges/schemas/challenge-attempt.schema.js';
import { LearningClassSchema } from '../dist/classes/schemas/class.schema.js';
import { ClassMembershipSchema } from '../dist/classes/schemas/membership.schema.js';
import { UserSchema } from '../dist/users/schemas/user.schema.js';
import { XpEventSchema } from '../dist/progress/schemas/xp-event.schema.js';
import { DailyActivitySchema } from '../dist/progress/schemas/daily-activity.schema.js';
import { StreakProtectionSchema } from '../dist/progress/schemas/streak-protection.schema.js';
import { ActivitySchema } from '../dist/lessons/schemas/activity.schema.js';
import { WeeklyChallengesRepository } from '../dist/challenges/weekly-challenges.repository.js';
import { ChallengeAttemptsRepository } from '../dist/challenges/challenge-attempts.repository.js';
import { ClassesRepository } from '../dist/classes/classes.repository.js';
import { MembershipsRepository } from '../dist/classes/memberships.repository.js';
import { UsersRepository } from '../dist/users/users.repository.js';
import { ActivitiesRepository } from '../dist/lessons/activities.repository.js';
import { XpEventsRepository } from '../dist/progress/xp-events.repository.js';
import { DailyActivitiesRepository } from '../dist/progress/daily-activities.repository.js';
import { StreakProtectionsRepository } from '../dist/progress/streak-protections.repository.js';
import { StreakService } from '../dist/progress/streak.service.js';
import { ChallengesService } from '../dist/challenges/challenges.service.js';
import { assertFixtureDatabase } from '../dist/database/database-config.js';
import { getVietnamIsoWeekAndYear, getVietnamWeekDateRange } from '../dist/progress/vietnam-time.js';

function checkHttpError(err, expectedStatus, expectedCode) {
  const status = typeof err?.getStatus === 'function' ? err.getStatus() : err?.status;
  const res = typeof err?.getResponse === 'function' ? err.getResponse() : err?.response;
  const code = typeof res === 'object' && res ? res.code : res;
  assert.equal(status, expectedStatus, `Expected status ${expectedStatus} but got ${status}: ${err?.message}`);
  if (expectedCode) {
    assert.equal(code, expectedCode, `Expected code ${expectedCode} but got ${code}`);
  }
  return true;
}

test('V2-P2-04 Live Atlas: End-to-end class lifecycle, authoring to publication, immutability, role & membership revocations', { timeout: 120000 }, async () => {
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing production fixture');
  process.loadEnvFile(new URL('../.env', import.meta.url));
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing production fixture');

  const dbName = `kazhen_test_v2p204_${Date.now().toString(36)}_${randomBytes(3).toString('hex')}`;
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

    // 1. Setup Models & Indexes
    const Class = connection.model('LearningClass', LearningClassSchema);
    const Membership = connection.model('ClassMembership', ClassMembershipSchema);
    const Challenge = connection.model('WeeklyChallenge', WeeklyChallengeSchema);
    const Attempt = connection.model('ChallengeAttempt', ChallengeAttemptSchema);
    const User = connection.model('User', UserSchema);
    const Xp = connection.model('XpEvent', XpEventSchema);
    const Activity = connection.model('DailyActivity', DailyActivitySchema);
    const StreakProtection = connection.model('StreakProtection', StreakProtectionSchema);
    const LessonActivity = connection.model('Activity', ActivitySchema);

    for (const model of [Class, Membership, Challenge, Attempt, User, Xp, Activity, StreakProtection, LessonActivity]) {
      await model.createCollection();
      await model.createIndexes();
    }

    // 2. Setup Services
    const challengeRepo = new WeeklyChallengesRepository(Challenge);
    const attemptRepo = new ChallengeAttemptsRepository(Attempt);
    const classRepo = new ClassesRepository(Class);
    const membershipRepo = new MembershipsRepository(Membership);
    const userRepo = new UsersRepository(User);
    const activityRepo = new ActivitiesRepository(LessonActivity);
    const xpRepo = new XpEventsRepository(Xp);
    const dailyRepo = new DailyActivitiesRepository(Activity);
    const streakProtectionRepo = new StreakProtectionsRepository(StreakProtection);
    const streakService = new StreakService(dailyRepo, streakProtectionRepo);

    const challengesService = new ChallengesService(
      challengeRepo,
      attemptRepo,
      classRepo,
      membershipRepo,
      activityRepo,
      xpRepo,
      streakService,
      connection,
      userRepo,
    );

    // 3. Fixture Accounts
    const teacherOwnerId = 'teacher_owner_01';
    const teacherOtherId = 'teacher_other_02';
    const studentAppr1Id = 'student_appr_01';
    const studentAppr2Id = 'student_appr_02';
    const studentAppr3Id = 'student_appr_03';
    const studentRevMidId = 'student_rev_mid';
    const studentRevPostId = 'student_rev_post';
    const studentPendingId = 'student_pending';
    const studentRejectedId = 'student_rejected';
    const studentOutsideId = 'student_outside';

    const usersToCreate = [
      { clerkUserId: teacherOwnerId, role: 'teacher', displayName: 'Thầy Hoàng Chủ Nhiệm' },
      { clerkUserId: teacherOtherId, role: 'teacher', displayName: 'Cô Mai Bộ Môn' },
      { clerkUserId: studentAppr1Id, role: 'student', displayName: 'Nguyễn Văn An' },
      { clerkUserId: studentAppr2Id, role: 'student', displayName: 'Trần Thị Bình' },
      { clerkUserId: studentAppr3Id, role: 'student', displayName: 'Lê Văn Cường' },
      { clerkUserId: studentRevMidId, role: 'student', displayName: 'Phạm Đang Thi' },
      { clerkUserId: studentRevPostId, role: 'student', displayName: 'Hoàng Đã Nộp' },
      { clerkUserId: studentPendingId, role: 'student', displayName: 'Vũ Chờ Duyệt' },
      { clerkUserId: studentRejectedId, role: 'student', displayName: 'Đỗ Bị Từ Chối' },
      { clerkUserId: studentOutsideId, role: 'student', displayName: 'Bùi Ngoài Lớp' },
    ];

    for (const u of usersToCreate) {
      await User.create({
        clerkUserId: u.clerkUserId,
        role: u.role,
        displayName: u.displayName,
        status: 'active',
        locale: 'vi',
        lastEventTimestamp: Date.now(),
      });
    }

    // 4. Create Class
    const classId = new Types.ObjectId();
    await Class.create({
      _id: classId,
      teacherId: teacherOwnerId,
      name: 'Lớp Tiếng Trung Nâng Cao V2',
      code: 'ZHADV2',
      status: 'active',
    });

    // 5. Create Memberships
    await Membership.create([
      { classId, userId: studentAppr1Id, status: 'approved' },
      { classId, userId: studentAppr2Id, status: 'approved' },
      { classId, userId: studentAppr3Id, status: 'approved' },
      { classId, userId: studentRevMidId, status: 'approved' },
      { classId, userId: studentRevPostId, status: 'approved' },
      { classId, userId: studentPendingId, status: 'pending' },
      { classId, userId: studentRejectedId, status: 'rejected' },
    ]);

    // Current Vietnam week
    const now = new Date();
    const { year: currentYear, weekNumber: currentWeek } = getVietnamIsoWeekAndYear(now);

    const questions = [
      {
        questionId: 'q1',
        prompt: 'Từ "汉语" có nghĩa là gì?',
        options: ['Tiếng Hán / Tiếng Trung', 'Tiếng Anh', 'Tiếng Pháp', 'Tiếng Nhật'],
        correctIndex: 0,
        explanation: '汉语 (Hànyǔ) nghĩa là Tiếng Hán.',
      },
      {
        questionId: 'q2',
        prompt: 'Từ "老师" có nghĩa là gì?',
        options: ['Học sinh', 'Thầy cô giáo', 'Bác sĩ', 'Kỹ sư'],
        correctIndex: 1,
        explanation: '老师 (lǎoshī) nghĩa là thầy cô giáo.',
      },
      {
        questionId: 'q3',
        prompt: 'Chọn âm đọc đúng của "谢谢":',
        options: ['zàijiàn', 'nǐ hǎo', 'xièxie', 'duìbuqǐ'],
        correctIndex: 2,
        explanation: '谢谢 có pinyin là xièxie (cảm ơn).',
      },
      {
        questionId: 'q4',
        prompt: 'Nghe và chọn nghĩa của câu sau:',
        options: ['Tôi là học sinh', 'Bạn là ai?', 'Chào buổi sáng', 'Tạm biệt'],
        correctIndex: 0,
        explanation: 'Câu nói "我是学生" nghĩa là Tôi là học sinh.',
        audioAssetId: 'cld_audio_sample_q4',
      },
    ];

    // =========================================================================
    // STAGE 1: Teacher Authoring & Draft Privacy
    // =========================================================================
    console.log('[STAGE 1] Testing Teacher Authoring, Draft & Teacher Access Controls...');

    // Teacher Owner drafts a challenge within current Vietnam week
    const { startAtWindow, deadlineWindow } = getVietnamWeekDateRange(currentYear, currentWeek);
    const startAt = new Date(startAtWindow.getTime() + 60 * 1000); // 1 min after week start
    const deadline = new Date(deadlineWindow.getTime() - 60 * 1000); // 1 min before week end (Sunday 23:58:59 UTC+7)

    const drafted = await challengesService.createChallenge(teacherOwnerId, classId.toString(), {
      year: currentYear,
      weekNumber: currentWeek,
      title: 'Thử Thách Tuần Kiểm Chứng Toàn Diện',
      startAt: startAt.toISOString(),
      deadline: deadline.toISOString(),
      questions,
    });

    assert.equal(drafted.status, 'draft');
    assert.equal(drafted.isLocked, false);
    const challengeId = drafted.id;

    // Student tries to read draft challenge -> should get null
    const studentDraftCheck = await challengesService.getCurrentChallenge(studentAppr1Id, classId.toString());
    assert.equal(studentDraftCheck, null, 'Draft challenge must not be exposed to students');

    // Student tries to start draft -> rejected (400 CHALLENGE_NOT_PUBLISHED)
    await assert.rejects(
      async () => {
        await challengesService.startChallenge(studentAppr1Id, challengeId);
      },
      (err) => checkHttpError(err, 400, 'CHALLENGE_NOT_PUBLISHED')
    );

    // Another teacher tries to edit or publish Teacher Owner's challenge -> rejected (403 FORBIDDEN)
    await assert.rejects(
      async () => {
        await challengesService.publishChallenge(teacherOtherId, classId.toString(), challengeId);
      },
      (err) => checkHttpError(err, 403, 'FORBIDDEN')
    );

    // Teacher Owner publishes the challenge
    const published = await challengesService.publishChallenge(teacherOwnerId, classId.toString(), challengeId);
    assert.equal(published.status, 'published');

    // =========================================================================
    // STAGE 2: Role & Membership Access Checks Before Exam
    // =========================================================================
    console.log('[STAGE 2] Testing Role & Membership Access Matrix...');

    // Student outside class -> 403
    await assert.rejects(
      async () => {
        await challengesService.startChallenge(studentOutsideId, challengeId);
      },
      (err) => checkHttpError(err, 403, 'FORBIDDEN_CLASS_ACCESS')
    );

    // Student pending approval -> 403
    await assert.rejects(
      async () => {
        await challengesService.startChallenge(studentPendingId, challengeId);
      },
      (err) => checkHttpError(err, 403, 'FORBIDDEN_CLASS_ACCESS')
    );

    // Student rejected -> 403
    await assert.rejects(
      async () => {
        await challengesService.startChallenge(studentRejectedId, challengeId);
      },
      (err) => checkHttpError(err, 403, 'FORBIDDEN_CLASS_ACCESS')
    );

    // Teacher cannot attempt own class challenge -> 403 TEACHER_CANNOT_ATTEMPT
    await assert.rejects(
      async () => {
        await challengesService.startChallenge(teacherOwnerId, challengeId);
      },
      (err) => checkHttpError(err, 403, 'TEACHER_CANNOT_ATTEMPT')
    );

    // =========================================================================
    // STAGE 3: Start, Atomic Lock & Immutability Enforcement
    // =========================================================================
    console.log('[STAGE 3] Testing Start Attempt, Challenge Immutability Lock & Idempotent Resume...');

    const { attempt: attempt1, isNew: isNew1 } = await challengesService.startChallenge(studentAppr1Id, challengeId);
    assert.equal(attempt1.status, 'in_progress');
    assert.equal(attempt1.answers.length, 0);
    assert.equal(isNew1, true);

    // Verify challenge is now LOCKED in database
    const challengeAfterStart = await Challenge.findById(challengeId);
    assert.equal(challengeAfterStart.isLocked, true, 'Challenge must be locked immediately after first student starts');

    // Teacher tries to modify locked challenge questions -> 409 CHALLENGE_LOCKED_ATTEMPTS_EXIST
    await assert.rejects(
      async () => {
        await challengesService.updateChallenge(teacherOwnerId, classId.toString(), challengeId, {
          title: 'Sửa tiêu đề sau khi học sinh đã thi',
        });
      },
      (err) => checkHttpError(err, 409, 'CHALLENGE_LOCKED_ATTEMPTS_EXIST')
    );

    // Student 1 starts again (reload/resume) -> returns same attempt
    const { attempt: attempt1Resume, isNew: isNewResume } = await challengesService.startChallenge(studentAppr1Id, challengeId);
    assert.equal(attempt1Resume.id, attempt1.id);
    assert.equal(new Date(attempt1Resume.startedAt).getTime(), new Date(attempt1.startedAt).getTime());
    assert.equal(isNewResume, false);

    // Save partial answers for Student 1
    const savedPartial = await challengesService.saveAnswers(studentAppr1Id, challengeId, {
      revision: attempt1.revision,
      operationKey: randomUUID(),
      answers: [
        { questionId: 'q1', selectedIndex: 0 },
        { questionId: 'q2', selectedIndex: 1 },
      ],
    });
    assert.equal(savedPartial.answers.length, 2);

    // =========================================================================
    // STAGE 4: Revocation During Exam (in_progress)
    // =========================================================================
    console.log('[STAGE 4] Testing Revocation During Exam (in_progress)...');

    // Student Revoked Mid starts attempt
    const { attempt: attemptRevMid } = await challengesService.startChallenge(studentRevMidId, challengeId);
    assert.equal(attemptRevMid.status, 'in_progress');

    // Teacher revokes membership
    await Membership.updateOne({ classId, userId: studentRevMidId }, { $set: { status: 'revoked' } });

    // Student Revoked Mid tries to save answers -> 403
    await assert.rejects(
      async () => {
        await challengesService.saveAnswers(studentRevMidId, challengeId, {
          revision: attemptRevMid.revision,
          operationKey: randomUUID(),
          answers: [{ questionId: 'q1', selectedIndex: 0 }],
        });
      },
      (err) => checkHttpError(err, 403, 'FORBIDDEN_CLASS_ACCESS')
    );

    // Student Revoked Mid tries to submit -> 403
    await assert.rejects(
      async () => {
        await challengesService.submitChallenge(studentRevMidId, challengeId, {
          operationKey: randomUUID(),
          answers: [
            { questionId: 'q1', selectedIndex: 0 },
            { questionId: 'q2', selectedIndex: 1 },
            { questionId: 'q3', selectedIndex: 2 },
            { questionId: 'q4', selectedIndex: 0 },
          ],
        });
      },
      (err) => checkHttpError(err, 403, 'FORBIDDEN_CLASS_ACCESS')
    );

    // =========================================================================
    // STAGE 5: Submissions, Atomic Transactions & Privacy Before Deadline
    // =========================================================================
    console.log('[STAGE 5] Testing Submissions, Transactions & Secrecy Before Deadline...');

    // Student 1 finishes and submits: 4/4 correct (100.00 score)
    const submitKey1 = randomUUID();
    const submitRes1 = await challengesService.submitChallenge(studentAppr1Id, challengeId, {
      operationKey: submitKey1,
      answers: [
        { questionId: 'q3', selectedIndex: 2 },
        { questionId: 'q4', selectedIndex: 0 },
      ],
    });

    assert.equal(submitRes1.status, 'submitted');
    assert.equal(submitRes1.reward.xpAwarded, 10);
    assert.equal(submitRes1.reward.streakActive, true);
    // Strict secrecy: NO score, NO rank, NO correctIndex leaked
    assert.equal(submitRes1.score, undefined);
    assert.equal(submitRes1.rank, undefined);
    assert.equal(submitRes1.correctCount, undefined);

    // Verify MongoDB transactions for Student 1
    const student1XpEvents = await Xp.find({ userId: studentAppr1Id, type: 'challenge_completion' });
    assert.equal(student1XpEvents.length, 1);
    assert.equal(student1XpEvents[0].amount, 10);

    const student1Activities = await Activity.find({ userId: studentAppr1Id });
    assert.equal(student1Activities.length, 1);

    // Manually set Student 1 durationSeconds = 120s for predictable ranking
    await Attempt.updateOne({ userId: studentAppr1Id, challengeId }, { $set: { durationSeconds: 120 } });

    // Student 2: 4/4 correct, set duration = 180s
    await challengesService.startChallenge(studentAppr2Id, challengeId);
    await challengesService.submitChallenge(studentAppr2Id, challengeId, {
      operationKey: randomUUID(),
      answers: [
        { questionId: 'q1', selectedIndex: 0 },
        { questionId: 'q2', selectedIndex: 1 },
        { questionId: 'q3', selectedIndex: 2 },
        { questionId: 'q4', selectedIndex: 0 },
      ],
    });
    await Attempt.updateOne({ userId: studentAppr2Id, challengeId }, { $set: { durationSeconds: 180 } });

    // Student 3: 2/4 correct (50.00 score), set duration = 90s
    await challengesService.startChallenge(studentAppr3Id, challengeId);
    await challengesService.submitChallenge(studentAppr3Id, challengeId, {
      operationKey: randomUUID(),
      answers: [
        { questionId: 'q1', selectedIndex: 0 },
        { questionId: 'q2', selectedIndex: 1 },
        { questionId: 'q3', selectedIndex: 0 }, // wrong (correct is 2)
        { questionId: 'q4', selectedIndex: 1 }, // wrong (correct is 0)
      ],
    });
    await Attempt.updateOne({ userId: studentAppr3Id, challengeId }, { $set: { durationSeconds: 90 } });

    // Student Revoked Post: 4/4 correct (100.00 score), set duration = 120s (identical to Student 1)
    await challengesService.startChallenge(studentRevPostId, challengeId);
    await challengesService.submitChallenge(studentRevPostId, challengeId, {
      operationKey: randomUUID(),
      answers: [
        { questionId: 'q1', selectedIndex: 0 },
        { questionId: 'q2', selectedIndex: 1 },
        { questionId: 'q3', selectedIndex: 2 },
        { questionId: 'q4', selectedIndex: 0 },
      ],
    });
    await Attempt.updateOne({ userId: studentRevPostId, challengeId }, { $set: { durationSeconds: 120 } });

    // Verify Leaderboard BEFORE deadline
    const lbPreDeadline = await challengesService.getLeaderboard(studentAppr1Id, challengeId, { page: 1, limit: 10 });
    assert.equal(lbPreDeadline.status, 'pending_deadline');
    assert.equal(lbPreDeadline.isPublished, false);
    assert.equal(lbPreDeadline.items.length, 0);
    assert.equal(lbPreDeadline.totalSubmissions, 0);
    assert.equal(lbPreDeadline.questions, undefined);

    // =========================================================================
    // STAGE 6: Revocation After Submit
    // =========================================================================
    console.log('[STAGE 6] Testing Revocation After Submit & XP Retention...');

    // Teacher revokes Student Revoked Post
    await Membership.updateOne({ classId, userId: studentRevPostId }, { $set: { status: 'revoked' } });

    // Check Student Revoked Post XP ledger: +10 XP must be preserved (BR-04)
    const revPostXp = await Xp.find({ userId: studentRevPostId, type: 'challenge_completion' });
    assert.equal(revPostXp.length, 1, 'Revoked student must keep valid XP earned before revocation (BR-04)');
    assert.equal(revPostXp[0].amount, 10);

    // Student Revoked Post tries to query challenge or leaderboard -> 403 FORBIDDEN_CLASS_ACCESS
    await assert.rejects(
      async () => {
        await challengesService.getLeaderboard(studentRevPostId, challengeId, { page: 1, limit: 10 });
      },
      (err) => checkHttpError(err, 403, 'FORBIDDEN_CLASS_ACCESS')
    );

    // =========================================================================
    // STAGE 7: Publication After Deadline & Dynamic Leaderboard
    // =========================================================================
    console.log('[STAGE 7] Testing Leaderboard Publication & Dynamic Membership Filtering...');

    // Fast-forward challenge deadline to the past
    await Challenge.updateOne({ _id: challengeId }, { $set: { deadline: new Date(Date.now() - 1000) } });

    // Query leaderboard as Student 1
    const lbPublished = await challengesService.getLeaderboard(studentAppr1Id, challengeId, { page: 1, limit: 10 });
    assert.equal(lbPublished.status, 'published');
    assert.equal(lbPublished.isPublished, true);
    assert.equal(lbPublished.totalSubmissions, 3, 'Only currently approved members appear in leaderboard');

    // Dynamic membership filtering: Student Revoked Post is NOT in items
    const revUserInLb = lbPublished.items.find((i) => i.displayName === 'Hoàng Đã Nộp');
    assert.equal(revUserInLb, undefined, 'Revoked member must not be displayed on leaderboard (BR-04)');

    // Check rankings:
    // Rank 1: Student 1 (100.00, 120s)
    // Rank 2: Student 2 (100.00, 180s)
    // Rank 3: Student 3 (50.00, 90s)
    assert.equal(lbPublished.items[0].displayName, 'Nguyễn Văn An');
    assert.equal(lbPublished.items[0].rank, 1);
    assert.equal(lbPublished.items[0].score, 100);
    assert.equal(lbPublished.items[0].durationSeconds, 120);

    assert.equal(lbPublished.items[1].displayName, 'Trần Thị Bình');
    assert.equal(lbPublished.items[1].rank, 2);
    assert.equal(lbPublished.items[1].score, 100);
    assert.equal(lbPublished.items[1].durationSeconds, 180);

    assert.equal(lbPublished.items[2].displayName, 'Lê Văn Cường');
    assert.equal(lbPublished.items[2].rank, 3);
    assert.equal(lbPublished.items[2].score, 50);
    assert.equal(lbPublished.items[2].durationSeconds, 90);

    // Privacy verification: absolutely NO emails or credentials
    for (const item of lbPublished.items) {
      assert.equal(item.email, undefined);
      assert.equal(item.clerkUserId, undefined);
      assert.equal(item.answers, undefined);
    }

    // Teacher queries leaderboard
    const lbTeacher = await challengesService.getLeaderboard(teacherOwnerId, challengeId, { page: 1, limit: 10 });
    assert.equal(lbTeacher.status, 'published');
    assert.equal(lbTeacher.myResult, null, 'Teacher has no attempt result');
    assert.equal(lbTeacher.items.length, 3);

    // =========================================================================
    // STAGE 8: Reapproval & Standard Competition 1-1-3 Tie Ranking
    // =========================================================================
    console.log('[STAGE 8] Testing Reapproval & 1-1-3 Tie Ranking...');

    // Teacher reapproves Student Revoked Post
    await Membership.updateOne({ classId, userId: studentRevPostId }, { $set: { status: 'approved' } });

    // Re-query leaderboard:
    // Student 1: 100.00, 120s
    // Student Revoked Post: 100.00, 120s (Same score AND duration!)
    // Student 2: 100.00, 180s
    // Student 3: 50.00, 90s
    const lbTied = await challengesService.getLeaderboard(studentAppr1Id, challengeId, { page: 1, limit: 10 });
    assert.equal(lbTied.totalSubmissions, 4);

    const tiedRank1s = lbTied.items.filter((i) => i.rank === 1);
    assert.equal(tiedRank1s.length, 2, 'Two students with equal score and duration share rank 1');

    const nextStudent = lbTied.items.find((i) => i.displayName === 'Trần Thị Bình');
    assert.equal(nextStudent.rank, 3, 'Next student after two tied rank 1s must be rank 3 (1-1-3 ranking, BR-08)');

    const fourthStudent = lbTied.items.find((i) => i.displayName === 'Lê Văn Cường');
    assert.equal(fourthStudent.rank, 4, 'Fourth student is rank 4');

    console.log('[SUCCESS] All stages of V2-P2-04 passed with 100% precision on live Atlas.');
  } finally {
    if (owned) {
      await connection.dropDatabase();
    }
    await connection.close();
  }
});
