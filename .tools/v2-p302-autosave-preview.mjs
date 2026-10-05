import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {randomBytes} from 'node:crypto';
import {readFileSync,writeFileSync,unlinkSync} from 'node:fs';
import {createChallengeAutosave} from '../apps/web/app/challenge-autosave.ts';
process.loadEnvFile('apps/api/.env');assert.ok(process.env.CLERK_SECRET_KEY.startsWith('sk_test_'));
const require=createRequire(resolve('apps/api/package.json')),clerk=require('@clerk/backend').createClerkClient({secretKey:process.env.CLERK_SECRET_KEY}),mongoose=require('mongoose');
const manual=JSON.parse(readFileSync('artifacts/v2-p302-manual-owned.json','utf8'));assert.match(manual.runId,/^v2p302manual_/);assert.equal(manual.dbName,'kazhen_dev');
const runId=`${manual.runId}_autosave_${randomBytes(3).toString('hex')}`,file=`artifacts/${runId}-owned.json`,owned={runId,users:[],sessions:[]};
const saveOwned=()=>writeFileSync(file,JSON.stringify(owned,null,2));saveOwned();
const report={ticket:'V2-P3-02',runId,at:new Date().toISOString(),environment:'Deployed Render preview/kazhen_dev + actual Clerk sessions + local fixed autosave helper, not deployed frontend/browser QA',checks:[],cleanup:{}};
const conn=await mongoose.createConnection(process.env.MONGODB_URI,{dbName:'kazhen_dev',serverSelectionTimeoutMS:15000}).asPromise();assert.equal(conn.name,'kazhen_dev');
const accounts=new Map();
async function session(id){const s=await clerk.sessions.createSession({userId:id});owned.sessions.push(s.id);saveOwned();accounts.set(id,s.id);}
async function request(id,path,method='GET',body,expected){const jwt=(await clerk.sessions.getToken(accounts.get(id))).jwt;const res=await fetch('https://kazhen-api.onrender.com/api/v1'+path,{method,headers:{Authorization:`Bearer ${jwt}`,Origin:'https://ka-zhen.vercel.app','Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(30000)});const result=await res.json();if(expected)assert.equal(res.status,expected);if(!res.ok)throw {...result.error,statusCode:res.status};return result.data;}
let actor;
try{
 const cls=await conn.db.collection('classes').findOne({_id:new mongoose.Types.ObjectId(manual.classIds[0]),teacherId:manual.teacherId});assert.ok(cls?.name.includes(manual.runId));
 await session(manual.teacherId);
 const username=runId;const user=await clerk.users.createUser({username,password:randomBytes(24).toString('base64url'),emailAddress:[`${username}+clerk_test@example.com`],privateMetadata:{qaTicket:'V2-P3-02',qaRunId:runId}});actor=user.id;owned.users.push({id:user.id,username});saveOwned();await session(actor);await request(actor,'/users/me');await request(actor,'/classes/join','POST',{code:cls.code});
 const member=(await request(manual.teacherId,`/classes/${cls._id}/members`)).find(m=>m.userId===actor);assert.ok(member);await request(manual.teacherId,`/classes/${cls._id}/members/${member.id}`,'PATCH',{status:'approved'});
 const path=`/challenges/${manual.challengeIds[0]}`,initial=await request(actor,`${path}/start`,'POST',{});
 let current=initial;
 for(const questionId of ['q1','q2','q3'])current=await request(actor,`${path}/attempt`,'PATCH',{revision:current.revision,answers:[{questionId,selectedIndex:0}]});
 assert.deepEqual(current.answers.map(a=>a.questionId),['q3']);report.checks.push({name:'Old one-question payload reproduces replacement/lost answers on actual API',remainingAnswers:1});
 const helper=createChallengeAutosave(current,(revision,answers)=>request(actor,`${path}/attempt`,'PATCH',{revision,answers}),()=>request(actor,`${path}/attempt`));
 helper.select('q1',0);helper.select('q2',1);helper.select('q1',1);await helper.flush();
 current=await request(actor,`${path}/attempt`);assert.equal(current.answers.length,3);assert.equal(current.answers.find(a=>a.questionId==='q1').selectedIndex,1);assert.equal(current.startedAt,initial.startedAt);assert.equal(current.id,initial.id);report.checks.push({name:'Rapid edits/full snapshot survive actual reload',answers:3,attemptIdUnchanged:true,startedAtUnchanged:true});
 const stale=current;
 await request(actor,`${path}/attempt`,'PATCH',{revision:current.revision,answers:current.answers.map(a=>({questionId:a.questionId,selectedIndex:a.questionId==='q3'?1:a.selectedIndex}))});
 const conflictHelper=createChallengeAutosave(stale,(revision,answers)=>request(actor,`${path}/attempt`,'PATCH',{revision,answers}),()=>request(actor,`${path}/attempt`));conflictHelper.select('q2',0);await conflictHelper.flush();
 current=await request(actor,`${path}/attempt`);assert.equal(current.answers.length,3);assert.equal(current.answers.find(a=>a.questionId==='q3').selectedIndex,1);assert.equal(current.answers.find(a=>a.questionId==='q2').selectedIndex,0);report.checks.push({name:'Real 409 conflict reload/merge preserves remote and local choices',answers:3});report.passed=true;
}catch(error){report.passed=false;report.failure={name:error.name,code:error.code,status:error.statusCode,message:error.message};process.exitCode=1;}
finally{
 const errors=[];const clean=async(name,f)=>{try{await f();}catch(e){errors.push({name,error:e.name});}};
 for(const id of owned.sessions)await clean('owned session',()=>clerk.sessions.revokeSession(id));
 for(const user of owned.users)await clean('owned user',async()=>{const u=await clerk.users.getUser(user.id);assert.equal(u.privateMetadata.qaRunId,runId);await clerk.users.deleteUser(user.id);});
 for(const [collection,filter] of [['challengeattempts',{userId:actor,challengeId:new mongoose.Types.ObjectId(manual.challengeIds[0])}],['classmemberships',{userId:actor,classId:manual.classIds[0]}],['users',{clerkUserId:actor}]])if(actor)await clean(collection,async()=>{report.cleanup[collection]=(await conn.db.collection(collection).deleteMany(filter)).deletedCount;});
 report.cleanup.errors=errors;report.cleanup.operatorFixtureUntouched=true;await conn.close();if(!errors.length)unlinkSync(file);else process.exitCode=1;writeFileSync('docs/validation/V2-P3-02-autosave-preview-evidence.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
}
