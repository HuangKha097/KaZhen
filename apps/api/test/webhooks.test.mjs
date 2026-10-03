import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHmac } from 'node:crypto';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { WebhooksController } from '../dist/webhooks/webhooks.controller.js';
import { WebhooksService } from '../dist/webhooks/webhooks.service.js';
import { AuthGuard } from '../dist/auth/auth.guard.js';
import { OptionalAuthGuard } from '../dist/auth/optional-auth.guard.js';
import { LessonsController } from '../dist/lessons/lessons.controller.js';
import { configureHttpContract } from '../dist/contract/http-contract.js';

test('P1-04 Webhooks HTTP contract & signature verification', async t => {
  const secretKey = 'whsec_mfaslfsdklj234kljdfs90234lkjsdf09234ljksdf=';
  const key = Buffer.from(secretKey.replace(/^whsec_/, ''), 'base64');

  const processedEvents = [];
  const fakeWebhooksService = {
    async processClerkWebhook(event, deliveryId, rawBody, deliveryTimestamp) {
      if (deliveryId === 'msg_duplicate_test') {
        return {
          received: true,
          duplicate: true,
          eventId: deliveryId,
          eventType: event.type,
        };
      }
      processedEvents.push({ event, deliveryId, rawBody, deliveryTimestamp });
      return {
        received: true,
        processed: true,
        eventId: deliveryId,
        eventType: event.type,
      };
    },
  };

  class WebhooksTestModule {}
  Module({
    controllers: [WebhooksController],
    providers: [
      { provide: WebhooksService, useValue: fakeWebhooksService },
    ],
  })(WebhooksTestModule);

  const app = await NestFactory.create(WebhooksTestModule, { logger: false, rawBody: true });
  configureHttpContract(app);
  app.useBodyParser('json', { limit: '10mb' });
  await app.listen(0, '127.0.0.1');
  t.after(() => app.close());

  const base = await app.getUrl();

  function signPayload(id, timestamp, payloadStr, secret = key) {
    const toSign = `${id}.${timestamp}.${payloadStr}`;
    return 'v1,' + createHmac('sha256', secret).update(toSign).digest('base64');
  }

  async function sendWebhook(id, timestamp, signature, bodyStr) {
    const headers = { 'Content-Type': 'application/json' };
    if (id !== undefined) headers['svix-id'] = id;
    if (timestamp !== undefined) headers['svix-timestamp'] = timestamp;
    if (signature !== undefined) headers['svix-signature'] = signature;

    const res = await fetch(`${base}/api/v1/webhooks/clerk`, {
      method: 'POST',
      headers,
      body: bodyStr,
    });
    const json = await res.json();
    return { status: res.status, headers: res.headers, body: json };
  }

  // Set environment variable
  const oldSecret = process.env.CLERK_WEBHOOK_SIGNING_SECRET;
  process.env.CLERK_WEBHOOK_SIGNING_SECRET = secretKey;
  t.after(() => {
    if (oldSecret === undefined) delete process.env.CLERK_WEBHOOK_SIGNING_SECRET;
    else process.env.CLERK_WEBHOOK_SIGNING_SECRET = oldSecret;
  });

  await t.test('rejects request when signing secret is missing', async () => {
    delete process.env.CLERK_WEBHOOK_SIGNING_SECRET;
    const bodyStr = JSON.stringify({ type: 'user.created', data: { id: 'u_1' } });
    const res = await sendWebhook('msg_1', '1234567890', 'v1,dummy', bodyStr);
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'BAD_REQUEST');
    process.env.CLERK_WEBHOOK_SIGNING_SECRET = secretKey;
  });

  await t.test('rejects request when svix headers are missing', async () => {
    const bodyStr = JSON.stringify({ type: 'user.created', data: { id: 'u_1' } });
    // Missing svix-signature
    const res1 = await sendWebhook('msg_1', '1234567890', undefined, bodyStr);
    assert.equal(res1.status, 400);
    assert.equal(res1.body.error.code, 'BAD_REQUEST');

    // Missing svix-id
    const res2 = await sendWebhook(undefined, '1234567890', 'v1,dummy', bodyStr);
    assert.equal(res2.status, 400);

    // Missing svix-timestamp
    const res3 = await sendWebhook('msg_1', undefined, 'v1,dummy', bodyStr);
    assert.equal(res3.status, 400);
  });

  await t.test('rejects request when signature is invalid or tampered', async () => {
    const id = 'msg_tamper_1';
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const bodyStr = JSON.stringify({ type: 'user.created', data: { id: 'u_1' } });
    const validSig = signPayload(id, timestamp, bodyStr);

    // Wrong signature
    const res1 = await sendWebhook(id, timestamp, 'v1,wrong_base64_sig=', bodyStr);
    assert.equal(res1.status, 400);
    assert.equal(res1.body.error.code, 'BAD_REQUEST');

    // Tampered body with otherwise valid signature
    const tamperedBody = JSON.stringify({ type: 'user.created', data: { id: 'u_hacked' } });
    const res2 = await sendWebhook(id, timestamp, validSig, tamperedBody);
    assert.equal(res2.status, 400);

    // Wrong secret key signature
    const wrongKeySig = signPayload(id, timestamp, bodyStr, Buffer.from('different-key-for-test-32bytes-len'));
    const res3 = await sendWebhook(id, timestamp, wrongKeySig, bodyStr);
    assert.equal(res3.status, 400);
  });

  await t.test('accepts valid user.created webhook and returns 201', async () => {
    const id = 'msg_user_created_1';
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const payload = {
      type: 'user.created',
      data: {
        id: 'user_created_123',
        first_name: 'Minh',
        last_name: 'Tran',
        username: 'minhtran',
      },
    };
    const bodyStr = JSON.stringify(payload);
    const sig = signPayload(id, timestamp, bodyStr);

    const res = await sendWebhook(id, timestamp, sig, bodyStr);
    assert.equal(res.status, 201);
    assert.equal(res.body.data.received, true);
    assert.equal(res.body.data.processed, true);
    assert.equal(res.body.data.eventId, id);
    assert.equal(res.body.data.eventType, 'user.created');
    assert.match(res.headers.get('x-request-id'), /^[\da-f-]{36}$/);

    const recorded = processedEvents.find(e => e.deliveryId === id);
    assert.ok(recorded);
    assert.equal(recorded.event.data.id, 'user_created_123');
    assert.equal(recorded.deliveryTimestamp, Number(timestamp) * 1000);
  });

  await t.test('accepts valid user.updated webhook and returns 201', async () => {
    const id = 'msg_user_updated_1';
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const payload = {
      type: 'user.updated',
      data: {
        id: 'user_created_123',
        first_name: 'Minh',
        last_name: 'Updated',
        username: 'minhupdated',
      },
    };
    const bodyStr = JSON.stringify(payload);
    const sig = signPayload(id, timestamp, bodyStr);

    const res = await sendWebhook(id, timestamp, sig, bodyStr);
    assert.equal(res.status, 201);
    assert.equal(res.body.data.eventType, 'user.updated');
  });

  await t.test('accepts valid user.deleted webhook and returns 201', async () => {
    const id = 'msg_user_deleted_1';
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const payload = {
      type: 'user.deleted',
      data: {
        id: 'user_created_123',
        deleted: true,
      },
    };
    const bodyStr = JSON.stringify(payload);
    const sig = signPayload(id, timestamp, bodyStr);

    const res = await sendWebhook(id, timestamp, sig, bodyStr);
    assert.equal(res.status, 201);
    assert.equal(res.body.data.eventType, 'user.deleted');
  });

  await t.test('handles duplicate delivery idempotently with 201', async () => {
    const id = 'msg_duplicate_test';
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const payload = { type: 'user.updated', data: { id: 'user_created_123' } };
    const bodyStr = JSON.stringify(payload);
    const sig = signPayload(id, timestamp, bodyStr);

    const res = await sendWebhook(id, timestamp, sig, bodyStr);
    assert.equal(res.status, 201);
    assert.equal(res.body.data.received, true);
    assert.equal(res.body.data.duplicate, true);
    assert.equal(res.body.data.eventId, id);
  });
});

