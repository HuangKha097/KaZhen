import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomBytes } from 'node:crypto';
import { v2 as cloudinary } from 'cloudinary';
import { writeFile } from 'node:fs/promises';
import mongoose from 'mongoose';
import { UserSchema } from '../dist/users/schemas/user.schema.js';
import { LearningClassSchema } from '../dist/classes/schemas/class.schema.js';
import { ClassMembershipSchema } from '../dist/classes/schemas/membership.schema.js';
import { LessonSchema } from '../dist/lessons/schemas/lesson.schema.js';
import { LessonVersionSchema } from '../dist/lessons/schemas/lesson-version.schema.js';
import { ActivitySchema } from '../dist/lessons/schemas/activity.schema.js';
import { MediaAssetSchema } from '../dist/media/schemas/media-asset.schema.js';
import { MediaGrantSchema } from '../dist/media/schemas/media-grant.schema.js';
import { UsersRepository } from '../dist/users/users.repository.js';
import { ClassesRepository } from '../dist/classes/classes.repository.js';
import { MembershipsRepository } from '../dist/classes/memberships.repository.js';
import { LessonVersionsRepository } from '../dist/lessons/lesson-versions.repository.js';
import { ActivitiesRepository } from '../dist/lessons/activities.repository.js';
import { MediaService } from '../dist/media/media.service.js';
import { assertFixtureDatabase } from '../dist/database/database-config.js';

