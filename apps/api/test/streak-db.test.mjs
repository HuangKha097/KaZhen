import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import mongoose from 'mongoose';
import { UserSchema } from '../dist/users/schemas/user.schema.js';
import { DailyActivitySchema } from '../dist/progress/schemas/daily-activity.schema.js';
import { StreakProtectionSchema } from '../dist/progress/schemas/streak-protection.schema.js';
import { DailyActivitiesRepository } from '../dist/progress/daily-activities.repository.js';
import { StreakProtectionsRepository } from '../dist/progress/streak-protections.repository.js';
import { StreakService } from '../dist/progress/streak.service.js';
import { toVietnamLocalDate, getVietnamWeekStart } from '../dist/progress/vietnam-time.js';
import { assertFixtureDatabase } from '../dist/database/database-config.js';

test('P4-01 Atlas live cluster streak calculation, protection schemas, unique compound indexes, and BR-03/AC-06 verification', { timeout: 60000 }, async () => {
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing production fixture.');
  process.loadEnvFile(new URL('../.env', import.meta.url));
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing production fixture.');

  const dbName = `kazhen_test_p401_${Date.now().toString(36)}_${randomBytes(3).toString('hex')}`;
  assert.notEqual(dbName, process.env.MONGODB_DB_NAME);
  assertFixtureDatabase(dbName, { NODE_ENV: 'test', ENABLE_DB_FIXTURES: 'true' });

  const connection = await mongoose.createConnection(process.env.MONGODB_URI, {
    dbName,
    autoCreate: false,
    autoIndex: false,
    serverSelectionTimeoutMS: 15000,
  }).asPromise();

  let owned = false;
  let passed = false;
  let cleaned = false;
  const recordedSteps = [];

  try {
    assert.equal(connection.name, dbName);
    assert.deepEqual(await connection.db.listCollections().toArray(), []);
    owned = true;

    // 1. Models & Collections
    const UserModel = connection.model('User', UserSchema);
    const DailyActivityModel = connection.model('DailyActivity', DailyActivitySchema);
    const StreakProtectionModel = connection.model('StreakProtection', StreakProtectionSchema);

    await DailyActivityModel.createCollection();
    await StreakProtectionModel.createCollection();
    await UserModel.createCollection();

    // 2. Sync Indexes
    await DailyActivityModel.syncIndexes();
    await StreakProtectionModel.syncIndexes();
    await UserModel.syncIndexes();

    const dailyIndexes = await DailyActivityModel.collection.indexes();
    const protectionIndexes = await StreakProtectionModel.collection.indexes();

    // Verify unique compound index on dailyActivities: (userId, localDate)
    const hasDailyUnique = dailyIndexes.some(
      (idx) => idx.unique && idx.key?.userId === 1 && idx.key?.localDate === 1
    );
    assert.equal(hasDailyUnique, true, 'dailyActivities must have unique (userId, localDate) compound index');

    // Verify unique compound index on streakProtections: (userId, weekStartLocalDate)
    const hasProtectionUnique = protectionIndexes.some(
      (idx) => idx.unique && idx.key?.userId === 1 && idx.key?.weekStartLocalDate === 1
    );
    assert.equal(hasProtectionUnique, true, 'streakProtections must have unique (userId, weekStartLocalDate) compound index');

    recordedSteps.push({
      step: 'indexes_verified',
      dailyIndexes: dailyIndexes.map((i) => ({ key: i.key, unique: Boolean(i.unique) })),
      protectionIndexes: protectionIndexes.map((i) => ({ key: i.key, unique: Boolean(i.unique) })),
    });

    // 3. Setup repositories & service
    const dailyRepo = new DailyActivitiesRepository(DailyActivityModel);
    const protectionsRepo = new StreakProtectionsRepository(StreakProtectionModel);
    const streakService = new StreakService(dailyRepo, protectionsRepo);

    // 4. Test User
    const testUserId = `user_streak_atlas_${randomBytes(4).toString('hex')}`;
    await UserModel.create({
      clerkUserId: testUserId,
      role: 'student',
      displayName: 'Học sinh kiểm thử Streak',
      locale: 'vi',
      status: 'active',
    });

    // ------------------------------------------------------------------------
    // Scenario 1: Multiple activities on same day do not duplicate or inflate streak
    // ------------------------------------------------------------------------
    const day1Date = '2026-10-05'; // Monday
    const day1CompletionTime1 = new Date('2026-10-05T02:00:00.000Z'); // 09:00 VN
    const day1CompletionTime2 = new Date('2026-10-05T07:00:00.000Z'); // 14:00 VN
    const day1CompletionTime3 = new Date('2026-10-05T13:30:00.000Z'); // 20:30 VN

    const act1 = await streakService.recordDailyActivity(testUserId, day1CompletionTime1);
    assert.equal(act1.localDate, day1Date);
    assert.equal(act1.isNewDay, true, 'First completion of day is a new active day');

    const act2 = await streakService.recordDailyActivity(testUserId, day1CompletionTime2);
    assert.equal(act2.localDate, day1Date);
    assert.equal(act2.isNewDay, false, 'Second completion on same day is idempotent (isNewDay: false)');

    const act3 = await streakService.recordDailyActivity(testUserId, day1CompletionTime3);
    assert.equal(act3.localDate, day1Date);
    assert.equal(act3.isNewDay, false, 'Third completion on same day is idempotent');

    // Verify DB count is strictly 1
    const day1Count = await DailyActivityModel.countDocuments({ userId: testUserId, localDate: day1Date });
    assert.equal(day1Count, 1, 'Only 1 record exists in DB for this date');

    const summaryDay1 = await streakService.getStreakSummary(testUserId, day1Date);
    assert.equal(summaryDay1.currentStreak, 1);
    assert.equal(summaryDay1.activeDaysCount, 1);

    recordedSteps.push({
      step: 'multiple_completions_same_day',
      date: day1Date,
      firstRecord: act1,
      subsequentDuplicateBlocked: true,
      summary: summaryDay1,
    });

    // ------------------------------------------------------------------------
    // Scenario 2: BR-03 Full Standard Walkthrough
    // Mon act (1) -> Tue rest (protect: 1) -> Wed act (2) -> Thu rest 2 (broken: 0) -> Fri act (1)
    // ------------------------------------------------------------------------
    // Tuesday 2026-10-06: User rests.
    // Querying as of Tuesday:
    const summaryTue = await streakService.getStreakSummary(testUserId, '2026-10-06');
    assert.equal(summaryTue.currentStreak, 1, 'Tuesday pending preserves streak 1 from Monday');
    assert.equal(summaryTue.todayStatus, 'pending');
    assert.equal(summaryTue.weekProtectionUsed, false, 'Protection not consumed while Tuesday is still pending');

    // Wednesday 2026-10-07: User completes activity.
    const actWed = await streakService.recordDailyActivity(testUserId, new Date('2026-10-07T03:00:00.000Z'));
    assert.equal(actWed.localDate, '2026-10-07');
    assert.equal(actWed.isNewDay, true);

    // Querying as of Wednesday:
    // Tuesday is now a finished past day with no activity -> auto protected and saved to Atlas!
    const summaryWed = await streakService.getStreakSummary(testUserId, '2026-10-07');
    assert.equal(summaryWed.currentStreak, 2, 'Streak advances to 2 after protected Tuesday');
    assert.equal(summaryWed.longestStreak, 2);
    assert.equal(summaryWed.weekProtectionUsed, true, 'Tuesday used weekly protection');
    assert.equal(summaryWed.weekProtectedDate, '2026-10-06');
    assert.equal(summaryWed.canProtectToday, false, 'No more protection quota available this week');

    // Verify streakProtection was persisted to MongoDB Atlas
    const savedProtection = await StreakProtectionModel.findOne({
      userId: testUserId,
      weekStartLocalDate: '2026-10-05',
    });
    assert.ok(savedProtection, 'Streak protection must be persisted to Atlas');
    assert.equal(savedProtection.protectedDate, '2026-10-06');

    // Thursday 2026-10-08: User rests a second time in same week.
    // Friday 2026-10-09: User practices again.
    const actFri = await streakService.recordDailyActivity(testUserId, new Date('2026-10-09T03:00:00.000Z'));
    assert.equal(actFri.localDate, '2026-10-09');

    // Querying as of Friday:
    // Thursday was 2nd rest day in same week -> broke streak to 0, Friday starts fresh at 1!
    const summaryFri = await streakService.getStreakSummary(testUserId, '2026-10-09');
    assert.equal(summaryFri.currentStreak, 1, 'Friday resets streak to 1 after Thursday broke it');
    assert.equal(summaryFri.longestStreak, 2, 'Longest streak remains 2');
    assert.equal(summaryFri.weekProtectionUsed, true);
    assert.equal(summaryFri.weekProtectedDate, '2026-10-06');

    recordedSteps.push({
      step: 'br03_standard_walkthrough',
      wednesdaySummary: summaryWed,
      fridaySummary: summaryFri,
      persistedProtection: savedProtection.toObject(),
    });

    // ------------------------------------------------------------------------
    // Scenario 3: Sunday / Monday boundary test
    // ------------------------------------------------------------------------
    const boundaryUserId = `user_boundary_atlas_${randomBytes(4).toString('hex')}`;
    // Create activities for Mon - Sat in Week 1 (2026-09-28 to 2026-10-03)
    const w1Dates = [
      '2026-09-28',
      '2026-09-29',
      '2026-09-30',
      '2026-10-01',
      '2026-10-02',
      '2026-10-03',
    ];
    for (const d of w1Dates) {
      await DailyActivityModel.create({
        userId: boundaryUserId,
        localDate: d,
        firstCompletedAt: new Date(`${d}T04:00:00.000Z`),
      });
    }

    // Sunday 2026-10-04 (Rest - W1 protection)
    // Monday 2026-10-05 (Rest - W2 protection)
    // Tuesday 2026-10-06: Activity completed
    await streakService.recordDailyActivity(boundaryUserId, new Date('2026-10-06T04:00:00.000Z'));

    const boundarySummary = await streakService.getStreakSummary(boundaryUserId, '2026-10-06');
    assert.equal(boundarySummary.currentStreak, 7, 'Streak reaches 7 bridging Sunday/Monday boundary');
    assert.equal(boundarySummary.longestStreak, 7);
    assert.equal(boundarySummary.protectedDaysCount, 2, 'Both Sunday and Monday protected under their respective calendar weeks');

    const boundaryProtections = await StreakProtectionModel.find({ userId: boundaryUserId }).sort({ weekStartLocalDate: 1 });
    assert.equal(boundaryProtections.length, 2);
    assert.equal(boundaryProtections[0].weekStartLocalDate, '2026-09-28');
    assert.equal(boundaryProtections[0].protectedDate, '2026-10-04');
    assert.equal(boundaryProtections[1].weekStartLocalDate, '2026-10-05');
    assert.equal(boundaryProtections[1].protectedDate, '2026-10-05');

    recordedSteps.push({
      step: 'sunday_monday_boundary',
      userId: boundaryUserId,
      summary: boundarySummary,
      protections: boundaryProtections.map((p) => p.toObject()),
    });

    // ------------------------------------------------------------------------
    // Scenario 4: Database Unique Constraint Enforces Max 1 Protection / Week
    // ------------------------------------------------------------------------
    let duplicateProtectionBlocked = false;
    try {
      await StreakProtectionModel.create({
        userId: boundaryUserId,
        weekStartLocalDate: '2026-10-05',
        protectedDate: '2026-10-07', // Try to protect Wednesday in the same week
      });
    } catch (err) {
      if (err.code === 11000) {
        duplicateProtectionBlocked = true;
      }
    }
    assert.equal(duplicateProtectionBlocked, true, 'Unique compound index prevents >1 protection per week in DB');

    recordedSteps.push({
      step: 'db_unique_enforcement',
      duplicateProtectionBlocked,
    });

    passed = true;
  } finally {
    if (owned && !cleaned) {
      try {
        await connection.dropDatabase();
        cleaned = true;
      } catch (err) {
        console.error('Failed to drop fixture database:', err);
      }
    }
    await connection.close();
  }

  assert.equal(passed, true, 'All Atlas tests must pass');
  assert.equal(cleaned, true, 'Fixture database must be dropped');

  // Write evidence file
  const evidence = {
    ticket: 'P4-01',
    description: 'Atlas live cluster streak calculation, protection schemas, unique compound indexes, and BR-03/AC-06 verification',
    timestamp: new Date().toISOString(),
    status: 'PASS',
    passedSteps: recordedSteps,
  };

  await writeFile(
    new URL('../../../docs/validation/P4-01-db-evidence.json', import.meta.url),
    JSON.stringify(evidence, null, 2),
    'utf-8'
  );
  console.log('Recorded P4-01 database validation evidence to docs/validation/P4-01-db-evidence.json');
});
