import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OpenWorkService } from '../dist/open-work/open-work.service.js';

test('own submission history filters before paging and exposes only permitted titles and published grades', async () => {
  const first = { _id: 'first', classId: 'approved', activityId: 'a1', submissionRevision: 1,
    submittedAt: new Date('2026-12-03'), versionSnapshot: { title: 'Read aloud', kind: 'speaking' } };
  const second = { _id: 'second', classId: 'left', activityId: 'a2', submissionRevision: 2,
    submittedAt: new Date('2026-12-02'), versionSnapshot: { title: 'Private class material', kind: 'speaking' } };
  const ownerFilter = { userId: 'student', 'versionSnapshot.kind': 'speaking' };
  const service = {
    authService: { preventImpersonation: (actor) => assert.equal(actor, 'student') },
    submissionModel: {
      find(filter) {
        assert.deepEqual(filter, ownerFilter);
        return {
          sort: () => ({ skip: (count) => {
            assert.equal(count, 2);
            return { limit: () => ({ select: () => ({ lean: async () => [first, second] }) }) };
          } }),
        };
      },
      countDocuments(filter) { assert.deepEqual(filter, ownerFilter); return 4; },
    },
    membershipsRepository: { findByUserId: async () => [
      { classId: 'approved', status: 'approved' }, { classId: 'left', status: 'left' },
    ] },
    assessmentModel: {
      find(filter) {
        assert.deepEqual(filter, { submissionId: { $in: ['first', 'second'] }, status: 'published' });
        return { sort: (order) => {
          assert.deepEqual(order, { assessmentRevision: -1 });
          return { select: () => ({ lean: async () => [
            { submissionId: 'first', displayTotal: '85.00' },
            { submissionId: 'first', displayTotal: '71.00' },
          ] }) };
        } };
      },
    },
  };
  const result = await OpenWorkService.prototype.listMySubmissions.call(service, 'student', { page: 2, limit: 2, kind: 'speaking' });
  const rows = result.data;
  assert.equal(result.meta.totalPages, 2);
  assert.deepEqual(rows.map(({ title, kind, graded, displayTotal }) => ({ title, kind, graded, displayTotal })), [
    { title: 'Read aloud', kind: 'speaking', graded: true, displayTotal: '85.00' },
    { title: null, kind: 'speaking', graded: false, displayTotal: null },
  ]);
  assert.equal(rows.some(row => 'versionSnapshot' in row), false);
});
