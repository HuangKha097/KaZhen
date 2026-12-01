import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Types } from 'mongoose';
import { createHash } from 'node:crypto';
import { OpenWorkService } from '../dist/open-work/open-work.service.js';
import { OpenWorkAuthService } from '../dist/open-work/auth.service.js';
import { OpenWorkMediaGatewayService } from '../dist/open-work/media-gateway.service.js';
import { toVietnamLocalDate } from '../dist/progress/vietnam-time.js';

test('V3-P2-05 Submit immutable, receipt, streak nguyên tử và XP D08', async (t) => {
  // In-memory data store for isolated testing
  const usersDb = new Map();
  const classesDb = new Map();
  const membershipsDb = new Map();
  const activitiesDb = new Map();
  const versionsDb = new Map();
  const headsDb = new Map();
  const draftsDb = new Map();
  const submissionsDb = new Map();
  const receiptsDb = new Map();
  const assetsDb = new Map();
  const rewardsDb = new Map();
  const dailyActivitiesDb = new Map();

  const genId = () => new Types.ObjectId().toString();

  // Seed Users
  const teacher = { _id: genId(), clerkUserId: 'teacher_v3', role: 'teacher', displayName: 'Cô Vương', status: 'active' };
  const student1 = { _id: genId(), clerkUserId: 'student_1', role: 'student', displayName: 'Học sinh 1', email: 's1@example.com', status: 'active' };
  const studentRevoked = { _id: genId(), clerkUserId: 'student_revoked', role: 'student', displayName: 'Học sinh Bị Thu Hồi', email: 'rev@example.com', status: 'active' };

  for (const u of [teacher, student1, studentRevoked]) {
    usersDb.set(u.clerkUserId, u);
  }

  // Seed Class
  const classId = genId();
  classesDb.set(classId, { _id: classId, teacherId: teacher.clerkUserId, name: 'Lớp Luyện Thi HSK', code: 'HSK99', status: 'active' });

  // Seed Memberships
  membershipsDb.set(`${student1.clerkUserId}_${classId}`, { userId: student1.clerkUserId, classId, status: 'approved' });
  membershipsDb.set(`${studentRevoked.clerkUserId}_${classId}`, { userId: studentRevoked.clerkUserId, classId, status: 'revoked' });

  const mockUsersRepo = {
    findByClerkId: async (id) => usersDb.get(id) || null,
    findByClerkUserId: async (id) => usersDb.get(id) || null,
    findOrCreateFromClerk: async (id) => usersDb.get(id) || null,
  };

  const mockClassesRepo = {
    findById: async (id) => classesDb.get(id?.toString()) || null,
  };

  const mockMembershipsRepo = {
    find: async (uId, cId) => membershipsDb.get(`${uId}_${cId?.toString()}`) || null,
  };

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

  function createMockModel(store) {
    const model = function (data) {
      this._id = data._id ? (data._id instanceof Types.ObjectId ? data._id : new Types.ObjectId(data._id)) : new Types.ObjectId();
      Object.assign(this, data);
      this.createdAt = this.createdAt || new Date();
      this.updatedAt = this.updatedAt || new Date();
      this.save = async () => {
        this.updatedAt = new Date();
        store.set(this._id.toString(), cloneDoc(this));
        return this;
      };
    };

    model.create = async (dataOrArr) => {
      const isArr = Array.isArray(dataOrArr);
      const docs = isArr ? dataOrArr : [dataOrArr];
      const created = [];
      for (const data of docs) {
        const doc = new model(data);
        await doc.save();
        created.push(doc);
      }
      return isArr ? created : created[0];
    };

    model.findById = (id) => {
      const doc = store.get(id?.toString());
      if (!doc) {
        return {
          select: () => ({ session: () => ({ lean: async () => null, then: (cb) => Promise.resolve(null).then(cb) }), lean: async () => null, then: (cb) => Promise.resolve(null).then(cb) }),
          session: () => ({ select: () => ({ lean: async () => null, then: (cb) => Promise.resolve(null).then(cb) }), lean: async () => null, then: (cb) => Promise.resolve(null).then(cb) }),
          lean: async () => null,
          then: (cb) => Promise.resolve(null).then(cb),
        };
      }
      const instance = new model(cloneDoc(doc));
      instance._id = doc._id;
      return {
        select: () => ({ session: () => ({ lean: async () => cloneDoc(instance), then: (cb) => Promise.resolve(instance).then(cb) }), lean: async () => cloneDoc(instance), then: (cb) => Promise.resolve(instance).then(cb) }),
        session: () => ({ select: () => ({ lean: async () => cloneDoc(instance), then: (cb) => Promise.resolve(instance).then(cb) }), lean: async () => cloneDoc(instance), then: (cb) => Promise.resolve(instance).then(cb) }),
        lean: async () => cloneDoc(instance),
        then: (cb) => Promise.resolve(instance).then(cb),
      };
    };

    model.findOne = (filter = {}) => {
      const matches = Array.from(store.values()).filter((item) => {
        return Object.entries(filter).every(([k, v]) => {
          if (v instanceof Types.ObjectId) return item[k]?.toString() === v.toString();
          if (v && typeof v === 'object' && v.$ne !== undefined) return item[k] !== v.$ne;
          return item[k]?.toString ? item[k].toString() === v?.toString() : item[k] === v;
        });
      });
      const doc = matches[0] || null;
      return {
        sort: (sortCriteria) => ({
          select: () => ({
            lean: async () => {
              const sorted = [...matches].sort((a, b) => {
                if (sortCriteria?.version === -1) return (b.version || 0) - (a.version || 0);
                return 0;
              });
              return sorted[0] ? cloneDoc(sorted[0]) : null;
            },
          }),
          lean: async () => {
            const sorted = [...matches].sort((a, b) => {
              if (sortCriteria?.version === -1) return (b.version || 0) - (a.version || 0);
              return 0;
            });
            return sorted[0] ? cloneDoc(sorted[0]) : null;
          },
          then: (cb) => {
            const sorted = [...matches].sort((a, b) => {
              if (sortCriteria?.version === -1) return (b.version || 0) - (a.version || 0);
              return 0;
            });
            return Promise.resolve(sorted[0] ? new model(cloneDoc(sorted[0])) : null).then(cb);
          },
        }),
        select: () => ({
          lean: async () => cloneDoc(doc),
          then: (cb) => Promise.resolve(doc ? new model(cloneDoc(doc)) : null).then(cb),
        }),
        lean: async () => cloneDoc(doc),
        then: (cb) => Promise.resolve(doc ? new model(cloneDoc(doc)) : null).then(cb),
      };
    };

    model.find = (filter = {}) => {
      const matches = Array.from(store.values()).filter((item) => {
        return Object.entries(filter).every(([k, v]) => {
          if (v instanceof Types.ObjectId) return item[k]?.toString() === v.toString();
          return item[k]?.toString ? item[k].toString() === v?.toString() : item[k] === v;
        });
      });
      return {
        sort: () => ({
          skip: (n) => ({
            limit: (m) => ({
              lean: async () => matches.slice(n, n + m).map(cloneDoc),
            }),
          }),
        }),
        select: () => ({
          lean: async () => matches.map(cloneDoc),
        }),
        lean: async () => matches.map(cloneDoc),
        then: (cb) => Promise.resolve(matches.map((m) => new model(cloneDoc(m)))).then(cb),
      };
    };

    model.countDocuments = async (filter = {}) => {
      const matches = Array.from(store.values()).filter((item) => {
        return Object.entries(filter).every(([k, v]) => {
          if (v instanceof Types.ObjectId) return item[k]?.toString() === v.toString();
          return item[k] === v;
        });
      });
      return matches.length;
    };

    return model;
  }

  const activityModel = createMockModel(activitiesDb);
  const versionModel = createMockModel(versionsDb);
  const headModel = createMockModel(headsDb);
  const draftModel = createMockModel(draftsDb);
  const submissionModel = createMockModel(submissionsDb);
  const assessmentModel = createMockModel(new Map());
  const receiptModel = createMockModel(receiptsDb);
  const intentModel = createMockModel(new Map());
  const assetModel = createMockModel(assetsDb);
  const rewardModel = createMockModel(rewardsDb);

  const mockDailyActivitiesRepo = {
    recordActivity: async (userId, localDate, completedAt) => {
      const key = `${userId}_${localDate}`;
      const existing = dailyActivitiesDb.get(key);
      if (existing) {
        return { activity: existing, isNew: false };
      }
      const newRec = { userId, localDate, firstCompletedAt: completedAt || new Date() };
      dailyActivitiesDb.set(key, newRec);
      return { activity: newRec, isNew: true };
    },
  };

  const authService = new OpenWorkAuthService(mockClassesRepo, mockMembershipsRepo, mockUsersRepo);
  const mediaGateway = new OpenWorkMediaGatewayService();

  const service = new OpenWorkService(
    activityModel,
    versionModel,
    headModel,
    draftModel,
    submissionModel,
    assessmentModel,
    receiptModel,
    intentModel,
    assetModel,
    rewardModel,
    authService,
    mockUsersRepo,
    mockClassesRepo,
    mockMembershipsRepo,
    mediaGateway,
    undefined,
    undefined, // connection
    undefined, // streakService
    mockDailyActivitiesRepo
  );

  // Setup: Teacher creates and publishes 2 activities:
  // 1. Speaking activity (method audio)
  // 2. Writing activity (method text)
  let speakingActivityId;
  let speakingVersionId;
  let writingActivityId;
  let writingVersionId;

  await t.test('Setup: Teacher creates and publishes speaking & writing activities', async () => {
    // Speaking
    const spk = await service.createActivity(teacher.clerkUserId, classId, {
      title: 'Bài nói giới thiệu bản thân',
      instructions: 'Hãy thu âm giới thiệu bản thân trong 60 giây.',
      kind: 'speaking',
    });
    speakingActivityId = spk.activityId;
    await service.updateActivity(teacher.clerkUserId, speakingActivityId, {
      expectedRevision: 1,
      title: 'Bài nói giới thiệu bản thân',
      instructions: 'Hãy thu âm giới thiệu bản thân trong 60 giây.',
      rubric: [{ id: 'pronunciation', name: 'Phát âm chuẩn', maxScore: 10, weight: 1 }],
      methodPolicy: 'audio',
    });
    const pubSpk = await service.publishActivity(teacher.clerkUserId, speakingActivityId, { expectedRevision: 2 });
    speakingVersionId = pubSpk.versionId;

    // Writing
    const wrt = await service.createActivity(teacher.clerkUserId, classId, {
      title: 'Bài viết đoạn văn ngắn',
      instructions: 'Hãy viết đoạn văn tiếng Trung 50-100 chữ.',
      kind: 'writing',
    });
    writingActivityId = wrt.activityId;
    await service.updateActivity(teacher.clerkUserId, writingActivityId, {
      expectedRevision: 1,
      title: 'Bài viết đoạn văn ngắn',
      instructions: 'Hãy viết đoạn văn tiếng Trung 50-100 chữ.',
      rubric: [{ id: 'grammar', name: 'Ngữ pháp và từ vựng', maxScore: 10, weight: 1 }],
      methodPolicy: 'text',
    });
    const pubWrt = await service.publishActivity(teacher.clerkUserId, writingActivityId, { expectedRevision: 2 });
    writingVersionId = pubWrt.versionId;

    assert.ok(speakingVersionId);
    assert.ok(writingVersionId);
  });

  let writingDraftId;
  let writingDraftRevision = 1;

  await t.test('1. Valid Submit: Approved student submits valid text draft', async () => {
    const draftSlot = await service.createOrResumeDraft(student1.clerkUserId, 'student', writingActivityId, {
      operationKey: 'init_writing_draft_s1',
    });
    writingDraftId = draftSlot.draftId;
    const textMarks = [{ from: 0, to: 5, style: 'underline' }];

    // Save essay text (bumps revision to 2)
    const updateRes = await service.updateDraft(student1.clerkUserId, 'student', writingDraftId, {
      expectedRevision: 1,
      content: { text: '我是越南人，我正在努力学习汉语。', textMarks },
    });
    writingDraftRevision = updateRes.revision;
    assert.equal(writingDraftRevision, 2);

    // Submit draft
    const submitTime = new Date('2026-10-06T10:00:00.000Z');
    const submitRes = await service.submitDraft(
      student1.clerkUserId,
      'student',
      writingDraftId,
      {
        expectedRevision: 2,
        operationKey: 'op_submit_writing_s1',
      },
      submitTime
    );

    assert.ok(submitRes.submissionId);
    assert.equal(submitRes.submissionRevision, 1);
    assert.equal(submitRes.xpDelta, 10, 'First submission receives 10 XP');
    assert.equal(submitRes.activityRecorded, true, 'Streak activity recorded');
    assert.equal(submitRes.receipt.xpDelta, 10);
    assert.equal(submitRes.receipt.status, 'submitted');

    // Verify submission document in DB
    const subDoc = submissionsDb.get(submitRes.submissionId);
    assert.ok(subDoc);
    assert.equal(subDoc.userId, student1.clerkUserId);
    assert.equal(subDoc.content.text, '我是越南人，我正在努力学习汉语。');
    assert.deepEqual(subDoc.content.textMarks, textMarks);
    assert.equal(subDoc.submissionRevision, 1);

    // Verify daily activity recorded for Vietnam date (UTC 10:00 -> Vietnam 17:00 => 2026-10-06)
    const expectedLocalDate = toVietnamLocalDate(submitTime);
    assert.equal(expectedLocalDate, '2026-10-06');
    assert.ok(dailyActivitiesDb.has(`${student1.clerkUserId}_2026-10-06`));

    // Verify openRewardEvents has exactly 1 entry for (activityId, userId)
    let rewardCount = 0;
    for (const r of rewardsDb.values()) {
      if (r.activityId.toString() === writingActivityId && r.userId === student1.clerkUserId) {
        rewardCount++;
        assert.equal(r.amount, 10);
        assert.equal(r.source, 'open_submission_completion');
        assert.equal(r.localDate, '2026-10-06');
      }
    }
    assert.equal(rewardCount, 1, 'Exactly 1 reward event recorded for activity/user');

    // Verify openOperationReceipts stored
    let receiptFound = false;
    for (const rec of receiptsDb.values()) {
      if (rec.actor === student1.clerkUserId && rec.key === 'op_submit_writing_s1') {
        receiptFound = true;
        assert.equal(rec.receipt.xpDelta, 10);
        assert.equal(rec.receipt.resourceId.toString(), submitRes.submissionId);
      }
    }
    assert.ok(receiptFound, 'Operation receipt committed');
  });

  await t.test('2. Idempotent Replay (Lost Response): Same key replay returns identical receipt without duplicate write', async () => {
    const subsCountBefore = submissionsDb.size;
    const rewardsCountBefore = rewardsDb.size;

    const replayRes = await service.submitDraft(student1.clerkUserId, 'student', writingDraftId, {
      expectedRevision: 2,
      operationKey: 'op_submit_writing_s1',
    });

    assert.equal(replayRes.submissionRevision, 1);
    assert.equal(replayRes.xpDelta, 10, 'Replay preserves original operation xpDelta');
    assert.equal(replayRes.activityRecorded, true);
    assert.equal(submissionsDb.size, subsCountBefore, 'No duplicate submission document created');
    assert.equal(rewardsDb.size, rewardsCountBefore, 'No duplicate reward event created');
  });

  await t.test('3. Operation Key Conflict: Replaying same key with different payload throws 409', async () => {
    await assert.rejects(
      async () => {
        await service.submitDraft(student1.clerkUserId, 'student', writingDraftId, {
          expectedRevision: 99, // Different revision -> different fingerprint
          operationKey: 'op_submit_writing_s1',
        });
      },
      (err) => {
        assert.equal(err.status, 409);
        assert.equal(err.response.code, 'OPERATION_KEY_CONFLICT');
        return true;
      }
    );
  });

  await t.test('4. Slot Submission Protection: Submitting already submitted draft without reopen throws 409 OPEN_REOPEN_REQUIRED', async () => {
    await assert.rejects(
      async () => {
        await service.submitDraft(student1.clerkUserId, 'student', writingDraftId, {
          expectedRevision: 3,
          operationKey: 'op_submit_writing_s1_new_attempt',
        });
      },
      (err) => {
        assert.equal(err.status, 409);
        assert.equal(err.response.code, 'OPEN_REOPEN_REQUIRED');
        return true;
      }
    );
  });

  await t.test('5. Teacher Reopen -> Resubmit Revision 2 -> Receives 0 XP (No duplicate reward D08)', async () => {
    // Teacher reopens slot
    const head = await headModel.findOne({ activityId: writingActivityId, userId: student1.clerkUserId });
    const reopenRes = await service.reopenSubmission(teacher.clerkUserId, head.currentSubmissionId.toString(), {
      expectedSlotRevision: head.headRevision,
      operationKey: 'teacher_reopen_op_1',
    });
    assert.equal(reopenRes.reopenPermit.submissionRevision, 2);

    // Student updates draft to revision 3
    const editRes = await service.updateDraft(student1.clerkUserId, 'student', writingDraftId, {
      expectedRevision: 3,
      content: { text: '我是越南人，我正在努力学习汉语。我已经学会了写汉字！' },
    });
    assert.equal(editRes.revision, 4);

    // Student resubmits
    const resubmitRes = await service.submitDraft(student1.clerkUserId, 'student', writingDraftId, {
      expectedRevision: 4,
      operationKey: 'op_resubmit_writing_revision_2',
    });

    assert.equal(resubmitRes.submissionRevision, 2);
    assert.equal(resubmitRes.xpDelta, 0, 'Resubmission after reopen receives strictly 0 XP (D08)');
    assert.equal(resubmitRes.receipt.xpDelta, 0);

    // Verify rewardsDb still only has 1 reward event for this activity/user
    let totalRewardsForAct = 0;
    for (const r of rewardsDb.values()) {
      if (r.activityId.toString() === writingActivityId && r.userId === student1.clerkUserId) {
        totalRewardsForAct++;
      }
    }
    assert.equal(totalRewardsForAct, 1, 'No duplicate XP event added for resubmission');
  });

  await t.test('6. Draft/Invalid Content Guard: Speaking draft without audio is rejected with 400 (No Streak)', async () => {
    const spkSlot = await service.createOrResumeDraft(student1.clerkUserId, 'student', speakingActivityId, {
      operationKey: 'init_speaking_s1',
    });

    // Speaking draft has no audio attached
    await assert.rejects(
      async () => {
        await service.submitDraft(student1.clerkUserId, 'student', spkSlot.draftId, {
          expectedRevision: 1,
          operationKey: 'op_submit_invalid_spk',
        });
      },
      (err) => {
        assert.equal(err.status, 400);
        assert.equal(err.response.code, 'OPEN_CONTENT_INVALID');
        return true;
      }
    );

    // Ensure no submission document created
    for (const sub of submissionsDb.values()) {
      assert.notEqual(sub.activityId.toString(), speakingActivityId);
    }
  });

  await t.test('7. Speaking with Valid Audio: Submit links asset permanently and grants 10 XP', async () => {
    const spkSlot = await service.createOrResumeDraft(student1.clerkUserId, 'student', speakingActivityId, {
      operationKey: 'init_speaking_s1',
    });

    // Create a mock ready audio asset and attach to draft
    const audioAsset = await assetModel.create({
      ownerUserId: student1.clerkUserId,
      classId,
      purpose: 'submission_audio',
      providerIdentity: { cloudName: 'kazhen', publicId: 'audio_123', resourceType: 'video', deliveryType: 'authenticated' },
      metadata: { kind: 'audio', format: 'mp3', codec: 'mp3', mime: 'audio/mpeg', bytes: 102400, checksum: 'a'.repeat(64), durationSeconds: 25 },
      status: 'ready',
      refs: [{ kind: 'draft', referenceId: spkSlot.draftId }],
      refRevision: 1,
    });

    // Attach audio to draft
    const draft = await draftModel.findById(spkSlot.draftId);
    draft.content.audioAssetId = audioAsset._id;
    draft.revision = 2;
    await draft.save();

    // The old editor allowed speaking notes, but immutable speaking submissions
    // accept audio only. Reject before writing any submission/reward/receipt.
    for (const extraContent of [{ text: 'Nộp bài nói', imageAssetIds: [] }, { text: '', imageAssetIds: [genId()] }]) {
      Object.assign(draft.content, extraContent);
      await draft.save();
      const counts = [submissionsDb.size, receiptsDb.size, rewardsDb.size, dailyActivitiesDb.size];
      await assert.rejects(
        service.submitDraft(student1.clerkUserId, 'student', spkSlot.draftId, {
          expectedRevision: 2,
          operationKey: `invalid_spk_${extraContent.text ? 'notes' : 'image'}`,
        }),
        (err) => {
          assert.equal(err.status, 400);
          assert.equal(err.response.code, 'OPEN_CONTENT_INVALID');
          return true;
        }
      );
      assert.deepEqual([submissionsDb.size, receiptsDb.size, rewardsDb.size, dailyActivitiesDb.size], counts);
      assert.equal(draft.content.audioAssetId.toString(), audioAsset._id.toString());
    }
    draft.content.text = '';
    draft.content.imageAssetIds = [];
    await draft.save();

    // Submit
    const spkSubmitRes = await service.submitDraft(student1.clerkUserId, 'student', spkSlot.draftId, {
      expectedRevision: 2,
      operationKey: 'op_submit_speaking_s1',
    });

    assert.equal(spkSubmitRes.submissionRevision, 1);
    assert.equal(spkSubmitRes.xpDelta, 10, 'First submission of speaking activity awards 10 XP');

    // Verify audio asset is now permanently referenced by submission
    const savedAsset = assetsDb.get(audioAsset._id.toString());
    const hasSubRef = savedAsset.refs.some((r) => r.kind === 'submission' && r.referenceId.toString() === spkSubmitRes.submissionId);
    assert.ok(hasSubRef, 'Audio asset permanently referenced by submission');
  });

  await t.test('8. Schedule Boundary Guard: Future opensAt rejected with 400 OPEN_NOT_YET_OPEN', async () => {
    // Create activity with future opensAt
    const act = await service.createActivity(teacher.clerkUserId, classId, {
      title: 'Bài tập tuần sau',
      instructions: 'Đề bài chưa mở.',
      kind: 'writing',
    });
    await service.updateActivity(teacher.clerkUserId, act.activityId, {
      expectedRevision: 1,
      title: 'Bài tập tuần sau',
      instructions: 'Đề bài chưa mở.',
      rubric: [{ id: 'c1', name: 'Tiêu chí 1', maxScore: 10, weight: 1 }],
      methodPolicy: 'text',
      opensAt: '2026-10-20T00:00:00.000Z',
    });
    await service.publishActivity(teacher.clerkUserId, act.activityId, { expectedRevision: 2 });

    const draftSlot = await service.createOrResumeDraft(student1.clerkUserId, 'student', act.activityId, {
      operationKey: 'init_future_draft',
    });
    await service.updateDraft(student1.clerkUserId, 'student', draftSlot.draftId, {
      expectedRevision: 1,
      content: { text: 'Nội dung làm trước' },
    });

    // Attempt submit at current time (before opensAt)
    await assert.rejects(
      async () => {
        await service.submitDraft(student1.clerkUserId, 'student', draftSlot.draftId, {
          expectedRevision: 2,
          operationKey: 'op_submit_early',
        }, new Date('2026-10-10T00:00:00.000Z'));
      },
      (err) => {
        assert.equal(err.status, 400);
        assert.equal(err.response.code, 'OPEN_NOT_YET_OPEN');
        return true;
      }
    );
  });

  await t.test('9. Deadline Boundary Guard: now >= deadline rejected with 400 OPEN_DEADLINE_PASSED', async () => {
    // Create activity with deadline in past
    const act = await service.createActivity(teacher.clerkUserId, classId, {
      title: 'Bài tập đã hết hạn',
      instructions: 'Đã hết hạn nộp.',
      kind: 'writing',
    });
    await service.updateActivity(teacher.clerkUserId, act.activityId, {
      expectedRevision: 1,
      title: 'Bài tập đã hết hạn',
      instructions: 'Đã hết hạn nộp.',
      rubric: [{ id: 'c1', name: 'Tiêu chí 1', maxScore: 10, weight: 1 }],
      methodPolicy: 'text',
      deadline: '2026-10-05T00:00:00.000Z',
    });
    await service.publishActivity(teacher.clerkUserId, act.activityId, { expectedRevision: 2 });

    const draftSlot = await service.createOrResumeDraft(student1.clerkUserId, 'student', act.activityId, {
      operationKey: 'init_expired_draft',
    });
    await service.updateDraft(student1.clerkUserId, 'student', draftSlot.draftId, {
      expectedRevision: 1,
      content: { text: 'Nội dung nộp muộn' },
    });

    // Attempt submit at current time (after deadline)
    await assert.rejects(
      async () => {
        await service.submitDraft(student1.clerkUserId, 'student', draftSlot.draftId, {
          expectedRevision: 2,
          operationKey: 'op_submit_late',
        }, new Date('2026-10-06T00:00:00.000Z'));
      },
      (err) => {
        assert.equal(err.status, 400);
        assert.equal(err.response.code, 'OPEN_DEADLINE_PASSED');
        return true;
      }
    );
  });

  await t.test('10. Archive Guard: Archived activity rejects submit with 400 OPEN_ACTIVITY_ARCHIVED', async () => {
    // Archive the speaking activity
    const spkAct = activitiesDb.get(speakingActivityId);
    await service.archiveActivity(teacher.clerkUserId, speakingActivityId, {
      expectedRevision: spkAct.editingRevision,
    });

    // Create a new draft slot if possible (or try to submit on archived)
    const draftSlot = await service.createOrResumeDraft(student1.clerkUserId, 'student', writingActivityId, {
      operationKey: 'get_wrt',
    });
    // Archive writing activity
    const wrtAct = activitiesDb.get(writingActivityId);
    await service.archiveActivity(teacher.clerkUserId, writingActivityId, {
      expectedRevision: wrtAct.editingRevision,
    });

    await assert.rejects(
      async () => {
        await service.submitDraft(student1.clerkUserId, 'student', draftSlot.draftId, {
          expectedRevision: draftSlot.revision,
          operationKey: 'op_submit_archived',
        });
      },
      (err) => {
        assert.equal(err.status, 400);
        assert.equal(err.response.code, 'OPEN_ACTIVITY_ARCHIVED');
        return true;
      }
    );
  });

  await t.test('11. Revocation TOCTOU: Revoked student is rejected on submit with 403/404', async () => {
    // Student was revoked from class
    // Create draft directly in DB for revoked student to test submit fence
    const draftId = genId();
    draftsDb.set(draftId, {
      _id: draftId,
      slotId: genId(),
      userId: studentRevoked.clerkUserId,
      classId,
      activityVersionId: writingVersionId,
      revision: 1,
      content: { text: 'Nội dung nộp sau khi bị xóa khỏi lớp' },
      savedAt: new Date(),
    });

    await assert.rejects(
      async () => {
        await service.submitDraft(studentRevoked.clerkUserId, 'student', draftId, {
          expectedRevision: 1,
          operationKey: 'op_submit_revoked',
        });
      },
      (err) => {
        assert.ok(err.status === 403 || err.status === 404, 'Must reject with 403 or 404');
        return true;
      }
    );
  });

  await t.test('12. Vietnam Midnight Boundary: Validates localDate shift across 00:00 Asia/Ho_Chi_Minh', async () => {
    // 23:59:59 Vietnam time on 2026-10-06 is UTC 16:59:59
    const beforeMidnightUtc = new Date('2026-10-06T16:59:59.000Z');
    assert.equal(toVietnamLocalDate(beforeMidnightUtc), '2026-10-06');

    // 00:00:01 Vietnam time on 2026-10-07 is UTC 17:00:01
    const afterMidnightUtc = new Date('2026-10-06T17:00:01.000Z');
    assert.equal(toVietnamLocalDate(afterMidnightUtc), '2026-10-07');
  });
});