test('P1-04 only acknowledges a duplicate-key error after its delivery receipt exists', async t => {
  const duplicateKeyError = Object.assign(new Error('E11000 duplicate key'), { code: 11000 });
  const event = { type: 'user.created', data: { id: 'user_race', first_name: 'Race' } };
  const rawBody = JSON.stringify(event);
  let receipt = null;
  const transactions = { run: work => work(undefined) };
  const receipts = {
    find: async () => receipt,
    create: async () => { throw duplicateKeyError; },
  };
  const users = {
    updateFromWebhook: async () => { throw duplicateKeyError; },
  };
  const service = new WebhooksService(transactions, receipts, users);

  await t.test('user unique-key race remains retryable without a receipt', async () => {
    await assert.rejects(
      () => service.processClerkWebhook(event, 'msg_user_race', rawBody),
      error => error === duplicateKeyError,
    );
  });

  await t.test('receipt unique-key race is acknowledged after another delivery commits', async () => {
    users.updateFromWebhook = async () => {};
    receipts.create = async () => {
      receipt = { provider: 'clerk', eventId: 'msg_receipt_race', status: 'processed' };
      throw duplicateKeyError;
    };
    const result = await service.processClerkWebhook(event, 'msg_receipt_race', rawBody);
    assert.equal(result.received, true);
    assert.equal(result.duplicate, true);
  });

  await t.test('incomplete receipt is never acknowledged as processed', async () => {
    receipt = { provider: 'clerk', eventId: 'msg_incomplete', status: 'received' };
    await assert.rejects(
      () => service.processClerkWebhook(event, 'msg_incomplete', rawBody),
      error => error.getStatus?.() === 503,
    );
  });
});

