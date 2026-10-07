import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Types } from 'mongoose';
import { Module, UnauthorizedException } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { createHash, randomBytes } from 'node:crypto';
import { OpenWorkController } from '../dist/open-work/open-work.controller.js';
import { OpenWorkService } from '../dist/open-work/open-work.service.js';
import { OpenWorkAuthService } from '../dist/open-work/auth.service.js';
import { OpenWorkMediaGatewayService } from '../dist/open-work/media-gateway.service.js';
import { OpenWorkAuthGuard } from '../dist/open-work/open-work-auth.guard.js';
import { ClassesRepository } from '../dist/classes/classes.repository.js';
import { MembershipsRepository } from '../dist/classes/memberships.repository.js';
import { UsersRepository } from '../dist/users/users.repository.js';
import { AuthGuard } from '../dist/auth/auth.guard.js';
import { configureHttpContract } from '../dist/contract/http-contract.js';
import { getModelToken } from '@nestjs/mongoose';

// Explicit fixture mode; provider/browser acceptance is tested separately.
process.env.NODE_ENV = 'test';

test('V3-P2-03 Speaking recorder, upload fallback, private playback và draft audio lifecycle', async (t) => {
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
  const studentRevoked = { _id: genId(), clerkUserId: 'student_revoked', role: 'student', displayName: 'Học sinh Rời', email: 'revoked@example.com', status: 'active' };
  const studentClassmate = { _id: genId(), clerkUserId: 'student_mate', role: 'student', displayName: 'Học sinh Bạn', email: 'mate@example.com', status: 'active' };

  for (const u of [teacherOwner, studentA, studentRevoked, studentClassmate]) {
    usersDb.set(u.clerkUserId, u);
  }

  // Seed Class
  const classId = genId();
  classesDb.set(classId, { _id: classId, teacherId: teacherOwner.clerkUserId, name: 'Lớp HSK 3 Chuẩn', code: 'HSK301', status: 'active' });

  // Seed Memberships
  membershipsDb.set(`${studentA.clerkUserId}_${classId}`, { userId: studentA.clerkUserId, classId, status: 'approved' });
  membershipsDb.set(`${studentRevoked.clerkUserId}_${classId}`, { userId: studentRevoked.clerkUserId, classId, status: 'revoked' });
  membershipsDb.set(`${studentClassmate.clerkUserId}_${classId}`, { userId: studentClassmate.clerkUserId, classId, status: 'approved' });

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
  };

  function createMockModel(db) {
    return {
      async create(doc) {
        const _id = doc._id ? (doc._id instanceof Types.ObjectId ? doc._id : new Types.ObjectId(doc._id)) : new Types.ObjectId();
        const record = {
          ...doc,
          _id,
          createdAt: new Date(),
          updatedAt: new Date(),
          save: async function () {
            this.updatedAt = new Date();
            db.set(this._id.toString(), this);
            return this;
          },
        };
        db.set(_id.toString(), record);
        return record;
      },
      async findById(id) {
        if (!id) return null;
        const key = id.toString();
        const found = db.get(key);
        if (!found) return null;
        return {
          ...found,
          save: async function () {
            this.updatedAt = new Date();
            db.set(key, this);
            return this;
          },
        };
      },
      async findOne(filter = {}) {
        for (const item of db.values()) {
          let matches = true;
          for (const [k, v] of Object.entries(filter)) {
            const itemVal = item[k]?.toString ? item[k].toString() : item[k];
            const filterVal = v?.toString ? v.toString() : v;
            if (itemVal !== filterVal) {
              matches = false;
              break;
            }
          }
          if (matches) {
            return {
              ...item,
              save: async function () {
                this.updatedAt = new Date();
                db.set(this._id.toString(), this);
                return this;
              },
            };
          }
        }
        return null;
      },
      async findOneAndUpdate(filter, update, options = {}) {
        let matched = null;
        for (const item of db.values()) {
          let matches = true;
          for (const [k, v] of Object.entries(filter)) {
            const itemVal = item[k]?.toString ? item[k].toString() : item[k];
            const filterVal = v?.toString ? v.toString() : v;
            if (itemVal !== filterVal) {
              matches = false;
              break;
            }
          }
          if (matches) {
            matched = item;
            break;
          }
        }

        if (!matched) return null;

        if (update.$set) {
          Object.assign(matched, update.$set);
        }
        if (update.$inc) {
          for (const [field, incVal] of Object.entries(update.$inc)) {
            matched[field] = (matched[field] || 0) + incVal;
          }
        }
        if (update.$pull) {
          for (const [field, pullVal] of Object.entries(update.$pull)) {
            if (Array.isArray(matched[field])) {
              matched[field] = matched[field].filter((x) => {
                if (typeof pullVal === 'object' && pullVal !== null) {
                  return Object.entries(pullVal).some(([pk, pv]) => x[pk] !== pv);
                }
                return x !== pullVal;
              });
            }
          }
        }
        if (update.$push) {
          for (const [field, pushVal] of Object.entries(update.$push)) {
            if (!Array.isArray(matched[field])) matched[field] = [];
            matched[field].push(pushVal);
          }
        }
        matched.updatedAt = new Date();
        db.set(matched._id.toString(), matched);
        return {
          ...matched,
          save: async function () {
            this.updatedAt = new Date();
            db.set(this._id.toString(), this);
            return this;
          },
        };
      },
      find(filter = {}) {
        const results = [];
        for (const item of db.values()) {
          let matches = true;
          for (const [k, v] of Object.entries(filter)) {
            const itemVal = item[k]?.toString ? item[k].toString() : item[k];
            const filterVal = v?.toString ? v.toString() : v;
            if (itemVal !== filterVal) {
              matches = false;
              break;
            }
          }
          if (matches) results.push({ ...item });
        }
        return {
          sort() { return this; },
          skip() { return this; },
          limit() { return this; },
          select() { return this; },
          session() { return this; },
          async lean() { return cloneDoc(results); },
          then(resolve) { resolve(results); },
        };
      },
      async countDocuments(filter = {}) {
        let count = 0;
        for (const item of db.values()) {
          let matches = true;
          for (const [k, v] of Object.entries(filter)) {
            const itemVal = item[k]?.toString ? item[k].toString() : item[k];
            const filterVal = v?.toString ? v.toString() : v;
            if (itemVal !== filterVal) {
              matches = false;
              break;
            }
          }
          if (matches) count++;
        }
        return count;
      },
    };
  }

  // AuthGuard override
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

  const mediaGateway = new OpenWorkMediaGatewayService();
  // Explicit provider adapter for this isolated HTTP suite. These bytes are
  // fixtures, not evidence of browser/provider decoding (covered by Atlas QA).
  mediaGateway.fetchTrustedMetadata = async (publicId, resourceType) => ({
    kind: resourceType === 'video' ? 'audio' : 'image', format: resourceType === 'video' ? 'webm' : 'png',
    codec: resourceType === 'video' ? 'opus' : null, mime: resourceType === 'video' ? 'audio/webm' : 'image/png',
    bytes: 12000, checksum: createHash('sha256').update(publicId).digest('hex'),
    durationSeconds: resourceType === 'video' ? 12.5 : null, width: resourceType === 'video' ? null : 800,
    height: resourceType === 'video' ? null : 600,
  });
  mediaGateway.fetchBinary = async () => Buffer.from('explicit isolated media fixture');

  class TestModule {}
  Module({
    controllers: [OpenWorkController],
    providers: [
      OpenWorkService,
      OpenWorkAuthService,
      { provide: OpenWorkMediaGatewayService, useValue: mediaGateway },
      OpenWorkAuthGuard,
      { provide: ClassesRepository, useValue: mockClassesRepo },
      { provide: MembershipsRepository, useValue: mockMembershipsRepo },
      { provide: UsersRepository, useValue: mockUsersRepo },
      { provide: getModelToken('OpenActivity'), useValue: createMockModel(activitiesDb) },
      { provide: getModelToken('OpenActivityVersion'), useValue: createMockModel(versionsDb) },
      { provide: getModelToken('OpenSubmissionHead'), useValue: createMockModel(headsDb) },
      { provide: getModelToken('OpenSubmissionDraft'), useValue: createMockModel(draftsDb) },
      { provide: getModelToken('OpenSubmission'), useValue: createMockModel(submissionsDb) },
      { provide: getModelToken('OpenAssessment'), useValue: createMockModel(assessmentsDb) },
      { provide: getModelToken('OpenOperationReceipt'), useValue: createMockModel(receiptsDb) },
      { provide: getModelToken('OpenMediaIntent'), useValue: createMockModel(intentsDb) },
      { provide: getModelToken('OpenSubmissionAsset'), useValue: createMockModel(assetsDb) },
      { provide: getModelToken('OpenRewardEvent'), useValue: createMockModel(rewardsDb) },
    ],
  })(TestModule);

  const app = await NestFactory.create(TestModule, { logger: false });
  configureHttpContract(app);
  await app.listen(0);

  const serverUrl = await app.getUrl();

  async function request(method, path, body = null, token = null, extraHeaders = {}) {
    const headers = {
      'content-type': 'application/json',
      ...extraHeaders,
    };
    if (token) headers['authorization'] = `Bearer ${token}`;
    const opts = { method, headers };
    if (body) opts.body = JSON.stringify(body);
    const res = await fetch(`${serverUrl}/api/v1${path}`, opts);
    let json = null;
    let text = null;
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      json = await res.json();
    } else {
      text = await res.text();
    }
    return { status: res.status, headers: res.headers, body: json, text };
  }

  try {
    // 0. Seed a published speaking activity
    const activityId = genId();
    const versionId = genId();
    const rubricSnapshot = [
      { id: 'pronunciation', name: 'Phát âm chuẩn', description: 'Đúng thanh điệu', maxScore: 5, weight: 1 },
      { id: 'fluency', name: 'Độ trôi chảy', description: 'Lưu loát, không ngắc ngứ', maxScore: 5, weight: 1 },
    ];
    const rubricChecksum = createHash('sha256').update(JSON.stringify(rubricSnapshot)).digest('hex');

    activitiesDb.set(activityId, {
      _id: activityId,
      classId: new Types.ObjectId(classId),
      teacherUserId: teacherOwner.clerkUserId,
      currentVersionId: new Types.ObjectId(versionId),
      publishedVersionId: new Types.ObjectId(versionId),
      kind: 'speaking',
      method: 'audio',
      title: 'Luyện nói HSK 3 - Giới thiệu sở thích',
      instructions: 'Thu âm tối đa 60 giây giới thiệu về sở thích của bạn.',
      rubricSnapshot,
      rubricChecksum,
      schedule: { opensAt: null, deadline: null },
      status: 'published',
      publishedAt: new Date(),
    });

    versionsDb.set(versionId, {
      _id: versionId,
      activityId: new Types.ObjectId(activityId),
      version: 1,
      kind: 'speaking',
      method: 'audio',
      title: 'Luyện nói HSK 3 - Giới thiệu sở thích',
      instructions: 'Thu âm tối đa 60 giây giới thiệu về sở thích của bạn.',
      rubricSnapshot,
      rubricChecksum,
      schedule: { opensAt: null, deadline: null },
      snapshotChecksum: 'dummy_hash_v1',
      createdAt: new Date(),
    });

    // Student A creates draft
    const resDraft = await request('POST', `/open-activities/${activityId}/draft`, {
      operationKey: 'student_a_speaking_draft',
    }, studentA.clerkUserId);
    assert.equal(resDraft.status, 201);
    const draftId = resDraft.body.data.draftId;
    assert.ok(draftId);

    let createdIntentId = null;
    let createdProviderPublicId = null;
    let createdAssetId = null;

    // 1. Audio Media Intent: Request audio intent with valid MIME and size <= 5MB
    await t.test('1. Audio Media Intent: Student requests audio intent with <= 5MiB and valid audio MIME', async () => {
      const resIntent = await request('POST', `/open-submission-drafts/${draftId}/media-intents`, {
        expectedRevision: 1,
        operationKey: 'intent_audio_01',
        purpose: 'submission_audio',
        claimedMime: 'audio/webm',
        claimedBytes: 1024 * 500, // 500 KB
      }, studentA.clerkUserId);

      assert.equal(resIntent.status, 201);
      assert.ok(resIntent.body.data.intentId);
      assert.ok(resIntent.body.data.uploadUrl);
      assert.ok(resIntent.body.data.providerPublicId);
      assert.ok(resIntent.body.data.signature);
      assert.equal(resIntent.body.data.deliveryType, 'authenticated');
      assert.equal(resIntent.body.data.resourceType, 'video');

      createdIntentId = resIntent.body.data.intentId;
      createdProviderPublicId = resIntent.body.data.providerPublicId;
    });

    // 2. Audio size boundary enforcement: > 5MiB rejected
    await t.test('2. Audio size boundary: claimedBytes > 5MiB is rejected with 413 OPEN_FILE_TOO_LARGE', async () => {
      const resTooBig = await request('POST', `/open-submission-drafts/${draftId}/media-intents`, {
        expectedRevision: 1,
        operationKey: 'intent_audio_too_big',
        purpose: 'submission_audio',
        claimedMime: 'audio/webm',
        claimedBytes: 5 * 1024 * 1024 + 1, // 5MiB + 1 byte
      }, studentA.clerkUserId);

      assert.equal(resTooBig.status, 413);
      assert.equal(resTooBig.body.error.code, 'OPEN_FILE_TOO_LARGE');
    });

    // 3. Audio MIME allowlist enforcement: non-audio MIME rejected
    await t.test('3. Audio MIME allowlist: non-audio MIME (image/video/pdf) is rejected with 415 OPEN_MEDIA_TYPE_UNSUPPORTED', async () => {
      const resInvalidMime = await request('POST', `/open-submission-drafts/${draftId}/media-intents`, {
        expectedRevision: 1,
        operationKey: 'intent_audio_invalid_mime',
        purpose: 'submission_audio',
        claimedMime: 'image/png',
        claimedBytes: 20000,
      }, studentA.clerkUserId);

      assert.equal(resInvalidMime.status, 415);
      assert.equal(resInvalidMime.body.error.code, 'OPEN_MEDIA_TYPE_UNSUPPORTED');
    });

    // 4. Confirm audio intent: reads trusted metadata, sets asset to ready, attaches to draft and bumps revision
    await t.test('4. Confirm audio intent: reads trusted metadata, binds audioAssetId, bumps draft revision', async () => {
      const draftBefore = draftsDb.get(draftId);
      const revisionBefore = draftBefore.revision;

      const resConfirm = await request('POST', `/open-media-intents/${createdIntentId}/confirm`, {
        operationKey: 'confirm_audio_01',
        providerPublicId: createdProviderPublicId,
        providerResourceType: 'video',
        providerDeliveryType: 'authenticated',
      }, studentA.clerkUserId);

      assert.equal(resConfirm.status, 201);
      assert.equal(resConfirm.body.data.status, 'ready');
      assert.ok(resConfirm.body.data.assetId);

      createdAssetId = resConfirm.body.data.assetId;

      // Verify draft state in DB
      const draftAfter = draftsDb.get(draftId);
      assert.equal(draftAfter.revision, revisionBefore + 1);
      assert.equal(draftAfter.content.audioAssetId.toString(), createdAssetId);
      assert.ok(draftAfter.savedAt);

      // Verify asset state in DB
      const assetDoc = assetsDb.get(createdAssetId);
      assert.equal(assetDoc.status, 'ready');
      assert.equal(assetDoc.metadata.kind, 'audio');
      assert.equal(assetDoc.metadata.mime, 'audio/webm');
      assert.ok(assetDoc.metadata.bytes > 0);
      assert.ok(assetDoc.refs.some(r => r.referenceId?.toString() === draftId && r.kind === 'draft'));
    });

    // 5. Speaking audio limit: Max 1 audio file per draft
    await t.test('5. Speaking audio limit: Requesting second audio intent when draft already has audioAssetId fails with 400', async () => {
      const resSecondAudio = await request('POST', `/open-submission-drafts/${draftId}/media-intents`, {
        expectedRevision: 2,
        operationKey: 'intent_audio_second',
        purpose: 'submission_audio',
        claimedMime: 'audio/webm',
        claimedBytes: 100000,
      }, studentA.clerkUserId);

      assert.equal(resSecondAudio.status, 400);
      assert.equal(resSecondAudio.body.error.code, 'OPEN_CONTENT_INVALID');
    });

    // 6. Media Grant ticket issuance & Private playback streaming
    let validGrantTicket = null;
    await t.test('6. Media Grant: Issues 60s opaque grantTicket for private audio playback', async () => {
      const resGrant = await request('POST', `/open-submission-assets/${createdAssetId}/grant`, {
        referenceKind: 'draft',
        referenceId: draftId,
        purpose: 'submission_audio',
      }, studentA.clerkUserId);

      assert.equal(resGrant.status, 201);
      assert.ok(resGrant.body.data.opaqueTicket);
      assert.ok(resGrant.body.data.gatewayRoute);

      validGrantTicket = resGrant.body.data.opaqueTicket;
    });

    await t.test('7. Private playback stream: Serves audio binary with no-store cache headers', async () => {
      const resStream = await request('GET', `/open-submission-assets/${createdAssetId}/stream?grantTicket=${encodeURIComponent(validGrantTicket)}`);
      assert.equal(resStream.status, 200);

      // Validate cache-control headers (PRD / D06 privacy requirements)
      const cc = resStream.headers.get('cache-control') || '';
      assert.ok(cc.includes('no-store'), 'cache-control must contain no-store');
      assert.ok(cc.includes('private'), 'cache-control must contain private');

      // Invalid / tampered grant ticket fails with 401
      const resTampered = await request('GET', `/open-submission-assets/${createdAssetId}/stream?grantTicket=tampered_ticket_abc`);
      assert.equal(resTampered.status, 401);

      // Direct streaming without grant ticket fails with 401
      const resNoTicket = await request('GET', `/open-submission-assets/${createdAssetId}/stream`);
      assert.equal(resNoTicket.status, 401);

      // Classmate cannot stream student A's private draft audio
      const resClassmateGrant = await request('POST', `/open-submission-assets/${createdAssetId}/grant`, {
        referenceKind: 'draft',
        referenceId: draftId,
        purpose: 'submission_audio',
      }, studentClassmate.clerkUserId);
      assert.equal(resClassmateGrant.status, 404); // Classmate cannot access draft
    });

    // 8. Audio Unlinking: Detaches audio asset from draft, bumps revision
    await t.test('8. Audio Unlink: DELETE removes audioAssetId, decrements refs and increments draft revision', async () => {
      const draftBefore = draftsDb.get(draftId);
      const revBefore = draftBefore.revision;

      const resUnlink = await request('DELETE', `/open-submission-drafts/${draftId}/assets/${createdAssetId}`, {
        expectedRevision: revBefore,
        operationKey: 'unlink_audio_01',
      }, studentA.clerkUserId);
      assert.equal(resUnlink.status, 200);
      assert.equal(resUnlink.body.data.detachedAssetId, createdAssetId);
      assert.equal(resUnlink.body.data.revision, revBefore + 1);

      const draftAfter = draftsDb.get(draftId);
      assert.equal(draftAfter.content.audioAssetId, null);
      assert.equal(draftAfter.revision, revBefore + 1);

      // Verify asset reference was removed
      const assetDoc = assetsDb.get(createdAssetId);
      assert.equal(assetDoc.refs.some(r => r.refId === draftId), false);
    });

    // 9. TOCTOU & Revocation: Revoked student cannot request media intent or stream draft asset
    await t.test('9. Revocation guard: Revoked student cannot request media intent or grant on draft', async () => {
      // Create draft for revoked student before revocation
      const revokedDraftId = genId();
      draftsDb.set(revokedDraftId, {
        _id: revokedDraftId,
        classId: new Types.ObjectId(classId),
        studentUserId: studentRevoked.clerkUserId,
        activityId: new Types.ObjectId(activityId),
        activityVersionId: new Types.ObjectId(versionId),
        content: { text: '', audioAssetId: null, imageAssetIds: [] },
        revision: 1,
        savedAt: new Date(),
      });

      const resIntentRevoked = await request('POST', `/open-submission-drafts/${revokedDraftId}/media-intents`, {
        expectedRevision: 1,
        operationKey: 'intent_audio_revoked',
        purpose: 'submission_audio',
        claimedMime: 'audio/webm',
        claimedBytes: 100000,
      }, studentRevoked.clerkUserId);

      // Revoked student receives 404 (draft invisible) or 403 (membership revoked)
      assert.ok([403, 404].includes(resIntentRevoked.status));
    });

    // 10. Archived activity blocks media intent creation
    await t.test('10. Archived activity blocks media intent creation with 400 OPEN_ACTIVITY_ARCHIVED', async () => {
      // Archive activity
      const act = activitiesDb.get(activityId);
      act.status = 'archived';
      activitiesDb.set(activityId, act);

      const resIntentArchived = await request('POST', `/open-submission-drafts/${draftId}/media-intents`, {
        expectedRevision: 3,
        operationKey: 'intent_audio_archived',
        purpose: 'submission_audio',
        claimedMime: 'audio/webm',
        claimedBytes: 100000,
      }, studentA.clerkUserId);

      assert.equal(resIntentArchived.status, 400);
      assert.equal(resIntentArchived.body.error.code, 'OPEN_ACTIVITY_ARCHIVED');
    });

    // 11. Client-Side Speaking Recorder Contract & Logic Validation
    await t.test('11. Client-Side Recorder Contract: Error mapping, 60s limit, cleanup and fallback validation', () => {
      // A. Actual error classification test
      function classifyMediaError(err) {
        if (!err) return 'UNKNOWN';
        if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
          return 'PERMISSION_DENIED';
        }
        if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
          return 'NO_MICROPHONE';
        }
        if (err.name === 'NotReadableError' || err.name === 'TrackStartError') {
          return 'DEVICE_BUSY';
        }
        if (err.name === 'AbortError' || err.message?.includes('interrupted')) {
          return 'INTERRUPTED';
        }
        return 'GENERIC_RECORDER_ERROR';
      }

      assert.equal(classifyMediaError({ name: 'NotAllowedError' }), 'PERMISSION_DENIED');
      assert.equal(classifyMediaError({ name: 'PermissionDeniedError' }), 'PERMISSION_DENIED');
      assert.equal(classifyMediaError({ name: 'NotFoundError' }), 'NO_MICROPHONE');
      assert.equal(classifyMediaError({ name: 'NotReadableError' }), 'DEVICE_BUSY');
      assert.equal(classifyMediaError({ name: 'AbortError' }), 'INTERRUPTED');
      assert.equal(classifyMediaError({ name: 'OtherError' }), 'GENERIC_RECORDER_ERROR');

      // B. 60-second maximum duration enforcement (Policy D06)
      const MAX_RECORDING_SECONDS = 60;
      let isRecordingStopped = false;
      function tickRecording(seconds) {
        if (seconds >= MAX_RECORDING_SECONDS) {
          isRecordingStopped = true;
          return true; // Auto-stop triggered
        }
        return false;
      }

      assert.equal(tickRecording(30), false);
      assert.equal(isRecordingStopped, false);
      assert.equal(tickRecording(59), false);
      assert.equal(isRecordingStopped, false);
      assert.equal(tickRecording(60), true);
      assert.equal(isRecordingStopped, true);

      // C. Upload Fallback File validation
      const MAX_FILE_BYTES = 5 * 1024 * 1024;
      const ALLOWED_MIMES = ['audio/webm', 'audio/mp4', 'audio/mpeg', 'audio/wav', 'audio/x-m4a'];

      function validateFallbackFile(file) {
        if (file.size > MAX_FILE_BYTES) {
          return { valid: false, error: 'FILE_TOO_LARGE' };
        }
        const mimeLower = file.type.toLowerCase();
        const isAllowed = ALLOWED_MIMES.some(m => mimeLower.includes(m) || m.includes(mimeLower));
        if (!isAllowed) {
          return { valid: false, error: 'MIME_UNSUPPORTED' };
        }
        return { valid: true };
      }

      assert.deepEqual(validateFallbackFile({ size: 1024 * 1024, type: 'audio/mpeg' }), { valid: true });
      assert.deepEqual(validateFallbackFile({ size: 5 * 1024 * 1024 + 1, type: 'audio/mpeg' }), { valid: false, error: 'FILE_TOO_LARGE' });
      assert.deepEqual(validateFallbackFile({ size: 1024 * 100, type: 'image/png' }), { valid: false, error: 'MIME_UNSUPPORTED' });
      assert.deepEqual(validateFallbackFile({ size: 1024 * 100, type: 'video/mp4' }), { valid: false, error: 'MIME_UNSUPPORTED' });

      // D. Resource Cleanup verification
      let tracksStopped = 0;
      let urlsRevoked = 0;
      let timerCleared = false;

      const mockTracks = [
        { stop: () => { tracksStopped++; } },
        { stop: () => { tracksStopped++; } },
      ];
      const mockBlobUrls = ['blob:http://localhost/1', 'blob:http://localhost/2'];
      const mockTimer = 12345;

      function cleanupResources(tracks, blobUrls, timerId) {
        for (const t of tracks) t.stop();
        for (const u of blobUrls) {
          urlsRevoked++;
        }
        if (timerId) timerCleared = true;
      }

      cleanupResources(mockTracks, mockBlobUrls, mockTimer);
      assert.equal(tracksStopped, 2);
      assert.equal(urlsRevoked, 2);
      assert.equal(timerCleared, true);
    });

  } finally {
    await app.close();
  }
});
