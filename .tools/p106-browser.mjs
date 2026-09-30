import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { writeFileSync } from 'node:fs';
const exe = resolve('.tools/browser/node_modules/agent-browser/bin/agent-browser-win32-x64.exe');
export function browser(...args) {
  const r = spawnSync(exe, ['--session', 'p106', ...args], {encoding:'utf8', windowsHide:true, timeout:60000});
  if(r.status !== 0) throw new Error(r.stderr || r.stdout);
  return r.stdout.trim();
}
export function evaluate(code) {
  const r = spawnSync(exe, ['--session','p106','--json','eval','--stdin'], { input:code, encoding:'utf8',windowsHide:true,timeout:60000});
  if(r.status !== 0) throw new Error(r.stderr || r.stdout);
  const result = JSON.parse(r.stdout);
  if (!result.success) throw new Error(JSON.stringify(result));
  return result.data.result;
}
const mode = process.argv[2];
if(mode === 'inspect') {
  console.log(JSON.stringify(evaluate(`({clerk:!!window.Clerk?.loaded, lang:document.documentElement.lang, images:[...document.images].map(i=>({src:i.getAttribute('src'),ok:i.complete&&i.naturalWidth>0,width:i.width,height:i.height})), width:innerWidth,scroll:document.documentElement.scrollWidth})`),null,2));
}
if(mode === 'guest') {
  const evidence = [];
  function check(name, code) { const result=evaluate(code); if(!result) throw new Error(name); evidence.push({name,pass:true}); }
  browser('open','http://localhost:3000/');
  browser('wait','--fn', 'window.Clerk?.loaded');
  browser('find','role','button','click','--name','English');
  browser('reload');
  browser('wait','--fn', 'window.Clerk?.loaded');
  check('Guest locale persists on reload', `document.documentElement.lang === 'en' && document.body.innerText.includes('Welcome to KaZhen!')`);
  browser('find','role','button','click','--name','Vocabulary');
  browser('find','role','button','click','--name','Tiếng Việt');
  check('Switching UI locale preserves selected skill and Hanzi/pinyin', `document.querySelector('[aria-label="Kỹ năng"] [aria-pressed="true"]').innerText==='Từ vựng' && document.body.innerText.includes('你好！') && document.body.innerText.includes('Nǐ hǎo!')`);
  for(const width of [1280,768,390,320]) {
    browser('set','viewport',String(width),'900');
    check(`No horizontal overflow at ${width}px`, `document.documentElement.scrollWidth===innerWidth`);
    check(`Visible controls >=44px high at ${width}px`, `[...document.querySelectorAll('button,a')].filter(e=>e.getBoundingClientRect().width&&e.getBoundingClientRect().height&&getComputedStyle(e).position!=='fixed').every(e=>e.getBoundingClientRect().height>=44)`);
  }
  browser('set','viewport','390','844');
  browser('find','role','button','click','--name','Menu+');
  check('Mobile navigation expands', `document.getElementById('main-nav').getBoundingClientRect().height>0`);
  browser('find','role','button','click','--name','Menu−');
  browser('screenshot','docs/validation/P1-06-mobile.png','--full');
  browser('set','viewport','1280','1000');
  browser('reload'); browser('wait','--fn','window.Clerk?.loaded');
  browser('press','Tab');
  check('Keyboard skip link receives focus', `document.activeElement.classList.contains('skip-link')`);
  browser('press','Enter');
  check('Skip link moves focus to content', `document.activeElement.id==='main-content'`);
  check('All images loaded', `[...document.images].every(i=>i.complete&&i.naturalWidth>0)`);
  browser('screenshot','docs/validation/P1-06-desktop.png','--full');
  browser('open','http://localhost:3000/teacher'); browser('wait','--fn','window.Clerk?.loaded');
  check('Guest teacher route shows access requirement', `document.body.innerText.includes('Cần tài khoản được cấp quyền giáo viên')`);
  writeFileSync('docs/validation/P1-06-browser-evidence.json',JSON.stringify({scope:'Chromium guest browser; responsive viewports, not physical phones',checks:evidence},null,2));
  console.log(JSON.stringify(evidence,null,2));
}
