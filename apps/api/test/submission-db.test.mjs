import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomBytes } from 'node:crypto';
import mongoose, { Types } from 'mongoose';
import { WeeklyChallengeSchema } from '../dist/challenges/schemas/weekly-challenge.schema.js';
import { ChallengeAttemptSchema } from '../dist/challenges/schemas/challenge-attempt.schema.js';
import { LearningClassSchema } from '../dist/classes/schemas/class.schema.js';
import { ClassMembershipSchema } from '../dist/classes/schemas/membership.schema.js';
import { XpEventSchema } from '../dist/progress/schemas/xp-event.schema.js';
import { DailyActivitySchema } from '../dist/progress/schemas/daily-activity.schema.js';
import { WeeklyChallengesRepository } from '../dist/challenges/weekly-challenges.repository.js';
import { ChallengeAttemptsRepository } from '../dist/challenges/challenge-attempts.repository.js';
import { ClassesRepository } from '../dist/classes/classes.repository.js';
import { MembershipsRepository } from '../dist/classes/memberships.repository.js';
import { XpEventsRepository } from '../dist/progress/xp-events.repository.js';
import { DailyActivitiesRepository } from '../dist/progress/daily-activities.repository.js';
import { StreakService } from '../dist/progress/streak.service.js';
import { ChallengesService } from '../dist/challenges/challenges.service.js';
import { assertFixtureDatabase } from '../dist/database/database-config.js';

