import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';

const delay = ms => new Promise(r => setTimeout(r, ms));
export async function startBrowser() {
  const profile = mkdtempSync(join(tmpdir(), 'kazhen-v2p204-'));
  const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--remote-debugging-port=9234', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: 'ignore', windowsHide: true });
  let ws;
  const removeProfile = async () => {
    chrome.kill();
    await delay(2000);
    const resolvedProfile = resolve(profile);
    assert.ok(resolvedProfile.startsWith(resolve(tmpdir()) + sep) && resolvedProfile.includes('kazhen-v2p204-'));
    try { rmSync(resolvedProfile, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }); return { profileRemoved: true }; }
    catch { return { profileRemoved: false, profile: resolvedProfile }; }
  };
  try {
  let version;
  for (let i = 0; i < 80; i++) {
    try { version = await (await fetch('http://127.0.0.1:9234/json/version')).json(); break; } catch { await delay(250); }
  }
  assert.ok(version?.webSocketDebuggerUrl, 'Chrome CDP unavailable');
  ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0;
  const pending = new Map();
  ws.onmessage = event => {
    const msg = JSON.parse(event.data);
    if (!pending.has(msg.id)) return;
    const { r, j, timer } = pending.get(msg.id);
    pending.delete(msg.id); clearTimeout(timer);
    if (msg.error) j(new Error(msg.error.message)); else r(msg.result);
  };
  const send = (method, params = {}, sessionId) => new Promise((r, j) => {
    const key = ++id;
    const timer = setTimeout(() => { pending.delete(key); j(new Error(`CDP timeout: ${method}`)); }, 30000);
    pending.set(key, { r, j, timer });
    ws.send(JSON.stringify({ id: key, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
  const page = async () => {
    const { browserContextId } = await send('Target.createBrowserContext');
    const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const command = (method, params) => send(method, params, sessionId);
    await command('Page.enable'); await command('Runtime.enable');
    await command('Emulation.setDeviceMetricsOverride', { width: 1280, height: 1000, deviceScaleFactor: 1, mobile: false });
    const evaluate = async expression => {
      const result = await command('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || 'Browser evaluation failed');
      return result.result?.value;
    };
    const wait = async (expression, description = expression) => {
      for (let i = 0; i < 100; i++) { if (await evaluate(`Boolean(${expression})`)) return; await delay(300); }
      throw new Error(`Browser condition timed out: ${description}`);
    };
    const goto = async path => { await command('Page.navigate', { url: `http://localhost:3000${path}` }); await wait('window.Clerk?.loaded', 'Clerk ready'); };
    const click = async (text, exact = false) => {
      const expression = `(()=>{const e=[...document.querySelectorAll('button,a')].find(e=>e.getBoundingClientRect().width && !e.disabled && ${exact ? 'e.textContent.trim()===' : 'e.textContent.includes('}${JSON.stringify(text)}${exact ? '' : ')'}); if(!e)return false; e.scrollIntoView({block:'center'}); e.click(); return true;})()`;
      assert.equal(await evaluate(expression), true, `Clickable control: ${text}`);
      await delay(250);
    };
    const fill = async (selector, value) => {
      await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)throw Error('Input missing');e.scrollIntoView({block:'center'});const proto=e.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
      await delay(150);
    };
    const shot = async name => { const result = await command('Page.captureScreenshot', { format: 'png' }); writeFileSync(resolve(`docs/validation/V2-P2-04-${name}.png`), Buffer.from(result.data, 'base64')); };
    return { command, evaluate, wait, goto, click, fill, shot };
  };
  return { page, version: version.Browser, async close() {
    try { await send('Browser.close'); } catch {}
    ws.close();
    return removeProfile();
  } };
  } catch (error) {
    ws?.close();
    const cleanup = await removeProfile();
    if (!cleanup.profileRemoved) error.message += `; owned browser profile cleanup pending: ${cleanup.profile}`;
    throw error;
  }
}
