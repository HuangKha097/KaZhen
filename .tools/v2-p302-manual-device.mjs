import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {randomBytes} from 'node:crypto';
import {readFileSync,writeFileSync,existsSync,unlinkSync} from 'node:fs';
process.loadEnvFile('apps/api/.env');
assert.notEqual(process.env.NODE_ENV,'production');
assert.ok(process.env.CLERK_SECRET_KEY.startsWith('sk_test_'));
const require=createRequire(resolve('apps/api/package.json'));
const clerk=require('@clerk/backend').createClerkClient({secretKey:process.env.CLERK_SECRET_KEY});
const mongoose=require('mongoose');
const cloudinary=require('cloudinary').v2;
cloudinary.config({cloud_name:process.env.CLOUDINARY_CLOUD_NAME,api_key:process.env.CLOUDINARY_API_KEY,api_secret:process.env.CLOUDINARY_API_SECRET});
const action=process.argv[2];assert.ok(['create','inspect','audio-check','cleanup'].includes(action));
const fixtureKey=process.argv[3]??'manual';assert.ok(['manual','local-resume'].includes(fixtureKey));
const file=`artifacts/v2-p302-${fixtureKey}-owned.json`;
const credentialFile=`artifacts/v2-p302-${fixtureKey}-login.txt`;
const reportFile=`docs/validation/V2-P3-02-${fixtureKey}-device-fixture.json`;
let owned=action==='create'?{runId:`v2p302manual_${Date.now().toString(36)}_${randomBytes(3).toString('hex')}`,dbName:'kazhen_dev',users:[],sessions:[],classIds:[],challengeIds:[],assets:[]}:JSON.parse(readFileSync(file,'utf8'));
assert.match(owned.runId,/^v2p302manual_[a-z0-9]+_[a-f0-9]{6}$/);assert.equal(owned.dbName,'kazhen_dev');
const save=()=>writeFileSync(file,JSON.stringify(owned,null,2));
const writeReport=report=>{const json=JSON.stringify(report,null,2)+'\n';writeFileSync(reportFile,json);writeFileSync(`docs/validation/V2-P3-02-manual-device-${owned.runId}.json`,json);};
const conn=await mongoose.createConnection(process.env.MONGODB_URI,{dbName:'kazhen_dev',serverSelectionTimeoutMS:15000}).asPromise();
assert.equal(conn.name,'kazhen_dev');
const accounts=new Map();
async function session(id){const s=await clerk.sessions.createSession({userId:id});owned.sessions.push(s.id);save();accounts.set(id,s.id);}
async function request(id,path,method='GET',body){const jwt=(await clerk.sessions.getToken(accounts.get(id))).jwt;const res=await fetch('https://kazhen-api.onrender.com/api/v1'+path,{method,headers:{Authorization:`Bearer ${jwt}`,Origin:'https://ka-zhen.vercel.app','Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(60000)});const data=await res.json();assert.ok(res.ok,`${method} ${path}: ${res.status} ${data.error?.code}`);return data.data;}
try{
 if(action==='create'){
  assert.ok(!existsSync(file),'Existing manual fixture must be completed/cleaned first');save();
  const deployment=JSON.parse(readFileSync('docs/validation/V2-P3-02-audio-fix-deployment.json','utf8'));
  assert.equal(deployment.backend.status,'LIVE');assert.equal(deployment.backend.dbName,'kazhen_dev');assert.equal(deployment.backend.nodeEnv,'preview');
  const list=await clerk.users.getUserList({limit:100});
  for(const u of list.data.filter(u=>['maven','admin'].includes(u.username))){if(await conn.db.collection('users').findOne({clerkUserId:u.id,role:'teacher',status:'active'})){owned.teacherId=u.id;break;}}
  assert.ok(owned.teacherId);await session(owned.teacherId);
  const cls=await request(owned.teacherId,'/classes','POST',{name:`V2-P3-02 Mobile QA ${owned.runId}`});owned.classIds.push(cls.id);save();
  const credentials=[];
  for(const device of [fixtureKey==='manual'?'iphone':'edge_local']){
   const username=`${owned.runId}_${device}`,password=randomBytes(24).toString('base64url');
   const u=await clerk.users.createUser({username,password,emailAddress:[`${username}+clerk_test@example.com`],firstName:`QA ${device}`,lastName:'Device',privateMetadata:{qaTicket:'V2-P3-02',qaRunId:owned.runId}});
   owned.users.push({id:u.id,username,device});save();await session(u.id);await request(u.id,'/users/me');await request(u.id,'/classes/join','POST',{code:cls.code});credentials.push({device,username,password});
  }
  const members=await request(owned.teacherId,`/classes/${cls.id}/members`);
  assert.equal(members.length,1);
  for(const m of members)await request(owned.teacherId,`/classes/${cls.id}/members/${m.id}`,'PATCH',{status:'approved'});
  const wav=Buffer.alloc(16044);wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(8000,24);wav.writeUInt32LE(16000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(16000,40);for(let i=0;i<8000;i++)wav.writeInt16LE(Math.round(Math.sin(i*Math.PI*880/8000)*5000),44+i*2);
  const {asset}=await request(owned.teacherId,'/media/upload','POST',{fileBase64:wav.toString('base64'),mimetype:'audio/wav',scope:'class',classId:cls.id,ownerId:owned.teacherId});owned.assets.push({assetId:asset.assetId,publicId:asset.publicId});save();
  const now=new Date(),deadline=new Date(Math.ceil((now.getTime()+20*60000)/60000)*60000);
  const {getVietnamIsoWeekAndYear}=await import('../apps/api/dist/progress/vietnam-time.js');
  const challenge=await request(owned.teacherId,`/classes/${cls.id}/challenges`,'POST',{...getVietnamIsoWeekAndYear(now),title:'V2-P3-02 QA điện thoại — 3 câu',startAt:new Date(now.getTime()-60000).toISOString(),deadline:deadline.toISOString(),questions:[0,1,2].map(i=>({questionId:`q${i+1}`,prompt:`QA ${i+1}: 你好 nǐ hǎo`,options:['Xin chào','Tạm biệt'],correctIndex:0,explanation:'Đáp án riêng QA',...(i===0?{audioAssetId:asset.assetId}:{})}))});owned.challengeIds.push(challenge.id);save();await request(owned.teacherId,`/classes/${cls.id}/challenges/${challenge.id}/publish`,'POST',{});
  for(const id of owned.sessions)await clerk.sessions.revokeSession(id);owned.sessions=[];save();
  writeFileSync(credentialFile,['V2-P3-02 temporary QA accounts only — do not share publicly','URL: https://ka-zhen.vercel.app',`Class: ${cls.name}`,`Deadline: ${deadline.toISOString()} (UTC)`,...credentials.flatMap(c=>[`Device: ${c.device}`,`Username: ${c.username}`,`Password: ${c.password}`])].join('\n')+'\n');
  const report={ticket:'V2-P3-02',runId:owned.runId,status:'READY_FOR_OPERATOR_QA_NOT_PASSED',createdAt:now.toISOString(),deadline:deadline.toISOString(),classId:cls.id,className:cls.name,challengeId:challenge.id,accounts:credentials.map(c=>({device:c.device,username:c.username})),audio:'1 second generated tone; actual authenticated MP3; not speech-content QA',deploymentFile:'V2-P3-02-audio-fix-deployment.json',credentialFile:`Ignored local ${credentialFile}; not in evidence`,cleanupPending:true};writeReport(report);console.log(JSON.stringify(report));
 }else if(action==='audio-check'){
  // Use only newly created probe grants. Never expire or revoke an operator's grant.
  const user=owned.users[0],asset=owned.assets[0];assert.ok(user&&asset);
  const profile=await clerk.users.getUser(user.id);assert.equal(profile.privateMetadata.qaRunId,owned.runId);
  const samples=[];const tickets=[];let probeSession;
  try{
   await session(user.id);probeSession=accounts.get(user.id);
   const grant=await request(user.id,`/media/${encodeURIComponent(asset.assetId)}/grant`,'POST',{userId:user.id});tickets.push(grant.grantTicket);
   const url=new URL(grant.streamUrl,'https://kazhen-api.onrender.com');assert.equal(url.origin,'https://kazhen-api.onrender.com');
   const stream=async(name,method,range,status)=>{const t=performance.now();const res=await fetch(url,{method,headers:range?{Range:range}:{},signal:AbortSignal.timeout(30000)});const bytes=await res.arrayBuffer();samples.push({name,method,range:range??null,status:res.status,bytes:bytes.byteLength,contentType:res.headers.get('content-type'),contentRange:res.headers.get('content-range'),cacheControl:res.headers.get('cache-control'),elapsedMs:performance.now()-t});assert.equal(res.status,status);assert.equal(res.headers.get('cache-control'),'no-store');if(status===200&&method==='GET')assert.ok(bytes.byteLength>101);if(range==='bytes=0-1')assert.equal(bytes.byteLength,2);if(range==='bytes=0-100')assert.equal(bytes.byteLength,101);};
   await stream('full MP3','GET',null,200);await stream('HEAD metadata','HEAD',null,200);await stream('small initial Range','GET','bytes=0-1',206);await stream('Range bytes','GET','bytes=0-100',206);
   const expired=await conn.db.collection('mediagrants').updateOne({grantTicket:grant.grantTicket,userId:user.id,assetId:asset.assetId},{$set:{expiresAt:new Date(Date.now()-1000)}});assert.equal(expired.matchedCount,1);
   const expiredResponse=await fetch(url,{headers:{Range:'bytes=0-1'},signal:AbortSignal.timeout(30000)});const expiredBody=await expiredResponse.json();assert.equal(expiredResponse.status,401);assert.equal(expiredBody.error.code,'GRANT_EXPIRED');samples.push({name:'owned probe grant expiry',status:401,code:expiredBody.error.code});
   const renewed=await request(user.id,`/media/${encodeURIComponent(asset.assetId)}/renew`,'POST',{grantTicket:grant.grantTicket,userId:user.id});assert.equal(renewed.grantTicket,grant.grantTicket);await stream('renewed Range','GET','bytes=0-100',206);
   const report=JSON.parse(readFileSync(reportFile,'utf8'));report.audioProbe={at:new Date().toISOString(),passed:true,samples,limitations:'HTTP probe of full/HEAD/Range/expiry/renewal on this exact fixture; not Safari decoding, playing event, 4G latency or operator QA'};writeReport(report);console.log(JSON.stringify(report.audioProbe));
  }catch(error){
   const report=JSON.parse(readFileSync(reportFile,'utf8'));report.audioProbeFailures=[...(report.audioProbeFailures??[]),{at:new Date().toISOString(),passed:false,samples,error:{name:error.name,message:error.message}}];writeReport(report);throw error;
  }finally{
   if(probeSession){await clerk.sessions.revokeSession(probeSession);owned.sessions=owned.sessions.filter(id=>id!==probeSession);save();}
   if(tickets.length)await conn.db.collection('mediagrants').deleteMany({grantTicket:{$in:tickets},userId:user.id,assetId:asset.assetId});
  }
 }else if(action==='inspect'){
  const ids=owned.users.map(u=>u.id);const attempts=await conn.db.collection('challengeattempts').find({challengeId:{$in:owned.challengeIds.map(id=>new mongoose.Types.ObjectId(id))}}).toArray();
  const report=JSON.parse(readFileSync(reportFile,'utf8'));report.inspectedAt=new Date().toISOString();report.operatorAttempts=attempts.map(a=>({device:owned.users.find(u=>u.id===a.userId)?.device,status:a.status,answered:a.answers?.length,startedAt:a.startedAt,submittedAt:a.submittedAt}));report.rewardEvents=await conn.db.collection('xpEvents').countDocuments({userId:{$in:ids}});writeReport(report);console.log(JSON.stringify(report));
 }else{
  const errors=[];const clean=async(name,f)=>{try{await f();}catch(e){errors.push({name,error:e.name});}};
  for(const u of owned.users)await clean('QA user',async()=>{const current=await clerk.users.getUser(u.id);assert.equal(current.privateMetadata.qaRunId,owned.runId);assert.equal(current.username,u.username);await clerk.users.deleteUser(u.id);});
  for(const id of owned.sessions)await clean('Owned session',()=>clerk.sessions.revokeSession(id));
  for(const a of owned.assets)await clean('QA audio',async()=>{assert.equal((await cloudinary.uploader.destroy(a.publicId,{resource_type:'video',type:'authenticated',invalidate:true})).result,'ok');});
  const classIds=owned.classIds.map(id=>new mongoose.Types.ObjectId(id)),challengeIds=owned.challengeIds.map(id=>new mongoose.Types.ObjectId(id)),ids=owned.users.map(u=>u.id),removals={};
  for(const id of classIds){const cls=await conn.db.collection('classes').findOne({_id:id});assert.ok(cls.name.includes(owned.runId));assert.equal(cls.teacherId,owned.teacherId);}
  for(const [collection,filter] of [['challengeattempts',{challengeId:{$in:challengeIds}}],['weeklychallenges',{_id:{$in:challengeIds}}],['classmemberships',{classId:{$in:owned.classIds}}],['classes',{_id:{$in:classIds}}],['xpEvents',{userId:{$in:ids}}],['dailyActivities',{userId:{$in:ids}}],['users',{clerkUserId:{$in:ids}}],['mediagrants',{assetId:{$in:owned.assets.map(a=>a.assetId)}}],['mediaassets',{publicId:{$in:owned.assets.map(a=>a.publicId)}}]])await clean(collection,async()=>{removals[collection]=(await conn.db.collection(collection).deleteMany(filter)).deletedCount;});
  const report=existsSync(reportFile)?JSON.parse(readFileSync(reportFile,'utf8')):{ticket:'V2-P3-02',runId:owned.runId};report.cleanup={at:new Date().toISOString(),removals,errors};report.cleanupPending=errors.length>0;writeReport(report);if(existsSync(credentialFile))unlinkSync(credentialFile);if(!errors.length)unlinkSync(file);else process.exitCode=1;console.log(JSON.stringify(report.cleanup));
 }
}finally{await conn.close();}

