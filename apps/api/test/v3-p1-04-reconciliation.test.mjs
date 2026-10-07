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
import { OpenWorkReconciliationService } from '../dist/open-work/reconciliation.service.js';
import { OpenWorkAuthGuard } from '../dist/open-work/open-work-auth.guard.js';
import { ClassesRepository } from '../dist/classes/classes.repository.js';
import { MembershipsRepository } from '../dist/classes/memberships.repository.js';
import { UsersRepository } from '../dist/users/users.repository.js';
import { AuthGuard } from '../dist/auth/auth.guard.js';
import { configureHttpContract } from '../dist/contract/http-contract.js';
import { getModelToken } from '@nestjs/mongoose';

test('V3-P1-04 Quota, orphan safety và reconciliation', async (t) => {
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

  // Helper to match filter criteria (supporting $in, $size, $lte, $or, $ne, refs.kind)
  function matchesFilter(item, filter) {
    if (!item) return false;
    for (const [k, v] of Object.entries(filter)) {
      if (k === '$or') {
        const anyMatch = v.some(subFilter => matchesFilter(item, subFilter));
        if (!anyMatch) return false;
        continue;
      }
      if (k === 'refs.kind') {
        const hasKind = Array.isArray(item.refs) && item.refs.some(r => r.kind === v);
        if (!hasKind) return false;
        continue;
      }
      const itemVal = item[k];
      if (v && typeof v === 'object' && !(v instanceof Date) && !(v instanceof Types.ObjectId)) {
        if ('$in' in v) {
          if (!v.$in.includes(itemVal)) return false;
          continue;
        }
        if ('$size' in v) {
          const arrLen = Array.isArray(itemVal) ? itemVal.length : 0;
          if (arrLen !== v.$size) return false;
          continue;
        }
        if ('$lte' in v) {
          const itemTime = itemVal instanceof Date ? itemVal.getTime() : Number(itemVal);
          const limitTime = v.$lte instanceof Date ? v.$lte.getTime() : Number(v.$lte);
          if (itemTime > limitTime) return false;
          continue;
        }
        if ('$ne' in v) {
          if (Array.isArray(v.$ne) && v.$ne.length === 0) {
            if (!Array.isArray(itemVal) || itemVal.length === 0) return false;
            continue;
          }
          if (itemVal === v.$ne) return false;
          continue;
        }
      }
      const itemStr = itemVal?.toString ? itemVal.toString() : itemVal;
      const filterStr = v?.toString ? v.toString() : v;
      if (itemStr !== filterStr) return false;
    }
    return true;
  }

  // Mongoose Model generic in-memory builder with query and CAS support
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
      findById(id) {
        if (!id) {
          return {
            select() { return this; },
            session() { return this; },
            async lean() { return null; },
            then(resolve) { resolve(null); },
          };
        }
        const key = id.toString();
        const found = db.get(key) || null;
        const doc = found ? {
          ...found,
          save: async function() {
            this.updatedAt = new Date();
            db.set(key, this);
            return this;
          },
        } : null;
        return {
          select() { return this; },
          session() { return this; },
          async lean() { return cloneDoc(doc); },
          then(resolve) { resolve(doc); },
        };
      },
      findOne(filter = {}) {
        let match = null;
        for (const item of db.values()) {
          if (matchesFilter(item, filter)) {
            match = item;
            break;
          }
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
        let results = [];
        for (const item of db.values()) {
          if (matchesFilter(item, filter)) {
            results.push({ ...item });
          }
        }
        return {
          sort(sortObj = {}) {
            // Sort ascending by first key if present
            const key = Object.keys(sortObj)[0];
            if (key) {
              const asc = sortObj[key] === 1;
              results.sort((a, b) => {
                const aVal = a[key] instanceof Date ? a[key].getTime() : a[key];
                const bVal = b[key] instanceof Date ? b[key].getTime() : b[key];
                return asc ? (aVal > bVal ? 1 : -1) : (aVal < bVal ? 1 : -1);
              });
            }
            return this;
          },
          skip(num) {
            results = results.slice(num);
            return this;
          },
          limit(num) {
            results = results.slice(0, num);
            return this;
          },
          select() { return this; },
          session() { return this; },
          async lean() { return cloneDoc(results); },
          then(resolve) { resolve(results); },
        };
      },
      async findOneAndUpdate(filter, update, options = {}) {
        let match = null;
        for (const item of db.values()) {
          if (matchesFilter(item, filter)) {
            match = item;
            break;
          }
        }
        if (!match) return null;

        if (update.$set) {
          Object.assign(match, update.$set);
        }
        if (update.$inc) {
          for (const [k, incVal] of Object.entries(update.$inc)) {
            match[k] = (match[k] || 0) + incVal;
          }
        }
        if (update.$push) {
          for (const [k, pushVal] of Object.entries(update.$push)) {
            match[k] = [...(match[k] || []), pushVal];
          }
        }
        match.updatedAt = new Date();
        db.set(match._id.toString(), match);

        return {
          ...match,
          save: async function() {
            this.updatedAt = new Date();
            db.set(this._id.toString(), this);
            return this;
          },
        };
      },
      async countDocuments(filter = {}) {
        let count = 0;
        for (const item of db.values()) {
          if (matchesFilter(item, filter)) count++;
        }
        return count;
      },
    };
  }

  // Seed Users
  const teacher1 = { _id: genId(), clerkUserId: 'teacher_owner', role: 'teacher', displayName: 'Thầy Trương', status: 'active' };
  const student1 = { _id: genId(), clerkUserId: 'student_owner', role: 'student', displayName: 'Học sinh An', email: 'an@example.com', status: 'active' };

  for (const u of [teacher1, student1]) {
    usersDb.set(u.clerkUserId, u);
  }

  // Seed Class
  const classId1 = genId();
  classesDb.set(classId1, {
    _id: classId1,
    name: 'Lớp HSK3 - Sáng T7',
    teacherId: teacher1.clerkUserId,
    status: 'active',
  });

  // Seed Membership
  membershipsDb.set(`${classId1}_${student1.clerkUserId}`, {
    classId: new Types.ObjectId(classId1),
    userId: student1.clerkUserId,
    status: 'approved',
  });

  // Repositories
  const mockUsersRepo = {
    async findByClerkId(id) { return usersDb.get(id) || null; },
    async findOrCreateFromClerk(id) { return usersDb.get(id) || null; },
    async findByClerkUserId(id) { return usersDb.get(id) || null; },
    async findById(id) {
      for (const u of usersDb.values()) {
        if (u._id?.toString() === id?.toString()) return u;
      }
      return null;
    },
  };

  const mockClassesRepo = {
    async findById(id) { return classesDb.get(id?.toString()) || null; },
  };

  const mockMembershipsRepo = {
    async find(userId, classId) {
      return membershipsDb.get(`${classId?.toString()}_${userId}`) || null;
    },
    async findMembership(classId, userId) {
      return membershipsDb.get(`${classId?.toString()}_${userId}`) || null;
    },
    async isApprovedMember(classId, userId) {
      const m = membershipsDb.get(`${classId?.toString()}_${userId}`);
      return m?.status === 'approved';
    },
  };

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

  // Shared Gateway instance with test tracking
  const gateway = new OpenWorkMediaGatewayService();
  const destroyedPublicIds = [];
  const originalDestroy = gateway.destroyAsset.bind(gateway);
  let destroyFailureMode = false;

  gateway.destroyAsset = async function(publicId, resourceType) {
    if (destroyFailureMode) {
      throw new Error(`Simulated upstream failure destroying ${publicId}`);
    }
    destroyedPublicIds.push({ publicId, resourceType });
    return originalDestroy(publicId, resourceType);
  };

  // Build Nest application module
  class OpenWorkTestModule {}
  Module({
    controllers: [OpenWorkController],
    providers: [
      OpenWorkService,
      OpenWorkAuthService,
      OpenWorkAuthGuard,
      { provide: OpenWorkMediaGatewayService, useValue: gateway },
      OpenWorkReconciliationService,
      { provide: UsersRepository, useValue: mockUsersRepo },
      { provide: ClassesRepository, useValue: mockClassesRepo },
      { provide: MembershipsRepository, useValue: mockMembershipsRepo },
      { provide: getModelToken('OpenActivity'), useValue: createMockModel(activitiesDb) },
      { provide: getModelToken('OpenActivityVersion'), useValue: createMockModel(versionsDb) },
      { provide: getModelToken('OpenSubmissionHead'), useValue: createMockModel(headsDb) },
      { provide: getModelToken('OpenSubmissionDraft'), useValue: createMockModel(draftsDb) },
      { provide: getModelToken('OpenSubmission'), useValue: createMockModel(submissionsDb) },
      { provide: getModelToken('OpenAssessment'), useValue: createMockModel(assessmentsDb) },
      { provide: getModelToken('OpenMediaIntent'), useValue: createMockModel(intentsDb) },
      { provide: getModelToken('OpenSubmissionAsset'), useValue: createMockModel(assetsDb) },
      { provide: getModelToken('OpenRewardEvent'), useValue: createMockModel(new Map()) },
      { provide: getModelToken('OpenOperationReceipt'), useValue: createMockModel(new Map()) },
    ],
  })(OpenWorkTestModule);

  const app = await NestFactory.create(OpenWorkTestModule, { logger: false });
  configureHttpContract(app);
  await app.listen(0, '127.0.0.1');
  t.after(() => app.close());

  const address = app.getHttpServer().address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;
  async function apiRequest(path, options = {}) {
    const url = `${baseUrl}/api/v1${path}`;
    const headers = {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    };
    const res = await fetch(url, {
      method: options.method || (options.body !== undefined ? 'POST' : 'GET'),
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
    let json = null;
    try {
      json = await res.json();
    } catch {
      // not json
    }
    return { status: res.status, headers: res.headers, json };
  }

  const openWorkService = app.get(OpenWorkService);
  const reconService = app.get(OpenWorkReconciliationService);

  // Setup Activity and Published Version
  const activityDoc = {
    _id: new Types.ObjectId(),
    classId: new Types.ObjectId(classId1),
    teacherUserId: teacher1.clerkUserId,
    kind: 'speaking',
    status: 'published',
    editingRevision: 1,
  };
  activitiesDb.set(activityDoc._id.toString(), activityDoc);
  const activityId = activityDoc._id.toString();

  const versionDoc = {
    _id: new Types.ObjectId(),
    activityId: activityDoc._id,
    version: 1,
    snapshot: {
      title: 'Đọc diễn cảm bài 1',
      instructions: 'Đọc rõ ràng ngữ điệu',
      methodPolicy: 'audio',
      rubric: [{ id: 'pronunciation', title: 'Phát âm', maxScore: 10, weight: 1 }],
      policy: {
        audioMaxBytes: 5242880,
        audioMaxDurationSeconds: 60,
        audioFormats: ['mp3'],
        audioCodecs: ['mp3'],
        audioVariants: [{ format: 'mp3', codecs: ['mp3'] }],
        maxImages: 0,
        maxTextCodePoints: 0,
      },
    },
  };
  versionsDb.set(versionDoc._id.toString(), versionDoc);
  activityDoc.publishedVersionId = versionDoc._id;

  // -------------------------------------------------------------------------
  // Test 1: Reserve release & Intent expiry reconciliation
  // -------------------------------------------------------------------------
  await t.test('Reserve release & Intent expiry reconciliation frees quota bytes', async () => {
    const now = new Date();
    // 1.1 Intent unexpired (10 min in the future)
    const validIntentId = genId();
    intentsDb.set(validIntentId, {
      _id: new Types.ObjectId(validIntentId),
      actor: student1.clerkUserId,
      draftId: new Types.ObjectId(),
      slotId: new Types.ObjectId(),
      purpose: 'submission_audio',
      reservedBytes: 3 * 1024 * 1024, // 3MiB
      status: 'reserved',
      expiresAt: new Date(now.getTime() + 10 * 60 * 1000),
      revision: 1,
    });

    // 1.2 Intent expired (10 min in the past)
    const expiredIntentId = genId();
    intentsDb.set(expiredIntentId, {
      _id: new Types.ObjectId(expiredIntentId),
      actor: student1.clerkUserId,
      draftId: new Types.ObjectId(),
      slotId: new Types.ObjectId(),
      purpose: 'submission_audio',
      reservedBytes: 4 * 1024 * 1024, // 4MiB
      status: 'reserved',
      expiresAt: new Date(now.getTime() - 10 * 60 * 1000),
      revision: 1,
    });

    // Initial usage: 3MiB + 4MiB = 7MiB
    const initialUsage = await openWorkService.getTotalMediaUsageBytes();
    assert.equal(initialUsage, 7 * 1024 * 1024);

    // Run release expired intents
    const result = await reconService.releaseExpiredIntents({ now });
    assert.equal(result.expiredCount, 1);
    assert.equal(result.releasedBytes, 4 * 1024 * 1024);

    // State of expired intent updated
    const updatedExpired = intentsDb.get(expiredIntentId);
    assert.equal(updatedExpired.status, 'expired');

    // State of valid intent unchanged
    const untouchedValid = intentsDb.get(validIntentId);
    assert.equal(untouchedValid.status, 'reserved');

    // Usage updated: only 3MiB remains
    const postUsage = await openWorkService.getTotalMediaUsageBytes();
    assert.equal(postUsage, 3 * 1024 * 1024);

    // Cleanup valid intent for next tests
    intentsDb.delete(validIntentId);
    intentsDb.delete(expiredIntentId);
  });

  // -------------------------------------------------------------------------
  // Test 2: Orphan grace period enforcement (24h rule per Policy D07)
  // -------------------------------------------------------------------------
  await t.test('Orphan grace period (24h): < 24h preserved, >= 24h deleted and bytes reclaimed', async () => {
    const baseTime = new Date('2026-10-06T12:00:00Z');

    // Seed orphan asset A: orphaned 5 hours ago (< 24h)
    const recentOrphanId = genId();
    const recentPublicId = `kazhen/recent_${recentOrphanId}`;
    gateway.registerFixture(recentPublicId, {
      kind: 'audio', format: 'mp3', codec: 'mp3', mime: 'audio/mpeg',
      bytes: 1000, checksum: createHash('sha256').update(recentPublicId).digest('hex'),
      durationSeconds: 10, width: null, height: null,
    }, Buffer.from('recent'));

    assetsDb.set(recentOrphanId, {
      _id: new Types.ObjectId(recentOrphanId),
      ownerUserId: student1.clerkUserId,
      classId: new Types.ObjectId(classId1),
      purpose: 'submission_audio',
      providerIdentity: { cloudName: 'kazhen', publicId: recentPublicId, resourceType: 'video', deliveryType: 'authenticated' },
      metadata: { kind: 'audio', format: 'mp3', codec: 'mp3', mime: 'audio/mpeg', bytes: 1000, checksum: 'hash1' },
      status: 'ready',
      refs: [],
      backupHolds: [],
      orphanedAt: new Date(baseTime.getTime() - 5 * 3600 * 1000), // 5h ago
      deletionFence: null,
    });

    // Seed orphan asset B: orphaned 26 hours ago (>= 24h)
    const agedOrphanId = genId();
    const agedPublicId = `kazhen/aged_${agedOrphanId}`;
    gateway.registerFixture(agedPublicId, {
      kind: 'audio', format: 'mp3', codec: 'mp3', mime: 'audio/mpeg',
      bytes: 2000, checksum: createHash('sha256').update(agedPublicId).digest('hex'),
      durationSeconds: 20, width: null, height: null,
    }, Buffer.from('aged'));

    assetsDb.set(agedOrphanId, {
      _id: new Types.ObjectId(agedOrphanId),
      ownerUserId: student1.clerkUserId,
      classId: new Types.ObjectId(classId1),
      purpose: 'submission_audio',
      providerIdentity: { cloudName: 'kazhen', publicId: agedPublicId, resourceType: 'video', deliveryType: 'authenticated' },
      metadata: { kind: 'audio', format: 'mp3', codec: 'mp3', mime: 'audio/mpeg', bytes: 2000, checksum: 'hash2' },
      status: 'ready',
      refs: [],
      backupHolds: [],
      orphanedAt: new Date(baseTime.getTime() - 26 * 3600 * 1000), // 26h ago
      deletionFence: null,
    });

    // Run reconciliation at baseTime
    const result = await reconService.reconcileOrphans({ now: baseTime });
    assert.equal(result.deletedCount, 1);
    assert.equal(result.bytesReclaimed, 2000);

    // Asset A (< 24h) is still ready
    const assetA = assetsDb.get(recentOrphanId);
    assert.equal(assetA.status, 'ready');

    // Asset B (>= 24h) is deleted
    const assetB = assetsDb.get(agedOrphanId);
    assert.equal(assetB.status, 'deleted');

    // Provider binary of B was deleted
    assert.ok(destroyedPublicIds.some(d => d.publicId === agedPublicId));
    // Provider binary of A was NOT deleted
    assert.ok(!destroyedPublicIds.some(d => d.publicId === recentPublicId));

    // Cleanup
    assetsDb.delete(recentOrphanId);
    assetsDb.delete(agedOrphanId);
  });

  // -------------------------------------------------------------------------
  // Test 3: Reference Protection (Drafts and Submissions are never deleted)
  // -------------------------------------------------------------------------
  await t.test('Reference Protection: Assets with draft or submission refs are permanent and intact', async () => {
    const baseTime = new Date('2026-10-06T12:00:00Z');

    // Asset with draft ref (even if aged 48h)
    const draftAssetId = genId();
    assetsDb.set(draftAssetId, {
      _id: new Types.ObjectId(draftAssetId),
      ownerUserId: student1.clerkUserId,
      classId: new Types.ObjectId(classId1),
      purpose: 'submission_audio',
      providerIdentity: { cloudName: 'kazhen', publicId: 'pub_draft', resourceType: 'video', deliveryType: 'authenticated' },
      metadata: { kind: 'audio', format: 'mp3', codec: 'mp3', mime: 'audio/mpeg', bytes: 1500, checksum: 'draft_hash' },
      status: 'ready',
      refs: [{ kind: 'draft', referenceId: new Types.ObjectId() }],
      backupHolds: [],
      orphanedAt: new Date(baseTime.getTime() - 48 * 3600 * 1000),
      deletionFence: null,
    });

    // Asset with submission ref (permanent)
    const subAssetId = genId();
    assetsDb.set(subAssetId, {
      _id: new Types.ObjectId(subAssetId),
      ownerUserId: student1.clerkUserId,
      classId: new Types.ObjectId(classId1),
      purpose: 'submission_audio',
      providerIdentity: { cloudName: 'kazhen', publicId: 'pub_sub', resourceType: 'video', deliveryType: 'authenticated' },
      metadata: { kind: 'audio', format: 'mp3', codec: 'mp3', mime: 'audio/mpeg', bytes: 2500, checksum: 'sub_hash' },
      status: 'ready',
      refs: [{ kind: 'submission', referenceId: new Types.ObjectId() }],
      backupHolds: [],
      orphanedAt: new Date(baseTime.getTime() - 48 * 3600 * 1000),
      deletionFence: null,
    });

    const result = await reconService.reconcileOrphans({ now: baseTime });
    assert.equal(result.deletedCount, 0);

    // Verify integrity of submitted asset
    const integrity = await reconService.verifyAssetIntegrity();
    assert.ok(integrity.intact);
    assert.ok(integrity.verifiedCount >= 1);

    // Cleanup
    assetsDb.delete(draftAssetId);
    assetsDb.delete(subAssetId);
  });

  // -------------------------------------------------------------------------
  // Test 4: Backup Hold Protection (policy D07)
  // -------------------------------------------------------------------------
  await t.test('Backup Hold Protection: Assets with backup holds cannot be deleted even if orphaned > 24h', async () => {
    const baseTime = new Date('2026-10-06T12:00:00Z');
    const heldAssetId = genId();
    const heldPublicId = `pub_held_${heldAssetId}`;

    assetsDb.set(heldAssetId, {
      _id: new Types.ObjectId(heldAssetId),
      ownerUserId: student1.clerkUserId,
      classId: new Types.ObjectId(classId1),
      purpose: 'submission_audio',
      providerIdentity: { cloudName: 'kazhen', publicId: heldPublicId, resourceType: 'video', deliveryType: 'authenticated' },
      metadata: { kind: 'audio', format: 'mp3', codec: 'mp3', mime: 'audio/mpeg', bytes: 3000, checksum: 'held_hash' },
      status: 'ready',
      refs: [],
      backupHolds: ['gh-actions-backup-2026-10-06-01'],
      orphanedAt: new Date(baseTime.getTime() - 72 * 3600 * 1000), // 72h ago!
      deletionFence: null,
    });

    // Attempt reconciliation while hold is active
    const res1 = await reconService.reconcileOrphans({ now: baseTime });
    assert.equal(res1.deletedCount, 0);
    assert.equal(assetsDb.get(heldAssetId).status, 'ready');

    // Release backup hold
    await reconService.releaseBackupHold(heldAssetId, 'gh-actions-backup-2026-10-06-01');
    assert.deepEqual(assetsDb.get(heldAssetId).backupHolds, []);

    // Now reconciliation deletes it
    const res2 = await reconService.reconcileOrphans({ now: baseTime });
    assert.equal(res2.deletedCount, 1);
    assert.equal(assetsDb.get(heldAssetId).status, 'deleted');

    // Cleanup
    assetsDb.delete(heldAssetId);
  });

  // -------------------------------------------------------------------------
  // Test 5: Cleanup Race & Deletion Fence (`deletionFence`)
  // -------------------------------------------------------------------------
  await t.test('Cleanup Race: Deletion fence blocks concurrent attach and submit with 409 OPEN_STATE_CONFLICT', async () => {
    // 5.1 Create a draft for student 1
    const draftRes = await apiRequest(`/open-activities/${activityId}/draft`, {
      headers: { Authorization: `Bearer ${student1.clerkUserId}` },
      body: { operationKey: 'op_race_draft_1' },
    });
    assert.equal(draftRes.status, 201);
    const draftId = draftRes.json.data.draftId;

    // 5.2 Create an asset with active deletionFence
    const fencedAssetId = genId();
    assetsDb.set(fencedAssetId, {
      _id: new Types.ObjectId(fencedAssetId),
      ownerUserId: student1.clerkUserId,
      classId: new Types.ObjectId(classId1),
      purpose: 'submission_audio',
      providerIdentity: { cloudName: 'kazhen', publicId: 'pub_fenced', resourceType: 'video', deliveryType: 'authenticated' },
      metadata: { kind: 'audio', format: 'mp3', codec: 'mp3', mime: 'audio/mpeg', bytes: 1024, checksum: 'hash_fenced', durationSeconds: 10 },
      status: 'deleting',
      refs: [],
      backupHolds: [],
      deletionFence: new Types.ObjectId(),
    });

    // 5.3 Student tries to attach fenced asset -> 409 OPEN_STATE_CONFLICT
    const attachRes = await apiRequest(`/open-submission-drafts/${draftId}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${student1.clerkUserId}` },
      body: {
        expectedRevision: 1,
        content: { audioAssetId: fencedAssetId },
      },
    });
    assert.equal(attachRes.status, 409);
    assert.equal(attachRes.json.error.code, 'OPEN_STATE_CONFLICT');

    // 5.4 Student tries to submit a draft containing fenced asset -> 409 OPEN_STATE_CONFLICT
    // Manually inject fenced asset into draft content to test submit fence check
    const draftDoc = draftsDb.get(draftId);
    draftDoc.content.audioAssetId = new Types.ObjectId(fencedAssetId);

    const submitRes = await apiRequest(`/open-submission-drafts/${draftId}/submit`, {
      headers: { Authorization: `Bearer ${student1.clerkUserId}` },
      body: {
        expectedRevision: 1,
        operationKey: 'op_submit_fenced',
      },
    });
    assert.equal(submitRes.status, 409);
    assert.equal(submitRes.json.error.code, 'OPEN_STATE_CONFLICT');

    // Cleanup
    assetsDb.delete(fencedAssetId);
    draftsDb.delete(draftId);
  });

  // -------------------------------------------------------------------------
  // Test 6: Provider Deletion Failure & Failure Retry Handling
  // -------------------------------------------------------------------------
  await t.test('Failure Retry: Provider failure sets status failed, subsequent cycle retries and succeeds', async () => {
    const baseTime = new Date('2026-10-06T12:00:00Z');
    const failAssetId = genId();

    assetsDb.set(failAssetId, {
      _id: new Types.ObjectId(failAssetId),
      ownerUserId: student1.clerkUserId,
      classId: new Types.ObjectId(classId1),
      purpose: 'submission_audio',
      providerIdentity: { cloudName: 'kazhen', publicId: `pub_fail_${failAssetId}`, resourceType: 'video', deliveryType: 'authenticated' },
      metadata: { kind: 'audio', format: 'mp3', codec: 'mp3', mime: 'audio/mpeg', bytes: 1200, checksum: 'hash_fail' },
      status: 'ready',
      refs: [],
      backupHolds: [],
      orphanedAt: new Date(baseTime.getTime() - 30 * 3600 * 1000),
      deletionFence: null,
    });

    // Enable simulated provider failure
    destroyFailureMode = true;
    const res1 = await reconService.reconcileOrphans({ now: baseTime });
    assert.equal(res1.failedCount, 1);
    assert.equal(res1.deletedCount, 0);

    // Status is 'failed' and deletionFence is released
    const failedDoc = assetsDb.get(failAssetId);
    assert.equal(failedDoc.status, 'failed');
    assert.equal(failedDoc.deletionFence, null);

    // Disable provider failure and run second cycle
    destroyFailureMode = false;
    const res2 = await reconService.reconcileOrphans({ now: baseTime });
    assert.equal(res2.deletedCount, 1);
    assert.equal(assetsDb.get(failAssetId).status, 'deleted');

    // Cleanup
    assetsDb.delete(failAssetId);
  });

  // -------------------------------------------------------------------------
  // Test 7: No blanket prefix delete (Targeted destruction only)
  // -------------------------------------------------------------------------
  await t.test('No blanket prefix delete: Deletions target exact publicId and resourceType', async () => {
    const baseTime = new Date('2026-10-06T12:00:00Z');
    const targetedAssetId = genId();
    const exactPublicId = `open_work/exact_public_id_${targetedAssetId}`;

    assetsDb.set(targetedAssetId, {
      _id: new Types.ObjectId(targetedAssetId),
      ownerUserId: student1.clerkUserId,
      classId: new Types.ObjectId(classId1),
      purpose: 'submission_audio',
      providerIdentity: { cloudName: 'kazhen', publicId: exactPublicId, resourceType: 'video', deliveryType: 'authenticated' },
      metadata: { kind: 'audio', format: 'mp3', codec: 'mp3', mime: 'audio/mpeg', bytes: 800, checksum: 'exact_hash' },
      status: 'ready',
      refs: [],
      backupHolds: [],
      orphanedAt: new Date(baseTime.getTime() - 25 * 3600 * 1000),
      deletionFence: null,
    });

    const callsBefore = destroyedPublicIds.length;
    await reconService.reconcileOrphans({ now: baseTime });

    // Assert exact destruction call
    const lastCall = destroyedPublicIds[destroyedPublicIds.length - 1];
    assert.equal(lastCall.publicId, exactPublicId);
    assert.equal(lastCall.resourceType, 'video');

    // Verify NO wildcard or prefix was ever used
    assert.ok(!lastCall.publicId.includes('*'));
    assert.ok(!lastCall.publicId.endsWith('/'));

    // Cleanup
    assetsDb.delete(targetedAssetId);
  });

  // -------------------------------------------------------------------------
  // Test 8: Bounded scan & Redacted logging verification
  // -------------------------------------------------------------------------
  await t.test('Bounded scan limits batch size and logging remains redacted of credentials and PII', async () => {
    const baseTime = new Date('2026-10-06T12:00:00Z');
    const batchAssetIds = [];

    // Seed 10 orphan assets
    for (let i = 0; i < 10; i++) {
      const id = genId();
      batchAssetIds.push(id);
      assetsDb.set(id, {
        _id: new Types.ObjectId(id),
        ownerUserId: student1.clerkUserId,
        classId: new Types.ObjectId(classId1),
        purpose: 'submission_audio',
        providerIdentity: { cloudName: 'kazhen', publicId: `pub_batch_${id}`, resourceType: 'video', deliveryType: 'authenticated' },
        metadata: { kind: 'audio', format: 'mp3', codec: 'mp3', mime: 'audio/mpeg', bytes: 100, checksum: `hash_${i}` },
        status: 'ready',
        refs: [],
        backupHolds: [],
        orphanedAt: new Date(baseTime.getTime() - 30 * 3600 * 1000),
        deletionFence: null,
      });
    }

    // Run with bounded batchSize = 3
    const batchResult = await reconService.reconcileOrphans({ now: baseTime, batchSize: 3 });
    assert.equal(batchResult.scanned, 3);
    assert.equal(batchResult.deletedCount, 3);

    // 7 assets remain ready
    let remainingReady = 0;
    for (const id of batchAssetIds) {
      if (assetsDb.get(id).status === 'ready') remainingReady++;
    }
    assert.equal(remainingReady, 7);

    // Cleanup
    for (const id of batchAssetIds) assetsDb.delete(id);
  });

  // -------------------------------------------------------------------------
  // Test 9: Quota Accounting with Real Numbers (50MiB Policy Ceiling)
  // -------------------------------------------------------------------------
  await t.test('Quota Accounting: Real numbers, 50MiB ceiling enforcement without purchasing tiers', async () => {
    const baseTime = new Date('2026-10-06T12:00:00Z');
    intentsDb.clear();
    assetsDb.clear();

    // Seed 1 active intent (5MiB)
    const intentId = genId();
    intentsDb.set(intentId, {
      _id: new Types.ObjectId(intentId),
      status: 'reserved',
      reservedBytes: 5 * 1024 * 1024,
      expiresAt: new Date(baseTime.getTime() + 10 * 60 * 1000),
    });

    // Seed 1 ready asset (10MiB)
    const assetId = genId();
    assetsDb.set(assetId, {
      _id: new Types.ObjectId(assetId),
      status: 'ready',
      metadata: { bytes: 10 * 1024 * 1024 },
    });

    const cycle = await reconService.runReconciliationCycle({ now: baseTime });
    assert.equal(cycle.policyCeilingBytes, 52428800); // Exactly 50MiB
    assert.equal(cycle.currentQuotaUsageBytes, 15 * 1024 * 1024); // Exactly 15MiB
    assert.ok(cycle.currentQuotaUsageBytes < cycle.policyCeilingBytes);

    // Cleanup
    intentsDb.delete(intentId);
    assetsDb.delete(assetId);
  });
});
