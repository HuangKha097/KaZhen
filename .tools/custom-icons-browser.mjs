import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve, join } from 'node:path';
const executable = join(process.env.APPDATA, 'npm/node_modules/agent-browser/bin/agent-browser-win32-x64.exe');
const mode=process.argv[2];
const session = mode==='flat' ? 'kazhen-flat-icons' : 'kazhen-icons';
function browser(...args) {
  const r = spawnSync(executable, ['--session', session, ...args], { encoding:'utf8', windowsHide:true, timeout:45000 });
  if(r.status !== 0) throw new Error((r.stderr || r.stdout).slice(0,500));
  return r.stdout.trim();
}
function evaluate(code) {
  const r = spawnSync(executable, ['--session',session,'--json','eval','--stdin'], { input:code,encoding:'utf8',windowsHide:true,timeout:45000 });
  const parsed = JSON.parse(r.stdout);
  if(!parsed.success) throw new Error('Browser evaluation failed');
  return parsed.data.result;
}
const evidencePath=mode==='flat' ? 'docs/validation/custom-icons-flat-integration-2026-10-02.json' : 'docs/validation/custom-icons-integration-2026-10-02.json';
const evidence=existsSync(evidencePath)?JSON.parse(readFileSync(evidencePath,'utf8')):{scope:'Local Next.js production build, Chrome on Windows; emulated viewports; existing development QA accounts',validatedAt:new Date().toISOString(),checks:[]};
function record(name,result){evidence.checks.push({name,result});writeFileSync(evidencePath,JSON.stringify(evidence,null,2));console.log(JSON.stringify({name,result}));}
function inspect(name){
  browser('wait','--fn','[...document.images].filter(i=>i.src.includes("/images/icons/")||i.src.includes("%2Fimages%2Ficons%2F")).filter(i=>{const r=i.getBoundingClientRect();return r.width>0&&r.bottom>0&&r.top<innerHeight;}).every(i=>i.complete&&i.naturalWidth>0)');
  record(name,evaluate('({url:location.pathname,viewport:innerWidth,overflow:document.documentElement.scrollWidth>innerWidth,icons:[...document.images].filter(i=>i.src.includes("/images/icons/")||i.src.includes("%2Fimages%2Ficons%2F")).filter(i=>{const r=i.getBoundingClientRect();return r.width>0&&r.bottom>0&&r.top<innerHeight;}).map(i=>({src:i.getAttribute("src"),loaded:i.complete&&i.naturalWidth>0,width:i.getBoundingClientRect().width,alt:i.alt,hidden:i.getAttribute("aria-hidden")}))})'));
}
if(mode==='flat') {
  browser('open','http://localhost:3000/');
  browser('wait','--fn','document.querySelectorAll(".lesson-card").length>0');
  for(const width of [1280,390,320]) {
    browser('set','viewport',String(width),'900');inspect('Flat icons home '+width);
    browser('screenshot',`docs/validation/custom-icons-flat-home-${width}.png`);
  }
  browser('find','role','button','click','--name','Menu','--exact');
  browser('wait','--fn','!!document.querySelector("[role=dialog]")');inspect('Flat icons menu');
  browser('screenshot','docs/validation/custom-icons-flat-menu-320.png');
  const sources=Object.fromEntries([...readFileSync('apps/web/app/ui/app-icon-assets.ts','utf8').matchAll(/"([a-z]+)": "([^"]+)"/g)].map(m=>[m[1],m[2]]));
  record('Versioned assets',sources);
  record('35 optimized versioned icons decode',evaluate(`Promise.all(${JSON.stringify(Object.entries(sources))}.map(([name,src])=>new Promise(resolve=>{const i=new Image();i.onload=()=>resolve({name,src,loaded:true,width:i.naturalWidth});i.onerror=()=>resolve({name,src,loaded:false});i.src='/_next/image?url='+encodeURIComponent(src)+'&w=64&q=75';})))`));
  browser('press','Escape');browser('wait','--fn','!document.querySelector("[role=dialog]")');
  browser('set','viewport','390','900');
  evaluate('[...document.querySelectorAll(".lesson-card button")].find(b=>b.textContent.includes("Mở bài học")).click()');
  browser('wait','--fn','!!document.querySelector("#activities-overview-title")');inspect('Flat icons reader');
  browser('screenshot','docs/validation/custom-icons-flat-reader-390.png');
  browser('close');
}
if(mode==='student-view') {
  browser('wait','--fn','document.body.textContent.includes("XP đã ghi nhận")');
  browser('set','viewport','390','900');inspect('Student XP/streak');browser('screenshot','docs/validation/custom-icons-student-390.png');
  record('Student accessibility',JSON.parse(browser('a11y','--json')));
}
if(mode==='guest') {
  browser('open','http://localhost:3000/');
  browser('wait','--fn','window.Clerk?.loaded');
  evaluate('(async()=>{if(window.Clerk.session)await window.Clerk.signOut();return true;})()');
  browser('wait','--fn','document.querySelectorAll(".lesson-card").length>0');
  for(const width of [1280,390,320]){
    browser('set','viewport',String(width),'900');inspect('Guest '+width);
    browser('screenshot',`docs/validation/custom-icons-home-${width}.png`);
  }
  browser('find','role','button','click','--name','Menu','--exact');
  browser('wait','--fn','!!document.querySelector("[role=dialog]")');inspect('Mobile menu');
  record('Menu close accessible name',evaluate('[...document.querySelectorAll("button")].some(b=>b.getAttribute("aria-label")==="Đóng menu")'));
  browser('screenshot','docs/validation/custom-icons-menu-320.png');
  browser('press','Escape');
  browser('wait','--fn','!document.querySelector("[role=dialog]")');
  const names=JSON.parse(readFileSync('apps/web/public/images/icons/manifest.json','utf8')).icons.map(i=>i.name);
  record('All optimized icon assets decode',evaluate(`Promise.all(${JSON.stringify(names)}.map(name=>new Promise(resolve=>{const i=new Image();i.onload=()=>resolve({name,loaded:true,width:i.naturalWidth});i.onerror=()=>resolve({name,loaded:false});i.src='/_next/image?url='+encodeURIComponent('/images/icons/'+name+'.png')+'&w=64&q=75';})))`));
  browser('set','viewport','390','900');
  evaluate('[...document.querySelectorAll(".lesson-card button")].find(b=>b.textContent.includes("Mở bài học")).click()');
  browser('wait','--fn','!!document.querySelector("#activities-overview-title")');inspect('Guest reader mobile');
  browser('screenshot','docs/validation/custom-icons-reader-390.png');
  record('Reader accessibility',JSON.parse(browser('a11y','--json')));
}
if(mode==='teacher'||mode==='student') {
  process.loadEnvFile('apps/api/.env');
  const require=createRequire(resolve('apps/api/package.json'));
  const clerk=require('@clerk/backend').createClerkClient({secretKey:process.env.CLERK_SECRET_KEY});
  const users=await clerk.users.getUserList({username:[mode==='teacher'?'maven':'student_kz']});
  if(users.data.length!==1)throw new Error('Existing QA user unavailable');
  browser('open','http://localhost:3000/');browser('wait','--fn','window.Clerk?.loaded');
  const ticket=await clerk.signInTokens.createSignInToken({userId:users.data[0].id,expiresInSeconds:120});
  try{
    evaluate(`(async()=>{if(window.Clerk.session)await window.Clerk.signOut();const signIn=await window.Clerk.client.signIn.create({strategy:'ticket',ticket:${JSON.stringify(ticket.token)}});await window.Clerk.setActive({session:signIn.createdSessionId});return true;})()`);
  }finally{try{await clerk.signInTokens.revokeSignInToken(ticket.id);}catch{}}
  if(mode==='teacher'){
    browser('open','http://localhost:3000/teacher');browser('wait','--fn','document.querySelectorAll("[role=tab]").length===4');
    browser('wait','--fn','document.querySelectorAll(".teacher-panel h3").length>0');
    browser('set','viewport','1280','900');inspect('Teacher desktop');browser('screenshot','docs/validation/custom-icons-teacher-1280.png');
    browser('set','viewport','320','900');inspect('Teacher mobile');browser('screenshot','docs/validation/custom-icons-teacher-320.png');
    record('Teacher accessibility',JSON.parse(browser('a11y','--json')));
  }else{
    browser('wait','--fn','document.body.textContent.includes("XP đã ghi nhận")');
    browser('set','viewport','390','900');inspect('Student XP/streak');browser('screenshot','docs/validation/custom-icons-student-390.png');
    record('Student accessibility',JSON.parse(browser('a11y','--json')));
  }
}
