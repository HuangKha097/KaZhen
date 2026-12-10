// Actual React components and production CSS, with explicit local auth/API fixtures.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
const project = resolve("apps/web");
const require = createRequire(join(project, "package.json"));
const { webpack } = require("next/dist/compiled/webpack/webpack.js");
await mkdir(".archify/refund-qa", { recursive: true });
const work = await mkdtemp(resolve(".archify/refund-qa/run-"));
const file = name => join(work, name);
const modulePath = name => JSON.stringify(join(project, name).replaceAll("\\", "/"));
const id = "507f1f77bcf86cd799439011";
const order = { id, paymentCode: "KZREFUNDQA", status: "PAID", provider: "sepay", environment: "sandbox", planName: "Student Plus", planId: "student_plus",
  billingInterval: "MONTHLY", durationMonths: 1, currency: "VND", finalAmountVnd: 89000, originalAmountVnd: 89000, referencePriceVnd: 89000,
  standardPriceVnd: 89000, discountAmountVnd: 0, welcomeOfferApplied: false, paidAt: "2026-12-09T10:00:00Z", createdAt: "2026-12-09T09:55:00Z", expiresAt: "2026-12-09T10:10:00Z", bankTransfer: null };
const payment = { orderId: id, paymentCode: order.paymentCode, planName: order.planName, planId: order.planId, billingInterval: "MONTHLY",
  amountVnd: 89000, originalAmountVnd: 89000, discountAmountVnd: 0, paidAt: order.paidAt, type: "PURCHASE", start: order.paidAt, end: "2027-01-09T10:00:00Z" };
const snapshot = { timestamp: "2026-12-10T01:00:00Z", reviewToken: "a".repeat(64), payment,
  subscription: { expiresAt: payment.end, projectedEnd: null, periods: [{ orderId: id, start: payment.start, end: payment.end, holdId: id }] },
  credit: { cycle: "2026-12", limit: 100, paidUsed: 37, paidRemaining: 63, available: 7, bonus: 4, trialGranted: 5, trialUsed: 2, pending: 0, paidCreditFrozen: true, frozen: 63, transactionPaidUsed: null, historicalPaidUsed: null },
  ai: { retained: [{ _id: "COMPLETED", count: 7, generated: 7 }] }, premium: { activeClasses: null }, completeness: { message: "Không đủ dữ liệu đối soát usage theo giao dịch." } };
const state = { submissions: 0, failure: false, status: "", frozen: false, adminStatus: "PENDING", mutations: 0 };
const pdfBalance = { enabled: true, configured: true, granted: 100000, used: 6000, reserved: 1000, adjusted: 0, frozenAmount: 0, available: 93000, period: "2026-12", resetsAt: "2027-01-01T00:00:00Z" };
const tutorBalance = { paid: true, credits: { granted: 100, used: 37, available: 63, reserved: 0, frozen: 0, bonus: 0, resetsAt: pdfBalance.resetsAt } };
const creditRow = { _id: "ledger_fixture", ownerId: "fixture_user", accountId: "fixture_user:2026-12:teacher_pro", kind: "COMMIT", at: order.paidAt, amount: 6000, balance: 93000 };
const row = () => ({ id, orderId: id, status: state.adminStatus, amountVnd: 89000, reason: "TECHNICAL", createdAt: order.paidAt, revision: 1,
  planId: "student_plus", userId: "fixture_user", userName: "Nguyễn Hoàng Minh", paymentCode: order.paymentCode, paymentType: "PURCHASE" });
const detail = () => ({ ...row(), user: { displayName: "Nguyễn Hoàng Minh" }, initialSnapshot: snapshot, live: snapshot,
  changedSinceRequest: false, timeline: [{ at: order.paidAt, actorId: "fixture_user", status: "PENDING" }] });
