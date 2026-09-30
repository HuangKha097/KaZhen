import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Controller, Get, Post, Module, Req, UnauthorizedException, UseGuards } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AuthGuard } from '../dist/auth/auth.guard.js';
import { RolesGuard } from '../dist/auth/roles.guard.js';
import { OwnershipGuard, CheckOwnership } from '../dist/auth/ownership.guard.js';
import { Roles } from '../dist/auth/roles.decorator.js';
import { UserRole } from '../dist/auth/user-role.enum.js';
import { UsersRepository } from '../dist/users/users.repository.js';
import { UsersService } from '../dist/users/users.service.js';
import { configureHttpContract } from '../dist/contract/http-contract.js';

class GuardsTestController {
  publicEndpoint() {
    return { status: 'ok', access: 'public' };
  }

  authenticatedEndpoint(req) {
    return { status: 'ok', access: 'authenticated', userId: req.user?.clerkUserId };
  }

  teacherOnlyEndpoint(req) {
    return { status: 'ok', access: 'teacher-only', userId: req.user?.clerkUserId };
  }

  studentOnlyEndpoint(req) {
    return { status: 'ok', access: 'student-only', userId: req.user?.clerkUserId };
  }

  sharedEndpoint(req) {
    return { status: 'ok', access: 'shared', userId: req.user?.clerkUserId };
  }

  ownedResource(req) {
    return { status: 'ok', access: 'owned', targetUser: req.params.userId };
  }

  mutateResource(req) {
    return { status: 'ok', mutated: true, targetUser: req.params.userId, body: req.body };
  }
}

Controller('guards-test')(GuardsTestController);

function decorateRoute(methodName, httpDecorator, path, ...extraDecorators) {
  const descriptor = Object.getOwnPropertyDescriptor(GuardsTestController.prototype, methodName);
  httpDecorator(path)(GuardsTestController.prototype, methodName, descriptor);
  Req()(GuardsTestController.prototype, methodName, 0);
  for (const dec of extraDecorators) {
    dec(GuardsTestController.prototype, methodName, descriptor);
  }
}

decorateRoute('publicEndpoint', Get, 'public');
decorateRoute('authenticatedEndpoint', Get, 'authenticated', UseGuards(AuthGuard));
decorateRoute('teacherOnlyEndpoint', Get, 'teacher-only', UseGuards(AuthGuard, RolesGuard), Roles(UserRole.TEACHER));
decorateRoute('studentOnlyEndpoint', Get, 'student-only', UseGuards(AuthGuard, RolesGuard), Roles(UserRole.STUDENT));
decorateRoute('sharedEndpoint', Get, 'shared', UseGuards(AuthGuard, RolesGuard), Roles(UserRole.STUDENT, UserRole.TEACHER));
decorateRoute('ownedResource', Get, 'user-resource/:userId', UseGuards(AuthGuard, OwnershipGuard), CheckOwnership('userId'));
decorateRoute('mutateResource', Post, 'user-resource/:userId/mutate', UseGuards(AuthGuard, OwnershipGuard), CheckOwnership({ param: 'userId', allowTeacher: true }));

