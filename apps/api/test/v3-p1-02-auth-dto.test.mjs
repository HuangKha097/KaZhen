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
import { createV3OpenApiDocument } from '../dist/contract/openapi.js';
import { getModelToken } from '@nestjs/mongoose';

test('V3-P1-02 API DTO, auth và quyền owner/teacher', async (t) => {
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
  const intentsDb = new Map();
  const assetsDb = new Map();

  // Helper ObjectId generator
  const genId = () => new Types.ObjectId().toString();

  // Safe clone helper (excludes methods like save)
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
  const studentPending = { _id: genId(), clerkUserId: 'student_pending', role: 'student', displayName: 'Học sinh Chờ', status: 'active' };
  const studentRevoked = { _id: genId(), clerkUserId: 'student_revoked', role: 'student', displayName: 'Học sinh Bị Rút', status: 'active' };

  for (const u of [teacher1, teacher2, student1, student2, studentPending, studentRevoked]) {
    usersDb.set(u.clerkUserId, u);
  }

  // Seed Class
  const classId1 = genId();
  const classId2 = genId();
  classesDb.set(classId1, { _id: classId1, teacherId: teacher1.clerkUserId, name: 'Lớp HSK 3', code: 'HSK3', status: 'active' });
  classesDb.set(classId2, { _id: classId2, teacherId: teacher2.clerkUserId, name: 'Lớp HSK 4', code: 'HSK4', status: 'active' });

  // Seed Memberships
  membershipsDb.set(`${student1.clerkUserId}_${classId1}`, { userId: student1.clerkUserId, classId: classId1, status: 'approved' });
  membershipsDb.set(`${student2.clerkUserId}_${classId1}`, { userId: student2.clerkUserId, classId: classId1, status: 'approved' });
  membershipsDb.set(`${studentPending.clerkUserId}_${classId1}`, { userId: studentPending.clerkUserId, classId: classId1, status: 'pending' });
  membershipsDb.set(`${studentRevoked.clerkUserId}_${classId1}`, { userId: studentRevoked.clerkUserId, classId: classId1, status: 'revoked' });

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

  // Mongoose Model generic in-memory builder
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
        const idStr = id?.toString();
        const doc = db.get(idStr) || null;
        return {
          select() { return this; },
          session() { return this; },
          async lean() { return cloneDoc(doc); },
          then(resolve) { resolve(doc); },
        };
      },
      findOne(filter) {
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
          let ok = true;
          for (const [k, v] of Object.entries(filter)) {
            const itemVal = item[k]?.toString ? item[k].toString() : item[k];
            const filterVal = v?.toString ? v.toString() : v;
            if (itemVal !== filterVal) { ok = false; break; }
          }
          if (ok) results.push(item);
        }
        return {
          sort() { return this; },
          session() { return this; },
          skip(s) {
            return {
              limit(l) {
                const sliced = results.slice(s, s + l);
                return {
                  select() { return this; },
                  session() { return this; },
                  async lean() { return cloneDoc(sliced); },
                  then(resolve) { resolve(sliced); },
                };
              },
            };
          },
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
  })(OpenWorkTestModule);

  const app = await NestFactory.create(OpenWorkTestModule, { logger: false });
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
      method: options.method || (options.body !== undefined ? 'POST' : 'GET'),
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
    let json = null;
    try {
      json = await res.json();
    } catch {
      // not json (e.g. stream)
    }
    return { status: res.status, headers: res.headers, json };
  }

  // -------------------------------------------------------------------------
  // Test 1: OpenAPI spec contains all 25 routes, schemas and error codes
  // -------------------------------------------------------------------------
  await t.test('OpenAPI contract verification for V3', async () => {
    // Pass OpenWorkTestModule (not controller class) to SwaggerModule include
    const document = createV3OpenApiDocument(app, [OpenWorkTestModule]);
    assert.ok(document.paths, 'OpenAPI paths must be defined');
    const paths = Object.keys(document.paths);

    // Verify key V3 routes present with /api/v1 prefix
    const expectedRoutes = [
      '/api/v1/classes/{classId}/open-activities',
      '/api/v1/open-activities/{id}',
      '/api/v1/open-activities/{id}/publish',
      '/api/v1/open-activities/{id}/archive',
      '/api/v1/open-activities/{id}/draft',
      '/api/v1/open-submission-drafts/{id}',
      '/api/v1/open-submission-drafts/{id}/media-intents',
      '/api/v1/open-media-intents/{id}/confirm',
      '/api/v1/open-submission-drafts/{id}/assets/{assetId}',
      '/api/v1/open-submission-drafts/{id}/submit',
      '/api/v1/open-submissions/{id}/reopen',
      '/api/v1/me/open-submissions',
      '/api/v1/open-submissions/{id}',
      '/api/v1/open-submissions/{id}/history',
      '/api/v1/classes/{classId}/open-submissions',
      '/api/v1/open-submissions/{id}/assessments',
      '/api/v1/open-assessments/{id}',
      '/api/v1/open-assessments/{id}/publish',
      '/api/v1/open-submission-assets/{id}/grant',
      '/api/v1/open-submission-assets/{id}/grant/renew',
      '/api/v1/open-submission-assets/{id}/stream',
    ];

    for (const route of expectedRoutes) {
      assert.ok(paths.includes(route), `Missing expected V3 route in OpenAPI: ${route}`);
    }

    // Verify Error schema
    assert.ok(document.components.schemas.ApiError);
    assert.ok(document.components.schemas.CreateOpenActivityDto);
    assert.ok(document.components.schemas.UpdateOpenDraftDto);
    assert.ok(document.components.schemas.CreateOpenAssessmentDto);
  });

  // -------------------------------------------------------------------------
  // Test 2: Unauthenticated Guest Probe
  // -------------------------------------------------------------------------
  await t.test('Unauthenticated guest is rejected with 401', async () => {
    const res = await apiRequest(`/classes/${classId1}/open-activities`);
    assert.equal(res.status, 401);
    assert.equal(res.json.error.code, 'UNAUTHENTICATED');
  });

  // -------------------------------------------------------------------------
  // Test 3: Teacher Activity Authoring & OCC & Role enforcement
  // -------------------------------------------------------------------------
  let activityId = null;
  await t.test('Teacher of class creates, updates, and publishes activity', async () => {
    // 3.1: Other teacher fails with 403
    const otherRes = await apiRequest(`/classes/${classId1}/open-activities`, {
      headers: { Authorization: `Bearer ${teacher2.clerkUserId}` },
      body: {
        operationKey: 'op_act_create_1',
        title: 'Luyện nói Giới thiệu bản thân',
        kind: 'speaking',
        instructions: 'Ghi âm bài nói 30 giây',
      },
    });
    assert.equal(otherRes.status, 403);
    assert.equal(otherRes.json.error.code, 'FORBIDDEN_CLASS_ACCESS');

    // 3.2: Teacher of class creates draft successfully
    const createRes = await apiRequest(`/classes/${classId1}/open-activities`, {
      headers: { Authorization: `Bearer ${teacher1.clerkUserId}` },
      body: {
        operationKey: 'op_act_create_1',
        title: 'Luyện nói Giới thiệu bản thân',
        kind: 'speaking',
        instructions: 'Ghi âm bài nói 30 giây',
      },
    });
    assert.equal(createRes.status, 201);
    assert.equal(createRes.headers.get('cache-control'), 'no-store, no-cache, must-revalidate, private');
    activityId = createRes.json.data.activityId;
    assert.ok(activityId);
    assert.equal(createRes.json.data.status, 'draft');
    assert.equal(createRes.json.data.editingRevision, 1);

    // 3.3: Update draft with wrong expectedRevision fails with 409
    const conflictRes = await apiRequest(`/open-activities/${activityId}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${teacher1.clerkUserId}` },
      body: {
        expectedRevision: 99,
        instructions: 'Hướng dẫn mới',
      },
    });
    assert.equal(conflictRes.status, 409);
    assert.equal(conflictRes.json.error.code, 'OPEN_REVISION_CONFLICT');

    // 3.4: Update draft with correct revision and valid rubric
    const updateRes = await apiRequest(`/open-activities/${activityId}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${teacher1.clerkUserId}` },
      body: {
        expectedRevision: 1,
        title: 'Luyện nói HSK 3 - Cập nhật',
        instructions: 'Nói rõ ràng, đúng ngữ điệu',
        methodPolicy: 'audio',
        rubric: [
          { id: 'pronunciation', name: 'Phát âm', maxScore: 10, weight: 1 },
          { id: 'fluency', name: 'Lưu loát', maxScore: 10, weight: 1 },
        ],
      },
    });
    assert.equal(updateRes.status, 200);
    assert.equal(updateRes.json.data.editingRevision, 2);

    // 3.5: Publish activity
    const publishRes = await apiRequest(`/open-activities/${activityId}/publish`, {
      headers: { Authorization: `Bearer ${teacher1.clerkUserId}` },
      body: {
        expectedRevision: 2,
        operationKey: 'op_act_publish_1',
      },
    });
    assert.equal(publishRes.status, 201);
    assert.ok(publishRes.json.data.versionId);
    assert.equal(publishRes.json.data.version, 1);
  });

  // -------------------------------------------------------------------------
  // Test 4: Activities List Projection: Students NEVER see drafts
  // -------------------------------------------------------------------------
  await t.test('Activities List Projection: Students only see published, never drafts', async () => {
    // Create an unreleased draft activity
    const unreleasedRes = await apiRequest(`/classes/${classId1}/open-activities`, {
      headers: { Authorization: `Bearer ${teacher1.clerkUserId}` },
      body: {
        operationKey: 'op_act_unreleased',
        title: 'Bài nháp chưa xuất bản',
        kind: 'writing',
        instructions: 'Viết đoạn văn',
      },
    });
    const unreleasedId = unreleasedRes.json.data.activityId;

    // Teacher views list: sees both draft and published
    const teacherList = await apiRequest(`/classes/${classId1}/open-activities`, {
      headers: { Authorization: `Bearer ${teacher1.clerkUserId}` },
    });
    assert.equal(teacherList.status, 200);
    const teacherIds = teacherList.json.data.map((a) => a.activityId);
    assert.ok(teacherIds.includes(unreleasedId));
    assert.ok(teacherIds.includes(activityId));

    // Student views list: strictly sees ONLY published activity, unreleased is completely omitted
    const studentList = await apiRequest(`/classes/${classId1}/open-activities`, {
      headers: { Authorization: `Bearer ${student1.clerkUserId}` },
    });
    assert.equal(studentList.status, 200);
    const studentIds = studentList.json.data.map((a) => a.activityId);
    assert.ok(!studentIds.includes(unreleasedId), 'Student must never see draft unreleased activities!');
    assert.ok(studentIds.includes(activityId));

    // Student attempts to GET detail of unreleased draft -> 404
    const getDraftRes = await apiRequest(`/open-activities/${unreleasedId}`, {
      headers: { Authorization: `Bearer ${student1.clerkUserId}` },
    });
    assert.equal(getDraftRes.status, 404);
    assert.equal(getDraftRes.json.error.code, 'OPEN_RESOURCE_NOT_FOUND');
  });

  // -------------------------------------------------------------------------
  // Test 5: Draft Isolation: Owner-Only, Classmates & Teachers CANNOT read drafts
  // -------------------------------------------------------------------------
  let draftId = null;
  await t.test('Draft Isolation: Strictly Owner-Only. Classmates and Teachers fail with 404', async () => {
    // Student 1 creates/resumes draft
    const resumeRes = await apiRequest(`/open-activities/${activityId}/draft`, {
      headers: { Authorization: `Bearer ${student1.clerkUserId}` },
      body: { operationKey: 'op_draft_resume_1' },
    });
    assert.equal(resumeRes.status, 201);
    draftId = resumeRes.json.data.draftId;
    assert.ok(draftId);

    // Student 1 reads their own draft -> 200
    const ownDraft = await apiRequest(`/open-submission-drafts/${draftId}`, {
      headers: { Authorization: `Bearer ${student1.clerkUserId}` },
    });
    assert.equal(ownDraft.status, 200);
    assert.equal(ownDraft.headers.get('cache-control'), 'no-store, no-cache, must-revalidate, private');

    // Classmate Student 2 attempts to read Student 1 draft -> 404 OPEN_RESOURCE_NOT_FOUND
    const classmateRead = await apiRequest(`/open-submission-drafts/${draftId}`, {
      headers: { Authorization: `Bearer ${student2.clerkUserId}` },
    });
    assert.equal(classmateRead.status, 404);
    assert.equal(classmateRead.json.error.code, 'OPEN_RESOURCE_NOT_FOUND');

    // Teacher attempts to read Student 1 draft -> 404 OPEN_RESOURCE_NOT_FOUND
    // (Per PRD & Contract: Teachers NEVER read student drafts)
    const teacherRead = await apiRequest(`/open-submission-drafts/${draftId}`, {
      headers: { Authorization: `Bearer ${teacher1.clerkUserId}` },
    });
    assert.equal(teacherRead.status, 404);
    assert.equal(teacherRead.json.error.code, 'OPEN_RESOURCE_NOT_FOUND');
  });

  // -------------------------------------------------------------------------
  // Test 6: Membership status checks: Pending and Revoked students fail
  // -------------------------------------------------------------------------
  await t.test('Pending and Revoked students fail to draft or view private class content', async () => {
    // Pending student fails with 403
    const pendingDraft = await apiRequest(`/open-activities/${activityId}/draft`, {
      headers: { Authorization: `Bearer ${studentPending.clerkUserId}` },
      body: { operationKey: 'op_pending_1' },
    });
    assert.equal(pendingDraft.status, 403);
    assert.equal(pendingDraft.json.error.code, 'FORBIDDEN_CLASS_ACCESS');

    // Revoked student fails with 403
    const revokedDraft = await apiRequest(`/open-activities/${activityId}/draft`, {
      headers: { Authorization: `Bearer ${studentRevoked.clerkUserId}` },
      body: { operationKey: 'op_revoked_1' },
    });
    assert.equal(revokedDraft.status, 403);
    assert.equal(revokedDraft.json.error.code, 'FORBIDDEN_CLASS_ACCESS');
  });

  // -------------------------------------------------------------------------
  // Test 7: Anti-impersonation / Client Fake Owner ID Probe
  // -------------------------------------------------------------------------
  await t.test('Client sending different userId/ownerUserId is blocked', async () => {
    // 7.1: Client injects unwhitelisted userId in mutation body -> 400 VALIDATION_ERROR
    const fakeBodyRes = await apiRequest(`/open-submission-drafts/${draftId}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${student1.clerkUserId}` },
      body: {
        expectedRevision: 1,
        content: { text: 'Nội dung hợp lệ' },
        userId: 'student_other_victim',
      },
    });
    assert.equal(fakeBodyRes.status, 400);
    assert.equal(fakeBodyRes.json.error.code, 'VALIDATION_ERROR');

    // 7.2: Client attempts to pass spoofed userId in query -> 403 FORBIDDEN by preventImpersonation
    const fakeQueryRes = await apiRequest(`/me/open-submissions?userId=student_other_victim`, {
      headers: { Authorization: `Bearer ${student1.clerkUserId}` },
    });
    assert.equal(fakeQueryRes.status, 403);
    assert.equal(fakeQueryRes.json.error.code, 'FORBIDDEN');
  });

  // -------------------------------------------------------------------------
  // Test 8: Cross-Class and Cross-Owner Asset Association Safety
  // -------------------------------------------------------------------------
  await t.test('Cross-Class and Cross-Owner asset associations are rejected', async () => {
    // Seed asset belonging to Student 2 (same class, different owner)
    const assetOfStudent2 = genId();
    assetsDb.set(assetOfStudent2, {
      _id: assetOfStudent2,
      ownerUserId: student2.clerkUserId,
      classId: new Types.ObjectId(classId1),
      purpose: 'submission_audio',
      status: 'ready',
    });

    // Seed asset belonging to Student 1 but in Class 2 (different class)
    const assetOfClass2 = genId();
    assetsDb.set(assetOfClass2, {
      _id: assetOfClass2,
      ownerUserId: student1.clerkUserId,
      classId: new Types.ObjectId(classId2),
      purpose: 'submission_audio',
      status: 'ready',
    });

    // Student 1 attempts to associate Student 2's asset -> 403 FORBIDDEN
    const crossOwnerRes = await apiRequest(`/open-submission-drafts/${draftId}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${student1.clerkUserId}` },
      body: {
        expectedRevision: 1,
        content: { audioAssetId: assetOfStudent2 },
      },
    });
    assert.equal(crossOwnerRes.status, 403);
    assert.equal(crossOwnerRes.json.error.code, 'FORBIDDEN');

    // Student 1 attempts to associate Class 2's asset -> 400 OPEN_CONTENT_INVALID
    const crossClassRes = await apiRequest(`/open-submission-drafts/${draftId}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${student1.clerkUserId}` },
      body: {
        expectedRevision: 1,
        content: { audioAssetId: assetOfClass2 },
      },
    });
    assert.equal(crossClassRes.status, 400);
    assert.equal(crossClassRes.json.error.code, 'OPEN_CONTENT_INVALID');
  });

  // -------------------------------------------------------------------------
  // Test 9: Valid Submit & Submission Access & Pending Assessment Hide Probe
  // -------------------------------------------------------------------------
  let submissionId = null;
  await t.test('Submission isolation and pending assessment leakage prevention', async () => {
    // Seed valid ready audio asset for Student 1
    const validAssetId = genId();
    assetsDb.set(validAssetId, {
      _id: validAssetId,
      ownerUserId: student1.clerkUserId,
      classId: new Types.ObjectId(classId1),
      purpose: 'submission_audio',
      status: 'ready',
      metadata: {
        kind: 'audio',
        format: 'mp3',
        codec: 'mp3',
        mime: 'audio/mpeg',
        bytes: 1024,
        checksum: 'a'.repeat(64),
        durationSeconds: 15,
      },
    });

    // Update draft with valid asset
    const saveRes = await apiRequest(`/open-submission-drafts/${draftId}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${student1.clerkUserId}` },
      body: {
        expectedRevision: 1,
        content: { audioAssetId: validAssetId },
      },
    });
    assert.equal(saveRes.status, 200);
    assert.equal(saveRes.json.data.revision, 2);

    // Student 1 submits
    const submitRes = await apiRequest(`/open-submission-drafts/${draftId}/submit`, {
      headers: { Authorization: `Bearer ${student1.clerkUserId}` },
      body: {
        expectedRevision: 2,
        operationKey: 'op_submit_student1',
      },
    });
    assert.equal(submitRes.status, 201);
    submissionId = submitRes.json.data.submissionId;
    assert.ok(submissionId);

    // Classmate Student 2 attempts to read Student 1 submission -> 404 OPEN_RESOURCE_NOT_FOUND
    const classmateSubRead = await apiRequest(`/open-submissions/${submissionId}`, {
      headers: { Authorization: `Bearer ${student2.clerkUserId}` },
    });
    assert.equal(classmateSubRead.status, 404);
    assert.equal(classmateSubRead.json.error.code, 'OPEN_RESOURCE_NOT_FOUND');

    // Other Teacher attempts to read Student 1 submission -> 404 OPEN_RESOURCE_NOT_FOUND
    const otherTeacherSubRead = await apiRequest(`/open-submissions/${submissionId}`, {
      headers: { Authorization: `Bearer ${teacher2.clerkUserId}` },
    });
    assert.equal(otherTeacherSubRead.status, 404);
    assert.equal(otherTeacherSubRead.json.error.code, 'OPEN_RESOURCE_NOT_FOUND');

    // Teacher creates a draft assessment (status: 'draft')
    const draftAssessRes = await apiRequest(`/open-submissions/${submissionId}/assessments`, {
      headers: { Authorization: `Bearer ${teacher1.clerkUserId}` },
      body: {
        operationKey: 'op_assess_draft_1',
        expectedSubmissionHeadRevision: 2,
        criterionScores: [
          { criterionId: 'pronunciation', score: 8.5, feedback: 'Tốt' },
          { criterionId: 'fluency', score: 9.0, feedback: 'Khá lưu loát' },
        ],
        overallFeedback: 'Bài làm rất tốt, cần chú ý thanh điệu nhẹ',
      },
    });
    assert.equal(draftAssessRes.status, 201);
    const assessmentId = draftAssessRes.json.data.assessmentId;

    // Student 1 reads submission while assessment is in draft state:
    // publishedAssessment MUST BE NULL (NO LEAKAGE OF PRELIMINARY SCORES/FEEDBACK!)
    const studentSubReadPending = await apiRequest(`/open-submissions/${submissionId}`, {
      headers: { Authorization: `Bearer ${student1.clerkUserId}` },
    });
    assert.equal(studentSubReadPending.status, 200);
    assert.equal(
      studentSubReadPending.json.data.publishedAssessment,
      null,
      'Pending assessment MUST NOT be revealed to student!'
    );

    // Teacher reads submission: can see draft assessment
    const teacherSubRead = await apiRequest(`/open-submissions/${submissionId}`, {
      headers: { Authorization: `Bearer ${teacher1.clerkUserId}` },
    });
    assert.equal(teacherSubRead.status, 200);
    assert.ok(teacherSubRead.json.data.assessment);
    assert.equal(teacherSubRead.json.data.publishedAssessment, null);

    // Teacher publishes assessment
    const publishAssessRes = await apiRequest(`/open-assessments/${assessmentId}/publish`, {
      headers: { Authorization: `Bearer ${teacher1.clerkUserId}` },
      body: {
        expectedRevision: 1,
        operationKey: 'op_pub_assess_1',
      },
    });
    assert.equal(publishAssessRes.status, 201);
    assert.equal(publishAssessRes.json.data.status, 'published');

    // Student 1 reads submission now: sees full published assessment!
    const studentSubReadPublished = await apiRequest(`/open-submissions/${submissionId}`, {
      headers: { Authorization: `Bearer ${student1.clerkUserId}` },
    });
    assert.equal(studentSubReadPublished.status, 200);
    assert.ok(studentSubReadPublished.json.data.publishedAssessment);
    assert.equal(studentSubReadPublished.json.data.publishedAssessment.displayTotal, '87.50');
    assert.equal(
      studentSubReadPublished.json.data.publishedAssessment.overallFeedback,
      'Bài làm rất tốt, cần chú ý thanh điệu nhẹ'
    );
  });

  // -------------------------------------------------------------------------
  // Test 10: Own submitted history preserved after leave/revocation (Group C)
  // -------------------------------------------------------------------------
  await t.test('Revoked student CAN STILL read their own submitted history (Group C)', async () => {
    // Revoke student 1 membership
    membershipsDb.set(`${student1.clerkUserId}_${classId1}`, {
      userId: student1.clerkUserId,
      classId: classId1,
      status: 'revoked',
    });

    // Student 1 attempts to create a new draft in the class -> 403 FORBIDDEN
    const newDraftRes = await apiRequest(`/open-activities/${activityId}/draft`, {
      headers: { Authorization: `Bearer ${student1.clerkUserId}` },
      body: { operationKey: 'op_after_revoke' },
    });
    assert.equal(newDraftRes.status, 403);

    // Student 1 reads their own submission history from before -> 200 SUCCESS!
    const ownHistoryRes = await apiRequest(`/open-submissions/${submissionId}/history`, {
      headers: { Authorization: `Bearer ${student1.clerkUserId}` },
    });
    assert.equal(ownHistoryRes.status, 200);
    assert.equal(ownHistoryRes.json.data.length, 1);
    assert.equal(ownHistoryRes.json.data[0].submissionId, submissionId);

    // Student 1 reads their own submission detail -> 200 SUCCESS!
    const ownSubRes = await apiRequest(`/open-submissions/${submissionId}`, {
      headers: { Authorization: `Bearer ${student1.clerkUserId}` },
    });
    assert.equal(ownSubRes.status, 200);
    assert.equal(ownSubRes.json.data.submissionId, submissionId);
  });

  // -------------------------------------------------------------------------
  // Test 11: Teacher Queue PII Audit Probe
  // -------------------------------------------------------------------------
  await t.test('Teacher queue contains only displayName and studentInternalRef (NO email/clerkUserId)', async () => {
    const queueRes = await apiRequest(`/classes/${classId1}/open-submissions`, {
      headers: { Authorization: `Bearer ${teacher1.clerkUserId}` },
    });
    assert.equal(queueRes.status, 200);
    assert.ok(queueRes.json.data.length >= 1);

    const item = queueRes.json.data[0];
    assert.ok(item.studentInternalRef, 'Must include student internal ObjectId ref');
    assert.ok(item.displayName, 'Must include student display name');

    // Audit raw JSON response string: MUST NOT contain student email or Clerk ID
    const rawJson = JSON.stringify(queueRes.json);
    assert.ok(!rawJson.includes(student1.email), 'Teacher queue MUST NOT expose student email!');
    assert.ok(!rawJson.includes(student1.clerkUserId), 'Teacher queue MUST NOT expose student clerkUserId!');
  });

  // -------------------------------------------------------------------------
  // Test 12: DTO Validation & Whitelisting & Schema Enforcement
  // -------------------------------------------------------------------------
  await t.test('DTO validation strictly rejects non-whitelisted fields, bad formats and out of bounds', async () => {
    // 12.1: Non-whitelisted field in body
    const nonWhitelisted = await apiRequest(`/classes/${classId1}/open-activities`, {
      headers: { Authorization: `Bearer ${teacher1.clerkUserId}` },
      body: {
        operationKey: 'op_valid_key',
        title: 'Title',
        kind: 'speaking',
        instructions: 'Do this',
        unknownHackerField: 'malicious',
      },
    });
    assert.equal(nonWhitelisted.status, 400);
    assert.equal(nonWhitelisted.json.error.code, 'VALIDATION_ERROR');

    // 12.2: Invalid ObjectId param
    const badParam = await apiRequest(`/open-activities/not-an-objectid`, {
      headers: { Authorization: `Bearer ${teacher1.clerkUserId}` },
    });
    assert.equal(badParam.status, 400);
    assert.equal(badParam.json.error.code, 'VALIDATION_ERROR');

    // 12.3: Invalid operationKey format
    const badKey = await apiRequest(`/open-activities/${activityId}/draft`, {
      headers: { Authorization: `Bearer ${student2.clerkUserId}` },
      body: { operationKey: 'invalid key with spaces!' },
    });
    assert.equal(badKey.status, 400);
    assert.equal(badKey.json.error.code, 'VALIDATION_ERROR');
  });

  // -------------------------------------------------------------------------
  // Test 13: Media Grant & Stream Header No-Store Audit
  // -------------------------------------------------------------------------
  await t.test('Media Grant issuance and streaming return proper no-store headers', async () => {
    // Student 2 issues media grant for valid asset
    const validAssetId2 = genId();
    assetsDb.set(validAssetId2, {
      _id: validAssetId2,
      ownerUserId: student2.clerkUserId,
      classId: new Types.ObjectId(classId1),
      purpose: 'submission_audio',
      status: 'ready',
    });

    // Create a draft for Student 2
    const draft2Res = await apiRequest(`/open-activities/${activityId}/draft`, {
      headers: { Authorization: `Bearer ${student2.clerkUserId}` },
      body: { operationKey: 'op_draft2_create' },
    });
    const draft2Id = draft2Res.json.data.draftId;
    draftsDb.get(draft2Id).content.audioAssetId = validAssetId2;
    assetsDb.get(validAssetId2).refs = [{ kind: 'draft', referenceId: draft2Id }];
    const gateway = app.get(OpenWorkService).gateway;
    gateway.registerFixture(validAssetId2, {kind:'audio',format:'mp3',codec:'mp3',mime:'audio/mpeg',bytes:4,checksum:'a'.repeat(64),durationSeconds:1,width:null,height:null}, Buffer.from([1,2,3,4]));

    const grantRes = await apiRequest(`/open-submission-assets/${validAssetId2}/grant`, {
      headers: { Authorization: `Bearer ${student2.clerkUserId}` },
      body: {
        referenceKind: 'draft',
        referenceId: draft2Id,
        purpose: 'playback',
      },
    });
    assert.equal(grantRes.status, 201);
    assert.ok(grantRes.json.data.opaqueTicket);
    assert.ok(grantRes.json.data.gatewayRoute);

    // Stream route
    const streamRes = await apiRequest(
      `/open-submission-assets/${validAssetId2}/stream?grantTicket=${grantRes.json.data.opaqueTicket}`,
      { headers: { Authorization: `Bearer ${student2.clerkUserId}` } }
    );
    assert.equal(streamRes.status, 200);
    assert.equal(streamRes.headers.get('content-type'), 'audio/mpeg');
    assert.equal(streamRes.headers.get('cache-control'), 'no-store, no-cache, must-revalidate, private');
  });
});
