import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Module, UnauthorizedException } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ClassesController } from '../dist/classes/classes.controller.js';
import { ClassesService } from '../dist/classes/classes.service.js';
import { ClassesRepository } from '../dist/classes/classes.repository.js';
import { MembershipsRepository } from '../dist/classes/memberships.repository.js';
import { UsersRepository } from '../dist/users/users.repository.js';
import { AuthGuard } from '../dist/auth/auth.guard.js';
import { RolesGuard } from '../dist/auth/roles.guard.js';
import { configureHttpContract } from '../dist/contract/http-contract.js';

test('P2-01 Classes and Memberships HTTP contract & authorization', async (t) => {
  // In-memory mock repositories
  const classesDb = new Map();
  const membershipsDb = new Map();
  const usersDb = new Map();

  // Seed users
  usersDb.set('teacher_1', {
    _id: 'db_teacher_1',
    clerkUserId: 'teacher_1',
    role: 'teacher',
    displayName: 'Thầy Trương',
    locale: 'vi',
    status: 'active',
  });
  usersDb.set('teacher_2', {
    _id: 'db_teacher_2',
    clerkUserId: 'teacher_2',
    role: 'teacher',
    displayName: 'Cô Vương',
    locale: 'vi',
    status: 'active',
  });
  usersDb.set('student_1', {
    _id: 'db_student_1',
    clerkUserId: 'student_1',
    role: 'student',
    displayName: 'Học sinh An',
    locale: 'vi',
    status: 'active',
  });
  usersDb.set('student_2', {
    _id: 'db_student_2',
    clerkUserId: 'student_2',
    role: 'student',
    displayName: 'Học sinh Bình',
    locale: 'en',
    status: 'active',
  });

  const mockUsersRepository = {
    async findByClerkId(clerkUserId) {
      return usersDb.get(clerkUserId) || null;
    },
  };

  let classIdCounter = 1;
  const mockClassesRepository = {
    async create(data) {
      const id = `class_${classIdCounter++}`;
      const record = {
        _id: id,
        teacherId: data.teacherId,
        name: data.name,
        code: data.code,
        status: data.status || 'active',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      classesDb.set(id, record);
      return record;
    },
    async findByCode(code) {
      for (const cls of classesDb.values()) {
        if (cls.code === code) return cls;
      }
      return null;
    },
    async findById(id) {
      return classesDb.get(id) || null;
    },
    async findByTeacherId(teacherId) {
      const results = [];
      for (const cls of classesDb.values()) {
        if (cls.teacherId === teacherId) results.push(cls);
      }
      return results;
    },
    async updateStatus(id, status) {
      const cls = classesDb.get(id);
      if (cls) cls.status = status;
      return cls;
    },
  };

  let membershipIdCounter = 1;
  const mockMembershipsRepository = {
    async create(data) {
      const id = `mem_${membershipIdCounter++}`;
      const record = {
        _id: id,
        userId: data.userId,
        classId: data.classId,
        status: data.status || 'pending',
        statusHistory: data.statusHistory || [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      membershipsDb.set(`${data.userId}_${data.classId}`, record);
      return record;
    },
    async find(userId, classId) {
      return membershipsDb.get(`${userId}_${classId}`) || null;
    },
    async findByClassId(classId) {
      const results = [];
      for (const mem of membershipsDb.values()) {
        if (mem.classId === classId) results.push(mem);
      }
      return results;
    },
    async findByUserId(userId) {
      const results = [];
      for (const mem of membershipsDb.values()) {
        if (mem.userId === userId) results.push(mem);
      }
      return results;
    },
    async findByClassAndMember(classId, memberId) {
      for (const mem of membershipsDb.values()) {
        if (mem.classId === classId && (mem._id === memberId || mem.userId === memberId)) {
          return mem;
        }
      }
      return null;
    },
    async updateStatus(classId, userId, status, changedBy) {
      const mem = membershipsDb.get(`${userId}_${classId}`);
      if (!mem) return null;
      mem.status = status;
      mem.statusHistory.push({ status, changedAt: new Date(), changedBy });
      mem.updatedAt = new Date().toISOString();
      return mem;
    },
  };

  // AuthGuard mock to extract user from Authorization header
  const originalGuard = AuthGuard.prototype.canActivate;
  AuthGuard.prototype.canActivate = function (context) {
    const request = context.switchToHttp().getRequest();
    const token = request.headers.authorization?.replace(/^Bearer\s+/i, '');
    if (!token || !usersDb.has(token)) {
      throw new UnauthorizedException('Authentication is required');
    }
    request.user = { clerkUserId: token };
    request.dbUser = usersDb.get(token);
    return true;
  };
  t.after(() => {
    AuthGuard.prototype.canActivate = originalGuard;
  });

  class ClassesTestModule {}
  Module({
    controllers: [ClassesController],
    providers: [
      ClassesService,
      RolesGuard,
      { provide: ClassesRepository, useValue: mockClassesRepository },
      { provide: MembershipsRepository, useValue: mockMembershipsRepository },
      { provide: UsersRepository, useValue: mockUsersRepository },
    ],
  })(ClassesTestModule);

  const app = await NestFactory.create(ClassesTestModule, { logger: false });
  const contactLookups = [];
  app.get(ClassesService).fetchMemberContacts = async ids => {
    contactLookups.push(ids);
    return new Map([['student_1', { name: 'An Nguyễn', email: 'an@example.test' }]]);
  };
  configureHttpContract(app);
  await app.listen(0, '127.0.0.1');
  t.after(() => app.close());

  const base = await app.getUrl();

  async function apiRequest(path, { method = 'GET', user = 'teacher_1', body } = {}) {
    const options = {
      method,
      headers: {
        Authorization: `Bearer ${user}`,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    };
    const res = await fetch(`${base}/api/v1${path}`, options);
    const text = await res.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      json = { raw: text };
    }
    return { status: res.status, headers: res.headers, body: json };
  }

  let createdClassId;
  let createdClassCode;

  // 1. Create class (Teacher)
  await t.test('1. Teacher creates class with valid name and code; rejects non-teacher with 403', async () => {
    // Student attempt must be rejected with 403 Forbidden
    const studentRes = await apiRequest('/classes', {
      method: 'POST',
      user: 'student_1',
      body: { name: 'Lớp Không Được Phép', code: 'STUDENT1' },
    });
    assert.equal(studentRes.status, 403);
    assert.equal(studentRes.body.error?.code, 'FORBIDDEN');

    // Teacher creates class
    const teacherRes = await apiRequest('/classes', {
      method: 'POST',
      user: 'teacher_1',
      body: { name: 'Tiếng Trung Sơ Cấp K1', code: 'ZH101' },
    });
    assert.equal(teacherRes.status, 201);
    assert.equal(teacherRes.headers.get('cache-control'), 'no-store');
    assert.ok(teacherRes.body.data);
    assert.equal(teacherRes.body.data.name, 'Tiếng Trung Sơ Cấp K1');
    assert.equal(teacherRes.body.data.code, 'ZH101');
    assert.equal(teacherRes.body.data.teacherId, 'teacher_1');
    assert.equal(teacherRes.body.data.status, 'active');

    createdClassId = teacherRes.body.data.id;
    createdClassCode = teacherRes.body.data.code;
  });

  // 2. Reject duplicate class code
  await t.test('2. Reject duplicate class code with 409 Conflict', async () => {
    const dupRes = await apiRequest('/classes', {
      method: 'POST',
      user: 'teacher_1',
      body: { name: 'Lớp Trùng Mã', code: 'ZH101' },
    });
    assert.equal(dupRes.status, 409);
    assert.equal(dupRes.body.error?.code, 'CONFLICT');
  });

  // 3. Validation: reject empty/invalid class name
  await t.test('3. Validation: reject empty name with 400 Validation Error', async () => {
    const invalidRes = await apiRequest('/classes', {
      method: 'POST',
      user: 'teacher_1',
      body: { name: ' ' },
    });
    assert.equal(invalidRes.status, 400);
    assert.equal(invalidRes.body.error?.code, 'VALIDATION_ERROR');
  });

  // 4. Auto-generate code if omitted
  await t.test('4. Auto-generates unique 6-character uppercase code when code is omitted', async () => {
    const autoCodeRes = await apiRequest('/classes', {
      method: 'POST',
      user: 'teacher_1',
      body: { name: 'Lớp Tự Sinh Mã' },
    });
    assert.equal(autoCodeRes.status, 201);
    assert.ok(autoCodeRes.body.data.code);
    assert.equal(autoCodeRes.body.data.code.length, 6);
  });

  // 5. Join class (Student)
  await t.test('5. Student joins class by code -> status pending; reject non-existent code with 404', async () => {
    // Non-existent code -> 404
    const notFoundRes = await apiRequest('/classes/join', {
      method: 'POST',
      user: 'student_1',
      body: { code: 'NONEXISTENT' },
    });
    assert.equal(notFoundRes.status, 404);
    assert.equal(notFoundRes.body.error?.code, 'CLASS_NOT_FOUND');

    // Teacher joining own class -> 400 Bad Request
    const ownRes = await apiRequest('/classes/join', {
      method: 'POST',
      user: 'teacher_1',
      body: { code: createdClassCode },
    });
    assert.equal(ownRes.status, 400);
    assert.equal(ownRes.body.error?.code, 'BAD_REQUEST');

    // Student joins -> 201 Created with status pending
    const joinRes = await apiRequest('/classes/join', {
      method: 'POST',
      user: 'student_1',
      body: { code: createdClassCode.toLowerCase() }, // Case-insensitive
    });
    assert.equal(joinRes.status, 201);
    assert.equal(joinRes.body.data.status, 'pending');
    assert.equal(joinRes.body.data.className, 'Tiếng Trung Sơ Cấp K1');
    assert.equal(joinRes.body.data.reapplication, false);
  });

  // 6. Duplicate join request rejected with 409
  await t.test('6. Duplicate join request when already pending rejected with 409 Conflict', async () => {
    const dupJoinRes = await apiRequest('/classes/join', {
      method: 'POST',
      user: 'student_1',
      body: { code: createdClassCode },
    });
    assert.equal(dupJoinRes.status, 409);
    assert.equal(dupJoinRes.body.error?.code, 'CONFLICT');
  });

  // 7. Content access check while pending -> false
  await t.test('7. Content access check: pending student has no access (false); teacher has access (true)', async () => {
    // Pending student
    const studentAccess = await apiRequest(`/classes/${createdClassId}/access`, {
      user: 'student_1',
    });
    assert.equal(studentAccess.status, 200);
    assert.equal(studentAccess.body.data.hasAccess, false);
    assert.equal(studentAccess.body.data.status, 'pending');

    // Teacher owner
    const teacherAccess = await apiRequest(`/classes/${createdClassId}/access`, {
      user: 'teacher_1',
    });
    assert.equal(teacherAccess.status, 200);
    assert.equal(teacherAccess.body.data.hasAccess, true);
    assert.equal(teacherAccess.body.data.role, 'teacher');

    // Unrelated student
    const unrelatedAccess = await apiRequest(`/classes/${createdClassId}/access`, {
      user: 'student_2',
    });
    assert.equal(unrelatedAccess.status, 200);
    assert.equal(unrelatedAccess.body.data.hasAccess, false);
    assert.equal(unrelatedAccess.body.data.status, 'none');
  });

  // 8. Teacher lists class members
  await t.test('8. Teacher lists class members; other teacher or student rejected with 403', async () => {
    // Non-owner teacher -> 403 Forbidden
    const otherTeacherRes = await apiRequest(`/classes/${createdClassId}/members`, {
      user: 'teacher_2',
    });
    assert.equal(otherTeacherRes.status, 403);

    // Student -> 403 Forbidden
    const studentRes = await apiRequest(`/classes/${createdClassId}/members`, {
      user: 'student_1',
    });
    assert.equal(studentRes.status, 403);
    assert.equal(contactLookups.length, 0);

    // Owner teacher -> 200 OK with members list
    const membersRes = await apiRequest(`/classes/${createdClassId}/members`, {
      user: 'teacher_1',
    });
    assert.equal(membersRes.status, 200);
    assert.equal(membersRes.body.data.length, 1);
    assert.equal(membersRes.body.data[0].userId, 'student_1');
    assert.equal(membersRes.body.data[0].status, 'pending');
    assert.equal(membersRes.body.data[0].displayName, 'Học sinh An');
    assert.equal(membersRes.body.data[0].email, 'an@example.test');
    assert.deepEqual(contactLookups, [['student_1']]);
  });

  // 9. Teacher approves student membership
  await t.test('9. Teacher approves student; status updates to approved with statusHistory audit', async () => {
    const approveRes = await apiRequest(`/classes/${createdClassId}/members/student_1`, {
      method: 'PATCH',
      user: 'teacher_1',
      body: { status: 'approved' },
    });
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.body.data.status, 'approved');
    assert.ok(approveRes.body.data.statusHistory.some((h) => h.status === 'approved' && h.changedBy === 'teacher_1'));

    // Check content access now -> true!
    const accessRes = await apiRequest(`/classes/${createdClassId}/access`, {
      user: 'student_1',
    });
    assert.equal(accessRes.status, 200);
    assert.equal(accessRes.body.data.hasAccess, true);
    assert.equal(accessRes.body.data.status, 'approved');
  });

  // 10. Student in approved class cannot join again
  await t.test('10. Approved student calling join again rejected with 409 Conflict', async () => {
    const dupApprovedRes = await apiRequest('/classes/join', {
      method: 'POST',
      user: 'student_1',
      body: { code: createdClassCode },
    });
    assert.equal(dupApprovedRes.status, 409);
    assert.equal(dupApprovedRes.body.error?.code, 'CONFLICT');
  });

  // 11. Student leaves class -> status left, loses access
  await t.test('11. Student leaves class; status transitions to left and loses content access', async () => {
    const leaveRes = await apiRequest(`/classes/${createdClassId}/leave`, {
      method: 'POST',
      user: 'student_1',
    });
    assert.equal(leaveRes.status, 200);
    assert.equal(leaveRes.body.data.status, 'left');

    // Access check after leaving -> false!
    const accessRes = await apiRequest(`/classes/${createdClassId}/access`, {
      user: 'student_1',
    });
    assert.equal(accessRes.status, 200);
    assert.equal(accessRes.body.data.hasAccess, false);
    assert.equal(accessRes.body.data.status, 'left');
  });

  // 12. Student re-applies after leaving
  await t.test('12. Student re-applies after leaving; status transitions back to pending', async () => {
    const rejoinRes = await apiRequest('/classes/join', {
      method: 'POST',
      user: 'student_1',
      body: { code: createdClassCode },
    });
    assert.equal(rejoinRes.status, 201);
    assert.equal(rejoinRes.body.data.status, 'pending');
    assert.equal(rejoinRes.body.data.reapplication, true);
  });

  // 13. Teacher revokes student membership
  await t.test('13. Teacher re-approves then revokes member; revoked member loses content access', async () => {
    // Approve again
    await apiRequest(`/classes/${createdClassId}/members/student_1`, {
      method: 'PATCH',
      user: 'teacher_1',
      body: { status: 'approved' },
    });

    // Revoke
    const revokeRes = await apiRequest(`/classes/${createdClassId}/members/student_1`, {
      method: 'PATCH',
      user: 'teacher_1',
      body: { status: 'revoked' },
    });
    assert.equal(revokeRes.status, 200);
    assert.equal(revokeRes.body.data.status, 'revoked');

    // Access check -> false!
    const accessRes = await apiRequest(`/classes/${createdClassId}/access`, {
      user: 'student_1',
    });
    assert.equal(accessRes.status, 200);
    assert.equal(accessRes.body.data.hasAccess, false);
    assert.equal(accessRes.body.data.status, 'revoked');
  });

  // 14. Student views their memberships
  await t.test('14. Student views joined memberships via GET /classes/memberships/me', async () => {
    const myMembershipsRes = await apiRequest('/classes/memberships/me', {
      user: 'student_1',
    });
    assert.equal(myMembershipsRes.status, 200);
    assert.equal(myMembershipsRes.body.data.length, 1);
    assert.equal(myMembershipsRes.body.data[0].classId, createdClassId);
    assert.equal(myMembershipsRes.body.data[0].className, 'Tiếng Trung Sơ Cấp K1');
    assert.equal(myMembershipsRes.body.data[0].status, 'revoked');
    assert.equal('email' in myMembershipsRes.body.data[0], false);
  });

  // 15. Archived class is omitted from student memberships fetch
  await t.test('15. Archived class is excluded from GET /classes/memberships/me until restored', async () => {
    const cls = classesDb.get(createdClassId);
    cls.status = 'archived';
    const archivedRes = await apiRequest('/classes/memberships/me', { user: 'student_1' });
    assert.equal(archivedRes.status, 200);
    assert.equal(archivedRes.body.data.length, 0);

    cls.status = 'active';
    const restoredRes = await apiRequest('/classes/memberships/me', { user: 'student_1' });
    assert.equal(restoredRes.status, 200);
    assert.equal(restoredRes.body.data.length, 1);
  });
});
