import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import mongoose from 'mongoose';
import { UserSchema } from '../dist/users/schemas/user.schema.js';
import { LearningClassSchema } from '../dist/classes/schemas/class.schema.js';
import { ClassMembershipSchema } from '../dist/classes/schemas/membership.schema.js';
import { LessonSchema } from '../dist/lessons/schemas/lesson.schema.js';
import { LessonVersionSchema } from '../dist/lessons/schemas/lesson-version.schema.js';
import { ActivitySchema } from '../dist/lessons/schemas/activity.schema.js';
import { UsersRepository } from '../dist/users/users.repository.js';
import { ClassesRepository } from '../dist/classes/classes.repository.js';
import { MembershipsRepository } from '../dist/classes/memberships.repository.js';
import { ClassesService } from '../dist/classes/classes.service.js';
import { LessonsRepository } from '../dist/lessons/lessons.repository.js';
import { LessonVersionsRepository } from '../dist/lessons/lesson-versions.repository.js';
import { ActivitiesRepository } from '../dist/lessons/activities.repository.js';
import { LessonsService } from '../dist/lessons/lessons.service.js';
import { assertFixtureDatabase } from '../dist/database/database-config.js';

test('P2-03 Atlas lessons, version immutability, scope & publish validation in isolated namespace', { timeout: 60000 }, async () => {
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing production fixture.');
  process.loadEnvFile(new URL('../.env', import.meta.url));
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing production fixture.');

  const dbName = `kazhen_test_p203_${Date.now().toString(36)}_${randomBytes(3).toString('hex')}`;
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

  try {
    assert.equal(connection.name, dbName);
    assert.deepEqual(await connection.db.listCollections().toArray(), []);
    owned = true;

    // 1. Create collections and indexes on Atlas replica set
    const UserModel = connection.model('User', UserSchema);
    const ClassModel = connection.model('LearningClass', LearningClassSchema);
    const MembershipModel = connection.model('ClassMembership', ClassMembershipSchema);
    const LessonModel = connection.model('Lesson', LessonSchema);
    const LessonVersionModel = connection.model('LessonVersion', LessonVersionSchema);
    const ActivityModel = connection.model('Activity', ActivitySchema);

    await UserModel.createCollection();
    await UserModel.createIndexes();
    await ClassModel.createCollection();
    await ClassModel.createIndexes();
    await MembershipModel.createCollection();
    await MembershipModel.createIndexes();
    await LessonModel.createCollection();
    await LessonModel.createIndexes();
    await LessonVersionModel.createCollection();
    await LessonVersionModel.createIndexes();
    await ActivityModel.createCollection();
    await ActivityModel.createIndexes();

    // Verify declared indexes in MongoDB Atlas
    const lessonIndexes = await LessonModel.listIndexes();
    assert.ok(
      lessonIndexes.some((idx) => idx.key?.teacherId === 1 && idx.key?.status === 1),
      'lessons must have compound index on (teacherId, status)'
    );
    assert.ok(
      lessonIndexes.some(
        (idx) => idx.key?.scope === 1 && idx.key?.classId === 1 && idx.key?.status === 1
      ),
      'lessons must have compound index on (scope, classId, status)'
    );

    const versionIndexes = await LessonVersionModel.listIndexes();
    assert.ok(
      versionIndexes.some((idx) => idx.unique && idx.key?.lessonId === 1 && idx.key?.version === 1),
      'lessonversions must have unique compound index on (lessonId, version)'
    );

    const activityIndexes = await ActivityModel.listIndexes();
    assert.ok(
      activityIndexes.some((idx) => idx.key?.lessonVersionId === 1),
      'activities must have index on lessonVersionId'
    );

    recordedSteps.push({
      step: 'indexes_verified',
      lessonIndexes: lessonIndexes.map((i) => i.name),
      versionIndexes: versionIndexes.map((i) => i.name),
      activityIndexes: activityIndexes.map((i) => i.name),
    });

    // 2. Instantiate real repositories and services
    const usersRepo = new UsersRepository(UserModel);
    const classesRepo = new ClassesRepository(ClassModel);
    const membershipsRepo = new MembershipsRepository(MembershipModel);
    const classesService = new ClassesService(classesRepo, membershipsRepo, usersRepo);

    const lessonsRepo = new LessonsRepository(LessonModel);
    const lessonVersionsRepo = new LessonVersionsRepository(LessonVersionModel);
    const activitiesRepo = new ActivitiesRepository(ActivityModel);
    const lessonsService = new LessonsService(
      lessonsRepo,
      lessonVersionsRepo,
      activitiesRepo,
      classesRepo,
      classesService,
      { assertReadyForLesson: async () => {} }
    );

    // Seed test users
    await UserModel.create([
      {
        clerkUserId: 'teacher_atlas_1',
        role: 'teacher',
        displayName: 'Thầy Vương Atlas',
        locale: 'vi',
        status: 'active',
      },
      {
        clerkUserId: 'student_atlas_1',
        role: 'student',
        displayName: 'Học sinh Atlas 1',
        locale: 'vi',
        status: 'active',
      },
      {
        clerkUserId: 'student_atlas_2',
        role: 'student',
        displayName: 'Học sinh Atlas 2',
        locale: 'vi',
        status: 'active',
      },
    ]);

    // Seed class & approved membership for student 1
    const testClass = await classesRepo.create({
      teacherId: 'teacher_atlas_1',
      name: 'Lớp HSK 2 Nâng Cao',
      code: 'HSK202',
      status: 'active',
    });
    await membershipsRepo.create({
      userId: 'student_atlas_1',
      classId: testClass._id.toString(),
      status: 'approved',
      statusHistory: [{ status: 'approved', changedAt: new Date(), changedBy: 'teacher_atlas_1' }],
    });

    // 3. Test unique index: Concurrent insert of duplicate version throws E11000
    const dummyLessonId = new mongoose.Types.ObjectId().toString();
    const dupVersionResults = await Promise.allSettled([
      lessonVersionsRepo.create({
        lessonId: dummyLessonId,
        version: 1,
        title: 'Ver 1A',
        status: 'draft',
        visibility: 'public',
      }),
      lessonVersionsRepo.create({
        lessonId: dummyLessonId,
        version: 1,
        title: 'Ver 1B',
        status: 'draft',
        visibility: 'public',
      }),
    ]);
    const fulfilled = dupVersionResults.filter((r) => r.status === 'fulfilled');
    const rejected = dupVersionResults.filter((r) => r.status === 'rejected');
    assert.equal(fulfilled.length, 1, 'Only one identical version record must succeed');
    assert.equal(rejected.length, 1, 'Duplicate version must be rejected by unique index');
    assert.equal(rejected[0].reason.code, 11000, 'Duplicate version must fail with MongoDB E11000');
    recordedSteps.push({ step: 'unique_version_index_enforced', duplicateCode: 11000 });

    // 4. Create public lesson and verify draft status
    const createdLesson = await lessonsService.createLesson('teacher_atlas_1', {
      title: 'Hán tự cơ bản: Bộ thủ (部首)',
      description: 'Tìm hiểu 10 bộ thủ phổ biến nhất trong tiếng Trung',
      scope: 'public',
      content: {
        text: '人 (nhân), 口 (khẩu), 日 (nhật), 月 (nguyệt), 木 (mộc), 水 (thủy)',
        pinyin: 'rén, kǒu, rì, yuè, mù, shuǐ',
        translation: 'người, miệng, mặt trời, mặt trăng, cây, nước',
      },
    });
    assert.ok(createdLesson.id);
    assert.equal(createdLesson.status, 'draft');
    assert.equal(createdLesson.currentVersion, 1);
    assert.equal(createdLesson.publishedVersion, null);
    recordedSteps.push({ step: 'create_draft_lesson', lessonId: createdLesson.id });

    // 5. Add quiz activity to draft lesson
    const quizActivity = await lessonsService.addActivity('teacher_atlas_1', createdLesson.id, {
      type: 'quiz',
      title: 'Nhận diện bộ thủ',
      instructions: 'Chọn ý nghĩa đúng của bộ thủ',
      order: 1,
      units: [
        {
          id: 'u1',
          prompt: 'Bộ thủ 口 có nghĩa là gì?',
          options: ['Cái miệng', 'Mặt trời', 'Cái cây'],
          correctAnswer: 'Cái miệng',
          explanation: '', // Intentionally missing explanation to test publish rejection!
          requiresAudio: false,
        },
      ],
    });
    assert.ok(quizActivity.id);

    // 6. Publish validation rejects missing explanation
    await assert.rejects(
      () => lessonsService.publishLesson('teacher_atlas_1', createdLesson.id),
      (err) => err.status === 400 && err.response?.message?.includes('missing an explanation'),
      'Publish must reject when explanation is missing'
    );
    recordedSteps.push({ step: 'publish_rejected_missing_explanation' });

    // 7. Publish validation rejects missing required audio
    await lessonsService.updateActivity('teacher_atlas_1', createdLesson.id, quizActivity.id, {
      units: [
        {
          id: 'u1',
          prompt: 'Bộ thủ 口 có nghĩa là gì?',
          options: ['Cái miệng', 'Mặt trời', 'Cái cây'],
          correctAnswer: 'Cái miệng',
          explanation: '口 (kǒu) là bộ thủ tượng hình chỉ cái miệng.',
          requiresAudio: true, // Marked as requiring audio!
          audioAssetId: null, // But missing audioAssetId!
        },
      ],
    });
    await assert.rejects(
      () => lessonsService.publishLesson('teacher_atlas_1', createdLesson.id),
      (err) => err.status === 400 && err.response?.message?.includes('no audioAssetId is provided'),
      'Publish must reject when required audio is missing'
    );
    recordedSteps.push({ step: 'publish_rejected_missing_audio' });

    // Fix quiz audio
    await lessonsService.updateActivity('teacher_atlas_1', createdLesson.id, quizActivity.id, {
      units: [
        {
          id: 'u1',
          prompt: 'Bộ thủ 口 có nghĩa là gì?',
          options: ['Cái miệng', 'Mặt trời', 'Cái cây'],
          correctAnswer: 'Cái miệng',
          explanation: '口 (kǒu) là bộ thủ tượng hình chỉ cái miệng.',
          requiresAudio: true,
          audioAssetId: 'audio_kou_123',
        },
      ],
    });

    // 8. Publish validation rejects matching with < 2 pairs
    const invalidMatch = await lessonsService.addActivity('teacher_atlas_1', createdLesson.id, {
      type: 'matching',
      title: 'Ghép cặp bộ thủ',
      instructions: 'Ghép Hán tự với nghĩa',
      order: 2,
      units: [{ id: 'm1', prompt: '日', correctAnswer: 'Mặt trời' }],
    });
    await assert.rejects(
      () => lessonsService.publishLesson('teacher_atlas_1', createdLesson.id),
      (err) => err.status === 400 && err.response?.message?.includes('must have at least 2 pairs'),
      'Publish must reject matching activity with < 2 pairs'
    );
    recordedSteps.push({ step: 'publish_rejected_insufficient_matching_pairs' });

    // Delete invalid matching activity
    await lessonsService.deleteActivity('teacher_atlas_1', createdLesson.id, invalidMatch.id);

    // 9. Publish lesson successfully
    const published = await lessonsService.publishLesson('teacher_atlas_1', createdLesson.id);
    assert.equal(published.status, 'published');
    assert.equal(published.publishedVersion, 1);
    assert.ok(published.publishedAt);

    // Verify in real MongoDB document
    const lessonInDb = await LessonModel.findById(createdLesson.id);
    assert.equal(lessonInDb.status, 'published');
    assert.equal(lessonInDb.publishedVersion, 1);

    const version1InDb = await LessonVersionModel.findOne({
      lessonId: createdLesson.id,
      version: 1,
    });
    assert.equal(version1InDb.status, 'published');
    assert.ok(version1InDb.publishedAt);
    recordedSteps.push({ step: 'lesson_published_v1', publishedVersion: 1 });

    // 10. BR-05 Immutability: Published lesson cannot be modified directly
    await assert.rejects(
      () =>
        lessonsService.updateLesson('teacher_atlas_1', createdLesson.id, {
          title: 'Sửa trực tiếp tên v1',
        }),
      (err) => err.status === 400 && err.response?.message?.includes('cannot be modified directly'),
      'Direct modification of published lesson must be rejected'
    );

    // 11. Create new draft version (v2) and verify activities cloned
    const v2Draft = await lessonsService.createDraftVersion('teacher_atlas_1', createdLesson.id);
    assert.equal(v2Draft.version, 2);
    assert.equal(v2Draft.status, 'draft');

    // Query cloned activities in MongoDB
    const v2Activities = await ActivityModel.find({ lessonVersionId: v2Draft.lessonVersionId });
    assert.equal(v2Activities.length, 1);
    assert.equal(v2Activities[0].units[0].correctAnswer, 'Cái miệng');
    assert.notEqual(v2Activities[0]._id.toString(), quizActivity.id, 'Cloned activity must have new _id');

    // Modify v2 activity
    await ActivityModel.updateOne(
      { _id: v2Activities[0]._id },
      { $set: { title: 'Nhận diện bộ thủ (Bản V2 Mở Rộng)' } }
    );

    // VERIFY VERSION IMMUTABILITY (BR-05):
    // Version 1 activity in DB must be COMPLETELY UNCHANGED
    const v1ActivitiesInDb = await ActivityModel.find({ lessonVersionId: version1InDb._id.toString() });
    assert.equal(v1ActivitiesInDb.length, 1);
    assert.equal(v1ActivitiesInDb[0].title, 'Nhận diện bộ thủ'); // Original title intact!
    assert.equal(v1ActivitiesInDb[0]._id.toString(), quizActivity.id);
    recordedSteps.push({ step: 'version_immutability_verified', v1Untouched: true });

    // 12. Publish v2 -> older version 1 becomes archived
    const publishedV2 = await lessonsService.publishLesson('teacher_atlas_1', createdLesson.id);
    assert.equal(publishedV2.publishedVersion, 2);

    const v1AfterV2Publish = await LessonVersionModel.findOne({
      lessonId: createdLesson.id,
      version: 1,
    });
    assert.equal(v1AfterV2Publish.status, 'archived', 'Previous published version must become archived');

    const v2AfterPublish = await LessonVersionModel.findOne({
      lessonId: createdLesson.id,
      version: 2,
    });
    assert.equal(v2AfterPublish.status, 'published');
    recordedSteps.push({ step: 'v2_published_v1_archived', v1Status: 'archived', v2Status: 'published' });

    // 13. Scope and Content Authorization check (BR-04 & BR-05)
    // Teacher creates class-scoped lesson
    const classLesson = await lessonsService.createLesson('teacher_atlas_1', {
      title: 'Bài tập riêng lớp HSK 2',
      scope: 'class',
      classId: testClass._id.toString(),
    });
    await lessonsService.addActivity('teacher_atlas_1', classLesson.id, {
      type: 'quiz',
      title: 'Quiz Riêng Lớp',
      units: [
        {
          id: 'cu1',
          prompt: 'Câu hỏi riêng?',
          options: ['A', 'B'],
          correctAnswer: 'A',
          explanation: 'Giải thích lớp riêng.',
        },
      ],
    });
    await lessonsService.publishLesson('teacher_atlas_1', classLesson.id);

    // Guest accessing class lesson -> 403 Forbidden
    await assert.rejects(
      () => lessonsService.getLesson(null, null, classLesson.id),
      (err) => err.status === 403,
      'Guest must be forbidden from class-scoped lesson'
    );

    // Student 2 (not enrolled in class) -> 403 Forbidden
    await assert.rejects(
      () => lessonsService.getLesson('student_atlas_2', 'student', classLesson.id),
      (err) => err.status === 403,
      'Non-enrolled student must be forbidden from class-scoped lesson'
    );

    // Student 1 (approved member) -> 200 OK
    const memberAccess = await lessonsService.getLesson('student_atlas_1', 'student', classLesson.id);
    assert.equal(memberAccess.id, classLesson.id);
    assert.equal(memberAccess.title, 'Bài tập riêng lớp HSK 2');
    recordedSteps.push({ step: 'scope_and_membership_authorization_verified' });

    // 14. Archive lesson
    const archivedResult = await lessonsService.archiveLesson('teacher_atlas_1', createdLesson.id);
    assert.equal(archivedResult.status, 'archived');

    const archivedInDb = await LessonModel.findById(createdLesson.id);
    assert.equal(archivedInDb.status, 'archived');

    await assert.rejects(
      () => lessonsService.publishLesson('teacher_atlas_1', createdLesson.id),
      (err) => err.status === 400 && err.response?.message?.includes('Cannot publish an archived lesson'),
      'Cannot publish an archived lesson'
    );
    recordedSteps.push({ step: 'archive_lesson_verified', status: 'archived' });

    passed = true;
  } finally {
    if (owned) {
      await connection.dropDatabase();
      cleaned = true;
    }
    await connection.close();
  }

  assert.equal(passed, true, 'All Atlas lessons & versions checks must pass');
  assert.equal(cleaned, true, 'Test database must be cleaned up');

  await writeFile(
    new URL('../../../docs/validation/P2-03-db-evidence.json', import.meta.url),
    JSON.stringify(
      {
        scope: 'P2-03 MongoDB Atlas Replica Set live validation for lessons, version immutability, scope isolation, and publish validation (BR-05, FR-12, BR-04)',
        recordedAt: new Date().toISOString(),
        database: dbName,
        passed,
        steps: recordedSteps,
      },
      null,
      2
    )
  );
});
