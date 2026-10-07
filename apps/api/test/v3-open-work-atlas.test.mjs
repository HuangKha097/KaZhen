import 'reflect-metadata';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomUUID} from 'node:crypto';
import fs from 'node:fs';
import {deflateSync} from 'node:zlib';
import mongoose from 'mongoose';
import {v2 as cloudinary} from 'cloudinary';
import {databaseConfig,assertFixtureDatabase} from '../dist/database/database-config.js';
import {OPEN_WORK_MODELS} from '../dist/open-work/schemas.js';
import {OpenWorkService} from '../dist/open-work/open-work.service.js';
import {OpenWorkMediaGatewayService} from '../dist/open-work/media-gateway.service.js';
import {ClassMembershipSchema} from '../dist/classes/schemas/membership.schema.js';
import {MembershipsRepository} from '../dist/classes/memberships.repository.js';
import {OpenWorkAuthService} from '../dist/open-work/auth.service.js';

test('V3 repair: actual Atlas + provider upload/save/submit/grade/publication', {timeout:240000}, async t=>{
 process.loadEnvFile(new URL('../.env',import.meta.url));
 const source=databaseConfig(); const owner=randomUUID(); const dbName=`kazhen_test_v3repair_${owner.replaceAll('-','').slice(0,12)}`;
 assertFixtureDatabase(dbName,{NODE_ENV:'test',ENABLE_DB_FIXTURES:'true'}); assert.notEqual(dbName,source.dbName);
 const evidence={recordedAt:new Date().toISOString(),environment:'isolated Atlas fixture + configured Cloudinary',sourceDatabaseReadOnly:true,checks:[],cleanup:false};
 let conn; const binaries=[];
 try {
  conn=await mongoose.createConnection(source.uri,{dbName,autoCreate:false,autoIndex:false,serverSelectionTimeoutMS:15000}).asPromise();
  assert.equal((await conn.db.listCollections().toArray()).length,0);
  await conn.db.collection('_fixture_owner').insertOne({_id:owner});
  const models=Object.fromEntries(OPEN_WORK_MODELS.map(({name,schema})=>[name,conn.model(name,schema)]));
  for(const model of Object.values(models)) {await model.createCollection();await model.createIndexes();}
  const classId=new mongoose.Types.ObjectId();
  const users={teacher:{clerkUserId:'teacher',role:'teacher',status:'active',displayName:'Fixture teacher',_id:new mongoose.Types.ObjectId()},student:{clerkUserId:'student',role:'student',status:'active',displayName:'Fixture student',_id:new mongoose.Types.ObjectId()}};
  const userRepo={findOrCreateFromClerk:async id=>users[id],findByClerkId:async id=>users[id]};
  const classes={findById:async id=>id.toString()===classId.toString()?{_id:classId,teacherId:'teacher',status:'active'}:null};
  const Membership=conn.model('ClassMembership',ClassMembershipSchema);
  await Membership.createCollection();await Membership.createIndexes();
  await Membership.create({userId:'student',classId:classId.toString(),status:'approved'});
  const memberships=new MembershipsRepository(Membership);
  const auth=new OpenWorkAuthService(classes,memberships,userRepo),gateway=new OpenWorkMediaGatewayService();
  const service=new OpenWorkService(...OPEN_WORK_MODELS.map(({name})=>models[name]),auth,userRepo,classes,memberships,gateway,undefined,conn);
  const rubric=[{id:'a',name:'A',description:'Fixture',maxScore:5,weight:1},{id:'b',name:'B',description:'Fixture',maxScore:10,weight:3}];
  const mark=async(name,work)=>t.test(name,async()=>{await work();evidence.checks.push({name,passed:true});});
  async function assignment(kind,methodPolicy) {
   const act=await service.createActivity('teacher',classId.toString(),{operationKey:randomUUID(),kind,title:'Repair fixture',instructions:'Test only'});
   await service.updateActivity('teacher',act.activityId,{expectedRevision:1,methodPolicy,rubric});
   await service.publishActivity('teacher',act.activityId,{expectedRevision:2,operationKey:randomUUID()});
   const slot=await service.createOrResumeDraft('student','student',act.activityId,{operationKey:randomUUID()});
   return {act,slot};
  }
  async function upload(draftId,purpose,buffer,mime,name) {
   const draft=await service.getDraft('student','student',draftId);
   const intent=await service.issueMediaIntent('student','student',draftId,{expectedRevision:draft.revision,operationKey:randomUUID(),purpose,claimedMime:mime,claimedBytes:buffer.length});
   const body=new FormData(); body.append('file',new Blob([buffer],{type:mime}),name);
   for(const [key,value] of Object.entries({api_key:intent.apiKey,timestamp:String(intent.timestamp),signature:intent.signature,public_id:intent.providerPublicId,type:intent.deliveryType}))body.append(key,value);
   const response=await fetch(intent.uploadUrl,{method:'POST',body,signal:AbortSignal.timeout(25000)});
   assert.equal(response.status,200,'Provider upload must succeed');binaries.push({id:intent.providerPublicId,type:intent.resourceType});
   const result=await service.confirmMediaIntent('student','student',intent.intentId,{operationKey:randomUUID(),providerPublicId:intent.providerPublicId,providerResourceType:intent.resourceType,providerDeliveryType:intent.deliveryType});
   assert.equal(result.revision,draft.revision+1); assert.equal(result.metadata.bytes,buffer.length);
   const replay=await service.confirmMediaIntent('student','student',intent.intentId,{operationKey:randomUUID(),providerPublicId:intent.providerPublicId,providerResourceType:intent.resourceType,providerDeliveryType:intent.deliveryType});
   assert.equal(replay.assetId,result.assetId);assert.equal(replay.revision,result.revision);
   const grant=await service.issueMediaGrant('student','student',result.assetId,{referenceKind:'draft',referenceId:draftId,purpose});
   const stream=await service.streamMediaAsset(null,result.assetId,grant.opaqueTicket,undefined,'GET');
   assert.deepEqual(stream.buffer,buffer);assert.equal(stream.statusCode,200);
   return result;
  }
  const writing=await assignment('writing','text_image'),speaking=await assignment('speaking','audio');
  await mark('Actual PNG upload/confirm/reload/private original bytes',async()=>{
   function chunk(type,data) {const out=Buffer.alloc(data.length+12);out.writeUInt32BE(data.length);out.write(type,4);data.copy(out,8);let crc=0xffffffff;for(const byte of out.subarray(4,-4)){crc^=byte;for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}out.writeUInt32BE((crc^0xffffffff)>>>0,out.length-4);return out;}
   const header=Buffer.alloc(13);header.writeUInt32BE(1);header.writeUInt32BE(1,4);header[8]=8;header[9]=2;
   const png=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(Buffer.from([0,128,64,32]))),chunk('IEND',Buffer.alloc(0))]);
   await upload(writing.slot.draftId,'submission_image',png,'image/png','fixture.png');
  });
  await mark('Actual WAV upload/positive duration/reload/private original bytes',async()=>{
   const count=16000*2,wav=Buffer.alloc(44+count*2);wav.write('RIFF',0);wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(16000,24);wav.writeUInt32LE(32000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(count*2,40);for(let i=0;i<count;i++)wav.writeInt16LE(Math.round(Math.sin(i*2*Math.PI*440/16000)*4000),44+i*2);
   const audio=await upload(speaking.slot.draftId,'submission_audio',wav,'audio/wav','fixture.wav');assert.equal(audio.metadata.durationSeconds,2);
  });
  await mark('Actual JPEG upload and canonical submission format',async()=>{
   const jpg=fs.readFileSync(new URL('./fixtures/open-work/one-pixel.jpg',import.meta.url));
   const image=await upload(writing.slot.draftId,'submission_image',jpg,'image/jpeg','one-pixel.jpg');
   assert.ok(['jpg','jpeg'].includes(image.metadata.format));
  });
  await mark('Native WebM/Opus upload; legacy notes reject400; removal/submit retains audio/private bytes',async()=>{
   const browserRecording=fs.readFileSync(new URL('./fixtures/open-work/recorded-opus.webm',import.meta.url));
   const recorded=await assignment('speaking','audio');
   const audio=await upload(recorded.slot.draftId,'submission_audio',browserRecording,'audio/webm','recorded-opus.webm');
   assert.ok(audio.metadata.durationSeconds>0 && audio.metadata.durationSeconds<=60);
   assert.equal(audio.metadata.codec,'opus');assert.ok(['webm','mka'].includes(audio.metadata.format));
   evidence.recordedAudio={format:audio.metadata.format,codec:audio.metadata.codec,durationSeconds:audio.metadata.durationSeconds,bytes:audio.metadata.bytes};
   let draft=await service.getDraft('student','student',recorded.slot.draftId);
   {
    const originalContent=JSON.parse(JSON.stringify(draft.content));
    const withNotes=await service.updateDraft('student','student',draft.draftId,{expectedRevision:draft.revision,content:{...originalContent,text:'Nộp bài nói'}});
    const submissionModel=models.OpenSubmission,receiptModel=models.OpenOperationReceipt,rewardModel=models.OpenRewardEvent;
    const counts=await Promise.all([submissionModel.countDocuments(),receiptModel.countDocuments(),rewardModel.countDocuments()]);
    await assert.rejects(service.submitDraft('student','student',draft.draftId,{expectedRevision:withNotes.revision,operationKey:randomUUID()}),err=>{
     assert.equal(err.getStatus?.(),400);assert.equal(err.response.code,'OPEN_CONTENT_INVALID');return true;
    });
    assert.deepEqual(await Promise.all([submissionModel.countDocuments(),receiptModel.countDocuments(),rewardModel.countDocuments()]),counts);
    const reloaded=await service.getDraft('student','student',draft.draftId);
    assert.equal(reloaded.content.text,'Nộp bài nói');assert.equal(reloaded.content.audioAssetId.toString(),audio.assetId);
    draft=await service.updateDraft('student','student',draft.draftId,{expectedRevision:reloaded.revision,content:{...originalContent,text:''}});
    assert.equal(draft.content.audioAssetId.toString(),audio.assetId);
   }
   const submitted=await service.submitDraft('student','student',draft.draftId,{expectedRevision:draft.revision,operationKey:randomUUID()});
   const teacherView=await service.getSubmission('teacher','teacher',submitted.submissionId);
   assert.equal(teacherView.mediaSnapshots[0].metadata.durationSeconds,audio.metadata.durationSeconds);
   const grant=await service.issueMediaGrant('teacher','teacher',audio.assetId,{referenceKind:'submission',referenceId:submitted.submissionId,purpose:'submission_audio'});
   assert.deepEqual((await service.streamMediaAsset(null,audio.assetId,grant.opaqueTicket,undefined,'GET')).buffer,browserRecording);
  });
  let submission;
  await mark('Text+image save and atomic submission/retry/teacher queue',async()=>{
   const before=await service.getDraft('student','student',writing.slot.draftId);
   // Match the REST wire representation instead of spreading a Mongoose subdocument.
   const content=JSON.parse(JSON.stringify(before.content));assert.equal(content.imageAssetIds.length,2);
   const draft=await service.updateDraft('student','student',before.draftId,{expectedRevision:before.revision,content:{...content,text:'你好！'}});
   assert.equal(draft.content.imageAssetIds.length,2);
   const payload={expectedRevision:draft.revision,operationKey:randomUUID()};
   submission=await service.submitDraft('student','student',draft.draftId,payload);
   const snapshot=await service.getSubmission('student','student',submission.submissionId);
   assert.deepEqual(snapshot.mediaSnapshots.map(m=>m.metadata.format),['png','jpeg']);
   const replay=await service.submitDraft('student','student',draft.draftId,payload);assert.equal(replay.submissionId,submission.submissionId);
   const queue=await service.getTeacherQueue('teacher',classId.toString(),{page:1,limit:20});assert.equal(queue.meta.total,2);assert.equal(queue.data[0].status,'unassessed');
  });
  await mark('Server rubric65/draft privacy/OCC/publication/regrade retains published history',async()=>{
   let view=await service.getSubmission('teacher','teacher',submission.submissionId);
   const payload={operationKey:randomUUID(),expectedSubmissionHeadRevision:view.submissionHeadRevision,criterionScores:[{criterionId:'a',score:4},{criterionId:'b',score:6}],overallFeedback:'Good'};
   const attempts=[payload,{...payload,operationKey:randomUUID()}];
   const concurrent=await Promise.allSettled(attempts.map(p=>service.createAssessment('teacher',submission.submissionId,p)));
   assert.equal(concurrent.filter(r=>r.status==='fulfilled').length,1);
   assert.equal(concurrent.filter(r=>r.status==='rejected'&&r.reason.getStatus()===409).length,1);
   const winner=concurrent.findIndex(r=>r.status==='fulfilled');
   let assessment=concurrent[winner].value;assert.equal(assessment.totalRaw,65);assert.equal(assessment.displayTotal,'65.00');
   const replay=await service.createAssessment('teacher',submission.submissionId,attempts[winner]);assert.equal(replay.assessmentId,assessment.assessmentId);
   await assert.rejects(service.createAssessment('teacher',submission.submissionId,{...attempts[winner],overallFeedback:'Changed'}),e=>e.getResponse().code==='OPERATION_KEY_CONFLICT');
   assert.equal((await service.getSubmission('student','student',submission.submissionId)).publishedAssessment,null);
   assessment=await service.updateAssessment('teacher',assessment.assessmentId,{expectedRevision:assessment.revision,criterionScores:[{criterionId:'a',score:4}],overallFeedback:''});
   await assert.rejects(service.publishAssessment('teacher',assessment.assessmentId,{expectedRevision:assessment.revision,operationKey:randomUUID()}),e=>e.getResponse().code==='OPEN_RUBRIC_INVALID');
   assessment=await service.updateAssessment('teacher',assessment.assessmentId,{expectedRevision:assessment.revision,criterionScores:payload.criterionScores,overallFeedback:'Published feedback'});
   await assert.rejects(service.updateAssessment('teacher',assessment.assessmentId,{expectedRevision:1,criterionScores:payload.criterionScores}),e=>e.getResponse().code==='OPEN_REVISION_CONFLICT');
   const publish={expectedRevision:assessment.revision,operationKey:randomUUID()};
   assessment=await service.publishAssessment('teacher',assessment.assessmentId,publish);await service.publishAssessment('teacher',assessment.assessmentId,publish);
   assert.equal((await service.getSubmission('student','student',submission.submissionId)).publishedAssessment.displayTotal,'65.00');
   view=await service.getSubmission('teacher','teacher',submission.submissionId);
   const regrade=await service.createAssessment('teacher',submission.submissionId,{...payload,operationKey:randomUUID(),expectedSubmissionHeadRevision:view.submissionHeadRevision,regradeReason:'Correction',criterionScores:[{criterionId:'a',score:5},{criterionId:'b',score:10}]});
   assert.equal(regrade.assessmentRevision,2);assert.equal((await service.getSubmission('student','student',submission.submissionId)).publishedAssessment.displayTotal,'65.00');
   await service.publishAssessment('teacher',regrade.assessmentId,{expectedRevision:regrade.revision,operationKey:randomUUID()});
   const history=await service.getSubmissionHistory('student','student',submission.submissionId);assert.equal(history[0].publishedAssessments.length,2);
   assert.equal(await models.OpenRewardEvent.countDocuments(),2);
   assert.equal(await models.OpenRewardEvent.countDocuments({activityId:writing.act.activityId}),1);assert.equal((await models.OpenRewardEvent.findOne({activityId:writing.act.activityId})).amount,10);
  });
 } finally {
  for(const binary of binaries) {const result=await cloudinary.uploader.destroy(binary.id,{resource_type:binary.type,type:'authenticated'});assert.ok(['ok','not found'].includes(result.result));}
  if(conn) {
   const marker=await conn.db.collection('_fixture_owner').findOne({_id:owner});
   if(marker) {const allowed=new Set(['_fixture_owner','dailyActivities','classmemberships',...OPEN_WORK_MODELS.map(({schema})=>schema.get('collection'))]);const collections=await conn.db.listCollections().toArray();assert.ok(collections.every(c=>allowed.has(c.name)));for(const c of collections) await conn.db.dropCollection(c.name);evidence.cleanup=true;}
   await conn.close();
  }
  fs.writeFileSync(new URL('../../../docs/validation/V3-open-work-repair-atlas-evidence.json',import.meta.url),JSON.stringify(evidence,null,2));
 }
});
