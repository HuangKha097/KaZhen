import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createChallengeAutosave } from '../app/challenge-autosave.ts';

const answer = (questionId, selectedIndex) => ({ questionId, selectedIndex });
const attempt = (revision = 1, answers = []) => ({ revision, answers, status: 'in_progress' });
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };

test('sequential choices save the full draft and survive server reload', async () => {
  let stored = attempt();
  const autosave = createChallengeAutosave(stored, async (revision, answers) => {
    assert.equal(revision, stored.revision);
    stored = attempt(revision + 1, structuredClone(answers));
    return stored;
  }, async () => stored);
  autosave.select('q1', 0); await autosave.flush();
  autosave.select('q2', 1); await autosave.flush();
  autosave.select('q3', 0); await autosave.flush();
  assert.deepEqual(stored.answers, [answer('q1', 0), answer('q2', 1), answer('q3', 0)]);
  const resumed = createChallengeAutosave(stored, async () => { throw Error('No save expected'); }, async () => stored);
  assert.deepEqual(resumed.answers, stored.answers);
  assert.equal(resumed.isDirty, false);
});

test('rapid edits are serialized and edits made during an in-flight save win', async () => {
  let stored = attempt(); const gate = deferred(); const requests = []; let active = 0, maxActive = 0;
  const autosave = createChallengeAutosave(stored, async (revision, answers) => {
    active++; maxActive = Math.max(maxActive, active);
    requests.push({ revision, answers: structuredClone(answers) });
    if (requests.length === 1) await gate.promise;
    assert.equal(revision, stored.revision);
    stored = attempt(revision + 1, structuredClone(answers)); active--; return stored;
  }, async () => stored);
  autosave.select('q1', 0); autosave.select('q2', 1); autosave.select('q1', 1);
  assert.equal(autosave.isDirty, true); assert.equal(requests.length, 1);
  gate.resolve(); await autosave.flush();
  assert.equal(maxActive, 1); assert.deepEqual(requests.map(r => r.revision), [1, 2]);
  assert.deepEqual(stored.answers, [answer('q1', 1), answer('q2', 1)]);
  assert.equal(autosave.isDirty, false);
});

test('network failure retains every unsaved answer for retry and never reports saved', async () => {
  let stored = attempt(4, [answer('q1', 0)]), fail = true; const statuses = [];
  const autosave = createChallengeAutosave(stored, async (revision, answers) => {
    if (fail) throw new TypeError('Offline');
    stored = attempt(revision + 1, structuredClone(answers)); return stored;
  }, async () => stored, state => statuses.push(state.status));
  autosave.select('q2', 1); await assert.rejects(autosave.flush(), TypeError);
  autosave.select('q3', 0); await assert.rejects(autosave.flush(), TypeError);
  assert.equal(autosave.isDirty, true); assert.equal(statuses.at(-1), 'error');
  fail = false; await autosave.flush();
  assert.deepEqual(stored.answers, [answer('q1', 0), answer('q2', 1), answer('q3', 0)]);
  assert.equal(statuses.at(-1), 'saved');
});

test('revision conflict merges current server answers with only local pending edits', async () => {
  let stored = attempt(2, [answer('q1', 1), answer('q2', 1)]); const revisions = [];
  const autosave = createChallengeAutosave(attempt(1, [answer('q1', 0)]), async (revision, answers) => {
    revisions.push(revision);
    if (revision !== stored.revision) throw { statusCode: 409, code: 'CHALLENGE_ATTEMPT_REVISION_CONFLICT' };
    stored = attempt(revision + 1, structuredClone(answers)); return stored;
  }, async () => structuredClone(stored));
  autosave.select('q3', 0); await autosave.flush();
  assert.deepEqual(revisions, [1, 2]);
  assert.deepEqual(stored.answers, [answer('q1', 1), answer('q2', 1), answer('q3', 0)]);
});

test('submitted attempts and persistent conflicts stop retries without false saved state', async () => {
  for (const error of [{ statusCode: 409, code: 'CHALLENGE_ATTEMPT_ALREADY_SUBMITTED' },
    { statusCode: 409, code: 'CHALLENGE_ATTEMPT_REVISION_CONFLICT' }]) {
    let saves = 0;
    const autosave = createChallengeAutosave(attempt(), async () => { saves++; throw error; }, async () => attempt());
    autosave.select('q1', 0); await assert.rejects(autosave.flush(), e => e.code === error.code);
    assert.ok(saves <= 2); assert.equal(autosave.isDirty, true);
  }
});
