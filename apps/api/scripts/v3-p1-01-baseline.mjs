import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import ts from '../node_modules/typescript/lib/typescript.js';
const root=process.cwd(),out=path.join(root,'tmp/V3-P1-01-baseline'),ref=process.argv.find(a=>a.startsWith('--ref='))?.slice(6)??'HEAD';
const head=execFileSync('git',['rev-parse',ref],{encoding:'utf8'}).trim();
fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'package.json'),'{"type":"module"}\n');
if(!fs.existsSync(path.join(out,'node_modules')))fs.symlinkSync(path.join(root,'apps/api/node_modules'),path.join(out,'node_modules'),'junction');
const files=execFileSync('git',['ls-tree','-r','--name-only',head,'apps/api/src'],{encoding:'utf8'}).trim().split(/\r?\n/).filter(f=>f.endsWith('.ts'));
const sources=new Map(files.map(file=>[path.resolve(file).toLowerCase(),execFileSync('git',['show',`${head}:${file}`],{encoding:'utf8',maxBuffer:5e6})]));
const config=ts.readConfigFile('apps/api/tsconfig.json',ts.sys.readFile);const parsed=ts.parseJsonConfigFileContent(config.config,ts.sys,path.join(root,'apps/api'));
const options={...parsed.options,configFilePath:path.join(root,'apps/api/tsconfig.json'),typeRoots:[path.join(root,'apps/api/node_modules/@types')],outDir:path.join(out,'dist'),sourceMap:false};const host=ts.createCompilerHost(options),read=host.readFile.bind(host);
host.readFile=file=>sources.get(path.resolve(file).toLowerCase())??read(file);
const program=ts.createProgram(files.map(f=>path.resolve(f)),options,host);const emit=program.emit();const errors=[...ts.getPreEmitDiagnostics(program),...emit.diagnostics];
if(errors.length){process.stdout.write(ts.formatDiagnosticsWithColorAndContext(errors,{getCurrentDirectory:()=>root,getCanonicalFileName:f=>f,getNewLine:()=> '\n'}));process.exit(1)}
fs.mkdirSync(path.join(out,'test'),{recursive:true});fs.writeFileSync(path.join(out,'test/challenges-contract.test.mjs'),execFileSync('git',['show',`${head}:apps/api/test/challenges-contract.test.mjs`]));
fs.writeFileSync(path.join(root,'tmp/V3-P1-01-baseline-build.json'),JSON.stringify({head,trackedSourceFiles:files.length,compilePassed:true,source:'exact HEAD via compiler host',outDir:out},null,2)+'\n');
console.log(JSON.stringify({head,trackedSourceFiles:files.length,compilePassed:true}));
