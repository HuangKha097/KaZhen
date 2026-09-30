import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import mongoose from 'mongoose';
import { UserSchema } from '../dist/users/schemas/user.schema.js';
import { LearningClassSchema } from '../dist/classes/schemas/class.schema.js';
import { ClassMembershipSchema } from '../dist/classes/schemas/membership.schema.js';
import { UsersRepository } from '../dist/users/users.repository.js';
import { ClassesRepository } from '../dist/classes/classes.repository.js';
import { MembershipsRepository } from '../dist/classes/memberships.repository.js';
import { ClassesService } from '../dist/classes/classes.service.js';
import { assertFixtureDatabase } from '../dist/database/database-config.js';

test('P2-01 Atlas classes & memberships lifecycle and content access in isolated namespace', { timeout: 60000 }, async () => {
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing production fixture.');
  process.loadEnvFile(new URL('../.env', import.meta.url));
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing production fixture.');

  const dbName = `kazhen_test_p201_${Date.now().toString(36)}_${randomBytes(3).toString('hex')}`;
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

    // 1. Create collections and real unique indexes on Atlas replica set
    const UserModel = connection.model('User', UserSchema);
    const ClassModel = connection.model('LearningClass', LearningClassSchema);
    const MembershipModel = connection.model('ClassMembership', ClassMembershipSchema);

    await UserModel.createCollection();
    await UserModel.createIndexes();
    await ClassModel.createCollection();
    await ClassModel.createIndexes();
    await MembershipModel.createCollection();
    await MembershipModel.createIndexes();

    const classIndexes = await ClassModel.listIndexes();
    assert.ok(classIndexes.some((idx) => idx.unique && idx.key?.code === 1), 'classes must have unique code index');

    const membershipIndexes = await MembershipModel.listIndexes();
    assert.ok(
      membershipIndexes.some(
        (idx) => idx.unique && idx.key?.classId === 1 && idx.key?.userId === 1
      ),
      'classmemberships must have unique compound index on (classId, userId)'
    );

    const usersRepo = new UsersRepository(UserModel);
    const classesRepo = new ClassesRepository(ClassModel);
    const membershipsRepo = new MembershipsRepository(MembershipModel);
    const classesService = new ClassesService(classesRepo, membershipsRepo, usersRepo);

    // 2. Race condition: concurrent class creation with identical code
    const duplicateCodeResults = await Promise.allSettled(
      Array.from({ length: 5 }, (_, i) =>
        classesRepo.create({
          teacherId: 'teacher_race_1',
          name: `Lớp Race ${i}`,
          code: 'RACE88',
          status: 'active',
        })
      )
    );
    const codeSuccess = duplicateCodeResults.filter((r) => r.status === 'fulfilled');
    const codeDuplicate = duplicateCodeResults.filter(
      (r) => r.status === 'rejected' && r.reason?.code === 11000
    );
    assert.equal(codeSuccess.length, 1, 'Only 1 class creation should succeed with unique code');
    assert.equal(codeDuplicate.length, 4, '4 concurrent class creations must fail with E11000');
    recordedSteps.push({ step: 'class_code_race', successCount: codeSuccess.length, duplicateCount: codeDuplicate.length });

    // 3. Race condition: concurrent memberships creation for same (classId, userId)
    const winningClass = codeSuccess[0].value;
    const winningClassId = winningClass._id.toString();

    const duplicateMembershipResults = await Promise.allSettled(
      Array.from({ length: 5 }, () =>
        membershipsRepo.create({
          classId: winningClassId,
          userId: 'student_race_1',
          status: 'pending',
          statusHistory: [{ status: 'pending', changedAt: new Date(), changedBy: 'student_race_1' }],
        })
      )
    );
    const memSuccess = duplicateMembershipResults.filter((r) => r.status === 'fulfilled');
    const memDuplicate = duplicateMembershipResults.filter(
      (r) => r.status === 'rejected' && r.reason?.code === 11000
    );
    assert.equal(memSuccess.length, 1, 'Only 1 membership creation should succeed for same (classId, userId)');
    assert.equal(memDuplicate.length, 4, '4 concurrent membership joins must fail with E11000');
    recordedSteps.push({ step: 'membership_race', successCount: memSuccess.length, duplicateCount: memDuplicate.length });

    // 4. Seed user profiles
    await UserModel.create([
      { clerkUserId: 'teacher_atlas_1', role: 'teacher', locale: 'vi', displayName: 'Thầy Giáo Viên', status: 'active' },
      { clerkUserId: 'student_atlas_1', role: 'student', locale: 'vi', displayName: 'Học Sinh An', status: 'active' },
      { clerkUserId: 'student_atlas_2', role: 'student', locale: 'en', displayName: 'Học Sinh Bích', status: 'active' },
    ]);

    // 5. Teacher creates a class
    const createdClass = await classesService.createClass('teacher_atlas_1', {
      name: 'Tiếng Trung Atlas K1',
      code: 'ATLAS1',
    });
    assert.equal(createdClass.name, 'Tiếng Trung Atlas K1');
    assert.equal(createdClass.code, 'ATLAS1');
    assert.equal(createdClass.teacherId, 'teacher_atlas_1');
    assert.equal(createdClass.status, 'active');
    recordedSteps.push({ step: 'create_class', classId: createdClass.id, code: createdClass.code });

    // 6. Students join class -> pending
    const joinResult1 = await classesService.joinClass('student_atlas_1', 'atlas1');
    assert.equal(joinResult1.status, 'pending');
    assert.equal(joinResult1.reapplication, false);

    const joinResult2 = await classesService.joinClass('student_atlas_2', 'ATLAS1');
    assert.equal(joinResult2.status, 'pending');
    recordedSteps.push({ step: 'students_joined_pending', student1: joinResult1.status, student2: joinResult2.status });

    // 7. Verify content access while pending
    const accessTeacher = await classesService.canAccessClassContent('teacher_atlas_1', createdClass.id);
    const accessPending1 = await classesService.canAccessClassContent('student_atlas_1', createdClass.id);
    const accessPending2 = await classesService.canAccessClassContent('student_atlas_2', createdClass.id);
    const accessOther = await classesService.canAccessClassContent('unrelated_user', createdClass.id);

    assert.equal(accessTeacher, true, 'Teacher must have content access');
    assert.equal(accessPending1, false, 'Pending student 1 must NOT have content access');
    assert.equal(accessPending2, false, 'Pending student 2 must NOT have content access');
    assert.equal(accessOther, false, 'Unrelated user must NOT have content access');
    recordedSteps.push({ step: 'content_access_pending', accessTeacher, accessPending1, accessPending2, accessOther });

    // 8. Teacher approves student 1
    const approveResult = await classesService.decideMembership(
      'teacher_atlas_1',
      createdClass.id,
      'student_atlas_1',
      'approved'
    );
    assert.equal(approveResult.status, 'approved');
    assert.equal(approveResult.statusHistory.length, 2);
    assert.equal(approveResult.statusHistory[1].status, 'approved');
    assert.equal(approveResult.statusHistory[1].changedBy, 'teacher_atlas_1');

    // Content access check for approved student
    const accessApproved1 = await classesService.canAccessClassContent('student_atlas_1', createdClass.id);
    assert.equal(accessApproved1, true, 'Approved student must have content access');
    recordedSteps.push({ step: 'approve_student_1', status: approveResult.status, hasContentAccess: accessApproved1 });

    // 9. Student 1 leaves class -> status left, loses access
    const leaveResult = await classesService.leaveClass('student_atlas_1', createdClass.id);
    assert.equal(leaveResult.status, 'left');
    assert.equal(leaveResult.statusHistory.length, 3);
    assert.equal(leaveResult.statusHistory[2].status, 'left');

    const accessLeft1 = await classesService.canAccessClassContent('student_atlas_1', createdClass.id);
    assert.equal(accessLeft1, false, 'Left student must lose content access');
    recordedSteps.push({ step: 'student_leaves_class', status: leaveResult.status, hasContentAccess: accessLeft1 });

    // 10. Student 1 re-applies -> status pending
    const reapplyResult = await classesService.joinClass('student_atlas_1', 'ATLAS1');
    assert.equal(reapplyResult.status, 'pending');
    assert.equal(reapplyResult.reapplication, true);

    const membershipAfterReapply = await membershipsRepo.find('student_atlas_1', createdClass.id);
    assert.equal(membershipAfterReapply.status, 'pending');
    assert.equal(membershipAfterReapply.statusHistory.length, 4);

    // Teacher approves student 1 again, then revokes
    await classesService.decideMembership('teacher_atlas_1', createdClass.id, 'student_atlas_1', 'approved');
    const revokeResult = await classesService.decideMembership(
      'teacher_atlas_1',
      createdClass.id,
      'student_atlas_1',
      'revoked'
    );
    assert.equal(revokeResult.status, 'revoked');

    const accessRevoked1 = await classesService.canAccessClassContent('student_atlas_1', createdClass.id);
    assert.equal(accessRevoked1, false, 'Revoked student must lose content access');
    recordedSteps.push({ step: 'revoke_student_1', status: revokeResult.status, hasContentAccess: accessRevoked1 });

    // 11. Teacher views class members list with profiles
    const membersList = await classesService.listClassMembers('teacher_atlas_1', createdClass.id);
    assert.equal(membersList.length, 2);
    assert.ok(membersList.some((m) => m.userId === 'student_atlas_1' && m.displayName === 'Học Sinh An'));
    assert.ok(membersList.some((m) => m.userId === 'student_atlas_2' && m.displayName === 'Học Sinh Bích'));
    recordedSteps.push({ step: 'list_class_members', memberCount: membersList.length });

    passed = true;
  } finally {
    if (owned) {
      await connection.dropDatabase();
      cleaned = true;
    }
    await connection.close();
  }

  assert.equal(passed, true, 'All Atlas classes & memberships checks must pass');
  assert.equal(cleaned, true, 'Test database must be cleaned up');

  await writeFile(
    new URL('../../../docs/validation/P2-01-db-evidence.json', import.meta.url),
    JSON.stringify(
      {
        scope: 'P2-01 MongoDB Atlas Replica Set live validation for classes, memberships, unique races, audit history, and content access authorization',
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
