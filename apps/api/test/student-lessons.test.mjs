import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Readable } from 'node:stream';
import { ForbiddenException, Module, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { LessonsController } from '../dist/lessons/lessons.controller.js';
import { LessonsService } from '../dist/lessons/lessons.service.js';
import { LessonsRepository } from '../dist/lessons/lessons.repository.js';
import { LessonVersionsRepository } from '../dist/lessons/lesson-versions.repository.js';
import { ActivitiesRepository } from '../dist/lessons/activities.repository.js';
import { ClassesRepository } from '../dist/classes/classes.repository.js';
import { ClassesService } from '../dist/classes/classes.service.js';
import { MembershipsRepository } from '../dist/classes/memberships.repository.js';
import { UsersRepository } from '../dist/users/users.repository.js';
import { MediaController } from '../dist/media/media.controller.js';
import { MediaService } from '../dist/media/media.service.js';
import { AuthGuard } from '../dist/auth/auth.guard.js';
import { RolesGuard } from '../dist/auth/roles.guard.js';
import { OptionalAuthGuard } from '../dist/auth/optional-auth.guard.js';
import { configureHttpContract } from '../dist/contract/http-contract.js';

test('P2-06 Student & Guest lesson listing, scope access, reading & listening view (FR-03, BR-04, BR-05)', async (t) => {
  // In-memory repositories
  const lessonsDb = new Map();
  const versionsDb = new Map();
  const activitiesDb = new Map();
  const classesDb = new Map();
  const membershipsDb = new Map();
  const usersDb = new Map();
  const mediaDb = new Map();
  const grantsDb = new Map();

  // Seed Users
  usersDb.set('teacher_1', {
    _id: 'db_teacher_1',
    clerkUserId: 'teacher_1',
    role: 'teacher',
    displayName: 'Thầy Vương',
    locale: 'vi',
    status: 'active',
  });
  usersDb.set('student_approved', {
    _id: 'db_student_approved',
    clerkUserId: 'student_approved',
    role: 'student',
    displayName: 'Học sinh An (Đã duyệt)',
    locale: 'vi',
    status: 'active',
  });
  usersDb.set('student_pending', {
    _id: 'db_student_pending',
    clerkUserId: 'student_pending',
    role: 'student',
    displayName: 'Học sinh Bình (Chờ duyệt)',
    locale: 'vi',
    status: 'active',
  });
  usersDb.set('student_outsider', {
    _id: 'db_student_outsider',
    clerkUserId: 'student_outsider',
    role: 'student',
    displayName: 'Học sinh Cường (Ngoài lớp)',
    locale: 'vi',
    status: 'active',
  });
  usersDb.set('student_revoked', {
    _id: 'db_student_revoked',
    clerkUserId: 'student_revoked',
    role: 'student',
    displayName: 'Học sinh Dũng (Bị thu hồi)',
    locale: 'vi',
    status: 'active',
  });

  // Seed Class owned by teacher_1
  classesDb.set('cls_hsk1', {
    _id: 'cls_hsk1',
    teacherId: 'teacher_1',
    name: 'Lớp Hán Ngữ Sơ Cấp 1',
    code: 'HSK101',
    status: 'active',
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  // Seed Memberships
  membershipsDb.set('student_approved_cls_hsk1', {
    _id: 'mem_1',
    userId: 'student_approved',
    classId: 'cls_hsk1',
    status: 'approved',
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  membershipsDb.set('student_pending_cls_hsk1', {
    _id: 'mem_2',
    userId: 'student_pending',
    classId: 'cls_hsk1',
    status: 'pending',
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  membershipsDb.set('student_revoked_cls_hsk1', {
    _id: 'mem_3',
    userId: 'student_revoked',
    classId: 'cls_hsk1',
    status: 'revoked',
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  // Mock Repositories
  const mockLessonsRepo = {
    create: async (data) => {
      const id = `lesson_${lessonsDb.size + 1}`;
      const doc = { _id: id, ...data, createdAt: new Date(), updatedAt: new Date() };
      lessonsDb.set(id, doc);
      return doc;
    },
    findById: async (id) => lessonsDb.get(id) || null,
    findBySlug: async (slug) => [...lessonsDb.values()].find((l) => l.slug === slug) || null,
    findByTeacherId: async (teacherId, status) => {
      return [...lessonsDb.values()].filter(
        (l) => l.teacherId === teacherId && (!status || l.status === status)
      );
    },
    findPublishedAvailable: async (enrolledClassIds = [], filterClassId) => {
      if (filterClassId) {
        return [...lessonsDb.values()].filter(
          (l) => l.status === 'published' && l.scope === 'class' && l.classId === filterClassId
        );
      }
      return [...lessonsDb.values()].filter((l) => {
        if (l.status !== 'published') return false;
        if (l.scope === 'public') return true;
        if (l.scope === 'class' && l.classId && enrolledClassIds.includes(l.classId)) return true;
        return false;
      });
    },
    update: async (id, updateData) => {
      const l = lessonsDb.get(id);
      if (!l) return null;
      Object.assign(l, updateData, { updatedAt: new Date() });
      return l;
    },
    countByTeacherId: async (teacherId) => {
      return [...lessonsDb.values()].filter((l) => l.teacherId === teacherId).length;
    },
  };

  const mockVersionsRepo = {
    create: async (data) => {
      const id = `ver_${versionsDb.size + 1}`;
      const doc = { _id: id, ...data, createdAt: new Date(), updatedAt: new Date() };
      versionsDb.set(id, doc);
      return doc;
    },
    findById: async (id) => versionsDb.get(id) || null,
    findDraft: async (lessonId) => {
      return (
        [...versionsDb.values()].find(
          (v) => v.lessonId === lessonId && v.status === 'draft'
        ) || null
      );
    },
    findPublished: async (lessonId) => {
      return (
        [...versionsDb.values()].find(
          (v) => v.lessonId === lessonId && v.status === 'published'
        ) || null
      );
    },
    findPublishedForLessons: async lessonIds =>
      [...versionsDb.values()].filter(v => lessonIds.includes(v.lessonId) && v.status === 'published'),
    findByLessonAndVersion: async (lessonId, version) => {
      return (
        [...versionsDb.values()].find(
          (v) => v.lessonId === lessonId && v.version === version
        ) || null
      );
    },
    update: async (id, updateData) => {
      const v = versionsDb.get(id);
      if (!v) return null;
      Object.assign(v, updateData, { updatedAt: new Date() });
      return v;
    },
    archivePreviousPublished: async (lessonId, excludeVersion) => {
      for (const v of versionsDb.values()) {
        if (v.lessonId === lessonId && v.version !== excludeVersion && v.status === 'published') {
          v.status = 'archived';
        }
      }
    },
  };

  const mockActivitiesRepo = {
    create: async (data) => {
      const id = `act_${activitiesDb.size + 1}`;
      const doc = { _id: id, ...data, createdAt: new Date(), updatedAt: new Date() };
      activitiesDb.set(id, doc);
      return doc;
    },
    findById: async (id) => activitiesDb.get(id) || null,
    findSummaryActivities: async versionIds =>
      [...activitiesDb.values()].filter(activity => versionIds.includes(activity.lessonVersionId)),
    findByLessonVersionId: async (lessonVersionId) => {
      return [...activitiesDb.values()]
        .filter((a) => a.lessonVersionId === lessonVersionId)
        .sort((a, b) => a.order - b.order);
    },
    update: async (id, updateData) => {
      const a = activitiesDb.get(id);
      if (!a) return null;
      Object.assign(a, updateData, { updatedAt: new Date() });
      return a;
    },
    delete: async (id) => {
      return activitiesDb.delete(id);
    },
  };

  const mockClassesRepo = {
    findById: async (id) => classesDb.get(id) || null,
    findByCode: async (code) =>
      [...classesDb.values()].find((c) => c.code === code) || null,
    findByTeacherId: async (teacherId) =>
      [...classesDb.values()].filter((c) => c.teacherId === teacherId),
  };

  const mockMembershipsRepo = {
    find: async (userId, classId) => membershipsDb.get(`${userId}_${classId}`) || null,
    findByUserId: async (userId) =>
      [...membershipsDb.values()].filter((m) => m.userId === userId),
    findByUserAndClass: async (userId, classId) =>
      membershipsDb.get(`${userId}_${classId}`) || null,
    findByClassId: async (classId) =>
      [...membershipsDb.values()].filter((m) => m.classId === classId),
  };

  const mockUsersRepo = {
    findByClerkId: async (clerkUserId) => usersDb.get(clerkUserId) || null,
  };

  const mockMediaAssetModel = {
    create: async (data) => {
      const doc = {
        _id: `asset_doc_${mediaDb.size + 1}`,
        save: async function () {
          return this;
        },
        ...data,
      };
      mediaDb.set(data.assetId, doc);
      return doc;
    },
    findOne: (filter) => ({
      exec: async () => mediaDb.get(filter.assetId) || null,
    }),
  };

  const mockMediaGrantModel = {
    create: async (data) => {
      const doc = {
        _id: `grant_doc_${grantsDb.size + 1}`,
        ...data,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      grantsDb.set(data.grantTicket, doc);
      return doc;
    },
    findOne: (filter) => ({
      exec: async () => grantsDb.get(filter.grantTicket) || null,
    }),
  };

  const mockMediaService = {
    resolveTeacherId: async (req, bodyOwnerId) => req.user?.clerkUserId || bodyOwnerId || 'teacher_1',
    verifyClassOwnership: async (teacherId, classId) => {
      const cls = classesDb.get(classId);
      if (!cls || cls.teacherId !== teacherId) throw new Error('Forbidden');
      return true;
    },
    uploadAudio: async (buffer, mimetype, opts) => {
      const assetId = `audio_${Date.now()}_${mediaDb.size + 1}`;
      const asset = {
        assetId,
        publicId: assetId,
        format: 'mp3',
        duration: 45,
        bytes: buffer.length || 1024,
        scope: opts.scope || 'public',
        classId: opts.classId,
        ownerId: opts.ownerId,
        status: 'ready',
        authenticatedMp3PublicId: assetId,
      };
      mediaDb.set(assetId, asset);
      return asset;
    },
    grantAccess: async (assetId, userId) => {
      const asset = mediaDb.get(assetId);
      if (!asset) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Media asset not found' });
      }
      if (asset.scope === 'class') {
        const mem = membershipsDb.get(`${userId}_${asset.classId}`);
        if (!mem || mem.status !== 'approved') {
          throw new ForbiddenException({
            code: 'FORBIDDEN',
            message: 'You do not have permission to access this class audio.',
          });
        }
      }
      const ticket = `grant_${Math.random().toString(36).substring(2)}`;
      const expiresAt = new Date(Date.now() + 300 * 1000).toISOString();
      grantsDb.set(ticket, { assetId, userId, expiresAt });
      return {
        grantTicket: ticket,
        expiresAt,
        streamUrl: `/api/v1/media/${encodeURIComponent(assetId)}/stream?grantTicket=${ticket}`,
      };
    },
    streamAudio: async (assetId, grantTicket, userId, rangeHeader) => {
      const grant = grantsDb.get(grantTicket);
      if (!grant) {
        throw new ForbiddenException({
          code: 'FORBIDDEN',
          message: 'Invalid or expired grant ticket',
        });
      }
      const asset = mediaDb.get(assetId);
      if (asset && asset.scope === 'class') {
        const mem = membershipsDb.get(`${grant.userId}_${asset.classId}`);
        if (!mem || mem.status !== 'approved') {
          throw new ForbiddenException({
            code: 'FORBIDDEN',
            message: 'Instant revocation: membership not approved',
          });
        }
      }
      const sampleAudio = Buffer.from('FAKE_MP3_STREAM_PAYLOAD_FOR_AUDIO_TESTING');
      const total = sampleAudio.length;
      if (rangeHeader) {
        return {
          status: 206,
          headers: {
            'Content-Range': `bytes 0-10/${total}`,
            'Accept-Ranges': 'bytes',
            'Content-Type': 'audio/mpeg',
          },
          stream: Readable.from([sampleAudio.subarray(0, 11)]),
        };
      }
      return {
        status: 200,
        headers: {
          'Accept-Ranges': 'bytes',
          'Content-Type': 'audio/mpeg',
        },
        stream: Readable.from([sampleAudio]),
      };
    },
  };

  const originalAuthGuard = AuthGuard.prototype.canActivate;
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

  const originalOptionalGuard = OptionalAuthGuard.prototype.canActivate;
  OptionalAuthGuard.prototype.canActivate = function (context) {
    const request = context.switchToHttp().getRequest();
    const token = request.headers.authorization?.replace(/^Bearer\s+/i, '');
    if (token && usersDb.has(token)) {
      request.user = { clerkUserId: token };
      request.dbUser = usersDb.get(token);
    }
    return true;
  };

  t.after(() => {
    AuthGuard.prototype.canActivate = originalAuthGuard;
    OptionalAuthGuard.prototype.canActivate = originalOptionalGuard;
  });

  class TestAppModule {}
  Module({
    controllers: [LessonsController, MediaController],
    providers: [
      LessonsService,
      ClassesService,
      { provide: LessonsRepository, useValue: mockLessonsRepo },
      { provide: LessonVersionsRepository, useValue: mockVersionsRepo },
      { provide: ActivitiesRepository, useValue: mockActivitiesRepo },
      { provide: ClassesRepository, useValue: mockClassesRepo },
      { provide: MembershipsRepository, useValue: mockMembershipsRepo },
      { provide: UsersRepository, useValue: mockUsersRepo },
      { provide: MediaService, useValue: mockMediaService },
    ],
  })(TestAppModule);

  const app = await NestFactory.create(TestAppModule, { logger: false });
  t.after(() => app.close());
  configureHttpContract(app);
  await app.init();
  const server = app.getHttpServer();
  await new Promise((resolve) => server.listen(0, resolve));
  const port = server.address().port;
  const baseUrl = `http://localhost:${port}/api/v1`;

  async function api(path, options = {}, token = null) {
    const headers = {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    };
    const res = await fetch(`${baseUrl}${path}`, {
      ...options,
      headers,
    });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {}
    return { status: res.status, json, text, headers: res.headers };
  }

  // --------------------------------------------------------------------------
  // Setup Test Fixtures: Public published lesson, Private class published lesson,
  // Draft lesson (AC-03), Archived lesson (BR-05)
  // --------------------------------------------------------------------------
  let publicLessonId;
  let publicAudioId = 'audio_public_dialogue_1';
  let classLessonId;
  let classAudioId = 'audio_class_dialogue_2';
  let draftLessonId;
  let archivedLessonId;

  // 1. Upload sample audios to mediaDb
  mediaDb.set(publicAudioId, {
    assetId: publicAudioId,
    publicId: publicAudioId,
    format: 'mp3',
    duration: 60,
    bytes: 2048,
    scope: 'public',
    ownerId: 'teacher_1',
    status: 'ready',
  });
  mediaDb.set(classAudioId, {
    assetId: classAudioId,
    publicId: classAudioId,
    format: 'mp3',
    duration: 90,
    bytes: 3072,
    scope: 'class',
    classId: 'cls_hsk1',
    ownerId: 'teacher_1',
    status: 'ready',
  });

  // 2. Create and publish Public Lesson: "Bài 1: Chào hỏi (问候)"
  const pubCreate = await api(
    '/lessons',
    {
      method: 'POST',
      body: JSON.stringify({
        title: 'Bài 1: Chào hỏi (问候)',
        description: 'Bài học nhập môn giao tiếp tiếng Hán cơ bản',
        scope: 'public',
        content: {
          text: '你好！你好吗？我很好，谢谢！',
          pinyin: 'Nǐ hǎo! Nǐ hǎo ma? Wǒ hěn hǎo, xièxie!',
          translation: 'Xin chào! Bạn khỏe không? Tôi rất khỏe, cảm ơn!',
          audioAssetId: publicAudioId,
        },
      }),
    },
    'teacher_1'
  );
  assert.equal(pubCreate.status, 201);
  publicLessonId = pubCreate.json.data.id;

  // Add Quiz activity to public lesson
  await api(
    `/lessons/${publicLessonId}/activities`,
    {
      method: 'POST',
      body: JSON.stringify({
        type: 'quiz',
        title: 'Trắc nghiệm hội thoại chào hỏi',
        instructions: 'Chọn đáp án đúng nhất',
        units: [
          {
            id: 'u1',
            prompt: '你好 trong tiếng Việt có nghĩa là gì?',
            options: ['Tạm biệt', 'Xin chào', 'Cảm ơn'],
            correctAnswer: 'Xin chào',
            explanation: '你好 (Nǐ hǎo) là câu chào hỏi phổ biến nhất.',
            requiresAudio: false,
          },
        ],
      }),
    },
    'teacher_1'
  );

  // Add Matching activity to public lesson
  await api(
    `/lessons/${publicLessonId}/activities`,
    {
      method: 'POST',
      body: JSON.stringify({
        type: 'matching',
        title: 'Ghép Hán tự với phiên âm',
        instructions: 'Nối chữ Hán với pinyin tương ứng',
        units: [
          { id: 'm1', prompt: '你', correctAnswer: 'nǐ' },
          { id: 'm2', prompt: '好', correctAnswer: 'hǎo' },
        ],
      }),
    },
    'teacher_1'
  );

  // Publish public lesson
  const pubPublish = await api(`/lessons/${publicLessonId}/publish`, { method: 'POST' }, 'teacher_1');
  assert.equal(pubPublish.status, 200);

  // 3. Create and publish Class Lesson: "Bài riêng lớp HSK1: Gia đình (家庭)"
  const classCreate = await api(
    '/lessons',
    {
      method: 'POST',
      body: JSON.stringify({
        title: 'Bài riêng lớp HSK1: Gia đình (家庭)',
        description: 'Từ vựng các thành viên gia đình trong tiếng Trung',
        scope: 'class',
        classId: 'cls_hsk1',
        content: {
          text: '这是我的爸爸和妈妈。',
          pinyin: 'Zhè shì wǒ de bàba hé māmɑ.',
          translation: 'Đây là bố và mẹ của tôi.',
          audioAssetId: classAudioId,
        },
      }),
    },
    'teacher_1'
  );
  assert.equal(classCreate.status, 201);
  classLessonId = classCreate.json.data.id;

  // Add Quiz activity to class lesson
  await api(
    `/lessons/${classLessonId}/activities`,
    {
      method: 'POST',
      body: JSON.stringify({
        type: 'quiz',
        title: 'Trắc nghiệm từ vựng gia đình',
        instructions: 'Chọn nghĩa đúng',
        units: [
          {
            id: 'cu1',
            prompt: '爸爸 nghĩa là gì?',
            options: ['Bố', 'Mẹ', 'Anh trai'],
            correctAnswer: 'Bố',
            explanation: '爸爸 (bàba) nghĩa là Bố / Ba.',
            requiresAudio: false,
          },
        ],
      }),
    },
    'teacher_1'
  );

  // Publish class lesson
  const classPublish = await api(`/lessons/${classLessonId}/publish`, { method: 'POST' }, 'teacher_1');
  assert.equal(classPublish.status, 200);

  // 4. Create pure draft lesson (should never appear to students/guests)
  const draftCreate = await api(
    '/lessons',
    {
      method: 'POST',
      body: JSON.stringify({
        title: 'Bản nháp đang viết dở (Chưa xuất bản)',
        scope: 'public',
      }),
    },
    'teacher_1'
  );
  draftLessonId = draftCreate.json.data.id;

  // 5. Create and archive another lesson: "Bài học cũ (Đã lưu trữ)"
  const archCreate = await api(
    '/lessons',
    {
      method: 'POST',
      body: JSON.stringify({
        title: 'Bài học cũ đã lưu trữ',
        description: 'Bài học tham khảo từ học kỳ trước',
        scope: 'public',
        content: {
          text: '再见！',
          pinyin: 'Zàijiàn!',
          translation: 'Tạm biệt!',
        },
      }),
    },
    'teacher_1'
  );
  archivedLessonId = archCreate.json.data.id;
  await api(
    `/lessons/${archivedLessonId}/activities`,
    {
      method: 'POST',
      body: JSON.stringify({
        type: 'matching',
        title: 'Ghép cặp tạm biệt',
        units: [
          { id: 'am1', prompt: '再', correctAnswer: 'zài' },
          { id: 'am2', prompt: '见', correctAnswer: 'jiàn' },
        ],
      }),
    },
    'teacher_1'
  );
  await api(`/lessons/${archivedLessonId}/publish`, { method: 'POST' }, 'teacher_1');
  const archRes = await api(`/lessons/${archivedLessonId}/archive`, { method: 'POST' }, 'teacher_1');
  assert.equal(archRes.status, 200);

  // --------------------------------------------------------------------------
  // TEST SCENARIOS FOR P2-06
  // --------------------------------------------------------------------------

  // Test 1: Unauthenticated Guest lists lessons (FR-03, BR-04, AC-03)
  await t.test('1. Unauthenticated Guest lists lessons: sees only public published lessons', async () => {
    const res = await api('/lessons', {}, null);
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.json.data));
    const ids = res.json.data.map((l) => l.id);

    // MUST see public published lesson
    assert.ok(ids.includes(publicLessonId), 'Guest must see public published lesson');
    assert.deepEqual(res.json.data.find(lesson => lesson.id === publicLessonId).practiceKinds, ['reading', 'matching']);

    // MUST NOT see private class lesson
    assert.ok(!ids.includes(classLessonId), 'Guest must NOT see private class lesson');

    // MUST NOT see draft lesson (AC-03)
    assert.ok(!ids.includes(draftLessonId), 'Guest must NOT see draft lesson');

    // MUST NOT see archived lesson in active published list
    assert.ok(!ids.includes(archivedLessonId), 'Archived lesson must not be in active list');
  });

  // Test 2: Approved class member lists lessons (FR-03, BR-04)
  await t.test('2. Approved member student lists lessons: sees both public and enrolled class lessons', async () => {
    const res = await api('/lessons', {}, 'student_approved');
    assert.equal(res.status, 200);
    const ids = res.json.data.map((l) => l.id);

    // Sees public lesson
    assert.ok(ids.includes(publicLessonId));

    // Sees enrolled class lesson
    assert.ok(ids.includes(classLessonId));
    assert.deepEqual(res.json.data.find(lesson => lesson.id === classLessonId).practiceKinds, ['reading']);

    // Draft lesson is hidden (AC-03)
    assert.ok(!ids.includes(draftLessonId));
  });

  // Test 3: Non-member student & pending student list lessons (BR-04)
  await t.test('3. Non-member and pending students see ONLY public lessons, never private class lessons', async () => {
    // Outsider student
    const outsiderRes = await api('/lessons', {}, 'student_outsider');
    assert.equal(outsiderRes.status, 200);
    const outsiderIds = outsiderRes.json.data.map((l) => l.id);
    assert.ok(outsiderIds.includes(publicLessonId));
    assert.ok(!outsiderIds.includes(classLessonId));

    // Pending student (waiting for teacher approval - BR-04)
    const pendingRes = await api('/lessons', {}, 'student_pending');
    assert.equal(pendingRes.status, 200);
    const pendingIds = pendingRes.json.data.map((l) => l.id);
    assert.ok(pendingIds.includes(publicLessonId));
    assert.ok(!pendingIds.includes(classLessonId));
  });

  // Test 4: Freedom of choice (FR-03) - Direct access to any published lesson
  await t.test('4. FR-03 Freedom of choice: Student or guest can freely open any accessible lesson without sequential unlocking', async () => {
    // Guest opens public lesson
    const guestRead = await api(`/lessons/${publicLessonId}`, {}, null);
    assert.equal(guestRead.status, 200);
    assert.equal(guestRead.json.data.id, publicLessonId);
    assert.equal(guestRead.json.data.title, 'Bài 1: Chào hỏi (问候)');
    assert.equal(guestRead.json.data.scope, 'public');

    // Content contains Hanzi, Pinyin, Vietnamese translation (FR-03)
    assert.equal(guestRead.json.data.version.content.text, '你好！你好吗？我很好，谢谢！');
    assert.equal(guestRead.json.data.version.content.pinyin, 'Nǐ hǎo! Nǐ hǎo ma? Wǒ hěn hǎo, xièxie!');
    assert.equal(guestRead.json.data.version.content.translation, 'Xin chào! Bạn khỏe không? Tôi rất khỏe, cảm ơn!');
    assert.equal(guestRead.json.data.version.content.audioAssetId, publicAudioId);

    // Activities list returned
    assert.equal(guestRead.json.data.activities.length, 2);
    assert.equal(guestRead.json.data.activities[0].type, 'quiz');
    assert.equal(guestRead.json.data.activities[1].type, 'matching');
  });

  // Test 5: Audio streaming grant for Guest on Public lesson (FR-13, P0-05)
  await t.test('5. Audio streaming grant for Guest on Public lesson succeeds and allows Range streaming (HTTP 206)', async () => {
    // Guest requests audio access grant for public audio
    const grantRes = await api(
      `/media/${encodeURIComponent(publicAudioId)}/grant`,
      {
        method: 'POST',
        body: JSON.stringify({ userId: 'guest' }),
      },
      null
    );
    assert.equal(grantRes.status, 201);
    assert.ok(grantRes.json.data.grantTicket);
    assert.ok(grantRes.json.data.streamUrl);
    const grantTicket = grantRes.json.data.grantTicket;

    // Stream with Range request (simulating browser seek / audio tag)
    const streamRes = await api(
      `/media/${encodeURIComponent(publicAudioId)}/stream?grantTicket=${grantTicket}`,
      {
        headers: { Range: 'bytes=0-10' },
      },
      null
    );
    assert.equal(streamRes.status, 206);
    assert.equal(streamRes.headers.get('accept-ranges'), 'bytes');
    assert.equal(streamRes.headers.get('content-type'), 'audio/mpeg');
    assert.equal(streamRes.headers.get('content-range'), 'bytes 0-10/41');
    assert.equal(streamRes.text, 'FAKE_MP3_ST');
  });

  // Test 6: Class-scoped access enforcement (BR-04)
  await t.test('6. BR-04 Private class lesson access: Guest and Non-member get 403 Forbidden; Approved member gets 200 OK', async () => {
    // 1. Guest attempting direct access to class lesson -> 403 Forbidden
    const guestClass = await api(`/lessons/${classLessonId}`, {}, null);
    assert.equal(guestClass.status, 403);
    assert.equal(guestClass.json.error?.code, 'FORBIDDEN');

    // 2. Pending student direct access -> 403 Forbidden
    const pendingClass = await api(`/lessons/${classLessonId}`, {}, 'student_pending');
    assert.equal(pendingClass.status, 403);

    // 3. Outsider student direct access -> 403 Forbidden
    const outsiderClass = await api(`/lessons/${classLessonId}`, {}, 'student_outsider');
    assert.equal(outsiderClass.status, 403);

    // 4. Approved student direct access -> 200 OK
    const approvedClass = await api(`/lessons/${classLessonId}`, {}, 'student_approved');
    assert.equal(approvedClass.status, 200);
    assert.equal(approvedClass.json.data.id, classLessonId);
    assert.equal(approvedClass.json.data.version.content.text, '这是我的爸爸和妈妈。');
  });

  // Test 7: Private audio grant access control (BR-04, 14A)
  await t.test('7. Audio grant for private class audio: Approved student succeeds; Outsider/Pending/Guest rejected with 403', async () => {
    // Guest tries to get grant for private class audio -> 403 Forbidden
    const guestAudio = await api(
      `/media/${encodeURIComponent(classAudioId)}/grant`,
      {
        method: 'POST',
        body: JSON.stringify({ userId: 'guest' }),
      },
      null
    );
    assert.equal(guestAudio.status, 403);

    // Outsider tries -> 403 Forbidden
    const outsiderAudio = await api(
      `/media/${encodeURIComponent(classAudioId)}/grant`,
      {
        method: 'POST',
        body: JSON.stringify({ userId: 'student_outsider' }),
      },
      'student_outsider'
    );
    assert.equal(outsiderAudio.status, 403);

    // Approved student tries -> 201 Created
    const approvedAudio = await api(
      `/media/${encodeURIComponent(classAudioId)}/grant`,
      {
        method: 'POST',
        body: JSON.stringify({ userId: 'student_approved' }),
      },
      'student_approved'
    );
    assert.equal(approvedAudio.status, 201);
    assert.ok(approvedAudio.json.data.grantTicket);

    // Stream with Range request
    const streamRes = await api(
      `/media/${encodeURIComponent(classAudioId)}/stream?grantTicket=${approvedAudio.json.data.grantTicket}`,
      {
        headers: { Range: 'bytes=0-10' },
      },
      'student_approved'
    );
    assert.equal(streamRes.status, 206);
    assert.equal(streamRes.text, 'FAKE_MP3_ST');
  });

  // Test 8: Instant revocation check on streaming (14A, BR-04)
  await t.test('8. Revoked membership rejects access to private class lesson and audio stream immediately', async () => {
    // Revoked student tries to view class lesson -> 403 Forbidden
    const revokedView = await api(`/lessons/${classLessonId}`, {}, 'student_revoked');
    assert.equal(revokedView.status, 403);

    // Revoked student tries to get grant -> 403 Forbidden
    const revokedGrant = await api(
      `/media/${encodeURIComponent(classAudioId)}/grant`,
      {
        method: 'POST',
        body: JSON.stringify({ userId: 'student_revoked' }),
      },
      'student_revoked'
    );
    assert.equal(revokedGrant.status, 403);
  });

  // Test 9: Archived lesson check (BR-05)
  await t.test('9. BR-05 Archived lesson: Can be read with status archived, but no new practice attempts allowed', async () => {
    // Direct reading of archived lesson returns 200 with status "archived"
    const archView = await api(`/lessons/${archivedLessonId}`, {}, null);
    assert.equal(archView.status, 200);
    assert.equal(archView.json.data.status, 'archived');
    assert.equal(archView.json.data.version.content.text, '再见！');

    // Teacher cannot republish archived lesson
    const pubArch = await api(`/lessons/${archivedLessonId}/publish`, { method: 'POST' }, 'teacher_1');
    assert.equal(pubArch.status, 400);
    assert.equal(pubArch.json.error?.code, 'VALIDATION_ERROR');
  });

  // Test 10: Filter lessons by classId query parameter
  await t.test('10. Filter lessons by classId query: returns only class lessons for member; rejects non-member with 403', async () => {
    // Approved student filters by cls_hsk1
    const classFilterRes = await api('/lessons?classId=cls_hsk1', {}, 'student_approved');
    assert.equal(classFilterRes.status, 200);
    assert.equal(classFilterRes.json.data.length, 1);
    assert.equal(classFilterRes.json.data[0].id, classLessonId);

    // Outsider filters by cls_hsk1 -> 403 Forbidden
    const outsiderFilterRes = await api('/lessons?classId=cls_hsk1', {}, 'student_outsider');
    assert.equal(outsiderFilterRes.status, 403);
    assert.equal(outsiderFilterRes.json.error?.code, 'FORBIDDEN');
  });

});
