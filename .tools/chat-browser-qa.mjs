import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const project = resolve("apps/web");
const require = createRequire(join(project, "package.json"));
const { webpack } = require("next/dist/compiled/webpack/webpack.js");
const chrome = process.env.KAZHEN_TEST_CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
assert(existsSync(chrome), "Point KAZHEN_TEST_CHROME at an installed Chromium executable.");
mkdirSync("tmp", { recursive: true });
const work = await mkdtemp(join(resolve("tmp"), "chat-browser-"));
const component = join(project, "app/ui/workspace-chat.tsx");
const file = name => join(work, name);
const mock = {
  "clerk.js": `import {useSyncExternalStore} from 'react';
    const makeSession=id=>({id,getToken:async()=>id});
    let session=makeSession('fixture');
    const listeners=new Set();
    window.setChatQaSession=id=>{session=id?makeSession(id):null;listeners.forEach(notify=>notify());};
    const subscribe=notify=>{listeners.add(notify);return()=>listeners.delete(notify);};
    export const useSession=()=>({session:useSyncExternalStore(subscribe,()=>session),isLoaded:true});
    export const useAuth=()=>({getToken:async()=>session?.id,userId:session?.id,isLoaded:true});`,
  "routing.js": "const params=new URLSearchParams(location.search); export const usePathname=()=>params.has('practice')?'/practice':'/'; export const useSearchParams=()=>params;",
  "ui.js": "import {useState} from 'react';const t=(vi)=>vi;const profile={role:'student'};export const useUi=()=>{const[entitlement,updateTutorCredits]=useState(null);return{t,locale:'vi',profile,entitlement,updateTutorCredits};};",
  "image.js": "import React from 'react'; export default function Image({unoptimized,...props}) { return React.createElement('img',props); }",
  "link.js": "import React from 'react'; export default function Link(props) { return React.createElement('a',props); }",
  "entry.js": `import React from 'react'; import {createRoot} from 'react-dom/client'; import {WorkspaceChat} from ${JSON.stringify(component.replaceAll("\\", "/"))}; createRoot(document.getElementById('root')).render(React.createElement(WorkspaceChat));`,
  "typescript.cjs": `const ts=require(${JSON.stringify(require.resolve("typescript"))}); module.exports=(source)=>ts.transpileModule(source,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;`,
  "index.html": '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/css"><style>*{box-sizing:border-box}body{margin:0;font-family:system-ui;color:#282222;background:#fff8ef}button,textarea{border:0;font:inherit}button{cursor:pointer}p,h2,ul{margin:0}#root{position:fixed;bottom:24px;right:16px;--color-ink:#282222;--color-ink-muted:#5b514e}</style><div id="root"></div><script src="/bundle.js"></script>',
};
await Promise.all(Object.entries(mock).map(([name, content]) => writeFile(file(name), content)));
const state = { history: [], submissions: 0, phase: "THINKING", failure: false, expired: false };
const entitlement = { paid: false, trialGranted: true, remaining: 5, upgrade: null, plan: { id: "free", expiresAt: null },
  credits: { available: 5, granted: 5, used: 0, reserved: 0, frozen: 0, bonus: 0, total: 5, remaining: 5, resetsAt: null } };
