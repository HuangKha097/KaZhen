import '../apps/api/node_modules/reflect-metadata/Reflect.js';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import mongoose from '../apps/api/node_modules/mongoose/index.js';
import { loadEnvironment, BSON, MongoClient, writeBackup, restoreBackup, unseal, documentHash,
  assertIsolatedTarget, normalizedIndexes } from './backup-core.mjs';
import { WeeklyChallengeSchema } from '../apps/api/dist/challenges/schemas/weekly-challenge.schema.js';
import { ChallengeAttemptSchema } from '../apps/api/dist/challenges/schemas/challenge-attempt.schema.js';
import { LearningClassSchema } from '../apps/api/dist/classes/schemas/class.schema.js';
import { ClassMembershipSchema } from '../apps/api/dist/classes/schemas/membership.schema.js';
import { UserSchema } from '../apps/api/dist/users/schemas/user.schema.js';
import { XpEventSchema } from '../apps/api/dist/progress/schemas/xp-event.schema.js';
import { DailyActivitySchema } from '../apps/api/dist/progress/schemas/daily-activity.schema.js';
import { WeeklyChallengesRepository } from '../apps/api/dist/challenges/weekly-challenges.repository.js';
import { ChallengeAttemptsRepository } from '../apps/api/dist/challenges/challenge-attempts.repository.js';
import { ClassesRepository } from '../apps/api/dist/classes/classes.repository.js';
import { MembershipsRepository } from '../apps/api/dist/classes/memberships.repository.js';
import { UsersRepository } from '../apps/api/dist/users/users.repository.js';
import { XpEventsRepository } from '../apps/api/dist/progress/xp-events.repository.js';
import { DailyActivitiesRepository } from '../apps/api/dist/progress/daily-activities.repository.js';
import { StreakService } from '../apps/api/dist/progress/streak.service.js';
import { ChallengesService } from '../apps/api/dist/challenges/challenges.service.js';
import { getVietnamIsoWeekAndYear, getVietnamWeekDateRange } from '../apps/api/dist/progress/vietnam-time.js';

loadEnvironment();
const uri = process.env.MONGODB_URI;
const keyHex = process.env.BACKUP_ENCRYPTION_KEY;
const suffix = `${Date.now().toString(36)}_${randomBytes(2).toString('hex')}`;
const names = { source:`kazhen_test_b3s_${suffix}`, target:`kazhen_test_b3r_${suffix}`, preview:`kazhen_test_b3p_${suffix}` };
for (const name of Object.values(names)) assertIsolatedTarget(name, 'kazhen_dev');
const client = new MongoClient(uri, { serverSelectionTimeoutMS:15000 });
const owned = [];
const connections = [];
const evidence = { ticket:'V2-P3-03', startedAt:new Date().toISOString(),
  commit:process.env.GITHUB_SHA || null, runId:process.env.GITHUB_RUN_ID || null,
  namespaces:names, checks:[], cleanup:[] };

async function claim(name) {
  assert.deepEqual(await client.db(name).listCollections().toArray(), []);
  owned.push(name);
}

async function app(name) {
  const connection = await mongoose.createConnection(uri, { dbName:name, autoCreate:false, autoIndex:false }).asPromise();
  connections.push(connection);
  const specs = {Class:['LearningClass',LearningClassSchema],Membership:['ClassMembership',ClassMembershipSchema],
    Challenge:['WeeklyChallenge',WeeklyChallengeSchema],Attempt:['ChallengeAttempt',ChallengeAttemptSchema],
    User:['User',UserSchema],Xp:['XpEvent',XpEventSchema],Activity:['DailyActivity',DailyActivitySchema]};
  const models = Object.fromEntries(Object.entries(specs).map(([name, [model,schema]])=>[name,connection.model(model,schema)]));
  const xp = new XpEventsRepository(models.Xp);
  const streak = new StreakService(new DailyActivitiesRepository(models.Activity), {findByUser:async()=>[]}, xp);
  const service = new ChallengesService(new WeeklyChallengesRepository(models.Challenge),new ChallengeAttemptsRepository(models.Attempt),
    new ClassesRepository(models.Class),new MembershipsRepository(models.Membership),{getPracticePrompts:async()=>[]},xp,streak,
    connection,new UsersRepository(models.User));
  return {connection,models,service};
}

