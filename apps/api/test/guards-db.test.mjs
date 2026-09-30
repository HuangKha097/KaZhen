import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import mongoose from 'mongoose';
import { UserSchema } from '../dist/users/schemas/user.schema.js';
import { UsersRepository } from '../dist/users/users.repository.js';
import { UsersService } from '../dist/users/users.service.js';
import { assertFixtureDatabase } from '../dist/database/database-config.js';

test('P1-05 Atlas teacher role assignment & DB lifecycle in isolated namespace', { timeout: 60000 }, async () => {
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing production fixture.');
  process.loadEnvFile(new URL('../.env', import.meta.url));
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing production fixture.');

  const dbName = `kazhen_test_p105_${Date.now().toString(36)}_${randomBytes(3).toString('hex')}`;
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

    const UserModel = connection.model('User', UserSchema);
    await UserModel.createCollection();
    await UserModel.createIndexes();

    const repository = new UsersRepository(UserModel);
    const service = new UsersService(repository);

    // 1. Initial user creation via findOrCreateFromClerk
    const alice = await service.findOrCreateFromClerk('user_alice_test');
    assert.equal(alice.role, 'student', 'First login must always initialize as student');
    assert.equal(alice.status, 'active');
    recordedSteps.push({ step: 'initial_signup', clerkUserId: 'user_alice_test', role: alice.role });

    const bob = await service.findOrCreateFromClerk('user_bob_test');
    assert.equal(bob.role, 'student', 'Subsequent user must initialize as student');
    recordedSteps.push({ step: 'second_signup', clerkUserId: 'user_bob_test', role: bob.role });

    // 2. Assign teacher role via service / repository
    const promotedAlice = await service.assignRole('user_alice_test', 'teacher');
    assert.equal(promotedAlice.role, 'teacher');
    const freshAlice = await repository.findByClerkId('user_alice_test');
    assert.equal(freshAlice.role, 'teacher', 'Persisted role in Atlas must be teacher');
    recordedSteps.push({ step: 'service_role_assignment', clerkUserId: 'user_alice_test', role: freshAlice.role });

    const scriptPath = resolve(import.meta.dirname, '../scripts/assign-role.mjs');
    const cliResult = spawnSync(
      process.execPath,
      [scriptPath, 'user_bob_test', 'teacher'],
      {
        env: {
          ...process.env,
          MONGODB_DB_NAME: dbName,
        },
        encoding: 'utf8',
      }
    );
    assert.equal(cliResult.status, 0, `CLI assign-role failed: ${cliResult.stderr || cliResult.stdout}`);
    assert.ok(cliResult.stdout.includes('[ROLE ASSIGNMENT SUCCESS]'));

    const freshBob = await repository.findByClerkId('user_bob_test');
    assert.equal(freshBob.role, 'teacher', 'CLI assign-role must persist teacher role in Atlas');
    recordedSteps.push({ step: 'cli_role_assignment', clerkUserId: 'user_bob_test', role: freshBob.role });

    // 4. Webhook update must NEVER overwrite or revert teacher role
    await repository.updateFromWebhook(
      'user_alice_test',
      { displayName: 'Alice Teacher M.Ed', locale: 'en' },
      undefined,
      1000
    );
    const updatedAlice = await repository.findByClerkId('user_alice_test');
    assert.equal(updatedAlice.displayName, 'Alice Teacher M.Ed');
    assert.equal(updatedAlice.locale, 'en');
    assert.equal(updatedAlice.role, 'teacher', 'Webhook update must never revert teacher role to student');
    recordedSteps.push({ step: 'webhook_non_reversion', clerkUserId: 'user_alice_test', role: updatedAlice.role });

    // 5. Demote Bob back to student
    const demotedBob = await service.assignRole('user_bob_test', 'student');
    assert.equal(demotedBob.role, 'student');
    const freshDemotedBob = await repository.findByClerkId('user_bob_test');
    assert.equal(freshDemotedBob.role, 'student');
    recordedSteps.push({ step: 'role_demotion', clerkUserId: 'user_bob_test', role: freshDemotedBob.role });

    // 6. Deleted user tombstone: cannot assign role to deleted user
    await repository.deleteFromWebhook('user_bob_test', undefined, 2000);
    const deletedBob = await repository.findByClerkId('user_bob_test');
    assert.equal(deletedBob.status, 'deleted');

    await assert.rejects(
      async () => {
        await service.assignRole('user_bob_test', 'teacher');
      },
      /Cannot assign role to a deleted account/
    );

    // CLI assign-role must also reject deleted user
    const cliDeletedResult = spawnSync(
      process.execPath,
      [scriptPath, 'user_bob_test', 'teacher'],
      {
        env: {
          ...process.env,
          MONGODB_DB_NAME: dbName,
        },
        encoding: 'utf8',
      }
    );
    assert.equal(cliDeletedResult.status, 1);
    assert.ok(cliDeletedResult.stderr.includes('Cannot assign role to deleted user account'));
    recordedSteps.push({ step: 'deleted_user_rejected', clerkUserId: 'user_bob_test', rejected: true });

    // 7. Invalid role rejected by repository and CLI
    await assert.rejects(
      async () => {
        await service.assignRole('user_alice_test', 'superadmin');
      },
      /Invalid role "superadmin"/
    );

    const cliInvalidResult = spawnSync(
      process.execPath,
      [scriptPath, 'user_alice_test', 'admin'],
      {
        env: {
          ...process.env,
          MONGODB_DB_NAME: dbName,
        },
        encoding: 'utf8',
      }
    );
    assert.equal(cliInvalidResult.status, 1);
    assert.ok(cliInvalidResult.stderr.includes('Invalid role "admin"'));
    recordedSteps.push({ step: 'invalid_role_rejected', rejected: true });

    passed = true;
  } finally {
    if (owned && connection.name === dbName && /^kazhen_test_p105_[a-z0-9]+_[a-f0-9]{6}$/.test(dbName)) {
      await connection.dropDatabase();
      cleaned = (await connection.db.listCollections().toArray()).length === 0;
    }
    await connection.close();

    await writeFile(
      new URL('../../../docs/validation/P1-05-db-evidence.json', import.meta.url),
      JSON.stringify(
        {
          recordedAt: new Date().toISOString(),
          database: dbName,
          passed,
          cleanup: cleaned,
          steps: recordedSteps,
          scope: 'Live MongoDB Atlas verification for P1-05 Guards, teacher role assignment, non-reversion and tombstone refusal',
        },
        null,
        2
      ) + '\n'
    );
  }

  assert.equal(cleaned, true, 'Test database must be dropped cleanly');
  assert.equal(passed, true, 'All verification steps must pass');
});
