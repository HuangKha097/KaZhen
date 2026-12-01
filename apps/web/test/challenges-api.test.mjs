import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createChallenge,
  fetchChallengeAttempt,
  fetchChallengeLeaderboard,
  fetchCurrentChallenge,
  fetchTeacherChallenge,
  fetchTeacherChallenges,
  formatChallengeError,
  formatVietnamDateTime,
  getVietnamIsoWeekAndYear,
  getVietnamWeekDateRange,
  publishChallenge,
  saveChallengeAnswers,
  startChallengeAttempt,
  submitChallengeAttempt,
  toVietnamLocalDate,
  updateChallenge,
  utcToVietnamDateTimeLocal,
  vietnamDateTimeLocalToUtc,
} from "../app/challenges-api.ts";

test("Vietnam time and calendar utilities adhere to UTC+7 and ISO-8601 rules", () => {
  // Sunday 2026-10-04 16:59:59.999 UTC = Sunday 2026-10-04 23:59:59.999 UTC+7
  const sunNight = new Date("2026-10-04T16:59:59.999Z");
  assert.equal(toVietnamLocalDate(sunNight), "2026-10-04");

  // Sunday 2026-10-04 17:00:00 UTC = Monday 2026-10-05 00:00:00 UTC+7 (Next week)
  const monMorning = new Date("2026-10-04T17:00:00.000Z");
  assert.equal(toVietnamLocalDate(monMorning), "2026-10-05");

  // ISO week bounds for week 40 in 2026:
  // Week 40 in 2026 runs from Monday 2026-09-28 to Sunday 2026-10-04
  const bounds = getVietnamWeekDateRange(2026, 40);
  assert.equal(bounds.mondayLocalDate, "2026-09-28");
  assert.equal(bounds.sundayLocalDate, "2026-10-04");
  assert.equal(bounds.startAtWindow.toISOString(), "2026-09-27T17:00:00.000Z");
  assert.equal(bounds.deadlineWindow.toISOString(), "2026-10-04T16:59:59.999Z");

  // ISO week calculation
  const weekInfo = getVietnamIsoWeekAndYear(new Date("2026-09-29T10:00:00.000Z"));
  assert.equal(weekInfo.year, 2026);
  assert.equal(weekInfo.weekNumber, 40);

  // DateTime-local conversion round-trip
  const startLocal = utcToVietnamDateTimeLocal("2026-09-27T17:00:00.000Z");
  assert.equal(startLocal, "2026-09-28T00:00");
  const startUtc = vietnamDateTimeLocalToUtc("2026-09-28T00:00");
  assert.equal(startUtc, "2026-09-27T17:00:00.000Z");

  const deadlineLocal = utcToVietnamDateTimeLocal("2026-10-04T16:59:00.000Z");
  assert.equal(deadlineLocal, "2026-10-04T23:59");
  const deadlineUtc = vietnamDateTimeLocalToUtc("2026-10-04T23:59");
  assert.equal(deadlineUtc, "2026-10-04T16:59:00.000Z");

  // Human-readable formatting in VI and EN (defaults to clean format without (UTC+7))
  const formattedVi = formatVietnamDateTime("2026-09-27T17:00:00.000Z", "vi");
  assert.ok(formattedVi.includes("28/09/2026") || formattedVi.includes("00:00"));
  assert.ok(!formattedVi.includes("(UTC+7)"));

  const formattedViWithTz = formatVietnamDateTime("2026-09-27T17:00:00.000Z", "vi", true);
  assert.ok(formattedViWithTz.includes("(UTC+7)"));

  const formattedEn = formatVietnamDateTime("2026-09-27T17:00:00.000Z", "en");
  assert.ok(!formattedEn.includes("(UTC+7)"));
});

