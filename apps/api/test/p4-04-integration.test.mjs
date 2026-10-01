import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { test } from 'node:test';
import { Module, UnauthorizedException } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import mongoose from 'mongoose';

import { AuthGuard } from '../dist/auth/auth.guard.js';
import { RolesGuard } from '../dist/auth/roles.guard.js';
import { ClassesRepository } from '../dist/classes/classes.repository.js';
import { ClassesService } from '../dist/classes/classes.service.js';
import { LearningClassSchema } from '../dist/classes/schemas/class.schema.js';
import { ClassMembershipSchema } from '../dist/classes/schemas/membership.schema.js';
import { MembershipsRepository } from '../dist/classes/memberships.repository.js';
import { configureHttpContract } from '../dist/contract/http-contract.js';
import { assertFixtureDatabase } from '../dist/database/database-config.js';
import { ActivitiesRepository } from '../dist/lessons/activities.repository.js';
import { LessonVersionsRepository } from '../dist/lessons/lesson-versions.repository.js';
import { LessonsRepository } from '../dist/lessons/lessons.repository.js';
import { ActivitySchema } from '../dist/lessons/schemas/activity.schema.js';
import { LessonVersionSchema } from '../dist/lessons/schemas/lesson-version.schema.js';
import { LessonSchema } from '../dist/lessons/schemas/lesson.schema.js';
import { PracticeAttemptsController } from '../dist/practice/practice.controller.js';
import { PracticeAttemptsRepository } from '../dist/practice/practice-attempts.repository.js';
import { PracticeAnswersRepository } from '../dist/practice/practice-answers.repository.js';
import { PracticeService } from '../dist/practice/practice.service.js';
import { PracticeAnswerSchema } from '../dist/practice/schemas/practice-answer.schema.js';
import { PracticeAttemptSchema } from '../dist/practice/schemas/practice-attempt.schema.js';
import { DailyActivitiesRepository } from '../dist/progress/daily-activities.repository.js';
import { StreakProtectionsRepository } from '../dist/progress/streak-protections.repository.js';
import { StreakService } from '../dist/progress/streak.service.js';
import { XpEventsRepository } from '../dist/progress/xp-events.repository.js';
import { DailyActivitySchema } from '../dist/progress/schemas/daily-activity.schema.js';
import { StreakProtectionSchema } from '../dist/progress/schemas/streak-protection.schema.js';
import { XpEventSchema } from '../dist/progress/schemas/xp-event.schema.js';
import { UsersRepository } from '../dist/users/users.repository.js';
import { UserSchema } from '../dist/users/schemas/user.schema.js';

