import 'reflect-metadata';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Types} from 'mongoose';
import {OpenWorkService} from '../dist/open-work/open-work.service.js';
import {scoreOpenRubric} from '../dist/open-work/scoring.js';
import {inspectStoredAudio} from '../dist/open-work/audio-metadata.js';
const id=()=>new Types.ObjectId();
const query=value=>({sort(){return this},select(){return this},lean:async()=>value,then(resolve,reject){return Promise.resolve(value).then(resolve,reject)}});
function setup() {
 const sub={_id:id(),slotId:id(),classId:id(),activityId:id(),userId:'student',content:{text:'你好'},submissionRevision:1,submittedAt:new Date(),versionSnapshot:{rubric:[{id:'a',name:'A',maxScore:5,weight:1},{id:'b',name:'B',maxScore:10,weight:3}]}};
 const head={_id:sub.slotId,currentSubmissionId:sub._id,headRevision:1,save:async()=>{}};
 const assessments=[];
 const model={findOne:()=>query(assessments.at(-1)||null),find:()=>query(assessments),findById:async aid=>assessments.find(a=>a._id.toString()===aid.toString()),create:async value=>{const a={...value,_id:id(),__v:0,save:async function(){this.__v++}};assessments.push(a);return a}};
 const receipts={findOne:async()=>null,create:async()=>{}};
 const auth={preventImpersonation(){},verifyTeacherOfClass:async()=>{},verifySubmissionAccess:async actor=>({isOwner:actor.role==='student',isTeacher:actor.role==='teacher'})};
 const service=new OpenWorkService({}, {}, {findById:async()=>head}, {}, {findById:async()=>sub}, model, receipts, {}, {}, {}, auth, {}, {}, {find:async()=>({status:"approved"})});
 return {service,sub,head,assessments};
}
test('unknown, duplicate, negative and out-of-range criteria reject before write',async()=>{
 for(const scores of [[{criterionId:'unknown',score:1}],[{criterionId:'a',score:1},{criterionId:'a',score:2}],[{criterionId:'a',score:6}],[{criterionId:'a',score:-1}]]) {
  const {service,sub,assessments}=setup();
  await assert.rejects(service.createAssessment('teacher',sub._id.toString(),{operationKey:'create',expectedSubmissionHeadRevision:1,criterionScores:scores,overallFeedback:'Good'}),e=>e.getResponse().code==='OPEN_RUBRIC_INVALID');
  assert.equal(assessments.length,0);
 }
});
test('server computes weighted score 65; missing scores remain pending',async()=>{
 const {service,sub}=setup();
 const result=await service.createAssessment('teacher',sub._id.toString(),{operationKey:'create',expectedSubmissionHeadRevision:1,criterionScores:[{criterionId:'a',score:4},{criterionId:'b',score:6}],overallFeedback:'Good'});
 assert.equal(result.totalRaw,65);assert.equal(result.displayTotal,'65.00');
 const partial=setup();
 const draft=await partial.service.createAssessment('teacher',partial.sub._id.toString(),{operationKey:'partial',expectedSubmissionHeadRevision:1,criterionScores:[{criterionId:'a',score:4}],overallFeedback:''});
 assert.equal(draft.totalRaw,null);
});
test('student retains previous published result when a regrade draft exists',async()=>{
 const {service,sub,assessments}=setup();
 assessments.push({_id:id(),submissionId:sub._id,assessmentRevision:1,status:'published',displayTotal:'65.00',criterionScores:[],overallFeedback:'Published',publishedAt:new Date()});
 assessments.push({_id:id(),submissionId:sub._id,assessmentRevision:2,status:'draft',displayTotal:'90.00',overallFeedback:'Secret'});
 // Query adapter honors status so this checks the service requests published records.
 service.assessmentModel.findOne=filter=>query(assessments.filter(a=>!filter.status||a.status===filter.status).at(-1));
 const result=await service.getSubmission('student','student',sub._id.toString());
 assert.equal(result.publishedAssessment.displayTotal,'65.00');
 assert.equal(result.publishedAssessment.overallFeedback,'Published');
});
test('provider binary failure returns an error, never four fake media bytes',async()=>{
 const {service}=setup();const assetId=id();
 const sub={_id:id(),classId:id(),userId:'student',content:{audioAssetId:assetId,imageAssetIds:[]}};
 service.submissionModel.findById=async()=>sub;
 service.assetModel.findById=async()=>({_id:assetId,status:'ready',purpose:'submission_audio',providerIdentity:{publicId:'fixture',resourceType:'video'},metadata:{mime:'audio/webm'}});
 service.gateway.fetchBinary=async()=>{throw new Error('upstream failure')};
 const grant=service.gateway.issueGrant({assetId:assetId.toString(),actorId:'student',role:'student',classId:sub.classId.toString(),referenceKind:'submission',referenceId:sub._id.toString()});
 await assert.rejects(service.streamMediaAsset(null,assetId.toString(),grant.opaqueTicket,undefined,'GET'));
});

test('rubric oracle: zero/max/unequal weights and exact decimal half-up',()=>{
 const rubric=[{id:'a',maxScore:5,weight:1},{id:'b',maxScore:10,weight:3}];
 assert.deepEqual(scoreOpenRubric(rubric,[{criterionId:'a',score:0},{criterionId:'b',score:0}]),{totalRaw:0,displayTotal:'0.00'});
 assert.deepEqual(scoreOpenRubric(rubric,[{criterionId:'a',score:5},{criterionId:'b',score:10}]),{totalRaw:100,displayTotal:'100.00'});
 assert.deepEqual(scoreOpenRubric([{id:'a',maxScore:100,weight:1}],[{criterionId:'a',score:15.005}]),{totalRaw:15.005,displayTotal:'15.01'});
 assert.throws(()=>scoreOpenRubric(rubric,[{criterionId:'a',score:1}],true));
 for(const score of [NaN,Infinity,-Infinity]) assert.throws(()=>scoreOpenRubric(rubric,[{criterionId:'a',score}]));
 for(const weight of [0,-1,NaN,Infinity]) assert.throws(()=>scoreOpenRubric([{id:'a',maxScore:5,weight}],[{criterionId:'a',score:1}]));
});

test('audio metadata refuses an MKA file without original WebM/Opus proof',()=>{
 assert.throws(()=>inspectStoredAudio(Buffer.from('not a WebM original'),'mka','opus',2));
});
