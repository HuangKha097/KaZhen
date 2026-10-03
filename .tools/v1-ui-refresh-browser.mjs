import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { resolve, join } from 'node:path';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
const exe = join(process.env.APPDATA, 'npm/node_modules/agent-browser/bin/agent-browser-win32-x64.exe');
export function browser(...args) {
  const r = spawnSync(exe, ['--session', 'v1-refresh', ...args], { encoding: 'utf8', windowsHide: true, timeout: 60000 });
  if (r.status !== 0) throw new Error((r.stderr || r.stdout).slice(0, 800));
  return r.stdout.trim();
}
export function evaluate(code) {
  const r = spawnSync(exe, ['--session', 'v1-refresh', '--json', 'eval', '--stdin'], { input: code, encoding: 'utf8', windowsHide: true, timeout: 60000 });
  const result = JSON.parse(r.stdout);
  if (!result.success) throw new Error('Browser evaluation failed: ' + JSON.stringify(result.error));
  return result.data.result;
}
const evidencePath = 'docs/validation/V1-ui-refresh-browser-evidence.json';
export function record(name, result) {
  const evidence = existsSync(evidencePath) ? JSON.parse(readFileSync(evidencePath, 'utf8')) : { scope: 'Local production build, Chrome on Windows; emulated viewports, existing development accounts', checks: [] };
  evidence.checks.push({ name, result });
  writeFileSync(evidencePath, JSON.stringify(evidence, null, 2));
  console.log(JSON.stringify({ name, result }));
}
const mode = process.argv[2];
if (mode?.startsWith('auth-')) {
  process.loadEnvFile('apps/api/.env');
  const require = createRequire(resolve('apps/api/package.json'));
  const { createClerkClient } = require('@clerk/backend');
  const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
  const username = mode === 'auth-teacher' ? 'maven' : 'student_kz';
  const users = await clerk.users.getUserList({ username: [username] });
  if (users.data.length !== 1) throw new Error('Existing development QA account unavailable');
  browser('open','http://localhost:3000/');
  browser('wait','--fn','window.Clerk?.loaded');
  const ticket = await clerk.signInTokens.createSignInToken({ userId: users.data[0].id, expiresInSeconds: 120 });
  try {
    evaluate(`(async()=>{ if(window.Clerk.session) await window.Clerk.signOut(); const signIn=await window.Clerk.client.signIn.create({strategy:'ticket',ticket:${JSON.stringify(ticket.token)}}); await window.Clerk.setActive({session:signIn.createdSessionId}); return true; })()`);
    record(mode, 'Signed in to existing development QA account; role unchanged');
  } finally { try { await clerk.signInTokens.revokeSignInToken(ticket.id); } catch {} }
}
if (mode === 'responsive') {
  for (const width of [320,390,768,1280]) {
    browser('set','viewport',String(width),'900');
    record('Layout at ' + width, evaluate(`({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,overflow:document.documentElement.scrollWidth>innerWidth,smallControls:[...document.querySelectorAll('button,input,select,a.primary,a.secondary')].filter(e=>e.getBoundingClientRect().width&&e.getBoundingClientRect().height&&e.getBoundingClientRect().height<43).map(e=>({text:(e.getAttribute('aria-label')||e.textContent).trim().slice(0,60),height:e.getBoundingClientRect().height}))})`));
  }
}
if (mode === 'a11y') {
  const result=JSON.parse(browser('a11y','--json'));
  record('Accessibility: ' + result.data.url, result.data.violations);
}
if (mode === 'teacher-checks') {
  record('Unsaved teacher form retained across tabs', evaluate('[...document.querySelectorAll("textarea")].some(e=>e.value==="UI refresh unsaved retention check")'));
  record('Preview dialog traps focus', evaluate('Boolean(document.activeElement.closest("[role=dialog]"))'));
  browser('press','Escape');
  browser('wait','--fn','!document.querySelector("[role=dialog]")');
  record('Preview closes and restores trigger focus', evaluate('document.activeElement.textContent.includes("Xem trước")'));
  // Discard local unsaved QA text without sending an update to the API.
  browser('reload');
}
if (mode === 'menu-checks') {
  browser('set','viewport','390','844');
  browser('find','role','button','click','--name','Menu','--exact');
  record('Menu traps focus',evaluate('Boolean(document.activeElement.closest("[role=dialog]"))'));
  browser('press','Escape');
  browser('wait','--fn','!document.querySelector("[role=dialog]")');
  record('Menu closes and restores trigger focus',evaluate('document.activeElement.textContent.includes("Menu")'));
}
if (mode === 'practice-check') {
  record('Practice screen', evaluate('({url:location.href,score:document.body.innerText.match(/(?:Điểm số|ĐIỂM SỐ|SCORE)[\\s\\S]{0,40}/)?.[0],feedback:[...document.querySelectorAll("[role=status]")].map(e=>e.innerText),actions:[...document.querySelectorAll("button")].map(e=>({label:e.innerText,disabled:e.disabled}))})'));
}
if (mode === 'progress') {
  record('Saved student progress', evaluate('(async()=>{const token=await window.Clerk.session.getToken(); const r=await fetch("http://localhost:3001/api/v1/me/progress",{headers:{Authorization:"Bearer "+token}});return (await r.json()).data;})()'));
}
if (mode === 'inspect-activities') {
  console.log(JSON.stringify(evaluate('(async()=>{const token=await window.Clerk.session.getToken();const headers={Authorization:"Bearer "+token};const res=await fetch("http://localhost:3001/api/v1/lessons",{headers});const body=await res.json();return await Promise.all(body.data.map(async l=>{const r=await fetch("http://localhost:3001/api/v1/lessons/"+l.id,{headers});const d=(await r.json()).data;return {id:l.id,title:l.title,status:l.status,activities:d.activities.map(a=>({id:a.id,type:a.type}))};}));})()'),null,2));
}
if (mode === 'matching-history') {
  console.log(JSON.stringify(evaluate('(async()=>{const token=await window.Clerk.session.getToken(); const r=await fetch("http://localhost:3001/api/v1/practice-attempts?activityId=6abd3910598adb556f55f470&limit=20",{headers:{Authorization:"Bearer "+token}});return await r.json();})()'),null,2));
}
if (mode === 'after-dialog') {
  browser('wait','--fn','!document.querySelector("[role=dialog]")');
  record('Dialog return focus',evaluate('document.activeElement.textContent.trim()'));
}
if (mode === 'history-checks') {
  const before=evaluate('document.querySelectorAll("[role=dialog] a").length');
  browser('find','role','button','click','--name','Xem thêm lượt','--exact');
  browser('wait','--fn','document.querySelectorAll("[role=dialog] a").length > ' + before);
  record('History loads another page and retains attempts',evaluate('({count:document.querySelectorAll("[role=dialog] a").length,validLinks:[...document.querySelectorAll("[role=dialog] a")].every(a=>a.target==="_blank"&&a.href.includes("attemptId=")&&a.href.includes("lessonId="))})'));
  browser('press','Escape');
  browser('wait','--fn','!document.querySelector("[role=dialog]")');
  record('History Escape returns focus',evaluate('document.activeElement.textContent.includes("Lịch sử")'));
}
if (mode === 'motion-zoom') {
  browser('set','media','light','reduced-motion');
  record('Reduced-motion media enabled',evaluate('matchMedia("(prefers-reduced-motion: reduce)").matches'));
  record('CSS motion disabled',evaluate('(()=>{const e=document.createElement("span");e.className="animate-shake loading-spinner";document.body.append(e);const s=getComputedStyle(e);const result={animation:s.animationName,transition:s.transitionDuration};e.remove();return result;})()'));
  browser('set','viewport','1280','900');
  evaluate('document.documentElement.style.zoom="2"');
  record('200% CSS zoom, 1280px viewport',evaluate('({overflow:document.documentElement.scrollWidth>innerWidth,width:innerWidth,scroll:document.documentElement.scrollWidth})'));
  browser('screenshot','docs/validation/V1-ui-refresh-zoom-200.png');
  evaluate('document.documentElement.style.zoom=""');
}
if (mode === 'reader-checks') {
  const before=evaluate('document.querySelector("[lang=zh-Hans].reader-copy")?.textContent');
  browser('find','role','button','click','--name','Pinyin ✓','--exact');
  record('Reader hides pinyin without changing Hanzi',evaluate('!document.querySelector(".reader-copy[lang=zh-Latn]") && document.querySelector("[lang=zh-Hans].reader-copy")?.textContent === ' + JSON.stringify(before)));
  browser('find','role','button','click','--name','Pinyin ✕','--exact');
  browser('find','role','button','click','--name','Phát âm thanh','--exact');
  try {
    browser('wait','--fn','document.querySelector("audio")?.currentTime > 0');
    record('Audio playback uses real media time',evaluate('({playing:!document.querySelector("audio").paused,time:document.querySelector("audio").currentTime,duration:document.querySelector("audio").duration})'));
    browser('find','role','button','click','--name','Tạm dừng','--exact');
    record('Audio pauses',evaluate('document.querySelector("audio").paused'));
  } catch { record('Audio playback', 'Not verified: media did not start'); }
}
if (mode === 'locale-checks') {
  const before=evaluate('document.querySelector(".reader-copy")?.textContent');
  browser('set','viewport','1280','900');
  browser('find','role','button','click','--name','English','--exact');
  browser('wait','--fn','document.documentElement.lang==="en"');
  browser('wait','--fn','Boolean(document.querySelector(".reader-copy"))');
  record('Locale saves and keeps lesson content',evaluate('document.querySelector(".reader-copy")?.textContent===' + JSON.stringify(before)));
  browser('screenshot','docs/validation/V1-ui-refresh-reader-english-desktop.png');
  browser('find','role','button','click','--name','Tiếng Việt','--exact');
  browser('wait','--fn','document.documentElement.lang==="vi"');
  browser('wait','--fn','Boolean(document.querySelector(".reader-copy"))');
}
if (mode === 'guest-final') {
  evaluate('(async()=>{await window.Clerk.signOut();return true;})()');
  browser('open','http://localhost:3000/');
  browser('wait','--fn','window.Clerk?.loaded && !window.Clerk.user');
  browser('wait','--text','Mở bài học');
  browser('set','viewport','390','844');
  evaluate('window.scrollTo(0,0)');
  browser('screenshot','docs/validation/V1-ui-refresh-after-mobile.png');
  browser('set','viewport','1280','900');
  browser('screenshot','docs/validation/V1-ui-refresh-after-desktop.png');
  const vitals=JSON.parse(browser('vitals','--json'));
  writeFileSync('docs/validation/V1-ui-refresh-vitals-after.json',JSON.stringify(vitals.data,null,2));
  record('Guest purpose and CTA in initial viewport',evaluate('({ctaVisible:document.querySelector("a[href=\\\"#lessons\\\"]").getBoundingClientRect().bottom<innerHeight,lessonsTop:document.querySelector("#lessons").getBoundingClientRect().top})'));
}
if (mode === 'header-final') {
  browser('open','http://localhost:3000/');
  browser('wait','--text','Mở bài học');
  browser('set','viewport','1280','900');
  record('Desktop hides mobile menu',evaluate('[...document.querySelectorAll("button")].find(e=>e.getAttribute("aria-haspopup")==="dialog").getBoundingClientRect().width===0'));
  browser('set','viewport','390','844');
  record('Mobile shows menu',evaluate('[...document.querySelectorAll("button")].find(e=>e.getAttribute("aria-haspopup")==="dialog").getBoundingClientRect().height>=44'));
}
