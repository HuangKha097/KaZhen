import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(new URL('../apps/api/package.json', import.meta.url));
const ts = require('typescript');
const posix = p => p.split(path.sep).join('/');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const hash = s => crypto.createHash('sha256').update(s).digest('hex');
const unique = a => [...new Set(a)].sort();
const output = 'docs/diagrams/dependency-map.json';
const irPath = 'docs/diagrams/architecture.json';
const ignored = new Set(['node_modules', '.next', 'dist', '.git', 'coverage']);
function walk(dir) {
  return fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap(e =>
    ignored.has(e.name) ? [] : e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]);
}
const descriptions = {
  auth: 'Clerk token verification and authorization guards', database: 'MongoDB models, indexes, repositories and transactions',
  contract: 'HTTP envelopes, validation and error contracts', users: 'Learner profile and identity', webhooks: 'Clerk webhook synchronization',
  classes: 'Classes and membership', lessons: 'Learning content and authoring', practice: 'Practice attempts and scoring',
  progress: 'XP, streak and leaderboard', media: 'Private media access and streaming', challenges: 'Weekly challenges',
  'open-work': 'Open submissions, rubric and manual grading', chat: 'AI Tutor requests, entitlement and history',
  'pdf-review': 'PDF extraction and quiz generation', mail: 'Transactional email outbox',
  'teacher-applications': 'Teacher application review', admin: 'Administrative capabilities, step-up and audit',
  billing: 'Plans, payment orders and payment webhooks', notifications: 'In-app notifications, recipient receipts and event delivery',
  spike: 'Development probes',
};
function owner(p) {
  if (p.startsWith('apps/api/src/')) return `api:${p.slice(13).includes('/') ? p.split('/')[3] : 'bootstrap'}`;
  if (p.startsWith('apps/ai-service/')) return 'ai:gateway';
  if (p.startsWith('apps/web/')) {
    if (!p.startsWith('apps/web/app/')) return 'web:platform';
    const segment = p.split('/')[3];
    return `web:${segment.includes('.') ? 'shell' : segment}`;
  }
  return undefined;
}
function config(app) {
  const file = ts.findConfigFile(path.join(root, 'apps', app), ts.sys.fileExists);
  if (!file) return { allowJs: true, moduleResolution: ts.ModuleResolutionKind.Bundler, module: ts.ModuleKind.ESNext };
  const c = ts.readConfigFile(file, ts.sys.readFile);
  if (c.error) throw new Error(ts.flattenDiagnosticMessageText(c.error.messageText, '\n'));
  return ts.parseJsonConfigFileContent(c.config, ts.sys, path.dirname(file)).options;
}
export function analyze() {
  const all = walk('apps').filter(p => !/(?:^|\/)\.env(?:\.|$)/.test(p));
  const files = all.filter(p => /\.(?:ts|tsx|mjs|js)$/.test(p) && !/\.d\.ts$/.test(p) && !/\/(test|tests|scripts)\//.test(p));
  const tests = all.filter(p => /(?:\.test\.|\/test\/)/.test(p));
  const inputs = unique([...all.filter(p => /\.(?:ts|tsx|mjs|js|json)$/.test(p)),
    ...['AGENTS.md', 'docs/ARCHITECTURE.md', 'docs/DESIGN.md', 'docs/ADR.md', 'docs/PRD.md',
      'docs/api/openapi.json', 'tsconfig.base.json', 'package.json', 'pnpm-lock.yaml', '.tools/architecture.mjs',
      ...fs.readdirSync(root).filter(p=>/\.(yaml|yml)$/.test(p))].filter(p => fs.existsSync(path.join(root,p)))]);
  const options = Object.fromEntries(['api', 'web', 'ai-service'].map(a => [a, config(a)]));
  const records = {};
  const unresolved = [];
  for (const p of files.sort()) {
    const source = ts.createSourceFile(p, read(p), ts.ScriptTarget.Latest, true);
    const app = p.split('/')[1];
    const record = { owner: owner(p), imports: [], assets: [], packages: [], declarations: [], routes: [], registrations: [], guards: [], collections: [], relations: [], http: [] };
    const line = n => source.getLineAndCharacterOfPosition(n.getStart(source)).line + 1;
    const literal = n => n && (ts.isStringLiteralLike(n) || ts.isNoSubstitutionTemplateLiteral(n)) ? n.text : undefined;
    const ref = n => ({ name: n.getText(source), line: line(n) });
    function dependency(spec, n) {
      if(spec.startsWith('.') && /\.(css|png|gif|webp|svg|jpg|jpeg)$/.test(spec)) {
        const asset=posix(path.relative(root,path.resolve(root,path.dirname(p),spec)));
        if(fs.existsSync(path.join(root,asset)))record.assets.push(asset);
        else unresolved.push({file:p,line:line(n),reference:spec,reason:'missing asset'});
        return;
      }
      const resolved = ts.resolveModuleName(spec, path.join(root,p), options[app], ts.sys).resolvedModule;
      if (resolved && !resolved.isExternalLibraryImport) {
        const target = posix(path.relative(root,resolved.resolvedFileName));
        if (files.includes(target)) record.imports.push(target);
        else unresolved.push({ file:p, line:line(n), reference:spec, reason:'resolved outside indexed runtime files' });
      } else if (spec.startsWith('.') || spec.startsWith('@/')) unresolved.push({file:p,line:line(n),reference:spec,reason:'unresolved local import'});
      else record.packages.push(spec.startsWith('@') ? spec.split('/').slice(0,2).join('/') : spec.split('/')[0]);
    }
    function visit(n) {
      if ((ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) && n.moduleSpecifier) dependency(n.moduleSpecifier.text,n);
      if (ts.isCallExpression(n) && (n.expression.kind === ts.SyntaxKind.ImportKeyword || n.expression.getText(source)==='require') && literal(n.arguments[0])) dependency(literal(n.arguments[0]),n);
      if (ts.isClassDeclaration(n) && n.name) record.declarations.push({ ...ref(n.name), kind: /Controller$/.test(n.name.text)?'controller': /Service$/.test(n.name.text)?'service': /Repository$/.test(n.name.text)?'repository':'class' });
      if (ts.isDecorator(n) && ts.isCallExpression(n.expression)) {
        const call=n.expression, name=call.expression.getText(source);
        if (/^(Controller|Get|Post|Put|Patch|Delete|Options|Head|All)$/.test(name)) record.routes.push({kind:name,path:literal(call.arguments[0]) ?? '',line:line(n)});
        if (name==='Module') record.registrations.push(...call.arguments.map(ref));
        if (name==='UseGuards') record.guards.push(...call.arguments.map(ref));
      }
      if (ts.isPropertyAssignment(n) && ['collection','ref'].includes(n.name.getText(source)) && literal(n.initializer)) record[n.name.getText(source)==='collection'?'collections':'relations'].push({name:literal(n.initializer),line:line(n)});
      if (ts.isCallExpression(n) && /(?:^|\.)(fetch|request|createServer)$/.test(n.expression.getText(source))) record.http.push({call:n.expression.getText(source),line:line(n)});
      ts.forEachChild(n,visit);
    }
    visit(source);
    record.imports=unique(record.imports); record.packages=unique(record.packages);
    records[p]=Object.fromEntries(Object.entries(record).filter(([k,v])=>k==='imports'||!Array.isArray(v)||v.length));
  }
  const modules = {};
  for (const [p,r] of Object.entries(records)) {
    const m=modules[r.owner]??= { responsibility: descriptions[r.owner.split(':')[1]] ?? (r.owner.startsWith('web:')?'Next.js route/UI slice':'Application bootstrap or gateway'), paths:[], entryPoints:[], dependencies:[], dependents:[], tests:[], contracts:[], security:[] };
    m.paths.push(p);
    if (r.routes || /(?:page|layout|route|module|main|server)\.(?:ts|tsx|mjs)$/.test(p)) m.entryPoints.push(p);
    m.dependencies.push(...r.imports.map(i=>records[i]?.owner??owner(i)).filter(id=>id&&id!==r.owner));
    if(r.routes) m.contracts.push(p);
    if(r.guards || /guard|permission|security/.test(p)) m.security.push(p);
  }
  for (const [id,m] of Object.entries(modules)) {
    m.dependencies=unique(m.dependencies);
    for(const d of m.dependencies) if(modules[d]) modules[d].dependents.push(id);
    const key=id.split(':')[1];
    m.tests=tests.filter(p=>p.startsWith(`apps/${id.startsWith('api:')?'api':id.startsWith('web:')?'web':'ai-service'}/`) && (p.includes(key)||read(p).includes(`/src/${key}/`)||m.paths.some(f=>read(p).includes(path.basename(f).replace(/\.ts$/,'.js')))));
    m.contracts=unique([...m.contracts,...(id.startsWith('api:')?['docs/api/openapi.json']:[])]);
    m.security=unique([...m.security,...(id.startsWith('api:')?['apps/api/src/auth/auth.guard.ts','apps/api/src/contract/http-contract.ts']:[])]);
  }
  // Strongly connected components, rather than enumerating exponentially many cycles.
  let next=0; const stack=[], indices=new Map(), low=new Map(), active=new Set(), cycles=[];
  function visitCycle(id) {
    indices.set(id,next);low.set(id,next++);stack.push(id);active.add(id);
    for(const d of modules[id].dependencies) if(modules[d]) {
      if(!indices.has(d)){visitCycle(d);low.set(id,Math.min(low.get(id),low.get(d)));}
      else if(active.has(d))low.set(id,Math.min(low.get(id),indices.get(d)));
    }
    if(low.get(id)===indices.get(id)){const group=[];let d;do{d=stack.pop();active.delete(d);group.push(d);}while(d!==id);if(group.length>1)cycles.push(group.sort());}
  }
  Object.keys(modules).forEach(id=>{if(!indices.has(id))visitCycle(id);});
  const fingerprints=Object.fromEntries(inputs.map(p=>[p,hash(read(p).replace(/\r\n/g,'\n'))]));
  return { version:1, evidence:'working-tree static analysis; includes uncommitted and untracked source; no runtime verification',
    limitations:['Imports prove static dependency, not execution or DI availability.','Module registrations are AST text, not an evaluated Nest container.','HTTP call sites require tracing to resolve computed URLs.','Mongo ref fields are declarations; manual ID joins require source verification.','Test association is a naming/import heuristic; an empty list is not proof of no coverage.','Route decorators retain source order; global prefix, controller scope and guards must be verified in source.','Test-only and script imports are excluded from the runtime graph.'],
    fingerprint:hash(JSON.stringify(fingerprints)), fingerprints, modules, files:records, unresolved, moduleCycles:cycles,
    crossAppImports:Object.entries(records).flatMap(([p,r])=>r.imports.filter(i=>i.split('/')[1]!==p.split('/')[1]).map(i=>[p,i])) };
}
function write(p,value) { fs.mkdirSync(path.dirname(path.join(root,p)),{recursive:true});fs.writeFileSync(path.join(root,p),JSON.stringify(value,null,2)+'\n'); }
function moduleTree(data) {
  const nodes=[{id:'kazhen',label:'KaZhen',sublabel:'Working-tree ownership'}];
  for(const app of ['api','web','ai'])nodes.push({id:app,label:app==='ai'?'ai-service':app,parent:'kazhen',collapsed:true});
  let serial=0;
  for(const [id,m] of Object.entries(data.modules)) {
    const node=`module-${serial++}`;
    nodes.push({id:node,label:id,parent:id.split(':')[0],sublabel:`${m.paths.length} files · ${m.dependencies.length} dependencies`,collapsed:true});
    for(const p of m.paths)nodes.push({id:`file-${serial++}`,label:path.basename(p),parent:node,sublabel:p});
  }
  return {schema_version:1,diagram_type:'tree',meta:{title:'KaZhen — Module và file sở hữu',locale:'vi',output:'.archify/modules.html',quality_profile:'showcase'},layout:{direction:'right'},nodes,
    cards:[{dot:'cyan',title:'Nguồn dữ liệu',items:[`Derived from dependency-map fingerprint ${data.fingerprint}.`,
      'Working-tree snapshot, including uncommitted files; not commit-pinned source evidence.',
      'Expand application → module → file. Edges mean ownership, not runtime calls.',
      'Use pnpm arch:query <module-id|path> for direct dependency, impact and tests.']}]};
}
function archify(args) {
  const cli=process.env.ARCHIFY_CLI || path.join(process.env.USERPROFILE || process.env.HOME || '', '.agents/skills/archify/bin/archify.mjs');
  if(!fs.existsSync(cli))throw new Error('Set ARCHIFY_CLI to the installed Archify bin/archify.mjs. No automatic installation.');
  const result=spawnSync(process.execPath,[cli,...args],{cwd:root,stdio:'inherit'});
  if(result.status!==0)throw new Error(`Archify failed (${result.status})`);
}
if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
const command=process.argv[2];
if(command==='generate') {
  const data=analyze();write(output,data);
  archify(['validate','architecture',irPath,'--quality','showcase','--repo-root',root,'--json']);
  console.log(JSON.stringify({files:Object.keys(data.files).length,modules:Object.keys(data.modules).length,unresolved:data.unresolved.length,cycles:data.moduleCycles,crossAppImports:data.crossAppImports}));
} else if(command==='check') {
  const expected=JSON.parse(read(output)),actual=analyze();
  if(JSON.stringify(expected)!==JSON.stringify(actual))throw new Error('Architecture index is stale or edited. Review source changes, then run pnpm arch:generate.');
  archify(['validate','architecture',irPath,'--quality','showcase','--repo-root',root,'--json']);
  console.log(`Architecture current: ${Object.keys(actual.files).length} runtime files; ${actual.unresolved.length} unresolved references.`);
} else if(command==='render') {
  const data=JSON.parse(read(output));
  write('.archify/module-tree.json',moduleTree(data));
  archify(['finalize','architecture',irPath,'.archify/kazhen.html','--quality','showcase','--repo-root',root,'--out-dir',`.archify/review-${Date.now()}`,'--json']);
  archify(['finalize','tree','.archify/module-tree.json','.archify/modules.html','--quality','showcase','--out-dir',`.archify/modules-review-${Date.now()}`,'--json']);
} else if(command==='query') {
  const data=JSON.parse(read(output)),key=process.argv[3];
  if(!key)console.log(Object.keys(data.modules).join('\n'));
  else if(data.modules[key])console.log(JSON.stringify({id:key,...data.modules[key]},null,2));
  else if(data.files[key])console.log(JSON.stringify({path:key,...data.files[key],dependents:Object.entries(data.files).filter(([,r])=>r.imports.includes(key)).map(([p])=>p)},null,2));
  else throw new Error(`Unknown module/file: ${key}`);
} else if(command==='benchmark') {
  const data=JSON.parse(read(output));
  // Controlled retrieval benchmark: same target and direct imports; baseline reads all API runtime source.
  const baseline=Object.keys(data.files).filter(p=>p.startsWith('apps/api/'));
  const bytes=paths=>paths.reduce((n,p)=>n+Buffer.byteLength(read(p)),0);
  for(const id of ['api:auth','api:billing','api:chat','api:classes']) {
    const m=data.modules[id], selected=unique([...m.paths,...m.paths.flatMap(p=>data.files[p].imports)]);
    const context=Buffer.byteLength(JSON.stringify({id,...m}));
    console.log(JSON.stringify({task:id,baseline:{files:baseline.length,sourceBytes:bytes(baseline)},architectureFirst:{files:selected.length,sourceBytes:bytes(selected),indexBytes:context},inputTokens:null,implementationAccuracy:'not measured: retrieval only, no application edits'}));
  }
} else throw new Error('Usage: node .tools/architecture.mjs generate|check|render|query [module-id|path]|benchmark');
}
