import fs from 'node:fs';
import mongoose from 'mongoose';
import {databaseConfig, assertFixtureDatabase} from '../dist/database/database-config.js';
import {planOpenMigration, applyOpenMigration} from '../dist/open-work/migration.js';

const args=process.argv.slice(2);const apply=args.includes('--apply');
const database=args.find(a=>a.startsWith('--db='))?.slice(5);
if(args.some(a=>a!=='--apply'&&a!=='--dry-run'&&!a.startsWith('--db='))||!database||args.filter(a=>a.startsWith('--db=')).length!==1||(apply&&args.includes('--dry-run')))throw new Error('Usage: node scripts/v3-p1-01-migrate.mjs --db=NAME [--dry-run|--apply]');
const env=new URL('../.env',import.meta.url);if(fs.existsSync(env))process.loadEnvFile(env);
const config=databaseConfig({...process.env,MONGODB_DB_NAME:database});
// Live source may be inspected read-only. CLI mutation is restricted to explicitly opted-in fixtures.
if(apply)assertFixtureDatabase(database);
let connection;
try{connection=await mongoose.createConnection(config.uri,{dbName:database,autoIndex:false,autoCreate:false,serverSelectionTimeoutMS:15000}).asPromise();console.log(JSON.stringify(await (apply?applyOpenMigration:planOpenMigration)(connection.db),null,2))}
catch(e){console.error(JSON.stringify({status:'failed',errorClass:e.name,message:String(e.message).startsWith('OPEN_')?e.message:'Migration failed; provider diagnostics omitted'}));process.exitCode=1}
finally{if(connection)await connection.close()}
