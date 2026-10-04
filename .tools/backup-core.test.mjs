import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BSON, seal, unseal, documentHash, canonical, assertIsolatedTarget, normalizedIndexes } from './backup-core.mjs';
import { retentionPlan, maintainArtifacts } from './backup-retention.mjs';

const key = 'ab'.repeat(32);
const docs = [{ _id: new BSON.ObjectId(), date: new Date('2026-10-04T00:00:00Z'),
  long: BSON.Long.fromString('9223372036854775807'), int: new BSON.Int32(1), double: new BSON.Double(1),
  decimal: BSON.Decimal128.fromString('1.2300'), bytes: new BSON.Binary(Buffer.from([0, 1, 255])),
  privateAnswer: 'PRIVATE_ANSWER_CANARY' }];
const snapshot = { manifest: { version: '2.0', sourceDatabase: 'kazhen_dev' },
  data: { weeklychallenges: { docs, indexes: [], hash: documentHash(docs) } } };

test('AES-GCM authenticates ciphertext and canonical EJSON preserves BSON types', () => {
  const bytes = seal(snapshot, key);
  assert(!bytes.toString().includes('PRIVATE_ANSWER_CANARY'));
  assert(!bytes.toString().includes(key));
  assert.equal(canonical(unseal(bytes, key).data.weeklychallenges.docs), canonical(docs));
  assert.throws(() => unseal(bytes, 'cd'.repeat(32)));
  const changed = JSON.parse(bytes.toString());
  changed.ciphertext = (changed.ciphertext.startsWith('00') ? '01' : '00') + changed.ciphertext.slice(2);
  assert.throws(() => unseal(Buffer.from(JSON.stringify(changed)), key));
  assert.throws(() => seal(snapshot, key + 'zz'));
  const wrongHash = structuredClone(snapshot);
  wrongHash.data.weeklychallenges.hash = '0'.repeat(64);
  assert.throws(() => unseal(seal(wrongHash, key), key));
});

test('isolated restore refuses active/source/system/overlong targets and missing opt-in', () => {
  const previous = process.env.ENABLE_DB_FIXTURES;
  try {
    process.env.ENABLE_DB_FIXTURES = 'true';
    assert.doesNotThrow(() => assertIsolatedTarget('kazhen_test_p303_a', 'kazhen_dev'));
    for (const name of ['kazhen_dev', 'admin', 'kazhen_test_p303_a', `kazhen_test_${'a'.repeat(30)}`]) {
      assert.throws(() => assertIsolatedTarget(name, name === 'kazhen_test_p303_a' ? name : 'kazhen_dev'));
    }
    process.env.ENABLE_DB_FIXTURES = 'false';
    assert.throws(() => assertIsolatedTarget('kazhen_test_p303_a', 'kazhen_dev'));
  } finally {
    if (previous === undefined) delete process.env.ENABLE_DB_FIXTURES;
    else process.env.ENABLE_DB_FIXTURES = previous;
  }
});

test('index definitions preserve compound ordering, partial filter, TTL and collation', () => {
  const definition = { v: 2, key: { challengeId: 1, score: -1, durationSeconds: 1 },
    name: 'rank', unique: true, partialFilterExpression: { status: 'submitted' },
    collation: { locale: 'en', strength: 2 }, expireAfterSeconds: 3600 };
  assert.deepEqual(normalizedIndexes([definition]), [{ ...definition, v: undefined }].map(({v,...rest})=>rest));
  assert.deepEqual(Object.keys(normalizedIndexes([definition])[0].key), ['challengeId','score','durationSeconds']);
});

test('retention is a count of successful snapshots, independent of file age', () => {
  const input = Array.from({ length: 8 }, (_, i) => ({ id: i, created_at: new Date(1000 * i).toISOString() }));
  assert.deepEqual(retentionPlan(input).keep.map(a => a.id), [7,6,5,4,3,2,1]);
  assert.deepEqual(retentionPlan(input).remove.map(a => a.id), [0]);
  assert.equal(retentionPlan(input.slice(0,2)).keep.length, 2);
});

test('retention deletes only successful own-workflow artifacts; failed/foreign remain untouched', async () => {
  let artifacts = Array.from({ length: 10 }, (_, i) => ({ id: i + 1,
    name: `kazhen-backup-preview-kazhen_dev-${i+1}-1`, workflow_run: { id: i+1 },
    expired: false, created_at: new Date(Date.now() - (10-i)*1000).toISOString(), size_in_bytes: 100 }));
  const deleted = [];
  const request = async (url, options) => {
    const route = url.slice('https://api.github.com/repos/owner/repo'.length).replace(/^\//, '');
    let result;
    if (route === '') result = { private: true };
    else if (route.startsWith('actions/artifacts?')) result = { artifacts };
    else if (options.method === 'DELETE') {
      const id = Number(route.split('/').at(-1)); deleted.push(id); artifacts = artifacts.filter(a=>a.id!==id);
      return { ok:true, status:204 };
    } else if (route.includes('/jobs?')) {
      const id = Number(route.split('/')[2]);
      result = { jobs: [{ name:'Backup and Encrypt MongoDB Atlas', conclusion:id===10 ? 'failure':'success' }] };
    } else {
      const id = Number(route.split('/').at(-1));
      result = { id, path:id===9 ? '.github/workflows/unrelated.yml':'.github/workflows/backup.yml',
        run_attempt:1, head_repository:{full_name:'owner/repo'} };
    }
    return {ok:true,status:200,json:async()=>result};
  };
  const result = await maintainArtifacts({ repository:'owner/repo', token:'fixture', scope:'preview-kazhen_dev', request });
  assert.deepEqual(deleted, [1]);
  assert.equal(result.successfulCopies, 7);
  assert(artifacts.some(a=>a.id===9)); assert(artifacts.some(a=>a.id===10));
});
