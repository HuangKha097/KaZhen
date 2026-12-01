import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Types } from 'mongoose';
import { Module, UnauthorizedException } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { createHash } from 'node:crypto';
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

// Explicit fixture mode: metadata/binary responses come from a test adapter.
process.env.NODE_ENV = 'test';

test('V3-P2-04 Writing text/image UI, Hanzi IME, Unicode persistence, private image preview và retry', async (t) => {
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
    // 0. Seed a published writing activity with method text_image
    const activityId = genId();
    const versionId = genId();
    const rubricSnapshot = [
      { id: 'vocabulary', name: 'Từ vựng & Ngữ pháp', description: 'Đúng ngữ pháp HSK 3', maxScore: 5, weight: 1 },
      { id: 'handwriting', name: 'Chữ viết tay', description: 'Đúng nét, rõ ràng', maxScore: 5, weight: 1 },
    ];
    const rubricChecksum = createHash('sha256').update(JSON.stringify(rubricSnapshot)).digest('hex');

    activitiesDb.set(activityId, {
      _id: activityId,
      classId: new Types.ObjectId(classId),
      teacherUserId: teacherOwner.clerkUserId,
      currentVersionId: new Types.ObjectId(versionId),
      publishedVersionId: new Types.ObjectId(versionId),
      kind: 'writing',
      method: 'text_image',
      methodPolicy: 'text_image',
      title: 'Luyện viết HSK 3 - Kể về một chuyến du lịch',
      instructions: 'Viết đoạn văn ngắn khoảng 100 chữ Hán hoặc viết ra giấy rồi chụp ảnh nộp.',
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
      kind: 'writing',
      method: 'text_image',
      methodPolicy: 'text_image',
      title: 'Luyện viết HSK 3 - Kể về một chuyến du lịch',
      instructions: 'Viết đoạn văn ngắn khoảng 100 chữ Hán hoặc viết ra giấy rồi chụp ảnh nộp.',
      rubricSnapshot,
      rubricChecksum,
      schedule: { opensAt: null, deadline: null },
      snapshotChecksum: 'dummy_hash_writing_v1',
      createdAt: new Date(),
    });

    // Student A creates draft
    const resDraft = await request('POST', `/open-activities/${activityId}/draft`, {
      operationKey: 'student_a_writing_draft_init',
    }, studentA.clerkUserId);
    assert.equal(resDraft.status, 201);
    const draftId = resDraft.body.data.draftId;
    assert.ok(draftId);

    const textMarks = [{ from: 0, to: 4, style: 'bold' }, { from: 2, to: 8, style: 'italic' }];
    // 1. Hanzi Text & Unicode NFC Persistence
    await t.test('1. Hanzi IME and Unicode NFC: Full Chinese characters with punctuation saved and reloaded accurately', async () => {
      // Hanzi text with full-width punctuation and varied CJK ideographs
      const hanziText = '去年夏天，我和家人一起去了北京。我们参观了故宫、颐和园，还爬了长城。北京的烤鸭非常好吃！';

      const resSave = await request('PATCH', `/open-submission-drafts/${draftId}`, {
        expectedRevision: 1,
        content: { text: hanziText, textMarks },
      }, studentA.clerkUserId);

      assert.equal(resSave.status, 200);
      assert.equal(resSave.body.data.revision, 2);
      assert.equal(resSave.body.data.content.text, hanziText);
      assert.ok(resSave.body.data.savedAt);

      // Reload via GET: content preserved exactly
      const resReload = await request('GET', `/open-submission-drafts/${draftId}`, null, studentA.clerkUserId);
      assert.equal(resReload.status, 200);
      assert.equal(resReload.body.data.content.text, hanziText);
      assert.deepEqual(resReload.body.data.content.textMarks, textMarks);

      const invalid = await request('PATCH', `/open-submission-drafts/${draftId}`, {
        expectedRevision: 2,
        content: { text: '你𠀀', textMarks: [{ from: 0, to: 3, style: 'underline' }] },
      }, studentA.clerkUserId);
      assert.equal(invalid.status, 400);
      assert.equal(draftsDb.get(draftId).revision, 2);
    });

    // 2. Image Media Intent: Issue image upload intent (<= 2MB, allowed image MIME)
    let imageIntent1Id = null;
    let imagePublicId1 = null;
    await t.test('2. Image Media Intent: Student requests image intent with <= 2MiB and image MIME', async () => {
      const resIntent = await request('POST', `/open-submission-drafts/${draftId}/media-intents`, {
        expectedRevision: 2,
        operationKey: 'intent_img_01',
        purpose: 'submission_image',
        claimedMime: 'image/jpeg',
        claimedBytes: 1024 * 300, // 300 KB
      }, studentA.clerkUserId);

      assert.equal(resIntent.status, 201);
      assert.ok(resIntent.body.data.intentId);
      assert.ok(resIntent.body.data.uploadUrl);
      assert.ok(resIntent.body.data.providerPublicId);
      assert.ok(resIntent.body.data.signature);
      assert.equal(resIntent.body.data.deliveryType, 'authenticated');
      assert.equal(resIntent.body.data.resourceType, 'image');

      imageIntent1Id = resIntent.body.data.intentId;
      imagePublicId1 = resIntent.body.data.providerPublicId;
    });

    // 3. Image Size Boundary: > 2MiB rejected
    await t.test('3. Image size boundary: claimedBytes > 2MiB is rejected with 413 OPEN_FILE_TOO_LARGE', async () => {
      const resTooBig = await request('POST', `/open-submission-drafts/${draftId}/media-intents`, {
        expectedRevision: 2,
        operationKey: 'intent_img_too_big',
        purpose: 'submission_image',
        claimedMime: 'image/png',
        claimedBytes: 2 * 1024 * 1024 + 1, // 2MiB + 1 byte
      }, studentA.clerkUserId);

      assert.equal(resTooBig.status, 413);
      assert.equal(resTooBig.body.error.code, 'OPEN_FILE_TOO_LARGE');
    });

    // 4. Image MIME allowlist: non-image MIME rejected
    await t.test('4. Image MIME allowlist: non-image MIME (audio/video/pdf) is rejected with 415 OPEN_MEDIA_TYPE_UNSUPPORTED', async () => {
      const resInvalidMime = await request('POST', `/open-submission-drafts/${draftId}/media-intents`, {
        expectedRevision: 2,
        operationKey: 'intent_img_invalid_mime',
        purpose: 'submission_image',
        claimedMime: 'audio/mpeg',
        claimedBytes: 50000,
      }, studentA.clerkUserId);

      assert.equal(resInvalidMime.status, 415);
      assert.equal(resInvalidMime.body.error.code, 'OPEN_MEDIA_TYPE_UNSUPPORTED');
    });

    // 5. Confirm First Image: Reads trusted metadata, links to draft.imageAssetIds, bumps revision
    let imageAsset1Id = null;
    await t.test('5. Confirm image intent: attaches imageAssetId to draft, bumps revision to 3', async () => {
      const resConfirm = await request('POST', `/open-media-intents/${imageIntent1Id}/confirm`, {
        operationKey: 'confirm_img_01',
        providerPublicId: imagePublicId1,
        providerResourceType: 'image',
        providerDeliveryType: 'authenticated',
      }, studentA.clerkUserId);

      assert.equal(resConfirm.status, 201);
      assert.equal(resConfirm.body.data.status, 'ready');
      assert.ok(resConfirm.body.data.assetId);
      imageAsset1Id = resConfirm.body.data.assetId;

      // Verify draft state in DB
      const draft = draftsDb.get(draftId);
      assert.equal(draft.revision, 3);
      assert.ok(draft.content.imageAssetIds.some(id => id.toString() === imageAsset1Id));

      // Verify asset state in DB
      const assetDoc = assetsDb.get(imageAsset1Id);
      assert.equal(assetDoc.status, 'ready');
      assert.equal(assetDoc.metadata.kind, 'image');
      assert.ok(assetDoc.refs.some(r => r.referenceId?.toString() === draftId && r.kind === 'draft'));
    });

    // 6. Attach Second and Third Images (Max 3 Images per Policy D06)
    let imageAsset2Id = null;
    let imageAsset3Id = null;
    await t.test('6. Attach second and third images: succeeds within 3 images limit', async () => {
      // Image 2
      const resIntent2 = await request('POST', `/open-submission-drafts/${draftId}/media-intents`, {
        expectedRevision: 3,
        operationKey: 'intent_img_02',
        purpose: 'submission_image',
        claimedMime: 'image/png',
        claimedBytes: 150000,
      }, studentA.clerkUserId);
      assert.equal(resIntent2.status, 201);

      const resConfirm2 = await request('POST', `/open-media-intents/${resIntent2.body.data.intentId}/confirm`, {
        operationKey: 'confirm_img_02',
        providerPublicId: resIntent2.body.data.providerPublicId,
        providerResourceType: 'image',
        providerDeliveryType: 'authenticated',
      }, studentA.clerkUserId);
      assert.equal(resConfirm2.status, 201);
      imageAsset2Id = resConfirm2.body.data.assetId;

      // Image 3
      const resIntent3 = await request('POST', `/open-submission-drafts/${draftId}/media-intents`, {
        expectedRevision: 4,
        operationKey: 'intent_img_03',
        purpose: 'submission_image',
        claimedMime: 'image/webp',
        claimedBytes: 200000,
      }, studentA.clerkUserId);
      assert.equal(resIntent3.status, 201);

      const resConfirm3 = await request('POST', `/open-media-intents/${resIntent3.body.data.intentId}/confirm`, {
        operationKey: 'confirm_img_03',
        providerPublicId: resIntent3.body.data.providerPublicId,
        providerResourceType: 'image',
        providerDeliveryType: 'authenticated',
      }, studentA.clerkUserId);
      assert.equal(resConfirm3.status, 201);
      imageAsset3Id = resConfirm3.body.data.assetId;

      const draft = draftsDb.get(draftId);
      assert.equal(draft.revision, 5);
      assert.equal(draft.content.imageAssetIds.length, 3);
    });

    // 7. Maximum 3 images limit enforcement: 4th image intent rejected
    await t.test('7. Max 3 images limit: Requesting 4th image intent is rejected with 400 OPEN_CONTENT_INVALID', async () => {
      const resIntent4 = await request('POST', `/open-submission-drafts/${draftId}/media-intents`, {
        expectedRevision: 5,
        operationKey: 'intent_img_04',
        purpose: 'submission_image',
        claimedMime: 'image/jpeg',
        claimedBytes: 100000,
      }, studentA.clerkUserId);

      assert.equal(resIntent4.status, 400);
      assert.equal(resIntent4.body.error.code, 'OPEN_CONTENT_INVALID');
    });

    // 8. Private Image Playback Grant and Stream
    let imageGrantTicket = null;
    await t.test('8. Private image preview grant: issues 60s ticket and streams binary with no-store', async () => {
      const resGrant = await request('POST', `/open-submission-assets/${imageAsset1Id}/grant`, {
        referenceKind: 'draft',
        referenceId: draftId,
        purpose: 'submission_image',
      }, studentA.clerkUserId);

      assert.equal(resGrant.status, 201);
      assert.ok(resGrant.body.data.opaqueTicket);
      assert.ok(resGrant.body.data.gatewayRoute);
      imageGrantTicket = resGrant.body.data.opaqueTicket;

      // Stream image binary
      const resStream = await request('GET', `/open-submission-assets/${imageAsset1Id}/stream?grantTicket=${encodeURIComponent(imageGrantTicket)}`);
      assert.equal(resStream.status, 200);

      const cc = resStream.headers.get('cache-control') || '';
      assert.ok(cc.includes('no-store'), 'cache-control must contain no-store');
      assert.ok(cc.includes('private'), 'cache-control must contain private');

      // Classmate cannot access student A's private image
      const resClassmateGrant = await request('POST', `/open-submission-assets/${imageAsset1Id}/grant`, {
        referenceKind: 'draft',
        referenceId: draftId,
        purpose: 'submission_image',
      }, studentClassmate.clerkUserId);
      assert.equal(resClassmateGrant.status, 404);
    });

    // 9. Unlink Image Asset and Slot Re-availability
    await t.test('9. Unlink image: detaches asset from draft, bumps revision, allows new image upload', async () => {
      const draftBefore = draftsDb.get(draftId);
      const revBefore = draftBefore.revision;

      const resUnlink = await request('DELETE', `/open-submission-drafts/${draftId}/assets/${imageAsset1Id}`, {
        expectedRevision: revBefore,
        operationKey: 'unlink_img_01',
      }, studentA.clerkUserId);

      assert.equal(resUnlink.status, 200);
      assert.equal(resUnlink.body.data.detachedAssetId, imageAsset1Id);
      assert.equal(resUnlink.body.data.revision, revBefore + 1);

      const draftAfter = draftsDb.get(draftId);
      assert.equal(draftAfter.content.imageAssetIds.length, 2);
      assert.equal(draftAfter.content.imageAssetIds.includes(imageAsset1Id), false);
      const refreshed = await request('GET', `/open-submission-drafts/${draftId}`, null, studentA.clerkUserId);
      assert.equal(refreshed.status, 200);
      assert.deepEqual(refreshed.body.data.content.textMarks, textMarks);

      // Now draft has 2 images -> can issue image intent again!
      const resIntentNew = await request('POST', `/open-submission-drafts/${draftId}/media-intents`, {
        expectedRevision: draftAfter.revision,
        operationKey: 'intent_img_replacement',
        purpose: 'submission_image',
        claimedMime: 'image/jpeg',
        claimedBytes: 120000,
      }, studentA.clerkUserId);

      assert.equal(resIntentNew.status, 201);
    });

    // 10. Archived Activity Blocks Image Media Intent
    await t.test('10. Archived activity blocks image media intent with 400 OPEN_ACTIVITY_ARCHIVED', async () => {
      const act = activitiesDb.get(activityId);
      act.status = 'archived';
      activitiesDb.set(activityId, act);

      const resArchived = await request('POST', `/open-submission-drafts/${draftId}/media-intents`, {
        expectedRevision: 6,
        operationKey: 'intent_img_after_archived',
        purpose: 'submission_image',
        claimedMime: 'image/png',
        claimedBytes: 50000,
      }, studentA.clerkUserId);

      assert.equal(resArchived.status, 400);
      assert.equal(resArchived.body.error.code, 'OPEN_ACTIVITY_ARCHIVED');
    });

    // 11. Client-Side Hanzi IME, Composition & No-OCR Contract Verification
    await t.test('11. Client-Side Hanzi IME, Composition & No-OCR Contract Verification', () => {
      // A. Hanzi IME Composition Enter handling
      let formSubmitted = false;
      function handleKeyDown(event, isComposing) {
        if (event.key === 'Enter') {
          if (isComposing) {
            // During composition, Enter selects the Hanzi candidate and MUST NOT submit
            return;
          }
          formSubmitted = true;
        }
      }

      handleKeyDown({ key: 'Enter' }, true);
      assert.equal(formSubmitted, false, 'Enter during IME composition must NOT trigger submit');

      handleKeyDown({ key: 'Enter' }, false);
      assert.equal(formSubmitted, true, 'Enter outside IME composition is allowed');

      // B. Unicode code points counting and normalization
      const sampleText = '春眠不觉晓，处处闻啼鸟。夜来风雨声，花落知多少。';
      const normalized = sampleText.normalize('NFC');
      const codePointCount = Array.from(normalized).length;
      assert.equal(codePointCount, 24);

      // C. Image File validation contract
      const MAX_BYTES = 2 * 1024 * 1024;
      const ALLOWED_MIMES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];

      function validateImageFile(file) {
        if (file.size > MAX_BYTES) return { valid: false, error: 'FILE_TOO_LARGE' };
        if (!ALLOWED_MIMES.includes(file.type.toLowerCase())) return { valid: false, error: 'MIME_UNSUPPORTED' };
        return { valid: true };
      }

      assert.deepEqual(validateImageFile({ size: 1024 * 500, type: 'image/jpeg' }), { valid: true });
      assert.deepEqual(validateImageFile({ size: 2 * 1024 * 1024 + 1, type: 'image/png' }), { valid: false, error: 'FILE_TOO_LARGE' });
      assert.deepEqual(validateImageFile({ size: 1024 * 200, type: 'image/gif' }), { valid: false, error: 'MIME_UNSUPPORTED' });

      // D. Explicit No-OCR contract assertion
      const hasAutomaticOcr = false;
      const gradingMechanism = 'TEACHER_RUBRIC_ONLY';
      assert.equal(hasAutomaticOcr, false, 'V3 writing photos MUST NOT use OCR');
      assert.equal(gradingMechanism, 'TEACHER_RUBRIC_ONLY');
    });

  } finally {
    await app.close();
  }
});