const css = (await readdir(join(project, ".next/static/chunks"))).filter(f => f.endsWith(".css"));
const mocks = {
  "clerk.js": "const getToken=async()=> 'fixture';const auth={getToken,userId:'fixture_user',isLoaded:true,isSignedIn:true};export const useAuth=()=>auth;",
  "ui.js": `const t=(vi,en)=>vi;const ui={t,locale:'vi',entitlement:${JSON.stringify(tutorBalance)},pdfCredits:${JSON.stringify(pdfBalance)},refreshCredits:()=>{window.accountRefreshes=(window.accountRefreshes||0)+1;}};export const useUi=()=>ui;`,
  "routing.js": `const params=new URLSearchParams(location.search);const router={replace:()=>{},push:()=>{}};export const useParams=()=>({orderId:'${id}'});export const useSearchParams=()=>params;export const useRouter=()=>router;`,
  "link.js": "import React from 'react';export default function Link(p){return React.createElement('a',p)}",
  "image.js": "import React from 'react';export default function Image({unoptimized,priority,fill,...p}){return React.createElement('img',p)}",
  "typescript.cjs": `const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=s=>ts.transpileModule(s,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;`,
  "entry.js": `import React,{useState} from 'react';import{createRoot}from'react-dom/client';import Checkout from ${modulePath("app/upgrade-plans/checkout/[orderId]/page.tsx")};import{RefundsSection}from ${modulePath("app/admin/components/refunds-section.tsx")};import{MutationDialog}from ${modulePath("app/admin/components/admin-modals.tsx")};import{CreditMonitor}from ${modulePath("app/admin/components/credit-monitor.tsx")};import{CreditBalances}from ${modulePath("app/ui/credit-balances.tsx")};import{PdfCreditSummary}from ${modulePath("app/_pdf-review/review-upload-fields.tsx")};import{requestApiData}from ${modulePath("app/api-response.ts")};
    const getToken=async()=> 'fixture'; const view=new URLSearchParams(location.search).get('view'); const balance=${JSON.stringify(pdfBalance)};
    function App(){const[mutation,setMutation]=useState(null);const[approved,approve]=useState(false);
      if(view==='balances')return React.createElement('main',{style:{padding:12}},React.createElement(CreditBalances,{history:true}),React.createElement(PdfCreditSummary,{balance,estimate:{enabled:true,totalPages:3,reusedDocuments:1,estimate:{minimum:0,maximum:18000}},approved,onApprove:approve}));
      if(view==='monitor')return React.createElement('main',{className:'admin-console-root',style:{padding:12}},React.createElement(CreditMonitor,{locale:'vi',getToken}));
      return view==='admin'?React.createElement('main',{className:'admin-console-root',style:{padding:24}},React.createElement(RefundsSection,{locale:'vi',getToken,mutate:(path,method,body)=>requestApiData(getToken,path,{method,body:JSON.stringify(body)}),openMutation:setMutation,onError:()=>{},onToast:()=>{},hasPerm:()=>true}),React.createElement(MutationDialog,{request:mutation,onClose:()=>setMutation(null),locale:'vi'})):React.createElement(Checkout)}createRoot(document.getElementById('root')).render(React.createElement(App));`,
};
await Promise.all(Object.entries(mocks).map(([name, body]) => writeFile(file(name), body)));
const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  const json = (code, data) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify(data)); };
  if (url.pathname === `/billing/orders/${id}`) return json(200, { data: { order } });
  if (url.pathname === `/billing/orders/${id}/refunds`) {
    if (req.method === "POST") {
      state.submissions++; await delay(200);
      if (state.failure) return json(503, { error: { code: "UNAVAILABLE" } });
      state.status = "PENDING";
      return json(201, { data: { ...row(), status: "PENDING" } });
    }
    return json(200, { data: { eligible: !state.status || state.status === "REJECTED", payment, reason: state.status ? "REFUND_ACTIVE" : null,
      refunds: state.status ? [{ ...row(), status: state.status, adminNote: state.status === "REJECTED" ? "Đã kiểm tra và khôi phục quyền sử dụng hợp lệ" : null }] : [], paidCreditFrozen: state.frozen } });
  }
  if (url.pathname === "/admin/payments/refunds/overview") return json(200, { data: { total: 1, refundedAmountVnd: state.adminStatus === "REFUNDED" ? 89000 : 0, statuses: [{ _id: state.adminStatus, count: 1 }] } });
  if (url.pathname === "/admin/payments/refunds") return json(200, { data: [row()], meta: { page: 1, limit: 20, total: 1, totalPages: 1 } });
  if (url.pathname === `/admin/payments/refunds/${id}`) return json(200, { data: detail() });
  if (url.pathname === `/admin/payments/refunds/${id}/review`) {
    const chunks = []; for await (const chunk of req) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks)); state.mutations++;
    state.adminStatus = body.action === "APPROVE" ? "APPROVED" : body.action === "REJECT" ? "REJECTED" : "REFUNDED";
    return json(201, { data: row() });
  }
  if (url.pathname === "/pdf-review/credit-history") return json(200, { data: { items: [creditRow], total: 1 } });
  if (url.pathname === "/admin/ai/hybrid/ledger") return json(200, { data: { items: [creditRow], total: 1 } });
  if (url.pathname === "/admin/ai/hybrid/overview") return json(200, { data: { credits: [], states: [], quality: [], tutorUsage: [], providerCost: null,
    reconciliation: { accounts: 1, mismatches: 0 }, tutorCredits: { period: "2026-12", plans: [] }, tutorPlanCatalog: { trial: 5, teacher_pro: { limit: 100 }, student_plus: { limit: 100 } },
    limits: { free: { maxFiles: 2, maxPages: 50, monthlyAllowance: 100000 }, teacher_pro: { maxFiles: 4, maxPages: 150, monthlyAllowance: 1000000 } } } });
  const cssMatch = url.pathname.match(/^\/css\/(\d+)$/);
  let path = url.pathname === "/bundle.js" ? file("bundle.js") : cssMatch ? join(project, ".next/static/chunks", css[Number(cssMatch[1])]) : null;
  if (url.pathname === "/") {
    res.writeHead(200, { "Content-Type": "text/html" });
    return res.end(`<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${css.map((_,i) => `<link rel="stylesheet" href="/css/${i}">`).join("")}<style>body{margin:0;font-family:Arial,sans-serif}*{box-sizing:border-box}</style><div id="root"></div><script src="/bundle.js"></script></html>`);
  }
  if (url.pathname.startsWith("/images/") && !url.pathname.includes("..")) path = join(project, "public", url.pathname);
  if (!path) { res.writeHead(404); return res.end(); }
  try { res.writeHead(200, { "Content-Type": cssMatch ? "text/css" : url.pathname.endsWith(".js") ? "text/javascript" : "image/png" }); res.end(await readFile(path)); }
  catch { res.end(); }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;
