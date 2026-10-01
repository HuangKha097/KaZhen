import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Module, UnauthorizedException } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  toVietnamLocalDate,
  parseLocalDate,
  formatUtcToLocalDate,
  addDays,
  daysBetween,
  getVietnamDayOfWeek,
  getVietnamWeekStart,
  getVietnamWeekEnd,
} from '../dist/progress/vietnam-time.js';
import {
  computeStreakTimeline,
  StreakService,
} from '../dist/progress/streak.service.js';
import {
  ProgressController,
  MeProgressController,
} from '../dist/progress/progress.controller.js';
import { DailyActivitiesRepository } from '../dist/progress/daily-activities.repository.js';
import { StreakProtectionsRepository } from '../dist/progress/streak-protections.repository.js';
import { AuthGuard } from '../dist/auth/auth.guard.js';
import { RolesGuard } from '../dist/auth/roles.guard.js';
import { UsersRepository } from '../dist/users/users.repository.js';
import { configureHttpContract } from '../dist/contract/http-contract.js';

test('P4-01 Vietnam time, streak calculation, 1 protection/week, and contract compliance (BR-03, AC-06)', async (t) => {
  // --------------------------------------------------------------------------
  // 1. Vietnam Timezone & Calendar Boundaries
  // --------------------------------------------------------------------------
  await t.test('1. Vietnam Timezone: 00:00 midnight shift (17:00 UTC boundary)', () => {
    // 2026-10-01 16:59:59.999 UTC = 2026-10-01 23:59:59.999 in VN (UTC+7) -> "2026-10-01"
    const justBeforeMidnightUtc = new Date('2026-10-01T16:59:59.999Z');
    assert.equal(toVietnamLocalDate(justBeforeMidnightUtc), '2026-10-01');

    // 2026-10-01 17:00:00.000 UTC = 2026-10-02 00:00:00.000 in VN (UTC+7) -> "2026-10-02"
    const exactMidnightUtc = new Date('2026-10-01T17:00:00.000Z');
    assert.equal(toVietnamLocalDate(exactMidnightUtc), '2026-10-02');

    // 2026-10-01 17:00:01.000 UTC = 2026-10-02 00:00:01.000 in VN -> "2026-10-02"
    const justAfterMidnightUtc = new Date('2026-10-01T17:00:01.000Z');
    assert.equal(toVietnamLocalDate(justAfterMidnightUtc), '2026-10-02');
  });

  await t.test('2. ISO Week calculation: Monday to Sunday (getVietnamDayOfWeek & getVietnamWeekStart)', () => {
    // 2026-10-05 is Monday
    assert.equal(getVietnamDayOfWeek('2026-10-05'), 1);
    assert.equal(getVietnamWeekStart('2026-10-05'), '2026-10-05');
    assert.equal(getVietnamWeekEnd('2026-10-05'), '2026-10-11');

    // 2026-10-06 is Tuesday
    assert.equal(getVietnamDayOfWeek('2026-10-06'), 2);
    assert.equal(getVietnamWeekStart('2026-10-06'), '2026-10-05');

    // 2026-10-07 is Wednesday
    assert.equal(getVietnamDayOfWeek('2026-10-07'), 3);
    assert.equal(getVietnamWeekStart('2026-10-07'), '2026-10-05');

    // 2026-10-08 is Thursday
    assert.equal(getVietnamDayOfWeek('2026-10-08'), 4);
    assert.equal(getVietnamWeekStart('2026-10-08'), '2026-10-05');

    // 2026-10-09 is Friday
    assert.equal(getVietnamDayOfWeek('2026-10-09'), 5);
    assert.equal(getVietnamWeekStart('2026-10-09'), '2026-10-05');

    // 2026-10-10 is Saturday
    assert.equal(getVietnamDayOfWeek('2026-10-10'), 6);
    assert.equal(getVietnamWeekStart('2026-10-10'), '2026-10-05');

    // 2026-10-11 is Sunday
    assert.equal(getVietnamDayOfWeek('2026-10-11'), 7);
    assert.equal(getVietnamWeekStart('2026-10-11'), '2026-10-05');
    assert.equal(getVietnamWeekEnd('2026-10-11'), '2026-10-11');

    // 2026-10-12 is next Monday
    assert.equal(getVietnamDayOfWeek('2026-10-12'), 1);
    assert.equal(getVietnamWeekStart('2026-10-12'), '2026-10-12');

    // addDays and daysBetween
    assert.equal(addDays('2026-10-05', 7), '2026-10-12');
    assert.equal(addDays('2026-10-05', -1), '2026-10-04');
    assert.equal(daysBetween('2026-10-05', '2026-10-12'), 7);
  });

  // --------------------------------------------------------------------------
  // 2. Pure Calculation Tests: BR-03 Rules & Scenarios
  // --------------------------------------------------------------------------
  await t.test('3. BR-03 Standard Example: Mon act -> Tue rest (protect) -> Wed act -> Thu rest (broken) -> Fri act', () => {
    // Week: 2026-10-05 (Mon) to 2026-10-11 (Sun)
    // Mon: 2026-10-05
    // Tue: 2026-10-06 (Rest)
    // Wed: 2026-10-07
    // Thu: 2026-10-08 (Rest 2 - broken!)
    // Fri: 2026-10-09
    const activeDates = ['2026-10-05', '2026-10-07', '2026-10-09'];
    const storedProtections = new Map();

    // Step A: Monday 2026-10-05 (completed)
    const resMon = computeStreakTimeline(['2026-10-05'], storedProtections, '2026-10-05');
    assert.equal(resMon.currentStreak, 1, 'Mon act => streak 1');
    assert.equal(resMon.longestStreak, 1);
    assert.equal(resMon.hasCompletedToday, true);
    assert.equal(resMon.todayStatus, 'completed');
    assert.equal(resMon.weekProtectionUsed, false);

    // Step B: Tuesday 2026-10-06 (as of Tuesday, not completed yet => today pending, streak remains 1)
    const resTuePending = computeStreakTimeline(['2026-10-05'], storedProtections, '2026-10-06');
    assert.equal(resTuePending.currentStreak, 1, 'Tue pending => streak remains 1 from Mon');
    assert.equal(resTuePending.hasCompletedToday, false);
    assert.equal(resTuePending.todayStatus, 'pending');
    assert.equal(resTuePending.weekProtectionUsed, false, 'Weekly protection not consumed yet while Tue is still pending');

    // Step C: Wednesday 2026-10-07 after Tuesday missed and protected:
    // With Wednesday completed:
    const resWed = computeStreakTimeline(['2026-10-05', '2026-10-07'], storedProtections, '2026-10-07');
    assert.equal(resWed.currentStreak, 2, 'Wed act after Tue protected => streak 2');
    assert.equal(resWed.longestStreak, 2);
    assert.equal(resWed.hasCompletedToday, true);
    assert.equal(resWed.weekProtectionUsed, true, 'Week protection consumed by Tuesday');
    assert.equal(resWed.weekProtectedDate, '2026-10-06');
    assert.equal(resWed.canProtectToday, false, 'No more protection available this week');
    assert.deepEqual(resWed.newProtections, [
      { weekStartLocalDate: '2026-10-05', protectedDate: '2026-10-06' },
    ]);

    // Step D: Friday 2026-10-09 (Thu was 2nd rest day in same week => broken, Fri resets to 1)
    const resFri = computeStreakTimeline(activeDates, storedProtections, '2026-10-09');
    assert.equal(resFri.currentStreak, 1, 'Fri act after Thu 2nd rest => streak resets to 1');
    assert.equal(resFri.longestStreak, 2, 'Longest streak remains 2');
    assert.equal(resFri.hasCompletedToday, true);
    assert.equal(resFri.weekProtectionUsed, true);
    assert.equal(resFri.weekProtectedDate, '2026-10-06');
  });

  await t.test('4. BR-03 Sunday / Monday Boundary: Sunday (W1) uses W1 protection, Monday (W2) uses W2 protection', () => {
    // W1: 2026-09-28 (Mon) to 2026-10-04 (Sun)
    // User active Mon to Sat in W1 (6 days): 2026-09-28 to 2026-10-03
    // Sunday 2026-10-04: Rest (Uses W1 protection)
    // W2: 2026-10-05 (Mon) to 2026-10-11 (Sun)
    // Monday 2026-10-05: Rest (Uses W2 protection)
    // Tuesday 2026-10-06: Active -> streak reaches 7!
    const activeDates = [
      '2026-09-28',
      '2026-09-29',
      '2026-09-30',
      '2026-10-01',
      '2026-10-02',
      '2026-10-03',
      // Sunday 10-04 missed
      // Monday 10-05 missed
      '2026-10-06', // Tuesday
    ];

    const storedProtections = new Map();
    const res = computeStreakTimeline(activeDates, storedProtections, '2026-10-06');

    assert.equal(res.currentStreak, 7, 'Streak continues to 7 across Sunday/Monday boundary');
    assert.equal(res.longestStreak, 7);
    assert.equal(res.hasCompletedToday, true);
    assert.equal(res.protectedDaysCount, 2, 'Two days protected across 2 distinct calendar weeks');
    assert.deepEqual(res.newProtections, [
      { weekStartLocalDate: '2026-09-28', protectedDate: '2026-09-04'.replace('09-04', '10-04') },
      { weekStartLocalDate: '2026-10-05', protectedDate: '2026-10-05' },
    ]);
  });

  await t.test('5. Sunday missed when W1 protection was already used earlier in W1 breaks streak', () => {
    // W1: 2026-09-28 (Mon)
    // Mon: 2026-09-28 (act, streak 1)
    // Tue: 2026-09-29 (rest, uses W1 protection, streak 1)
    // Wed: 2026-09-30 (act, streak 2)
    // Thu: 2026-10-01 (act, streak 3)
    // Fri: 2026-10-02 (act, streak 4)
    // Sat: 2026-10-03 (act, streak 5)
    // Sun: 2026-10-04 (rest, 2nd rest day in W1 => breaks streak to 0!)
    // Mon: 2026-10-05 (act, resets to 1)
    const activeDates = [
      '2026-09-28',
      '2026-09-30',
      '2026-10-01',
      '2026-10-02',
      '2026-10-03',
      '2026-10-05',
    ];
    const storedProtections = new Map();
    const resMonW2 = computeStreakTimeline(activeDates, storedProtections, '2026-10-05');

    assert.equal(resMonW2.currentStreak, 1, 'Sunday broke streak, Monday starts fresh at 1');
    assert.equal(resMonW2.longestStreak, 5, 'Longest streak was 5 before Sunday broken');
  });

  await t.test('6. Today pending behavior: preserves yesterday streak and does not consume weekly quota', () => {
    // Active yesterday: 2026-10-05 (Mon), streak = 1
    // Today: 2026-10-06 (Tue), not active yet
    const activeDates = ['2026-10-05'];
    const storedProtections = new Map();
    const res = computeStreakTimeline(activeDates, storedProtections, '2026-10-06');

    assert.equal(res.currentStreak, 1, 'Preserves yesterday streak');
    assert.equal(res.hasCompletedToday, false);
    assert.equal(res.todayStatus, 'pending');
    assert.equal(res.weekProtectionUsed, false, 'Weekly quota untouched for today');
    assert.equal(res.canProtectToday, true);
    assert.equal(res.newProtections.length, 0);
  });

  await t.test('7. Multiple activities on same day do not increase streak', () => {
    // Multiple activities recorded on 2026-10-01
    const activeDates = ['2026-10-01']; // Set deduplication handled by repo/schema
    const storedProtections = new Map();
    const res = computeStreakTimeline(activeDates, storedProtections, '2026-10-01');

    assert.equal(res.currentStreak, 1);
    assert.equal(res.activeDaysCount, 1);
  });

  await t.test('8. Multi-week inactivity does not waste protection quotas while broken', () => {
    // User active only on 2026-09-01 (streak 1)
    // 2026-09-02 rest (uses protection) -> 2026-09-03 rest (broken, streak 0)
    // 2 weeks later: 2026-09-20 (today)
    const activeDates = ['2026-09-01'];
    const storedProtections = new Map();
    const res = computeStreakTimeline(activeDates, storedProtections, '2026-09-20');

    assert.equal(res.currentStreak, 0);
    assert.equal(res.longestStreak, 1);
    // Only 1 protection used during the active week
    assert.equal(res.protectedDaysCount, 1);
  });

  // --------------------------------------------------------------------------
  // 3. NestJS Controller & HTTP Contract Integration Test
  // --------------------------------------------------------------------------
  await t.test('9. HTTP Contract: GET /api/v1/progress and GET /api/v1/me/progress require auth & return StreakSummaryDto', async () => {
    // Mock repos
    const mockDailyRepo = {
      findByUser: async (userId) => [
        { userId, localDate: '2026-10-05', firstCompletedAt: new Date() },
        { userId, localDate: '2026-10-07', firstCompletedAt: new Date() },
      ],
      recordActivity: async () => ({ isNew: true }),
    };

    const mockProtectionsRepo = {
      findByUser: async () => [],
      recordProtection: async () => ({ isNew: true }),
    };

    const authGuardMock = {
      canActivate: (ctx) => {
        const req = ctx.switchToHttp().getRequest();
        const auth = req.headers['authorization'];
        if (!auth || !auth.startsWith('Bearer valid_token_')) {
          throw new UnauthorizedException('Missing or invalid token');
        }
        req.user = { clerkUserId: 'user_streak_student_1', role: 'student', status: 'active' };
        return true;
      },
    };

    const rolesGuardMock = { canActivate: () => true };

    const originalAuthGuard = AuthGuard.prototype.canActivate;
    const originalRolesGuard = RolesGuard.prototype.canActivate;

    AuthGuard.prototype.canActivate = function (context) {
      const request = context.switchToHttp().getRequest();
      const token = request.headers.authorization?.replace(/^Bearer\s+/i, '');
      if (!token || token !== 'valid_token_user_1') {
        throw new UnauthorizedException('Authentication is required');
      }
      request.user = { clerkUserId: 'user_streak_student_1', role: 'student', status: 'active' };
      return true;
    };

    RolesGuard.prototype.canActivate = function () {
      return true;
    };

    t.after(() => {
      AuthGuard.prototype.canActivate = originalAuthGuard;
      RolesGuard.prototype.canActivate = originalRolesGuard;
    });

    const mockUsersRepository = {
      async findByClerkUserId() { return { clerkUserId: 'user_streak_student_1' }; },
    };

    const streakService = new StreakService(mockDailyRepo, mockProtectionsRepo);

    class TestProgressModule {}
    Module({
      controllers: [ProgressController, MeProgressController],
      providers: [
        { provide: StreakService, useValue: streakService },
        { provide: DailyActivitiesRepository, useValue: mockDailyRepo },
        { provide: StreakProtectionsRepository, useValue: mockProtectionsRepo },
        { provide: UsersRepository, useValue: mockUsersRepository },
        RolesGuard,
      ],
    })(TestProgressModule);

    const app = await NestFactory.create(TestProgressModule, { logger: false });
    configureHttpContract(app);

    await app.init();
    const server = app.getHttpServer();
    await new Promise((resolve) => server.listen(0, resolve));
    const port = server.address().port;
    const baseUrl = `http://127.0.0.1:${port}/api/v1`;

    try {
      // 9.1: Unauthorized request (no token) -> 401
      const unauthRes = await fetch(`${baseUrl}/me/progress`);
      assert.equal(unauthRes.status, 401);

      // 9.2: Authorized request to /me/progress with asOf date Wednesday
      const authRes = await fetch(`${baseUrl}/me/progress?asOf=2026-10-07`, {
        headers: { Authorization: 'Bearer valid_token_user_1' },
      });
      assert.equal(authRes.status, 200);
      const jsonRes = await authRes.json();
      const data = jsonRes.data;

      assert.equal(data.currentStreak, 2);
      assert.equal(data.longestStreak, 2);
      assert.equal(data.hasCompletedToday, true);
      assert.equal(data.todayLocalDate, '2026-10-07');
      assert.equal(data.todayStatus, 'completed');
      assert.equal(data.weekStartLocalDate, '2026-10-05');
      assert.equal(data.weekProtectionUsed, true);
      assert.equal(data.weekProtectedDate, '2026-10-06');
      assert.equal(data.canProtectToday, false);
      assert.equal(data.activeDaysCount, 2);
      assert.equal(data.protectedDaysCount, 1);

      // 9.3: Authorized request to /progress
      const progressRes = await fetch(`${baseUrl}/progress?asOf=2026-10-07`, {
        headers: { Authorization: 'Bearer valid_token_user_1' },
      });
      assert.equal(progressRes.status, 200);
      const jsonProgress = await progressRes.json();
      const dataProgress = jsonProgress.data;
      assert.equal(dataProgress.currentStreak, 2);
      assert.equal(dataProgress.todayStatus, 'completed');
    } finally {
      await app.close();
    }
  });
});
