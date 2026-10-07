import 'reflect-metadata';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import mongoose from 'mongoose';
import {databaseConfig,assertFixtureDatabase} from '../dist/database/database-config.js';
import {OPEN_WORK_MODELS,canonicalSnapshot,snapshotChecksum} from '../dist/open-work/schemas.js';
import {openCollectionSpecs,planOpenMigration,applyOpenMigration} from '../dist/open-work/migration.js';
import {TransactionService} from '../dist/database/transaction.service.js';
import {XpEventSchema} from '../dist/progress/schemas/xp-event.schema.js';
import {DailyActivitySchema} from '../dist/progress/schemas/daily-activity.schema.js';
import {XpEventsRepository} from '../dist/progress/xp-events.repository.js';
import {fixtures,id} from './v3-p1-01-fixtures.mjs';

async function catalog(db,documents=false){
 const items=await db.listCollections({}, {nameOnly:false}).toArray();
 return Promise.all(items.sort((a,b)=>a.name.localeCompare(b.name)).map(async c=>({name:c.name,type:c.type,options:c.options,indexes:c.type==='collection'?await db.collection(c.name).listIndexes().toArray():[],count:await db.collection(c.name).countDocuments(),...(documents?{checksum:snapshotChecksum(await db.collection(c.name).find().sort({_id:1}).toArray())}:{})})));
}
function planNodes(value){if(!value||typeof value!=='object')return [];return [value,...Object.values(value).flatMap(planNodes)]}