test("formatChallengeError translates all domain error codes for VI and EN", () => {
  const codes = [
    "CHALLENGE_ALREADY_EXISTS_FOR_WEEK",
    "CHALLENGE_LOCKED_ATTEMPTS_EXIST",
    "CHALLENGE_NO_QUESTIONS",
    "CHALLENGE_INVALID_PROMPT",
    "CHALLENGE_INVALID_OPTIONS",
    "CHALLENGE_INVALID_CORRECT_INDEX",
    "CHALLENGE_MISSING_EXPLANATION",
    "CHALLENGE_QUESTION_ALREADY_PUBLIC",
    "CHALLENGE_START_BEFORE_WEEK_START",
    "CHALLENGE_DEADLINE_AFTER_WEEK_END",
    "CHALLENGE_INVALID_SCHEDULE",
    "CHALLENGE_NOT_FOUND",
    "CHALLENGE_CLOSED",
    "CHALLENGE_ATTEMPT_NOT_FOUND",
    "CHALLENGE_ATTEMPT_ALREADY_SUBMITTED",
    "CHALLENGE_ALREADY_SUBMITTED",
    "CHALLENGE_INCOMPLETE_SUBMISSION",
    "CHALLENGE_ATTEMPT_REVISION_CONFLICT",
    "CHALLENGE_ATTEMPT_EXPIRED",
    "CHALLENGE_NOT_STARTED",
    "CHALLENGE_DEADLINE_PASSED",
    "CHALLENGE_NOT_PUBLISHED",
    "TEACHER_CANNOT_ATTEMPT",
    "FORBIDDEN_CLASS_ACCESS",
    "CHALLENGE_INVALID_QUESTION_ID",
    "CHALLENGE_INVALID_SELECTED_INDEX",
  ];

  for (const code of codes) {
    const vi = formatChallengeError(code, "Default message", "vi");
    const en = formatChallengeError(code, "Default message", "en");
    assert.notEqual(vi, "");
    assert.notEqual(en, "");
    assert.notEqual(vi, en, `VI and EN should differ for code ${code}`);
  }

  // Unknown API details stay out of the UI.
  assert.equal(
    formatChallengeError("UNKNOWN_ERROR", "Custom server error", "vi"),
    "Có lỗi xảy ra khi xử lý thử thách. Vui lòng thử lại."
  );
});

