import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createChallengeSubmission } from '../app/challenge-submission.ts';

const answers = () => [{ questionId: 'q1', selectedIndex: 0 }];
const receipt = { status: 'submitted', attemptId: 'attempt1', challengeId: 'challenge1',
  submittedAt: '2026-10-04T08:00:00.000Z', publishAt: '2026-10-04T09:00:00.000Z',
  reward: { xpAwarded: 10, isNewReward: true, streakActive: true } };

test('lost response after commit retries the same operation and frozen answers', async () => {
  const requests = [];
  const submission = createChallengeSubmission(async (key, snapshot) => {
    requests.push({ key, answers: structuredClone(snapshot) });
    if (requests.length === 1) throw new TypeError('Response lost after server commit');
    return { ...receipt, reward: { ...receipt.reward, xpAwarded: 0, isNewReward: false } };
  });
  const selected = answers();
  await assert.rejects(submission.submit(selected), /Response lost/);
  assert.equal(submission.isUnconfirmed, true);
  selected[0].selectedIndex = 1;
  const result = await submission.submit(selected);
  assert.equal(requests[0].key, requests[1].key);
  assert.deepEqual(requests[1].answers, answers());
  assert.equal(result.reward.isNewReward, false);
  assert.equal(submission.isUnconfirmed, false);
  assert.deepEqual(await submission.submit(selected), result);
  assert.equal(requests.length, 2);
});

test('concurrent submit clicks share one request and one receipt', async () => {
  let calls = 0;
  let resolveRequest;
  const submission = createChallengeSubmission(() => {
    calls++;
    return new Promise(resolve => { resolveRequest = resolve; });
  });
  const first = submission.submit(answers());
  const second = submission.submit(answers());
  assert.equal(first, second);
  await Promise.resolve();
  assert.equal(calls, 1);
  resolveRequest(receipt);
  assert.equal(await first, receipt);
  assert.equal(await second, receipt);
});

test('definitive validation error permits corrected answers with a new operation', async () => {
  const requests = [];
  const submission = createChallengeSubmission(async (key, snapshot) => {
    requests.push({ key, answers: structuredClone(snapshot) });
    if (requests.length === 1) throw { statusCode: 400, code: 'CHALLENGE_INCOMPLETE' };
    return receipt;
  });
  await assert.rejects(submission.submit([]), error => error.statusCode === 400);
  assert.equal(submission.isUnconfirmed, false);
  await submission.submit(answers());
  assert.notEqual(requests[0].key, requests[1].key);
  assert.deepEqual(requests[1].answers, answers());
});

test('5xx keeps the unresolved operation; success is never synthesized from an error', async () => {
  const keys = [];
  const submission = createChallengeSubmission(async key => {
    keys.push(key);
    throw { statusCode: 503, code: 'SERVICE_UNAVAILABLE' };
  });
  for (let i = 0; i < 2; i++) {
    await assert.rejects(submission.submit(answers()), error => error.statusCode === 503);
    assert.equal(submission.isUnconfirmed, true);
  }
  assert.equal(keys[0], keys[1]);
});
