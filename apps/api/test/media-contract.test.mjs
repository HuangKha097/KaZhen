import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Module, UnauthorizedException } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { MediaController } from '../dist/media/media.controller.js';
import { MediaService } from '../dist/media/media.service.js';
import { AuthGuard } from '../dist/auth/auth.guard.js';
import { RolesGuard } from '../dist/auth/roles.guard.js';
import { OptionalAuthGuard } from '../dist/auth/optional-auth.guard.js';
import { UsersRepository } from '../dist/users/users.repository.js';
import { configureHttpContract } from '../dist/contract/http-contract.js';

test('P2-04 media HTTP authorization and DTO contract', async t => {
  const users = new Map([['teacher', { clerkUserId: 'teacher', role: 'teacher', status: 'active' }], ['student', { clerkUserId: 'student', role: 'student', status: 'active' }]]);
  const calls = [];
  const fakeMedia = {
    async uploadSignature(userId, scope, classId, mimeType, sizeBytes) {
      calls.push({ method: 'signature', userId, scope, classId, mimeType, sizeBytes });
      return { assetId: 'asset-1', maxBytes: 20_000_000, maxSeconds: 300 };
    },
    async confirm(userId, assetId) { calls.push({ method: 'confirm', userId, assetId }); return { assetId, status: 'ready' }; },
    async grantAccess(assetId, userId) { calls.push({ method: 'grant', assetId, userId }); return { grantTicket: 'ticket' }; },
    async renewGrant(assetId, ticket, userId) { calls.push({ method: 'renew', assetId, ticket, userId }); return { grantTicket: 'new-ticket' }; },
  };
  const originalAuth = AuthGuard.prototype.canActivate;
  const originalOptional = OptionalAuthGuard.prototype.canActivate;
  AuthGuard.prototype.canActivate = function (context) {
    const req = context.switchToHttp().getRequest();
    const id = req.headers.authorization?.replace(/^Bearer /, '');
    if (!id || !users.has(id)) throw new UnauthorizedException('Authentication required');
    req.user = { clerkUserId: id }; req.dbUser = users.get(id); return true;
  };
  OptionalAuthGuard.prototype.canActivate = function (context) {
    const req = context.switchToHttp().getRequest();
    const id = req.headers.authorization?.replace(/^Bearer /, '');
    if (id && users.has(id)) { req.user = { clerkUserId: id }; req.dbUser = users.get(id); }
    return true;
  };
  t.after(() => { AuthGuard.prototype.canActivate = originalAuth; OptionalAuthGuard.prototype.canActivate = originalOptional; });
  class TestModule {}
  Module({ controllers: [MediaController], providers: [RolesGuard, { provide: MediaService, useValue: fakeMedia }, { provide: UsersRepository, useValue: { findByClerkId: async id => users.get(id) } }] })(TestModule);
  const app = await NestFactory.create(TestModule, { logger: false });
  configureHttpContract(app);
  await app.listen(0, '127.0.0.1');
  t.after(() => app.close());
  const base = `${await app.getUrl()}/api/v1/media`;
  const request = (path, method, body, user) => fetch(`${base}${path}`, { method, headers: { ...(user ? { Authorization: `Bearer ${user}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const upload = { scope: 'public', mimeType: 'audio/wav', sizeBytes: 16044 };
  assert.equal((await request('/upload-signature', 'POST', upload)).status, 401);
  assert.equal((await request('/upload-signature', 'POST', upload, 'student')).status, 403);
  assert.equal((await request('/upload-signature', 'POST', { ...upload, ownerId: 'teacher' }, 'teacher')).status, 400);
  assert.equal((await request('/upload-signature', 'POST', { ...upload, mimeType: 'video/mp4' }, 'teacher')).status, 400);
  assert.equal((await request('/upload-signature', 'POST', { ...upload, sizeBytes: 20_000_001 }, 'teacher')).status, 400);
  assert.equal((await request('/upload-signature', 'POST', upload, 'teacher')).status, 201);
  assert.deepEqual(calls.at(-1), { method: 'signature', userId: 'teacher', scope: 'public', classId: undefined, mimeType: 'audio/wav', sizeBytes: 16044 });
  assert.equal((await request('/confirm', 'POST', { assetId: 'asset-1' }, 'student')).status, 403);
  assert.equal((await request('/confirm', 'POST', { assetId: 'asset-1', ownerId: 'student' }, 'teacher')).status, 400);
  assert.equal((await request('/confirm', 'POST', { assetId: 'asset-1' }, 'teacher')).status, 201);
  assert.equal(calls.at(-1).userId, 'teacher');
  assert.equal((await request('/upload', 'POST', upload, 'teacher')).status, 404);
  assert.equal((await request('/membership/set-status', 'POST', {}, 'teacher')).status, 404);
  assert.equal((await request('/asset-1', 'DELETE', undefined, 'teacher')).status, 404);
  assert.equal((await request('/asset-1/grant', 'POST')).status, 201);
  assert.equal(calls.at(-1).userId, undefined);
  assert.equal((await request('/asset-1/renew', 'POST', { grantTicket: 'ticket', userId: 'teacher' })).status, 400);
});
