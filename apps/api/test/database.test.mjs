import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existsSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import { NestFactory } from '@nestjs/core';
import { databaseConfig, assertFixtureDatabase } from '../dist/database/database-config.js';
import { FoundationIndexesService } from '../dist/database/foundation-indexes.service.js';
import { TransactionService } from '../dist/database/transaction.service.js';
import { UsersRepository } from '../dist/users/users.repository.js';
import { ClassesRepository } from '../dist/classes/classes.repository.js';
import { MembershipsRepository } from '../dist/classes/memberships.repository.js';
import { WebhookReceiptsRepository } from '../dist/webhooks/webhook-receipts.repository.js';
import { WebhooksService } from '../dist/webhooks/webhooks.service.js';
import { SpikeService } from '../dist/spike/spike.service.js';
import { MediaService } from '../dist/media/media.service.js';
import { getConnectionToken } from '@nestjs/mongoose';

test('P1-02 production and fixture guards (no network)', async () => {
  const configured = { MONGODB_URI: 'mongodb://localhost/fixture-only', NODE_ENV: 'production' };
  for (const name of [undefined, 'kazhen_dev', 'kazhen_test_example', 'kazhen_restore_drill']) {
    assert.throws(() => databaseConfig({ ...configured, MONGODB_DB_NAME: name }));
  }
  assert.throws(() => databaseConfig({ ...configured, MONGODB_DB_NAME: 'app', ENABLE_DB_FIXTURES: 'true' }));
  assert.equal(databaseConfig({ ...configured, MONGODB_DB_NAME: 'app' }).dbName, 'app');
  for (const env of [{}, { ENABLE_DB_FIXTURES: 'true', NODE_ENV: 'production' }]) assert.throws(() => assertFixtureDatabase('kazhen_test_example', env));
  assert.throws(() => assertFixtureDatabase('kazhen_dev', { ENABLE_DB_FIXTURES: 'true' }));
  assertFixtureDatabase('kazhen_test_example', { ENABLE_DB_FIXTURES: 'true', NODE_ENV: 'test' });
  const previous = process.env.ENABLE_DB_FIXTURES;
  delete process.env.ENABLE_DB_FIXTURES;
  try {
    const spike = new SpikeService({ name: 'kazhen_dev' }, {}, {});
    for (const method of ['testRollback', 'testCommit', 'testConcurrency']) await assert.rejects(() => spike[method](), /Fixtures require/);
    await assert.rejects(() => MediaService.prototype.setMembershipStatus.call({ membershipModel: { db: { name: 'kazhen_dev' } } }, 'class', 'user', 'approved'), /Fixtures require/);
  } finally { if (previous !== undefined) process.env.ENABLE_DB_FIXTURES = previous; }
});

