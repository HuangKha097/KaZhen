import mongoose from 'mongoose';
import {initialOpenPolicySnapshot} from '../dist/open-work/policy.js';
export const id=()=>new mongoose.Types.ObjectId();
export const rubric=()=>[{id:'accuracy',name:'Accuracy',description:'Fixture',maxScore:10,weight:1}];
export const versionSnapshot=(kind='writing',methodPolicy='text')=>({kind,methodPolicy,title:'Fixture',instructions:'Test only',rubric:rubric(),opensAt:null,deadline:null,policy:initialOpenPolicySnapshot()});
export function fixtures(){
 const activityId=id(),classId=id(),versionId=id(),slotId=id(),draftId=id(),submissionId=id(),userId='v3_fixture_owner';
 const providerIdentity={cloudName:'fixture',resourceType:'video',deliveryType:'authenticated',publicId:'fixture/audio'};
 return {
  OpenActivity:{classId,teacherUserId:'fixture_teacher',kind:'writing'},
  OpenActivityVersion:{activityId,version:1,snapshot:versionSnapshot()},
  OpenSubmissionHead:{activityId,classId,userId,pinnedVersionId:versionId,draftId},
  OpenSubmissionDraft:{slotId,userId,classId,activityVersionId:versionId,policySnapshot:initialOpenPolicySnapshot(),savedAt:new Date(),content:{text:'你好'}},
  OpenSubmission:{slotId,activityId,classId,userId,activityVersionId:versionId,submissionRevision:1,versionSnapshot:versionSnapshot(),content:{text:'你好'},submittedAt:new Date()},
  OpenAssessment:{submissionId,assessmentRevision:1,teacherUserId:'fixture_teacher',rubricSnapshot:rubric(),formulaVersion:'weighted-normalized-100-v1'},
  OpenOperationReceipt:{actor:userId,operation:'submit',resource:activityId,key:'fixture_submit',fingerprint:'a'.repeat(64),receipt:{resourceId:submissionId,revision:1,committedAt:new Date(),xpDelta:10,status:'submitted'}},
  OpenMediaIntent:{actor:userId,draftId,slotId,activityVersionId:versionId,purpose:'submission_audio',reservedBytes:1000,policySnapshot:initialOpenPolicySnapshot(),providerIdentity,expiresAt:new Date(Date.now()+3600000)},
  OpenSubmissionAsset:{ownerUserId:userId,classId,purpose:'submission_audio',providerIdentity,status:'ready',metadata:{kind:'audio',format:'mp4',codec:'aac',mime:'audio/mp4',bytes:1000,checksum:'b'.repeat(64),durationSeconds:2}},
  OpenRewardEvent:{activityId,userId,submissionId,source:'open_submission_completion',amount:10,localDate:'2026-10-05'},
 };
}
