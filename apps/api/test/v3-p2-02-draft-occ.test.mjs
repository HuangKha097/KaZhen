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

test('V3-P2-02 Draft, resume, OCC backend và synchronization guarantees', async (t) => {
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
  const studentA = { _id: genId(), clerkUserId: 'student_a', role: 'student', displayName: 'Học sinh An', email: 'an@example.com', status: 'active' };
  const studentB = { _id: genId(), clerkUserId: 'student_b', role: 'student', displayName: 'Học sinh Bình', email: 'binh@example.com', status: 'active' };
  const studentRevoked = { _id: genId(), clerkUserId: 'student_revoked', role: 'student', displayName: 'Học sinh Rời', email: 'revoked@example.com', status: 'active' };
  const studentPending = { _id: genId(), clerkUserId: 'student_pending', role: 'student', displayName: 'Học sinh Chờ', email: 'pending@example.com', status: 'active' };

  for (const u of [teacherOwner, studentA, studentB, studentRevoked, studentPending]) {
    usersDb.set(u.clerkUserId, u);
  }

  // Seed Class
  const classId = genId();
  classesDb.set(classId, { _id: classId, teacherId: teacherOwner.clerkUserId, name: 'Lớp HSK 3 Chuẩn', code: 'HSK301', status: 'active' });

  // Seed Memberships
  membershipsDb.set(`${studentA.clerkUserId}_${classId}`, { userId: studentA.clerkUserId, classId, status: 'approved' });
  membershipsDb.set(`${studentB.clerkUserId}_${classId}`, { userId: studentB.clerkUserId, classId, status: 'approved' });
  membershipsDb.set(`${studentRevoked.clerkUserId}_${classId}`, { userId: studentRevoked.clerkUserId, classId, status: 'revoked' });
  membershipsDb.set(`${studentPending.clerkUserId}_${classId}`, { userId: studentPending.clerkUserId, classId, status: 'pending' });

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
    // Pre-condition: Teacher creates and publishes an activity
    let publishedActivityId = null;
    let version1Id = null;

    await t.test('Setup: Teacher creates and publishes open activity', async () => {
      const resCreate = await request('POST', `/classes/${classId}/open-activities`, {
        operationKey: 'setup_act_1',
        title: 'Bài Viết Số 1 - Giới thiệu bản thân',
        kind: 'writing',
        instructions: 'Hãy viết 1 đoạn văn từ 50-100 chữ Hán giới thiệu tên, tuổi và sở thích.',
      }, teacherOwner.clerkUserId);
      assert.equal(resCreate.status, 201);
      publishedActivityId = resCreate.body.data.activityId;

      // Add valid rubric before publishing
      const resRubric = await request('PATCH', `/open-activities/${publishedActivityId}`, {
        expectedRevision: 1,
        methodPolicy: 'text',
        rubric: [
          { id: 'crit_hanzi', name: 'Độ chính xác chữ Hán', description: 'Viết đúng nét và từ vựng', maxScore: 10, weight: 2 },
          { id: 'crit_grammar', name: 'Ngữ pháp', description: 'Cấu trúc câu chuẩn xác', maxScore: 10, weight: 1 },
        ],
      }, teacherOwner.clerkUserId);
      assert.equal(resRubric.status, 200);

      const resPub = await request('POST', `/open-activities/${publishedActivityId}/publish`, {
        operationKey: 'setup_pub_1',
        expectedRevision: 2,
      }, teacherOwner.clerkUserId);
      assert.equal(resPub.status, 201);
      version1Id = resPub.body.data.versionId;
      assert.ok(version1Id);
    });

    // 1. Create or resume draft
    let studentADraftId = null;
    let studentASlotId = null;

    await t.test('1. Approved student creates draft on published activity; resumes existing draft slot', async () => {
      // Student A creates draft
      const res = await request('POST', `/open-activities/${publishedActivityId}/draft`, {
        operationKey: 'student_a_draft_1',
      }, studentA.clerkUserId);

      assert.equal(res.status, 201);
      assert.ok(res.body.data.draftId);
      assert.ok(res.body.data.slotId);
      assert.equal(res.body.data.revision, 1);
      assert.equal(res.body.data.pinnedVersionId, version1Id);
      assert.equal(res.body.data.content.text, '');
      assert.equal(res.body.data.content.audioAssetId, null);
      assert.deepEqual(res.body.data.content.imageAssetIds, []);

      studentADraftId = res.body.data.draftId;
      studentASlotId = res.body.data.slotId;

      // Resuming draft returns the exact same slot and draft
      const resResume = await request('POST', `/open-activities/${publishedActivityId}/draft`, {
        operationKey: 'student_a_draft_resume',
      }, studentA.clerkUserId);

      assert.equal(resResume.status, 201);
      assert.equal(resResume.body.data.draftId, studentADraftId);
      assert.equal(resResume.body.data.slotId, studentASlotId);
      assert.equal(resResume.body.data.revision, 1);
    });

    // 2. Permission checks: Fail on revoked / pending / guest / classmate / teacher
    await t.test('2. Permission enforcement: pending, revoked, classmate and teacher fail accessing student draft', async () => {
      // Guest (unauthenticated) -> 401
      const resGuest = await request('GET', `/open-submission-drafts/${studentADraftId}`, null, null);
      assert.equal(resGuest.status, 401);

      // Pending student cannot create draft -> 403 FORBIDDEN_CLASS_ACCESS
      const resPending = await request('POST', `/open-activities/${publishedActivityId}/draft`, {
        operationKey: 'pending_draft',
      }, studentPending.clerkUserId);
      assert.equal(resPending.status, 403);
      assert.equal(resPending.body.error.code, 'FORBIDDEN_CLASS_ACCESS');

      // Revoked student cannot create draft -> 403 FORBIDDEN_CLASS_ACCESS
      const resRevoked = await request('POST', `/open-activities/${publishedActivityId}/draft`, {
        operationKey: 'revoked_draft',
      }, studentRevoked.clerkUserId);
      assert.equal(resRevoked.status, 403);
      assert.equal(resRevoked.body.error.code, 'FORBIDDEN_CLASS_ACCESS');

      // Classmate B cannot read Student A draft -> 404 OPEN_RESOURCE_NOT_FOUND (hidden)
      const resClassmate = await request('GET', `/open-submission-drafts/${studentADraftId}`, null, studentB.clerkUserId);
      assert.equal(resClassmate.status, 404);
      assert.equal(resClassmate.body.error.code, 'OPEN_RESOURCE_NOT_FOUND');

      // Classmate B cannot update Student A draft -> 404 OPEN_RESOURCE_NOT_FOUND
      const resClassmateUpdate = await request('PATCH', `/open-submission-drafts/${studentADraftId}`, {
        expectedRevision: 1,
        content: { text: 'Hack attempt' },
      }, studentB.clerkUserId);
      assert.equal(resClassmateUpdate.status, 404);

      // Teacher cannot read Student A draft -> 404 OPEN_RESOURCE_NOT_FOUND (draft is private until submitted)
      const resTeacher = await request('GET', `/open-submission-drafts/${studentADraftId}`, null, teacherOwner.clerkUserId);
      assert.equal(resTeacher.status, 404);
    });

    // 3. Save draft and reload content
    await t.test('3. Save draft and reload: updates text, increments revision, preserves content accurately', async () => {
      const hanziText = '我叫小安，今年二十岁。我喜欢学中文。';
      const resSave = await request('PATCH', `/open-submission-drafts/${studentADraftId}`, {
        expectedRevision: 1,
        content: { text: hanziText },
      }, studentA.clerkUserId);

      assert.equal(resSave.status, 200);
      assert.equal(resSave.body.data.revision, 2);
      assert.equal(resSave.body.data.content.text, hanziText);
      assert.ok(resSave.body.data.savedAt);

      // Reload via GET
      const resReload = await request('GET', `/open-submission-drafts/${studentADraftId}`, null, studentA.clerkUserId);
      assert.equal(resReload.status, 200);
      assert.equal(resReload.body.data.revision, 2);
      assert.equal(resReload.body.data.content.text, hanziText);
      assert.equal(resReload.body.data.slotId, studentASlotId);
    });

    // 4. Two tabs 409 conflict: Tab B wins, Tab A gets 409, merges and keeps local edits
    await t.test('4. Two tabs revision conflict: Tab 1 saves, Tab 2 gets 409 OPEN_REVISION_CONFLICT, resolves with merge without losing edits', async () => {
      // Both tabs initially have draft at revision 2
      // Tab 1 edits and saves with expectedRevision: 2
      const tab1Text = '我叫小安，今年二十岁。我非常喜欢学中文和书法。';
      const resTab1 = await request('PATCH', `/open-submission-drafts/${studentADraftId}`, {
        expectedRevision: 2,
        content: { text: tab1Text },
      }, studentA.clerkUserId);
      assert.equal(resTab1.status, 200);
      assert.equal(resTab1.body.data.revision, 3);

      // Tab 2 (holding stale expectedRevision: 2) attempts to save its local edits
      const tab2LocalText = '我叫小安。我来自河内，爱好是听中国音乐。';
      const resTab2Conflict = await request('PATCH', `/open-submission-drafts/${studentADraftId}`, {
        expectedRevision: 2,
        content: { text: tab2LocalText },
      }, studentA.clerkUserId);

      // Must be rejected with 409 and currentRevision: 3
      assert.equal(resTab2Conflict.status, 409);
      assert.equal(resTab2Conflict.body.error.code, 'OPEN_REVISION_CONFLICT');
      assert.equal(resTab2Conflict.body.error.currentRevision, 3);

      // Verify server draft was NOT overwritten silently
      const resCheckServer = await request('GET', `/open-submission-drafts/${studentADraftId}`, null, studentA.clerkUserId);
      assert.equal(resCheckServer.body.data.revision, 3);
      assert.equal(resCheckServer.body.data.content.text, tab1Text);

      // Tab 2 resolves conflict: chooses "Keep my edits & save", sending local edits with expectedRevision: 3
      const resTab2Resolve = await request('PATCH', `/open-submission-drafts/${studentADraftId}`, {
        expectedRevision: 3,
        content: { text: tab2LocalText },
      }, studentA.clerkUserId);

      assert.equal(resTab2Resolve.status, 200);
      assert.equal(resTab2Resolve.body.data.revision, 4);
      assert.equal(resTab2Resolve.body.data.content.text, tab2LocalText);

      // Verify Tab 2 edits are saved and preserved
      const resFinalCheck = await request('GET', `/open-submission-drafts/${studentADraftId}`, null, studentA.clerkUserId);
      assert.equal(resFinalCheck.body.data.content.text, tab2LocalText);
      assert.equal(resFinalCheck.body.data.revision, 4);
    });

    // 5. VersionError handling mapping to 409 OPEN_REVISION_CONFLICT
    await t.test('5. VersionError handling: atomic save race maps cleanly to OPEN_REVISION_CONFLICT', async () => {
      const service = app.get(OpenWorkService);
      const draftDoc = await mockDraftModel.findById(studentADraftId);
      draftDoc.save = async () => {
        const err = new Error('VersionError');
        err.name = 'VersionError';
        throw err;
      };

      const originalFindById = mockDraftModel.findById;
      mockDraftModel.findById = (id) => ({
        ...originalFindById(id),
        then: (cb) => Promise.resolve(draftDoc).then(cb),
      });

      try {
        await service.updateDraft(studentA.clerkUserId, 'student', studentADraftId, {
          expectedRevision: 4,
          content: { text: 'Some text' },
        });
        assert.fail('Should have thrown ConflictException');
      } catch (e) {
        assert.equal(e.status, 409);
        assert.equal(e.response.code, 'OPEN_REVISION_CONFLICT');
      } finally {
        mockDraftModel.findById = originalFindById;
      }
    });

    // 6. Unlink asset with OCC
    await t.test('6. Unlink asset with OCC: detaches asset, updates revision, and rejects stale unlink', async () => {
      // Create ready asset for student A
      const assetId = genId();
      assetsDb.set(assetId, {
        _id: assetId,
        ownerUserId: studentA.clerkUserId,
        classId: new Types.ObjectId(classId),
        purpose: 'submission_audio',
        status: 'ready',
        metadata: {
          kind: 'audio',
          format: 'webm',
          codec: 'opus',
          mime: 'audio/webm',
          bytes: 10240,
          checksum: 'a'.repeat(64),
          durationSeconds: 15.5,
        },
        refs: [{ kind: 'draft', referenceId: new Types.ObjectId(studentADraftId) }],
        backupHolds: [],
        refRevision: 1,
      });

      // Attach asset to draft
      const resAttach = await request('PATCH', `/open-submission-drafts/${studentADraftId}`, {
        expectedRevision: 4,
        content: {
          text: 'Đã có audio kèm theo',
          audioAssetId: assetId,
        },
      }, studentA.clerkUserId);
      assert.equal(resAttach.status, 200);
      assert.equal(resAttach.body.data.revision, 5);
      assert.equal(resAttach.body.data.content.audioAssetId, assetId);

      // Stale unlink attempt with expectedRevision: 4 -> fails with 409
      const resStaleUnlink = await request('DELETE', `/open-submission-drafts/${studentADraftId}/assets/${assetId}`, {
        expectedRevision: 4,
        operationKey: 'unlink_stale_1',
      }, studentA.clerkUserId);
      assert.equal(resStaleUnlink.status, 409);
      assert.equal(resStaleUnlink.body.error.code, 'OPEN_REVISION_CONFLICT');
      assert.equal(resStaleUnlink.body.error.currentRevision, 5);

      // Valid unlink with expectedRevision: 5 -> succeeds
      const resUnlink = await request('DELETE', `/open-submission-drafts/${studentADraftId}/assets/${assetId}`, {
        expectedRevision: 5,
        operationKey: 'unlink_valid_1',
      }, studentA.clerkUserId);
      assert.equal(resUnlink.status, 200);
      assert.equal(resUnlink.body.data.revision, 6);
      assert.equal(resUnlink.body.data.detachedAssetId, assetId);

      // Verify draft now has audioAssetId = null
      const resReload = await request('GET', `/open-submission-drafts/${studentADraftId}`, null, studentA.clerkUserId);
      assert.equal(resReload.body.data.content.audioAssetId, null);
      assert.equal(resReload.body.data.revision, 6);

      // Verify asset refs updated and orphanedAt set
      const assetInDb = assetsDb.get(assetId);
      assert.equal(assetInDb.refs.length, 0);
      assert.ok(assetInDb.orphanedAt);
    });

    // 7. Archived activity blocks all draft operations
    await t.test('7. Archived activity blocks draft edits and unlinks with OPEN_ACTIVITY_ARCHIVED', async () => {
      // Teacher archives the activity (editingRevision is 3 after publish)
      const resArchive = await request('POST', `/open-activities/${publishedActivityId}/archive`, {
        expectedRevision: 3,
        operationKey: 'archive_key_1',
      }, teacherOwner.clerkUserId);
      assert.equal(resArchive.status, 201);

      // Student attempts to update draft -> 400 OPEN_ACTIVITY_ARCHIVED
      const resUpdateArchived = await request('PATCH', `/open-submission-drafts/${studentADraftId}`, {
        expectedRevision: 6,
        content: { text: 'New text after archived' },
      }, studentA.clerkUserId);
      assert.equal(resUpdateArchived.status, 400);
      assert.equal(resUpdateArchived.body.error.code, 'OPEN_ACTIVITY_ARCHIVED');

      // Student attempts to unlink asset -> 400 OPEN_ACTIVITY_ARCHIVED
      const dummyAssetId = genId();
      const resUnlinkArchived = await request('DELETE', `/open-submission-drafts/${studentADraftId}/assets/${dummyAssetId}`, {
        expectedRevision: 6,
        operationKey: 'unlink_archived_1',
      }, studentA.clerkUserId);
      assert.equal(resUnlinkArchived.status, 400);
      assert.equal(resUnlinkArchived.body.error.code, 'OPEN_ACTIVITY_ARCHIVED');

      // Student attempts to create/resume draft on archived activity -> 400 OPEN_ACTIVITY_ARCHIVED
      const resCreateArchived = await request('POST', `/open-activities/${publishedActivityId}/draft`, {
        operationKey: 'create_after_archived',
      }, studentB.clerkUserId);
      assert.equal(resCreateArchived.status, 400);
      assert.equal(resCreateArchived.body.error.code, 'OPEN_ACTIVITY_ARCHIVED');
    });

    // 8. Asset integrity and deletion fence check
    await t.test('8. Asset integrity: locked for deletion or failed status rejected with OPEN_STATE_CONFLICT', async () => {
      // Un-archive activity for this test
      const act = activitiesDb.get(publishedActivityId);
      act.status = 'published';
      activitiesDb.set(publishedActivityId, act);

      // Create asset with deletion fence
      const lockedAssetId = genId();
      assetsDb.set(lockedAssetId, {
        _id: lockedAssetId,
        ownerUserId: studentA.clerkUserId,
        classId: new Types.ObjectId(classId),
        purpose: 'submission_audio',
        status: 'ready',
        deletionFence: new Date(),
        metadata: {
          kind: 'audio',
          format: 'webm',
          codec: 'opus',
          mime: 'audio/webm',
          bytes: 5000,
          checksum: 'b'.repeat(64),
          durationSeconds: 10,
        },
        refs: [],
        backupHolds: [],
        refRevision: 1,
      });

      const resAttachLocked = await request('PATCH', `/open-submission-drafts/${studentADraftId}`, {
        expectedRevision: 6,
        content: { audioAssetId: lockedAssetId },
      }, studentA.clerkUserId);
      assert.equal(resAttachLocked.status, 409);
      assert.equal(resAttachLocked.body.error.code, 'OPEN_STATE_CONFLICT');

      // Create asset with non-ready status
      const pendingAssetId = genId();
      assetsDb.set(pendingAssetId, {
        _id: pendingAssetId,
        ownerUserId: studentA.clerkUserId,
        classId: new Types.ObjectId(classId),
        purpose: 'submission_audio',
        status: 'uploading',
        refs: [],
        backupHolds: [],
        refRevision: 1,
      });

      const resAttachPending = await request('PATCH', `/open-submission-drafts/${studentADraftId}`, {
        expectedRevision: 6,
        content: { audioAssetId: pendingAssetId },
      }, studentA.clerkUserId);
      assert.equal(resAttachPending.status, 409);
      assert.equal(resAttachPending.body.error.code, 'OPEN_STATE_CONFLICT');
    });

    // 9. Text length validation (5000 characters limit)
    await t.test('9. Text length validation: text exceeding 5000 code points rejected with OPEN_CONTENT_INVALID', async () => {
      const tooLongText = '字'.repeat(5001);
      const resTooLong = await request('PATCH', `/open-submission-drafts/${studentADraftId}`, {
        expectedRevision: 6,
        content: { text: tooLongText },
      }, studentA.clerkUserId);

      assert.equal(resTooLong.status, 400);
      assert.ok(resTooLong.body.error.code === 'OPEN_CONTENT_INVALID' || resTooLong.body.error.code === 'VALIDATION_ERROR');
    });

    // 10. Stale response guard logic
    await t.test('10. Client stale response guard: responses with revision <= current client revision are ignored', () => {
      let clientRevision = 6;
      let clientSavedAt = '2026-10-06T12:00:00.000Z';

      function handleServerDraftResponse(response) {
        if (response.revision <= clientRevision) {
          // Stale or duplicate response: ignore to prevent revision downgrade
          return false;
        }
        clientRevision = response.revision;
        clientSavedAt = response.savedAt;
        return true;
      }

      // Delayed response from earlier save (revision 4) arrives after revision 6 is already applied
      const staleResponse = { revision: 4, savedAt: '2026-10-06T11:50:00.000Z' };
      const acceptedStale = handleServerDraftResponse(staleResponse);
      assert.equal(acceptedStale, false);
      assert.equal(clientRevision, 6); // Not downgraded!

      // Newer response arrives (revision 7)
      const freshResponse = { revision: 7, savedAt: '2026-10-06T12:05:00.000Z' };
      const acceptedFresh = handleServerDraftResponse(freshResponse);
      assert.equal(acceptedFresh, true);
      assert.equal(clientRevision, 7);
    });

  } finally {
    await app.close();
  }
});