test('V2-P1-04 Atlas transaction: submit, replay, rollback and races', { timeout: 90000 }, async () => {
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing production fixture');
  process.loadEnvFile(new URL('../.env', import.meta.url));
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing production fixture');
  const dbName = `kazhen_test_v2p104_${Date.now().toString(36)}_${randomBytes(3).toString('hex')}`;
  assert.notEqual(dbName, process.env.MONGODB_DB_NAME);
  assertFixtureDatabase(dbName, { NODE_ENV: 'test', ENABLE_DB_FIXTURES: 'true' });
  const connection = await mongoose.createConnection(process.env.MONGODB_URI, {
    dbName, autoCreate: false, autoIndex: false, serverSelectionTimeoutMS: 15000,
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
    const Xp = connection.model('XpEvent', XpEventSchema);
    const Activity = connection.model('DailyActivity', DailyActivitySchema);
    for (const model of [Class, Membership, Challenge, Attempt, Xp, Activity]) {
      await model.createCollection();
      await model.createIndexes();
    }
    const classId = new Types.ObjectId();
    await Class.create({ _id: classId, teacherId: 'teacher', name: 'Fixture V2-P1-04', code: 'V2P104', status: 'active' });
    const questions = Array.from({ length: 20 }, (_, index) => ({
      questionId: `q${index + 1}`, prompt: `Question ${index + 1}`,
      options: ['A', 'B'], correctIndex: 0, explanation: 'Fixture explanation',
    }));
    const startAt = new Date(Date.now() - 60_000);
    const deadline = new Date(Date.now() + 60_000);
    const challenge = await Challenge.create({
      classId, weekNumber: 40, year: 2026, title: 'Fixture challenge', status: 'published',
      startAt, deadline, questions, version: 1, isLocked: true,
      firstAttemptAt: startAt, createdBy: 'teacher',
    });
    const challengeId = challenge._id.toString();
    const weeklyRepo = new WeeklyChallengesRepository(Challenge);
    const attemptRepo = new ChallengeAttemptsRepository(Attempt);
    const classRepo = new ClassesRepository(Class);
    const membershipRepo = new MembershipsRepository(Membership);
    const xpRepo = new XpEventsRepository(Xp);
    const dailyRepo = new DailyActivitiesRepository(Activity);
    const streak = new StreakService(dailyRepo, { findByUser: async () => [] }, xpRepo);
    const service = new ChallengesService(
      weeklyRepo, attemptRepo, classRepo, membershipRepo,
      { getPracticePrompts: async () => [] }, xpRepo, streak, connection
    );
    const completeAnswers = questions.map((q, index) => ({
      questionId: q.questionId, selectedIndex: index < 17 ? 0 : 1,
    }));
    const addStudent = async (userId, answers = []) => {
      await Membership.create({ classId: classId.toString(), userId, status: 'approved' });
      return Attempt.create({
        challengeId, classId, userId, status: 'in_progress', startedAt: startAt,
        answers: answers.map((answer) => ({ ...answer, updatedAt: startAt })),
        revision: 1, totalQuestions: questions.length,
      });
    };

    const first = await addStudent('student_first');
    const saved = await attemptRepo.saveAnswersWithRevision(first._id.toString(), 1, [
      { questionId: 'q1', selectedIndex: 1, updatedAt: new Date() },
    ]);
    assert.equal(saved.revision, 2);
    const submitted = await service.submitChallenge('student_first', challengeId, {
      operationKey: 'first_key', answers: completeAnswers,
    });
    assert.equal(submitted.reward.xpAwarded, 10);
    assert.equal(submitted.reward.isNewReward, true);
    assert.equal(submitted.score, undefined);
    const stored = await Attempt.findById(first._id);
    assert.equal(stored.score, 85);
    assert.equal(stored.correctCount, 17);
    assert.equal(stored.answers[0].selectedIndex, 0);
    assert.equal(await Xp.countDocuments({ userId: 'student_first', eventType: 'challenge_completion' }), 1);
    assert.equal(await Activity.countDocuments({ userId: 'student_first' }), 1);
    const replay = await service.submitChallenge('student_first', challengeId, {
      operationKey: 'first_key', answers: completeAnswers,
    }, undefined, new Date(deadline.getTime() + 1));
    assert.equal(replay.reward.xpAwarded, 0);
    assert.equal(replay.submittedAt.getTime(), stored.submittedAt.getTime());
    await assert.rejects(service.submitChallenge('student_first', challengeId, {
      operationKey: 'other_key', answers: completeAnswers,
    }), (error) => error.status === 409);

    const second = await addStudent('student_rollback');
    const failingStreak = {
      async recordDailyActivity() { throw new Error('Injected daily activity failure'); },
    };
    const failingService = new ChallengesService(
      weeklyRepo, attemptRepo, classRepo, membershipRepo,
      { getPracticePrompts: async () => [] }, xpRepo, failingStreak, connection
    );
    await assert.rejects(failingService.submitChallenge('student_rollback', challengeId, {
      operationKey: 'rollback_key', answers: completeAnswers,
    }), /Injected daily activity failure/);
    assert.equal((await Attempt.findById(second._id)).status, 'in_progress');
    assert.equal(await Xp.countDocuments({ userId: 'student_rollback' }), 0);
    assert.equal(await Activity.countDocuments({ userId: 'student_rollback' }), 0);
    const afterRollback = await service.submitChallenge('student_rollback', challengeId, {
      operationKey: 'rollback_key', answers: completeAnswers,
    });
    assert.equal(afterRollback.reward.xpAwarded, 10);

    const third = await addStudent('student_race');
    const race = await Promise.allSettled([
      service.submitChallenge('student_race', challengeId, { operationKey: 'race_key', answers: completeAnswers }),
      service.submitChallenge('student_race', challengeId, { operationKey: 'race_key', answers: completeAnswers }),
    ]);
    assert.equal(race.filter((r) => r.status === 'fulfilled').length, 2);
    assert.deepEqual(race.map((r) => r.value.reward.xpAwarded).sort(), [0, 10]);
    assert.equal(await Xp.countDocuments({ userId: 'student_race' }), 1);
    assert.equal((await Attempt.findById(third._id)).score, 85);

    const fourth = await addStudent('student_revoked');
    await membershipRepo.updateStatus(classId.toString(), 'student_revoked', 'revoked', 'teacher');
    await assert.rejects(service.submitChallenge('student_revoked', challengeId, {
      operationKey: 'revoked_key', answers: completeAnswers,
    }), (error) => error.status === 403);
    assert.equal((await Attempt.findById(fourth._id)).status, 'in_progress');
    assert.equal(await Xp.countDocuments({ userId: 'student_revoked' }), 0);

    const fifth = await addStudent('student_deadline');
    await assert.rejects(service.submitChallenge('student_deadline', challengeId, {
      operationKey: 'deadline_key', answers: completeAnswers,
    }, undefined, deadline), (error) => error.status === 400);
    await assert.rejects(service.submitChallenge('student_deadline', challengeId, {
      operationKey: 'deadline_key', answers: completeAnswers,
    }, undefined, new Date(deadline.getTime() + 1)), (error) => error.status === 400);
    assert.equal((await Attempt.findById(fifth._id)).status, 'in_progress');
    assert.equal(await Xp.countDocuments({ userId: 'student_deadline' }), 0);
  } finally {
    if (owned) await connection.dropDatabase();
    await connection.close();
  }
});
