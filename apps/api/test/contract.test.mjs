import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHmac } from 'node:crypto';
import { Readable } from 'node:stream';
import { readFile, writeFile } from 'node:fs/promises';
import { Body, Controller, Get, HttpException, Module, Param, Post, Query, UnauthorizedException } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { HealthController } from '../dist/health.controller.js';
import { MediaController } from '../dist/media/media.controller.js';
import { MediaService } from '../dist/media/media.service.js';
import { UsersController } from '../dist/users/users.controller.js';
import { MeController } from '../dist/users/me.controller.js';
import { UsersService } from '../dist/users/users.service.js';
import { WebhooksController } from '../dist/webhooks/webhooks.controller.js';
import { WebhooksService } from '../dist/webhooks/webhooks.service.js';
import { SpikeController } from '../dist/spike/spike.controller.js';
import { SpikeService } from '../dist/spike/spike.service.js';
import { configureHttpContract } from '../dist/contract/http-contract.js';
import { createOpenApiDocument } from '../dist/contract/openapi.js';
import { ObjectIdDto, OperationKeyDto, PaginationDto, UtcTimestampDto } from '../dist/contract/dto.js';
import { operationFingerprint, replayOperation } from '../dist/contract/operations.js';
import { pageResult, paginationWindow } from '../dist/contract/pagination.js';
import { AuthGuard } from '../dist/auth/auth.guard.js';
import { OptionalAuthGuard } from '../dist/auth/optional-auth.guard.js';
import { UsersRepository } from '../dist/users/users.repository.js';

let serviceCalls = 0;
const media = {
  uploadAudio: async () => { serviceCalls++; return { assetId: 'fixture', format: 'mp3' }; },
  grantAccess: async () => { serviceCalls++; return { grantTicket: 'fixture', expiresAt: new Date('2026-09-29T00:00:00.000Z') }; },
  renewGrant: async () => { serviceCalls++; return {}; },
  setMembershipStatus: async () => { serviceCalls++; return {}; },
  deleteAsset: async () => { serviceCalls++; },
  streamAudio: async (_id, _ticket, _user, range) => ({ status: range ? 206 : 200,
    headers: { 'Content-Type': 'audio/mpeg', 'Accept-Ranges': 'bytes', ...(range ? { 'Content-Range': 'bytes 0-1/4' } : {}) },
    stream: Readable.from([Buffer.from(range ? [1, 2] : [1, 2, 3, 4])]) }),
};
class RuntimeControllersModule {}
Module({ controllers: [HealthController, MediaController, UsersController, MeController, WebhooksController, SpikeController], providers: [
  { provide: MediaService, useValue: media },
  { provide: UsersRepository, useValue: { findByClerkId: async id => ['fixture', 'student_fixture'].includes(id) ? { clerkUserId: id, role: id === 'fixture' ? 'teacher' : 'student', status: 'active' } : null } },
  { provide: UsersService, useValue: {} },
  { provide: WebhooksService, useValue: { processClerkWebhook: async (_event, _delivery, raw) => ({ raw }) } },
  { provide: SpikeService, useValue: { testRollback: async () => ({ rollback: true }), testCommit: async () => ({}), testConcurrency: async () => ({}) } },
] })(RuntimeControllersModule);

// Only the test module contains these routes; no future feature endpoint is registered in AppModule.
class ProbeController {
  list(query) { paginationWindow(query); return pageResult([], 0, query); }
  operation(body) { return body; }
  date(body) { return body; }
  id(params) { return params; }
  error(status) { if (status === '500') throw new Error('secret=DO_NOT_EXPOSE'); throw new HttpException('secret=DO_NOT_EXPOSE', Number(status)); }
}
Controller('contract-probe')(ProbeController);
function route(name, decorator, param, type) {
  decorator(ProbeController.prototype, name, Object.getOwnPropertyDescriptor(ProbeController.prototype, name));
  param(ProbeController.prototype, name, 0);
  Reflect.defineMetadata('design:paramtypes', [type], ProbeController.prototype, name);
}
route('list', Get('list'), Query(), PaginationDto);
route('operation', Post('operation'), Body(), OperationKeyDto);
route('date', Post('date'), Body(), UtcTimestampDto);
route('id', Get('id/:id'), Param(), ObjectIdDto);
route('error', Get('error/:status'), Param('status'), String);
class TestModule {}
Module({ imports: [RuntimeControllersModule], controllers: [ProbeController] })(TestModule);

