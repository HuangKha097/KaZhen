import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Readable } from 'node:stream';
import { Module, UnauthorizedException } from '@nestjs/common';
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

test('P2-05 Teacher authoring, quiz & matching activities, preview validation, audio & draft privacy (AC-03)', async (t) => {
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
  usersDb.set('teacher_2', {
    _id: 'db_teacher_2',
    clerkUserId: 'teacher_2',
    role: 'teacher',
    displayName: 'Cô Lý',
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

  // Seed Class owned by teacher_1
  classesDb.set('cls_1', {
    _id: 'cls_1',
    teacherId: 'teacher_1',
    name: 'Lớp Hán Ngữ 1',
    code: 'HN0001',
    status: 'active',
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
    findByTeacherId: async (teacherId) => [...lessonsDb.values()].filter((l) => l.teacherId === teacherId),
    findPublishedAvailable: async (allowedClassIds) =>
      [...lessonsDb.values()].filter(
        (l) => l.status === 'published' && (l.scope === 'public' || (l.classId && allowedClassIds.includes(l.classId)))
      ),
    update: async (id, data) => {
      const cur = lessonsDb.get(id);
      if (!cur) return null;
      const updated = { ...cur, ...data, updatedAt: new Date() };
      lessonsDb.set(id, updated);
      return updated;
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
    findDraft: async (lessonId) =>
      [...versionsDb.values()].find((v) => v.lessonId === lessonId && v.status === 'draft') || null,
    findPublished: async (lessonId) =>
      [...versionsDb.values()].find((v) => v.lessonId === lessonId && v.status === 'published') || null,
    findPublishedForLessons: async lessonIds =>
      [...versionsDb.values()].filter(v => lessonIds.includes(v.lessonId) && v.status === 'published'),
    findByLessonAndVersion: async (lessonId, version) =>
      [...versionsDb.values()].find((v) => v.lessonId === lessonId && v.version === version) || null,
    update: async (id, data) => {
      const cur = versionsDb.get(id);
      if (!cur) return null;
      const updated = { ...cur, ...data, updatedAt: new Date() };
      versionsDb.set(id, updated);
      return updated;
    },
    archivePreviousPublished: async (lessonId, currentPublishedVersion) => {
      for (const [id, v] of versionsDb.entries()) {
        if (v.lessonId === lessonId && v.version < currentPublishedVersion && v.status === 'published') {
          versionsDb.set(id, { ...v, status: 'archived', updatedAt: new Date() });
        }
      }
    },
    getAllReferencedAudioIds: async () => {
      const ids = new Set();
      for (const v of versionsDb.values()) {
        if (v.content?.audioAssetId) ids.add(v.content.audioAssetId);
      }
      return [...ids];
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
    findByLessonVersionId: async (verId) =>
      [...activitiesDb.values()].filter((a) => a.lessonVersionId === verId).sort((a, b) => (a.order || 0) - (b.order || 0)),
    update: async (id, data) => {
      const cur = activitiesDb.get(id);
      if (!cur) return null;
      const updated = { ...cur, ...data, updatedAt: new Date() };
      activitiesDb.set(id, updated);
      return updated;
    },
    delete: async (id) => activitiesDb.delete(id),
    getAllReferencedAudioIds: async () => {
      const ids = new Set();
      for (const a of activitiesDb.values()) {
        for (const u of a.units || []) {
          if (u.audioAssetId) ids.add(u.audioAssetId);
        }
      }
      return [...ids];
    },
  };

  const mockClassesRepo = {
    findById: async (id) => classesDb.get(id) || null,
  };

  const mockMembershipsRepo = {
    find: async (userId, classId) => membershipsDb.get(`${userId}_${classId}`) || null,
    findByUserId: async (userId) => [...membershipsDb.values()].filter((m) => m.userId === userId),
    findByUser: async (userId) => [...membershipsDb.values()].filter((m) => m.userId === userId),
    findByUserAndClass: async (userId, classId) => membershipsDb.get(`${userId}_${classId}`) || null,
    findByClassId: async (classId) => [...membershipsDb.values()].filter((m) => m.classId === classId),
  };

  const mockUsersRepo = {
    findByClerkId: async (id) => usersDb.get(id) || null,
  };

  // Mock Media Service
  const mockMediaService = {
    resolveTeacherId: async (req, bodyOwnerId) => req.user?.clerkUserId || bodyOwnerId || 'teacher_1',
    verifyClassOwnership: async (teacherId, classId) => {
      const cls = classesDb.get(classId);
      if (!cls || cls.teacherId !== teacherId) throw new Error('Forbidden');
    },
    uploadAudio: async (buf, mimetype, opts) => {
      const assetId = `kazhen_audio/asset_${Date.now()}`;
      const asset = {
        assetId,
        publicId: assetId,
        format: 'mp3',
        duration: 25.4,
        bytes: buf.length,
        scope: opts.scope || 'public',
        classId: opts.classId,
        ownerId: opts.ownerId,
      };
      mediaDb.set(assetId, asset);
      return asset;
    },
    grantAccess: async (assetId, userId) => {
      const ticket = `grant_${Date.now()}`;
      grantsDb.set(ticket, { assetId, userId, expiresAt: new Date(Date.now() + 300000) });
      return {
        grantTicket: ticket,
        expiresAt: new Date(Date.now() + 300000),
        streamUrl: `/api/v1/media/${encodeURIComponent(assetId)}/stream?grantTicket=${ticket}`,
      };
    },
    streamAudio: async (assetId, ticket) => ({
      status: 200,
      headers: { 'Content-Type': 'audio/mpeg', 'Accept-Ranges': 'bytes' },
      stream: Readable.from([Buffer.from([1, 2, 3, 4])]),
    }),
    cleanupUnlinkedAssets: async () => ({ cleanedCount: 0 }),
    deleteAsset: async (id) => mediaDb.delete(id),
  };

  // Guards mocking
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
  const base = `http://localhost:${port}/api/v1`;

  async function api(path, options = {}, token = null) {
    const headers = {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    };
    const res = await fetch(`${base}${path}`, {
      ...options,
      headers,
    });
    const json = await res.json().catch(() => ({}));
    return { status: res.status, json, headers: res.headers };
  }

  // --------------------------------------------------------------------------
  // 1. Teacher creates draft lesson with reading content & audio
  // --------------------------------------------------------------------------
  let lessonId;
  let audioAssetId;
  await t.test('1. Teacher creates draft lesson and uploads reading audio', async () => {
    // Upload audio first
    const uploadRes = await api(
      '/media/upload',
      {
        method: 'POST',
        body: JSON.stringify({
          fileBase64: Buffer.from('fake-mp3-bytes-12345678').toString('base64'),
          mimetype: 'audio/mpeg',
          scope: 'public',
          ownerId: 'teacher_1',
        }),
      },
      'teacher_1'
    );
    assert.equal(uploadRes.status, 201);
    audioAssetId = uploadRes.json.data.asset.assetId;
    assert.ok(audioAssetId);

    const grant = await api(`/media/${encodeURIComponent(audioAssetId)}/grant`, {
      method: 'POST', body: JSON.stringify({ userId: 'teacher_1' }),
    }, 'teacher_1');
    assert.equal(grant.status, 201);
    const listened = await fetch(`${base}/media/${encodeURIComponent(audioAssetId)}/stream?grantTicket=${grant.json.data.grantTicket}`);
    assert.equal(listened.status, 200);
    assert.equal(listened.headers.get('content-type'), 'audio/mpeg');
    assert.deepEqual([...new Uint8Array(await listened.arrayBuffer())], [1, 2, 3, 4]);

    // Create lesson
    const createRes = await api(
      '/lessons',
      {
        method: 'POST',
        body: JSON.stringify({
          title: 'Bài 1: Chào hỏi tiếng Hán',
          description: 'Làm quen với các câu chào và đại từ nhân xưng cơ bản.',
          scope: 'public',
          content: {
            text: '你好！我是李老师。',
            pinyin: 'Nǐ hǎo! Wǒ shì Lǐ lǎoshī.',
            translation: 'Xin chào! Tôi là cô Lý.',
            audioAssetId,
          },
        }),
      },
      'teacher_1'
    );
    assert.equal(createRes.status, 201);
    assert.equal(createRes.json.data.status, 'draft');
    assert.equal(createRes.json.data.currentVersion, 1);
    assert.equal(createRes.json.data.activeVersion.content.audioAssetId, audioAssetId);
    lessonId = createRes.json.data.id;
  });

  // --------------------------------------------------------------------------
  // 2. Teacher adds quiz activity (with options, explanation, audio)
  // --------------------------------------------------------------------------
  let quizActivityId;
  await t.test('2. Teacher adds quiz activity with explanation (BR-05 requirement)', async () => {
    const quizRes = await api(
      `/lessons/${lessonId}/activities`,
      {
        method: 'POST',
        body: JSON.stringify({
          type: 'quiz',
          title: 'Trắc nghiệm từ vựng Bài 1',
          instructions: 'Chọn đáp án đúng nhất cho câu hỏi.',
          order: 1,
          units: [
            {
              id: 'q1',
              prompt: '你好 có nghĩa là gì?',
              pinyin: 'Nǐ hǎo',
              translation: 'Chào hỏi',
              options: ['Xin chào', 'Tạm biệt', 'Cảm ơn', 'Không có chi'],
              correctAnswer: 'Xin chào',
              explanation: '你好 (Nǐ hǎo) là lời chào thông dụng nhất trong tiếng Trung.',
              requiresAudio: false,
            },
            {
              id: 'q2',
              prompt: 'Nghe và chọn câu nói tương ứng',
              pinyin: 'Wǒ shì lǎoshī',
              translation: 'Tôi là giáo viên',
              audioAssetId,
              options: ['Tôi là học sinh', 'Tôi là giáo viên', 'Tôi là bác sĩ'],
              correctAnswer: 'Tôi là giáo viên',
              explanation: '老师 (lǎoshī) nghĩa là thầy cô giáo; 我是 (wǒ shì) là Tôi là.',
              requiresAudio: true,
            },
          ],
        }),
      },
      'teacher_1'
    );
    assert.equal(quizRes.status, 201);
    assert.equal(quizRes.json.data.type, 'quiz');
    assert.equal(quizRes.json.data.unitsCount, 2);
    quizActivityId = quizRes.json.data.id;
  });

  // --------------------------------------------------------------------------
  // 3. Teacher adds matching activity (min 2 pairs)
  // --------------------------------------------------------------------------
  let matchingActivityId;
  await t.test('3. Teacher adds matching activity with at least 2 pairs', async () => {
    const matchRes = await api(
      `/lessons/${lessonId}/activities`,
      {
        method: 'POST',
        body: JSON.stringify({
          type: 'matching',
          title: 'Ghép từ vựng Hán tự và Nghĩa',
          instructions: 'Ghép chữ Hán ở cột trái với nghĩa tiếng Việt tương ứng ở cột phải.',
          order: 2,
          units: [
            {
              id: 'm1',
              prompt: '你好',
              pinyin: 'Nǐ hǎo',
              correctAnswer: 'Xin chào',
            },
            {
              id: 'm2',
              prompt: '老师',
              pinyin: 'Lǎoshī',
              correctAnswer: 'Giáo viên',
            },
            {
              id: 'm3',
              prompt: '再见',
              pinyin: 'Zàijiàn',
              correctAnswer: 'Tạm biệt',
            },
          ],
        }),
      },
      'teacher_1'
    );
    assert.equal(matchRes.status, 201);
    assert.equal(matchRes.json.data.type, 'matching');
    assert.equal(matchRes.json.data.unitsCount, 3);
    matchingActivityId = matchRes.json.data.id;
  });

  // --------------------------------------------------------------------------
  // 4. Pre-publish validation: missing explanation or audio blocks publish
  // --------------------------------------------------------------------------
  await t.test('4. Publish validation enforces BR-05 & FR-12 rules', async () => {
    // Create an invalid draft lesson: missing quiz explanation
    const badLesson = await api(
      '/lessons',
      {
        method: 'POST',
        body: JSON.stringify({
          title: 'Bài lỗi kiểm tra publish',
          scope: 'public',
        }),
      },
      'teacher_1'
    );
    const badId = badLesson.json.data.id;

    // Add quiz without explanation
    await api(
      `/lessons/${badId}/activities`,
      {
        method: 'POST',
        body: JSON.stringify({
          type: 'quiz',
          title: 'Quiz thiếu giải thích',
          units: [
            {
              id: 'bq1',
              prompt: 'Câu hỏi không giải thích',
              options: ['A', 'B'],
              correctAnswer: 'A',
              // Missing explanation
            },
          ],
        }),
      },
      'teacher_1'
    );

    // Attempt publish -> must reject with 400 VALIDATION_ERROR
    const pubBad = await api(`/lessons/${badId}/publish`, { method: 'POST' }, 'teacher_1');
    assert.equal(pubBad.status, 400);
    assert.equal(pubBad.json.error?.code, 'VALIDATION_ERROR');

    // Add audio question without audioAssetId
    await mockActivitiesRepo.delete([...activitiesDb.keys()].pop());
    await api(
      `/lessons/${badId}/activities`,
      {
        method: 'POST',
        body: JSON.stringify({
          type: 'quiz',
          title: 'Quiz thiếu audio',
          units: [
            {
              id: 'bq2',
              prompt: 'Câu hỏi nghe nhưng không có audio',
              options: ['A', 'B'],
              correctAnswer: 'A',
              explanation: 'Có giải thích nhưng thiếu audioAssetId',
              requiresAudio: true,
            },
          ],
        }),
      },
      'teacher_1'
    );
    const pubAudioBad = await api(`/lessons/${badId}/publish`, { method: 'POST' }, 'teacher_1');
    assert.equal(pubAudioBad.status, 400);
    assert.equal(pubAudioBad.json.error?.code, 'VALIDATION_ERROR');
  });

  // --------------------------------------------------------------------------
  // 5. Valid lesson publishes successfully
  // --------------------------------------------------------------------------
  await t.test('5. Valid lesson publishes successfully with activeVersion and publishedAt', async () => {
    const pubRes = await api(`/lessons/${lessonId}/publish`, { method: 'POST' }, 'teacher_1');
    assert.equal(pubRes.status, 200);
    assert.equal(pubRes.json.data.status, 'published');
    assert.equal(pubRes.json.data.publishedVersion, 1);
    assert.ok(pubRes.json.data.publishedAt);
  });

  // --------------------------------------------------------------------------
  // 6. Version Immutability (BR-05): published cannot be edited directly
  // --------------------------------------------------------------------------
  await t.test('6. Published lesson cannot be modified directly without new draft version', async () => {
    const updateRes = await api(
      `/lessons/${lessonId}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ title: 'Cố ý sửa bài đã xuất bản' }),
      },
      'teacher_1'
    );
    assert.equal(updateRes.status, 400);
    assert.equal(updateRes.json.error?.code, 'VALIDATION_ERROR');
  });

  // --------------------------------------------------------------------------
  // 7. Teacher creates new draft version v2: clones activities and allows editing
  // --------------------------------------------------------------------------
  let v2Draft;
  await t.test('7. Teacher creates draft version v2 while v1 remains published', async () => {
    const v2Res = await api(`/lessons/${lessonId}/new-version`, { method: 'POST' }, 'teacher_1');
    assert.equal(v2Res.status, 201);
    assert.equal(v2Res.json.data.version, 2);
    assert.equal(v2Res.json.data.status, 'draft');
    v2Draft = v2Res.json.data;

    // Check lesson detail: currentVersion is 2, publishedVersion is 1
    const detail = await api(`/lessons/${lessonId}`, {}, 'teacher_1');
    assert.equal(detail.status, 200);
    assert.equal(detail.json.data.currentVersion, 2);
    assert.equal(detail.json.data.publishedVersion, 1);
    // Activities were cloned to draft v2
    assert.equal(detail.json.data.activities.length, 2);

    // Edit v2 title successfully
    const editV2 = await api(
      `/lessons/${lessonId}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ title: 'Bài 1: Chào hỏi tiếng Hán (Bản cập nhật v2)' }),
      },
      'teacher_1'
    );
    assert.equal(editV2.status, 200);
    assert.equal(editV2.json.data.title, 'Bài 1: Chào hỏi tiếng Hán (Bản cập nhật v2)');

    const clearAudio = await api(
      `/lessons/${lessonId}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ content: { audioAssetId: null } }),
      },
      'teacher_1'
    );
    assert.equal(clearAudio.status, 200);
    assert.equal(clearAudio.json.data.activeVersion.content.audioAssetId, null);
  });

  // --------------------------------------------------------------------------
  // 8. AC-03 Draft protection: Student and Guest CANNOT see draft lessons
  // --------------------------------------------------------------------------
  await t.test('8. AC-03: Draft lessons and draft versions are NEVER exposed to students or guests', async () => {
    // 1. Create a pure draft lesson (not published)
    const draftOnly = await api(
      '/lessons',
      {
        method: 'POST',
        body: JSON.stringify({ title: 'Bản nháp bí mật chưa công bố', scope: 'public' }),
      },
      'teacher_1'
    );
    const secretDraftId = draftOnly.json.data.id;

    // 2. Student calls GET /lessons
    const studentList = await api('/lessons', {}, 'student_1');
    assert.equal(studentList.status, 200);
    // Student list must NOT contain secretDraftId
    assert.ok(!studentList.json.data.some((l) => l.id === secretDraftId));
    // For lessonId (which has published v1 and draft v2): student sees title of published v1, NOT v2 draft
    const studentLesson = studentList.json.data.find((l) => l.id === lessonId);
    assert.ok(studentLesson);

    // Student fetches lesson detail: gets published v1 version, NOT draft v2 version
    const studentLessonDetail = await api(`/lessons/${lessonId}`, {}, 'student_1');
    assert.equal(studentLessonDetail.status, 200);
    assert.equal(studentLessonDetail.json.data.version.version, 1);
    assert.equal(studentLessonDetail.json.data.version.status, 'published');

    // 3. Student calls GET /lessons/:secretDraftId -> must return 404 Not Found
    const studentDetail = await api(`/lessons/${secretDraftId}`, {}, 'student_1');
    assert.equal(studentDetail.status, 404);

    // 4. Unauthenticated guest calls GET /lessons
    const guestList = await api('/lessons', {}, null);
    assert.equal(guestList.status, 200);
    assert.ok(!guestList.json.data.some((l) => l.id === secretDraftId));

    // 5. Unauthenticated guest calls GET /lessons/:secretDraftId -> must return 404 Not Found
    const guestDetail = await api(`/lessons/${secretDraftId}`, {}, null);
    assert.equal(guestDetail.status, 404);
  });

  // --------------------------------------------------------------------------
  // 9. Teacher archives lesson: archived lesson cannot be published
  // --------------------------------------------------------------------------
  await t.test('9. Teacher archives lesson; archived lesson prevents new attempts', async () => {
    const archRes = await api(`/lessons/${lessonId}/archive`, { method: 'POST' }, 'teacher_1');
    assert.equal(archRes.status, 200);
    assert.equal(archRes.json.data.status, 'archived');

    // Attempting to publish archived lesson must fail
    const pubAgain = await api(`/lessons/${lessonId}/publish`, { method: 'POST' }, 'teacher_1');
    assert.equal(pubAgain.status, 400);
    assert.equal(pubAgain.json.error?.code, 'VALIDATION_ERROR');
  });

});
