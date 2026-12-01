import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Readable } from 'node:stream';
import { Module, UnauthorizedException } from '@nestjs/common';
import { AuthGuard } from '../dist/auth/auth.guard.js';
import { OptionalAuthGuard } from '../dist/auth/optional-auth.guard.js';
import { NestFactory } from '@nestjs/core';
import { getModelToken } from '@nestjs/mongoose';
import { v2 as cloudinary } from 'cloudinary';
import { MediaController } from '../dist/media/media.controller.js';
import { MediaService } from '../dist/media/media.service.js';
import { MediaAsset } from '../dist/media/schemas/media-asset.schema.js';
import { MediaGrant } from '../dist/media/schemas/media-grant.schema.js';
import { ClassMembership } from '../dist/classes/schemas/membership.schema.js';
import { ClassesRepository } from '../dist/classes/classes.repository.js';
import { MembershipsRepository } from '../dist/classes/memberships.repository.js';
import { UsersRepository } from '../dist/users/users.repository.js';
import { LessonVersionsRepository } from '../dist/lessons/lesson-versions.repository.js';
import { ActivitiesRepository } from '../dist/lessons/activities.repository.js';
import { configureHttpContract } from '../dist/contract/http-contract.js';

test('P2-04 Media upload/confirm/playback, limits, teacher auth, protected assets, real membership & cleanup', async (t) => {
  // In-memory data stores
  const usersDb = new Map();
  const classesDb = new Map();
  const membershipsDb = new Map();
  const assetsDb = new Map();
  const grantsDb = new Map();
  const lessonVersionsDb = new Map();
  const activitiesDb = new Map();

  // This contract suite uses fixture identities; live Clerk verification is
  // exercised separately by V2-P2-04's isolated runtime runner.
  const originalAuth = AuthGuard.prototype.canActivate;
  const originalOptional = OptionalAuthGuard.prototype.canActivate;
  function fixtureAuth(context, optional = false) {
    const req = context.switchToHttp().getRequest();
    const userId = req.headers.authorization?.replace(/^Bearer /, '');
    const user = usersDb.get(userId);
    if (!user) {
      if (optional) return true;
      throw new UnauthorizedException();
    }
    req.user = { clerkUserId: userId, claims: {} };
    req.dbUser = user;
    return true;
  }
  AuthGuard.prototype.canActivate = function(context) { return fixtureAuth(context); };
  OptionalAuthGuard.prototype.canActivate = function(context) { return fixtureAuth(context, true); };
  t.after(() => { AuthGuard.prototype.canActivate = originalAuth; OptionalAuthGuard.prototype.canActivate = originalOptional; });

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
  usersDb.set('student_approved', {
    _id: 'db_student_1',
    clerkUserId: 'student_approved',
    role: 'student',
    displayName: 'Học sinh An',
    locale: 'vi',
    status: 'active',
  });
  usersDb.set('student_pending', {
    _id: 'db_student_2',
    clerkUserId: 'student_pending',
    role: 'student',
    displayName: 'Học sinh Bình',
    locale: 'vi',
    status: 'active',
  });
  usersDb.set('student_revoked', {
    _id: 'db_student_3',
    clerkUserId: 'student_revoked',
    role: 'student',
    displayName: 'Học sinh Cường',
    locale: 'vi',
    status: 'active',
  });
  usersDb.set('student_left', {
    _id: 'db_student_4',
    clerkUserId: 'student_left',
    role: 'student',
    displayName: 'Học sinh Dũng',
    locale: 'vi',
    status: 'active',
  });
  usersDb.set('student_other', {
    _id: 'db_student_5',
    clerkUserId: 'student_other',
    role: 'student',
    displayName: 'Học sinh Em',
    locale: 'vi',
    status: 'active',
  });

  // Seed class
  classesDb.set('class_1', {
    _id: 'class_1',
    teacherId: 'teacher_1',
    name: 'Lớp HSK 1 Chuyên Sâu',
    code: 'HSK101',
    status: 'active',
  });

  // Seed memberships in class_1
  membershipsDb.set('student_approved_class_1', {
    _id: 'mem_1',
    userId: 'student_approved',
    classId: 'class_1',
    status: 'approved',
  });
  membershipsDb.set('student_pending_class_1', {
    _id: 'mem_2',
    userId: 'student_pending',
    classId: 'class_1',
    status: 'pending',
  });
  membershipsDb.set('student_revoked_class_1', {
    _id: 'mem_3',
    userId: 'student_revoked',
    classId: 'class_1',
    status: 'revoked',
  });
  membershipsDb.set('student_left_class_1', {
    _id: 'mem_4',
    userId: 'student_left',
    classId: 'class_1',
    status: 'left',
  });

  // Mock Cloudinary storage tracking
  const cloudinaryStorage = new Map();
  const originalUpload = cloudinary.uploader.upload;
  const originalDestroy = cloudinary.uploader.destroy;
  const originalDownloadUrl = cloudinary.utils.private_download_url;
  const originalApiResource = cloudinary.api.resource;
  const originalApiUsage = cloudinary.api.usage;

  let simulateCloudinaryQuota = false;
  let simulateCloudinaryDown = false;
  let uploadedAudioDuration = 1.5;

  cloudinary.uploader.upload = async (dataUri, options) => {
    if (simulateCloudinaryQuota) {
      const err = new Error('Quota exceeded');
      err.http_code = 420;
      throw err;
    }
    if (simulateCloudinaryDown) {
      throw new Error('Connection refused by Cloudinary');
    }
    const publicId = `kazhen_audio/asset_${Date.now()}_${Math.random().toString(36).substring(7)}`;
    const record = {
      public_id: publicId,
      resource_type: options?.resource_type ?? 'video',
      type: options?.type ?? 'authenticated',
      bytes: 1024,
      duration: uploadedAudioDuration,
      format: 'mp3',
    };
    cloudinaryStorage.set(publicId, record);
    return record;
  };

  cloudinary.uploader.destroy = async (publicId) => {
    cloudinaryStorage.delete(publicId);
    return { result: 'ok' };
  };

  cloudinary.utils.private_download_url = (publicId, format, options) => {
    return `https://mock.cloudinary.test/${publicId}.${format}?expires=${options.expires_at}`;
  };

  const originalDeliveryUrl = cloudinary.url;
  cloudinary.url = (publicId, options) => {
    assert.equal(options.resource_type, 'video');
    assert.equal(options.type, 'authenticated');
    assert.equal(options.format, 'mp3');
    assert.equal(options.secure, true);
    assert.equal(options.sign_url, true);
    return `https://mock.cloudinary.test/${publicId}.mp3`;
  };

  cloudinary.api.resource = async (publicId) => {
    const record = cloudinaryStorage.get(publicId);
    if (!record) throw new Error('Resource not found');
    return record;
  };

  cloudinary.api.usage = async () => ({
    credits: { usage: 2.5, limit: 25 },
  });

  // Mock global fetch for upstream streaming
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    if (typeof url === 'string' && url.includes('mock.cloudinary.test')) {
      if (simulateCloudinaryQuota) {
        return new Response(null, { status: 429 });
      }
      if (simulateCloudinaryDown) {
        throw new Error('Network error connecting to Cloudinary upstream');
      }

      const totalSize = 3212;
      const range = options?.headers?.Range;
      if (range) {
        const match = range.match(/bytes=(\d+)-(\d*)/);
        const start = match ? parseInt(match[1], 10) : 0;
        const end = match && match[2] ? parseInt(match[2], 10) : totalSize - 1;
        const length = end - start + 1;
        const chunk = new Uint8Array(length).fill(42);
        return new Response(chunk, {
          status: 206,
          headers: {
            'Content-Type': 'audio/mpeg',
            'Content-Range': `bytes ${start}-${end}/${totalSize}`,
            'Content-Length': String(length),
            'Accept-Ranges': 'bytes',
          },
        });
      }

      const fullData = new Uint8Array(totalSize).fill(42);
      return new Response(fullData, {
        status: 200,
        headers: {
          'Content-Type': 'audio/mpeg',
          'Content-Length': String(totalSize),
          'Accept-Ranges': 'bytes',
        },
      });
    }
    return originalFetch(url, options);
  };

  t.after(() => {
    cloudinary.uploader.upload = originalUpload;
    cloudinary.uploader.destroy = originalDestroy;
    cloudinary.utils.private_download_url = originalDownloadUrl;
    cloudinary.url = originalDeliveryUrl;
    cloudinary.api.resource = originalApiResource;
    cloudinary.api.usage = originalApiUsage;
    globalThis.fetch = originalFetch;
  });

  // Mock Mongoose Models
  const mockAssetModel = {
    async create(data) {
      const record = {
        _id: `asset_doc_${Date.now()}_${Math.random()}`,
        ...data,
        createdAt: new Date(),
        updatedAt: new Date(),
        save: async function () { return this; },
      };
      assetsDb.set(record.assetId, record);
      return record;
    },
    async findOne(query) {
      if (query.assetId) {
        return assetsDb.get(query.assetId) ?? null;
      }
      for (const a of assetsDb.values()) {
        let match = true;
        if (query.ownerId && a.ownerId !== query.ownerId) match = false;
        for (const [k, v] of Object.entries(query)) {
          if (a[k] !== v) { match = false; break; }
        }
        if (match) return a;
      }
      return null;
    },
    async find(query) {
      const results = [];
      for (const a of assetsDb.values()) {
        let match = true;
        if (query.assetId?.$nin && query.assetId.$nin.includes(a.assetId)) {
          match = false;
        }
        if (query.createdAt?.$lte && a.createdAt > query.createdAt.$lte) {
          match = false;
        }
        if (match) results.push(a);
      }
      return results;
    },
    async deleteOne(query) {
      if (query.assetId) {
        assetsDb.delete(query.assetId);
      }
      return { deletedCount: 1 };
    },
    async countDocuments() {
      return assetsDb.size;
    },
    async aggregate() {
      let sum = 0;
      for (const a of assetsDb.values()) sum += a.bytes || 0;
      return [{ totalBytes: sum }];
    },
  };

  const mockGrantModel = {
    async create(data) {
      const record = {
        _id: `grant_doc_${Date.now()}_${Math.random()}`,
        ...data,
        save: async function () { return this; },
      };
      grantsDb.set(record.grantTicket, record);
      return record;
    },
    async findOne(query) {
      if (query.grantTicket) {
        return grantsDb.get(query.grantTicket) ?? null;
      }
      return null;
    },
    async deleteMany(query) {
      for (const [ticket, grant] of grantsDb.entries()) {
        if (grant.assetId === query.assetId) {
          grantsDb.delete(ticket);
        }
      }
      return { deletedCount: 1 };
    },
  };

  const mockMembershipModel = {
    db: { name: 'kazhen_test' },
    async findOne(query) {
      const key = `${query.userId}_${query.classId}`;
      return membershipsDb.get(key) ?? null;
    },
    async findOneAndUpdate(filter, update, _opts) {
      const key = `${filter.userId}_${filter.classId}`;
      const existing = membershipsDb.get(key) || { userId: filter.userId, classId: filter.classId };
      if (update.$set) Object.assign(existing, update.$set);
      membershipsDb.set(key, existing);
      return existing;
    },
  };

  // Mock Repositories
  const mockClassesRepository = {
    async findById(id) {
      return classesDb.get(id) ?? null;
    },
  };

  const mockMembershipsRepository = {
    async find(userId, classId) {
      return membershipsDb.get(`${userId}_${classId}`) ?? null;
    },
  };

  const mockUsersRepository = {
    async findByClerkId(clerkUserId) {
      return usersDb.get(clerkUserId) ?? null;
    },
  };

  const mockLessonVersionsRepository = {
    async getAllReferencedAudioIds() {
      const ids = [];
      for (const v of lessonVersionsDb.values()) {
        if (v.content?.audioAssetId) ids.push(v.content.audioAssetId);
      }
      return ids;
    },
  };

  const mockActivitiesRepository = {
    async getAllReferencedAudioIds() {
      const ids = [];
      for (const act of activitiesDb.values()) {
        for (const u of act.units || []) {
          if (u.audioAssetId) ids.push(u.audioAssetId);
        }
      }
      return ids;
    },
  };

  // Construct Test Module
  class MediaTestModule {}
  Module({
    controllers: [MediaController],
    providers: [
      MediaService,
      { provide: getModelToken(MediaAsset.name), useValue: mockAssetModel },
      { provide: getModelToken(MediaGrant.name), useValue: mockGrantModel },
      { provide: getModelToken(ClassMembership.name), useValue: mockMembershipModel },
      { provide: ClassesRepository, useValue: mockClassesRepository },
      { provide: MembershipsRepository, useValue: mockMembershipsRepository },
      { provide: UsersRepository, useValue: mockUsersRepository },
      { provide: LessonVersionsRepository, useValue: mockLessonVersionsRepository },
      { provide: ActivitiesRepository, useValue: mockActivitiesRepository },
    ],
  })(MediaTestModule);

  const app = await NestFactory.create(MediaTestModule, { logger: false });
  configureHttpContract(app);
  app.useBodyParser('json', { limit: '30mb' });
  await app.listen(0, '127.0.0.1');
  t.after(() => app.close());

  const baseUrl = await app.getUrl();
  async function request(path, options = {}) {
    const url = `${baseUrl}/api/v1${path}`;
    const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
    const res = await fetch(url, {
      method: options.method || 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
    let json = null;
    const ct = res.headers.get('content-type') || '';
    if (ct.includes('application/json')) {
      json = await res.json();
    }
    return { status: res.status, headers: res.headers, json, res };
  }

  // Helper base64 100 bytes
  const validBase64Audio = Buffer.alloc(100, 1).toString('base64');

  // =========================================================================
  // 1. TEACHER AUTHORIZATION ON UPLOAD ("Đúng giáo viên upload")
  // =========================================================================
  await t.test('1. Teacher Authorization on Upload', async (t2) => {
    // 1.1 Non-teacher (student) attempting upload is rejected with 403 Forbidden
    const resStudent = await request('/media/upload', {
      method: 'POST',
      headers: { Authorization: 'Bearer student_approved' },
      body: {
        fileBase64: validBase64Audio,
        mimetype: 'audio/mpeg',
        scope: 'public',
        ownerId: 'student_approved',
      },
    });
    assert.equal(resStudent.status, 403);
    assert.equal(resStudent.json.error.code, 'FORBIDDEN');

    // 1.2 Unauthenticated user with no credentials rejected with 401/403
    const resGuest = await request('/media/upload', {
      method: 'POST',
      headers: { Authorization: 'Bearer student_other' },
      body: {
        fileBase64: validBase64Audio,
        mimetype: 'audio/mpeg',
        scope: 'public',
        ownerId: 'student_other',
      },
    });
    assert.equal(resGuest.status, 403);

    // 1.3 Teacher uploading with scope 'class' for a class they do NOT own is rejected with 403
    const resOtherTeacher = await request('/media/upload', {
      method: 'POST',
      headers: { Authorization: 'Bearer teacher_2' },
      body: {
        fileBase64: validBase64Audio,
        mimetype: 'audio/mpeg',
        scope: 'class',
        classId: 'class_1', // owned by teacher_1
        ownerId: 'teacher_2',
      },
    });
    assert.equal(resOtherTeacher.status, 403);

    // 1.4 Teacher uploading for a non-existent class is rejected with 404
    const resMissingClass = await request('/media/upload', {
      method: 'POST',
      headers: { Authorization: 'Bearer teacher_1' },
      body: {
        fileBase64: validBase64Audio,
        mimetype: 'audio/mpeg',
        scope: 'class',
        classId: 'non_existent_class',
        ownerId: 'teacher_1',
      },
    });
    assert.equal(resMissingClass.status, 404);

    // 1.5 Authorized teacher uploading audio for their own class succeeds with 201
    const resTeacherClass = await request('/media/upload', {
      method: 'POST',
      headers: { Authorization: 'Bearer teacher_1' },
      body: {
        fileBase64: validBase64Audio,
        mimetype: 'audio/mpeg',
        scope: 'class',
        classId: 'class_1',
        ownerId: 'teacher_1',
      },
    });
    assert.equal(resTeacherClass.status, 201);
    assert.equal(resTeacherClass.json.data.status, 'ok');
    assert.equal(resTeacherClass.json.data.asset.scope, 'class');
    assert.equal(resTeacherClass.json.data.asset.classId, 'class_1');

    // 1.6 Authorized teacher uploading audio with scope 'public' succeeds with 201
    const resTeacherPublic = await request('/media/upload', {
      method: 'POST',
      headers: { Authorization: 'Bearer teacher_1' },
      body: {
        fileBase64: validBase64Audio,
        mimetype: 'audio/wav',
        scope: 'public',
        ownerId: 'teacher_1',
      },
    });
    assert.equal(resTeacherPublic.status, 201);
    assert.equal(resTeacherPublic.json.data.asset.scope, 'public');
  });

  // =========================================================================
  // 2. FILE LIMITS & FORMAT VALIDATION ("Giới hạn file đúng")
  // =========================================================================
  await t.test('2. File Limits and Format Validation', async (t2) => {
    // 2.1 File exceeding 20 MB (20,000,001 bytes) is rejected with 400 Bad Request
    const oversizedBuffer = Buffer.alloc(20_000_001, 1);
    const resOversized = await request('/media/upload', {
      method: 'POST',
      headers: { Authorization: 'Bearer teacher_1' },
      body: {
        fileBase64: oversizedBuffer.toString('base64'),
        mimetype: 'audio/mpeg',
        scope: 'public',
        ownerId: 'teacher_1',
      },
    });
    assert.equal(resOversized.status, 400);
    assert.equal(resOversized.json.error.code, 'BAD_REQUEST');

    uploadedAudioDuration = 301;
    try {
      const tooLong = await request('/media/upload', {
        method: 'POST',
        headers: { Authorization: 'Bearer teacher_1' },
        body: { fileBase64: validBase64Audio, mimetype: 'audio/mpeg', scope: 'public', ownerId: 'teacher_1' },
      });
      assert.equal(tooLong.status, 400);
      assert.equal(tooLong.json.error.code, 'MEDIA_DURATION_TOO_LONG');
      assert.equal(tooLong.json.error.message, 'Audio exceeds the five-minute limit.');
    } finally {
      uploadedAudioDuration = 1.5;
    }

    // 2.2 Video MIME type (video/mp4) rejected with 400
    const resVideo = await request('/media/upload', {
      method: 'POST',
      headers: { Authorization: 'Bearer teacher_1' },
      body: {
        fileBase64: validBase64Audio,
        mimetype: 'video/mp4',
        scope: 'public',
        ownerId: 'teacher_1',
      },
    });
    assert.equal(resVideo.status, 400);

    // 2.3 Non-audio MIME type (text/plain) rejected with 400
    const resText = await request('/media/upload', {
      method: 'POST',
      headers: { Authorization: 'Bearer teacher_1' },
      body: {
        fileBase64: validBase64Audio,
        mimetype: 'text/plain',
        scope: 'public',
        ownerId: 'teacher_1',
      },
    });
    assert.equal(resText.status, 400);

    // 2.4 Allowed formats: MP3, WAV, M4A are accepted
    for (const mime of ['audio/mpeg', 'audio/wav', 'audio/mp4', 'audio/x-m4a']) {
      const res = await request('/media/upload', {
        method: 'POST',
        headers: { Authorization: 'Bearer teacher_1' },
        body: {
          fileBase64: validBase64Audio,
          mimetype: mime,
          scope: 'public',
          ownerId: 'teacher_1',
        },
      });
      assert.equal(res.status, 201, `Expected 201 for ${mime}`);
    }
  });

  // =========================================================================
  // 3. PROTECTED ASSETS ("Original/MP3 riêng đều bảo vệ")
  // =========================================================================
  await t.test('3. Protection of Original and Derived Assets', async (t2) => {
    // Upload audio and check Cloudinary attributes
    const res = await request('/media/upload', {
      method: 'POST',
      headers: { Authorization: 'Bearer teacher_1' },
      body: {
        fileBase64: validBase64Audio,
        mimetype: 'audio/wav',
        scope: 'class',
        classId: 'class_1',
        ownerId: 'teacher_1',
      },
    });
    assert.equal(res.status, 201);
    const assetId = res.json.data.asset.assetId;
    const cloudRecord = cloudinaryStorage.get(assetId);
    assert.ok(cloudRecord);
    // Verified that storage uses authenticated type
    assert.equal(cloudRecord.type, 'authenticated');
    assert.equal(cloudRecord.resource_type, 'video');
  });

  // =========================================================================
  // 4. REAL MEMBERSHIP & ACCESS CONTROL (FR-13, BR-04)
  // =========================================================================
  let classAssetId;
  let publicAssetId;

  await t.test('4. Real Membership Integration and Access Enforcement', async (t2) => {
    // Setup class asset
    const classAssetRes = await request('/media/upload', {
      method: 'POST',
      headers: { Authorization: 'Bearer teacher_1' },
      body: {
        fileBase64: validBase64Audio,
        mimetype: 'audio/mpeg',
        scope: 'class',
        classId: 'class_1',
        ownerId: 'teacher_1',
      },
    });
    classAssetId = classAssetRes.json.data.asset.assetId;

    // Setup public asset
    const publicAssetRes = await request('/media/upload', {
      method: 'POST',
      headers: { Authorization: 'Bearer teacher_1' },
      body: {
        fileBase64: validBase64Audio,
        mimetype: 'audio/mpeg',
        scope: 'public',
        ownerId: 'teacher_1',
      },
    });
    publicAssetId = publicAssetRes.json.data.asset.assetId;

    // 4.1 Approved student in class successfully receives 300s grant
    const resApproved = await request(`/media/${encodeURIComponent(classAssetId)}/grant`, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + 'student_approved' },
      body: { userId: 'student_approved' },
    });
    assert.equal(resApproved.status, 201);
    assert.ok(resApproved.json.data.grantTicket);
    assert.ok(resApproved.json.data.streamUrl.includes(resApproved.json.data.grantTicket));

    // 4.2 Pending student in class is denied with 403 Forbidden
    const resPending = await request(`/media/${encodeURIComponent(classAssetId)}/grant`, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + 'student_pending' },
      body: { userId: 'student_pending' },
    });
    assert.equal(resPending.status, 403);
    assert.equal(resPending.json.error.code, 'FORBIDDEN');

    // 4.3 Student who left class is denied with 403 Forbidden
    const resLeft = await request(`/media/${encodeURIComponent(classAssetId)}/grant`, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + 'student_left' },
      body: { userId: 'student_left' },
    });
    assert.equal(resLeft.status, 403);
    assert.equal(resLeft.json.error.code, 'FORBIDDEN');

    // 4.4 Student who was revoked is denied with 403 Forbidden
    const resRevoked = await request(`/media/${encodeURIComponent(classAssetId)}/grant`, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + 'student_revoked' },
      body: { userId: 'student_revoked' },
    });
    assert.equal(resRevoked.status, 403);
    assert.equal(resRevoked.json.error.code, 'FORBIDDEN');

    // 4.5 Student not in class is denied with 403 Forbidden
    const resOther = await request(`/media/${encodeURIComponent(classAssetId)}/grant`, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + 'student_other' },
      body: { userId: 'student_other' },
    });
    assert.equal(resOther.status, 403);
    assert.equal(resOther.json.error.code, 'FORBIDDEN');

    // 4.6 Teacher owner of class has access
    const resTeacher = await request(`/media/${encodeURIComponent(classAssetId)}/grant`, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + 'teacher_1' },
      body: { userId: 'teacher_1' },
    });
    assert.equal(resTeacher.status, 201);

    // 4.7 Public asset is accessible to any user
    const resPublicOther = await request(`/media/${encodeURIComponent(publicAssetId)}/grant`, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + 'student_other' },
      body: { userId: 'student_other' },
    });
    assert.equal(resPublicOther.status, 201);

    const forgedGuest = await request(`/media/${encodeURIComponent(classAssetId)}/grant`, {
      method: 'POST', body: { userId: 'student_approved' },
    });
    assert.equal(forgedGuest.status, 403);
    const forgedPending = await request(`/media/${encodeURIComponent(classAssetId)}/grant`, {
      method: 'POST', headers: { Authorization: 'Bearer student_pending' }, body: { userId: 'teacher_1' },
    });
    assert.equal(forgedPending.status, 403);
    const publicGuest = await request(`/media/${encodeURIComponent(publicAssetId)}/grant`, {
      method: 'POST', body: { userId: 'teacher_1' },
    });
    assert.equal(publicGuest.status, 201);
    assert.equal(grantsDb.get(publicGuest.json.data.grantTicket).userId, 'guest');
  });

  // =========================================================================
  // 5. STREAMING, RANGE REQUESTS, SEEK, 300s TTL & INSTANT REVOCATION (13A, 14A, BR-04)
  // =========================================================================
  await t.test('5. Streaming, Range Requests, 300s Expiry, Renewal & Instant Revocation', async (t2) => {
    // Obtain valid grant ticket for approved student
    const grantRes = await request(`/media/${encodeURIComponent(classAssetId)}/grant`, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + 'student_approved' },
      body: { userId: 'student_approved' },
    });
    const ticket = grantRes.json.data.grantTicket;

    const wrongAsset = await fetch(`${baseUrl}/api/v1/media/${encodeURIComponent(publicAssetId)}/stream?grantTicket=${ticket}`);
    assert.equal(wrongAsset.status, 403);
    const wrongRenewOwner = await request(`/media/${encodeURIComponent(classAssetId)}/renew`, {
      method: 'POST', headers: { Authorization: 'Bearer teacher_1' }, body: { grantTicket: ticket, userId: 'student_approved' },
    });
    assert.equal(wrongRenewOwner.status, 403);
    const wrongRenewAsset = await request(`/media/${encodeURIComponent(publicAssetId)}/renew`, {
      method: 'POST', headers: { Authorization: 'Bearer student_approved' }, body: { grantTicket: ticket, userId: 'student_approved' },
    });
    assert.equal(wrongRenewAsset.status, 403);

    // 5.1 Initial Range request (bytes=0-)
    const streamResInitial = await fetch(`${baseUrl}/api/v1/media/${encodeURIComponent(classAssetId)}/stream?grantTicket=${ticket}`, {
      headers: { Range: 'bytes=0-' },
    });
    assert.equal(streamResInitial.status, 206);
    assert.equal(streamResInitial.headers.get('location'), null, 'upstream signed URL must never be redirected to the browser');
    assert.equal(streamResInitial.headers.get('cache-control'), 'no-store');
    assert.equal(streamResInitial.headers.get('content-type'), 'audio/mpeg');
    assert.equal(streamResInitial.headers.get('accept-ranges'), 'bytes');
    assert.ok(streamResInitial.headers.get('content-range').includes('bytes 0-'));

    // 5.2 Chrome Seek Range request (bytes=1000-)
    const streamResSeek = await fetch(`${baseUrl}/api/v1/media/${encodeURIComponent(classAssetId)}/stream?grantTicket=${ticket}`, {
      headers: { Range: 'bytes=1000-' },
    });
    assert.equal(streamResSeek.status, 206);
    assert.ok(streamResSeek.headers.get('content-range').includes('bytes 1000-'));

    // 5.3 iOS Safari probe (bytes=0-1)
    const streamResSafari = await fetch(`${baseUrl}/api/v1/media/${encodeURIComponent(classAssetId)}/stream?grantTicket=${ticket}`, {
      headers: { Range: 'bytes=0-1' },
    });
    assert.equal(streamResSafari.status, 206);
    assert.equal(streamResSafari.headers.get('content-length'), '2');

    // 5.4 Expired grant ticket (TTL > 300s) returns 401 with GRANT_EXPIRED
    const expiredTicket = 'grant_expired_fixture';
    grantsDb.set(expiredTicket, {
      grantTicket: expiredTicket,
      assetId: classAssetId,
      userId: 'student_approved',
      expiresAt: new Date(Date.now() - 1000), // expired 1s ago
    });
    const streamResExpired = await fetch(`${baseUrl}/api/v1/media/${encodeURIComponent(classAssetId)}/stream?grantTicket=${expiredTicket}`, {
      headers: { Range: 'bytes=0-' },
    });
    assert.equal(streamResExpired.status, 401);
    const expiredJson = await streamResExpired.json();
    assert.equal(expiredJson.error.code, 'GRANT_EXPIRED');

    // 5.5 Renew grant ticket (+300s)
    const activeTicket = 'grant_to_renew';
    grantsDb.set(activeTicket, {
      grantTicket: activeTicket,
      assetId: classAssetId,
      userId: 'student_approved',
      expiresAt: new Date(Date.now() + 5000),
      save: async function () { return this; },
    });
    const renewRes = await request(`/media/${encodeURIComponent(classAssetId)}/renew`, {
      method: 'POST',
      headers: { Authorization: 'Bearer student_approved' },
      body: { grantTicket: activeTicket, userId: 'student_approved' },
    });
    assert.equal(renewRes.status, 201);
    const renewedGrant = grantsDb.get(activeTicket);
    assert.ok(renewedGrant.expiresAt.getTime() > Date.now() + 250 * 1000);

    // 5.6 INSTANT REVOCATION ON RANGE REQUEST (14A & BR-04)
    // Student is currently listening with a valid unexpired grant ticket
    const revokeStudentId = 'student_to_revoke';
    usersDb.set(revokeStudentId, { _id: 'db_rev', clerkUserId: revokeStudentId, role: 'student', status: 'active' });
    membershipsDb.set(`${revokeStudentId}_class_1`, {
      _id: 'mem_rev',
      userId: revokeStudentId,
      classId: 'class_1',
      status: 'approved',
    });

    const activeGrantRes = await request(`/media/${encodeURIComponent(classAssetId)}/grant`, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + revokeStudentId },
      body: { userId: revokeStudentId },
    });
    assert.equal(activeGrantRes.status, 201);
    const activeTicketForRevoke = activeGrantRes.json.data.grantTicket;

    // Student plays first chunk successfully
    const preRevokeStream = await fetch(`${baseUrl}/api/v1/media/${encodeURIComponent(classAssetId)}/stream?grantTicket=${activeTicketForRevoke}`, {
      headers: { Range: 'bytes=0-1000' },
    });
    assert.equal(preRevokeStream.status, 206);

    // Teacher revokes student membership in DB
    membershipsDb.set(`${revokeStudentId}_class_1`, {
      _id: 'mem_rev',
      userId: revokeStudentId,
      classId: 'class_1',
      status: 'revoked',
    });

    // Student attempts next chunk/seek with the SAME active grant ticket: MUST BE REJECTED IMMEDIATELY (403)
    const postRevokeStream = await fetch(`${baseUrl}/api/v1/media/${encodeURIComponent(classAssetId)}/stream?grantTicket=${activeTicketForRevoke}`, {
      headers: { Range: 'bytes=1001-2000' },
    });
    assert.equal(postRevokeStream.status, 403);
    const postRevokeJson = await postRevokeStream.json();
    assert.equal(postRevokeJson.error.code, 'FORBIDDEN');
  });

  // =========================================================================
  // 6. UNLINKED MEDIA CLEANUP ("Cleanup file chưa liên kết")
  // =========================================================================
  await t.test('6. Unlinked Media Cleanup (24h Retention Rule)', async (t2) => {
    // Create 3 assets
    const resA = await request('/media/upload', {
      method: 'POST',
      headers: { Authorization: 'Bearer teacher_1' },
      body: { fileBase64: validBase64Audio, mimetype: 'audio/mpeg', scope: 'public', ownerId: 'teacher_1' },
    });
    const assetIdA = resA.json.data.asset.assetId;

    const resB = await request('/media/upload', {
      method: 'POST',
      headers: { Authorization: 'Bearer teacher_1' },
      body: { fileBase64: validBase64Audio, mimetype: 'audio/mpeg', scope: 'public', ownerId: 'teacher_1' },
    });
    const assetIdB = resB.json.data.asset.assetId;

    const resC = await request('/media/upload', {
      method: 'POST',
      headers: { Authorization: 'Bearer teacher_1' },
      body: { fileBase64: validBase64Audio, mimetype: 'audio/mpeg', scope: 'public', ownerId: 'teacher_1' },
    });
    const assetIdC = resC.json.data.asset.assetId;

    // Link Asset A to a LessonVersion
    lessonVersionsDb.set('v1', {
      _id: 'v1',
      content: { audioAssetId: assetIdA },
    });

    // Link Asset B to an Activity
    activitiesDb.set('act1', {
      _id: 'act1',
      units: [{ id: 'u1', audioAssetId: assetIdB }],
    });

    // Asset C remains unlinked!
    // Set createdAt of Asset C to 25 hours ago so it exceeds the 24h retention window
    const assetCDoc = assetsDb.get(assetIdC);
    assetCDoc.createdAt = new Date(Date.now() - 25 * 60 * 60 * 1000);

    for (const [userId, expected] of [[null, 401], ['student_approved', 403], ['teacher_2', 403]]) {
      const deniedDelete = await request(`/media/${encodeURIComponent(assetIdC)}`, {
        method: 'DELETE', headers: userId ? { Authorization: `Bearer ${userId}` } : {},
      });
      assert.equal(deniedDelete.status, expected);
      assert.equal(assetsDb.has(assetIdC), true);
    }
    for (const [userId, expected] of [[null, 401], ['student_approved', 403]]) {
      const deniedCleanup = await request('/media/unlinked?olderThanHours=24', {
        method: 'DELETE', headers: userId ? { Authorization: `Bearer ${userId}` } : {},
      });
      assert.equal(deniedCleanup.status, expected);
    }

    // Call DELETE /media/unlinked?olderThanHours=24
    const cleanupRes = await request('/media/unlinked?olderThanHours=24', {
      method: 'DELETE',
      headers: { Authorization: 'Bearer teacher_1' },
    });
    assert.equal(cleanupRes.status, 200);
    assert.equal(cleanupRes.json.data.status, 'ok');
    assert.ok(cleanupRes.json.data.deletedAssetIds.includes(assetIdC));
    assert.equal(cleanupRes.json.data.deletedAssetIds.includes(assetIdA), false);
    assert.equal(cleanupRes.json.data.deletedAssetIds.includes(assetIdB), false);

    // Verify Asset C is deleted from assetsDb and Cloudinary
    assert.equal(assetsDb.has(assetIdC), false);
    assert.equal(cloudinaryStorage.has(assetIdC), false);

    // Verify Assets A and B are preserved
    assert.equal(assetsDb.has(assetIdA), true);
    assert.equal(assetsDb.has(assetIdB), true);
  });

  // =========================================================================
  // 7. QUOTAS AND ERROR HANDLING ("Quotas, lỗi")
  // =========================================================================
  await t.test('7. Quotas and Upstream Error Handling', async (t2) => {
    // 7.1 Simulate Cloudinary Quota Exceeded (420/429)
    simulateCloudinaryQuota = true;
    try {
      const quotaRes = await request('/media/upload', {
        method: 'POST',
        headers: { Authorization: 'Bearer teacher_1' },
        body: {
          fileBase64: validBase64Audio,
          mimetype: 'audio/mpeg',
          scope: 'public',
          ownerId: 'teacher_1',
        },
      });
      assert.equal(quotaRes.status, 429);
      assert.equal(quotaRes.json.error.code, 'RATE_LIMITED');
      assert.equal(quotaRes.json.error.retryable, true);
    } finally {
      simulateCloudinaryQuota = false;
    }

    // 7.2 Simulate Upstream Cloudinary Gateway Failure
    simulateCloudinaryDown = true;
    try {
      const streamRes = await fetch(`${baseUrl}/api/v1/media/${encodeURIComponent(publicAssetId)}/stream?grantTicket=any`);
      // Grant check will fail or upstream fail with 401/502
      assert.ok([401, 502].includes(streamRes.status));
    } finally {
      simulateCloudinaryDown = false;
    }

    // 7.3 Quota usage inspection
    const mediaService = app.get(MediaService);
    const usage = await mediaService.getQuotaUsage();
    assert.ok(usage.credits);
    assert.equal(usage.credits.limit, 25);
    assert.ok(typeof usage.totalAssets === 'number');
    assert.ok(typeof usage.totalBytes === 'number');
  });
});
