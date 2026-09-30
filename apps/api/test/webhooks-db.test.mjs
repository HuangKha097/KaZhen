import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import mongoose from 'mongoose';
import { UserSchema } from '../dist/users/schemas/user.schema.js';
import { WebhookReceiptSchema } from '../dist/webhooks/schemas/webhook-receipt.schema.js';
import { UsersRepository } from '../dist/users/users.repository.js';
import { UsersService } from '../dist/users/users.service.js';
import { WebhookReceiptsRepository } from '../dist/webhooks/webhook-receipts.repository.js';
import { WebhooksService } from '../dist/webhooks/webhooks.service.js';
import { TransactionService } from '../dist/database/transaction.service.js';
import { assertFixtureDatabase } from '../dist/database/database-config.js';
import { profileResponse } from '../dist/users/users.controller.js';

test('P1-04 Atlas webhook identity lifecycle & idempotency in isolated namespace', { timeout: 60000 }, async () => {
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing production fixture.');
  process.loadEnvFile(new URL('../.env', import.meta.url));
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing production fixture.');

  const dbName = `kazhen_test_p104_${Date.now().toString(36)}_${randomBytes(3).toString('hex')}`;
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
  const evidenceDetails = [];

  try {
    assert.equal(connection.name, dbName);
    assert.deepEqual(await connection.db.listCollections().toArray(), []);
    owned = true;

    // 1. Setup models and indexes
    const UserModel = connection.model('User', UserSchema);
    const ReceiptModel = connection.model('WebhookReceipt', WebhookReceiptSchema);

    await UserModel.createCollection();
    await UserModel.createIndexes();
    await ReceiptModel.createCollection();
    await ReceiptModel.createIndexes();

    const transactions = new TransactionService(connection);
    const usersRepo = new UsersRepository(UserModel);
    const usersService = new UsersService(usersRepo);
    const receiptsRepo = new WebhookReceiptsRepository(ReceiptModel);
    const webhooksService = new WebhooksService(transactions, receiptsRepo, usersService);

    // 2. Scenario A: user.created event processing
    const userA = 'user_p104_alice';
    const payloadCreated = {
      type: 'user.created',
      data: {
        id: userA,
        first_name: 'Alice',
        last_name: 'Nguyen',
        username: 'alicenguyen',
        created_at: 1000,
        updated_at: 1000,
      },
    };
    const resCreated = await webhooksService.processClerkWebhook(
      payloadCreated,
      'msg_alice_created',
      JSON.stringify(payloadCreated),
      1000
    );
    assert.equal(resCreated.received, true);
    assert.equal(resCreated.processed, true);

    const docA = await UserModel.findOne({ clerkUserId: userA });
    assert.ok(docA);
    assert.equal(docA.displayName, 'Alice Nguyen');
    assert.equal(docA.role, 'student');
    assert.equal(docA.status, 'active');
    assert.equal(docA.lastEventTimestamp, 1000);

    const receiptA = await ReceiptModel.findOne({ provider: 'clerk', eventId: 'msg_alice_created' });
    assert.ok(receiptA);
    assert.equal(receiptA.status, 'processed');
    evidenceDetails.push('Scenario A: user.created commits user and receipt');

    // 3. Scenario B: Idempotent duplicate delivery
    const resDup = await webhooksService.processClerkWebhook(
      payloadCreated,
      'msg_alice_created',
      JSON.stringify(payloadCreated),
      1000
    );
    assert.equal(resDup.received, true);
    assert.equal(resDup.duplicate, true);
    const receiptCountAfterDup = await ReceiptModel.countDocuments({ eventId: 'msg_alice_created' });
    assert.equal(receiptCountAfterDup, 1);
    evidenceDetails.push('Scenario B: Duplicate delivery returns duplicate: true without re-writing');

    // 4. Scenario C: user.updated event processing (newer timestamp)
    const payloadUpdated = {
      type: 'user.updated',
      data: {
        id: userA,
        first_name: 'Alice',
        last_name: 'Updated',
        username: 'alicenguyen',
        updated_at: 2000,
      },
    };
    const resUpdated = await webhooksService.processClerkWebhook(
      payloadUpdated,
      'msg_alice_updated_2000',
      JSON.stringify(payloadUpdated),
      2000
    );
    assert.equal(resUpdated.processed, true);
    const docAUpdated = await UserModel.findOne({ clerkUserId: userA });
    assert.equal(docAUpdated.displayName, 'Alice Updated');
    assert.equal(docAUpdated.lastEventTimestamp, 2000);
    evidenceDetails.push('Scenario C: user.updated updates displayName and timestamp');

    // 5. Scenario D: Out-of-order user.updated (older timestamp arrives later)
    const payloadStale = {
      type: 'user.updated',
      data: {
        id: userA,
        first_name: 'Alice',
        last_name: 'StaleName',
        updated_at: 1500, // Older than 2000!
      },
    };
    const resStale = await webhooksService.processClerkWebhook(
      payloadStale,
      'msg_alice_stale_1500',
      JSON.stringify(payloadStale),
      1500
    );
    assert.equal(resStale.processed, true);
    const docAStaleCheck = await UserModel.findOne({ clerkUserId: userA });
    // Stale name MUST NOT overwrite newer name!
    assert.equal(docAStaleCheck.displayName, 'Alice Updated');
    assert.equal(docAStaleCheck.lastEventTimestamp, 2000);
    evidenceDetails.push('Scenario D: Out-of-order older event is ignored for identity mutation');

    // 6. Scenario E: user.deleted event
    const payloadDeleted = {
      type: 'user.deleted',
      data: {
        id: userA,
        deleted: true,
      },
    };
    const resDeleted = await webhooksService.processClerkWebhook(
      payloadDeleted,
      'msg_alice_del_3000',
      JSON.stringify(payloadDeleted),
      3000
    );
    assert.equal(resDeleted.processed, true);
    const docADeleted = await UserModel.findOne({ clerkUserId: userA });
    assert.equal(docADeleted.status, 'deleted');
    assert.equal(docADeleted.lastEventTimestamp, 3000);
    evidenceDetails.push('Scenario E: user.deleted marks status as deleted');

    // 7. Scenario F: Event arriving after deletion (must not reactivate or restore rights)
    const payloadAfterDel = {
      type: 'user.updated',
      data: {
        id: userA,
        first_name: 'Alice',
        last_name: 'RevivedAttempt',
        updated_at: 3500,
      },
    };
    const resAfterDel = await webhooksService.processClerkWebhook(
      payloadAfterDel,
      'msg_alice_after_del',
      JSON.stringify(payloadAfterDel),
      3500
    );
    assert.equal(resAfterDel.processed, true);
    const docAAfterDel = await UserModel.findOne({ clerkUserId: userA });
    assert.equal(docAAfterDel.status, 'deleted');
    assert.equal(docAAfterDel.role, 'student');
    evidenceDetails.push('Scenario F: Webhook after deletion cannot reactivate user');

    // 8. Scenario G: Out-of-order deletion (deletion arrives BEFORE creation)
    const userGhost = 'user_p104_ghost';
    const payloadGhostDel = {
      type: 'user.deleted',
      data: {
        id: userGhost,
        deleted: true,
      },
    };
    await webhooksService.processClerkWebhook(
      payloadGhostDel,
      'msg_ghost_del',
      JSON.stringify(payloadGhostDel),
      2500
    );
    const ghostDoc = await UserModel.findOne({ clerkUserId: userGhost });
    assert.ok(ghostDoc);
    assert.equal(ghostDoc.status, 'deleted'); // Tombstone created!

    // Delayed user.created arrives for ghost
    const payloadGhostCreate = {
      type: 'user.created',
      data: {
        id: userGhost,
        first_name: 'Ghost',
        last_name: 'User',
        created_at: 1000,
      },
    };
    await webhooksService.processClerkWebhook(
      payloadGhostCreate,
      'msg_ghost_create',
      JSON.stringify(payloadGhostCreate),
      1000
    );
    const ghostDocAfter = await UserModel.findOne({ clerkUserId: userGhost });
    assert.equal(ghostDocAfter.status, 'deleted'); // Tombstone remains intact!
    assert.equal(ghostDocAfter.displayName, '');
    evidenceDetails.push('Scenario G: Out-of-order deletion creates tombstone; delayed creation cannot activate');

    // 9. Scenario H: First-login fallback (hồ sơ không phụ thuộc webhook đã đến)
    const userBob = 'user_p104_bob';
    // Bob logs in, webhook hasn't arrived
    const bobProfile = await usersService.findOrCreateFromClerk(userBob);
    assert.equal(bobProfile.clerkUserId, userBob);
    assert.equal(bobProfile.role, 'student');
    assert.equal(bobProfile.status, 'active');
    const bobResponse = profileResponse(bobProfile);
    assert.equal(bobResponse.status, 'ok');
    assert.equal(bobResponse.user.role, 'student');

    // Later Bob's webhook arrives
    const payloadBobCreate = {
      type: 'user.created',
      data: {
        id: userBob,
        first_name: 'Bob',
        last_name: 'Tran',
        username: 'bobtran',
      },
    };
    await webhooksService.processClerkWebhook(
      payloadBobCreate,
      'msg_bob_created',
      JSON.stringify(payloadBobCreate),
      1000
    );
    const bobDocAfterWh = await UserModel.findOne({ clerkUserId: userBob });
    assert.equal(bobDocAfterWh.displayName, 'Bob Tran');
    assert.equal(bobDocAfterWh.role, 'student');
    evidenceDetails.push('Scenario H: First-login fallback creates profile; subsequent webhook enriches identity');

    // 10. Scenario I: Tombstone rejected by profile response
    const deletedProfile = await usersService.findOrCreateFromClerk(userA);
    assert.equal(deletedProfile.status, 'deleted');
    assert.throws(() => profileResponse(deletedProfile), /ForbiddenException/);
    evidenceDetails.push('Scenario I: Tombstone profile is rejected with 403 Forbidden');

    // 11. Scenario J: Transaction rollback on failure (zero partial data)
    const userRollback = 'user_p104_rollback';
    const payloadRollback = {
      type: 'user.created',
      data: { id: userRollback, first_name: 'Rollback' },
    };
    // Force transaction failure by corrupting receipts repository temporarily
    const originalCreate = receiptsRepo.create;
    receiptsRepo.create = async () => { throw new Error('Simulated DB network failure'); };

    await assert.rejects(
      () => webhooksService.processClerkWebhook(payloadRollback, 'msg_rollback', JSON.stringify(payloadRollback), 1000),
      /Simulated DB network failure/
    );
    receiptsRepo.create = originalCreate;

    const rollbackUser = await UserModel.findOne({ clerkUserId: userRollback });
    const rollbackReceipt = await ReceiptModel.findOne({ eventId: 'msg_rollback' });
    assert.equal(rollbackUser, null);
    assert.equal(rollbackReceipt, null);
    evidenceDetails.push('Scenario J: Aborted transaction leaves zero partial data in Atlas');

    // 12. Scenario K: Concurrent duplicate delivery race
    const concurrentDeliveryId = 'msg_concurrent_race_test';
    const payloadConcurrent = {
      type: 'user.updated',
      data: { id: userBob, first_name: 'Bob', last_name: 'Concurrent' },
    };
    const results = await Promise.all([
      webhooksService.processClerkWebhook(payloadConcurrent, concurrentDeliveryId, JSON.stringify(payloadConcurrent)),
      webhooksService.processClerkWebhook(payloadConcurrent, concurrentDeliveryId, JSON.stringify(payloadConcurrent)),
      webhooksService.processClerkWebhook(payloadConcurrent, concurrentDeliveryId, JSON.stringify(payloadConcurrent)),
      webhooksService.processClerkWebhook(payloadConcurrent, concurrentDeliveryId, JSON.stringify(payloadConcurrent)),
      webhooksService.processClerkWebhook(payloadConcurrent, concurrentDeliveryId, JSON.stringify(payloadConcurrent)),
    ]);
    // All 5 must succeed (either processed or duplicate)
    for (const r of results) {
      assert.equal(r.received, true);
    }
    const raceReceiptCount = await ReceiptModel.countDocuments({ eventId: concurrentDeliveryId });
    assert.equal(raceReceiptCount, 1);
    evidenceDetails.push('Scenario K: 5 concurrent duplicate deliveries leave exactly 1 receipt');

    passed = true;
  } finally {
    if (owned && connection.name === dbName && /^kazhen_test_p104_[a-z0-9]+_[a-f0-9]{6}$/.test(dbName)) {
      await connection.dropDatabase();
      cleaned = (await connection.db.listCollections().toArray()).length === 0;
    }
    await connection.close();

    await writeFile(
      new URL('../../../docs/validation/P1-04-db-evidence.json', import.meta.url),
      JSON.stringify(
        {
          recordedAt: new Date().toISOString(),
          database: dbName,
          passed,
          cleanup: cleaned,
          scenarios: evidenceDetails,
        },
        null,
        2
      ) + '\n'
    );
  }

  assert.equal(cleaned, true);
});
