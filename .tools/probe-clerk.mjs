import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const userDataDir = mkdtempSync(join(tmpdir(), 'chrome-probe-'));
const chrome = spawn(chromePath, ['--headless=new', '--remote-debugging-port=9227', '--user-data-dir=' + userDataDir, 'about:blank'], { stdio: 'ignore' });
await new Promise(r => setTimeout(r, 1200));
const res = await fetch('http://127.0.0.1:9227/json/version');
const { webSocketDebuggerUrl } = await res.json();
const ws = new WebSocket(webSocketDebuggerUrl);
await new Promise(r => ws.onopen = r);

let id = 1;
const req = (method, params = {}, sessionId) => new Promise((resolve) => {
  const i = id++;
  const handler = (e) => {
    const d = JSON.parse(e.data);
    if (d.id === i) { ws.removeEventListener('message', handler); resolve(d.result); }
  };
  ws.addEventListener('message', handler);
  ws.send(JSON.stringify({ id: i, sessionId, method, params }));
});

const { targetId } = await req('Target.createTarget', { url: 'http://localhost:3000/' });
const { sessionId } = await req('Target.attachToTarget', { targetId, flatten: true });
await req('Page.enable', {}, sessionId);
await req('Runtime.enable', {}, sessionId);

for (let s = 1; s <= 8; s++) {
  await new Promise(r => setTimeout(r, 1000));
  const val = await req('Runtime.evaluate', {
    expression: '({ clerkExists: !!window.Clerk, clerkLoaded: window.Clerk?.loaded, title: document.title, classesGuest: !!document.getElementById("classes-guest"), bodySnippet: document.body.innerText.slice(0, 100) })',
    returnByValue: true
  }, sessionId);
  console.log('Second', s, ':', val.result?.value);
}

ws.close();
chrome.kill();
try { rmSync(userDataDir, { recursive: true, force: true }); } catch {}
