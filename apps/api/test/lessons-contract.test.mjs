import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BadRequestException, Module, UnauthorizedException } from '@nestjs/common';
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
import { AuthGuard } from '../dist/auth/auth.guard.js';
import { RolesGuard } from '../dist/auth/roles.guard.js';
import { OptionalAuthGuard } from '../dist/auth/optional-auth.guard.js';
import { configureHttpContract } from '../dist/contract/http-contract.js';
import { MediaService } from '../dist/media/media.service.js';

test('P2-03 Lessons contract, version immutability, scope & publish validation', async (t) => {
  // In-memory mock repositories
  const lessonsDb = new Map();
  const versionsDb = new Map();
  const activitiesDb = new Map();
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

  // Seed class
  classesDb.set('class_1', {
    _id: 'class_1',
    teacherId: 'teacher_1',
    name: 'Lớp HSK 1 Cơ Bản',
    code: 'HSK101',
    status: 'active',
  });

  // Seed membership: student_1 is approved in class_1
  membershipsDb.set('student_1_class_1', {
    _id: 'mem_1',
    userId: 'student_1',
    classId: 'class_1',
    status: 'approved',
    statusHistory: [],
  });

  let lessonIdCounter = 1;
  let versionIdCounter = 1;
  let activityIdCounter = 1;

  const mockLessonsRepository = {
    async create(data) {
      const id = `lesson_${lessonIdCounter++}`;
      const record = {
        _id: id,
        teacherId: data.teacherId,
        title: data.title,
        slug: data.slug,
        description: data.description || '',
        scope: data.scope || 'public',
        classId: data.classId || null,
        status: data.status || 'draft',
        currentVersion: data.currentVersion || 1,
        publishedVersion: data.publishedVersion || null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      lessonsDb.set(id, record);
      return record;
    },
    async findById(id) {
      return lessonsDb.get(id) || null;
    },
    async findBySlug(slug) {
      for (const l of lessonsDb.values()) {
        if (l.slug === slug) return l;
      }
      return null;
    },
    async findByTeacherId(teacherId, status) {
      const results = [];
      for (const l of lessonsDb.values()) {
        if (l.teacherId === teacherId) {
          if (!status || l.status === status) {
            results.push(l);
          }
        }
      }
      return results;
    },
    async findPublishedAvailable(enrolledClassIds = []) {
      const results = [];
      for (const l of lessonsDb.values()) {
        if (l.status === 'published') {
          if (l.scope === 'public') {
            results.push(l);
          } else if (l.scope === 'class' && enrolledClassIds.includes(l.classId)) {
            results.push(l);
          }
        }
      }
      return results;
    },
    async update(id, updateData) {
      const l = lessonsDb.get(id);
      if (!l) return null;
      Object.assign(l, updateData, { updatedAt: new Date().toISOString() });
      return l;
    },
  };

  const mockLessonVersionsRepository = {
    async create(data) {
      const id = (versionIdCounter++).toString(16).padStart(24, '0');
      const record = {
        _id: id,
        lessonId: data.lessonId,
        version: data.version,
        status: data.status || 'draft',
        title: data.title,
        description: data.description || '',
        visibility: data.visibility || 'public',
        allowedClassIds: data.allowedClassIds || [],
        content: data.content || {},
        publishedAt: data.publishedAt || null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      versionsDb.set(id, record);
      return record;
    },
    async findById(id) {
      return versionsDb.get(id) || null;
    },
    async findDraft(lessonId) {
      for (const v of versionsDb.values()) {
        if (v.lessonId === lessonId && v.status === 'draft') return v;
      }
      return null;
    },
    async findPublished(lessonId) {
      for (const v of versionsDb.values()) {
        if (v.lessonId === lessonId && v.status === 'published') return v;
      }
      return null;
    },
    async findPublishedForLessons(lessonIds) {
      return [...versionsDb.values()].filter(v => lessonIds.includes(v.lessonId) && v.status === 'published');
    },
    async findByLessonAndVersion(lessonId, version) {
      for (const v of versionsDb.values()) {
        if (v.lessonId === lessonId && v.version === version) return v;
      }
      return null;
    },
    async update(id, updateData) {
      const v = versionsDb.get(id);
      if (!v) return null;
      Object.assign(v, updateData, { updatedAt: new Date().toISOString() });
      return v;
    },
    async archivePreviousPublished(lessonId, excludeVersion) {
      for (const v of versionsDb.values()) {
        if (v.lessonId === lessonId && v.version !== excludeVersion && v.status === 'published') {
          v.status = 'archived';
          v.updatedAt = new Date().toISOString();
        }
      }
    },
  };

  const mockActivitiesRepository = {
    async create(data) {
      const id = `act_${activityIdCounter++}`;
      const record = {
        _id: id,
        lessonVersionId: data.lessonVersionId,
        type: data.type,
        title: data.title,
        instructions: data.instructions || '',
        order: data.order || 0,
        units: (data.units || []).map((u) => ({ ...u })),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      activitiesDb.set(id, record);
      return record;
    },
    async findById(id) {
      return activitiesDb.get(id) || null;
    },
    async findSummaryActivities(versionIds) {
      return [...activitiesDb.values()].filter(activity => versionIds.includes(activity.lessonVersionId));
    },
    async findByLessonVersionId(lessonVersionId) {
      const results = [];
      for (const a of activitiesDb.values()) {
        if (a.lessonVersionId === lessonVersionId) {
          results.push(a);
        }
      }
      return results.sort((a, b) => a.order - b.order);
    },
    async update(id, updateData) {
      const a = activitiesDb.get(id);
      if (!a) return null;
      Object.assign(a, updateData, { updatedAt: new Date().toISOString() });
      return a;
    },
    async delete(id) {
      activitiesDb.delete(id);
      return true;
    },
  };

  const mockClassesRepository = {
    async findById(id) {
      return classesDb.get(id) || null;
    },
  };

  const mockMembershipsRepository = {
    async find(userId, classId) {
      return membershipsDb.get(`${userId}_${classId}`) || null;
    },
    async findByUserId(userId) {
      const results = [];
      for (const m of membershipsDb.values()) {
        if (m.userId === userId) results.push(m);
      }
      return results;
    },
    async findByUser(userId) {
      const results = [];
      for (const m of membershipsDb.values()) {
        if (m.userId === userId) results.push(m);
      }
      return results;
    },
  };

  const mockUsersRepository = {
    async findByClerkId(clerkUserId) {
      return usersDb.get(clerkUserId) || null;
    },
  };

  // Mock guards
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

  class LessonsTestModule {}
  Module({
    controllers: [LessonsController],
    providers: [
      LessonsService,
      ClassesService,
      RolesGuard,
      { provide: LessonsRepository, useValue: mockLessonsRepository },
      { provide: LessonVersionsRepository, useValue: mockLessonVersionsRepository },
      { provide: ActivitiesRepository, useValue: mockActivitiesRepository },
      { provide: ClassesRepository, useValue: mockClassesRepository },
      { provide: MembershipsRepository, useValue: mockMembershipsRepository },
      { provide: UsersRepository, useValue: mockUsersRepository },
      { provide: MediaService, useValue: {
        async verifyDictationAudio(ids) {
          if (ids.some(id => id !== 'recording_ready')) throw new BadRequestException({ code: 'ACTIVITY_DICTATION_AUDIO_UNAVAILABLE', message: 'Fixture clip unavailable' });
        },
      } },
    ],
  })(LessonsTestModule);

  const app = await NestFactory.create(LessonsTestModule, { logger: false });
  configureHttpContract(app);
  await app.listen(0, '127.0.0.1');
  t.after(() => app.close());

  const base = await app.getUrl();

  async function apiRequest(path, { method = 'GET', user, body } = {}) {
    const headers = {};
    if (user) {
      headers.Authorization = `Bearer ${user}`;
    }
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    const res = await fetch(`${base}/api/v1${path}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const text = await res.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      json = { raw: text };
    }
    return { status: res.status, headers: res.headers, body: json };
  }

  let publicLessonId;
  let classLessonId;
  let quizActivityId;

  // 1. Role validation on creation
  await t.test('1. Student or guest cannot create lessons; Teacher can create draft lesson', async () => {
    // Guest attempt -> 401
    const guestRes = await apiRequest('/lessons', {
      method: 'POST',
      body: { title: 'Bài học của Khách' },
    });
    assert.equal(guestRes.status, 401);

    // Student attempt -> 403 Forbidden
    const studentRes = await apiRequest('/lessons', {
      method: 'POST',
      user: 'student_1',
      body: { title: 'Bài học của Học sinh' },
    });
    assert.equal(studentRes.status, 403);
    assert.equal(studentRes.body.error?.code, 'FORBIDDEN');

    // Teacher creates public draft lesson -> 201 Created
    const teacherRes = await apiRequest('/lessons', {
      method: 'POST',
      user: 'teacher_1',
      body: {
        title: 'Chào hỏi cơ bản (问候)',
        description: 'Các mẫu câu chào hỏi hàng ngày',
        scope: 'public',
        content: {
          text: '你好！你好吗？我很好，谢谢！',
          pinyin: 'Nǐ hǎo! Nǐ hǎo ma? Wǒ hěn hǎo, xièxie!',
          translation: 'Xin chào! Bạn khỏe không? Tôi rất khỏe, cảm ơn!',
        },
      },
    });
    assert.equal(teacherRes.status, 201);
    assert.equal(teacherRes.body.data.title, 'Chào hỏi cơ bản (问候)');
    assert.equal(teacherRes.body.data.status, 'draft');
    assert.equal(teacherRes.body.data.currentVersion, 1);
    assert.equal(teacherRes.body.data.publishedVersion, null);
    publicLessonId = teacherRes.body.data.id;
    assert.ok(publicLessonId);
  });

  // 2. Class scope creation validation
  await t.test('2. Class scope requires valid class owned by teacher', async () => {
    // Missing classId -> 400
    const missingClassRes = await apiRequest('/lessons', {
      method: 'POST',
      user: 'teacher_1',
      body: {
        title: 'Bài riêng cho lớp',
        scope: 'class',
      },
    });
    assert.equal(missingClassRes.status, 400);

    // Class owned by another teacher or non-existent -> 400
    const foreignClassRes = await apiRequest('/lessons', {
      method: 'POST',
      user: 'teacher_2',
      body: {
        title: 'Bài riêng cho lớp của GV khác',
        scope: 'class',
        classId: 'class_1',
      },
    });
    assert.equal(foreignClassRes.status, 400);

    // Valid class owned by teacher_1 -> 201
    const validClassRes = await apiRequest('/lessons', {
      method: 'POST',
      user: 'teacher_1',
      body: {
        title: 'HSK 1 Luyện Nghe Lớp Riêng',
        scope: 'class',
        classId: 'class_1',
      },
    });
    assert.equal(validClassRes.status, 201);
    assert.equal(validClassRes.body.data.scope, 'class');
    assert.equal(validClassRes.body.data.classId, 'class_1');
    classLessonId = validClassRes.body.data.id;
  });

  // 3. Add Activity & Unit validations
  await t.test('3. Teacher adds quiz activity to draft lesson', async () => {
    // Add quiz activity with invalid/incomplete units to test publish validation later
    const actRes = await apiRequest(`/lessons/${publicLessonId}/activities`, {
      method: 'POST',
      user: 'teacher_1',
      body: {
        type: 'quiz',
        title: 'Trắc nghiệm từ vựng',
        instructions: 'Chọn đáp án đúng nhất',
        order: 1,
        units: [
          {
            id: 'u1',
            prompt: '你好 có nghĩa là gì?',
            pinyin: 'Nǐ hǎo',
            translation: 'Xin chào',
            options: ['Tạm biệt', 'Xin chào', 'Cảm ơn'],
            correctAnswer: 'Xin chào',
            explanation: '', // Empty explanation -> should fail publish validation!
            requiresAudio: false,
          },
        ],
      },
    });
    assert.equal(actRes.status, 201);
    quizActivityId = actRes.body.data.id;
    assert.ok(quizActivityId);
  });

  // 4. Publish validation: missing explanation (FR-12 & BR-05)
  await t.test('4. Publish rejects when quiz explanation is missing (BR-05 / FR-12)', async () => {
    const pubRes = await apiRequest(`/lessons/${publicLessonId}/publish`, {
      method: 'POST',
      user: 'teacher_1',
    });
    assert.equal(pubRes.status, 400);
    assert.equal(pubRes.body.error?.code, 'VALIDATION_ERROR');
  });

  // 5. Publish validation: missing required audio (FR-12 & BR-05)
  await t.test('5. Publish rejects when requiresAudio=true but audioAssetId is missing', async () => {
    // Update unit to have explanation, but require audio without audioAssetId
    const patchActRes = await apiRequest(`/lessons/${publicLessonId}/activities/${quizActivityId}`, {
      method: 'PATCH',
      user: 'teacher_1',
      body: {
        units: [
          {
            id: 'u1',
            prompt: 'Nghe và chọn câu đúng',
            pinyin: 'Nǐ hǎo',
            translation: 'Xin chào',
            options: ['Tạm biệt', 'Xin chào', 'Cảm ơn'],
            correctAnswer: 'Xin chào',
            explanation: '你好 là câu chào quen thuộc.',
            requiresAudio: true,
            audioAssetId: null, // Missing audio!
          },
        ],
      },
    });
    assert.equal(patchActRes.status, 200);

    const pubRes = await apiRequest(`/lessons/${publicLessonId}/publish`, {
      method: 'POST',
      user: 'teacher_1',
    });
    assert.equal(pubRes.status, 400);
    assert.equal(pubRes.body.error?.code, 'VALIDATION_ERROR');
  });

  // 6. Publish validation: matching activity < 2 pairs
  await t.test('6. Publish rejects matching activity with < 2 pairs', async () => {
    // Add matching activity with only 1 pair
    const matchActRes = await apiRequest(`/lessons/${publicLessonId}/activities`, {
      method: 'POST',
      user: 'teacher_1',
      body: {
        type: 'matching',
        title: 'Nối từ',
        instructions: 'Nối Hán tự với nghĩa',
        order: 2,
        units: [
          {
            id: 'm1',
            prompt: '你',
            correctAnswer: 'bạn',
          },
        ],
      },
    });
    assert.equal(matchActRes.status, 201);
    const matchId = matchActRes.body.data.id;

    // Fix quiz activity audio first
    await apiRequest(`/lessons/${publicLessonId}/activities/${quizActivityId}`, {
      method: 'PATCH',
      user: 'teacher_1',
      body: {
        units: [
          {
            id: 'u1',
            prompt: 'Nghe và chọn câu đúng',
            options: ['Tạm biệt', 'Xin chào', 'Cảm ơn'],
            correctAnswer: 'Xin chào',
            explanation: '你好 là câu chào.',
            requiresAudio: true,
            audioAssetId: 'audio_123',
          },
        ],
      },
    });

    const pubRes = await apiRequest(`/lessons/${publicLessonId}/publish`, {
      method: 'POST',
      user: 'teacher_1',
    });
    assert.equal(pubRes.status, 400);
    assert.equal(pubRes.body.error?.code, 'VALIDATION_ERROR');

    // Delete invalid matching activity
    await apiRequest(`/lessons/${publicLessonId}/activities/${matchId}`, {
      method: 'DELETE',
      user: 'teacher_1',
    });
  });

  // 7. Successful publish
  await t.test('7. Lesson publishes successfully when all BR-05 & FR-12 checks pass', async () => {
    const pubRes = await apiRequest(`/lessons/${publicLessonId}/publish`, {
      method: 'POST',
      user: 'teacher_1',
    });
    assert.equal(pubRes.status, 200);
    assert.equal(pubRes.body.data.status, 'published');
    assert.equal(pubRes.body.data.publishedVersion, 1);
    assert.ok(pubRes.body.data.publishedAt);
  });

  // 8. BR-05 Immutability: Published lesson versions cannot be modified directly
  await t.test('8. Published version cannot be modified directly without creating a new draft version', async () => {
    // Attempt to update lesson content on published lesson -> 400
    const updateRes = await apiRequest(`/lessons/${publicLessonId}`, {
      method: 'PATCH',
      user: 'teacher_1',
      body: {
        title: 'Tên bài mới trái phép',
      },
    });
    assert.equal(updateRes.status, 400);
    assert.equal(updateRes.body.error?.code, 'VALIDATION_ERROR');

    // Attempt to add activity to published lesson without new draft -> 400
    const addActRes = await apiRequest(`/lessons/${publicLessonId}/activities`, {
      method: 'POST',
      user: 'teacher_1',
      body: {
        type: 'quiz',
        title: 'Hoạt động mới trái phép',
        units: [],
      },
    });
    assert.equal(addActRes.status, 400);
    assert.equal(addActRes.body.error?.code, 'VALIDATION_ERROR');
  });

  // 9. Versioning: Create new draft version (v2), clone activities, edit draft v2 while v1 remains intact
  await t.test('9. New draft version v2 clones activities and allows editing while v1 remains unchanged', async () => {
    // Call new-version endpoint -> creates v2 draft
    const newVerRes = await apiRequest(`/lessons/${publicLessonId}/new-version`, {
      method: 'POST',
      user: 'teacher_1',
    });
    assert.equal(newVerRes.status, 201);
    assert.equal(newVerRes.body.data.version, 2);
    assert.equal(newVerRes.body.data.status, 'draft');

    // Retrieve lesson as student -> should STILL receive published v1!
    const studentViewRes = await apiRequest(`/lessons/${publicLessonId}`, {
      user: 'student_1',
    });
    assert.equal(studentViewRes.status, 200);
    assert.equal(studentViewRes.body.data.publishedVersion, 1);
    assert.equal(studentViewRes.body.data.version.version, 1);
    assert.equal(studentViewRes.body.data.activities[0].title, 'Trắc nghiệm từ vựng');

    // Teacher can now update lesson metadata and draft v2
    const updateV2Res = await apiRequest(`/lessons/${publicLessonId}`, {
      method: 'PATCH',
      user: 'teacher_1',
      body: {
        title: 'Chào hỏi cơ bản (问候) - Bản V2 Cải Tiến',
      },
    });
    assert.equal(updateV2Res.status, 200);
    assert.equal(updateV2Res.body.data.title, 'Chào hỏi cơ bản (问候) - Bản V2 Cải Tiến');

    // Verify student STILL sees v1 (title of lesson in DB updated, but v1 version remains intact)
    const v1Record = await mockLessonVersionsRepository.findByLessonAndVersion(publicLessonId, 1);
    assert.equal(v1Record.status, 'published');
    assert.equal(v1Record.version, 1);
    assert.equal(v1Record.title, 'Chào hỏi cơ bản (问候)'); // Untouched!

    // Teacher publishes v2
    const pubV2Res = await apiRequest(`/lessons/${publicLessonId}/publish`, {
      method: 'POST',
      user: 'teacher_1',
    });
    assert.equal(pubV2Res.status, 200);
    assert.equal(pubV2Res.body.data.publishedVersion, 2);

    // Now v1 becomes archived, v2 is published
    const updatedV1 = await mockLessonVersionsRepository.findByLessonAndVersion(publicLessonId, 1);
    assert.equal(updatedV1.status, 'archived');
  });

  // 10. Scope and Authorization access checks (BR-04 & BR-05)
  await t.test('10. Scope access control: draft hidden, public published visible to all, class-scoped restricted to approved members', async () => {
    // Draft class lesson:
    // Guest gets 404
    const guestDraftRes = await apiRequest(`/lessons/${classLessonId}`);
    assert.equal(guestDraftRes.status, 404);

    // Student gets 404 (drafts not visible to students)
    const studentDraftRes = await apiRequest(`/lessons/${classLessonId}`, { user: 'student_1' });
    assert.equal(studentDraftRes.status, 404);

    // Add activity to class lesson and publish it
    await apiRequest(`/lessons/${classLessonId}/activities`, {
      method: 'POST',
      user: 'teacher_1',
      body: {
        type: 'quiz',
        title: 'Quiz Lớp Riêng',
        units: [
          {
            id: 'cu1',
            prompt: 'Câu hỏi riêng?',
            options: ['A', 'B'],
            correctAnswer: 'A',
            explanation: 'Giải thích chi tiết.',
          },
        ],
      },
    });
    await apiRequest(`/lessons/${classLessonId}/publish`, {
      method: 'POST',
      user: 'teacher_1',
    });

    // Class lesson is now published:
    // Guest accessing class lesson -> 403 Forbidden (requires login & membership)
    const guestPubRes = await apiRequest(`/lessons/${classLessonId}`);
    assert.equal(guestPubRes.status, 403);
    assert.equal(guestPubRes.body.error?.code, 'FORBIDDEN');

    // student_2 (not in class_1) -> 403 Forbidden
    const outsiderRes = await apiRequest(`/lessons/${classLessonId}`, { user: 'student_2' });
    assert.equal(outsiderRes.status, 403);
    assert.equal(outsiderRes.body.error?.code, 'FORBIDDEN');

    // student_1 (approved member in class_1) -> 200 OK
    const memberRes = await apiRequest(`/lessons/${classLessonId}`, { user: 'student_1' });
    assert.equal(memberRes.status, 200);
    assert.equal(memberRes.body.data.id, classLessonId);

    // List lessons:
    // Guest lists lessons -> only sees public published lesson
    const guestList = await apiRequest('/lessons');
    assert.equal(guestList.status, 200);
    const guestLessonIds = guestList.body.data.map((l) => l.id);
    assert.ok(guestLessonIds.includes(publicLessonId));
    assert.ok(!guestLessonIds.includes(classLessonId));

    // student_1 lists lessons -> sees public AND enrolled class lesson
    const student1List = await apiRequest('/lessons', { user: 'student_1' });
    assert.equal(student1List.status, 200);
    const student1LessonIds = student1List.body.data.map((l) => l.id);
    assert.ok(student1LessonIds.includes(publicLessonId));
    assert.ok(student1LessonIds.includes(classLessonId));

    // student_2 lists lessons -> sees only public lesson
    const student2List = await apiRequest('/lessons', { user: 'student_2' });
    assert.equal(student2List.status, 200);
    const student2LessonIds = student2List.body.data.map((l) => l.id);
    assert.ok(student2LessonIds.includes(publicLessonId));
    assert.ok(!student2LessonIds.includes(classLessonId));
  });

  // 11. Archive lesson
  await t.test('11. Teacher archives lesson; archived lesson cannot be published', async () => {
    // Teacher archives public lesson
    const archRes = await apiRequest(`/lessons/${publicLessonId}/archive`, {
      method: 'POST',
      user: 'teacher_1',
    });
    assert.equal(archRes.status, 200);
    assert.equal(archRes.body.data.status, 'archived');

    // Attempting to publish archived lesson -> 400
    const pubArchRes = await apiRequest(`/lessons/${publicLessonId}/publish`, {
      method: 'POST',
      user: 'teacher_1',
    });
    assert.equal(pubArchRes.status, 400);
    assert.equal(pubArchRes.body.error?.code, 'VALIDATION_ERROR');
  });

  await t.test('Practice activities save, validate and publish through the lesson endpoints', async () => {
    const fixtures = {
      matching: [
        { id: 'p1', prompt: '水', translation: 'Nước', correctAnswer: 'Nước' },
        { id: 'p2', prompt: '茶', translation: 'Trà', correctAnswer: 'Trà' },
      ],
      sentence_order: [{ id: 'sentence', prompt: 'Tôi muốn uống trà', options: ['我', '想', '喝', '茶', '。'], correctAnswer: '我想喝茶。', explanation: 'Chủ ngữ đứng trước động từ.' }],
      dictation: [{ id: 'listen', prompt: 'Nghe và chép lại câu', correctAnswer: '我想喝茶。', audioAssetId: 'recording_missing', explanation: 'Người nói muốn uống trà.' }],
      flashcard: [{ id: 'card', prompt: '谢谢', pinyin: 'xièxie', translation: 'Cảm ơn', correctAnswer: 'Cảm ơn' }],
    };
    const create = await apiRequest('/lessons', {
      method: 'POST', user: 'teacher_1', body: { title: 'Luyện Nghe và Đọc', content: { text: '水。茶。谢谢！我想喝茶。' } },
    });
    assert.equal(create.status, 201);
    const path = `/lessons/${create.body.data.id}`;
    const draft = await apiRequest(path, { user: 'teacher_1' });
    const expectedDraftVersionId = draft.body.data.version.id;
    const post = (suffix, body) => apiRequest(path + suffix, { method: 'POST', user: 'teacher_1', body });

    let dictationId;
    for (const [type, units] of Object.entries(fixtures)) {
      const activity = { type, title: type, units, expectedDraftVersionId };
      if (type === 'sentence_order') {
        assert.equal((await post('/activities', { ...activity, units: [{ ...units[0], options: ['我', '茶'] }] })).status, 400);
      }
      if (type === 'dictation') {
        const { audioAssetId: _audio, ...withoutAudio } = units[0];
        assert.equal((await post('/activities', { ...activity, units: [withoutAudio] })).status, 400);
      }
      const saved = await post('/activities', activity);
      assert.equal(saved.status, 201, JSON.stringify(saved.body));
      if (type === 'dictation') dictationId = saved.body.data.id;
    }

    assert.equal((await post('/publish')).body.error?.code, 'ACTIVITY_DICTATION_AUDIO_UNAVAILABLE');
    fixtures.dictation[0].audioAssetId = 'recording_ready';
    const patched = await apiRequest(`${path}/activities/${dictationId}`, {
      method: 'PATCH', user: 'teacher_1', body: { units: fixtures.dictation },
    });
    assert.equal(patched.status, 200);
    assert.equal((await post('/publish')).status, 200);
    const { activities } = (await apiRequest(path)).body.data;
    const sentence = activities.find(item => item.type === 'sentence_order').units[0];
    assert.notEqual(sentence.options.join(''), '我想喝茶。');
    assert.equal(sentence.correctAnswer, undefined);
    const dictation = activities.find(item => item.type === 'dictation');
    assert.deepEqual(dictation.playbackRates, [1, 0.75]);
    assert.equal(dictation.units[0].correctAnswer, undefined);
    assert.equal(activities.find(item => item.type === 'flashcard').units[0].translation, 'Cảm ơn');
  });
});