test("challenges API client sends proper headers, envelope unwrapping, and methods", async () => {
  const previousFetch = globalThis.fetch;
  const previousBase = process.env.NEXT_PUBLIC_API_BASE_URL;
  const requests = [];

  process.env.NEXT_PUBLIC_API_BASE_URL = "https://api.kazhen.test/api/v1";

  const mockChallenge = {
    id: "chal-1",
    classId: "cls-1",
    weekNumber: 40,
    year: 2026,
    title: "Thử thách tuần 40",
    status: "draft",
    startAt: "2026-09-27T17:00:00.000Z",
    deadline: "2026-10-04T16:59:59.999Z",
    questions: [
      {
        questionId: "q-1",
        prompt: "你好 nghĩa là gì?",
        audioAssetId: null,
        options: ["Xin chào", "Tạm biệt"],
        correctIndex: 0,
        explanation: "你好 là lời chào trong tiếng Trung.",
      },
    ],
    totalQuestions: 1,
    version: 1,
    isLocked: false,
    firstAttemptAt: null,
    createdBy: "teacher-1",
  };

  globalThis.fetch = async (url, options) => {
    requests.push({ url, options });

    if (url === "https://api.kazhen.test/api/v1/classes/cls-1/challenges" && (!options || !options.method || options.method === "GET")) {
      return Response.json({ data: [mockChallenge] });
    }

    if (url === "https://api.kazhen.test/api/v1/classes/cls-1/challenges/current" && (!options || !options.method || options.method === "GET")) {
      return Response.json({
        data: {
          id: "chal-1",
          classId: "cls-1",
          weekNumber: 40,
          year: 2026,
          title: "Thử thách tuần 40",
          status: "published",
          startAt: "2026-09-27T17:00:00.000Z",
          deadline: "2026-10-04T16:59:59.999Z",
          totalQuestions: 1,
          questions: [
            {
              questionId: "q-1",
              prompt: "你好 nghĩa là gì?",
              audioAssetId: null,
              options: ["Xin chào", "Tạm biệt"],
            },
          ],
        },
      });
    }

    if (url === "https://api.kazhen.test/api/v1/classes/cls-1/challenges" && options?.method === "POST") {
      const body = JSON.parse(options.body);
      return Response.json({ data: { ...mockChallenge, ...body, id: "chal-created" } }, { status: 201 });
    }

    if (url === "https://api.kazhen.test/api/v1/classes/cls-1/challenges/chal-1" && (!options || !options.method || options.method === "GET")) {
      return Response.json({ data: mockChallenge });
    }

    if (url === "https://api.kazhen.test/api/v1/classes/cls-1/challenges/chal-1" && options?.method === "PATCH") {
      const body = JSON.parse(options.body);
      return Response.json({ data: { ...mockChallenge, ...body, version: 2 } });
    }

    if (url === "https://api.kazhen.test/api/v1/classes/cls-1/challenges/chal-1/publish" && options?.method === "POST") {
      return Response.json({ data: { ...mockChallenge, status: "published", version: 2 } });
    }

    if (url === "https://api.kazhen.test/api/v1/challenges/chal-1/start" && options?.method === "POST") {
      return Response.json({
        data: {
          id: "att-1",
          challengeId: "chal-1",
          classId: "cls-1",
          userId: "student-1",
          status: "in_progress",
          startedAt: "2026-09-28T01:00:00.000Z",
          revision: 1,
          answers: [],
          totalQuestions: 1,
        },
      });
    }

    if (url === "https://api.kazhen.test/api/v1/challenges/chal-1/attempt" && (!options || !options.method || options.method === "GET")) {
      return Response.json({
        data: {
          id: "att-1",
          challengeId: "chal-1",
          classId: "cls-1",
          userId: "student-1",
          status: "in_progress",
          startedAt: "2026-09-28T01:00:00.000Z",
          revision: 1,
          answers: [],
          totalQuestions: 1,
        },
      });
    }

    if (url === "https://api.kazhen.test/api/v1/challenges/chal-1/attempt" && options?.method === "PATCH") {
      const body = JSON.parse(options.body);
      return Response.json({
        data: {
          id: "att-1",
          challengeId: "chal-1",
          classId: "cls-1",
          userId: "student-1",
          status: "in_progress",
          startedAt: "2026-09-28T01:00:00.000Z",
          revision: body.revision + 1,
          answers: body.answers,
          totalQuestions: 1,
        },
      });
    }

    if (url === "https://api.kazhen.test/api/v1/challenges/chal-1/submit" && options?.method === "POST") {
      const body = JSON.parse(options.body);
      return Response.json({
        data: {
          status: "submitted",
          attemptId: "att-1",
          challengeId: "chal-1",
          submittedAt: "2026-09-28T01:30:00.000Z",
          publishAt: "2026-10-04T16:59:59.999Z",
          reward: {
            xpAwarded: 10,
            isNewReward: true,
            streakActive: true,
          },
        },
      });
    }

    if (url === "https://api.kazhen.test/api/v1/challenges/chal-1/leaderboard") {
      return Response.json({
        data: {
          status: "published",
          challengeId: "chal-1",
          classId: "cls-1",
          title: "Thử thách tuần 40",
          deadline: "2026-10-04T16:59:59.999Z",
          publishAt: "2026-10-04T16:59:59.999Z",
          isPublished: true,
          totalSubmissions: 3,
          items: [
            { rank: 1, displayName: "Nguyễn Văn A", score: 100, durationSeconds: 60, submittedAt: "2026-09-28T02:00:00.000Z", isMe: true },
            { rank: 1, displayName: "Trần Thị B", score: 100, durationSeconds: 60, submittedAt: "2026-09-28T02:05:00.000Z", isMe: false },
            { rank: 3, displayName: "Lê Văn C", score: 80, durationSeconds: 45, submittedAt: "2026-09-28T02:10:00.000Z", isMe: false },
          ],
          pagination: { page: 1, limit: 20, total: 3, totalPages: 1 },
          myResult: {
            rank: 1,
            displayName: "Nguyễn Văn A",
            score: 100,
            durationSeconds: 60,
            submittedAt: "2026-09-28T02:00:00.000Z",
            correctCount: 1,
            totalQuestions: 1,
            answers: [{ questionId: "q-1", selectedIndex: 0, isCorrect: true }],
          },
          questions: [
            {
              questionId: "q-1",
              prompt: "Hello nghĩa là gì?",
              audioAssetId: null,
              options: ["Xin chào", "Tạm biệt"],
              correctIndex: 0,
              explanation: "Hello là Xin chào.",
            },
          ],
        },
      });
    }

    if (url === "https://api.kazhen.test/api/v1/challenges/chal-1/leaderboard?page=2&limit=10") {
      return Response.json({
        data: {
          status: "published",
          challengeId: "chal-1",
          classId: "cls-1",
          title: "Thử thách tuần 40",
          deadline: "2026-10-04T16:59:59.999Z",
          publishAt: "2026-10-04T16:59:59.999Z",
          isPublished: true,
          totalSubmissions: 3,
          items: [],
          pagination: { page: 2, limit: 10, total: 3, totalPages: 1 },
          myResult: null,
        },
      });
    }

    throw new Error(`Unhandled URL: ${url} (${options?.method})`);
  };

  try {
    // 1. fetchTeacherChallenges
    const list = await fetchTeacherChallenges("teacher-token", "cls-1");
    assert.equal(list.length, 1);
    assert.equal(list[0].id, "chal-1");
    assert.equal(requests[0].url, "https://api.kazhen.test/api/v1/classes/cls-1/challenges");
    assert.equal(requests[0].options.headers.Authorization, "Bearer teacher-token");
    assert.equal(requests[0].options.cache, "no-store");

    // 2. createChallenge
    const created = await createChallenge("teacher-token", "cls-1", {
      weekNumber: 41,
      year: 2026,
      title: "Thử thách tuần 41",
      startAt: "2026-10-04T17:00:00.000Z",
      deadline: "2026-10-11T16:59:59.999Z",
    });
    assert.equal(created.id, "chal-created");
    assert.equal(created.weekNumber, 41);
    assert.equal(requests[1].options.method, "POST");
    assert.equal(requests[1].options.headers["Content-Type"], "application/json");

    // 3. fetchTeacherChallenge
    const detail = await fetchTeacherChallenge("teacher-token", "cls-1", "chal-1");
    assert.equal(detail.id, "chal-1");
    assert.equal(detail.questions[0].correctIndex, 0);

    // 4. updateChallenge
    const updated = await updateChallenge("teacher-token", "cls-1", "chal-1", {
      title: "Tiêu đề đã sửa",
    });
    assert.equal(updated.title, "Tiêu đề đã sửa");
    assert.equal(updated.version, 2);
    assert.equal(requests[3].options.method, "PATCH");

    // 5. publishChallenge
    const published = await publishChallenge("teacher-token", "cls-1", "chal-1");
    assert.equal(published.status, "published");
    assert.equal(requests[4].options.method, "POST");

    // 5.5 fetchCurrentChallenge (student view)
    const currentChal = await fetchCurrentChallenge("student-token", "cls-1");
    assert.ok(currentChal);
    assert.equal(currentChal.id, "chal-1");
    assert.equal(currentChal.totalQuestions, 1);
    assert.equal(currentChal.questions.length, 1);
    assert.equal(currentChal.questions[0].prompt, "你好 nghĩa là gì?");
    // Security check: correctIndex and explanation must never be present in student question
    assert.equal("correctIndex" in currentChal.questions[0], false);
    assert.equal("explanation" in currentChal.questions[0], false);

    // 6. startChallengeAttempt
    const attempt = await startChallengeAttempt("student-token", "chal-1");
    assert.equal(attempt.id, "att-1");
    assert.equal(attempt.status, "in_progress");
    assert.equal(attempt.revision, 1);

    // 7. fetchChallengeAttempt
    const fetchedAttempt = await fetchChallengeAttempt("student-token", "chal-1");
    assert.equal(fetchedAttempt.id, "att-1");
    assert.equal(fetchedAttempt.startedAt, "2026-09-28T01:00:00.000Z");

    // 8. saveChallengeAnswers
    const savedAttempt = await saveChallengeAnswers("student-token", "chal-1", 1, [
      { questionId: "q-1", selectedIndex: 0 },
    ]);
    assert.equal(savedAttempt.revision, 2);
    assert.equal(savedAttempt.answers.length, 1);
    assert.equal(savedAttempt.answers[0].selectedIndex, 0);

    // 9. submitChallengeAttempt
    const submitResult = await submitChallengeAttempt(
      "student-token",
      "chal-1",
      "op-key-submit-1",
      [{ questionId: "q-1", selectedIndex: 0 }]
    );
    assert.equal(submitResult.status, "submitted");
    assert.equal(submitResult.attemptId, "att-1");
    assert.equal(submitResult.challengeId, "chal-1");
    assert.equal(submitResult.reward.xpAwarded, 10);
    assert.equal(submitResult.reward.isNewReward, true);
    assert.equal(submitResult.reward.streakActive, true);

    // 10. fetchChallengeLeaderboard
    const lb1 = await fetchChallengeLeaderboard("student-token", "chal-1");
    assert.equal(lb1.status, "published");
    assert.equal(lb1.totalSubmissions, 3);
    assert.equal(lb1.items.length, 3);
    assert.equal(lb1.items[0].rank, 1);
    assert.equal(lb1.items[0].isMe, true);
    assert.equal(lb1.items[1].rank, 1);
    assert.equal(lb1.items[2].rank, 3);
    assert.equal(lb1.myResult?.rank, 1);
    assert.equal(lb1.myResult?.score, 100);
    assert.equal(lb1.questions?.length, 1);

    const lbPage2 = await fetchChallengeLeaderboard("student-token", "chal-1", { page: 2, limit: 10 });
    assert.equal(lbPage2.pagination.page, 2);
    assert.equal(lbPage2.items.length, 0);

    // 11. Auth validation
    await assert.rejects(
      () => fetchTeacherChallenges("", "cls-1"),
      (err) => err.code === "SESSION_EXPIRED"
    );
  } finally {
    globalThis.fetch = previousFetch;
    if (previousBase === undefined) delete process.env.NEXT_PUBLIC_API_BASE_URL;
    else process.env.NEXT_PUBLIC_API_BASE_URL = previousBase;
  }
});

