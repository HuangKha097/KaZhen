import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createChallenge,
  fetchChallengeAttempt,
  fetchTeacherChallenge,
  fetchTeacherChallenges,
  formatChallengeError,
  formatVietnamDateTime,
  getVietnamIsoWeekAndYear,
  getVietnamWeekDateRange,
  publishChallenge,
  saveChallengeAnswers,
  startChallengeAttempt,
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

  // Human-readable formatting in VI and EN
  const formattedVi = formatVietnamDateTime("2026-09-27T17:00:00.000Z", "vi");
  assert.ok(formattedVi.includes("28/09/2026") || formattedVi.includes("00:00"));
  assert.ok(formattedVi.includes("(UTC+7)"));

  const formattedEn = formatVietnamDateTime("2026-09-27T17:00:00.000Z", "en");
  assert.ok(formattedEn.includes("(UTC+7)"));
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
  ];

  for (const code of codes) {
    const vi = formatChallengeError(code, "Default message", "vi");
    const en = formatChallengeError(code, "Default message", "en");
    assert.notEqual(vi, "");
    assert.notEqual(en, "");
    assert.notEqual(vi, en, `VI and EN should differ for code ${code}`);
  }

  // Fallback
  assert.equal(
    formatChallengeError("UNKNOWN_ERROR", "Custom server error", "vi"),
    "Custom server error"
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

    // 9. Auth validation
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