test('P4-04 HTTP + Atlas: lost responses, DB rollback, simultaneous requests, independent sessions and ownership', { timeout: 120000 }, async () => {
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing production fixture');
  process.loadEnvFile(new URL('../.env', import.meta.url));
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing production fixture');

  const dbName = `kazhen_test_p404_${Date.now().toString(36)}_${randomBytes(3).toString('hex')}`;
  assert.notEqual(dbName, process.env.MONGODB_DB_NAME);
  assertFixtureDatabase(dbName, { NODE_ENV: 'test', ENABLE_DB_FIXTURES: 'true' });
  const connection = await mongoose.createConnection(process.env.MONGODB_URI, {
    dbName, autoCreate: false, autoIndex: false, serverSelectionTimeoutMS: 15000,
  }).asPromise();

  let owned = false;
  let app;
  const originalAuth = AuthGuard.prototype.canActivate;
  const originalRoles = RolesGuard.prototype.canActivate;
  const steps = [];
  try {
    assert.equal(connection.name, dbName);
    assert.deepEqual(await connection.db.listCollections().toArray(), []);
    owned = true;

    const models = {
      User: connection.model('User', UserSchema),
      LearningClass: connection.model('LearningClass', LearningClassSchema),
      ClassMembership: connection.model('ClassMembership', ClassMembershipSchema),
      Lesson: connection.model('Lesson', LessonSchema),
      LessonVersion: connection.model('LessonVersion', LessonVersionSchema),
      Activity: connection.model('Activity', ActivitySchema),
      PracticeAttempt: connection.model('PracticeAttempt', PracticeAttemptSchema),
      PracticeAnswer: connection.model('PracticeAnswer', PracticeAnswerSchema),
      XpEvent: connection.model('XpEvent', XpEventSchema),
      DailyActivity: connection.model('DailyActivity', DailyActivitySchema),
      StreakProtection: connection.model('StreakProtection', StreakProtectionSchema),
    };
    for (const model of Object.values(models)) await model.createCollection();
    for (const model of Object.values(models)) await model.syncIndexes();

    const attempts = new PracticeAttemptsRepository(models.PracticeAttempt);
    const answers = new PracticeAnswersRepository(models.PracticeAnswer);
    const xpEvents = new XpEventsRepository(models.XpEvent);
    const classes = new ClassesService(
      new ClassesRepository(models.LearningClass),
      new MembershipsRepository(models.ClassMembership),
      new UsersRepository(models.User),
    );
    const streak = new StreakService(
      new DailyActivitiesRepository(models.DailyActivity),
      new StreakProtectionsRepository(models.StreakProtection),
    );
    const service = new PracticeService(
      attempts, answers, new ActivitiesRepository(models.Activity),
      new LessonVersionsRepository(models.LessonVersion),
      new LessonsRepository(models.Lesson), classes, xpEvents, streak, connection,
    );

    let failXpWrite = false;
    const realRecordEvent = xpEvents.recordEvent.bind(xpEvents);
    xpEvents.recordEvent = async (...args) => {
      if (failXpWrite) {
        failXpWrite = false;
        throw new Error('P4-04 injected DB write failure');
      }
      return realRecordEvent(...args);
    };

    const owner = `p404_owner_${randomBytes(3).toString('hex')}`;
    const stranger = `p404_stranger_${randomBytes(3).toString('hex')}`;
    const teacher = `p404_teacher_${randomBytes(3).toString('hex')}`;
    await models.User.create([
      { clerkUserId: owner, role: 'student', displayName: 'Owner', locale: 'vi', status: 'active' },
      { clerkUserId: stranger, role: 'student', displayName: 'Stranger', locale: 'vi', status: 'active' },
      { clerkUserId: teacher, role: 'teacher', displayName: 'Teacher', locale: 'vi', status: 'active' },
    ]);
    const lesson = await models.Lesson.create({
      teacherId: teacher, slug: `p404-${randomBytes(3).toString('hex')}`,
      title: 'P4-04 practice', status: 'published', currentVersion: 1,
    });
    const version = await models.LessonVersion.create({
      lessonId: lesson._id, version: 1, status: 'published', title: lesson.title,
      visibility: 'public', allowedClassIds: [], content: {}, publishedAt: new Date(),
    });
    const activity = await models.Activity.create({
      lessonVersionId: version._id, type: 'quiz', title: 'P4-04 quiz',
      instructions: 'Answer both units', order: 0,
      units: [
        { id: 'q1', prompt: '一', options: ['one', 'two'], correctAnswer: 'one' },
        { id: 'q2', prompt: '二', options: ['one', 'two'], correctAnswer: 'two' },
      ],
    });

    // The fake tokens isolate this test from Clerk while exercising the real HTTP
    // controller, service, MongoDB indexes and transaction. Authentication itself
    // is covered by its own contract tests.
    AuthGuard.prototype.canActivate = function (context) {
      const request = context.switchToHttp().getRequest();
      const identity = request.headers.authorization?.replace(/^Bearer\s+/i, '');
      if (![owner, stranger].includes(identity)) throw new UnauthorizedException();
      request.user = { clerkUserId: identity };
      return true;
    };
    RolesGuard.prototype.canActivate = function () { return true; };
    class ProbeModule {}
    Module({
      controllers: [PracticeAttemptsController],
      providers: [
        { provide: PracticeService, useValue: service },
        { provide: UsersRepository, useValue: new UsersRepository(models.User) },
        RolesGuard,
      ],
    })(ProbeModule);
    app = await NestFactory.create(ProbeModule, { logger: false });
    configureHttpContract(app);
    await app.init();
    const server = app.getHttpServer();
    await new Promise((resolve) => server.listen(0, resolve));
    const base = `http://127.0.0.1:${server.address().port}/api/v1`;
    const client = (identity) => async (path, body, { dropResponse = false } = {}) => {
      const response = await fetch(`${base}${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { Authorization: `Bearer ${identity}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const json = await response.json();
      if (dropResponse) throw new Error('P4-04 simulated network loss after server response');
      return { status: response.status, data: json.data, error: json.error };
    };
    const deviceA = client(owner);
    const deviceB = client(owner);
    const otherUser = client(stranger);
    const route = '/practice-attempts';

    const startKey = 'p404_start_retry';
    await assert.rejects(
      deviceA(route, { activityId: String(activity._id), operationKey: startKey }, { dropResponse: true }),
      /simulated network loss/,
    );
    const started = await deviceB(route, { activityId: String(activity._id), operationKey: startKey });
    assert.equal(started.status, 201);
    const attemptId = started.data.id;
    assert.equal(await models.PracticeAttempt.countDocuments({ userId: owner }), 1);
    steps.push({ case: 'lost_start_response_retry', attempts: 1 });

    const answerRoute = `${route}/${attemptId}/answers`;
    await assert.rejects(
      deviceA(answerRoute, { unitId: 'q1', answer: 'one', operationKey: 'p404_answer_q1' }, { dropResponse: true }),
      /simulated network loss/,
    );
    const answerRetry = await deviceB(answerRoute, { unitId: 'q1', answer: 'one', operationKey: 'p404_answer_q1' });
    assert.equal(answerRetry.status, 201);
    assert.equal(answerRetry.data.firstAnswer, 'one');
    const secondAnswer = await deviceB(answerRoute, { unitId: 'q2', answer: 'two', operationKey: 'p404_answer_q2' });
    assert.equal(secondAnswer.status, 201);
    const savedAcrossSessions = await deviceB(`${route}/${attemptId}`);
    assert.equal(savedAcrossSessions.status, 200);
    assert.deepEqual(savedAcrossSessions.data.answers.map((item) => item.firstAnswer).sort(), ['one', 'two']);
    assert.equal(await models.PracticeAnswer.countDocuments({ attemptId }), 2);
    steps.push({ case: 'lost_answer_response_and_independent_session', answers: 2 });

    for (const [path, body] of [
      [`${route}/${attemptId}`, undefined],
      [answerRoute, { unitId: 'q1', answer: 'two', operationKey: 'p404_intrusion_answer' }],
      [`${route}/${attemptId}/complete`, { operationKey: 'p404_intrusion_complete' }],
    ]) {
      const denied = await otherUser(path, body);
      assert.equal(denied.status, 403);
    }
    const strangerHistory = await otherUser(route);
    assert.equal(strangerHistory.status, 200);
    assert.equal(strangerHistory.data.length, 0);
    assert.equal(await models.PracticeAnswer.countDocuments({ attemptId }), 2);
    steps.push({ case: 'non_owner_read_and_write_denied', statuses: [403, 403, 403] });

    failXpWrite = true;
    const failed = await deviceA(`${route}/${attemptId}/complete`, { operationKey: 'p404_complete_retry' });
    assert.equal(failed.status, 500);
    assert.equal(failed.data, undefined);
    assert.equal((await models.PracticeAttempt.findById(attemptId)).status, 'in_progress');
    assert.equal(await models.XpEvent.countDocuments({ attemptId }), 0);
    assert.equal(await models.DailyActivity.countDocuments({ userId: owner }), 0);
    assert.equal(await models.PracticeAnswer.countDocuments({ attemptId }), 2);
    steps.push({ case: 'db_failure_rolls_back_without_false_success', status: 500, answersRetained: 2 });

    await assert.rejects(
      deviceA(`${route}/${attemptId}/complete`, { operationKey: 'p404_complete_retry' }, { dropResponse: true }),
      /simulated network loss/,
    );
    const confirmed = await deviceB(`${route}/${attemptId}/complete`, { operationKey: 'p404_complete_retry' });
    assert.equal(confirmed.status, 201);
    assert.equal(confirmed.data.attempt.status, 'completed');
    assert.equal(confirmed.data.totalXp, 10);
    assert.equal(confirmed.data.xpAwarded, 0);
    assert.equal(await models.XpEvent.countDocuments({ attemptId }), 1);
    assert.equal(await models.DailyActivity.countDocuments({ userId: owner }), 1);
    steps.push({ case: 'lost_completion_response_retry', xpEvents: 1, totalXp: 10 });

    const concurrentStart = await Promise.allSettled([
      deviceA(route, { activityId: String(activity._id), operationKey: 'p404_race_start' }),
      deviceB(route, { activityId: String(activity._id), operationKey: 'p404_race_start' }),
    ]);
    assert.ok(concurrentStart.some((result) => result.status === 'fulfilled' && result.value.status === 201));
    const newAttempt = await deviceB(route, { activityId: String(activity._id), operationKey: 'p404_race_start' });
    assert.equal(newAttempt.status, 201);
    assert.notEqual(newAttempt.data.id, attemptId);
    assert.equal(await models.PracticeAttempt.countDocuments({ userId: owner }), 2);
    const raceId = newAttempt.data.id;
    await deviceA(`${route}/${raceId}/answers`, { unitId: 'q1', answer: 'two', operationKey: 'p404_race_q1' });
    await deviceB(`${route}/${raceId}/answers`, { unitId: 'q2', answer: 'two', operationKey: 'p404_race_q2' });
    const raceComplete = await Promise.allSettled([
      deviceA(`${route}/${raceId}/complete`, { operationKey: 'p404_race_complete_a' }),
      deviceB(`${route}/${raceId}/complete`, { operationKey: 'p404_race_complete_b' }),
    ]);
    assert.ok(raceComplete.some((result) => result.status === 'fulfilled' && result.value.status === 201));
    const raceRetry = await deviceB(`${route}/${raceId}/complete`, { operationKey: 'p404_race_complete_b' });
    assert.equal(raceRetry.status, 201);
    assert.equal(raceRetry.data.attempt.status, 'completed');
    assert.equal(await models.XpEvent.countDocuments({ attemptId: raceId }), 1);
    assert.equal(await models.XpEvent.countDocuments({ userId: owner }), 2);
    const persisted = await deviceA(`${route}/${raceId}`);
    assert.equal(persisted.data.attempt.scoreFormatted, '50.00');
    const history = await deviceB(route);
    assert.equal(history.data.length, 2);
    steps.push({ case: 'simultaneous_start_and_complete', attempts: 2, xpEvents: 2, score: '50.00' });
  } finally {
    AuthGuard.prototype.canActivate = originalAuth;
    RolesGuard.prototype.canActivate = originalRoles;
    if (app) await app.close();
    if (owned) await connection.dropDatabase();
    await connection.close();
  }

  await writeFile(new URL('../../../docs/validation/P4-04-db-evidence.json', import.meta.url),
    JSON.stringify({ ticket: 'P4-04', timestamp: new Date().toISOString(), status: 'PASS',
      surface: 'local NestJS HTTP + isolated MongoDB Atlas development database; simulated independent sessions and injected faults',
      fixtureCleaned: true, steps }, null, 2));
});