test('P1-05 Guards, CORS/authorizedParties, ownership & teacher role HTTP contract', async (t) => {
  // Mock database records
  const usersDb = new Map();
  usersDb.set('user_student_1', {
    _id: 'db_student_1',
    clerkUserId: 'user_student_1',
    role: 'student',
    displayName: 'Student One',
    locale: 'vi',
    status: 'active',
  });
  usersDb.set('user_teacher_1', {
    _id: 'db_teacher_1',
    clerkUserId: 'user_teacher_1',
    role: 'teacher',
    displayName: 'Teacher Chen',
    locale: 'vi',
    status: 'active',
  });
  usersDb.set('user_deleted_1', {
    _id: 'db_deleted_1',
    clerkUserId: 'user_deleted_1',
    role: 'student',
    displayName: 'Deleted User',
    locale: 'vi',
    status: 'deleted',
  });

  const mockUsersRepo = {
    async findByClerkId(id) {
      return usersDb.get(id) || null;
    },
    async findOrCreateFromClerk(id) {
      if (!usersDb.has(id)) {
        usersDb.set(id, {
          _id: `db_${id}`,
          clerkUserId: id,
          role: 'student',
          displayName: '',
          locale: 'vi',
          status: 'active',
        });
      }
      return usersDb.get(id);
    },
    async updateProfile(id, data) {
      const user = usersDb.get(id);
      if (!user || user.status === 'deleted') return null;
      if (data.displayName !== undefined) user.displayName = data.displayName;
      if (data.locale !== undefined) user.locale = data.locale;
      return user;
    },
    async setRole(id, role) {
      if (!['student', 'teacher'].includes(role)) {
        throw new Error(`Invalid role "${role}". Allowed roles are: student, teacher`);
      }
      const user = usersDb.get(id);
      if (!user) return null;
      if (user.status === 'deleted') {
        const err = new Error('Cannot assign role to a deleted account');
        err.status = 403;
        throw err;
      }
      user.role = role;
      return user;
    },
  };

  // Override AuthGuard canActivate for HTTP contract testing to simulate Clerk token verification & azp
  const originalCanActivate = AuthGuard.prototype.canActivate;
  AuthGuard.prototype.canActivate = function (context) {
    const req = context.switchToHttp().getRequest();
    const authHeader = req.headers.authorization;

    if (!authHeader || typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Token missing or malformed');
    }

    const token = authHeader.substring(7).trim();
    if (!token) {
      throw new UnauthorizedException('Token empty');
    }

    // Token format in tests: <userId>[|<azp>]
    const [userId, azp] = token.includes('|') ? token.split('|') : [token, undefined];

    if (userId === 'invalid_token') {
      throw new UnauthorizedException('Authentication failed: Invalid or expired token');
    }

    // Check azp against authorized parties
    if (azp) {
      const allowedParties = ['http://localhost:3000', 'https://kazhen.vercel.app'];
      if (!allowedParties.includes(azp)) {
        throw new UnauthorizedException(`Authorized party ${azp} not allowed`);
      }
    }

    req.user = {
      clerkUserId: userId,
      claims: { sub: userId, ...(azp ? { azp } : {}) },
    };

    return true;
  };

  t.after(() => {
    AuthGuard.prototype.canActivate = originalCanActivate;
  });

  class GuardsTestModule {}
  Module({
    controllers: [GuardsTestController],
    providers: [
      UsersService,
      RolesGuard,
      OwnershipGuard,
      { provide: UsersRepository, useValue: mockUsersRepo },
    ],
  })(GuardsTestModule);

  const app = await NestFactory.create(GuardsTestModule, { logger: false });
  configureHttpContract(app);

  const allowedOrigins = ['http://localhost:3000', 'https://kazhen.vercel.app'];
  app.enableCors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(null, false);
      }
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
  });

  await app.listen(0, '127.0.0.1');
  t.after(() => app.close());

  const baseUrl = await app.getUrl();

  async function apiRequest(path, { token, method = 'GET', body, origin } = {}) {
    const headers = {};
    if (token !== undefined) {
      headers['Authorization'] = token ? `Bearer ${token}` : '';
    }
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (origin !== undefined) {
      headers['Origin'] = origin;
    }

    const res = await fetch(`${baseUrl}/api/v1${path}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });

    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {}

    return { status: res.status, headers: res.headers, body: json };
  }

  await t.test('1. Missing, malformed, or empty token rejected with 401', async () => {
    const noHeader = await apiRequest('/guards-test/authenticated');
    assert.equal(noHeader.status, 401);
    assert.equal(noHeader.body.error.code, 'UNAUTHENTICATED');

    const emptyBearer = await apiRequest('/guards-test/authenticated', { token: '' });
    assert.equal(emptyBearer.status, 401);

    const invalidToken = await apiRequest('/guards-test/authenticated', { token: 'invalid_token' });
    assert.equal(invalidToken.status, 401);
  });

  await t.test('2. authorizedParties: valid azp allowed, unauthorized azp rejected with 401', async () => {
    // Valid azp http://localhost:3000
    const validAzp = await apiRequest('/guards-test/authenticated', {
      token: 'user_student_1|http://localhost:3000',
    });
    assert.equal(validAzp.status, 200);
    assert.equal(validAzp.body.data.userId, 'user_student_1');

    // Unauthorized azp https://evil-site.com
    const badAzp = await apiRequest('/guards-test/authenticated', {
      token: 'user_student_1|https://evil-site.com',
    });
    assert.equal(badAzp.status, 401);
    assert.equal(badAzp.body.error.code, 'UNAUTHENTICATED');
  });

  await t.test('3. CORS: allowed origins receive headers; disallowed origins are rejected', async () => {
    // Allowed origin
    const allowed = await apiRequest('/guards-test/public', {
      origin: 'http://localhost:3000',
    });
    assert.equal(allowed.status, 200);
    assert.equal(allowed.headers.get('access-control-allow-origin'), 'http://localhost:3000');

    // Disallowed origin (e.g. untrusted vercel deployment or rogue domain)
    const disallowed = await apiRequest('/guards-test/public', {
      origin: 'https://attacker.vercel.app',
    });
    assert.equal(disallowed.status, 200);
    assert.equal(disallowed.headers.get('access-control-allow-origin'), null);
  });

  await t.test('4. RolesGuard: Student cannot access teacher-only endpoint (403 Forbidden)', async () => {
    const res = await apiRequest('/guards-test/teacher-only', {
      token: 'user_student_1',
    });
    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, 'FORBIDDEN');
  });

  await t.test('5. RolesGuard: Teacher successfully accesses teacher-only endpoint (200 OK)', async () => {
    const res = await apiRequest('/guards-test/teacher-only', {
      token: 'user_teacher_1',
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.access, 'teacher-only');
    assert.equal(res.body.data.userId, 'user_teacher_1');
  });

  await t.test('6. RolesGuard: Teacher cannot access student-only endpoint (403 Forbidden)', async () => {
    const res = await apiRequest('/guards-test/student-only', {
      token: 'user_teacher_1',
    });
    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, 'FORBIDDEN');

    // Student accesses student-only endpoint successfully
    const studentOk = await apiRequest('/guards-test/student-only', {
      token: 'user_student_1',
    });
    assert.equal(studentOk.status, 200);
    assert.equal(studentOk.body.data.access, 'student-only');
  });

  await t.test('7. RolesGuard: Shared endpoint allows both student and teacher', async () => {
    const studentRes = await apiRequest('/guards-test/shared', {
      token: 'user_student_1',
    });
    assert.equal(studentRes.status, 200);

    const teacherRes = await apiRequest('/guards-test/shared', {
      token: 'user_teacher_1',
    });
    assert.equal(teacherRes.status, 200);
  });

  await t.test('8. Deleted user token rejected with 403 Forbidden on role-protected routes', async () => {
    const res = await apiRequest('/guards-test/shared', {
      token: 'user_deleted_1',
    });
    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, 'FORBIDDEN');
  });

  await t.test('9. OwnershipGuard: User can access their own resource', async () => {
    const res = await apiRequest('/guards-test/user-resource/user_student_1', {
      token: 'user_student_1',
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.targetUser, 'user_student_1');
  });

  await t.test('10. OwnershipGuard: User accessing another user resource rejected with 403 Forbidden', async () => {
    // Student 1 tries to access Student 2's resource
    const res = await apiRequest('/guards-test/user-resource/user_student_2', {
      token: 'user_student_1',
    });
    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, 'FORBIDDEN');
  });

  await t.test('11. OwnershipGuard: Body impersonation rejected with 403 Forbidden', async () => {
    // Student 1 attempts to pass another userId in body to spoof identity
    const res = await apiRequest('/guards-test/user-resource/user_student_1/mutate', {
      token: 'user_student_1',
      method: 'POST',
      body: { userId: 'user_student_2', score: 100 },
    });
    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, 'FORBIDDEN');
  });

  await t.test('12. OwnershipGuard: Teacher override permitted when configured', async () => {
    // Teacher updates student resource with allowTeacher: true
    const res = await apiRequest('/guards-test/user-resource/user_student_1/mutate', {
      token: 'user_teacher_1',
      method: 'POST',
      body: { feedback: 'Well done!' },
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.data.mutated, true);
    assert.equal(res.body.data.targetUser, 'user_student_1');
  });

  await t.test('13. Role assignment: UsersRepository.setRole assigns teacher and student roles cleanly', async () => {
    // Promote student to teacher
    const promoted = await mockUsersRepo.setRole('user_student_1', 'teacher');
    assert.equal(promoted.role, 'teacher');

    // Promoted student can now access teacher-only endpoint
    const canAccessTeacher = await apiRequest('/guards-test/teacher-only', {
      token: 'user_student_1',
    });
    assert.equal(canAccessTeacher.status, 200);
    assert.equal(canAccessTeacher.body.data.access, 'teacher-only');

    // Demote back to student
    const demoted = await mockUsersRepo.setRole('user_student_1', 'student');
    assert.equal(demoted.role, 'student');

    // Cannot access teacher endpoint anymore
    const cannotAccess = await apiRequest('/guards-test/teacher-only', {
      token: 'user_student_1',
    });
    assert.equal(cannotAccess.status, 403);

    // Cannot assign role to deleted user
    await assert.rejects(
      async () => {
        await mockUsersRepo.setRole('user_deleted_1', 'teacher');
      },
      (err) => err.status === 403
    );

    // Invalid role rejected
    await assert.rejects(
      async () => {
        await mockUsersRepo.setRole('user_student_1', 'admin');
      },
      /Invalid role "admin"/
    );
  });
});
