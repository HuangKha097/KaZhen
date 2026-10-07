import 'reflect-metadata';
import mongoose from 'mongoose';
import {v2 as cloudinary} from 'cloudinary';
import {databaseConfig} from '../dist/database/database-config.js';
const args=process.argv.slice(2);
const assetId=args.find(arg=>arg.startsWith('--asset-id='))?.slice(11);
const ownerUserId=args.find(arg=>arg.startsWith('--owner-user-id='))?.slice(16);
if(args.length!==2 || !/^[a-f\d]{24}$/i.test(assetId||'') || !ownerUserId || args.filter(arg=>arg.startsWith('--asset-id=')).length!==1 || args.filter(arg=>arg.startsWith('--owner-user-id=')).length!==1) {
  throw new Error('Usage: node scripts/v3-media-diagnose.mjs --asset-id=OBJECT_ID --owner-user-id=OWNER_CLERK_ID');
}
process.loadEnvFile(new URL('../.env', import.meta.url));
const config=databaseConfig();
cloudinary.config({cloud_name:process.env.CLOUDINARY_CLOUD_NAME,api_key:process.env.CLOUDINARY_API_KEY,api_secret:process.env.CLOUDINARY_API_SECRET});
let conn;
try {
  conn=await mongoose.createConnection(config.uri,{dbName:config.dbName,autoIndex:false,autoCreate:false,serverSelectionTimeoutMS:15000}).asPromise();
  // Diagnose only an explicitly identified owner's asset, never a global sample.
  const asset=await conn.collection('openSubmissionAssets').findOne({_id:new mongoose.Types.ObjectId(assetId),ownerUserId,status:'ready'});
  console.log(JSON.stringify({readOnly:true,matchingAssetFound:Boolean(asset)}));
  if (asset) {
    const identity=asset.providerIdentity;
    try {
      const resource=await cloudinary.api.resource(identity.publicId,{resource_type:identity.resourceType,type:'authenticated',media_metadata:true});
      const oldUrl=cloudinary.url(identity.publicId,{secure:true,resource_type:identity.resourceType,type:'authenticated',sign_url:true});
      const exactUrl=cloudinary.utils.private_download_url(identity.publicId,resource.format,{resource_type:identity.resourceType,type:'authenticated',expires_at:Math.floor(Date.now()/1000)+60});
      const checks=[];
      for(const [kind,url] of [['current',oldUrl],['original',exactUrl]]) {
        const res=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(15000)});
        const bytes=await res.arrayBuffer();
        checks.push({kind,status:res.status,bytes:bytes.byteLength,contentType:res.headers.get('content-type')});
      }
      console.log(JSON.stringify({kind:asset.purpose,format:resource.format,duration:resource.duration,storedDuration:asset.metadata.durationSeconds,checks}));
    } catch(e) { console.log(JSON.stringify({kind:asset.purpose,error:e.name,httpCode:e.http_code||e.error?.http_code||null})); }
  }
} catch(e) {console.log(JSON.stringify({error:e.name,code:e.code||e.cause?.code,message:'Connection unavailable; details omitted'})); process.exitCode=1;} finally {await conn?.close();}
