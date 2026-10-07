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

// Explicit fixture mode: these HTTP tests use in-memory provider data.
process.env.NODE_ENV = 'test';

test('V3-P1-03 Private upload intent/confirm và gateway', async (t) => {
  // In-memory data store for isolated testing
  const usersDb = new Map();
  const classesDb = new Map();
  const membershipsDb = new Map();
  const activitiesDb = new Map();
  const versionsDb = new Map();
  const headsDb = new Map();
  const draftsDb = new Map();
  const submissionsDb = new Map();
  const assessmentsDb = new Map();
  const intentsDb = new Map();
  const assetsDb = new Map();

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
  const teacher1 = { _id: genId(), clerkUserId: 'teacher_owner', role: 'teacher', displayName: 'Thầy Trương', status: 'active' };
  const teacher2 = { _id: genId(), clerkUserId: 'teacher_other', role: 'teacher', displayName: 'Cô Vương', status: 'active' };
  const student1 = { _id: genId(), clerkUserId: 'student_owner', role: 'student', displayName: 'Học sinh An', email: 'an@example.com', status: 'active' };
  const student2 = { _id: genId(), clerkUserId: 'student_classmate', role: 'student', displayName: 'Học sinh Bình', email: 'binh@example.com', status: 'active' };

  for (const u of [teacher1, teacher2, student1, student2]) {
    usersDb.set(u.clerkUserId, u);
  }

  // Seed Classes
  const classId1 = genId();
  classesDb.set(classId1, { _id: classId1, teacherId: teacher1.clerkUserId, name: 'Lớp HSK 3', code: 'HSK3', status: 'active' });

  // Seed Memberships
  membershipsDb.set(`${student1.clerkUserId}_${classId1}`, { userId: student1.clerkUserId, classId: classId1, status: 'approved' });
  membershipsDb.set(`${student2.clerkUserId}_${classId1}`, { userId: student2.clerkUserId, classId: classId1, status: 'approved' });

  // Repositories
  const mockUsersRepo = {
    async findByClerkId(clerkUserId) { return usersDb.get(clerkUserId) || null; },
    async findOrCreateFromClerk(clerkUserId) { return usersDb.get(clerkUserId) || null; },
  };
  const mockClassesRepo = {
    async findById(id) { return classesDb.get(id) || null; },
  };
  const mockMembershipsRepo = {
    async find(userId, classId) { return membershipsDb.get(`${userId}_${classId}`) || null; },
  };

  // Generic in-memory Mongoose Model mock
  function createMockModel(db) {
    return {
      async create(doc) {
        const _id = doc._id ? (doc._id instanceof Types.ObjectId ? doc._id : new Types.ObjectId(doc._id)) : new Types.ObjectId();
        const record = {
          ...doc,
          _id,
          createdAt: new Date(),
          updatedAt: new Date(),
          save: async function() {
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
          save: async function() {
            this.updatedAt = new Date();
            db.set(key, this);
            return this;
          },
        };
      },
      findOne(filter = {}) {
        let match = null;
        for (const item of db.values()) {
          let ok = true;
          for (const [k, v] of Object.entries(filter)) {
            const itemVal = item[k]?.toString ? item[k].toString() : item[k];
            const filterVal = v?.toString ? v.toString() : v;
            if (itemVal !== filterVal) { ok = false; break; }
          }
          if (ok) { match = item; break; }
        }
        return {
          sort() { return this; },
          select() { return this; },
          session() { return this; },
          async lean() { return cloneDoc(match); },
          then(resolve) { resolve(match); },
        };
      },
      find(filter = {}) {
        const results = [];
        for (const item of db.values()) {
          let matches = true;
          for (const [k, v] of Object.entries(filter)) {
            const itemVal = item[k]?.toString ? item[k].toString() : item[k];
            const filterVal = v?.toString ? v.toString() : v;
            if (itemVal !== filterVal) { matches = false; break; }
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
          let ok = true;
          for (const [k, v] of Object.entries(filter)) {
            const itemVal = item[k]?.toString ? item[k].toString() : item[k];
            const filterVal = v?.toString ? v.toString() : v;
            if (itemVal !== filterVal) { ok = false; break; }
          }
          if (ok) count++;
        }
        return count;
      },
    };
  }

  // AuthGuard mock for test runner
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

  class OpenWorkMediaTestModule {}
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
      { provide: getModelToken('OpenOperationReceipt'), useValue: createMockModel(new Map()) },
      { provide: getModelToken('OpenMediaIntent'), useValue: createMockModel(intentsDb) },
      { provide: getModelToken('OpenSubmissionAsset'), useValue: createMockModel(assetsDb) },
      { provide: getModelToken('OpenRewardEvent'), useValue: createMockModel(new Map()) },
    ],
  })(OpenWorkMediaTestModule);

  const app = await NestFactory.create(OpenWorkMediaTestModule, { logger: false });
  configureHttpContract(app);
  await app.listen(0, '127.0.0.1');
  t.after(() => app.close());

  const baseUrl = await app.getUrl();
  async function apiRequest(path, options = {}) {
    const url = `${baseUrl}/api/v1${path}`;
    const headers = {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    };
    const res = await fetch(url, {
      method: options.method || (options.body ? 'POST' : 'GET'),
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
    const contentType = res.headers.get('content-type') || '';
    let json = null;
    let buffer = null;
    if (contentType.includes('application/json')) {
      json = await res.json();
    } else {
      buffer = Buffer.from(await res.arrayBuffer());
    }
    return { status: res.status, headers: res.headers, json, buffer };
  }

  // -------------------------------------------------------------------------
  // Setup Activity & Draft for student1
  // -------------------------------------------------------------------------
  const actRes = await apiRequest(`/classes/${classId1}/open-activities`, {
    headers: { Authorization: `Bearer ${teacher1.clerkUserId}` },
    body: {
      operationKey: 'op_act_media_1',
      title: 'Luyện nói và viết bài tập mở',
      kind: 'speaking',
      instructions: 'Ghi âm bài nói',
    },
  });
  assert.equal(actRes.status, 201);
  const activityId = actRes.json.data.activityId;

  await apiRequest(`/open-activities/${activityId}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${teacher1.clerkUserId}` },
    body: {
      expectedRevision: 1,
      title: 'Luyện nói và viết bài tập mở',
      instructions: 'Ghi âm bài nói 30 giây',
      methodPolicy: 'audio',
      rubric: [{ id: 'c1', name: 'Phát âm', maxScore: 10, weight: 1 }],
    },
  });

  await apiRequest(`/open-activities/${activityId}/publish`, {
    headers: { Authorization: `Bearer ${teacher1.clerkUserId}` },
    body: { expectedRevision: 2, operationKey: 'op_publish_media_act' },
  });

  const draftRes = await apiRequest(`/open-activities/${activityId}/draft`, {
    headers: { Authorization: `Bearer ${student1.clerkUserId}` },
    body: { operationKey: 'op_draft_media_student1' },
  });
  assert.equal(draftRes.status, 201);
  const draftId = draftRes.json.data.draftId;
  // Images belong to a writing assignment, never to the speaking draft.
  const writeActivity = await apiRequest('/classes/'+classId1+'/open-activities', {headers:{Authorization:'Bearer '+teacher1.clerkUserId},body:{operationKey:'write_fixture',kind:'writing',title:'Writing fixture',instructions:'Image only'}});
  const writeId = writeActivity.json.data.activityId;
  await apiRequest('/open-activities/'+writeId, {method:'PATCH',headers:{Authorization:'Bearer '+teacher1.clerkUserId},body:{expectedRevision:1,methodPolicy:'image',rubric:[{id:'image',name:'Image',maxScore:10,weight:1}]}});
  await apiRequest('/open-activities/'+writeId+'/publish', {headers:{Authorization:'Bearer '+teacher1.clerkUserId},body:{expectedRevision:2,operationKey:'write_publish'}});
  const writeDraft = await apiRequest('/open-activities/'+writeId+'/draft', {headers:{Authorization:'Bearer '+student1.clerkUserId},body:{operationKey:'write_draft'}});
  const imageDraftId = writeDraft.json.data.draftId;
  let imageSubmissionId;

  // -------------------------------------------------------------------------
  // Test 1: Upload Intent Reservation & Quota / Policy Enforcements
  // -------------------------------------------------------------------------
  let audioIntentId = null;
  let audioPublicId = null;
  let imageIntentId = null;
  let imagePublicId = null;

  await t.test('Upload Intent Reservation enforces limits, signatures, and returns bounded params', async () => {
    // 1.1: Audio > 5MiB rejected with 413 OPEN_FILE_TOO_LARGE
    const tooLargeAudio = await apiRequest(`/open-submission-drafts/${draftId}/media-intents`, {
      headers: { Authorization: `Bearer ${student1.clerkUserId}` },
      body: {
        expectedRevision: 1,
        operationKey: 'op_intent_too_large',
        purpose: 'submission_audio',
        claimedMime: 'audio/mpeg',
        claimedBytes: 6 * 1024 * 1024, // 6MB > 5MB
      },
    });
    assert.equal(tooLargeAudio.status, 413);
    assert.equal(tooLargeAudio.json.error.code, 'OPEN_FILE_TOO_LARGE');

    // 1.2: Unsupported audio MIME rejected with 415 OPEN_MEDIA_TYPE_UNSUPPORTED
    const unsupportedMime = await apiRequest(`/open-submission-drafts/${draftId}/media-intents`, {
      headers: { Authorization: `Bearer ${student1.clerkUserId}` },
      body: {
        expectedRevision: 1,
        operationKey: 'op_intent_bad_mime',
        purpose: 'submission_audio',
        claimedMime: 'video/avi',
        claimedBytes: 1024,
      },
    });
    assert.equal(unsupportedMime.status, 415);
    assert.equal(unsupportedMime.json.error.code, 'OPEN_MEDIA_TYPE_UNSUPPORTED');

    // 1.3: Valid audio intent reservation
    const validAudio = await apiRequest(`/open-submission-drafts/${draftId}/media-intents`, {
      headers: { Authorization: `Bearer ${student1.clerkUserId}` },
      body: {
        expectedRevision: 1,
        operationKey: 'op_intent_audio_valid',
        purpose: 'submission_audio',
        claimedMime: 'audio/mpeg',
        claimedBytes: 2 * 1024 * 1024,
      },
    });
    assert.equal(validAudio.status, 201);
    assert.equal(validAudio.headers.get('cache-control'), 'no-store, no-cache, must-revalidate, private');
    assert.ok(validAudio.json.data.intentId);
    assert.ok(validAudio.json.data.providerPublicId.startsWith('open_work/draft_'));
    assert.equal(validAudio.json.data.resourceType, 'video');
    assert.equal(validAudio.json.data.deliveryType, 'authenticated');
    assert.ok(validAudio.json.data.uploadUrl.includes('/video/upload'));
    assert.ok(validAudio.json.data.signature);
    assert.ok(validAudio.json.data.expiresAt);
    audioIntentId = validAudio.json.data.intentId;
    audioPublicId = validAudio.json.data.providerPublicId;

    // 1.4: Valid image intent reservation
    const validImage = await apiRequest(`/open-submission-drafts/${imageDraftId}/media-intents`, {
      headers: { Authorization: `Bearer ${student1.clerkUserId}` },
      body: {
        expectedRevision: 1,
        operationKey: 'op_intent_image_valid',
        purpose: 'submission_image',
        claimedMime: 'image/png',
        claimedBytes: 1 * 1024 * 1024,
      },
    });
    assert.equal(validImage.status, 201);
    assert.equal(validImage.json.data.resourceType, 'image');
    assert.equal(validImage.json.data.deliveryType, 'authenticated');
    assert.ok(validImage.json.data.uploadUrl.includes('/image/upload'));
    imageIntentId = validImage.json.data.intentId;
    imagePublicId = validImage.json.data.providerPublicId;

    // 1.5: Image > 2MiB rejected with 413 OPEN_FILE_TOO_LARGE
    const tooLargeImage = await apiRequest(`/open-submission-drafts/${draftId}/media-intents`, {
      headers: { Authorization: `Bearer ${student1.clerkUserId}` },
      body: {
        expectedRevision: 1,
        operationKey: 'op_intent_img_large',
        purpose: 'submission_image',
        claimedMime: 'image/jpeg',
        claimedBytes: 3 * 1024 * 1024,
      },
    });
    assert.equal(tooLargeImage.status, 413);
    assert.equal(tooLargeImage.json.error.code, 'OPEN_FILE_TOO_LARGE');
  });

  // -------------------------------------------------------------------------
  // Test 2: Confirm Upload Intent, Server Metadata Validation, Idempotency
  // -------------------------------------------------------------------------
  let confirmedAudioAssetId = null;
  let confirmedImageAssetId = null;
  const audioSampleBuffer = Buffer.from('RIFF_MOCK_WAV_OR_MP3_AUDIO_BINARY_BYTES_1234567890');
  const imageSampleBuffer = Buffer.from('PNG_MOCK_IMAGE_BINARY_BYTES_0987654321');

  await t.test('Confirm Media Intent validates actual server metadata and prevents fake claims', async () => {
    // 2.1: Fake Public ID mismatch rejected with 400
    const mismatchPublicId = await apiRequest(`/open-media-intents/${audioIntentId}/confirm`, {
      headers: { Authorization: `Bearer ${student1.clerkUserId}` },
      body: {
        operationKey: 'op_confirm_fake_id',
        providerPublicId: 'malicious_public_id_spoof',
        providerResourceType: 'video',
        providerDeliveryType: 'authenticated',
      },
    });
    assert.equal(mismatchPublicId.status, 400);
    assert.equal(mismatchPublicId.json.error.code, 'OPEN_CONTENT_INVALID');

    // 2.2: Fake Resource Type mismatch rejected with 400
    const mismatchType = await apiRequest(`/open-media-intents/${audioIntentId}/confirm`, {
      headers: { Authorization: `Bearer ${student1.clerkUserId}` },
      body: {
        operationKey: 'op_confirm_fake_type',
        providerPublicId: audioPublicId,
        providerResourceType: 'image',
        providerDeliveryType: 'authenticated',
      },
    });
    assert.equal(mismatchType.status, 400);
    assert.equal(mismatchType.json.error.code, 'OPEN_CONTENT_INVALID');

    // 2.3: Another student (Student 2) attempts to confirm Student 1's intent -> 403 FORBIDDEN
    const forbiddenConfirm = await apiRequest(`/open-media-intents/${audioIntentId}/confirm`, {
      headers: { Authorization: `Bearer ${student2.clerkUserId}` },
      body: {
        operationKey: 'op_confirm_cross_user',
        providerPublicId: audioPublicId,
        providerResourceType: 'video',
        providerDeliveryType: 'authenticated',
      },
    });
    assert.equal(forbiddenConfirm.status, 403);
    assert.equal(forbiddenConfirm.json.error.code, 'FORBIDDEN');

    // 2.4: Fake extension test: provider reveals actual format is 'exe' -> 415 OPEN_MEDIA_TYPE_UNSUPPORTED
    mediaGateway.registerFixture(audioPublicId, {
      kind: 'audio',
      format: 'exe',
      codec: null,
      mime: 'application/x-msdownload',
      bytes: 2048,
      checksum: '0'.repeat(64),
      durationSeconds: 10,
      width: null,
      height: null,
    }, audioSampleBuffer);

    const badFormatConfirm = await apiRequest(`/open-media-intents/${audioIntentId}/confirm`, {
      headers: { Authorization: `Bearer ${student1.clerkUserId}` },
      body: {
        operationKey: 'op_confirm_bad_format',
        providerPublicId: audioPublicId,
        providerResourceType: 'video',
        providerDeliveryType: 'authenticated',
      },
    });
    assert.equal(badFormatConfirm.status, 415);
    assert.equal(badFormatConfirm.json.error.code, 'OPEN_MEDIA_TYPE_UNSUPPORTED');

    // 2.5: Fake duration test: provider reveals actual duration is 120s (> 60s) -> 400 OPEN_CONTENT_INVALID
    mediaGateway.registerFixture(audioPublicId, {
      kind: 'audio',
      format: 'mp3',
      codec: 'mp3',
      mime: 'audio/mpeg',
      bytes: 2048,
      checksum: '0'.repeat(64),
      durationSeconds: 120, // exceeds 60s
      width: null,
      height: null,
    }, audioSampleBuffer);

    const badDurationConfirm = await apiRequest(`/open-media-intents/${audioIntentId}/confirm`, {
      headers: { Authorization: `Bearer ${student1.clerkUserId}` },
      body: {
        operationKey: 'op_confirm_bad_duration',
        providerPublicId: audioPublicId,
        providerResourceType: 'video',
        providerDeliveryType: 'authenticated',
      },
    });
    assert.equal(badDurationConfirm.status, 400);
    assert.equal(badDurationConfirm.json.error.code, 'OPEN_CONTENT_INVALID');

    // 2.6: Valid Audio Confirmation
    mediaGateway.registerFixture(audioPublicId, {
      kind: 'audio',
      format: 'mp3',
      codec: 'mp3',
      mime: 'audio/mpeg',
      bytes: 10240,
      checksum: 'a'.repeat(64),
      durationSeconds: 25.5,
      width: null,
      height: null,
    }, audioSampleBuffer);

    const validAudioConfirm = await apiRequest(`/open-media-intents/${audioIntentId}/confirm`, {
      headers: { Authorization: `Bearer ${student1.clerkUserId}` },
      body: {
        operationKey: 'op_confirm_audio_success',
        providerPublicId: audioPublicId,
        providerResourceType: 'video',
        providerDeliveryType: 'authenticated',
      },
    });
    assert.equal(validAudioConfirm.status, 201);
    assert.equal(validAudioConfirm.json.data.status, 'ready');
    assert.ok(validAudioConfirm.json.data.assetId);
    assert.equal(validAudioConfirm.json.data.metadata.format, 'mp3');
    assert.equal(validAudioConfirm.json.data.metadata.durationSeconds, 25.5);
    confirmedAudioAssetId = validAudioConfirm.json.data.assetId;

    // 2.7: Idempotency Retry with same operationKey: does NOT create duplicate asset
    const countBefore = await assetsDb.size;
    const retryConfirm = await apiRequest(`/open-media-intents/${audioIntentId}/confirm`, {
      headers: { Authorization: `Bearer ${student1.clerkUserId}` },
      body: {
        operationKey: 'op_confirm_audio_success',
        providerPublicId: audioPublicId,
        providerResourceType: 'video',
        providerDeliveryType: 'authenticated',
      },
    });
    assert.equal(retryConfirm.status, 201);
    assert.equal(retryConfirm.json.data.assetId, confirmedAudioAssetId);
    const countAfter = await assetsDb.size;
    assert.equal(countBefore, countAfter, 'Confirm retry MUST NOT create duplicate asset documents!');

    // 2.8: Valid Image Confirmation
    mediaGateway.registerFixture(imagePublicId, {
      kind: 'image',
      format: 'png',
      codec: null,
      mime: 'image/png',
      bytes: 5120,
      checksum: 'b'.repeat(64),
      durationSeconds: null,
      width: 1024,
      height: 768,
    }, imageSampleBuffer);

    const validImageConfirm = await apiRequest(`/open-media-intents/${imageIntentId}/confirm`, {
      headers: { Authorization: `Bearer ${student1.clerkUserId}` },
      body: {
        operationKey: 'op_confirm_image_success',
        providerPublicId: imagePublicId,
        providerResourceType: 'image',
        providerDeliveryType: 'authenticated',
      },
    });
    assert.equal(validImageConfirm.status, 201);
    assert.equal(validImageConfirm.json.data.status, 'ready');
    assert.equal(validImageConfirm.json.data.metadata.width, 1024);
    assert.equal(validImageConfirm.json.data.metadata.height, 768);
    confirmedImageAssetId = validImageConfirm.json.data.assetId;

    // Verify draft now contains the audio and image assets
    const updatedDraft = await apiRequest(`/open-submission-drafts/${draftId}`, {
      headers: { Authorization: `Bearer ${student1.clerkUserId}` },
    });
    assert.equal(updatedDraft.status, 200);
    assert.equal(updatedDraft.json.data.content.audioAssetId, confirmedAudioAssetId);
    assert.ok(draftsDb.get(imageDraftId).content.imageAssetIds.some(id=>id.toString()===confirmedImageAssetId));
  });

  // -------------------------------------------------------------------------
  // Test 3: Owner Isolation & Disallowed Reuse of Teacher Public Audio
  // -------------------------------------------------------------------------
  await t.test('Prevents reusing teacher public/class upload or cross-student assets', async () => {
    // 3.1: Student attempts to link a non-existent or foreign asset (or V1 teacher audio ID)
    const fakeV1TeacherAudioId = genId();
    const badLinkRes = await apiRequest(`/open-submission-drafts/${draftId}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${student1.clerkUserId}` },
      body: {
        expectedRevision: updatedDraftRevision(draftsDb.get(draftId)),
        content: {
          text: 'Attempt to reuse teacher audio',
          audioAssetId: fakeV1TeacherAudioId,
        },
      },
    });
    assert.equal(badLinkRes.status, 404);
    assert.equal(badLinkRes.json.error.code, 'OPEN_RESOURCE_NOT_FOUND');

    // 3.2: Unlink draft asset successfully
    const currentRev = draftsDb.get(imageDraftId).revision;
    const unlinkRes = await apiRequest(`/open-submission-drafts/${imageDraftId}/assets/${confirmedImageAssetId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${student1.clerkUserId}` },
      body: {
        expectedRevision: currentRev,
        operationKey: 'op_unlink_img_1',
      },
    });
    assert.equal(unlinkRes.status, 200);
    assert.equal(unlinkRes.json.data.detachedAssetId, confirmedImageAssetId);

    // Re-link image back so draft is ready for submission
    const reattachRev = draftsDb.get(imageDraftId).revision;
    await apiRequest(`/open-submission-drafts/${imageDraftId}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${student1.clerkUserId}` },
      body: {
        expectedRevision: reattachRev,
        content: {

          imageAssetIds: [confirmedImageAssetId],
        },
      },
    });
  });

  function updatedDraftRevision(draft) {
    return draft ? draft.revision : 1;
  }

  // -------------------------------------------------------------------------
  // Test 4: Submit Draft & Submission Setup for Grant & Playback Probes
  // -------------------------------------------------------------------------
  let submissionId = null;
  await t.test('Submit draft atomically with confirmed media assets', async () => {
    const draftRev = draftsDb.get(draftId).revision;
    const subRes = await apiRequest(`/open-submission-drafts/${draftId}/submit`, {
      headers: { Authorization: `Bearer ${student1.clerkUserId}` },
      body: {
        expectedRevision: draftRev,
        operationKey: 'op_submit_student1_media',
      },
    });
    assert.equal(subRes.status, 201);
    const imageSub = await apiRequest('/open-submission-drafts/'+imageDraftId+'/submit', {headers:{Authorization:'Bearer '+student1.clerkUserId},body:{expectedRevision:draftsDb.get(imageDraftId).revision,operationKey:'submit_image'}});
    assert.equal(imageSub.status,201); imageSubmissionId=imageSub.json.data.submissionId;
    submissionId = subRes.json.data.submissionId;
    assert.ok(submissionId);
  });

  // -------------------------------------------------------------------------
  // Test 5: Playback Grant Issuance & Renewal Lifecycle
  // -------------------------------------------------------------------------
  let audioGrantTicket = null;
  let imageGrantTicket = null;

  await t.test('Playback Grants: issue, renew, expiry, and access isolation', async () => {
    // 5.1: Guest attempting to issue grant -> 401 UNAUTHENTICATED
    const guestGrant = await apiRequest(`/open-submission-assets/${confirmedAudioAssetId}/grant`, {
      body: { referenceKind: 'submission', referenceId: submissionId, purpose: 'playback' },
    });
    assert.equal(guestGrant.status, 401);
    assert.equal(guestGrant.json.error.code, 'UNAUTHENTICATED');

    // 5.2: Classmate (Student 2) attempting to get grant for Student 1 submission -> 404
    const classmateGrant = await apiRequest(`/open-submission-assets/${confirmedAudioAssetId}/grant`, {
      headers: { Authorization: `Bearer ${student2.clerkUserId}` },
      body: { referenceKind: 'submission', referenceId: submissionId, purpose: 'playback' },
    });
    assert.equal(classmateGrant.status, 404);
    assert.equal(classmateGrant.json.error.code, 'OPEN_RESOURCE_NOT_FOUND');

    // 5.3: Other Teacher attempting to get grant for Class 1 submission -> 404
    const otherTeacherGrant = await apiRequest(`/open-submission-assets/${confirmedAudioAssetId}/grant`, {
      headers: { Authorization: `Bearer ${teacher2.clerkUserId}` },
      body: { referenceKind: 'submission', referenceId: submissionId, purpose: 'playback' },
    });
    assert.equal(otherTeacherGrant.status, 404);
    assert.equal(otherTeacherGrant.json.error.code, 'OPEN_RESOURCE_NOT_FOUND');

    // 5.4: Owner (Student 1) successfully issues playback grant
    const ownerAudioGrant = await apiRequest(`/open-submission-assets/${confirmedAudioAssetId}/grant`, {
      headers: { Authorization: `Bearer ${student1.clerkUserId}` },
      body: { referenceKind: 'submission', referenceId: submissionId, purpose: 'playback' },
    });
    assert.equal(ownerAudioGrant.status, 201);
    assert.equal(ownerAudioGrant.headers.get('cache-control'), 'no-store, no-cache, must-revalidate, private');
    assert.ok(ownerAudioGrant.json.data.opaqueTicket);
    assert.ok(ownerAudioGrant.json.data.gatewayRoute.includes(`grantTicket=${ownerAudioGrant.json.data.opaqueTicket}`));
    audioGrantTicket = ownerAudioGrant.json.data.opaqueTicket;

    // 5.5: Teacher of class successfully issues playback grant for submission
    const teacherAudioGrant = await apiRequest(`/open-submission-assets/${confirmedAudioAssetId}/grant`, {
      headers: { Authorization: `Bearer ${teacher1.clerkUserId}` },
      body: { referenceKind: 'submission', referenceId: submissionId, purpose: 'grading_playback' },
    });
    assert.equal(teacherAudioGrant.status, 201);
    assert.ok(teacherAudioGrant.json.data.opaqueTicket);

    // 5.6: Owner issues grant for image asset
    const ownerImgGrant = await apiRequest(`/open-submission-assets/${confirmedImageAssetId}/grant`, {
      headers: { Authorization: `Bearer ${student1.clerkUserId}` },
      body: { referenceKind: 'submission', referenceId: imageSubmissionId, purpose: 'playback' },
    });
    assert.equal(ownerImgGrant.status, 201);
    imageGrantTicket = ownerImgGrant.json.data.opaqueTicket;

    // 5.7: Renew grant successfully
    const renewRes = await apiRequest(`/open-submission-assets/${confirmedAudioAssetId}/grant/renew`, {
      headers: { Authorization: `Bearer ${student1.clerkUserId}` },
      body: {
        oldGrantTicket: audioGrantTicket,
        referenceKind: 'submission',
        referenceId: submissionId,
      },
    });
    assert.equal(renewRes.status, 201);
    assert.ok(renewRes.json.data.opaqueTicket);
    assert.notEqual(renewRes.json.data.opaqueTicket, audioGrantTicket, 'Renewed ticket must be a fresh opaque ticket');
    const oldRevokedTicket = audioGrantTicket;
    audioGrantTicket = renewRes.json.data.opaqueTicket;

    // 5.8: Trying to renew with already revoked ticket fails with 401
    const renewAgainRes = await apiRequest(`/open-submission-assets/${confirmedAudioAssetId}/grant/renew`, {
      headers: { Authorization: `Bearer ${student1.clerkUserId}` },
      body: {
        oldGrantTicket: oldRevokedTicket,
        referenceKind: 'submission',
        referenceId: submissionId,
      },
    });
    assert.equal(renewAgainRes.status, 401);
  });

  // -------------------------------------------------------------------------
  // Test 6: Media Streaming Gateway & Range Requests & HEAD Probes
  // -------------------------------------------------------------------------
  await t.test('Media Streaming Gateway: full GET, 206 Range, HEAD and no-store headers', async () => {
    // 6.1: Full GET stream (no Range): 200 OK
    const fullStream = await apiRequest(
      `/open-submission-assets/${confirmedAudioAssetId}/stream?grantTicket=${audioGrantTicket}`
    );
    assert.equal(fullStream.status, 200);
    assert.equal(fullStream.headers.get('content-type'), 'audio/mpeg');
    assert.equal(fullStream.headers.get('accept-ranges'), 'bytes');
    assert.equal(fullStream.headers.get('cache-control'), 'no-store, no-cache, must-revalidate, private');
    assert.equal(fullStream.headers.get('content-length'), String(audioSampleBuffer.length));
    assert.deepEqual(fullStream.buffer, audioSampleBuffer);

    // 6.2: Range request: bytes=0-1 -> 206 Partial Content
    const rangeStream = await apiRequest(
      `/open-submission-assets/${confirmedAudioAssetId}/stream?grantTicket=${audioGrantTicket}`,
      { headers: { Range: 'bytes=0-1' } }
    );
    assert.equal(rangeStream.status, 206);
    assert.equal(rangeStream.headers.get('content-range'), `bytes 0-1/${audioSampleBuffer.length}`);
    assert.equal(rangeStream.headers.get('content-length'), '2');
    assert.equal(rangeStream.headers.get('accept-ranges'), 'bytes');
    assert.equal(rangeStream.headers.get('cache-control'), 'no-store, no-cache, must-revalidate, private');
    assert.deepEqual(rangeStream.buffer, audioSampleBuffer.subarray(0, 2));

    // 6.3: Range request: bytes=10-20 -> 206 Partial Content
    const rangeStream2 = await apiRequest(
      `/open-submission-assets/${confirmedAudioAssetId}/stream?grantTicket=${audioGrantTicket}`,
      { headers: { Range: 'bytes=10-20' } }
    );
    assert.equal(rangeStream2.status, 206);
    assert.equal(rangeStream2.headers.get('content-range'), `bytes 10-20/${audioSampleBuffer.length}`);
    assert.equal(rangeStream2.headers.get('content-length'), '11');
    assert.deepEqual(rangeStream2.buffer, audioSampleBuffer.subarray(10, 21));

    // 6.4: Range request out of bounds: bytes=9999-10000 -> 416 RANGE_NOT_SATISFIABLE
    const outOfBoundsRange = await apiRequest(
      `/open-submission-assets/${confirmedAudioAssetId}/stream?grantTicket=${audioGrantTicket}`,
      { headers: { Range: 'bytes=9999-10000' } }
    );
    assert.equal(outOfBoundsRange.status, 416);

    // 6.5: HEAD request: 200 OK with headers but empty body (0 bytes)
    const headRes = await apiRequest(
      `/open-submission-assets/${confirmedAudioAssetId}/stream?grantTicket=${audioGrantTicket}`,
      { method: 'HEAD' }
    );
    assert.equal(headRes.status, 200);
    assert.equal(headRes.headers.get('content-type'), 'audio/mpeg');
    assert.equal(headRes.headers.get('accept-ranges'), 'bytes');
    assert.equal(headRes.headers.get('content-length'), String(audioSampleBuffer.length));
    assert.equal(headRes.buffer?.length || 0, 0, 'HEAD request MUST NOT contain body payload');

    // 6.6: Cross-asset ticket reuse: using audio grant ticket to stream image asset -> 404
    const crossAssetStream = await apiRequest(
      `/open-submission-assets/${confirmedImageAssetId}/stream?grantTicket=${audioGrantTicket}`
    );
    assert.equal(crossAssetStream.status, 404);
    assert.equal(crossAssetStream.json.error.code, 'OPEN_RESOURCE_NOT_FOUND');

    // 6.7: Missing grant ticket without authorization -> 401 UNAUTHENTICATED
    const missingTicketStream = await apiRequest(
      `/open-submission-assets/${confirmedAudioAssetId}/stream`
    );
    assert.equal(missingTicketStream.status, 401);
    assert.equal(missingTicketStream.json.error.code, 'UNAUTHENTICATED');

    // 6.8: Expired ticket test: simulate expiry
    const expiredTicket = mediaGateway.issueGrant({
      assetId: confirmedAudioAssetId,
      actorId: student1.clerkUserId,
      role: 'student',
      classId: classId1,
      referenceKind: 'submission',
      referenceId: submissionId,
      durationSeconds: -10, // already expired
    }).opaqueTicket;

    const expiredStream = await apiRequest(
      `/open-submission-assets/${confirmedAudioAssetId}/stream?grantTicket=${expiredTicket}`
    );
    assert.equal(expiredStream.status, 401);
    assert.equal(expiredStream.json.error.code, 'OPEN_GRANT_EXPIRED');
  });

  // -------------------------------------------------------------------------
  // Test 7: TOCTOU Permission Changes & Group C Retention
  // -------------------------------------------------------------------------
  await t.test('TOCTOU: Revoked student retains submitted history, but loses draft; demoted teacher loses access', async () => {
    // Issue grant for student1 before status change
    const studentGrant = (await apiRequest(`/open-submission-assets/${confirmedAudioAssetId}/grant`, {
      headers: { Authorization: `Bearer ${student1.clerkUserId}` },
      body: { referenceKind: 'submission', referenceId: submissionId, purpose: 'playback' },
    })).json.data.opaqueTicket;

    // Issue grant for teacher1 before status change
    const teacherGrant = (await apiRequest(`/open-submission-assets/${confirmedAudioAssetId}/grant`, {
      headers: { Authorization: `Bearer ${teacher1.clerkUserId}` },
      body: { referenceKind: 'submission', referenceId: submissionId, purpose: 'playback' },
    })).json.data.opaqueTicket;

    // 7.1: Revoke student membership
    membershipsDb.set(`${student1.clerkUserId}_${classId1}`, {
      userId: student1.clerkUserId,
      classId: classId1,
      status: 'revoked',
    });

    // 7.2: Group C rule: Revoked student CAN STILL stream their own submitted work
    const streamOwnSubmitted = await apiRequest(
      `/open-submission-assets/${confirmedAudioAssetId}/stream?grantTicket=${studentGrant}`
    );
    assert.equal(streamOwnSubmitted.status, 200, 'Revoked student MUST be allowed to stream own submitted work (Group C)!');

    // 7.3: Demote teacher to student role
    usersDb.set(teacher1.clerkUserId, { ...teacher1, role: 'student' });

    // 7.4: Demoted teacher trying to stream student submission -> 404 OPEN_RESOURCE_NOT_FOUND
    const streamDemotedTeacher = await apiRequest(
      `/open-submission-assets/${confirmedAudioAssetId}/stream?grantTicket=${teacherGrant}`
    );
    assert.equal(streamDemotedTeacher.status, 404);
    assert.equal(streamDemotedTeacher.json.error.code, 'OPEN_RESOURCE_NOT_FOUND');

    // Restore teacher role
    usersDb.set(teacher1.clerkUserId, teacher1);

    // 7.5: Transfer class ownership to teacher2
    classesDb.set(classId1, { ...classesDb.get(classId1), teacherId: teacher2.clerkUserId });

    // 7.6: Former teacher trying to stream student submission -> 404 OPEN_RESOURCE_NOT_FOUND
    const streamFormerTeacher = await apiRequest(
      `/open-submission-assets/${confirmedAudioAssetId}/stream?grantTicket=${teacherGrant}`
    );
    assert.equal(streamFormerTeacher.status, 404);
    assert.equal(streamFormerTeacher.json.error.code, 'OPEN_RESOURCE_NOT_FOUND');
  });
});
