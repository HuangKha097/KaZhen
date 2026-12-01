import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LessonsService } from '../dist/lessons/lessons.service.js';
import { PracticeService } from '../dist/practice/practice.service.js';

test('class review list derives both skills from the matching published version', async () => {
  const lessons = [{ _id: 'lesson', classId: 'class-a', scope: 'class', publishedVersion: 2 }];
  const versions = [
    { _id: 'v1', lessonId: 'lesson', version: 1, content: { text: '旧内容' } },
    { _id: 'v2', lessonId: 'lesson', version: 2, content: { text: '你好', audioAssetId: 'audio' } },
  ];
  const classes = { getUserMemberships: async () => [{ classId: 'class-a', status: 'approved' }, { classId: 'class-b', status: 'pending' }] };
  const service = new LessonsService(
    { findPublishedAvailable: async () => lessons },
    { findPublishedForLessons: async () => versions },
    { findReviewQuizzes: async ids => { assert.deepEqual(ids, ['v2']); return [{ lessonVersionId: 'v2', units: [{}] }]; } },
    {},
    classes
  );
  const result = await service.listLessons('learner', 'student', 'class-a', true);
  assert.deepEqual(result[0].reviewSkills, ['listening', 'reading']);
  await assert.rejects(service.listLessons('learner', 'student', 'class-b', true), { status: 403 });
});

test('review results use the owning class, matching snapshots and member IDs only', async () => {
  const version = (id, visibility, allowedClassIds) => ({ _id: id, status: 'published', visibility, allowedClassIds });
  const access = {
    checkAccess: async (_, classId) => ({ hasAccess: classId === 'class-a', role: classId === 'class-a' ? 'teacher' : 'student' }),
    listClassMembers: async () => [{ userId: 'student-a', displayName: 'Học viên An' }],
  };
  const lesson = { _id: 'lesson', teacherId: 'teacher-a', scope: 'class', classId: 'class-a' };
  const service = new PracticeService(
    { listCompletedReviews: async (...args) => {
      assert.deepEqual(args, ['lesson', ['v3'], ['quiz'], ['student-a'], 0, 20]);
      return { rows: [{ _id: 'done', userId: 'student-a', activityId: 'quiz', version: 3, score: 75 }], total: 1 };
    } },
    {},
    { findReviewQuizzes: async ids => { assert.deepEqual(ids, ['v3']); return [{ _id: 'quiz', title: 'Bài nghe' }]; } },
    { findByLessonId: async () => [version('v1', 'public', []), version('v2', 'class', ['class-b']), version('v3', 'class', ['class-a'])] },
    { findById: async () => lesson },
    access
  );
  const query = { page: 1, limit: 20 };
  await assert.rejects(service.listClassReviewResults('teacher-b', 'lesson', query), { status: 404 });
  assert.deepEqual((await service.listClassReviewResults('teacher-a', 'lesson', query)).data, [{
    id: 'done', displayName: 'Học viên An', activityTitle: 'Bài nghe', version: 3, score: 75, completedAt: null,
  }]);
  lesson.classId = 'class-b';
  await assert.rejects(service.listClassReviewResults('teacher-a', 'lesson', query), { status: 403 });
});