const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  const json = (code, value, headers = {}) => {
    res.writeHead(code, { "Content-Type": "application/json", ...headers });
    res.end(JSON.stringify(value));
  };
  if (url.pathname.startsWith("/chat") && state.expired && req.headers.authorization === "Bearer fixture") {
    return json(401, { error: { code: "SESSION_EXPIRED", message: "Session expired" } });
  }
  if (url.pathname === "/chat") return json(200, { data: { role: "student",
    history: req.headers.authorization === "Bearer fixture-two" ? [] : state.history, entitlement, retentionDays: 7 } });
  if (url.pathname === "/chat/requests" && req.method === "POST") {
    const bytes = [];
    for await (const chunk of req) bytes.push(chunk);
    const input = JSON.parse(Buffer.concat(bytes).toString());
    state.submissions++;
    await delay(160);
    if (state.failure) return json(429, { error: { code: "CHAT_RATE_LIMITED", message: "Chờ lượt gửi" } }, { "Retry-After": "1" });
    const request = { id: input.requestId, input, state: state.phase, createdAt: new Date().toISOString() };
    state.history = [...state.history, request];
    return json(202, { data: { request } });
  }
  if (url.pathname.startsWith("/chat/requests/")) {
    const id = url.pathname.split("/")[3];
    if (url.pathname.endsWith("/feedback") && req.method === "PUT") {
      const body = [];
      for await (const chunk of req) body.push(chunk);
      const { reason } = JSON.parse(Buffer.concat(body).toString());
      state.history = state.history.map(item => item.id === id ? { ...item, feedback: reason } : item);
      res.writeHead(204); res.end(); return;
    }
    if (req.method === "DELETE") {
      state.history = state.history.map(item => item.id === id ? { ...item, state: "CANCELLED" } : item);
      res.writeHead(204); res.end(); return;
    }
    const result = () => ({ request: state.history.find(item => item.id === id), entitlement });
    if (url.pathname.endsWith("/events")) {
      res.writeHead(200, { "Content-Type": "application/x-ndjson" });
      res.write(JSON.stringify(result()) + "\n");
      const timer = setInterval(() => {
        if (!["COMPLETED", "FAILED", "CANCELLED"].includes(result().request?.state)) return;
        res.end(JSON.stringify(result()) + "\n");
        clearInterval(timer);
      }, 100);
      res.once("close", () => clearInterval(timer));
      return;
    }
    return json(200, { data: result() });
  }
  const path = url.pathname === "/" ? file("index.html") : url.pathname === "/bundle.js" ? file("bundle.js")
    : url.pathname === "/css" ? join(project, "app/ui/workspace-chat.css")
      : /^\/images\/chat\/bot-0[12]\.webp$/.test(url.pathname) ? join(project, "public", url.pathname) : null;
  if (!path) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "Content-Type": { "/": "text/html", "/bundle.js": "text/javascript", "/css": "text/css" }[url.pathname] ?? "image/webp" });
  res.end(await readFile(path));
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;
let browser;
let ws;
try {
  await new Promise((resolve, reject) => webpack({
    mode: "development", devtool: false, entry: file("entry.js"), output: { path: work, filename: "bundle.js" },
    module: { rules: [{ test: /\.tsx?$/, use: file("typescript.cjs") }, { test: /\.css$/, type: "asset/source" }] },
    resolve: { extensions: [".tsx", ".ts", ".js"], modules: [join(project, "node_modules"), "node_modules"], alias: {
      "@clerk/nextjs$": file("clerk.js"), "next/navigation$": file("routing.js"), "../ui-provider$": file("ui.js"),
      "next/image$": file("image.js"), "next/link$": file("link.js"),
    } },
    plugins: [new webpack.DefinePlugin({ "process.env.NEXT_PUBLIC_API_BASE_URL": JSON.stringify(base) })],
  }, (err, stats) => err || stats.hasErrors() ? reject(err || new Error(stats.toString({ all: false, errors: true }))) : resolve()));
  browser = spawn(chrome, ["--headless=new", "--disable-gpu", "--remote-debugging-port=0", "--no-first-run",
    "--disable-background-networking", "--user-data-dir=" + file("chrome-profile"), "about:blank"], { stdio: "ignore", windowsHide: true });
  async function waitFor(fn) {
    for (let i = 0; i < 120; i++) {
      const result = await fn();
      if (result) return result;
      await delay(80);
    }
    throw new Error("Browser condition timed out.");
  }
  const port = await waitFor(() => readFile(file("chrome-profile/DevToolsActivePort"), "utf8").then(data => data.split("\n")[0]).catch(() => false));
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  ws = new WebSocket(targets.find(tab => tab.type === "page").webSocketDebuggerUrl);
  await new Promise(resolve => ws.addEventListener("open", resolve, { once: true }));
  let sequence = 0;
  const pending = new Map();
  ws.addEventListener("message", message => {
    const event = JSON.parse(message.data);
    if (event.id && pending.has(event.id)) { pending.get(event.id)(event); pending.delete(event.id); }
  });
  function cdp(method, params = {}) {
    return new Promise(resolve => {
      const id = ++sequence;
      pending.set(id, resolve);
      ws.send(JSON.stringify({ id, method, params }));
    }).then(event => {
      if (event.error || event.result.exceptionDetails) throw new Error(JSON.stringify(event.error ?? event.result.exceptionDetails));
      return event.result;
    });
  }
  const js = expression => cdp("Runtime.evaluate", { expression, returnByValue: true }).then(result => result.result.value);
  const open = "document.querySelector('.chat-launcher')";
  const textarea = "document.querySelector('.chat-composer textarea')";
  const send = "document.querySelector('.chat-send')";
  const dispatch = (expression, props = {}) => `${expression}.dispatchEvent(new KeyboardEvent('keydown',${JSON.stringify({ key: "Enter", bubbles: true, cancelable: true, ...props })}))`;
  async function type(text) {
    await js(`${textarea}.focus();`);
    await cdp("Input.insertText", { text });
  }
  await cdp("Page.navigate", { url: base });
  await waitFor(() => js(`!!${open}`));
  await js(`${open}.click()`);
  await waitFor(() => js("document.querySelectorAll('.chat-suggestions button').length===4"));
  await waitFor(() => js("document.querySelector('.chat-energy [role=progressbar]')?.getAttribute('aria-valuenow') === '100'"));
  assert.match(await js("document.querySelector('.chat-energy [role=progressbar]').getAttribute('aria-valuetext')"), /5\/5 lượt/);
  for (const width of [1280, 390, 320]) {
    await cdp("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
    assert(await js("(()=>{const r=document.querySelector('.chat-panel').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0})()"));
    if (process.env.KAZHEN_CHAT_QA_CAPTURE === "1") {
      const { data } = await cdp("Page.captureScreenshot", { format: "png" });
      await writeFile(file(`chat-${width}.png`), Buffer.from(data, "base64"));
    }
  }
  console.log("PASS viewport 1280/390/320");
  await type("Giải thích 你好");
  await js(dispatch(textarea, { repeat: true }) + ";" + dispatch(textarea, { isComposing: true }));
  await delay(200);
  assert.equal(state.submissions, 0);
  assert.equal(await js(dispatch(textarea, { shiftKey: true })), true);
  console.log("PASS IME, repeated Enter and Shift+Enter");
  await js(`for(let i=0;i<20;i++){ ${dispatch(textarea)}; } ${send}.click(); document.querySelector('.chat-suggestions button')?.click();`);
  await waitFor(() => js("document.querySelector('.chat-status')?.textContent?.includes('đang tìm')"));
  assert.equal(state.submissions, 1);
  await type("Bản nháp mới");
  await js(dispatch(textarea));
  assert.equal(await js(`${textarea}.value`), "Bản nháp mới");
  assert.equal(state.submissions, 1);
  await js(`${open}.click(); ${open}.click()`);
  await waitFor(() => js("document.querySelector('.chat-status')?.textContent?.includes('đang tìm')"));
  assert.equal(state.submissions, 1);
  const richReply = "Đây là câu trả lời QA.\n\n1. **早上好** (zǎoshang hǎo)\n2. **您早！** (Nín zǎo!)\n\n<img src=x onerror=alert(1)>\n[jump](javascript:alert(1))";
  state.history = state.history.map(item => ({ ...item, state: "COMPLETED", reply: { text: richReply, generated: true } }));
  await waitFor(() => js("document.querySelector('.chat-bot-message')?.textContent?.includes('câu trả lời QA')"));
  assert.equal(await js(`${textarea}.value`), "Bản nháp mới");
  assert.equal(await js("document.querySelectorAll('.chat-bot-message').length"), 1);
  console.log("PASS single submit, draft retention, close/reopen and streamed result");
  assert.equal(await js("document.querySelectorAll('.chat-markdown ol li strong').length"), 2);
  assert(await js("!document.querySelector('.chat-markdown img, .chat-markdown a, .chat-markdown script')"));
  for (const width of [1280, 390, 320]) {
    await cdp("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
    assert(await js("(()=>{const element=document.querySelector('.chat-markdown');return element.scrollWidth<=element.clientWidth+1&&element.textContent.includes('Nín zǎo')})()"));
  }
  console.log("PASS limited Markdown, Pinyin, XSS escaping and narrow-screen wrapping");
  await js("const select=document.querySelector('.chat-bot-message select'); select.value='incorrect'; select.dispatchEvent(new Event('change',{bubbles:true}));");
  await waitFor(() => state.history[0].feedback === "incorrect");
  await waitFor(() => js("document.querySelector('.chat-bot-message select')?.value==='incorrect'"));
  console.log("PASS report reasons are sent and reflected in the reply");
  state.failure = true;
  await js(`${send}.click()`);
  await waitFor(() => js("document.querySelector('.chat-notice')?.textContent?.includes('Chờ lượt gửi')"));
  assert(await js(`${send}.disabled`));
  await waitFor(() => js(`!${send}.disabled`));
  console.log("PASS cooldown and restored composer");
  state.failure = false;
  await js(`${send}.click()`);
  await waitFor(() => js("document.querySelector('.chat-status')?.textContent?.includes('đang tìm')"));
  assert.equal(state.submissions, 3);
  await cdp("Page.reload");
  await waitFor(() => js(`!!${open}&&!document.querySelector('.chat-panel')`));
  await js(`${open}.click()`);
  await waitFor(() => js("document.querySelector('.chat-status')?.textContent?.includes('đang tìm')"));
  assert.equal(state.submissions, 3);
  await js(`${send}.click()`);
  await waitFor(() => js("document.querySelector('.chat-exchange:last-of-type')?.textContent?.includes('Đã dừng yêu cầu.')"));
  console.log("PASS refresh recovers the request and Stop is usable");
  await js(dispatch(textarea, { key: "Escape" }));
  assert(await js(`!document.querySelector('.chat-panel') && document.activeElement===${open}`));
  console.log("PASS Escape restores launcher focus");
  const lessonId = "123456abcdef123456abcdef";
  const attemptId = "fedcba654321fedcba654321";
  await cdp("Page.navigate", { url: `${base}/?practice=1&lessonId=${lessonId}` });
  await waitFor(() => js(`!!${open}`));
  await js(`${open}.click()`);
  const hintButton = "[...document.querySelectorAll('.chat-panel-footer button')].find(button=>button.textContent==='Gợi ý câu này')";
  await waitFor(() => js(`!!(${hintButton}) && !(${hintButton}).disabled`));
  await js(`const frame = document.createElement('div'); frame.dataset.tutorAttempt='${attemptId}'; frame.dataset.tutorUnit='unit-before'; document.body.append(frame); frame.dataset.tutorUnit='unit-current'; (${hintButton}).click()`);
  await waitFor(() => state.history.at(-1)?.input.context.unitId === "unit-current");
  const practiceContext = state.history.at(-1).input.context;
  assert.match(practiceContext.tabId, /^[0-9a-f-]{36}$/);
  assert.deepEqual(practiceContext, { page: "practice", lessonId, attemptId, unitId: "unit-current", tabId: practiceContext.tabId });
  assert.equal(practiceContext.tabId, state.history[0].input.context.tabId);
  console.log("PASS hint uses the current question and attempt even without an attempt ID in the URL");
  await waitFor(() => js("[...document.querySelectorAll('.chat-status')].some(item=>item.textContent.includes('đang tìm'))"));
  await type("Bản nháp riêng của phiên trước");
  state.expired = true;
  await js(`${open}.click(); ${open}.click()`);
  await waitFor(() => js("document.querySelector('.chat-notice')?.textContent?.includes('Phiên đã hết hạn')"));
  assert(await js(`!document.querySelector('.chat-exchange') && document.querySelector('a[href="/sign-in"]') && !${textarea}`));
  await js("window.setChatQaSession(null)");
  await waitFor(() => js("!document.querySelector('.chat-panel')"));
  await js("window.setChatQaSession('fixture-two')");
  await js(`${open}.click()`);
  await waitFor(() => js("document.querySelectorAll('.chat-suggestions button').length===4"));
  assert(await js(`!document.querySelector('.chat-exchange') && !${textarea}.value`));
  console.log("PASS expired session, sign-out and second session show no old transcript or draft");
} finally {
  ws?.close();
  browser?.kill();
  server.closeAllConnections();
  server.close();
}
