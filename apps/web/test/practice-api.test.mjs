import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  completePracticeAttempt,
  fetchStudentProgress,
  generateOperationKey,
  listPracticeAttempts,
} from '../app/practice-api.ts';

test('student UI client preserves history pagination and reads saved completion/progress', async () => {
  const previousFetch = globalThis.fetch;
  const previousBase = process.env.NEXT_PUBLIC_API_BASE_URL;
  const requests = [];
  process.env.NEXT_PUBLIC_API_BASE_URL = 'https://api.example.test/api/v1';
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options });
    if (url.includes('/practice-attempts?')) {
      return Response.json({ data: [{ id: 'saved-attempt', status: 'completed', scoreFormatted: '85.00' }], meta: { page: 2, limit: 20, total: 21, totalPages: 2 } });
    }
    if (url.endsWith('/complete')) {
      return Response.json({ data: { attempt: { id: 'saved-attempt', status: 'completed' }, scoreFormatted: '85.00', xpAwarded: 10, totalXp: 20, progress: { correctUnits: 17, totalUnits: 20 } } });
    }
    if (url.endsWith('/me/progress')) {
      return Response.json({ data: { totalXp: 20, currentStreak: 3, hasCompletedToday: true } });
    }
    throw new Error(`Unexpected URL ${url}`);
  };

  try {
    assert.notEqual(generateOperationKey('start'), generateOperationKey('start'));
    const history = await listPracticeAttempts('token', { page: 2, limit: 20 });
    assert.equal(history.data[0].id, 'saved-attempt');
    assert.equal(history.meta.totalPages, 2);
    const completion = await completePracticeAttempt('token', 'saved-attempt', 'completion-key');
    assert.equal(completion.attempt.status, 'completed');
    assert.equal(completion.totalXp, 20);
    assert.equal(JSON.parse(requests[1].options.body).operationKey, 'completion-key');
    const progress = await fetchStudentProgress('token');
    assert.equal(progress.currentStreak, 3);
    assert.ok(requests.every(({ options }) => options.headers.Authorization === 'Bearer token'));
    assert.ok(requests.every(({ options }) => options.cache === 'no-store'));
  } finally {
    globalThis.fetch = previousFetch;
    if (previousBase === undefined) delete process.env.NEXT_PUBLIC_API_BASE_URL;
    else process.env.NEXT_PUBLIC_API_BASE_URL = previousBase;
  }
});
