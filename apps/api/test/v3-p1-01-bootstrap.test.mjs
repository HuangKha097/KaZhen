import 'reflect-metadata';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import mongoose from 'mongoose';
import {NestFactory} from '@nestjs/core';
import {getConnectionToken,getModelToken} from '@nestjs/mongoose';
import {databaseConfig,assertFixtureDatabase} from '../dist/database/database-config.js';
import {openCollectionSpecs,applyOpenMigration} from '../dist/open-work/migration.js';
import {OPEN_WORK_MODELS,snapshotChecksum} from '../dist/open-work/schemas.js';
import {fixtures,id} from './v3-p1-01-fixtures.mjs';

// --baseline-module is an explicit test-only CLI input, never deployment config.
test('V3-P1-01 old/new/old Nest bootstrap on migrated Atlas fixture preserves legacy and V3 data',{timeout:180000},async()=>{
 const baselinePath=process.argv.find(a=>a.startsWith('--baseline-module='))?.slice(18);
 if(!baselinePath)throw new Error('Supply --baseline-module=/absolute/path/to/compiled/baseline/app.module.js');
 if(process.env.NODE_ENV==='production')throw new Error('Production refused');
 process.loadEnvFile(new URL('../.env',import.meta.url));if(process.env.NODE_ENV==='production')throw new Error('Production refused');
 const source=databaseConfig({...process.env,ENABLE_DB_FIXTURES:'false'}).dbName;
 const owner=randomUUID(),database=`kazhen_test_v3boot_${owner.replaceAll('-','').slice(0,12)}`;
 assert.notEqual(database,source);process.env.NODE_ENV='test';process.env.ENABLE_DB_FIXTURES='true';process.env.MONGODB_DB_NAME=database;
 const config=databaseConfig();assertFixtureDatabase(database);
 let control,app,owned=false;const allowed=new Set(['_v3_p101_fixture',...openCollectionSpecs().map(s=>s.collection)]);
 const evidence={recordedAt:new Date().toISOString(),database,sourceDatabaseUsed:false,baselineModule:baselinePath,checks:[],cleanup:false};
 async function catalog(legacyOnly=false){const names=(await control.db.listCollections().toArray()).map(c=>c.name).filter(n=>!legacyOnly||(!n.startsWith('open')&&n!=='_v3_p101_fixture')).sort();return Promise.all(names.map(async name=>({name,count:await control.db.collection(name).countDocuments(),indexes:await control.db.collection(name).listIndexes().toArray(),checksum:snapshotChecksum(await control.db.collection(name).find().sort({_id:1}).toArray())})))}
 async function start(module){app=await NestFactory.createApplicationContext(module,{logger:false,abortOnError:false});const connection=app.get(getConnectionToken());assert.equal(connection.name,database);for(const name of connection.modelNames())allowed.add(connection.model(name).collection.name);await Promise.all(connection.modelNames().map(name=>connection.model(name).init()));return connection}
 try{
  try{control=await mongoose.createConnection(config.uri,{dbName:database,autoIndex:false,autoCreate:false,serverSelectionTimeoutMS:15000}).asPromise()}catch(e){throw new Error(`Atlas connection failed (${e.name}); credentials omitted`)}
  assert.deepEqual(await control.db.listCollections().toArray(),[]);await control.db.collection('_v3_p101_fixture').insertOne({_id:owner});owned=true;
  const {AppModule:OldModule}=await import(pathToFileURL(baselinePath).href),{AppModule:NewModule}=await import('../dist/app.module.js');
  const old=await start(OldModule);assert.ok(!old.modelNames().some(n=>n.startsWith('Open')));
  await old.model('XpEvent').create({userId:'rollback_fixture',attemptId:id(),amount:10});await old.model('DailyActivity').create({userId:'rollback_fixture',localDate:'2026-10-05'});
  const legacy=await catalog(true);await app.close();app=undefined;evidence.checks.push('compiled baseline starts and persists legacy fixture');
  await applyOpenMigration(control.db);const rewardModel=control.model('FixtureOpenReward',OPEN_WORK_MODELS.find(m=>m.name==='OpenRewardEvent').schema);await rewardModel.create({...fixtures().OpenRewardEvent,userId:'rollback_fixture'});
  const beforeNew=await catalog();const current=await start(NewModule);
  for(const {name} of OPEN_WORK_MODELS)assert.equal(app.get(getModelToken(name)).modelName,name);
  assert.deepEqual(await catalog(),beforeNew,'New bootstrap must not alter migrated catalog/documents');assert.deepEqual(await catalog(true),legacy);
  const {XpEventsRepository:NewXp}=await import('../dist/progress/xp-events.repository.js');assert.equal(await app.get(NewXp).getUserTotalXp('rollback_fixture'),10);
  await app.close();app=undefined;evidence.checks.push('new Nest DI registers 10 models; startup changes no existing collections/indexes/data');
  await start(OldModule);assert.deepEqual(await catalog(),beforeNew);const {XpEventsRepository:OldXp}=await import(new URL('./progress/xp-events.repository.js',pathToFileURL(baselinePath)).href);
  assert.equal(await app.get(OldXp).getUserTotalXp('rollback_fixture'),10);assert.equal(await control.db.collection('openRewardEvents').countDocuments({userId:'rollback_fixture'}),1);
  evidence.checks.push('rollback compiled old application starts, reads legacy XP/day and retains V3 ledger/catalog');evidence.legacyCollections=legacy;evidence.openCollections=openCollectionSpecs().map(s=>s.collection);evidence.passed=true;
 }finally{
  if(app)await app.close();
  if(owned){assertFixtureDatabase(database);assert.equal(control.name,database);assert.ok(await control.db.collection('_v3_p101_fixture').findOne({_id:owner}));assert.ok((await control.db.listCollections().toArray()).every(c=>allowed.has(c.name)));await control.dropDatabase();assert.deepEqual(await control.db.listCollections().toArray(),[]);evidence.cleanup=true}
  if(control)await control.close();
  if(evidence.passed&&evidence.cleanup)fs.writeFileSync(new URL('../../../docs/validation/V3-P1-01-bootstrap-evidence.json',import.meta.url),JSON.stringify(evidence,null,2)+'\n');
 }
});
