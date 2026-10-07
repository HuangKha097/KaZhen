// Disposable feasibility prototype, NOT application auth, schema, API or production gateway.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {MongoClient} from './backup-core.mjs';
import {assertFixtureDatabase} from '../apps/api/dist/database/database-config.js';
import {v2 as cloudinary} from '../apps/api/node_modules/cloudinary/cloudinary.js';
import {loadEnvironment} from './backup-core.mjs';
loadEnvironment();
cloudinary.config({cloud_name:process.env.CLOUDINARY_CLOUD_NAME,api_key:process.env.CLOUDINARY_API_KEY,api_secret:process.env.CLOUDINARY_API_SECRET});
const runId=crypto.randomUUID(),dbName=`kazhen_test_v3_p003_${runId.replaceAll('-','').slice(0,16)}`,prefix=`kazhen_v3_p003/${runId}`;
assertFixtureDatabase(dbName,{...process.env,NODE_ENV:'test',ENABLE_DB_FIXTURES:'true'});
const root=path.resolve('tmp/V3-P0-03-access');fs.mkdirSync(root,{recursive:true});
const prior=fs.readdirSync('tmp/V3-P0-03-provider/runs').filter(x=>x.endsWith('.report.json')).map(x=>JSON.parse(fs.readFileSync('tmp/V3-P0-03-provider/runs/'+x)));
const priorCount=prior.reduce((a,r)=>({audio:a.audio+r.totals.audioCount,image:a.image+r.totals.imageCount,bytes:a.bytes+r.totals.totalAttributedBytes}),{audio:0,image:0,bytes:0});
assert(priorCount.audio<10&&priorCount.image<10,'Approved fixture count exhausted');
const fixtures=[{key:'audio',type:'video',mime:'audio/wav',file:'tmp/V3-P0-03-provider/fixture.wav'},{key:'image',type:'image',mime:'image/png',file:'tmp/V3-P0-03-provider/fixture.png'}];
const totalBytes=fixtures.reduce((n,f)=>n+fs.statSync(f.file).size,0);assert(priorCount.bytes+totalBytes<=73400320);assert(fs.statSync(fixtures[0].file).size<=5242880&&fs.statSync(fixtures[1].file).size<=2097152);
const report={ticket:'V3-P0-03',runId,startedAtUtc:new Date().toISOString(),node:process.version,dbName,scope:'Actual Atlas/provider loopback feasibility prototype; synthetic QA actor tokens, NOT Clerk or application route security',checks:[],cleanup:[],budget:{prior:priorCount,newAudio:1,newImage:1,newInputBytes:totalBytes},productLimitsSelected:false};
const actors=['owner','classmate','teacher','otherTeacher'];const tokens=new Map(actors.map(a=>[a,crypto.randomBytes(24).toString('base64url')]));
const actorForToken=new Map([...tokens].map(([a,t])=>[t,a]));const grants=new Map(),created=[];const assets=new Map();
const client=new MongoClient(process.env.MONGODB_URI,{maxPoolSize:2,serverSelectionTimeoutMS:15000});let db,collection,server,origin;
const save=()=>{fs.writeFileSync(path.join(root,'report.json'),JSON.stringify(report,null,2));fs.writeFileSync(path.join(root,'manifest.json'),JSON.stringify({runId,dbName,prefix,created},null,2))};
const code=e=>e?.http_code??e?.error?.http_code??e?.code??null;
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
async function allowed(actor,purpose){const state=await collection.findOne({_id:'state',runId});const profile=await collection.findOne({_id:actor,runId});if(!state||!profile||profile.deleted)return false;
  if(actor==='owner')return purpose==='submitted'||profile.membership==='approved';
  return purpose==='submitted'&&profile.role==='teacher'&&state.teacher===actor;
}
async function serve(req,res){res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
  const actor=actorForToken.get((req.headers.authorization||'').replace(/^Bearer /,''));if(!actor){res.writeHead(401).end();return}
  const parsed=new URL(req.url,origin);const key=parsed.pathname.split('/').at(-1);const asset=assets.get(key);if(!asset){res.writeHead(404).end();return}
  if(req.method==='POST'&&parsed.pathname.startsWith('/grant/')){const purpose=parsed.searchParams.get('purpose')||'submitted';if(!['submitted','draft'].includes(purpose)||!await allowed(actor,purpose)){res.writeHead(404).end();return}
    const ticket=crypto.randomBytes(24).toString('base64url');grants.set(ticket,{actor,key,purpose,expires:Date.now()+(parsed.searchParams.get('short')==='true'?100:20000)});res.setHeader('Content-Type','application/json');res.end(JSON.stringify({ticket}));return}
  if((req.method==='GET'||req.method==='HEAD')&&parsed.pathname.startsWith('/stream/')){const grant=grants.get(parsed.searchParams.get('ticket'));if(!grant||grant.actor!==actor||grant.key!==key||grant.expires<=Date.now()||!await allowed(actor,grant.purpose)){res.writeHead(404).end();return}
    const internalUrl=cloudinary.url(asset.public_id,{secure:true,resource_type:asset.resource_type,type:'authenticated',version:asset.version,format:asset.format,sign_url:true});
    const remote=await fetch(internalUrl,{method:req.method,headers:req.headers.range?{Range:req.headers.range}:{},signal:AbortSignal.timeout(15000)});
    if(![200,206].includes(remote.status)){res.writeHead(502).end();return}
    for(const header of ['content-type','content-length','content-range','accept-ranges'])if(remote.headers.get(header))res.setHeader(header,remote.headers.get(header));res.writeHead(remote.status);res.end(req.method==='HEAD'?undefined:Buffer.from(await remote.arrayBuffer()));return}
  res.writeHead(404).end();
}
async function request(name,actor,route,expected,options={}){const res=await fetch(origin+route,{...options,headers:{...options.headers,...(actor?{Authorization:`Bearer ${tokens.get(actor)}`}:{})},signal:AbortSignal.timeout(20000)});const bytes=Buffer.from(await res.arrayBuffer());report.checks.push({name,status:res.status,expected,bytes:bytes.length,sha256:hash(bytes),cacheControl:res.headers.get('cache-control'),contentRange:res.headers.get('content-range')});save();assert.equal(res.status,expected,name);assert.equal(res.headers.get('cache-control'),'no-store');return bytes}
async function grant(actor,key='audio',purpose='submitted',short=false){const r=await request(`grant-${actor}-${key}-${purpose}${short?'-short':''}`,actor,`/grant/${key}?purpose=${purpose}${short?'&short=true':''}`,200,{method:'POST'});return JSON.parse(r).ticket}
let failure;
try{
  report.phase='connect';save();await client.connect();db=client.db(dbName);report.phase='inspect-isolated-namespace';save();assert.equal((await db.listCollections().toArray()).length,0,'Fixture namespace not empty');collection=db.collection('fixtures');report.phase='insert-owned-fixtures';save();
  await collection.insertMany([{_id:'state',runId,teacher:'teacher'},...actors.map(a=>({_id:a,runId,role:a.includes('Teacher')||a==='teacher'?'teacher':'student',membership:'approved',deleted:false}))]);
  report.phase='provider-fixtures';save();for(const f of fixtures){const entry={key:f.key,publicId:`${prefix}/${f.key}`,type:f.type};created.push(entry);save();const buffer=fs.readFileSync(f.file);const a=await cloudinary.uploader.upload(`data:${f.mime};base64,${buffer.toString('base64')}`,{public_id:entry.publicId,resource_type:f.type,type:'authenticated',overwrite:false,context:{ticket:'V3-P0-03',fixture_run:runId},timeout:20000});entry.assetId=a.asset_id;assets.set(f.key,a);save()}
  report.phase='access-probes';save();server=http.createServer((req,res)=>serve(req,res).catch(()=>{if(!res.headersSent)res.writeHead(500);res.end()}));await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));origin=`http://127.0.0.1:${server.address().port}`;
  await request('guest-grant',null,'/grant/audio',401,{method:'POST'});
  for(const actor of ['classmate','otherTeacher'])await request(`${actor}-grant-denied`,actor,'/grant/audio',404,{method:'POST'});
  const own=await grant('owner'),teacher=await grant('teacher'),draft=await grant('owner','audio','draft');
  const positive=await request('owner-original-checksum','owner',`/stream/audio?ticket=${own}`,200);assert.equal(hash(positive),hash(fs.readFileSync(fixtures[0].file)));
  const range=await request('teacher-Range-0-1','teacher',`/stream/audio?ticket=${teacher}`,206,{headers:{Range:'bytes=0-1'}});assert.equal(range.length,2);assert.match(report.checks.at(-1).contentRange,/^bytes 0-1\/\d+$/);
  await request('guest-old-grant-denied',null,`/stream/audio?ticket=${own}`,401);await request('classmate-owner-ticket-denied','classmate',`/stream/audio?ticket=${own}`,404);
  await request('other-asset-ticket-denied','owner',`/stream/image?ticket=${own}`,404);await request('object-guess-denied','owner','/grant/not-an-asset',404,{method:'POST'});
  const photo=await grant('owner','image');const photoBytes=await request('owner-image-checksum','owner',`/stream/image?ticket=${photo}`,200);assert.equal(hash(photoBytes),hash(fs.readFileSync(fixtures[1].file)));
  await collection.updateOne({_id:'owner',runId},{$set:{membership:'revoked'}});
  await request('owner-revoked-submitted-history','owner',`/stream/audio?ticket=${own}`,200);await request('owner-revoked-draft-ticket-denied','owner',`/stream/audio?ticket=${draft}`,404);await request('owner-revoked-new-draft-grant-denied','owner','/grant/audio?purpose=draft',404,{method:'POST'});
  await request('teacher-former-student-submitted','teacher',`/stream/audio?ticket=${teacher}`,200);
  await collection.updateOne({_id:'teacher',runId},{$set:{role:'student'}});await request('teacher-demoted-old-Range-denied','teacher',`/stream/audio?ticket=${teacher}`,404,{headers:{Range:'bytes=0-1'}});
  await collection.updateOne({_id:'teacher',runId},{$set:{role:'teacher'}});await collection.updateOne({_id:'state',runId},{$set:{teacher:'otherTeacher'}});
  await request('teacher-ownership-lost-old-ticket-denied','teacher',`/stream/audio?ticket=${teacher}`,404);const next=await grant('otherTeacher');await request('new-teacher-Range','otherTeacher',`/stream/audio?ticket=${next}`,206,{headers:{Range:'bytes=0-1'}});
  const short=await grant('owner','audio','submitted',true);await new Promise(resolve=>setTimeout(resolve,150));await request('real-clock-expired-ticket-denied','owner',`/stream/audio?ticket=${short}`,404);
  await request('owner-HEAD-no-body','owner',`/stream/audio?ticket=${own}`,200,{method:'HEAD'});assert.equal(report.checks.at(-1).bytes,0);
}catch(e){failure={code:code(e),class:e.constructor?.name,category:/authentication failed|bad auth/i.test(e.message||'')?'authentication failed':e.code===13||/not authorized|unauthorized|authorization/i.test(e.message||'')?'authorization denied':'other',assertion:e.code==='ERR_ASSERTION'?e.message.slice(0,240):undefined};report.failure=failure;save()}
finally{
  if(server)await new Promise(resolve=>server.close(resolve));
  for(const entry of created){try{assert(entry.publicId.startsWith(prefix+'/'));const r=await cloudinary.uploader.destroy(entry.publicId,{resource_type:entry.type,type:'authenticated',invalidate:true,timeout:20000});let absent=false;try{await cloudinary.api.resource(entry.publicId,{resource_type:entry.type,type:'authenticated',timeout:15000})}catch(e){absent=code(e)===404}report.cleanup.push({resource:'Cloudinary '+entry.key,result:r.result,verifiedAbsent:absent});save()}catch(e){report.cleanup.push({resource:'Cloudinary '+entry.key,verifiedAbsent:false,errorCode:code(e)});save()}}
  if(collection){try{assertFixtureDatabase(dbName,{...process.env,NODE_ENV:'test',ENABLE_DB_FIXTURES:'true'});const names=(await db.listCollections().toArray()).map(c=>c.name);assert.deepEqual(names,['fixtures']);assert.equal(await collection.countDocuments({runId:{$ne:runId}}),0);await db.dropDatabase();report.cleanup.push({resource:'isolated Atlas namespace',verifiedAbsent:(await db.listCollections().toArray()).length===0});save()}catch(e){report.cleanup.push({resource:'isolated Atlas namespace',verifiedAbsent:false,errorCode:code(e)});save()}}
  await client.close();report.finishedAtUtc=new Date().toISOString();report.allOwnedResourcesCleaned=report.cleanup.every(c=>c.verifiedAbsent)&&report.cleanup.length===created.length+(collection?1:0);save();
}
console.log(JSON.stringify({runId,checks:report.checks.length,cleanupVerified:report.allOwnedResourcesCleaned,failure:failure??null}));if(failure||!report.allOwnedResourcesCleaned)process.exitCode=1;
