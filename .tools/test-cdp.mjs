import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const userDataDir = mkdtempSync(join(tmpdir(), 'chrome-cdp-'));
const port = 9225;

console.log('Starting headless Chrome on port', port, '...');
const chrome = spawn(chromePath, [
  '--headless=new',
  `--remote-debugging-port=${port}`,
  `--user-data-dir=${userDataDir}`,
  '--disable-gpu',
  '--no-first-run',
  '--no-default-browser-check',
  'about:blank',
], { stdio: 'ignore' });

// Wait for CDP endpoint
let wsUrl = '';
for (let i = 0; i < 20; i++) {
  await new Promise(r => setTimeout(r, 300));
  try {
    const res = await fetch(`http://127.0.0.1:${port}/json/version`);
    const json = await res.json();
    wsUrl = json.webSocketDebuggerUrl;
    if (wsUrl) break;
  } catch {}
}

if (!wsUrl) {
  chrome.kill();
  rmSync(userDataDir, { recursive: true, force: true });
  throw new Error('Chrome CDP failed to start');
}

console.log('Connected to CDP at', wsUrl);
const ws = new WebSocket(wsUrl);
await new Promise((res, rej) => {
  ws.onopen = res;
  ws.onerror = rej;
});

let msgId = 1;
const pending = new Map();
ws.onmessage = (event) => {
  const data = JSON.parse(event.data);
  if (data.id && pending.has(data.id)) {
    const { resolve, reject } = pending.get(data.id);
    pending.delete(data.id);
    if (data.error) reject(new Error(data.error.message));
    else resolve(data.result);
  }
};

function send(method, params = {}) {
  const id = msgId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

// Create new page target
const { targetId } = await send('Target.createTarget', { url: 'http://localhost:3000/' });
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });

function pageSend(method, params = {}) {
  const id = msgId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, sessionId, method, params }));
  });
}

await pageSend('Page.enable');
await pageSend('Runtime.enable');

// Wait for page to load
await new Promise(r => setTimeout(r, 2000));

const titleEval = await pageSend('Runtime.evaluate', { expression: 'document.title' });
console.log('Title:', titleEval.result?.value);

const shot = await pageSend('Page.captureScreenshot', { format: 'png' });
writeFileSync('docs/validation/P2-02-test-screenshot.png', Buffer.from(shot.data, 'base64'));
console.log('Screenshot saved to docs/validation/P2-02-test-screenshot.png!');

ws.close();
chrome.kill();
try { rmSync(userDataDir, { recursive: true, force: true }); } catch {}
console.log('Test CDP passed cleanly!');