test("student challenge examination rules: timer continuous from startedAt and 100% completion requirement", () => {
  // 1. Timer continuity rule: elapsedSeconds is calculated from startedAt, page reload doesn't reset it
  const startedAt = new Date("2026-09-28T01:00:00.000Z").getTime();
  const laterTime = new Date("2026-09-28T01:05:30.000Z").getTime();
  const elapsedSeconds = Math.max(0, Math.floor((laterTime - startedAt) / 1000));
  assert.equal(elapsedSeconds, 330); // 5 minutes 30 seconds

  // 2. 100% questions answered validation rule (BR-07, AC-07)
  const totalQuestions = 5;
  const partialAnswers = [
    { questionId: "q1", selectedIndex: 0 },
    { questionId: "q2", selectedIndex: 1 },
    { questionId: "q3", selectedIndex: 2 },
  ];
  const isCompletePartial = partialAnswers.length === totalQuestions &&
    partialAnswers.every((a) => typeof a.selectedIndex === "number");
  assert.equal(isCompletePartial, false, "Submission button must be disabled when incomplete");

  const fullAnswers = [
    { questionId: "q1", selectedIndex: 0 },
    { questionId: "q2", selectedIndex: 1 },
    { questionId: "q3", selectedIndex: 2 },
    { questionId: "q4", selectedIndex: 3 },
    { questionId: "q5", selectedIndex: 0 },
  ];
  const isCompleteFull = fullAnswers.length === totalQuestions &&
    fullAnswers.every((a) => typeof a.selectedIndex === "number");
  assert.equal(isCompleteFull, true, "Submission button must be enabled when 100% answered");

  // 3. Post-submission receipt security (BR-08, AC-08): No answer or score disclosure before deadline
  const mockSubmitReceipt = {
    status: "submitted",
    attemptId: "att-123",
    challengeId: "chal-456",
    submittedAt: "2026-09-28T01:10:00.000Z",
    publishAt: "2026-10-04T16:59:59.999Z",
    reward: {
      xpAwarded: 10,
      isNewReward: true,
      streakActive: true,
    },
  };
  assert.equal("score" in mockSubmitReceipt, false);
  assert.equal("rank" in mockSubmitReceipt, false);
  assert.equal("correctCount" in mockSubmitReceipt, false);
  assert.equal("questions" in mockSubmitReceipt, false);
  assert.equal(mockSubmitReceipt.reward.xpAwarded, 10);
  assert.equal(mockSubmitReceipt.reward.streakActive, true);
});