test('V2-P3-01 V1 Atlas media regression: actual Cloudinary audio, indexes, membership & cleanup', { timeout: 180000 }, async () => {
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing production fixture.');
  process.loadEnvFile(new URL('../.env', import.meta.url));
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing production fixture.');

  const dbName = `kazhen_test_v2p301m_${Date.now().toString(36)}_${randomBytes(3).toString('hex')}`;
  assert.notEqual(dbName, process.env.MONGODB_DB_NAME);
  assertFixtureDatabase(dbName, { NODE_ENV: 'test', ENABLE_DB_FIXTURES: 'true' });

  const connection = await mongoose.createConnection(process.env.MONGODB_URI, {
    dbName,
    autoCreate: false,
    autoIndex: false,
    serverSelectionTimeoutMS: 15000,
  }).asPromise();

  let owned = false;
  let passed = false;
  let cleaned = false;
  const recordedSteps = [];
  const providerAssets = [];

  try {
    assert.equal(connection.name, dbName);
    assert.deepEqual(await connection.db.listCollections().toArray(), []);
    owned = true;

    // 1. Create collections and real indexes on Atlas replica set
    const UserModel = connection.model('User', UserSchema);
    const ClassModel = connection.model('LearningClass', LearningClassSchema);
    const MembershipModel = connection.model('ClassMembership', ClassMembershipSchema);
    const LessonModel = connection.model('Lesson', LessonSchema);
    const VersionModel = connection.model('LessonVersion', LessonVersionSchema);
    const ActivityModel = connection.model('Activity', ActivitySchema);
    const AssetModel = connection.model('MediaAsset', MediaAssetSchema);
    const GrantModel = connection.model('MediaGrant', MediaGrantSchema);

    await UserModel.createCollection();
    await UserModel.createIndexes();
    await ClassModel.createCollection();
    await ClassModel.createIndexes();
    await MembershipModel.createCollection();
    await MembershipModel.createIndexes();
    await LessonModel.createCollection();
    await LessonModel.createIndexes();
    await VersionModel.createCollection();
    await VersionModel.createIndexes();
    await ActivityModel.createCollection();
    await ActivityModel.createIndexes();
    await AssetModel.createCollection();
    await AssetModel.createIndexes();
    await GrantModel.createCollection();
    await GrantModel.createIndexes();

    const assetIndexes = await AssetModel.listIndexes();
    assert.ok(assetIndexes.some((idx) => idx.unique && idx.key?.assetId === 1), 'mediaassets must have unique assetId index');
    assert.ok(assetIndexes.some((idx) => idx.key?.ownerId === 1 && idx.key?.status === 1), 'mediaassets must have (ownerId, status) index');

    const grantIndexes = await GrantModel.listIndexes();
    assert.ok(grantIndexes.some((idx) => idx.unique && idx.key?.grantTicket === 1), 'mediagrants must have unique grantTicket index');

    recordedSteps.push({
      step: 'COLLECTIONS_AND_INDEXES_INITIALIZED',
      dbName,
      assetIndexes: assetIndexes.map((i) => i.name),
      grantIndexes: grantIndexes.map((i) => i.name),
    });

    // 2. Instantiate real repositories on top of live isolated test connection
    const usersRepo = new UsersRepository(UserModel);
    const classesRepo = new ClassesRepository(ClassModel);
    const membershipsRepo = new MembershipsRepository(MembershipModel);
    const versionsRepo = new LessonVersionsRepository(VersionModel);
    const activitiesRepo = new ActivitiesRepository(ActivityModel);

    const mediaService = new MediaService(
      AssetModel,
      GrantModel,
      MembershipModel,
      classesRepo,
      membershipsRepo,
      usersRepo,
      versionsRepo,
      activitiesRepo
    );
    // Cloudinary may return 423 while a derived MP3 is being generated.
    // This is fixture readiness, not a playback pass: only actual 200/206
    // bytes below satisfy audio assertions. No other error is retried.
    async function streamWhenReady(...args) {
      for (let retry = 0; ; retry++) {
        try { return await mediaService.streamAudio(...args); }
        catch (error) {
          if (retry >= 10 || error.getResponse?.().message !== 'Upstream media server returned status 423') throw error;
          recordedSteps.push({ step: 'DERIVED_AUDIO_PENDING', upstreamStatus: 423, retry: retry + 1, waitMs: 3000 });
          await new Promise(resolve => setTimeout(resolve, 3000));
        }
      }
    }

    // 3. Seed real Users & Class on Atlas
    const teacherId = `teacher_atlas_${randomBytes(4).toString('hex')}`;
    const studentApprovedId = `student_approved_${randomBytes(4).toString('hex')}`;
    const studentPendingId = `student_pending_${randomBytes(4).toString('hex')}`;
    const studentRevokedId = `student_revoked_${randomBytes(4).toString('hex')}`;
    const studentLeftId = `student_left_${randomBytes(4).toString('hex')}`;
    const studentOtherId = `student_other_${randomBytes(4).toString('hex')}`;

    await UserModel.create([
      { clerkUserId: teacherId, role: 'teacher', displayName: 'Thầy Giáo Atlas', locale: 'vi', status: 'active' },
      { clerkUserId: studentApprovedId, role: 'student', displayName: 'Học Sinh Đã Duyệt', locale: 'vi', status: 'active' },
      { clerkUserId: studentPendingId, role: 'student', displayName: 'Học Sinh Đang Chờ', locale: 'vi', status: 'active' },
      { clerkUserId: studentRevokedId, role: 'student', displayName: 'Học Sinh Bị Thu Hồi', locale: 'vi', status: 'active' },
      { clerkUserId: studentLeftId, role: 'student', displayName: 'Học Sinh Đã Rời', locale: 'vi', status: 'active' },
      { clerkUserId: studentOtherId, role: 'student', displayName: 'Học Sinh Ngoài Lớp', locale: 'vi', status: 'active' },
    ]);

    const classRecord = await ClassModel.create({
      teacherId,
      name: 'Lớp Atlas Media HSK',
      code: `M${randomBytes(2).toString('hex').toUpperCase()}`,
      status: 'active',
    });
    const classId = classRecord._id.toString();

    // Seed real class memberships
    await MembershipModel.create([
      { classId, userId: studentApprovedId, status: 'approved', statusHistory: [] },
      { classId, userId: studentPendingId, status: 'pending', statusHistory: [] },
      { classId, userId: studentRevokedId, status: 'revoked', statusHistory: [] },
      { classId, userId: studentLeftId, status: 'left', statusHistory: [] },
    ]);

    recordedSteps.push({
      step: 'ENTITIES_SEEDED',
      classId,
      teacherId,
      students: [studentApprovedId, studentPendingId, studentRevokedId, studentLeftId, studentOtherId],
    });

    // 4. Test Teacher Role Resolution & Class Ownership
    const isTeacher = await mediaService.verifyTeacherRole(teacherId);
    assert.equal(isTeacher, true, 'teacherId must be verified as teacher');

    const isStudent = await mediaService.verifyTeacherRole(studentApprovedId);
    assert.equal(isStudent, false, 'student must NOT be verified as teacher');

    const ownsClass = await mediaService.verifyClassOwnership(teacherId, classId);
    assert.equal(ownsClass, true, 'teacher must own created class');

    await assert.rejects(
      async () => mediaService.verifyClassOwnership(studentApprovedId, classId),
      (err) => err.status === 403,
      'non-owner must be rejected with 403'
    );

    // Actual one-second PCM tone. A missing asset/404 can never satisfy playback.
    const sampleRate = 8000;
    const wav = Buffer.alloc(44 + sampleRate * 2);
    wav.write('RIFF', 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVE', 8);
    wav.write('fmt ', 12); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20);
    wav.writeUInt16LE(1, 22); wav.writeUInt32LE(sampleRate, 24);
    wav.writeUInt32LE(sampleRate * 2, 28); wav.writeUInt16LE(2, 32);
    wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(sampleRate * 2, 40);
    for (let i = 0; i < sampleRate; i++) wav.writeInt16LE(Math.round(3000 * Math.sin(2 * Math.PI * 440 * i / sampleRate)), 44 + i * 2);
    const classAsset = await mediaService.uploadAudio(wav, 'audio/wav', { ownerId: teacherId, classId, scope: 'class' });
    providerAssets.push(classAsset.publicId);
    const publicAsset = await mediaService.uploadAudio(wav, 'audio/wav', { ownerId: teacherId, scope: 'public' });
    providerAssets.push(publicAsset.publicId);
    const classAssetId = classAsset.assetId;
    const publicAssetId = publicAsset.assetId;
    await assert.rejects(AssetModel.create({ ...classAsset.toObject(), _id: undefined }), err => err.code === 11000, 'actual assetId unique index rejects duplicates');

    recordedSteps.push({
      step: 'MEDIA_ASSETS_CREATED',
      classAssetId,
      publicAssetId,
    });

    // 6. Test Real Membership Verification for Playback Grants (FR-13, BR-04)
    // 6.1 Approved student gets grant ticket
    const grantApproved = await mediaService.grantAccess(classAssetId, studentApprovedId);
    assert.ok(grantApproved.grantTicket);
    assert.ok(grantApproved.expiresAt > new Date());
    assert.ok(grantApproved.streamUrl.includes(grantApproved.grantTicket));

    const grantRecord = await GrantModel.findOne({ grantTicket: grantApproved.grantTicket });
    assert.ok(grantRecord);
    assert.equal(grantRecord.userId, studentApprovedId);
    await assert.rejects(GrantModel.create({ ...grantRecord.toObject(), _id: undefined }), err => err.code === 11000, 'actual grantTicket unique index rejects duplicates');

    for (const range of [undefined, 'bytes=0-100']) {
      const playback = await streamWhenReady(classAssetId, grantApproved.grantTicket, undefined, range);
      assert.equal(playback.status, range ? 206 : 200);
      assert.equal(playback.headers['Content-Type'], 'audio/mpeg');
      const chunks = [];
      for await (const chunk of playback.stream) chunks.push(Buffer.from(chunk));
      const payload = Buffer.concat(chunks);
      assert.ok(payload.length > 100, 'actual audio bytes required');
      if (range) {
        assert.equal(payload.length, 101);
        assert.match(playback.headers['Content-Range'], /^bytes 0-100\/\d+$/);
      }
      recordedSteps.push({ step: 'REAL_AUDIO_STREAM', status: playback.status, bytes: payload.length, range: range ?? null });
    }

    // 6.2 Pending student denied with 403
    await assert.rejects(
      async () => mediaService.grantAccess(classAssetId, studentPendingId),
      (err) => err.status === 403 && err.message.includes('pending'),
      'pending student must be rejected with 403'
    );

    // 6.3 Revoked student denied with 403
    await assert.rejects(
      async () => mediaService.grantAccess(classAssetId, studentRevokedId),
      (err) => err.status === 403 && err.message.includes('revoked'),
      'revoked student must be rejected with 403'
    );

    // 6.4 Left student denied with 403
    await assert.rejects(
      async () => mediaService.grantAccess(classAssetId, studentLeftId),
      (err) => err.status === 403 && err.message.includes('ended'),
      'left student must be rejected with 403'
    );

    // 6.5 Non-member denied with 403
    await assert.rejects(
      async () => mediaService.grantAccess(classAssetId, studentOtherId),
      (err) => err.status === 403 && err.message.includes('not a member'),
      'non-member student must be rejected with 403'
    );

    // 6.6 Teacher owner gets grant
    const grantTeacher = await mediaService.grantAccess(classAssetId, teacherId);
    assert.ok(grantTeacher.grantTicket);

    // 6.7 Public asset accessible to anyone
    const grantPublicOther = await mediaService.grantAccess(publicAssetId, studentOtherId);
    assert.ok(grantPublicOther.grantTicket);
    const publicPlayback = await streamWhenReady(publicAssetId, grantPublicOther.grantTicket);
    assert.equal(publicPlayback.status, 200);
    const publicChunks = [];
    for await (const chunk of publicPlayback.stream) publicChunks.push(Buffer.from(chunk));
    assert.ok(Buffer.concat(publicChunks).length > 100, 'public scope must return actual audio through a valid grant');

    recordedSteps.push({
      step: 'ACCESS_CONTROLS_VERIFIED_ON_ATLAS',
      approvedGrantPersisted: grantRecord.userId === studentApprovedId,
      teacherGrantIssued: Boolean(grantTeacher.grantTicket),
    });

    // 7. Test Instant Revocation Enforcement (14A / BR-04)
    // Create student who is currently approved and has an active grant
    const liveRevokeStudentId = `student_live_revoke_${randomBytes(4).toString('hex')}`;
    await UserModel.create({ clerkUserId: liveRevokeStudentId, role: 'student', displayName: 'Test Instant Revoke', locale: 'vi', status: 'active' });
    await MembershipModel.create({ classId, userId: liveRevokeStudentId, status: 'approved', statusHistory: [] });

    const activeGrant = await mediaService.grantAccess(classAssetId, liveRevokeStudentId);
    assert.ok(activeGrant.grantTicket);

    // Verify access is allowed while approved
    const classAssetDoc = await AssetModel.findOne({ assetId: classAssetId });
    const accessBefore = await mediaService.checkUserAccess(classAssetDoc, liveRevokeStudentId);
    assert.equal(accessBefore.allowed, true);

    // Teacher revokes student membership in live database
    await MembershipModel.updateOne({ classId, userId: liveRevokeStudentId }, { $set: { status: 'revoked' } });

    // Live access check must immediately return false (instant revocation)
    const accessAfter = await mediaService.checkUserAccess(classAssetDoc, liveRevokeStudentId);
    assert.equal(accessAfter.allowed, false);
    assert.ok(accessAfter.reason.includes('revoked'));

    // Attempting to renew active grant ticket after revocation must fail with 403
    await assert.rejects(
      async () => mediaService.renewGrant(activeGrant.grantTicket, liveRevokeStudentId),
      (err) => err.status === 403,
      'renew after revocation must be blocked with 403'
    );
    await assert.rejects(mediaService.streamAudio(classAssetId, activeGrant.grantTicket), err => err.status === 403, 'existing playback ticket loses private access immediately');

    recordedSteps.push({
      step: 'INSTANT_REVOCATION_VERIFIED_ON_ATLAS',
      studentId: liveRevokeStudentId,
    });

    // 8. Test Unlinked Media Cleanup Algorithm (24h Retention Rule)
    const linkedLessonAssetId = `kazhen_audio/linked_lesson_${randomBytes(4).toString('hex')}`;
    const linkedActivityAssetId = `kazhen_audio/linked_act_${randomBytes(4).toString('hex')}`;
    const unlinkedAssetId = `kazhen_audio/unlinked_${randomBytes(4).toString('hex')}`;

    // Create 3 assets in Atlas
    await AssetModel.create([
      {
        assetId: linkedLessonAssetId,
        publicId: linkedLessonAssetId,
        ownerId: teacherId,
        format: 'mp3',
        duration: 10,
        bytes: 1000,
        scope: 'public',
        status: 'ready',
        authenticatedMp3PublicId: linkedLessonAssetId,
        createdAt: new Date(Date.now() - 30 * 3600 * 1000), // 30h old
      },
      {
        assetId: linkedActivityAssetId,
        publicId: linkedActivityAssetId,
        ownerId: teacherId,
        format: 'mp3',
        duration: 10,
        bytes: 1000,
        scope: 'public',
        status: 'ready',
        authenticatedMp3PublicId: linkedActivityAssetId,
        createdAt: new Date(Date.now() - 30 * 3600 * 1000), // 30h old
      },
      {
        assetId: unlinkedAssetId,
        publicId: unlinkedAssetId,
        ownerId: teacherId,
        format: 'mp3',
        duration: 10,
        bytes: 1000,
        scope: 'public',
        status: 'ready',
        authenticatedMp3PublicId: unlinkedAssetId,
        createdAt: new Date(Date.now() - 30 * 3600 * 1000), // 30h old (unlinked)
      },
    ]);

    // Create LessonVersion referencing linkedLessonAssetId
    const lesson = await LessonModel.create({
      teacherId,
      title: 'Bài test media Atlas',
      slug: `lesson-media-${randomBytes(3).toString('hex')}`,
      scope: 'public',
      status: 'draft',
      currentVersion: 1,
    });

    const version = await VersionModel.create({
      lessonId: lesson._id.toString(),
      version: 1,
      status: 'draft',
      title: 'V1 nháp',
      visibility: 'public',
      content: { text: 'Nội dung', audioAssetId: linkedLessonAssetId },
    });

    // Create Activity referencing linkedActivityAssetId
    await ActivityModel.create({
      lessonVersionId: version._id.toString(),
      type: 'quiz',
      title: 'Hoạt động nghe',
      order: 1,
      units: [
        {
          id: 'u_1',
          prompt: 'Nghe và chọn đáp án',
          audioAssetId: linkedActivityAssetId,
          options: ['A', 'B'],
          correctAnswer: 'A',
          explanation: 'Giải thích',
          requiresAudio: true,
        },
      ],
    });

    // Verify distinct extraction
    const vIds = await versionsRepo.getAllReferencedAudioIds();
    assert.ok(vIds.includes(linkedLessonAssetId));

    const actIds = await activitiesRepo.getAllReferencedAudioIds();
    assert.ok(actIds.includes(linkedActivityAssetId));

    // Run cleanup for assets older than 24h
    const cleanupResult = await mediaService.cleanupUnlinkedAssets(24);
    assert.ok(cleanupResult.deletedAssetIds.includes(unlinkedAssetId), 'unlinked asset must be deleted');
    assert.equal(cleanupResult.deletedAssetIds.includes(linkedLessonAssetId), false, 'linked lesson asset must NOT be deleted');
    assert.equal(cleanupResult.deletedAssetIds.includes(linkedActivityAssetId), false, 'linked activity asset must NOT be deleted');

    // Verify persistence in Atlas
    const unlinkedDoc = await AssetModel.findOne({ assetId: unlinkedAssetId });
    assert.equal(unlinkedDoc, null, 'unlinked asset must be gone from Atlas');

    const linkedLessonDoc = await AssetModel.findOne({ assetId: linkedLessonAssetId });
    assert.ok(linkedLessonDoc, 'linked lesson asset must remain in Atlas');

    const linkedActDoc = await AssetModel.findOne({ assetId: linkedActivityAssetId });
    assert.ok(linkedActDoc, 'linked activity asset must remain in Atlas');

    recordedSteps.push({
      step: 'UNLINKED_CLEANUP_VERIFIED_ON_ATLAS',
      deletedCount: cleanupResult.deletedCount,
      deletedAssetIds: cleanupResult.deletedAssetIds,
    });

    // 9. Inspect Quotas Usage on Atlas
    const quotaUsage = await mediaService.getQuotaUsage();
    assert.equal(quotaUsage.totalAssets, 4);
    assert.equal(quotaUsage.totalBytes, classAsset.bytes + publicAsset.bytes + 2000);

    recordedSteps.push({
      step: 'QUOTA_USAGE_MEASURED',
      totalAssets: quotaUsage.totalAssets,
      totalBytes: quotaUsage.totalBytes,
    });

    passed = true;
  } finally {
    try {
      const removals = await Promise.allSettled(providerAssets.map(async publicId => {
        const destroyed = await cloudinary.uploader.destroy(publicId, { resource_type: 'video', type: 'authenticated' });
        assert.equal(destroyed.result, 'ok', 'owned provider asset cleanup must succeed');
      }));
      for (const removal of removals) if (removal.status === 'rejected') throw removal.reason;
    } finally {
      try {
        if (owned) {
          assert.equal(connection.name, dbName);
          assertFixtureDatabase(dbName, { NODE_ENV: 'test', ENABLE_DB_FIXTURES: 'true' });
          await connection.dropDatabase();
          cleaned = true;
          assert.deepEqual(await connection.db.listCollections().toArray(), []);
        }
      } finally { await connection.close(); }
    }
  }

  assert.equal(passed, true, 'Live Atlas integration tests must pass');
  assert.equal(cleaned, true, 'Test database must be dropped');

  // Save evidence
  const evidence = {
    ticket: 'V2-P3-01',
    timestamp: new Date().toISOString(),
    status: 'PASSED',
    testDatabase: dbName,
    cleaned: true,
    providerAssetsRemoved: providerAssets.length,
    steps: recordedSteps,
  };
  await writeFile(
    new URL('../../../docs/validation/V2-P3-01-v1-media-db-evidence.json', import.meta.url),
    JSON.stringify(evidence, null, 2) + '\n'
  );
});