test('P1-01 HTTP contract', async t => {
  // Fixture authentication is local to this HTTP/DTO suite; real Clerk
  // identities and session verification are covered by the runtime evidence.
  const originalAuth = AuthGuard.prototype.canActivate;
  const originalOptional = OptionalAuthGuard.prototype.canActivate;
  function fixtureAuth(context, optional = false) {
    const req = context.switchToHttp().getRequest();
    const id = req.headers.authorization?.replace(/^Bearer /, '');
    if (!['fixture', 'student_fixture'].includes(id)) {
      if (optional) return true;
      throw new UnauthorizedException();
    }
    req.user = { clerkUserId: id, claims: {} };
    req.dbUser = { clerkUserId: id, role: id === 'fixture' ? 'teacher' : 'student', status: 'active' };
    return true;
  }
  AuthGuard.prototype.canActivate = function(context) { return fixtureAuth(context); };
  OptionalAuthGuard.prototype.canActivate = function(context) { return fixtureAuth(context, true); };
  t.after(() => { AuthGuard.prototype.canActivate = originalAuth; OptionalAuthGuard.prototype.canActivate = originalOptional; });
  const app = await NestFactory.create(TestModule, { logger: false, rawBody: true });
  configureHttpContract(app);
  app.useBodyParser('json', { limit: '30mb' });
  await app.listen(0, '127.0.0.1');
  t.after(() => app.close());
  const base = await app.getUrl();
  async function request(path, body, options = {}) {
    const response = await fetch(`${base}/api/v1${path}`, { ...(body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), ...options });
    const json = await response.json();
    assert.match(response.headers.get('x-request-id'), /^[\da-f-]{36}$/);
    if (response.status >= 400) {
      assert.equal(json.requestId, response.headers.get('x-request-id'));
      assert.equal(JSON.stringify(json).includes('DO_NOT_EXPOSE'), false);
    }
    return { response, json };
  }
  await t.test('health success envelope, generated request IDs, v1 prefix', async () => {
    const first = await request('/health');
    assert.deepEqual(first.json, { data: { status: 'ok', service: 'api' } });
    const second = await request('/health', undefined, { headers: { 'X-Request-Id': 'untrusted-client-value' } });
    assert.notEqual(first.response.headers.get('x-request-id'), second.response.headers.get('x-request-id'));
    assert.equal((await fetch(base + '/health')).status, 404);
  });
  await t.test('actual media DTOs reject missing, wrong types, enum, role, score and XP before service', async () => {
    serviceCalls = 0;
    const cases = [
      ['/media/upload', {}], ['/media/upload', { fileBase64: '%%%', mimetype: 'audio/mpeg', ownerId: 'fixture' }],
      ['/media/upload', { fileBase64: 'AQI=', mimetype: 'audio/mpeg', ownerId: 'fixture' }],
      ['/media/x/grant', { userId: 123 }], ['/media/x/grant', { userId: null }],
      ['/media/x/grant', { userId: 'fixture', role: 'teacher' }], ['/media/x/grant', { userId: 'fixture', score: 100 }],
      ['/media/x/renew', { userId: 'fixture', grantTicket: 'fixture', xp: 10 }],
      ['/media/membership/set-status', { userId: 'fixture', classId: 'fixture', status: 'teacher' }],
      ['/spike/test-commit', { role: 'teacher' }],
    ];
    for (const [path, body] of cases) {
      const { response, json } = await request(path, body, { headers: { 'Content-Type': 'application/json', Authorization: 'Bearer fixture' } });
      assert.equal(response.status, 400, path);
      assert.equal(json.error.code, 'VALIDATION_ERROR', path);
      assert.ok(json.error.fields);
    }
    assert.equal(serviceCalls, 0);
    assert.equal((await request('/media/x/grant', { userId: 'fixture' })).response.status, 201);
    assert.equal(serviceCalls, 1);
    assert.equal((await request('/spike/test-rollback', {})).response.status, 201);
  });
  await t.test('pagination defaults, max, strict conversion, stable sort and overflow', async () => {
    assert.deepEqual((await request('/contract-probe/list')).json, { data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 0 } });
    assert.equal((await request('/contract-probe/list?limit=100&page=2')).json.meta.limit, 100);
    for (const query of ['limit=101', 'limit=0', 'limit=-1', 'limit=1.5', 'limit=true', 'limit=', 'limit=1e2', 'limit=20&limit=30', 'role=teacher', 'page=0', 'page=9007199254740991&limit=100']) {
      assert.equal((await request('/contract-probe/list?' + query)).response.status, 400, query);
    }
    assert.deepEqual(paginationWindow({ page: 2, limit: 20 }), { skip: 20, limit: 20, sort: { createdAt: -1, _id: -1 } });
  });
  await t.test('media writes require authentication and the current server teacher role before service', async () => {
    serviceCalls = 0;
    const upload = { fileBase64: 'AQI=', mimetype: 'audio/mpeg', ownerId: 'fixture', scope: 'public' };
    assert.equal((await request('/media/upload', upload)).response.status, 401);
    assert.equal((await request('/media/upload', upload, { headers: { 'Content-Type': 'application/json', Authorization: 'Bearer student_fixture' } })).response.status, 403);
    assert.equal((await request('/media/fixture', undefined, { method: 'DELETE' })).response.status, 401);
    assert.equal((await request('/media/fixture', undefined, { method: 'DELETE', headers: { Authorization: 'Bearer student_fixture' } })).response.status, 403);
    assert.equal(serviceCalls, 0);
  });
  await t.test('operation key, canonical replay/conflict and actor/operation/resource isolation', async () => {
    for (const body of [{}, { operationKey: '' }, { operationKey: 'bad key' }, { operationKey: 123 }, { operationKey: 'x'.repeat(129) }, { operationKey: 'valid', score: 100 }]) {
      assert.equal((await request('/contract-probe/operation', body)).response.status, 400);
    }
    assert.equal((await request('/contract-probe/operation', { operationKey: 'new-attempt_1' })).response.status, 201);
    const fp = operationFingerprint('actor', 'start', 'resource', { b: 2, a: 1 });
    assert.equal(fp, operationFingerprint('actor', 'start', 'resource', { a: 1, b: 2 }));
    const stored = { fingerprint: fp, result: { id: 'existing' } };
    assert.deepEqual(replayOperation(stored, fp), stored.result);
    for (const args of [['actor', 'start', 'resource', { a: 2, b: 2 }], ['other', 'start', 'resource', { a: 1, b: 2 }], ['actor', 'answer', 'resource', { a: 1, b: 2 }], ['actor', 'start', 'other', { a: 1, b: 2 }]]) {
      assert.throws(() => replayOperation(stored, operationFingerprint(...args)), error => error.getStatus() === 409 && error.getResponse().code === 'OPERATION_KEY_CONFLICT');
    }
  });
  await t.test('ObjectId, UTC timestamp and invalid calendar date', async () => {
    assert.equal((await request('/contract-probe/id/0123456789abcdef01234567')).response.status, 200);
    assert.equal((await request('/contract-probe/id/not-an-id')).response.status, 400);
    assert.equal((await request('/contract-probe/date', { timestamp: '2026-09-29T01:00:00.000Z' })).response.status, 201);
    for (const timestamp of ['2026-02-30T00:00:00.000Z', '2026-09-29', '2026-09-29T00:00:00+07:00', null]) assert.equal((await request('/contract-probe/date', { timestamp })).response.status, 400);
  });
  await t.test('processable error codes, retryability, malformed JSON and missing token', async () => {
    for (const status of [400, 401, 403, 404, 409, 413, 416, 429, 500, 502, 503, 504]) {
      const { response, json } = await request('/contract-probe/error/' + status);
      assert.equal(response.status, status);
      assert.equal(json.error.retryable, [429, 502, 503, 504].includes(status));
    }
    assert.equal((await request('/users/me')).response.status, 401);
    assert.equal((await request('/missing')).response.status, 404);
    assert.equal((await request('/media/x/grant', undefined, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{invalid' })).response.status, 400);
  });
  await t.test('raw signed webhook bytes preserved, bad signature rejected', async () => {
    const oldSecret = process.env.CLERK_WEBHOOK_SIGNING_SECRET;
    const key = Buffer.from('local-test-only-not-a-provider-secret');
    process.env.CLERK_WEBHOOK_SIGNING_SECRET = 'whsec_' + key.toString('base64');
    try {
      const raw = '{ "type": "user.updated", "data": {"id":"fixture"} }';
      const id = 'msg_fixture'; const timestamp = String(Math.floor(Date.now() / 1000));
      const signature = createHmac('sha256', key).update(`${id}.${timestamp}.${raw}`).digest('base64');
      const headers = { 'Content-Type': 'application/json', 'svix-id': id, 'svix-timestamp': timestamp, 'svix-signature': 'v1,' + signature };
      const signed = await request('/webhooks/clerk', undefined, { method: 'POST', headers, body: raw });
      assert.equal(signed.response.status, 201);
      assert.equal(signed.json.data.raw, raw);
      headers['svix-signature'] = 'v1,invalid';
      assert.equal((await request('/webhooks/clerk', undefined, { method: 'POST', headers, body: raw })).response.status, 400);
    } finally { if (oldSecret === undefined) delete process.env.CLERK_WEBHOOK_SIGNING_SECRET; else process.env.CLERK_WEBHOOK_SIGNING_SECRET = oldSecret; }
  });
  await t.test('audio 200/206 stays binary, query validation', async () => {
    for (const range of [undefined, 'bytes=0-1']) {
      const response = await fetch(base + '/api/v1/media/fixture/stream?grantTicket=fixture', { headers: range ? { Range: range } : {} });
      assert.equal(response.status, range ? 206 : 200);
      assert.equal(response.headers.get('content-type'), 'audio/mpeg');
      assert.deepEqual([...new Uint8Array(await response.arrayBuffer())], range ? [1, 2] : [1, 2, 3, 4]);
    }
    assert.equal((await request('/media/fixture/stream?grantTicket=x&role=teacher')).response.status, 400);
  });
  await t.test('OpenAPI generated from real controllers, no public Swagger or future routes', async () => {
    const document = createOpenApiDocument(app, [RuntimeControllersModule]);
    assert.equal(Object.keys(document.paths).length, 13);
    assert.ok(document.paths['/api/v1/media/upload'].post.requestBody);
    assert.ok(document.paths['/api/v1/users/me'].get.security);
    assert.ok(document.components.schemas.UploadAudioDto.properties.fileBase64);
    assert.ok(document.components.schemas.PaginationDto);
    assert.equal(Object.keys(document.paths).some(path => /contract-probe|practice-attempts|lessons/.test(path)), false);
    for (const path of ['/docs', '/docs-json', '/openapi.json']) assert.equal((await request(path)).response.status, 404);
    const file = new URL('../../../docs/api/openapi.json', import.meta.url);
    if (process.env.UPDATE_OPENAPI === '1') await writeFile(file, JSON.stringify(document, null, 2) + '\n');
    else assert.deepEqual(document, JSON.parse(await readFile(file, 'utf8')), 'OpenAPI artifact drift: run openapi:generate');
  });
});
