import 'reflect-metadata';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomUUID} from 'node:crypto';
import fs from 'node:fs';
import mongoose from 'mongoose';
import {databaseConfig,assertFixtureDatabase} from '../dist/database/database-config.js';
import {OPEN_WORK_MODELS} from '../dist/open-work/schemas.js';
import {applyOpenMigration} from '../dist/open-work/migration.js';
import {OpenWorkService} from '../dist/open-work/open-work.service.js';
import {OpenWorkAuthService} from '../dist/open-work/auth.service.js';
import {OpenWorkMediaGatewayService} from '../dist/open-work/media-gateway.service.js';
import {OpenWorkReconciliationService} from '../dist/open-work/reconciliation.service.js';
import {ClassMembershipSchema} from '../dist/classes/schemas/membership.schema.js';
import {MembershipsRepository} from '../dist/classes/memberships.repository.js';
import {XpEventSchema} from '../dist/progress/schemas/xp-event.schema.js';
import {XpEventsRepository} from '../dist/progress/xp-events.repository.js';
import {fixtures,id,rubric} from './v3-p1-01-fixtures.mjs';

test('V3 cleanup: actual schema/validators, privacy, transactional OCC and additive XP', {timeout:180000}, async t=>{
  process.loadEnvFile(new URL('../.env',import.meta.url));
  const source=databaseConfig(),owner=randomUUID(),dbName=`kazhen_test_v3cleanup_${owner.replaceAll('-','').slice(0,12)}`;
  assertFixtureDatabase(dbName,{NODE_ENV:'test',ENABLE_DB_FIXTURES:'true'});
  assert.notEqual(dbName,source.dbName);
  const evidence={recordedAt:new Date().toISOString(),environment:'owned isolated Atlas fixture; no source queries or provider writes',checks:[],cleanup:false};
  let conn;
  try {
    conn=await mongoose.createConnection(source.uri,{dbName,autoCreate:false,autoIndex:false,serverSelectionTimeoutMS:15000}).asPromise();
    assert.deepEqual(await conn.db.listCollections().toArray(),[]);
    await conn.db.collection('_fixture_owner').insertOne({_id:owner});
    await applyOpenMigration(conn.db);
    const models=Object.fromEntries(OPEN_WORK_MODELS.map(({name,schema})=>[name,conn.model(name,schema)]));
    const Membership=conn.model('ClassMembership',ClassMembershipSchema),Xp=conn.model('CleanupLegacyXp',XpEventSchema);
    for(const model of [Membership,Xp]) {await model.createCollection();await model.createIndexes();}
    const classId=id(),userRepo={findOrCreateFromClerk:async user=>({clerkUserId:user,role:user==='teacher'?'teacher':'student',status:'active'}),findByClerkId:async user=>({role:user==='teacher'?'teacher':'student'})};
    const classes={findById:async key=>String(key)===String(classId)?{teacherId:'teacher',status:'active'}:null};
    const memberships=new MembershipsRepository(Membership);
    await Membership.create({userId:'student',classId:String(classId),status:'approved'});
    const auth=new OpenWorkAuthService(classes,memberships,userRepo),gateway=new OpenWorkMediaGatewayService();
    gateway.fetchBinary=async()=>Buffer.from('owned fixture bytes');
    const service=()=>new OpenWorkService(...OPEN_WORK_MODELS.map(({name})=>models[name]),auth,userRepo,classes,memberships,gateway,undefined,conn);
    const api=service(),xp=new XpEventsRepository(Xp);
    const mark=async(name,work)=>t.test(name,async()=>{await work();evidence.checks.push({name,passed:true});});
    const rejectCode=(promise,code)=>assert.rejects(promise,err=>err.response?.code===code);
    async function assignment(kind='writing',methodPolicy='text') {
      const create={kind,title:'Fixture',instructions:'Class-only instructions',operationKey:randomUUID()};
      const act=await api.createActivity('teacher',String(classId),create);
      await api.updateActivity('teacher',act.activityId,{expectedRevision:1,rubric:rubric(),methodPolicy});
      const pub=await api.publishActivity('teacher',act.activityId,{expectedRevision:2,operationKey:randomUUID()});
      const draft=await api.createOrResumeDraft('student','student',act.activityId,{operationKey:randomUUID()});
      return {act,pub,draft};
    }
    async function audio(draft,attach=true) {
      const base=fixtures().OpenSubmissionAsset;
      const asset=await models.OpenSubmissionAsset.create({...base,ownerUserId:'student',classId,providerIdentity:{...base.providerIdentity,publicId:`fixture/${randomUUID()}`},refs:attach?[{kind:'draft',referenceId:draft.draftId}]:[]});
      if(attach) await api.updateDraft('student','student',draft.draftId,{expectedRevision:draft.revision,content:{audioAssetId:String(asset._id)}});
      return asset;
    }
    await mark('Authoring receipts persist; identical keys replay; changed payload conflicts; failed receipt rolls back',async()=>{
      const payload={kind:'writing',title:'Idempotent',instructions:'Test',operationKey:randomUUID()};
      const [first,second]=await Promise.all([api.createActivity('teacher',String(classId),payload),api.createActivity('teacher',String(classId),payload)]);
      assert.deepEqual(second,first);
      await rejectCode(api.createActivity('teacher',String(classId),{...payload,title:'Changed'}),'OPERATION_KEY_CONFLICT');
      await api.updateActivity('teacher',first.activityId,{expectedRevision:1,rubric:rubric()});
      const publish={expectedRevision:2,operationKey:randomUUID()},published=await api.publishActivity('teacher',first.activityId,publish);
      assert.deepEqual(await api.publishActivity('teacher',first.activityId,publish),published);
      await rejectCode(api.publishActivity('teacher',first.activityId,{...publish,expectedRevision:3}),'OPERATION_KEY_CONFLICT');
      const archive={expectedRevision:3,operationKey:randomUUID()},archived=await api.archiveActivity('teacher',first.activityId,archive);
      assert.deepEqual(await api.archiveActivity('teacher',first.activityId,archive),archived);
      assert.deepEqual(await api.publishActivity('teacher',first.activityId,publish),published);
      const receipts=await models.OpenOperationReceipt.find({actor:'teacher'}).lean();
      assert.equal(receipts.length,3);assert.ok(receipts.every(r=>r.fingerprint.length===64&&r.receipt.resourceId));
      const before=await models.OpenActivity.countDocuments(),fault=service();
      fault.receiptModel={findOne:models.OpenOperationReceipt.findOne.bind(models.OpenOperationReceipt),create:async()=>{throw new Error('fixture receipt fault')}};
      await assert.rejects(fault.createActivity('teacher',String(classId),{...payload,operationKey:randomUUID()}),/fixture receipt fault/);
      assert.equal(await models.OpenActivity.countDocuments(),before);
    });
    await mark('Reconciliation uses validated document saves; expired intent/orphan retry and protected refs survive',async()=>{
      const destroyed=[],recon=new OpenWorkReconciliationService(models.OpenMediaIntent,models.OpenSubmissionAsset,models.OpenSubmissionDraft,models.OpenSubmission,{destroyAsset:async publicId=>{destroyed.push(publicId);if(destroyed.length===1)throw new Error('fixture upstream failure')}});
      const base=fixtures(),now=new Date(),old=new Date(now.getTime()-48*3600000);
      const intent=await models.OpenMediaIntent.create({...base.OpenMediaIntent,expiresAt:old});
      const expired=await recon.releaseExpiredIntents({now});assert.equal(expired.expiredCount,1);assert.equal((await models.OpenMediaIntent.findById(intent._id)).status,'expired');
      const orphan=await models.OpenSubmissionAsset.create({...base.OpenSubmissionAsset,orphanedAt:old});
      const protectedAsset=await models.OpenSubmissionAsset.create({...base.OpenSubmissionAsset,providerIdentity:{...base.OpenSubmissionAsset.providerIdentity,publicId:'fixture/protected'},refs:[{kind:'submission',referenceId:id()}],orphanedAt:old});
      assert.equal((await recon.reconcileOrphans({now})).failedCount,1);
      assert.equal((await models.OpenSubmissionAsset.findById(orphan._id)).status,'failed');
      assert.equal((await recon.reconcileOrphans({now})).deletedCount,1);
      assert.equal((await models.OpenSubmissionAsset.findById(protectedAsset._id)).status,'ready');
      assert.deepEqual(destroyed,['fixture/audio','fixture/audio']);
    });
    const speaking=await assignment('speaking','audio'),ownAudio=await audio(speaking.draft),other=await assignment('speaking','audio'),privateAudio=await audio(other.draft);
    let submitted;
    await mark('Submission, membership/draft fence, same-key replay and displayed total XP preserve legacy ledger',async()=>{
      await Xp.create({userId:'student',attemptId:id(),amount:20});
      assert.equal(await xp.getUserTotalXp('student'),20);
      const draft=await api.getDraft('student','student',speaking.draft.draftId),payload={expectedRevision:draft.revision,operationKey:randomUUID()};
      const both=await Promise.all([api.submitDraft('student','student',draft.draftId,payload),api.submitDraft('student','student',draft.draftId,payload)]);
      submitted=both[0];assert.deepEqual(both[1],submitted);
      assert.equal(await xp.getUserTotalXp('student'),30);
      const session=await conn.startSession();try {await session.withTransaction(async()=>assert.equal(await xp.getUserTotalXp('student',session),30));} finally {await session.endSession();}
      assert.equal(await Xp.countDocuments(),1);assert.equal(await models.OpenRewardEvent.countDocuments(),1);
      assert.equal((await api.getDraft('student','student',draft.draftId)).revision,draft.revision+1);
      assert.ok((await Membership.findOne({userId:'student'})).submitFence>0);
    });
    await mark('Same-class teacher cannot grant/renew/stream a draft asset against a different submission',async()=>{
      const reference={referenceKind:'submission',referenceId:submitted.submissionId,purpose:'submission_audio'};
      await rejectCode(api.issueMediaGrant('teacher','teacher',String(privateAudio._id),reference),'OPEN_RESOURCE_NOT_FOUND');
      const forged=gateway.issueGrant({assetId:String(privateAudio._id),actorId:'teacher',role:'teacher',classId:String(classId),...reference,durationSeconds:60});
      await rejectCode(api.renewMediaGrant('teacher','teacher',String(privateAudio._id),{...reference,oldGrantTicket:forged.opaqueTicket}),'OPEN_RESOURCE_NOT_FOUND');
      await rejectCode(api.streamMediaAsset(null,String(privateAudio._id),forged.opaqueTicket),'OPEN_RESOURCE_NOT_FOUND');
      const grant=await api.issueMediaGrant('teacher','teacher',String(ownAudio._id),reference);
      assert.equal((await api.streamMediaAsset(null,String(ownAudio._id),grant.opaqueTicket)).statusCode,200);
    });
    await mark('Draft write failure rolls back changed refs; NFC validates persisted character count',async()=>{
      const draft=await api.getDraft('student','student',other.draft.draftId),fresh=await audio(other.draft,false),fault=service(),read=fault.sessionRead.bind(fault);
      fault.sessionRead=async(query,session)=>{const doc=await read(query,session);if(doc?.constructor.modelName==='OpenSubmissionDraft')doc.save=async()=>{throw new Error('fixture draft fault')};return doc;};
      await assert.rejects(fault.updateDraft('student','student',draft.draftId,{expectedRevision:draft.revision,content:{audioAssetId:String(fresh._id)}}),/fixture draft fault/);
      assert.equal((await api.getDraft('student','student',draft.draftId)).content.audioAssetId.toString(),String(privateAudio._id));
      assert.equal((await models.OpenSubmissionAsset.findById(privateAudio._id)).refs.length,1);
      assert.equal((await models.OpenSubmissionAsset.findById(fresh._id)).refs.length,0);
      const writing=await assignment();
      const saved=await api.updateDraft('student','student',writing.draft.draftId,{expectedRevision:1,content:{text:'e\u0301'.repeat(5000)}});
      assert.equal(saved.content.text,'é'.repeat(5000));
    });
    await mark('Submit retry reads fresh draft revision after a concurrent edit; stale content cannot commit',async()=>{
      const writing=await assignment(),draft=await api.updateDraft('student','student',writing.draft.draftId,{expectedRevision:1,content:{text:'Old'}});
      const racing=service(),originalAuth=racing.authService;
      let release,entered;const waiting=new Promise(resolve=>release=resolve),ready=new Promise(resolve=>entered=resolve);let once=true;
      racing.authService=Object.create(originalAuth);
      racing.authService.verifyApprovedStudentOfClass=async(...args)=>{const result=await originalAuth.verifyApprovedStudentOfClass(...args);if(once){once=false;entered();await waiting;}return result;};
      const attempt=racing.submitDraft('student','student',draft.draftId,{expectedRevision:draft.revision,operationKey:randomUUID()});
      await ready;
      await api.updateDraft('student','student',draft.draftId,{expectedRevision:draft.revision,content:{text:'New'}});
      release();await rejectCode(attempt,'OPEN_REVISION_CONFLICT');
      assert.equal(await models.OpenSubmission.countDocuments({activityId:writing.act.activityId}),0);
      assert.equal(await models.OpenRewardEvent.countDocuments({activityId:writing.act.activityId}),0);
      assert.equal((await api.getDraft('student','student',draft.draftId)).content.text,'New');
    });
    await mark('Concurrent archive defeats an in-flight submit before any submission or reward commits',async()=>{
      const writing=await assignment(),draft=await api.updateDraft('student','student',writing.draft.draftId,{expectedRevision:1,content:{text:'Work'}});
      const racing=service(),originalAuth=racing.authService;
      let release,entered;const waiting=new Promise(resolve=>release=resolve),ready=new Promise(resolve=>entered=resolve);let once=true;
      racing.authService=Object.create(originalAuth);
      racing.authService.verifyApprovedStudentOfClass=async(...args)=>{const result=await originalAuth.verifyApprovedStudentOfClass(...args);if(once){once=false;entered();await waiting;}return result;};
      const attempt=racing.submitDraft('student','student',draft.draftId,{expectedRevision:draft.revision,operationKey:randomUUID()});
      await ready;
      await api.archiveActivity('teacher',writing.act.activityId,{expectedRevision:3,operationKey:randomUUID()});
      release();await rejectCode(attempt,'OPEN_ACTIVITY_ARCHIVED');
      assert.equal(await models.OpenSubmission.countDocuments({activityId:writing.act.activityId}),0);
      assert.equal(await models.OpenRewardEvent.countDocuments({activityId:writing.act.activityId}),0);
    });
    await mark('Deleting a teacher profile revokes an existing playback grant immediately',async()=>{
      const grant=await api.issueMediaGrant('teacher','teacher',String(ownAudio._id),{referenceKind:'submission',referenceId:submitted.submissionId,purpose:'submission_audio'});
      const original=userRepo.findByClerkId;
      try {
        userRepo.findByClerkId=async user=>({...await original(user),status:'deleted'});
        await rejectCode(api.streamMediaAsset(null,String(ownAudio._id),grant.opaqueTicket),'OPEN_RESOURCE_NOT_FOUND');
      } finally {userRepo.findByClerkId=original;}
    });
    await mark('Left owner retains own work/rubric and published history without class instructions',async()=>{
      await Membership.updateOne({userId:'student'},{status:'left'});
      const view=await api.getSubmission('student','student',submitted.submissionId);
      assert.equal(view.versionSnapshot.instructions,undefined);assert.equal(view.versionSnapshot.title,undefined);
      assert.equal(view.versionSnapshot.rubric[0].id,'accuracy');assert.equal(view.content.audioAssetId.toString(),String(ownAudio._id));
      const teacher=await api.getSubmission('teacher','teacher',submitted.submissionId);assert.equal(teacher.versionSnapshot.instructions,'Class-only instructions');
      await rejectCode(api.getDraft('student','student',speaking.draft.draftId),'OPEN_RESOURCE_NOT_FOUND');
    });
  } finally {
    if(conn) {
      const marker=await conn.db.collection('_fixture_owner').findOne({_id:owner});
      if(marker) {
        const allowed=new Set(['_fixture_owner','classmemberships','xpEvents','dailyActivities',...OPEN_WORK_MODELS.map(({schema})=>schema.get('collection'))]);
        const collections=await conn.db.listCollections().toArray();assert.ok(collections.every(c=>allowed.has(c.name)));
        for(const c of collections) await conn.db.dropCollection(c.name);
        evidence.cleanup=true;
      }
      await conn.close();
    }
    fs.writeFileSync(new URL('../../../docs/validation/V3-cleanup-atlas-evidence.json',import.meta.url),JSON.stringify(evidence,null,2));
  }
});