test('V3-P1-01 actual Atlas additive migration, immutable history, race, CAS, EXPLAIN and legacy compatibility',{timeout:360000},async t=>{
 if(process.env.NODE_ENV==='production')throw new Error('Fixture refused in production');
 const envFile=new URL('../.env',import.meta.url);if(fs.existsSync(envFile))process.loadEnvFile(envFile);
 if(process.env.NODE_ENV==='production')throw new Error('Production environment refused');
 const sourceConfig=databaseConfig({...process.env,ENABLE_DB_FIXTURES:'false'});
 const owner=randomUUID(),database=`kazhen_test_v3p101_${owner.replaceAll('-','').slice(0,12)}`;
 assertFixtureDatabase(database,{NODE_ENV:'test',ENABLE_DB_FIXTURES:'true'});assert.notEqual(database,sourceConfig.dbName);
 const config=databaseConfig({...process.env,NODE_ENV:'test',ENABLE_DB_FIXTURES:'true',MONGODB_DB_NAME:database});
 const evidence={recordedAt:new Date().toISOString(),node:process.version,mongoose:mongoose.version,database,sourceDatabase:sourceConfig.dbName,sourceReadOnly:true,checks:[],uniqueRaces:[],explains:[],cleanup:false};
 let connection,source,owned=false,passed=false;
 const allowed=new Set(['_v3_p101_fixture','xpEvents','dailyActivities','dailyactivities',...openCollectionSpecs().map(s=>s.collection)]);
 try{
  try{
   source=await mongoose.createConnection(config.uri,{dbName:sourceConfig.dbName,autoIndex:false,autoCreate:false,serverSelectionTimeoutMS:15000}).asPromise();
   connection=await mongoose.createConnection(config.uri,{dbName:database,autoIndex:false,autoCreate:false,serverSelectionTimeoutMS:15000}).asPromise();
  }catch(e){throw new Error(`Atlas connection failed (${e.name}); credentials omitted`)}
  evidence.sourceBefore=await catalog(source.db);
  assert.deepEqual(await connection.db.listCollections().toArray(),[],'Refuse pre-existing namespace');
  await connection.db.collection('_v3_p101_fixture').insertOne({_id:owner});owned=true;
  const models=Object.fromEntries(OPEN_WORK_MODELS.map(({name,schema})=>[name,connection.model(name,schema)]));
  const Xp=connection.model('LegacyXpFixture',XpEventSchema),Daily=connection.model('LegacyDayFixture',DailyActivitySchema);
  await Xp.createCollection();await Xp.createIndexes();await Daily.createCollection();await Daily.createIndexes();
  await Xp.create({userId:'legacy_fixture',attemptId:id(),amount:10});await Daily.create({userId:'legacy_fixture',localDate:'2026-10-05'});
  await connection.db.collection('dailyactivities').insertOne({userId:'case_variant_fixture',localDate:'2026-10-04'});
  const legacyNames=new Set(['xpEvents','dailyActivities','dailyactivities']);
  const legacyBefore=(await catalog(connection.db,true)).filter(c=>legacyNames.has(c.name));
  async function group(name,work){await t.test(name,async()=>{await work();evidence.checks.push({name,passed:true})})}
  await group('dry-run is read-only; real server validators/indexes; repeat apply preserves catalog',async()=>{
   const before=await catalog(connection.db,true),plan=await planOpenMigration(connection.db);
   assert.equal(plan.collections.length,10);assert.ok(plan.collections.every(c=>c.createCollection));assert.equal(plan.collections.flatMap(c=>c.missingIndexes).length,15);
   assert.deepEqual(await catalog(connection.db,true),before);
   const applied=await applyOpenMigration(connection.db);assert.ok(applied.applied);assert.ok(applied.collections.every(c=>!c.createCollection&&!c.missingIndexes.length));
   const catalogBeforeRepeat=await catalog(connection.db,true);await applyOpenMigration(connection.db);assert.deepEqual(await catalog(connection.db,true),catalogBeforeRepeat);
   evidence.indexCatalog=applied.collections;assert.equal(applied.collections.flatMap(c=>c.existingIndexes).length,25);
   await assert.rejects(models.OpenActivity.collection.insertOne({_id:id(),unapproved:true}),e=>e.code===121);
  });
  await group('all nine compound unique keys reject eight simultaneous writers',async()=>{
   for(const {name,schema} of OPEN_WORK_MODELS){
    if(!schema.indexes().some(([,o])=>o.unique))continue;
    const value=fixtures()[name];if(value.providerIdentity)value.providerIdentity.publicId=`fixture/race/${name}`;
    const results=await Promise.allSettled(Array.from({length:8},()=>models[name].create(value)));
    assert.equal(results.filter(r=>r.status==='fulfilled').length,1,`${name}: one winner`);
    assert.equal(results.filter(r=>r.status==='rejected'&&r.reason.code===11000).length,7,`${name}: seven duplicate keys`);
    const winner=results.find(r=>r.status==='fulfilled').value;assert.equal(await models[name].countDocuments({_id:winner._id}),1);
    evidence.uniqueRaces.push({model:name,index:schema.indexes().find(([,o])=>o.unique)[1].name,writers:8,committed:1,duplicateKey:7});
   }assert.equal(evidence.uniqueRaces.length,9);
  });
  await group('version/content/policy/receipt/reward history immutable; new version leaves pinned snapshot',async()=>{
   const f=fixtures(),v=await models.OpenActivityVersion.create(f.OpenActivityVersion);const original=v.snapshotChecksum;
   v.snapshot.title='changed';await assert.rejects(v.save(),/OPEN_IMMUTABLE_DOCUMENT/);
   for(const [name,field,value] of [['OpenActivityVersion','snapshot.title','changed'],['OpenSubmission','content.text','changed'],['OpenOperationReceipt','fingerprint','b'.repeat(64)],['OpenRewardEvent','amount',20]]){
    const old=await models[name].create(fixtures()[name]);const before=snapshotChecksum(old.toObject());
    await assert.rejects(models[name].updateOne({_id:old._id},{$set:{[field]:value}},{strict:false}),/OPEN_IMMUTABLE/);
    await assert.rejects(models[name].replaceOne({_id:old._id},fixtures()[name]),/OPEN_IMMUTABLE/);
    await assert.rejects(models[name].findOneAndUpdate({_id:old._id},[{$set:{[field]:value}}],{updatePipeline:true}),/OPEN_IMMUTABLE/);
    await assert.rejects(models[name].bulkWrite([{deleteOne:{filter:{_id:old._id}}}]),/OPEN_IMMUTABLE/);
    assert.equal(snapshotChecksum((await models[name].findById(old._id)).toObject()),before);
   }
   const second=fixtures().OpenActivityVersion;second.activityId=f.OpenActivityVersion.activityId;second.version=2;second.snapshot.rubric[0].maxScore=20;second.snapshot.policy.audioMaxDurationSeconds=30;
   await models.OpenActivityVersion.create(second);assert.equal((await models.OpenActivityVersion.findById(v._id)).snapshotChecksum,original);
   const head=await models.OpenSubmissionHead.create({...f.OpenSubmissionHead,pinnedVersionId:v._id});
   await assert.rejects(models.OpenSubmissionHead.updateOne({_id:head._id},{$set:{pinnedVersionId:id()}},{strict:false}),/OPEN_PINNED_IDENTITY/);
   const draft=await models.OpenSubmissionDraft.create(f.OpenSubmissionDraft);
   draft.policySnapshot.audioMaxBytes=1;await assert.rejects(draft.save(),/OPEN_PINNED_IDENTITY/);
   await assert.rejects(models.OpenSubmissionDraft.updateOne({_id:draft._id},{$set:{'policySnapshot.audioMaxBytes':1}},{strict:false}),/OPEN_PINNED_IDENTITY/);
   const receipt=fixtures().OpenOperationReceipt;receipt.key=randomUUID();await models.OpenOperationReceipt.create(receipt);
   await assert.rejects(models.OpenOperationReceipt.create({...receipt,fingerprint:'c'.repeat(64)}),e=>e.code===11000);
  });
  await group('draft/head CAS and assessment optimistic concurrency preserve winner; regrade appends history',async()=>{
   const f=fixtures(),draft=await models.OpenSubmissionDraft.create(f.OpenSubmissionDraft),head=await models.OpenSubmissionHead.create(f.OpenSubmissionHead);
   const outcomes=await Promise.all(['甲','乙'].map(text=>models.OpenSubmissionDraft.updateOne({_id:draft._id,revision:1},{$set:{'content.text':text},$inc:{revision:1}})));
   assert.equal(outcomes.reduce((n,r)=>n+r.modifiedCount,0),1);assert.equal((await models.OpenSubmissionDraft.findById(draft._id)).revision,2);
   draft.content.text='stale document';await assert.rejects(draft.save(),e=>e.name==='VersionError');
   const currentDraft=await models.OpenSubmissionDraft.findById(draft._id);currentDraft.content.text='document CAS';await currentDraft.save();assert.equal(currentDraft.revision,3);
   assert.equal((await models.OpenSubmissionDraft.updateOne({_id:draft._id,revision:2},{$set:{'content.text':'stale query'}})).modifiedCount,0);
   const heads=await Promise.all([id(),id()].map(currentSubmissionId=>models.OpenSubmissionHead.updateOne({_id:head._id,headRevision:1},{$set:{currentSubmissionId},$inc:{headRevision:1}})));
   assert.equal(heads.reduce((n,r)=>n+r.modifiedCount,0),1);
   const assessment=await models.OpenAssessment.create(f.OpenAssessment);
   const [a,b]=await Promise.all([models.OpenAssessment.findById(assessment._id),models.OpenAssessment.findById(assessment._id)]);
   a.overallFeedback='first';await a.save();b.overallFeedback='stale';await assert.rejects(b.save(),e=>e.name==='VersionError');
   a.criterionScores=[{criterionId:'accuracy',score:8}];a.totalRaw=80;a.displayTotal='80.00';a.status='published';a.publishedAt=new Date();await a.save();
   const publishedHash=snapshotChecksum(a.toObject());a.overallFeedback='cannot edit';await assert.rejects(a.save(),/OPEN_IMMUTABLE/);
   await models.OpenAssessment.create({...f.OpenAssessment,assessmentRevision:2,regradeReason:'Correction'});
   assert.equal(snapshotChecksum((await models.OpenAssessment.findById(a._id)).toObject()),publishedHash);
   const assetFixture=fixtures().OpenSubmissionAsset,asset=await models.OpenSubmissionAsset.create({...assetFixture,status:'pending',metadata:null});
   asset.metadata=assetFixture.metadata;asset.status='ready';await asset.save();
   asset.metadata.bytes=1001;await assert.rejects(asset.save(),/OPEN_PINNED_IDENTITY/);
   const held=await models.OpenSubmissionAsset.findById(asset._id);held.backupHolds=['fixture_hold'];await held.save();held.status='deleting';await assert.rejects(held.save(),/Referenced\/held/);
   await assert.rejects(models.OpenSubmissionAsset.updateOne({_id:asset._id},{$set:{status:'deleted'}}),/OPEN_USE_DOCUMENT_SAVE_FOR_ASSET/);
  });
  await group('sequential multi-collection transaction abort and commit; no V1/V2 reward writes',async()=>{
   const tx=new TransactionService(connection),f=fixtures();f.OpenSubmission.userId='legacy_fixture';f.OpenRewardEvent.userId='legacy_fixture';f.OpenOperationReceipt.actor='legacy_fixture';f.OpenOperationReceipt.key=randomUUID();let sessionSeen;
   async function write(session){sessionSeen=session;const [sub]=await models.OpenSubmission.create([f.OpenSubmission],{session});await models.OpenOperationReceipt.create([{...f.OpenOperationReceipt,receipt:{...f.OpenOperationReceipt.receipt,resourceId:sub._id}}],{session});await models.OpenRewardEvent.create([{...f.OpenRewardEvent,submissionId:sub._id}],{session})}
   await assert.rejects(tx.run(async s=>{await write(s);throw new Error('fixture_abort')}),/fixture_abort/);
   assert.equal(sessionSeen.hasEnded,true);assert.equal(await models.OpenSubmission.countDocuments({slotId:f.OpenSubmission.slotId}),0);assert.equal(await models.OpenOperationReceipt.countDocuments({key:f.OpenOperationReceipt.key}),0);assert.equal(await models.OpenRewardEvent.countDocuments({activityId:f.OpenRewardEvent.activityId}),0);
   await tx.run(write);assert.equal(sessionSeen.hasEnded,true);assert.equal(await models.OpenRewardEvent.countDocuments({activityId:f.OpenRewardEvent.activityId}),1);
   assert.equal(await new XpEventsRepository(Xp).getUserTotalXp('legacy_fixture'),10);
   assert.equal((await models.OpenRewardEvent.aggregate([{$match:{userId:'legacy_fixture'}},{$group:{_id:null,total:{$sum:'$amount'}}}]))[0].total,10);
  });
  await group('actual unhinted EXPLAIN selects history/queue/list/draft/intent/orphan indexes',async()=>{
   const classId=id(),user='explain_owner',versionId=id();
   for(let batch=0;batch<5;batch++)await Promise.all(Array.from({length:20},async(_,i)=>{
    const n=batch*20+i,f=fixtures();await models.OpenSubmission.create({...f.OpenSubmission,classId:n%5===0?classId:id(),userId:n%5===0?user:`fixture_user_${n}`,submittedAt:new Date(Date.now()+n)});
    await models.OpenActivity.create({...f.OpenActivity,classId:n%5===0?classId:id(),status:'published'});
    await models.OpenSubmissionDraft.create({...f.OpenSubmissionDraft,userId:n%5===0?user:`fixture_user_${n}`,activityVersionId:versionId});
    await models.OpenMediaIntent.create({...f.OpenMediaIntent,providerIdentity:{...f.OpenMediaIntent.providerIdentity,publicId:`fixture/explain/${n}`}});
    await models.OpenSubmissionAsset.create({...f.OpenSubmissionAsset,providerIdentity:{...f.OpenSubmissionAsset.providerIdentity,publicId:`fixture/explain/${n}`}});
   }));
   const cases=[['openSubmissions',{userId:user},{submittedAt:-1,_id:-1},'open_student_history'],['openSubmissions',{classId},{submittedAt:-1,_id:-1},'open_teacher_queue'],['openActivities',{classId,status:'published'},{updatedAt:-1,_id:-1},'open_activity_list'],['openSubmissionDrafts',{userId:user,activityVersionId:versionId},null,'open_draft_lookup'],['openMediaIntents',{status:'reserved',expiresAt:{$lte:new Date(Date.now()+7200000)}},{expiresAt:1,_id:1},'open_intent_expiry_scan'],['openSubmissionAssets',{status:'ready',updatedAt:{$lte:new Date(Date.now()+7200000)}},{updatedAt:1,_id:1},'open_orphan_scan']];
   for(const [collection,filter,sort,index] of cases){let query=connection.db.collection(collection).find(filter).limit(10);if(sort)query=query.sort(sort);const result=await query.explain('executionStats');const nodes=planNodes(result.queryPlanner.winningPlan);
    assert.ok(nodes.some(n=>n.indexName===index),`${index}: winning index`);assert.ok(!nodes.some(n=>n.stage==='COLLSCAN'));assert.ok(!nodes.some(n=>n.stage==='SORT'));assert.equal(result.executionStats.nReturned,10);
    evidence.explains.push({collection,index,hinted:false,nReturned:result.executionStats.nReturned,keysExamined:result.executionStats.totalKeysExamined,docsExamined:result.executionStats.totalDocsExamined,executionTimeMillis:result.executionStats.executionTimeMillis});
   }
  });
  await group('extra indexes preserved; incompatible index/options/TTL rejected before mutation',async()=>{
   const c=models.OpenActivity.collection;await c.createIndex({teacherUserId:1},{name:'fixture_extra'});await applyOpenMigration(connection.db);assert.ok((await c.listIndexes().toArray()).some(i=>i.name==='fixture_extra'));
   await c.dropIndex('open_activity_list');await c.createIndex({status:1,classId:1,updatedAt:-1,_id:-1},{name:'open_activity_list'});
   const before=await catalog(connection.db,true);await assert.rejects(applyOpenMigration(connection.db),/OPEN_INDEX_OPTIONS_CONFLICT/);assert.deepEqual(await catalog(connection.db,true),before);
   await c.dropIndex('open_activity_list');await applyOpenMigration(connection.db);
   const intent=models.OpenMediaIntent.collection;await intent.createIndex({expiresAt:1},{name:'fixture_ttl',expireAfterSeconds:360000});await assert.rejects(planOpenMigration(connection.db),/OPEN_UNAPPROVED_TTL/);await intent.dropIndex('fixture_ttl');
   const spec=openCollectionSpecs().find(s=>s.collection==='openActivities');await connection.db.command({collMod:spec.collection,validationAction:'warn'});
   await assert.rejects(applyOpenMigration(connection.db),/OPEN_COLLECTION_OPTIONS_CONFLICT/);await connection.db.command({collMod:spec.collection,validationAction:'error'});
   await applyOpenMigration(connection.db);
  });
  await group('old models/catalog/rewards unchanged after additive migration; preview catalog unchanged',async()=>{
   assert.deepEqual((await catalog(connection.db,true)).filter(c=>legacyNames.has(c.name)),legacyBefore);
   assert.equal(await new XpEventsRepository(Xp).getUserTotalXp('legacy_fixture'),10);assert.equal(await Daily.countDocuments({userId:'legacy_fixture'}),1);
   evidence.legacyBefore=legacyBefore;evidence.legacyAfter=(await catalog(connection.db,true)).filter(c=>legacyNames.has(c.name));
   evidence.sourceAfter=await catalog(source.db);assert.deepEqual(evidence.sourceAfter,evidence.sourceBefore);
   evidence.finalCatalog=(await planOpenMigration(connection.db)).collections;
  });
  passed=evidence.checks.length===8;
 }finally{
  if(owned){
   assertFixtureDatabase(database,{NODE_ENV:'test',ENABLE_DB_FIXTURES:'true'});assert.equal(connection.name,database);
   assert.ok(await connection.db.collection('_v3_p101_fixture').findOne({_id:owner}),'Ownership marker required for cleanup');
   assert.ok((await connection.db.listCollections().toArray()).every(c=>allowed.has(c.name)),'Unexpected collection: refuse cleanup');
   await connection.dropDatabase();assert.deepEqual(await connection.db.listCollections().toArray(),[]);evidence.cleanup=true;
  }
  if(connection)await connection.close();if(source)await source.close();
  evidence.passed=passed&&evidence.cleanup;
  const output=new URL(evidence.passed?'../../../docs/validation/V3-P1-01-atlas-evidence.json':'../../../tmp/V3-P1-01-atlas-attempt.json',import.meta.url);
  fs.writeFileSync(output,JSON.stringify(evidence,null,2)+'\n');
 }
});