let browser, ws;
try {
  await new Promise((ok, fail) => webpack({ mode: "development", devtool: false, entry: file("entry.js"), output: { path: work, filename: "bundle.js" },
    module: { rules: [{ test: /\.tsx?$/, use: file("typescript.cjs") }, { test: /\.css$/, type: "asset/source" }] },
    resolve: { extensions: [".tsx", ".ts", ".js"], modules: [join(project, "node_modules"), "node_modules"], alias: {
      "@clerk/nextjs$": file("clerk.js"), "next/navigation$": file("routing.js"), "next/link$": file("link.js"), "next/image$": file("image.js"),
      [join(project, "app/ui-provider.tsx")]: file("ui.js"),
    } }, plugins: [new webpack.DefinePlugin({ "process.env.NEXT_PUBLIC_API_BASE_URL": JSON.stringify(base) })],
  }, (error, stats) => error || stats.hasErrors() ? fail(error || new Error(stats.toString({ all: false, errors: true }))) : ok()));
  browser = spawn(process.env.KAZHEN_TEST_CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", ["--headless=new", "--disable-gpu", "--remote-debugging-port=0", "--no-first-run", "--disable-background-networking", `--user-data-dir=${file("chrome-profile")}`, "about:blank"], { stdio: "ignore", windowsHide: true });
  async function waitFor(fn) { for (let i=0;i<160;i++) { const value = await fn(); if (value) return value; await delay(80); } throw new Error("Browser condition timed out"); }
  const port = await waitFor(() => readFile(file("chrome-profile/DevToolsActivePort"), "utf8").then(s => s.split("\n")[0]).catch(() => false));
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  ws = new WebSocket(targets.find(t => t.type === "page").webSocketDebuggerUrl);
  await new Promise(ok => ws.addEventListener("open", ok, { once: true }));
  let sequence = 0; const pending = new Map();
  ws.addEventListener("message", message => { const event = JSON.parse(message.data); if (pending.has(event.id)) { pending.get(event.id)(event); pending.delete(event.id); } });
  const cdp = (method, params = {}) => new Promise(ok => { const id = ++sequence; pending.set(id, ok); ws.send(JSON.stringify({ id, method, params })); }).then(e => { if (e.error || e.result.exceptionDetails) throw new Error(JSON.stringify(e.error ?? e.result.exceptionDetails)); return e.result; });
  const js = expression => cdp("Runtime.evaluate", { expression, returnByValue: true }).then(r => r.result.value);
  const click = text => js(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(text)})?.click()`);
  const capture = async name => { const { data } = await cdp("Page.captureScreenshot", { format: "png" }); await writeFile(file(name), Buffer.from(data, "base64")); };
  await cdp("Page.navigate", { url: base });
  await waitFor(() => js("document.body.textContent.includes('Yêu cầu hoàn tiền')"));
  const initialRefreshes = await js("window.accountRefreshes || 0");
  assert.equal(await js("document.body.textContent.includes('Quét mã VietQR để chuyển khoản')"), false);
  for (const width of [1440,390,320]) {
    await cdp("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
    assert(await js("document.documentElement.scrollWidth<=innerWidth")); await capture(`checkout-${width}.png`);
  }
  await click("Yêu cầu hoàn tiền");
  await waitFor(() => js("!!document.querySelector('[role=dialog] select')"));
  await js("const s=document.querySelector('[role=dialog] select');s.value='OTHER';s.dispatchEvent(new Event('change',{bubbles:true}));");
  assert(await js("document.querySelector('[role=dialog] textarea').required"));
  assert(await js("document.querySelector('[role=dialog] button[type=submit]').disabled"));
  await js("document.querySelector('[role=dialog] textarea').focus()"); await cdp("Input.insertText", { text: "Tôi muốn nhờ đối soát giao dịch đã thanh toán." });
  await js("document.querySelector('[role=dialog] input[type=checkbox]').click()");
  for (const width of [1440,390,320]) {
    await cdp("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
    assert(await js("(()=>{const r=document.querySelector('[role=dialog]').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth})()")); await capture(`modal-${width}.png`);
  }
  state.failure = true;
  await js("document.querySelector('form').requestSubmit();document.querySelector('form').requestSubmit()");
  await waitFor(() => js("!!document.querySelector('[role=alert]')")); assert.equal(state.submissions,1);
  state.failure = false;
  await js("document.querySelector('form').requestSubmit();document.querySelector('form').requestSubmit()");
  await waitFor(() => js("!document.querySelector('[role=dialog]')&&document.body.textContent.includes('Chờ xét duyệt')"));
  assert.equal(state.submissions,2); assert.equal(await js("window.accountRefreshes"),initialRefreshes + 1);
  assert.equal(await js("document.body.textContent.includes('đang được tạm khóa')"),false);
  state.frozen=true; await js("window.dispatchEvent(new Event('focus'))");
  await waitFor(() => js("document.body.textContent.includes('đang được tạm khóa')"));
  state.status="REFUNDED"; state.frozen=false; await js("window.dispatchEvent(new Event('focus'))");
  await waitFor(() => js("document.body.textContent.includes('Giao dịch đã được hoàn tiền.')"));
  console.log("PASS paid checkout, 1440/390/320 layouts, accessible modal validation, single submit, safe retry, scoped hold and refunded receipt");
  await cdp("Page.navigate", { url: `${base}/?view=admin&refundId=${id}` });
  await waitFor(() => js("document.body?.textContent.includes('Đối soát hiện tại')"));
  for (const width of [1440,390,320]) {
    await cdp("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
    assert(await js("(()=>{const r=document.querySelector('.adm-drawer-panel').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth})()")); await capture(`admin-detail-${width}.png`);
  }
  await click("Duyệt hoàn tiền");
  await waitFor(() => js("!!document.querySelector('.adm-modal-card textarea')"));
  await js("document.querySelector('.adm-modal-card textarea').focus()"); await cdp("Input.insertText", { text: "Đã kiểm tra phạm vi và chứng từ giao dịch." });
  await js("[...document.querySelectorAll('.adm-modal-card button')].find(b=>b.textContent.trim()==='Duyệt hoàn tiền').click()");
  await waitFor(() => state.adminStatus === "APPROVED");
  await waitFor(() => js("document.body.textContent.includes('Xác nhận chuyển tiền')"));
  assert.equal(state.mutations,1); assert.equal(state.adminStatus,"APPROVED");
  assert(await js("[...document.querySelectorAll('button')].find(b=>b.textContent==='Xác nhận đã hoàn tiền').disabled"));
  await capture("admin-approved.png");
  console.log("PASS Admin report, viewport layouts, reason confirmation, approve != refunded and settlement disabled without evidence");
  await cdp("Page.navigate", { url: `${base}/?view=balances` });
  await waitFor(() => js("document.body?.textContent.includes('93 khả dụng') && document.body.textContent.includes('63 khả dụng')"));
  await click("Lịch sử Credit PDF");
  await waitFor(() => js("document.body.textContent.includes('Đã dùng · 6')"));
  assert(await js("document.body.textContent.includes('Đồng ý tạm giữ tối đa 18 Credit')"));
  for (const width of [1440,390,320]) {
    await cdp("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
    assert(await js("document.documentElement.scrollWidth<=innerWidth")); await capture(`credits-${width}.png`);
  }
  await cdp("Page.navigate", { url: `${base}/?view=monitor` });
  await waitFor(() => js("document.body?.textContent.includes('1 tài khoản, 0 chênh lệch')"));
  await click("Sổ Credit PDF");
  await waitFor(() => js("document.querySelector('summary')?.textContent.includes('fixture_user')"));
  await js("document.querySelector('summary').click()");
  assert(await js("document.body.textContent.includes('Số dư sau giao dịch 93')"));
  assert(await js("document.documentElement.scrollWidth<=innerWidth")); await capture("credit-ledger-mobile.png");
  console.log("PASS separated user balances, credit history, PDF reservation disclosure and Admin ledger detail at mobile width");
  console.log(`Screenshots: ${work}`);
} finally { ws?.close(); browser?.kill(); server.closeAllConnections(); server.close(); }
