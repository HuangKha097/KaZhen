import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Module, UnauthorizedException } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { MeController } from '../dist/users/me.controller.js';
import { UsersController } from '../dist/users/users.controller.js';
import { UsersService } from '../dist/users/users.service.js';
import { UsersRepository } from '../dist/users/users.repository.js';
import { AuthGuard } from '../dist/auth/auth.guard.js';
import { configureHttpContract } from '../dist/contract/http-contract.js';

// Fixture identities isolate HTTP/profile behavior, not proof of Clerk auth or Atlas persistence.
test('P1-03 profile HTTP contract', async t => {
  const records = new Map();
  const originalGuard = AuthGuard.prototype.canActivate;
  AuthGuard.prototype.canActivate = function(context) {
    const request = context.switchToHttp().getRequest();
    const id = request.headers.authorization;
    if (!['fixture-a', 'fixture-b'].includes(id)) throw new UnauthorizedException();
    request.user = { clerkUserId: id, claims: {} }; return true;
  };
  t.after(() => { AuthGuard.prototype.canActivate = originalGuard; });
  let writes = 0;
  const repository = {
    async findOrCreateFromClerk(id) {
      if (!records.has(id)) records.set(id, { _id: `profile-${id}`, clerkUserId: id, role: 'student', locale: 'vi', displayName: '', status: 'active' });
      return records.get(id);
    },
    async updateProfile(id, data) {
      writes++;
      const record = records.get(id);
      if (record?.status !== 'active') return null;
      Object.assign(record, Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined)));
      return record;
    },
  };
  class ProfileTestModule {}
  Module({ controllers: [MeController, UsersController], providers: [UsersService,
    { provide: UsersRepository, useValue: repository },
  ] })(ProfileTestModule);
  const app = await NestFactory.create(ProfileTestModule, { logger: false });
  configureHttpContract(app);
  await app.listen(0, '127.0.0.1');
  t.after(() => app.close());
  const base = await app.getUrl();
  async function request(path = '/me', { id = 'fixture-a', body } = {}) {
    const response = await fetch(`${base}/api/v1${path}`, { method: body === undefined ? 'GET' : 'PATCH', headers: { Authorization: id, 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: response.status, headers: response.headers, body: await response.json() };
  }
  await t.test('canonical and legacy routes return same session profile, no-store', async () => {
    const first = await request();
    assert.equal(first.status, 200);
    assert.equal(first.headers.get('cache-control'), 'no-store');
    assert.deepEqual(first.body, (await request('/users/me')).body);
  });
  await t.test('patch persists across reads and affects only token owner', async () => {
    await request('/me', { id: 'fixture-b' });
    const result = await request('/me', { body: { displayName: 'Tên 中文', locale: 'en' } });
    assert.equal(result.status, 200);
    assert.equal(result.body.data.user.displayName, 'Tên 中文');
    assert.equal((await request()).body.data.user.locale, 'en');
    assert.equal((await request('/me', { id: 'fixture-b' })).body.data.user.locale, 'vi');
    assert.equal(result.body.data.user.role, 'student');
  });
  await t.test('rejects identity, role, XP, password and invalid/null values before write', async () => {
    const before = writes;
    for (const body of [{role:'teacher'}, {clerkUserId:'fixture-b'}, {userId:'fixture-b'}, {xp:100}, {password:'never-store'}, {locale:'zh'}, {locale:null}, {displayName:null}, {displayName:23}]) {
      const result = await request('/me', { body });
      assert.equal(result.status, 400);
      assert.equal(result.body.error.code, 'VALIDATION_ERROR');
    }
    assert.equal(writes, before);
  });
  await t.test('phone is optional, normalized, private to the owner and removable', async () => {
    assert.equal((await request()).body.data.user.phoneNumber, null);
    assert.equal((await request('/me', { body: { phoneNumber: '0912345678' } })).body.data.user.phoneNumber, '+84912345678');
    assert.equal((await request('/me', { id: 'fixture-b' })).body.data.user.phoneNumber, null);
    assert.equal((await request('/me', { body: { phoneNumber: 'invalid' } })).status, 400);
    assert.equal((await request('/me', { body: { phoneVerified: true } })).status, 400);
    assert.equal((await request('/me', { body: { phoneNumber: null } })).body.data.user.phoneNumber, null);
    assert.equal((await request()).status, 200);
  });
  await t.test('partial update preserves omitted values and stable ID', async () => {
    const old = (await request()).body.data.user;
    const current = (await request('/me', { body: {displayName:''} })).body.data.user;
    assert.equal(current.locale, old.locale);
    assert.equal(current.id, old.id);
    assert.equal(current.displayName, '');
  });
  await t.test('missing identity rejected on both routes and patch', async () => {
    assert.equal((await request('/me', { id: '' })).status, 401);
    assert.equal((await request('/users/me', { id: '' })).status, 401);
    assert.equal((await request('/me', { id: '', body: {locale:'en'} })).status, 401);
  });
  await t.test('deleted profile cannot be read or patched', async () => {
    records.get('fixture-a').status = 'deleted';
    assert.equal((await request()).status, 403);
    assert.equal((await request('/users/me')).status, 403);
    assert.equal((await request('/me', { body: {displayName:'restore'} })).status, 403);
    assert.equal(records.get('fixture-a').status, 'deleted');
  });
});
