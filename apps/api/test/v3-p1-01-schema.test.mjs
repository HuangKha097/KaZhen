import assert from 'node:assert/strict';
import {test} from 'node:test';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import mongoose from 'mongoose';
import {OPEN_WORK_MODELS,snapshotChecksum} from '../dist/open-work/schemas.js';
import {initialOpenPolicySnapshot} from '../dist/open-work/policy.js';
import {openCollectionSpecs} from '../dist/open-work/migration.js';
import {fixtures,versionSnapshot,id} from './v3-p1-01-fixtures.mjs';
const connection=mongoose.createConnection();const models=Object.fromEntries(OPEN_WORK_MODELS.map(({name,schema})=>[name,connection.model(name,schema)]));

test('V3-P1-01 migration CLI rejects ambiguous/missing target before connection',()=>{
 const script=fileURLToPath(new URL('../scripts/v3-p1-01-migrate.mjs',import.meta.url));
 for(const args of [[],['--db=kazhen_dev','--apply','--dry-run'],['--db=one','--db=two']]){const result=spawnSync(process.execPath,[script,...args],{encoding:'utf8'});assert.notEqual(result.status,0);assert.match(result.stderr,/Usage:/)}
});
test('V3-P1-01 model registration, strict shape, snapshots and initial policy',async()=>{
 const input=fixtures();for(const {name,schema} of OPEN_WORK_MODELS){assert.equal(schema.options.autoCreate,false);assert.equal(schema.options.autoIndex,false);assert.equal(schema.options.strict,'throw');await new models[name](input[name]).validate();assert.throws(()=>new models[name]({...input[name],unapprovedField:true}),/strict mode/);assert.ok(schema.indexes().every(([,o])=>o.expireAfterSeconds===undefined))}
 const p=initialOpenPolicySnapshot();p.audioMaxBytes=1;assert.equal(initialOpenPolicySnapshot().audioMaxBytes,5242880);
 const v=new models.OpenActivityVersion(input.OpenActivityVersion);await v.validate();assert.equal(v.snapshotChecksum,snapshotChecksum(v.snapshot));
 assert.equal(snapshotChecksum({b:2,a:1}),snapshotChecksum({a:1,b:2}));
 assert.equal(openCollectionSpecs().length,10);assert.ok(openCollectionSpecs().every(s=>s.validator.$jsonSchema.additionalProperties===false));
 assert.ok(openCollectionSpecs().every(s=>s.validator.$jsonSchema.properties.__v && s.validator.$jsonSchema.required.includes('__v')));
});
test('V3-P1-01 rejects invalid rubric, policy, schedule and unsupported field shape',async()=>{
 for(const mutate of [v=>v.snapshot.rubric[0].weight=0,v=>v.snapshot.rubric[0].maxScore=Infinity,v=>v.snapshot.rubric.push({...v.snapshot.rubric[0]}),v=>v.snapshot.policy.maxImages=0,v=>v.snapshot.policy.binaryBackup.encryptionRequired=false,v=>v.snapshot.policy.firstSubmissionXp=20,v=>v.snapshot.methodPolicy='audio',v=>{v.snapshot.opensAt=new Date(100);v.snapshot.deadline=new Date(100)}]){const v=fixtures().OpenActivityVersion;mutate(v);await assert.rejects(new models.OpenActivityVersion(v).validate())}
 const v=fixtures().OpenActivityVersion;delete v.snapshot.policy.audioMaxBytes;await assert.rejects(new models.OpenActivityVersion(v).validate());
});
test('V3-P1-01 content method/NFC/code points/media snapshot association and caps',async()=>{
 const input=fixtures();input.OpenSubmission.content.text='e\u0301';const doc=new models.OpenSubmission(input.OpenSubmission);await doc.validate();assert.equal(doc.content.text,'é');
 const limit=fixtures().OpenSubmission;limit.content.text='𠮷'.repeat(5000);await new models.OpenSubmission(limit).validate();limit.content.text+='𠮷';await assert.rejects(new models.OpenSubmission(limit).validate());
 for(const text of ['', '  ']){const v=fixtures().OpenSubmission;v.content.text=text;await assert.rejects(new models.OpenSubmission(v).validate())}
 const imageId=id();const image=fixtures().OpenSubmission;image.versionSnapshot=versionSnapshot('writing','image');image.content={imageAssetIds:[imageId]};image.mediaSnapshots=[{assetId:imageId,ownerUserId:image.userId,metadata:{kind:'image',format:'png',mime:'image/png',bytes:1000,width:100,height:100,checksum:'a'.repeat(64)}}];await new models.OpenSubmission(image).validate();
 for(const mutate of [v=>v.mediaSnapshots[0].ownerUserId='other',v=>v.mediaSnapshots[0].assetId=id(),v=>v.mediaSnapshots[0].metadata.width=5000,v=>v.mediaSnapshots[0].metadata.bytes=2097153,v=>v.mediaSnapshots[0].metadata.format='heic',v=>v.content.imageAssetIds.push(imageId)]){const v=JSON.parse(JSON.stringify(image));mutate(v);await assert.rejects(new models.OpenSubmission(v).validate(), e=>!Object.values(e.errors??{}).some(error=>error.name==='CastError'))}
 const audioId=id(),audio=fixtures().OpenSubmission;audio.versionSnapshot=versionSnapshot('speaking','audio');audio.content={audioAssetId:audioId};audio.mediaSnapshots=[{assetId:audioId,ownerUserId:audio.userId,metadata:{kind:'audio',format:'mp4',codec:'aac',mime:'audio/mp4',bytes:1000,durationSeconds:2,checksum:'a'.repeat(64)}}];await new models.OpenSubmission(audio).validate();audio.mediaSnapshots[0].metadata.durationSeconds=61;await assert.rejects(new models.OpenSubmission(audio).validate());
 audio.mediaSnapshots[0].metadata.durationSeconds=2;audio.mediaSnapshots[0].metadata.codec='mp3';await assert.rejects(new models.OpenSubmission(audio).validate());
});
test('V3-P1-01 draft/pending/publication states are distinct and audit/content validated',async()=>{
 const input=fixtures();const draft=new models.OpenAssessment(input.OpenAssessment);await draft.validate();assert.equal(draft.totalRaw,null);assert.equal(draft.publishedAt,null);
 for(const change of [{assessmentRevision:2},{status:'published',publishedAt:new Date()},{criterionScores:[{criterionId:'accuracy',score:11}]},{criterionScores:[{criterionId:'unknown',score:1}]},{criterionScores:[{criterionId:'accuracy',score:1},{criterionId:'accuracy',score:2}]}])await assert.rejects(new models.OpenAssessment({...input.OpenAssessment,...change}).validate());
 const held={...input.OpenSubmissionAsset,status:'deleted',backupHolds:['fixture_manifest']};await assert.rejects(new models.OpenSubmissionAsset(held).validate());
 await assert.rejects(new models.OpenSubmissionAsset({...input.OpenSubmissionAsset,metadata:null}).validate());
});
test('V3-P1-01 model write guards reject modifiers/replacements/pipelines/bulk before network',async()=>{
 for(const name of ['OpenActivityVersion','OpenSubmission','OpenOperationReceipt','OpenRewardEvent']){const Model=models[name];for(const work of [()=>Model.updateOne({},{$set:{schemaVersion:1}},{strict:false}),()=>Model.replaceOne({},fixtures()[name]),()=>Model.findOneAndUpdate({},[{$set:{schemaVersion:1}}],{updatePipeline:true}),()=>Model.deleteMany({}),()=>Model.bulkWrite([{deleteMany:{filter:{}}}]),()=>Model.insertMany([fixtures()[name]])])await assert.rejects(async()=>await work(),/OPEN_/)}
 await assert.rejects(models.OpenSubmissionHead.updateOne({},{$set:{pinnedVersionId:id()}},{strict:false}),/OPEN_PINNED_IDENTITY/);
 await assert.rejects(models.OpenSubmissionDraft.updateOne({},[{$set:{policySnapshot:{}}}],{updatePipeline:true}),/OPEN_UPDATE_PIPELINE_UNSUPPORTED/);
 await assert.rejects(models.OpenAssessment.updateOne({},{$set:{status:'published'}}),/OPEN_USE_DOCUMENT_SAVE/);
 await assert.rejects(models.OpenSubmissionDraft.updateOne({},{$set:{'content.text':'unsafe'}}),/OPEN_EXPECTED_REVISION_REQUIRED/);
 await assert.rejects(models.OpenSubmissionDraft.updateOne({revision:1},{$set:{revision:9}}),/OPEN_INVALID_REVISION_WRITE/);
});