try {
  await client.connect();
  const downloadedDirectory = process.argv[2];
  if (downloadedDirectory) {
    const files = (await fs.readdir(downloadedDirectory)).filter(name=>name.endsWith('.json'));
    assert.equal(files.length,1,'Exactly one downloaded encrypted artifact required');
    await claim(names.preview);
    evidence.previewRestore = await restoreBackup({uri,keyHex,file:path.join(downloadedDirectory,files[0]),targetDatabase:names.preview});
    assert(evidence.previewRestore.rpoAgeMs <= 86400000);
    assert(evidence.previewRestore.durationMs <= 14400000);
    evidence.checks.push('downloaded Actions artifact: records/BSON hashes/index definitions/RPO/RTO');
  }
  await claim(names.source);
  const source = await app(names.source);
  for (const model of Object.values(source.models)) { await model.createCollection(); await model.createIndexes(); }
  const {Class,Membership,Challenge,Attempt,User,Xp,Activity} = source.models;
  const classId = new mongoose.Types.ObjectId();
  await Class.create({_id:classId,teacherId:'qa_teacher',name:'V2-P3-03 isolated drill',code:'B3DRILL',status:'active'});
  await User.create({clerkUserId:'qa_teacher',displayName:'Teacher',role:'teacher',status:'active',lastEventTimestamp:Date.now()});
  const startAt = new Date(Date.now()-600000);
  const {year,weekNumber} = getVietnamIsoWeekAndYear(startAt);
  const {deadlineWindow} = getVietnamWeekDateRange(year,weekNumber);
  const deadline = new Date(Math.min(Date.now()+3600000,deadlineWindow.getTime()-1));
  const questions = Array.from({length:3},(_,i)=>({questionId:`q${i}`,prompt:`Private drill ${i}`,
    options:['A','B'],correctIndex:0,explanation:'P303_PRIVATE_ANSWER_CANARY'}));
  const challenge = await Challenge.create({classId,weekNumber,year,title:'Isolated restore drill',status:'published',
    startAt,deadline,questions,version:1,isLocked:true,firstAttemptAt:startAt,createdBy:'qa_teacher'});
  const challengeId = challenge.id;
  for (const userId of ['qa_a','qa_b','qa_c','qa_revoked','qa_in_progress','qa_concurrent']) {
    await User.create({clerkUserId:userId,displayName:userId,role:'student',status:'active',lastEventTimestamp:Date.now()});
    await Membership.create({classId:classId.toString(),userId,status:'approved'});
    await Attempt.create({challengeId,classId,userId,status:'in_progress',startedAt:startAt,totalQuestions:3,revision:1,
      answers:[{questionId:'q0',selectedIndex:1,updatedAt:startAt}]});
  }
  const answers = questions.map(q=>({questionId:q.questionId,selectedIndex:0}));
  for (const userId of ['qa_a','qa_b','qa_c','qa_revoked']) {
    const selected = answers.map((a,i)=>({...a,selectedIndex:userId==='qa_c'&&i===2?1:0}));
    const response = await source.service.submitChallenge(userId,challengeId,{operationKey:`op_${userId}`,answers:selected},undefined,
      new Date(startAt.getTime()+(userId==='qa_c'?40000:50000)));
    assert.equal(response.reward.xpAwarded,10);
  }
  await Membership.updateOne({userId:'qa_revoked'},{$set:{status:'revoked'}});
  const baselineRank = await source.service.getLeaderboard('qa_teacher',challengeId,{},new Date(deadline.getTime()+1));
  assert.deepEqual(baselineRank.items.map(r=>r.rank),[1,1,3]);
  const types = client.db(names.source).collection('type_probe');
  await types.insertOne({_id:new BSON.ObjectId(),int:new BSON.Int32(1),double:new BSON.Double(1),
    long:BSON.Long.fromString('9223372036854775807'),decimal:BSON.Decimal128.fromString('1.2300'),
    bytes:new BSON.Binary(Buffer.from([0,255])),at:new Date(),expiresAt:new Date(Date.now()+86400000),tag:'probe'});
  await types.createIndex({expiresAt:1},{name:'ttl',expireAfterSeconds:0});
  await types.createIndex({tag:1},{name:'partial_unique',unique:true,partialFilterExpression:{tag:{$exists:true}},collation:{locale:'en',strength:2}});

  let concurrentSubmitted = false;
  const backup = await writeBackup({uri,keyHex,sourceDatabase:names.source,directory:'backups/v2-p303-fixture',
    afterCollection:async name=>{
      if (name==='challengeattempts' && !concurrentSubmitted) {
        const result = await source.service.submitChallenge('qa_concurrent',challengeId,
          {operationKey:'op_qa_concurrent',answers},undefined,new Date(startAt.getTime()+70000));
        assert.equal(result.reward.xpAwarded,10);
        concurrentSubmitted = true;
      }
    }});
  assert(concurrentSubmitted);
  const bytes = await fs.readFile(backup.file);
  const snapshot = unseal(bytes,keyHex);
  assert(!bytes.includes(Buffer.from('P303_PRIVATE_ANSWER_CANARY')));
  assert(!bytes.includes(Buffer.from(keyHex)));
  const concurrent = snapshot.data.challengeattempts.docs.find(a=>a.userId==='qa_concurrent');
  assert.equal(concurrent.status,'in_progress');
  assert.equal(snapshot.data.xpEvents.docs.filter(x=>x.userId==='qa_concurrent').length,0);
  assert.equal(snapshot.data.dailyActivities.docs.filter(x=>x.userId==='qa_concurrent').length,0);
  assert.equal(await Xp.countDocuments({userId:'qa_concurrent'}),1);
  evidence.checks.push('concurrent real submit commits after first snapshot read; attempt/XP/day remain from one snapshot');
  evidence.fixtureBackup = backup;
  await claim(names.target);
  const recoveryStarted = Date.now();
  evidence.fixtureRestore = await restoreBackup({uri,keyHex,file:backup.file,targetDatabase:names.target});
  const target = await app(names.target);
  const rank = await target.service.getLeaderboard('qa_teacher',challengeId,{},new Date(deadline.getTime()+1));
  assert.deepEqual(rank,baselineRank);
  assert.deepEqual(rank.items.map(r=>r.rank),[1,1,3]);
  assert(!JSON.stringify(rank.items).includes('clerkUserId'));
  assert(!JSON.stringify(rank.items).includes('correctIndex'));
  evidence.ranking = rank.items.map(r=>({rank:r.rank,score:r.score,durationSeconds:r.durationSeconds}));
  const draft = await target.models.Attempt.findOne({userId:'qa_in_progress'});
  assert.equal(draft.answers[0].selectedIndex,1);
  assert.equal(draft.startedAt.getTime(),startAt.getTime());
  const xpBefore = await target.models.Xp.countDocuments();
  const dayBefore = await target.models.Activity.countDocuments();
  const attemptBefore = await target.models.Attempt.findOne({userId:'qa_a'}).lean();
  const retry = await target.service.submitChallenge('qa_a',challengeId,{operationKey:'op_qa_a',answers},undefined,new Date(deadline.getTime()+1));
  assert.equal(retry.reward.xpAwarded,0);
  assert.equal(await target.models.Xp.countDocuments(),xpBefore);
  assert.equal(await target.models.Activity.countDocuments(),dayBefore);
  assert.deepEqual(await target.models.Attempt.findOne({userId:'qa_a'}).lean(),attemptBefore);
  for (const attempt of snapshot.data.challengeattempts.docs.filter(a=>a.status==='submitted')) {
    assert(snapshot.data.weeklychallenges.docs.some(c=>c._id.equals(attempt.challengeId)));
    const rewards = snapshot.data.xpEvents.docs.filter(x=>x.attemptId.equals(attempt._id)&&x.eventType==='challenge_completion');
    assert.equal(rewards.length,1); assert.equal(Number(rewards[0].amount),10);
    assert(snapshot.data.dailyActivities.docs.some(a=>a.userId===attempt.userId));
  }
  evidence.checks.push('private answers, edited draft, original clock, submitted attempt→one XP→daily activity restored',
    'actual service leaderboard identical, raw score/time ordering, 1-1-3 and revoked member excluded',
    'same-key retry after restore/deadline changes neither XP/day nor submitted time/answers');
  const clone = {...attemptBefore,_id:new mongoose.Types.ObjectId()};
  const race = await Promise.allSettled([target.connection.db.collection('challengeattempts').insertOne(clone),
    target.connection.db.collection('challengeattempts').insertOne({...clone,_id:new mongoose.Types.ObjectId()})]);
  assert(race.every(result=>result.status==='rejected'&&result.reason.code===11000));
  const xpRecord = await target.models.Xp.findOne({userId:'qa_a'}).lean();
  await assert.rejects(target.connection.db.collection('xpEvents').insertOne({...xpRecord,_id:new mongoose.Types.ObjectId()}),e=>e.code===11000);
  evidence.checks.push('restored challenge/student and reward unique indexes reject duplicate writes/race');
  const probe = await target.connection.db.collection('type_probe').find({}, {promoteValues:false}).toArray();
  assert.equal(documentHash(probe),snapshot.data.type_probe.hash);
  assert.deepEqual(normalizedIndexes(await target.connection.db.collection('type_probe').indexes()),normalizedIndexes(snapshot.data.type_probe.indexes));
  await assert.rejects(restoreBackup({uri,keyHex,file:backup.file,targetDatabase:names.target}),/not empty/);
  evidence.checks.push('BSON Int32/Double/Long/Decimal128/Binary/ObjectId/Date, TTL/partial/unique/collation survive; nonempty target refused');
  evidence.recoveryToBehaviorVerifiedMs = Date.now()-recoveryStarted;
  assert(evidence.recoveryToBehaviorVerifiedMs<=14400000);
  evidence.status = 'PASS';
} catch (error) {
  evidence.status='FAIL'; evidence.failure={name:error.name,code:error.code || null};
  console.error('V2-P3-03 drill failed:',error.name,error.code || 'assertion/runtime');
  process.exitCode=1;
} finally {
  for (const connection of connections) await connection.close();
  for (const name of owned) {
    assertIsolatedTarget(name,'kazhen_dev');
    await client.db(name).dropDatabase();
    assert.deepEqual(await client.db(name).listCollections().toArray(),[]);
    evidence.cleanup.push({namespace:name,dropped:true});
  }
  await client.close();
  evidence.finishedAt=new Date().toISOString();
  await fs.mkdir('artifacts',{recursive:true});
  await fs.writeFile('artifacts/v2-p303-drill.json',JSON.stringify(evidence,null,2));
  console.log(JSON.stringify({status:evidence.status,checks:evidence.checks,cleanup:evidence.cleanup,
    restoreMs:evidence.fixtureRestore?.durationMs,recoveryToBehaviorVerifiedMs:evidence.recoveryToBehaviorVerifiedMs}));
}

