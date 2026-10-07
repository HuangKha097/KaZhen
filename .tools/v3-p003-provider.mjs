// Explicitly isolated provider spike: no application/Clerk/Atlas writes or product policy.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import assert from 'node:assert/strict';
import {v2 as cloudinary} from '../apps/api/node_modules/cloudinary/cloudinary.js';
process.loadEnvFile('apps/api/.env');
cloudinary.config({cloud_name:process.env.CLOUDINARY_CLOUD_NAME,api_key:process.env.CLOUDINARY_API_KEY,api_secret:process.env.CLOUDINARY_API_SECRET});
const root=path.resolve('tmp/V3-P0-03-provider');fs.mkdirSync(root,{recursive:true});
const runs=path.join(root,'runs');fs.mkdirSync(runs,{recursive:true});
const priorBudget=fs.readdirSync(runs).filter(n=>n.endsWith('.report.json')).reduce((sum,n)=>{const r=JSON.parse(fs.readFileSync(path.join(runs,n)));for(const k of ['audioCount','imageCount','totalAttributedBytes'])sum[k]+=r.totals?.[k]||0;return sum},{audioCount:0,imageCount:0,totalAttributedBytes:0});
const runId=crypto.randomUUID();const prefix=`kazhen_v3_p003/${runId}`;
const report={ticket:'V3-P0-03',runId,startedAtUtc:new Date().toISOString(),node:process.version,cloudName:process.env.CLOUDINARY_CLOUD_NAME,budget:{audioCount:10,audioMaxBytes:5242880,audioMaxSeconds:60,imageCount:10,imageMaxBytes:2097152,totalBytes:73400320},quotaBefore:null,quotaAfter:null,fixtures:[],probes:[],cleanup:[],limitations:['No Clerk/Atlas owner/current teacher integration','No product limits selected','Quota API counters can lag; only attributed fixture bytes are exact']};
const manifest=[];let inputBytes=0,derivedBytes=0,audioCount=0,imageCount=0;
function save(){report.totals={audioCount,imageCount,inputBytes,derivedBytes,totalAttributedBytes:inputBytes+derivedBytes};report.priorBudget=priorBudget;const m=JSON.stringify({runId,prefix,assets:manifest},null,2),r=JSON.stringify(report,null,2);fs.writeFileSync(path.join(root,'manifest.json'),m);fs.writeFileSync(path.join(root,'report.json'),r);fs.writeFileSync(path.join(runs,runId+'.manifest.json'),m);fs.writeFileSync(path.join(runs,runId+'.report.json'),r)}
function errorInfo(e){return {httpCode:e?.http_code??e?.error?.http_code??null,code:e?.code??e?.error?.code??null,class:e?.constructor?.name??'Unknown',assertion:e?.code==='ERR_ASSERTION'?e.message.slice(0,240):undefined}}
function digest(b){return crypto.createHash('sha256').update(b).digest('hex')}
async function usage(){const u=await cloudinary.api.usage({timeout:20000});return {observedAtUtc:new Date().toISOString(),...Object.fromEntries(['plan','last_updated','date_requested','credits','storage','bandwidth','transformations','objects','resources','rate_limit_remaining'].filter(k=>u[k]!==undefined).map(k=>[k,u[k]]))}}
async function request(label,url,options={}){const start=performance.now();try{const res=await fetch(url,{...options,redirect:'error',signal:AbortSignal.timeout(30000)});const buffer=Buffer.from(await res.arrayBuffer());assert(buffer.length<73400320,'Response exceeds budget');const result={label,status:res.status,bytes:buffer.length,sha256:digest(buffer),contentType:res.headers.get('content-type'),contentRange:res.headers.get('content-range'),cacheControl:res.headers.get('cache-control'),elapsedMs:Math.round(performance.now()-start)};report.probes.push(result);save();return {res,buffer,result}}catch(e){report.probes.push({label,error:errorInfo(e)});save();throw e}}
function url(asset,{signed=false,format=asset.format,transformation}={}){return cloudinary.url(asset.public_id,{secure:true,resource_type:asset.resource_type,type:'authenticated',version:asset.version,format,sign_url:signed,transformation})}
function wav(){const rate=16000,n=rate*2,b=Buffer.alloc(44+n*2);b.write('RIFF');b.writeUInt32LE(36+n*2,4);b.write('WAVE',8);b.write('fmt ',12);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*2,40);for(let i=0;i<n;i++)b.writeInt16LE(Math.round(6000*Math.sin(2*Math.PI*440*i/rate)),44+i*2);return b}
function crc(buffer){let c=0xffffffff;for(const b of buffer){c^=b;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0)}return (c^0xffffffff)>>>0}
function png(){const chunk=(type,data)=>{const t=Buffer.from(type);const b=Buffer.alloc(data.length+12);b.writeUInt32BE(data.length);t.copy(b,4);data.copy(b,8);b.writeUInt32BE(crc(Buffer.concat([t,data])),8+data.length);return b};const h=Buffer.alloc(13);h.writeUInt32BE(64);h.writeUInt32BE(64,4);h[8]=8;h[9]=2;const pixels=Buffer.alloc(64*(64*3+1));for(let y=0;y<64;y++)for(let x=0;x<64;x++){const o=y*193+1+x*3;pixels[o]=230;pixels[o+1]=180+x;pixels[o+2]=150+y}return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',h),chunk('IDAT',zlib.deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))])}
async function upload(label,buffer,{resourceType,mime,eager=[],expectedFormat,source}){
  const kind=resourceType==='video'?'audio':'image';assert(buffer.length>0&&buffer.length<=(kind==='audio'?report.budget.audioMaxBytes:report.budget.imageMaxBytes));assert(priorBudget.totalAttributedBytes+inputBytes+derivedBytes+buffer.length<=report.budget.totalBytes);assert(kind==='audio'?priorBudget.audioCount+audioCount<10:priorBudget.imageCount+imageCount<10);
  if(kind==='audio')audioCount++;else imageCount++;inputBytes+=buffer.length;
  const publicId=`${prefix}/${label}`,entry={publicId,resourceType,status:'intent'};manifest.push(entry);save();
  const a=await cloudinary.uploader.upload(`data:${mime};base64,${buffer.toString('base64')}`,{public_id:publicId,resource_type:resourceType,type:'authenticated',overwrite:false,eager,eager_async:false,timeout:30000,context:{ticket:'V3-P0-03',fixture_run:runId}});entry.status='uploaded';entry.assetId=a.asset_id;save();
  const trusted=await cloudinary.api.resource(publicId,{resource_type:resourceType,type:'authenticated',media_metadata:true,timeout:20000});
  const f={label,kind,source,inputBytes:buffer.length,inputSha256:digest(buffer),resourceType:trusted.resource_type,type:trusted.type,format:trusted.format,providerBytes:trusted.bytes,duration:trusted.duration??null,width:trusted.width??null,height:trusted.height??null,audio:a.audio??trusted.audio??null,video:a.video??trusted.video??null,metadata:trusted.media_metadata??trusted.image_metadata??null,eager:(a.eager||[]).map(e=>({format:e.format,bytes:e.bytes??null,width:e.width??null,height:e.height??null,status:e.status??null}))};report.fixtures.push(f);save();
  assert.equal(trusted.type,'authenticated');assert.equal(trusted.resource_type,resourceType);if(expectedFormat)assert.equal(trusted.format,expectedFormat);
  if(kind==='audio'){assert(trusted.duration>0&&trusted.duration<=60,'Missing or out-of-budget trusted duration');assert(!a.video?.codec&&!trusted.video?.codec&&!(trusted.width>0)&&!(trusted.height>0),'Audio fixture unexpectedly contains video track')}else{assert(trusted.width>0&&trusted.height>0)}
  const original=await request(`${label}:signed-original`,url(trusted,{signed:true}));assert.equal(original.res.status,200);assert.equal(digest(original.buffer),digest(buffer));
  for(const [name,target] of [['original',url(trusted)],['upload-path',cloudinary.url(publicId,{secure:true,resource_type:resourceType,type:'upload',version:trusted.version,format:trusted.format})]]){const r=await request(`${label}:unsigned-${name}`,target);assert([401,403,404].includes(r.res.status),'Unsigned private original is readable')}
  if(kind==='audio'){const r=await request(`${label}:signed-Range-0-1`,url(trusted,{signed:true}),{headers:{Range:'bytes=0-1'}});assert.equal(r.res.status,206);assert.equal(r.buffer.length,2);assert.match(r.res.headers.get('content-range')||'',/^bytes 0-1\/\d+$/)}
  return trusted;
}
async function derived(asset,label,transformation,format){const r=await request(`${label}:signed-derived`,url(asset,{signed:true,transformation,format}));assert.equal(r.res.status,200);derivedBytes+=r.buffer.length;assert(priorBudget.totalAttributedBytes+inputBytes+derivedBytes<=report.budget.totalBytes);const n=await request(`${label}:unsigned-derived`,url(asset,{transformation,format}));assert([401,403,404].includes(n.res.status),'Unsigned derivative is readable');const name=`${label}.${format}`;fs.writeFileSync(path.join(root,name),r.buffer);return r.buffer}
async function malformed(kind){
  const buffer=Buffer.from('V3-P0-03 deliberately malformed media fixture');const resourceType=kind==='audio'?'video':'image';const mime=kind==='audio'?'audio/wav':'image/png';const label=`invalid-${kind}`;
  assert(priorBudget[kind==='audio'?'audioCount':'imageCount']+(kind==='audio'?audioCount:imageCount)<10);assert(priorBudget.totalAttributedBytes+inputBytes+derivedBytes+buffer.length<=report.budget.totalBytes);
  if(kind==='audio')audioCount++;else imageCount++;inputBytes+=buffer.length;const entry={publicId:`${prefix}/${label}`,resourceType,status:'intent'};manifest.push(entry);save();
  let rejected=false;let observed;
  try{const a=await cloudinary.uploader.upload(`data:${mime};base64,${buffer.toString('base64')}`,{public_id:entry.publicId,resource_type:resourceType,type:'authenticated',overwrite:false,timeout:30000});entry.assetId=a.asset_id;entry.status='unexpectedly-accepted'}catch(e){observed=errorInfo(e);rejected=observed.httpCode===400;entry.status='decoder-rejected'}
  report.decoderRejections??=[];report.decoderRejections.push({label,inputBytes:buffer.length,inputSha256:digest(buffer),rejected,observed});save();assert(rejected,'Provider did not reject malformed fixture with HTTP 400');
}
let failure;
try{
  report.quotaBefore=await usage();assert(report.quotaBefore.credits?.limit>report.quotaBefore.credits?.usage,'No measured credit headroom');save();
  if(process.argv.includes('--malformed')){await malformed('audio');await malformed('image')}
  else {
  const w=wav(),p=png();fs.writeFileSync(path.join(root,'fixture.wav'),w);fs.writeFileSync(path.join(root,'fixture.png'),p);
  if(!process.argv.includes('--remaining')){
    const a=await upload('wav',w,{resourceType:'video',mime:'audio/wav',eager:[{format:'mp3'}],expectedFormat:'wav',source:'generated PCM sine 2 seconds'});
    const mp3=await derived(a,'mp3-playback',undefined,'mp3');await upload('mp3',mp3,{resourceType:'video',mime:'audio/mpeg',expectedFormat:'mp3',source:'provider transcoded PCM fixture'});
  }
  const captures=fs.existsSync('tmp/V3-P0-03-local')?fs.readdirSync('tmp/V3-P0-03-local').filter(f=>/^capture-.*\.(webm|mp4)$/.test(f)):[];
  for(const name of captures.slice(0,2)){const ext=path.extname(name).slice(1);const a=await upload(`recorder-${ext}`,fs.readFileSync(path.join('tmp/V3-P0-03-local',name)),{resourceType:'video',mime:`audio/${ext}`,source:'actual Edge MediaRecorder synthetic-tone (not microphone)'});report.fixtures.at(-1).recorderContainerToProviderFormat={inputExtension:ext,providerFormat:a.format,productAllowlistDecision:'not selected'};await derived(a,`recorder-${ext}-playback`,undefined,'mp3')}
  const image=await upload('png',p,{resourceType:'image',mime:'image/png',expectedFormat:'png',source:'generated 64x64 RGB fixture',eager:[{width:32,height:32,crop:'fill',format:'jpg'},{width:32,height:32,crop:'fill',format:'webp'}]});
  for(const format of ['jpg','webp']){const b=await derived(image,`thumbnail-${format}`,{width:32,height:32,crop:'fill'},format);await upload(`image-${format}`,b,{resourceType:'image',mime:`image/${format==='jpg'?'jpeg':format}`,expectedFormat:format,source:'provider derived thumbnail fixture'})}
  }
}catch(e){failure=errorInfo(e);report.failure=failure;console.log(JSON.stringify({runId,phase:'probe-failed',error:failure}));}
finally{
  for(const entry of manifest){try{assert(entry.publicId.startsWith(prefix+'/'));const result=await cloudinary.uploader.destroy(entry.publicId,{resource_type:entry.resourceType,type:'authenticated',invalidate:true,timeout:20000});let absent=false;try{await cloudinary.api.resource(entry.publicId,{resource_type:entry.resourceType,type:'authenticated',timeout:20000})}catch(e){absent=errorInfo(e).httpCode===404}report.cleanup.push({fixtureKey:path.basename(entry.publicId),destroyResult:result.result,verifiedAbsent:absent});entry.status=absent?'deleted':'cleanup-unverified';save()}catch(e){report.cleanup.push({fixtureKey:path.basename(entry.publicId),error:errorInfo(e),verifiedAbsent:false});save()}}
  try{report.quotaAfter=await usage()}catch(e){report.quotaAfter={error:errorInfo(e)}}
  report.finishedAtUtc=new Date().toISOString();report.totals={audioCount,imageCount,inputBytes,derivedBytes,totalAttributedBytes:inputBytes+derivedBytes};report.allCreatedResourcesVerifiedAbsent=manifest.every(e=>e.status==='deleted');save();
}
console.log(JSON.stringify({runId,fixtures:report.fixtures.length,probes:report.probes.length,totals:report.totals,cleanupVerified:report.allCreatedResourcesVerifiedAbsent,failure:report.failure??null}));
if(failure||!report.allCreatedResourcesVerifiedAbsent)process.exitCode=1;
