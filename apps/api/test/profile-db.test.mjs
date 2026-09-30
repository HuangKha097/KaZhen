import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import mongoose from 'mongoose';
import { UserSchema } from '../dist/users/schemas/user.schema.js';
import { UsersRepository } from '../dist/users/users.repository.js';
import { UsersService } from '../dist/users/users.service.js';
import { assertFixtureDatabase } from '../dist/database/database-config.js';

test('P1-03 Atlas profile persistence in isolated namespace', {timeout:60000}, async () => {
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing production fixture.');
  process.loadEnvFile(new URL('../.env', import.meta.url));
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing production fixture.');
  const dbName = `kazhen_test_p103_${Date.now().toString(36)}_${randomBytes(3).toString('hex')}`;
  assert.notEqual(dbName, process.env.MONGODB_DB_NAME);
  assertFixtureDatabase(dbName, {NODE_ENV:'test', ENABLE_DB_FIXTURES:'true'});
  const connection = await mongoose.createConnection(process.env.MONGODB_URI, {dbName, autoCreate:false, autoIndex:false, serverSelectionTimeoutMS:15000}).asPromise();
  let owned = false;
  let passed = false;
  let cleaned = false;
  try {
    assert.equal(connection.name, dbName);
    assert.deepEqual(await connection.db.listCollections().toArray(), []);
    owned = true;
    const Model = connection.model('User', UserSchema);
    await Model.createCollection(); await Model.createIndexes();
    const repository = new UsersRepository(Model);
    const service = new UsersService(repository);
    const a = await service.findOrCreateFromClerk('fixture_a');
    const b = await service.findOrCreateFromClerk('fixture_b');
    const updated = await service.updateProfile('fixture_a', {displayName:'Tên 中文', locale:'en', role:'teacher', password:'not-stored'});
    assert.equal(updated.id, a.id);
    assert.equal(updated.role, 'student');
    await service.updateProfile('fixture_a', {displayName:''});
    const freshService = new UsersService(new UsersRepository(Model));
    const reloaded = await freshService.findOrCreateFromClerk('fixture_a');
    assert.equal(reloaded.id, a.id);
    assert.equal(reloaded.locale, 'en');
    assert.equal(reloaded.displayName, '');
    assert.equal((await freshService.findByClerkId('fixture_b')).id, b.id);
    assert.equal((await freshService.findByClerkId('fixture_b')).locale, 'vi');
    assert.equal(await Model.countDocuments({password:{$exists:true}}), 0);
    await assert.rejects(() => service.updateProfile('fixture_a', {locale:'invalid'}));
    await repository.deleteFromWebhook('fixture_a');
    await assert.rejects(() => service.updateProfile('fixture_a', {displayName:'restore'}));
    assert.equal((await repository.findByClerkId('fixture_a')).status, 'deleted');
    passed = true;
  } finally {
    if (owned && connection.name === dbName && /^kazhen_test_p103_[a-z0-9]+_[a-f0-9]{6}$/.test(dbName)) {
      await connection.dropDatabase();
      cleaned = (await connection.db.listCollections().toArray()).length === 0;
    }
    await connection.close();
    await writeFile(new URL('../../../docs/validation/P1-03-profile-db-evidence.json', import.meta.url), JSON.stringify({recordedAt:new Date().toISOString(),database:dbName,passed,cleanup:cleaned,scope:'Repository persistence only; no live Clerk sign-in'}, null, 2)+'\n');
  }
  assert.equal(cleaned,true);
});
