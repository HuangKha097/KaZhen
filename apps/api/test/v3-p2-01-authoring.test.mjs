import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Types } from 'mongoose';
import { Module, UnauthorizedException } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { OpenWorkController } from '../dist/open-work/open-work.controller.js';
import { OpenWorkService } from '../dist/open-work/open-work.service.js';
import { OpenWorkAuthService } from '../dist/open-work/auth.service.js';
import { ClassesRepository } from '../dist/classes/classes.repository.js';
import { MembershipsRepository } from '../dist/classes/memberships.repository.js';
import { UsersRepository } from '../dist/users/users.repository.js';
import { AuthGuard } from '../dist/auth/auth.guard.js';
import { configureHttpContract } from '../dist/contract/http-contract.js';
import { getModelToken } from '@nestjs/mongoose';

test('V3-P2-01 Authoring, publish, versioning và archive semantics', async (t) => {
  // In-memory data store for testing
  const usersDb = new Map();
  const classesDb = new Map();
  const membershipsDb = new Map();
  const activitiesDb = new Map();
  const versionsDb = new Map();
  const headsDb = new Map();
  const draftsDb = new Map();
  const submissionsDb = new Map();
  const assessmentsDb = new Map();
  const receiptsDb = new Map();
  const intentsDb = new Map();
  const assetsDb = new Map();
  const rewardsDb = new Map();

  const genId = () => new Types.ObjectId().toString();

  function cloneDoc(doc) {
    if (!doc) return null;
    if (Array.isArray(doc)) return doc.map(cloneDoc);
    const copy = {};
    for (const [k, v] of Object.entries(doc)) {
      if (typeof v !== 'function') {
        copy[k] = (v && typeof v === 'object' && !(v instanceof Date) && !(v instanceof Types.ObjectId))
          ? JSON.parse(JSON.stringify(v))
          : v;
      }
    }
    return copy;
  }

  // Seed Users
  const teacherOwner = { _id: genId(), clerkUserId: 'teacher_owner', role: 'teacher', displayName: 'Thầy Trương', status: 'active' };
  const teacherOther = { _id: genId(), clerkUserId: 'teacher_other', role: 'teacher', displayName: 'Cô Vương', status: 'active' };
  const studentA = { _id: genId(), clerkUserId: 'student_a', role: 'student', displayName: 'Học sinh An', email: 'an@example.com', status: 'active' };
  const studentB = { _id: genId(), clerkUserId: 'student_b', role: 'student', displayName: 'Học sinh Bình', email: 'binh@example.com', status: 'active' };

  for (const u of [teacherOwner, teacherOther, studentA, studentB]) {
    usersDb.set(u.clerkUserId, u);
  }

  // Seed Class
  const classId = genId();
  classesDb.set(classId, { _id: classId, teacherId: teacherOwner.clerkUserId, name: 'Lớp HSK 3 Chuẩn', code: 'HSK301', status: 'active' });

  // Seed Memberships
  membershipsDb.set(`${studentA.clerkUserId}_${classId}`, { userId: studentA.clerkUserId, classId, status: 'approved' });
  membershipsDb.set(`${studentB.clerkUserId}_${classId}`, { userId: studentB.clerkUserId, classId, status: 'approved' });

  const mockUsersRepo = {
    findByClerkId: async (clerkUserId) => usersDb.get(clerkUserId) || null,
    findByClerkUserId: async (clerkUserId) => usersDb.get(clerkUserId) || null,
    findOrCreateFromClerk: async (clerkUserId) => usersDb.get(clerkUserId) || null,
  };

  const mockClassesRepo = {
    findById: async (id) => classesDb.get(id?.toString()) || null,
  };

  const mockMembershipsRepo = {
    find: async (userId, cId) => membershipsDb.get(`${userId}_${cId?.toString()}`) || null,
    findByUserAndClass: async (userId, cId) => membershipsDb.get(`${userId}_${cId?.toString()}`) || null,
  };

  function createMockModel(store) {
    const model = function (data) {
      this._id = data._id || new Types.ObjectId();
      Object.assign(this, data);
      this.createdAt = this.createdAt || new Date();
      this.updatedAt = this.updatedAt || new Date();
      this.save = async () => {
        this.updatedAt = new Date();
        store.set(this._id.toString(), cloneDoc(this));
        return this;
      };
    };

    model.create = async (data) => {
      const doc = new model(data);
      await doc.save();
      return doc;
    };

    model.findById = (id) => {
      const doc = store.get(id?.toString());
      if (!doc) {
        return {
          select: () => ({ session: () => ({ lean: async () => null, then: (cb) => Promise.resolve(null).then(cb) }), lean: async () => null, then: (cb) => Promise.resolve(null).then(cb) }),
          session: () => ({ select: () => ({ lean: async () => null, then: (cb) => Promise.resolve(null).then(cb) }), lean: async () => null, then: (cb) => Promise.resolve(null).then(cb) }),
          lean: async () => null,
          then: (cb) => Promise.resolve(null).then(cb),
        };
      }
      const instance = new model(cloneDoc(doc));
      instance._id = doc._id;
      return {
        select: () => ({ session: () => ({ lean: async () => cloneDoc(instance), then: (cb) => Promise.resolve(instance).then(cb) }), lean: async () => cloneDoc(instance), then: (cb) => Promise.resolve(instance).then(cb) }),
        session: () => ({ select: () => ({ lean: async () => cloneDoc(instance), then: (cb) => Promise.resolve(instance).then(cb) }), lean: async () => cloneDoc(instance), then: (cb) => Promise.resolve(instance).then(cb) }),
        lean: async () => cloneDoc(instance),
        then: (cb) => Promise.resolve(instance).then(cb),
      };
    };

    model.findOne = (filter) => {
      const matches = Array.from(store.values()).filter((item) => {
        return Object.entries(filter).every(([k, v]) => {
          if (v instanceof Types.ObjectId) return item[k]?.toString() === v.toString();
          return item[k] === v;
        });
      });
      const doc = matches[0] || null;
      return {
        sort: (sortCriteria) => ({
          select: () => ({
            lean: async () => {
              const sorted = [...matches].sort((a, b) => {
                if (sortCriteria.version === -1) return (b.version || 0) - (a.version || 0);
                return 0;
              });
              return sorted[0] ? cloneDoc(sorted[0]) : null;
            },
          }),
          lean: async () => {
            const sorted = [...matches].sort((a, b) => {
              if (sortCriteria.version === -1) return (b.version || 0) - (a.version || 0);
              return 0;
            });
            return sorted[0] ? cloneDoc(sorted[0]) : null;
          },
        }),
        select: () => ({ lean: async () => cloneDoc(doc), then: (cb) => Promise.resolve(doc ? new model(cloneDoc(doc)) : null).then(cb) }),
        lean: async () => cloneDoc(doc),
        then: (cb) => Promise.resolve(doc ? new model(cloneDoc(doc)) : null).then(cb),
      };
    };

    model.find = (filter = {}) => {
      const matches = Array.from(store.values()).filter((item) => {
        return Object.entries(filter).every(([k, v]) => {
          if (v instanceof Types.ObjectId) return item[k]?.toString() === v.toString();
          return item[k] === v;
        });
      });
      return {
        sort: () => ({
          skip: (n) => ({
            limit: (m) => ({
              lean: async () => matches.slice(n, n + m).map(cloneDoc),
            }),
          }),
        }),
        select: () => ({
          lean: async () => matches.map(cloneDoc),
        }),
        lean: async () => matches.map(cloneDoc),
      };
    };

    model.countDocuments = async (filter = {}) => {
      const matches = Array.from(store.values()).filter((item) => {
        return Object.entries(filter).every(([k, v]) => {
          if (v instanceof Types.ObjectId) return item[k]?.toString() === v.toString();
          return item[k] === v;
        });
      });
      return matches.length;
    };

    return model;
  }

  const mockActivityModel = createMockModel(activitiesDb);
  const mockVersionModel = createMockModel(versionsDb);
  const mockHeadModel = createMockModel(headsDb);
  const mockDraftModel = createMockModel(draftsDb);
  const mockSubmissionModel = createMockModel(submissionsDb);
  const mockAssessmentModel = createMockModel(assessmentsDb);
  const mockReceiptModel = createMockModel(receiptsDb);
  const mockIntentModel = createMockModel(intentsDb);
  const mockAssetModel = createMockModel(assetsDb);
  const mockRewardModel = createMockModel(rewardsDb);

  // AuthGuard mock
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

  class OpenWorkTestModule {}
  Module({
    controllers: [OpenWorkController],
    providers: [
      OpenWorkService,
      OpenWorkAuthService,
      { provide: UsersRepository, useValue: mockUsersRepo },
      { provide: ClassesRepository, useValue: mockClassesRepo },
      { provide: MembershipsRepository, useValue: mockMembershipsRepo },
      { provide: getModelToken('OpenActivity'), useValue: mockActivityModel },
      { provide: getModelToken('OpenActivityVersion'), useValue: mockVersionModel },
      { provide: getModelToken('OpenSubmissionHead'), useValue: mockHeadModel },
      { provide: getModelToken('OpenSubmissionDraft'), useValue: mockDraftModel },
      { provide: getModelToken('OpenSubmission'), useValue: mockSubmissionModel },
      { provide: getModelToken('OpenAssessment'), useValue: mockAssessmentModel },
      { provide: getModelToken('OpenOperationReceipt'), useValue: mockReceiptModel },
      { provide: getModelToken('OpenMediaIntent'), useValue: mockIntentModel },
      { provide: getModelToken('OpenSubmissionAsset'), useValue: mockAssetModel },
      { provide: getModelToken('OpenRewardEvent'), useValue: mockRewardModel },
    ],
  })(OpenWorkTestModule);

  const app = await NestFactory.create(OpenWorkTestModule, { logger: false });
  configureHttpContract(app);
  await app.listen(0, '127.0.0.1');
  const port = app.getHttpServer().address().port;
  const baseUrl = `http://127.0.0.1:${port}/api/v1`;

  const request = async (method, path, body = null, token = null) => {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : null,
    });
    const json = await res.json().catch(() => null);
    return { status: res.status, body: json, headers: res.headers };
  };

  try {
    // -----------------------------------------------------------------------
    // Assertion 1: Teacher creates draft activity (speaking & writing)
    // -----------------------------------------------------------------------
    await t.test('1. Teacher of class creates draft activities (speaking & writing); non-teacher rejected', async () => {
      // Unauthenticated -> 401
      const unauth = await request('POST', `/classes/${classId}/open-activities`, {
        operationKey: 'create_spk_1',
        title: 'Luyện nói HSK 3 - Bài 1',
        kind: 'speaking',
        instructions: 'Ghi âm đoạn hội thoại mua sắm đồ ăn.',
      }, null);
      assert.equal(unauth.status, 401);

      // Other teacher -> 403
      const otherTeacher = await request('POST', `/classes/${classId}/open-activities`, {
        operationKey: 'create_spk_1',
        title: 'Luyện nói HSK 3 - Bài 1',
        kind: 'speaking',
        instructions: 'Ghi âm đoạn hội thoại.',
      }, teacherOther.clerkUserId);
      assert.equal(otherTeacher.status, 403);

      // Student -> 403
      const studentCreate = await request('POST', `/classes/${classId}/open-activities`, {
        operationKey: 'create_spk_1',
        title: 'Luyện nói HSK 3 - Bài 1',
        kind: 'speaking',
        instructions: 'Ghi âm đoạn hội thoại.',
      }, studentA.clerkUserId);
      assert.equal(studentCreate.status, 403);

      // Class teacher creates speaking activity -> 201
      const resSpk = await request('POST', `/classes/${classId}/open-activities`, {
        operationKey: 'create_spk_1',
        title: 'Luyện nói HSK 3 - Bài 1',
        kind: 'speaking',
        instructions: 'Ghi âm đoạn giới thiệu bản thân bằng tiếng Trung.',
      }, teacherOwner.clerkUserId);

      assert.equal(resSpk.status, 201);
      assert.equal(resSpk.body.data.kind, 'speaking');
      assert.equal(resSpk.body.data.status, 'draft');
      assert.equal(resSpk.body.data.editingRevision, 1);
      assert.ok(resSpk.body.data.activityId);

      // Class teacher creates writing activity -> 201
      const resWrt = await request('POST', `/classes/${classId}/open-activities`, {
        operationKey: 'create_wrt_1',
        title: 'Luyện viết chữ Hán - Bài 2',
        kind: 'writing',
        instructions: 'Viết đoạn văn ngắn 50 chữ về sở thích của bạn.',
        methodPolicy: 'image',
        rubric: [{ id: 'writing', name: 'Nội dung', maxScore: 10, weight: 1 }],
        opensAt: '2026-01-01T01:00:00.000Z',
        deadline: '2026-01-02T01:00:00.000Z',
      }, teacherOwner.clerkUserId);

      assert.equal(resWrt.status, 201);
      assert.equal(resWrt.body.data.kind, 'writing');
      assert.equal(resWrt.body.data.status, 'draft');
      const snapshot = activitiesDb.get(resWrt.body.data.activityId).draftSnapshot;
      assert.equal(snapshot.methodPolicy, 'image');
      assert.equal(snapshot.rubric[0].id, 'writing');
      assert.equal(snapshot.opensAt, '2026-01-01T01:00:00.000Z');
      assert.equal(snapshot.deadline, '2026-01-02T01:00:00.000Z');
    });

    // -----------------------------------------------------------------------
    // Assertion 2: Rubric validation on update & publish
    // -----------------------------------------------------------------------
    await t.test('2. Rubric validation: empty rubric, invalid criteria, duplicate IDs rejected with OPEN_RUBRIC_INVALID', async () => {
      // Create a draft activity
      const createRes = await request('POST', `/classes/${classId}/open-activities`, {
        operationKey: 'rubric_test_act',
        title: 'Bài kiểm tra Rubric',
        kind: 'speaking',
        instructions: 'Hướng dẫn luyện nói',
      }, teacherOwner.clerkUserId);
      const actId = createRes.body.data.activityId;

      // Update with invalid rubric: duplicate criterion IDs -> 400
      const dupRes = await request('PATCH', `/open-activities/${actId}`, {
        expectedRevision: 1,
        rubric: [
          { id: 'crit_pronunciation', name: 'Phát âm', maxScore: 10, weight: 1 },
          { id: 'crit_pronunciation', name: 'Trùng ID', maxScore: 10, weight: 1 },
        ],
      }, teacherOwner.clerkUserId);
      assert.equal(dupRes.status, 400);
      assert.equal(dupRes.body.error.code, 'OPEN_RUBRIC_INVALID');

      // Update with invalid rubric: non-positive maxScore -> 400
      const nonPosScore = await request('PATCH', `/open-activities/${actId}`, {
        expectedRevision: 1,
        rubric: [
          { id: 'crit_1', name: 'Tiêu chí 1', maxScore: 0, weight: 1 },
        ],
      }, teacherOwner.clerkUserId);
      assert.equal(nonPosScore.status, 400);

      // Publish without any rubric -> 400 OPEN_RUBRIC_INVALID
      const emptyPublish = await request('POST', `/open-activities/${actId}/publish`, {
        expectedRevision: 1,
        operationKey: 'pub_empty_rubric',
      }, teacherOwner.clerkUserId);
      assert.equal(emptyPublish.status, 400);
      assert.equal(emptyPublish.body.error.code, 'OPEN_RUBRIC_INVALID');
    });

    // -----------------------------------------------------------------------
    // Assertion 3: Content and Method policy validation
    // -----------------------------------------------------------------------
    await t.test('3. Content and Method validation: empty instructions, method mismatch rejected with OPEN_CONTENT_INVALID', async () => {
      // Create with empty title -> 400
      const emptyTitle = await request('POST', `/classes/${classId}/open-activities`, {
        operationKey: 'empty_title_key',
        title: '   ',
        kind: 'speaking',
        instructions: 'Hướng dẫn',
      }, teacherOwner.clerkUserId);
      assert.equal(emptyTitle.status, 400);

      // Create valid activity
      const actRes = await request('POST', `/classes/${classId}/open-activities`, {
        operationKey: 'content_val_act',
        title: 'Bài kiểm tra Content Policy',
        kind: 'speaking',
        instructions: 'Hướng dẫn ban đầu',
      }, teacherOwner.clerkUserId);
      const actId = actRes.body.data.activityId;

      // Speaking activity cannot use text method policy -> 400 OPEN_CONTENT_INVALID
      const mismatchMethod = await request('PATCH', `/open-activities/${actId}`, {
        expectedRevision: 1,
        methodPolicy: 'text',
      }, teacherOwner.clerkUserId);
      assert.equal(mismatchMethod.status, 400);
      assert.equal(mismatchMethod.body.error.code, 'OPEN_CONTENT_INVALID');

      // Writing activity cannot use audio method policy -> 400 OPEN_CONTENT_INVALID
      const wrtRes = await request('POST', `/classes/${classId}/open-activities`, {
        operationKey: 'wrt_val_act',
        title: 'Bài Viết Test Policy',
        kind: 'writing',
        instructions: 'Hướng dẫn viết',
      }, teacherOwner.clerkUserId);
      const wrtId = wrtRes.body.data.activityId;

      const wrtAudio = await request('PATCH', `/open-activities/${wrtId}`, {
        expectedRevision: 1,
        methodPolicy: 'audio',
      }, teacherOwner.clerkUserId);
      assert.equal(wrtAudio.status, 400);
      assert.equal(wrtAudio.body.error.code, 'OPEN_CONTENT_INVALID');
    });

    // -----------------------------------------------------------------------
    // Assertion 4: Schedule validation (opensAt and deadline)
    // -----------------------------------------------------------------------
    await t.test('4. Schedule validation: opensAt >= deadline rejected with OPEN_SCHEDULE_INVALID', async () => {
      const actRes = await request('POST', `/classes/${classId}/open-activities`, {
        operationKey: 'schedule_val_act',
        title: 'Bài kiểm tra Thời gian',
        kind: 'writing',
        instructions: 'Hướng dẫn',
      }, teacherOwner.clerkUserId);
      const actId = actRes.body.data.activityId;

      // opensAt after deadline -> 400 OPEN_SCHEDULE_INVALID
      const badSchedule = await request('PATCH', `/open-activities/${actId}`, {
        expectedRevision: 1,
        opensAt: '2026-12-01T10:00:00.000Z',
        deadline: '2026-11-01T10:00:00.000Z',
      }, teacherOwner.clerkUserId);
      assert.equal(badSchedule.status, 400);
      assert.equal(badSchedule.body.error.code, 'OPEN_SCHEDULE_INVALID');

      // Valid schedule -> 200
      const goodSchedule = await request('PATCH', `/open-activities/${actId}`, {
        expectedRevision: 1,
        opensAt: '2026-11-01T10:00:00.000Z',
        deadline: '2026-12-01T10:00:00.000Z',
      }, teacherOwner.clerkUserId);
      assert.equal(goodSchedule.status, 200);
      assert.equal(goodSchedule.body.data.editingRevision, 2);
    });

    // -----------------------------------------------------------------------
    // Assertion 5: Teacher publishes activity -> creates immutable Version 1
    // -----------------------------------------------------------------------
    await t.test('5. Teacher publishes valid activity: creates immutable Version 1 with snapshot checksum', async () => {
      const actRes = await request('POST', `/classes/${classId}/open-activities`, {
        operationKey: 'pub_success_act',
        title: 'Luyện nói HSK 3 - Phát âm chuẩn',
        kind: 'speaking',
        instructions: 'Ghi âm 1 đoạn audio nói về thời tiết hôm nay.',
      }, teacherOwner.clerkUserId);
      const actId = actRes.body.data.activityId;

      // Update with valid rubric
      const patchRes = await request('PATCH', `/open-activities/${actId}`, {
        expectedRevision: 1,
        methodPolicy: 'audio',
        rubric: [
          { id: 'crit_pronunciation', name: 'Phát âm chuẩn xác', description: 'Đúng thanh điệu và thanh mẫu', maxScore: 10, weight: 2 },
          { id: 'crit_fluency', name: 'Độ lưu loát', description: 'Nói tự nhiên, không ngập ngừng', maxScore: 10, weight: 1 },
        ],
      }, teacherOwner.clerkUserId);
      assert.equal(patchRes.status, 200);
      assert.equal(patchRes.body.data.editingRevision, 2);

      // Publish activity
      const pubRes = await request('POST', `/open-activities/${actId}/publish`, {
        expectedRevision: 2,
        operationKey: 'pub_key_v1',
      }, teacherOwner.clerkUserId);

      assert.equal(pubRes.status, 201);
      assert.equal(pubRes.body.data.version, 1);
      assert.ok(pubRes.body.data.versionId);
      assert.ok(pubRes.body.data.policyVersion);

      // Verify activity in DB is now published
      const actDoc = activitiesDb.get(actId);
      assert.equal(actDoc.status, 'published');
      assert.equal(actDoc.publishedVersionId.toString(), pubRes.body.data.versionId);

      // Verify Version 1 in DB has snapshot and checksum
      const verDoc = versionsDb.get(pubRes.body.data.versionId);
      assert.ok(verDoc);
      assert.equal(verDoc.version, 1);
      assert.equal(verDoc.snapshot.title, 'Luyện nói HSK 3 - Phát âm chuẩn');
      assert.equal(verDoc.snapshot.rubric.length, 2);
      assert.ok(verDoc.snapshotChecksum);
      assert.equal(verDoc.snapshotChecksum.length, 64);
    });

    // -----------------------------------------------------------------------
    // Assertion 6: OCC revision conflict on update, publish, archive
    // -----------------------------------------------------------------------
    await t.test('6. OCC conflict: mismatched expectedRevision rejected with 409 OPEN_REVISION_CONFLICT', async () => {
      const actRes = await request('POST', `/classes/${classId}/open-activities`, {
        operationKey: 'occ_test_act',
        title: 'OCC Test Activity',
        kind: 'writing',
        instructions: 'Test instructions',
      }, teacherOwner.clerkUserId);
      const actId = actRes.body.data.activityId;

      // Current revision is 1, sending expectedRevision: 99 -> 409
      const occUpdate = await request('PATCH', `/open-activities/${actId}`, {
        expectedRevision: 99,
        title: 'New Title',
      }, teacherOwner.clerkUserId);
      assert.equal(occUpdate.status, 409);
      assert.equal(occUpdate.body.error.code, 'OPEN_REVISION_CONFLICT');
      assert.equal(occUpdate.body.error.currentRevision, 1);

      // Publish with wrong revision -> 409
      const occPub = await request('POST', `/open-activities/${actId}/publish`, {
        expectedRevision: 99,
        operationKey: 'occ_pub_key',
      }, teacherOwner.clerkUserId);
      assert.equal(occPub.status, 409);
      assert.equal(occPub.body.error.code, 'OPEN_REVISION_CONFLICT');

      // Archive with wrong revision -> 409
      const occArch = await request('POST', `/open-activities/${actId}/archive`, {
        expectedRevision: 99,
        operationKey: 'occ_arch_key',
      }, teacherOwner.clerkUserId);
      assert.equal(occArch.status, 409);
      assert.equal(occArch.body.error.code, 'OPEN_REVISION_CONFLICT');
    });

    // -----------------------------------------------------------------------
    // Assertion 7: Idempotency replay with operationKey
    // -----------------------------------------------------------------------
    await t.test('7. Idempotency: replay with same operationKey returns previous result', async () => {
      // Create activity with key
      const opKey = 'unique_op_key_777';
      const firstCreate = await request('POST', `/classes/${classId}/open-activities`, {
        operationKey: opKey,
        title: 'Idempotency Activity',
        kind: 'speaking',
        instructions: 'Instructions',
      }, teacherOwner.clerkUserId);
      assert.equal(firstCreate.status, 201);
      const actId = firstCreate.body.data.activityId;

      // Replay create with same key -> returns same activityId
      const replayCreate = await request('POST', `/classes/${classId}/open-activities`, {
        operationKey: opKey,
        title: 'Idempotency Activity',
        kind: 'speaking',
        instructions: 'Instructions',
      }, teacherOwner.clerkUserId);
      assert.equal(replayCreate.status, 201);
      assert.equal(replayCreate.body.data.activityId, actId);

      // Add rubric and publish
      await request('PATCH', `/open-activities/${actId}`, {
        expectedRevision: 1,
        rubric: [{ id: 'c1', name: 'Tiêu chí', maxScore: 10, weight: 1 }],
      }, teacherOwner.clerkUserId);

      const pubKey = 'pub_key_idempotent_888';
      const firstPub = await request('POST', `/open-activities/${actId}/publish`, {
        expectedRevision: 2,
        operationKey: pubKey,
      }, teacherOwner.clerkUserId);
      assert.equal(firstPub.status, 201);

      // Replay publish with same key -> returns same versionId
      const replayPub = await request('POST', `/open-activities/${actId}/publish`, {
        expectedRevision: 2,
        operationKey: pubKey,
      }, teacherOwner.clerkUserId);
      assert.equal(replayPub.status, 201);
      assert.equal(replayPub.body.data.versionId, firstPub.body.data.versionId);
    });

    // -----------------------------------------------------------------------
    // Assertion 8: Sửa sau khi publish tạo version đúng, history không đổi & version pinning
    // -----------------------------------------------------------------------
    await t.test('8. Versioning & Pinning: editing published activity creates Version 2; existing student draft retains Version 1 snapshot intact', async () => {
      // 1. Teacher creates and publishes Version 1
      const actRes = await request('POST', `/classes/${classId}/open-activities`, {
        operationKey: 'versioning_flow_act',
        title: 'Bài tập Phiên bản 1 - Viết đoạn văn',
        kind: 'writing',
        instructions: 'Viết 50 chữ về sở thích.',
      }, teacherOwner.clerkUserId);
      const actId = actRes.body.data.activityId;

      await request('PATCH', `/open-activities/${actId}`, {
        expectedRevision: 1,
        methodPolicy: 'text',
        rubric: [{ id: 'crit_grammar', name: 'Ngữ pháp', maxScore: 10, weight: 1 }],
      }, teacherOwner.clerkUserId);

      const pubV1 = await request('POST', `/open-activities/${actId}/publish`, {
        expectedRevision: 2,
        operationKey: 'pub_v1_flow',
      }, teacherOwner.clerkUserId);
      assert.equal(pubV1.status, 201);
      const v1Id = pubV1.body.data.versionId;
      const v1Doc = versionsDb.get(v1Id);
      const v1Checksum = v1Doc.snapshotChecksum;

      // 2. Student A starts draft -> pins Version 1
      const draftResA = await request('POST', `/open-activities/${actId}/draft`, { operationKey: 'draft_key_a' }, studentA.clerkUserId);
      assert.equal(draftResA.status, 201);
      assert.equal(draftResA.body.data.pinnedVersionId, v1Id);
      const draftAId = draftResA.body.data.draftId;

      // 3. Teacher edits activity draft (updates instructions and rubric)
      const editDraftRes = await request('PATCH', `/open-activities/${actId}`, {
        expectedRevision: 3,
        instructions: 'Viết 100 chữ về ước mơ tương lai (Phiên bản 2 đã nâng cấp).',
        rubric: [
          { id: 'crit_grammar', name: 'Ngữ pháp chuẩn', maxScore: 10, weight: 1 },
          { id: 'crit_vocabulary', name: 'Từ vựng phong phú', maxScore: 10, weight: 2 },
        ],
      }, teacherOwner.clerkUserId);
      assert.equal(editDraftRes.status, 200);
      assert.equal(editDraftRes.body.data.editingRevision, 4);

      // 4. Teacher publishes Version 2
      const pubV2 = await request('POST', `/open-activities/${actId}/publish`, {
        expectedRevision: 4,
        operationKey: 'pub_v2_flow',
      }, teacherOwner.clerkUserId);
      assert.equal(pubV2.status, 201);
      assert.equal(pubV2.body.data.version, 2);
      const v2Id = pubV2.body.data.versionId;
      assert.notEqual(v1Id, v2Id);

      // Verify Version 1 snapshot is completely unchanged (immutable history)
      const v1DocAfter = versionsDb.get(v1Id);
      assert.equal(v1DocAfter.snapshotChecksum, v1Checksum);
      assert.equal(v1DocAfter.snapshot.instructions, 'Viết 50 chữ về sở thích.');
      assert.equal(v1DocAfter.snapshot.rubric.length, 1);

      // Verify Version 2 snapshot has new content
      const v2Doc = versionsDb.get(v2Id);
      assert.equal(v2Doc.version, 2);
      assert.equal(v2Doc.snapshot.instructions, 'Viết 100 chữ về ước mơ tương lai (Phiên bản 2 đã nâng cấp).');
      assert.equal(v2Doc.snapshot.rubric.length, 2);

      // 5. Student A checks draft -> STILL pinned to Version 1!
      const resumeDraftA = await request('GET', `/open-submission-drafts/${draftAId}`, null, studentA.clerkUserId);
      assert.equal(resumeDraftA.status, 200);
      assert.equal(resumeDraftA.body.data.activityVersionId, v1Id);

      // 6. Student B starts draft -> pins latest Version 2!
      const draftResB = await request('POST', `/open-activities/${actId}/draft`, { operationKey: 'draft_key_b' }, studentB.clerkUserId);
      assert.equal(draftResB.status, 201);
      assert.equal(draftResB.body.data.pinnedVersionId, v2Id);
    });

    // -----------------------------------------------------------------------
    // Assertion 9: Archive semantics
    // -----------------------------------------------------------------------
    await t.test('9. Archive semantics: blocks new drafts/edits/publish; preserves history and submissions', async () => {
      // Create and publish activity
      const actRes = await request('POST', `/classes/${classId}/open-activities`, {
        operationKey: 'archive_flow_act',
        title: 'Bài tập Chuẩn bị Lưu trữ',
        kind: 'writing',
        instructions: 'Hướng dẫn trước lưu trữ',
      }, teacherOwner.clerkUserId);
      const actId = actRes.body.data.activityId;

      await request('PATCH', `/open-activities/${actId}`, {
        expectedRevision: 1,
        methodPolicy: 'text',
        rubric: [{ id: 'c1', name: 'Tiêu chí', maxScore: 10, weight: 1 }],
      }, teacherOwner.clerkUserId);

      const pubRes9 = await request('POST', `/open-activities/${actId}/publish`, {
        expectedRevision: 2,
        operationKey: 'pub_archive_flow',
      }, teacherOwner.clerkUserId);
      if (pubRes9.status !== 201) {
        console.error('pubRes9 error:', pubRes9.status, pubRes9.body);
      }
      assert.equal(pubRes9.status, 201);

      // Student A creates draft before archiving
      const draftRes = await request('POST', `/open-activities/${actId}/draft`, { operationKey: 'draft_key_arch_a' }, studentA.clerkUserId);
      assert.equal(draftRes.status, 201);
      const draftId = draftRes.body.data.draftId;

      // Teacher archives activity
      const archRes = await request('POST', `/open-activities/${actId}/archive`, {
        expectedRevision: 3,
        operationKey: 'arch_key_999',
      }, teacherOwner.clerkUserId);
      assert.equal(archRes.status, 201);
      assert.equal(archRes.body.data.status, 'archived');

      // Attempt to edit archived activity -> 400 OPEN_ACTIVITY_ARCHIVED
      const editArchived = await request('PATCH', `/open-activities/${actId}`, {
        expectedRevision: 4,
        title: 'Thử sửa sau khi lưu trữ',
      }, teacherOwner.clerkUserId);
      assert.equal(editArchived.status, 400);
      assert.equal(editArchived.body.error.code, 'OPEN_ACTIVITY_ARCHIVED');

      // Attempt to publish archived activity -> 400 OPEN_ACTIVITY_ARCHIVED
      const pubArchived = await request('POST', `/open-activities/${actId}/publish`, {
        expectedRevision: 4,
        operationKey: 'try_pub_archived',
      }, teacherOwner.clerkUserId);
      assert.equal(pubArchived.status, 400);
      assert.equal(pubArchived.body.error.code, 'OPEN_ACTIVITY_ARCHIVED');

      // Student B attempts to start new draft on archived activity -> 400 OPEN_ACTIVITY_ARCHIVED
      const newDraftArchived = await request('POST', `/open-activities/${actId}/draft`, { operationKey: 'try_draft_arch_b' }, studentB.clerkUserId);
      assert.equal(newDraftArchived.status, 400);
      assert.equal(newDraftArchived.body.error.code, 'OPEN_ACTIVITY_ARCHIVED');

      // Student A attempts to update existing draft on archived activity -> 400 OPEN_ACTIVITY_ARCHIVED
      const updateDraftArchived = await request('PATCH', `/open-submission-drafts/${draftId}`, {
        expectedRevision: 1,
        content: { text: 'Nội dung nộp' },
      }, studentA.clerkUserId);
      assert.equal(updateDraftArchived.status, 400);
      assert.equal(updateDraftArchived.body.error.code, 'OPEN_ACTIVITY_ARCHIVED');

      // Student A attempts to submit on archived activity -> 400 OPEN_ACTIVITY_ARCHIVED
      const submitArchived = await request('POST', `/open-submission-drafts/${draftId}/submit`, {
        expectedRevision: 1,
        operationKey: 'submit_archived_key',
      }, studentA.clerkUserId);
      assert.equal(submitArchived.status, 400);
      assert.equal(submitArchived.body.error.code, 'OPEN_ACTIVITY_ARCHIVED');
    });

  } finally {
    await app.close();
  }
});