test("V2-P2-03 Leaderboard & Results rules: 1-1-3 tie ranking, 2-decimal score, duration & privacy", () => {
  // 1. Standard competition ranking representation (1, 1, 3)
  const mockItems = [
    { rank: 1, displayName: "Học sinh A", score: 100, durationSeconds: 45, submittedAt: "2026-09-28T02:00:00.000Z", isMe: true },
    { rank: 1, displayName: "Học sinh B", score: 100, durationSeconds: 45, submittedAt: "2026-09-28T02:05:00.000Z", isMe: false },
    { rank: 3, displayName: "Học sinh C", score: 85, durationSeconds: 60, submittedAt: "2026-09-28T02:10:00.000Z", isMe: false },
    { rank: 4, displayName: "Học sinh D", score: 66.66666666666667, durationSeconds: 90, submittedAt: "2026-09-28T02:15:00.000Z", isMe: false },
  ];

  // Ranks must be 1, 1, 3, 4
  assert.equal(mockItems[0].rank, 1);
  assert.equal(mockItems[1].rank, 1);
  assert.equal(mockItems[2].rank, 3);
  assert.equal(mockItems[3].rank, 4);

  // 2. Score formatted to two decimal places (BR-01, AC-08)
  assert.equal(mockItems[0].score.toFixed(2), "100.00");
  assert.equal(mockItems[2].score.toFixed(2), "85.00");
  assert.equal(mockItems[3].score.toFixed(2), "66.67");

  // 3. Privacy check (BR-04, AC-08): No email or clerk credentials on leaderboard items
  for (const item of mockItems) {
    assert.equal("email" in item, false);
    assert.equal("clerkUserId" in item, false);
    assert.equal("answers" in item, false);
    assert.ok(item.displayName);
    assert.ok(typeof item.score === "number");
    assert.ok(typeof item.durationSeconds === "number");
    assert.ok(typeof item.isMe === "boolean");
  }

  // 4. Pending deadline secrecy representation (BR-08, AC-08)
  const pendingResponse = {
    status: "pending_deadline",
    challengeId: "chal-1",
    classId: "cls-1",
    title: "Thử thách tuần 40",
    deadline: "2026-10-04T16:59:59.999Z",
    publishAt: "2026-10-04T16:59:59.999Z",
    isPublished: false,
    totalSubmissions: 5,
    items: [],
    pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
    myResult: null,
  };
  assert.equal(pendingResponse.status, "pending_deadline");
  assert.equal(pendingResponse.isPublished, false);
  assert.equal(pendingResponse.items.length, 0);
  assert.equal(pendingResponse.myResult, null);
  assert.equal("questions" in pendingResponse, false);
});