test('P1-02 Atlas foundations — isolated database', { timeout: 120000 }, async t => {
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing fixture suite in production.');
  const envFile = new URL('../.env', import.meta.url);
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing production environment.');
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI required: live DB validation cannot be skipped.');
  const originalDbName = process.env.MONGODB_DB_NAME ?? 'kazhen_dev';
  const dbName = 'kazhen_test_p102_' + Date.now().toString(36) + '_' + randomBytes(3).toString('hex');
  assert.notEqual(dbName, originalDbName);
  process.env.NODE_ENV = 'test';
  process.env.ENABLE_DB_FIXTURES = 'true';
  process.env.MONGODB_DB_NAME = dbName;
  const config = databaseConfig();
  assertFixtureDatabase(config.dbName);

  let control;
  try { control = await mongoose.createConnection(config.uri, { dbName, autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 15000 }).asPromise(); }
  catch (error) { throw new Error(`Atlas connection failed (${error.name}); credentials omitted.`); }
  let owned = false;
  let app;
  const evidence = { recordedAt: new Date().toISOString(), database: dbName, originalDatabaseUsedForFixtures: false, groups: [], indexes: [], cleanup: false };
  let successful = false;
  try {
    assert.equal(control.name, dbName);
    assert.deepEqual(await control.db.listCollections().toArray(), [], 'Refuse to seed a pre-existing database');
    owned = true;
    const { AppModule } = await import('../dist/app.module.js');
    app = await NestFactory.createApplicationContext(AppModule, { logger: false, abortOnError: false });
    const connection = app.get(getConnectionToken());
    assert.equal(connection.name, dbName);
    const indexes = app.get(FoundationIndexesService);
    const users = app.get(UsersRepository);
    const classes = app.get(ClassesRepository);
    const memberships = app.get(MembershipsRepository);
    const receipts = app.get(WebhookReceiptsRepository);
    const transactions = app.get(TransactionService);
    const User = connection.model('User');
    const Receipt = connection.model('WebhookReceipt');
    const Membership = connection.model('ClassMembership');
    async function group(name, work) {
      await t.test(name, async () => { await work(); evidence.groups.push({ name, passed: true }); });
    }
    await group('startup creates real indexes; repeated ensure is additive and idempotent', async () => {
      evidence.indexes = await indexes.verify();
      assert.deepEqual(evidence.indexes.map(item => item.collection).sort(), [
        'activities', 'classes', 'classmemberships', 'lessons', 'lessonversions', 'users', 'webhookreceipts',
      ]);
      assert.deepEqual(await indexes.ensure(), evidence.indexes);
      assert.ok(evidence.indexes.find(item => item.collection === 'classmemberships').indexes.some(item => JSON.stringify(item.key) === '{"classId":1,"status":1}'));
      await User.collection.createIndex({ displayName: 1 }, { name: 'fixture_extra_index' });
      await indexes.ensure();
      assert.ok((await User.listIndexes()).some(item => item.name === 'fixture_extra_index'));
      await User.collection.dropIndex('fixture_extra_index');
    });
    await group('database unique indexes reject races in all four collections', async () => {
      const factories = [
        () => User.create({ clerkUserId: 'fixture_unique' }),
        () => classes.create({ teacherId: 'fixture_teacher', code: 'fixture_unique', name: 'Fixture', status: 'fixture' }),
        () => memberships.create({ userId: 'fixture_unique', classId: 'fixture_class' }),
        () => receipts.create({ provider: 'clerk', eventId: 'fixture_unique', payloadHash: 'fixture', status: 'processed' }),
      ];
      for (const create of factories) {
        const results = await Promise.allSettled(Array.from({ length: 5 }, create));
        assert.equal(results.filter(item => item.status === 'fulfilled').length, 1);
        assert.equal(results.filter(item => item.status === 'rejected' && item.reason.code === 11000).length, 4);
      }
      await receipts.create({ provider: 'fixture_other_provider', eventId: 'fixture_unique', payloadHash: 'fixture', status: 'processed' });
      await memberships.create({ userId: 'fixture_unique', classId: 'fixture_other_class' });
    });
    await group('no password fields persisted; required fields, enums and audit history validated', async () => {
      for (const field of ['password', 'passwordHash', 'hashedPassword', 'username']) {
        await assert.rejects(async () => User.create({ clerkUserId: 'fixture_password', [field]: 'not-a-real-password' }), /not in schema|strict/i);
        await assert.rejects(async () => User.updateOne({ clerkUserId: 'fixture_unique' }, { $set: { [field]: 'not-a-real-password' } }), /not in schema|strict/i);
        assert.equal(await User.collection.countDocuments({ [field]: { $exists: true } }), 0);
      }
      const created = await users.findOrCreateFromClerk('fixture_profile');
      assert.equal(created.role, 'student'); assert.equal(created.locale, 'vi');
      assert.equal((await users.findOrCreateFromClerk('fixture_profile')).id, created.id);
      await assert.rejects(() => users.updateFromWebhook('fixture_profile', { locale: 'invalid' }), /validation/i);
      await assert.rejects(() => classes.create({ teacherId: 'fixture', name: 'Fixture', status: 'fixture' }), /validation/i);
      await assert.rejects(() => memberships.create({ userId: 'fixture', classId: 'fixture', status: 'invalid' }), /validation/i);
      const history = [{ status: 'approved', changedAt: new Date(), changedBy: 'fixture_teacher' }];
      await memberships.create({ userId: 'fixture_audit', classId: 'fixture_class', status: 'approved', statusHistory: history });
      assert.equal((await memberships.find('fixture_audit', 'fixture_class')).statusHistory[0].changedBy, 'fixture_teacher');
      await assert.rejects(() => memberships.create({ userId: 'fixture_bad_audit', classId: 'fixture_class', statusHistory: [{ status: 'approved' }] }), /validation/i);
    });
    await group('transaction rollback and commit span repositories; sessions end', async () => {
      let seenSession;
      await assert.rejects(() => transactions.run(async session => {
        seenSession = session;
        await users.findOrCreateFromClerk('fixture_rollback', session);
        await receipts.create({ provider: 'clerk', eventId: 'fixture_rollback', payloadHash: 'fixture', status: 'processed' }, session);
        assert.ok(await users.findByClerkId('fixture_rollback', session));
        assert.equal(await users.findByClerkId('fixture_rollback'), null);
        throw new Error('fixture_abort');
      }), /fixture_abort/);
      assert.equal(seenSession.hasEnded, true);
      assert.equal(await users.findByClerkId('fixture_rollback'), null);
      assert.equal(await receipts.find('clerk', 'fixture_rollback'), null);
      await transactions.run(async session => {
        seenSession = session;
        await users.findOrCreateFromClerk('fixture_commit', session);
        const classroom = await classes.create({ teacherId: 'fixture_teacher', code: 'fixture_commit', name: 'Fixture', status: 'fixture' }, session);
        await memberships.create({ userId: 'fixture_commit', classId: classroom.id }, session);
        await receipts.create({ provider: 'clerk', eventId: 'fixture_commit', payloadHash: 'fixture', status: 'processed' }, session);
      });
      assert.equal(seenSession.hasEnded, true);
      assert.ok(await users.findByClerkId('fixture_commit'));
      assert.ok(await receipts.find('clerk', 'fixture_commit'));
      assert.ok(await memberships.find('fixture_commit', (await classes.findByCode('fixture_commit')).id));
    });
    await group('database failure rolls back preceding write; next transaction works', async () => {
      await assert.rejects(() => transactions.run(async session => {
        await users.findOrCreateFromClerk('fixture_failure', session);
        await receipts.create({ provider: 'clerk', eventId: 'fixture_commit', payloadHash: 'fixture', status: 'processed' }, session);
      }), error => error.code === 11000);
      assert.equal(await users.findByClerkId('fixture_failure'), null);
      await transactions.run(session => users.findOrCreateFromClerk('fixture_after_failure', session));
      assert.ok(await users.findByClerkId('fixture_after_failure'));
    });
    await group('existing webhook flow uses repositories and atomic transaction without contract change', async () => {
      const service = app.get(WebhooksService);
      const event = { type: 'user.created', data: { id: 'fixture_webhook', first_name: 'Fixture' } };
      assert.equal((await service.processClerkWebhook(event, 'fixture_webhook', JSON.stringify(event))).processed, true);
      assert.equal((await service.processClerkWebhook(event, 'fixture_webhook', JSON.stringify(event))).duplicate, true);
      assert.equal(await Receipt.countDocuments({ provider: 'clerk', eventId: 'fixture_webhook' }), 1);
      assert.ok(await users.findByClerkId('fixture_webhook'));
    });
    await group('verification catches missing indexes and unapproved TTL', async () => {
      await Membership.collection.dropIndex('classId_1_status_1');
      await assert.rejects(() => indexes.verify(), /missing or incompatible/);
      await indexes.ensure();
      await Receipt.collection.createIndex({ createdAt: 1 }, { expireAfterSeconds: 86400, name: 'fixture_forbidden_ttl' });
      await assert.rejects(() => indexes.verify(), /Unapproved TTL/);
      await Receipt.collection.dropIndex('fixture_forbidden_ttl');
      evidence.indexes = await indexes.verify();
    });
    successful = evidence.groups.length === 7;
  } finally {
    if (app) await app.close();
    if (owned) {
      assertFixtureDatabase(control.name);
      assert.equal(control.name, dbName);
      await control.dropDatabase();
      assert.deepEqual(await control.db.listCollections().toArray(), []);
      evidence.cleanup = true;
    }
    await control.close();
    if (successful && evidence.cleanup) await writeFile(new URL('../../../docs/validation/P1-02-db-evidence.json', import.meta.url), JSON.stringify(evidence, null, 2) + '\n');
  }
});