test('P1-04 does not copy an email address into the public display name', async () => {
  let syncedName;
  const service = new WebhooksService(
    { run: work => work(undefined) },
    { find: async () => null, create: async () => {} },
    { updateFromWebhook: async (_id, data) => { syncedName = data.displayName; } },
  );
  const event = {
    type: 'user.created',
    data: { id: 'user_email_only', email_addresses: [{ email_address: 'private@example.test' }] },
  };
  await service.processClerkWebhook(event, 'msg_email_only', JSON.stringify(event));
  assert.equal(syncedName, '');
});

test('P1-04 tombstone blocks a still-valid session across required and optional auth', async t => {
  const oldSecret = process.env.CLERK_SECRET_KEY;
  process.env.CLERK_SECRET_KEY = 'test-secret-not-used-by-fixture';
  t.after(() => {
    if (oldSecret === undefined) delete process.env.CLERK_SECRET_KEY;
    else process.env.CLERK_SECRET_KEY = oldSecret;
  });

  const users = new Map([
    ['active_user', { clerkUserId: 'active_user', status: 'active', role: 'student' }],
    ['deleted_user', { clerkUserId: 'deleted_user', status: 'deleted', role: 'student' }],
  ]);
  const repository = { findByClerkId: async id => users.get(id) ?? null };
  const required = new AuthGuard(repository);
  const optional = new OptionalAuthGuard(repository);
  required.verifySessionToken = async token => ({ sub: token });
  optional.verifySessionToken = async token => ({ sub: token });
  const requestFor = id => ({ headers: { authorization: `Bearer ${id}` } });
  const contextFor = request => ({ switchToHttp: () => ({ getRequest: () => request }) });

  await t.test('deleted session is forbidden on routes using only AuthGuard', async () => {
    const request = requestFor('deleted_user');
    await assert.rejects(
      () => required.canActivate(contextFor(request)),
      error => error.getStatus?.() === 403,
    );
  });

  await t.test('deleted session has no identity on optional public routes', async () => {
    const request = requestFor('deleted_user');
    assert.equal(await optional.canActivate(contextFor(request)), true);
    assert.equal(request.user, undefined);
    assert.equal(request.dbUser, undefined);
    const lessons = new LessonsController({ getLesson: async userId => userId });
    assert.equal(await lessons.getLesson(request, 'private_lesson'), null);
  });

  await t.test('active session retains identity and profile', async () => {
    const request = requestFor('active_user');
    assert.equal(await required.canActivate(contextFor(request)), true);
    assert.equal(request.user.clerkUserId, 'active_user');
    assert.equal(request.dbUser.status, 'active');

    const optionalRequest = requestFor('active_user');
    assert.equal(await optional.canActivate(contextFor(optionalRequest)), true);
    assert.equal(optionalRequest.user.clerkUserId, 'active_user');
    assert.equal(optionalRequest.dbUser.status, 'active');
  });

  await t.test('first-login fallback still accepts a verified identity without a profile', async () => {
    const request = requestFor('new_user');
    assert.equal(await required.canActivate(contextFor(request)), true);
    assert.equal(request.user.clerkUserId, 'new_user');
    assert.equal(request.dbUser, undefined);

    const optionalRequest = requestFor('new_user');
    assert.equal(await optional.canActivate(contextFor(optionalRequest)), true);
    assert.equal(optionalRequest.user.clerkUserId, 'new_user');
    assert.equal(optionalRequest.dbUser, undefined);
  });

  await t.test('database failure is propagated by required auth', async () => {
    const databaseError = new Error('database unavailable');
    const failing = new AuthGuard({ findByClerkId: async () => { throw databaseError; } });
    failing.verifySessionToken = async token => ({ sub: token });
    await assert.rejects(
      () => failing.canActivate(contextFor(requestFor('active_user'))),
      error => error === databaseError,
    );
  });
});
