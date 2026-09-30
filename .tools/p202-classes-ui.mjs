import { createRequire } from 'node:module';
import { resolve, join } from 'node:path';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawn, spawnSync } from 'node:child_process';

process.loadEnvFile('apps/api/.env');
const require = createRequire(resolve('apps/api/package.json'));
const { createClerkClient } = require('@clerk/backend');
const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });

const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const userDataDir = mkdtempSync(join(tmpdir(), 'chrome-p202-'));
const port = 9226;

function setDbRole(userId, role) {
  const res = spawnSync(process.execPath, ['apps/api/scripts/assign-role.mjs', userId, role], {
    encoding: 'utf8',
  });
  if (res.status !== 0) throw new Error(`assign-role to ${role} failed: ${res.stderr || res.stdout}`);
}

const teacherUserId = 'user_3K245ZQK94nXif6Pg9NA8xfLiXr'; // maven
const studentUserId = 'user_3K2uPPONP3lTnwPGq6hDkGadUKr'; // student_kz

const testClassCode = `KZ${Date.now().toString(36).slice(-4).toUpperCase()}`;
console.log(`[P2-02] Starting End-to-End Browser Validation using test code: ${testClassCode}`);

// Launch Chrome with CDP
console.log('Launching headless Chrome on port', port, '...');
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
for (let i = 0; i < 30; i++) {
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
  if (data.method === 'Runtime.consoleAPICalled') {
    const args = (data.params.args || []).map(a => a.value ?? a.description ?? JSON.stringify(a)).join(' ');
    console.log(`  [browser console.${data.params.type}]`, args);
  }
  if (data.method === 'Runtime.exceptionThrown') {
    console.log('  [browser uncaught exception]', JSON.stringify(data.params.exceptionDetails));
  }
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

async function evaluate(code) {
  const r = await pageSend('Runtime.evaluate', {
    expression: code,
    returnByValue: true,
    awaitPromise: true,
  });
  if (r.exceptionDetails) {
    throw new Error(`Eval error: ${JSON.stringify(r.exceptionDetails)}`);
  }
  return r.result?.value;
}

async function waitFor(fnCode, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const ok = await evaluate(fnCode);
      if (ok) return true;
    } catch {}
    await new Promise(r => setTimeout(r, 250));
  }
  const body = await evaluate('document.body.innerText').catch(() => 'N/A');
  console.log(`\n>>> waitFor TIMEOUT for: ${fnCode}\n>>> Current body text:\n${body}\n>>> END <<<\n`);
  throw new Error(`Timeout waiting for: ${fnCode}`);
}

async function navigate(url) {
  await pageSend('Page.navigate', { url });
  await new Promise(r => setTimeout(r, 600));
  await waitFor('document.readyState === "complete"');
}

async function setViewport(width, height) {
  await pageSend('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: width < 768,
  });
}

async function screenshot(filePath) {
  const shot = await pageSend('Page.captureScreenshot', { format: 'png' });
  writeFileSync(filePath, Buffer.from(shot.data, 'base64'));
}

async function fillInput(selector, value) {
  await evaluate(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) throw new Error('Input not found: ' + ${JSON.stringify(selector)});
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(el, ${JSON.stringify(value)});
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
}

async function signIn(userId) {
  const signInToken = await clerk.signInTokens.createSignInToken({ userId, expiresInSeconds: 120 });
  const sid = await evaluate(`(async () => {
    const signIn = await window.Clerk.client.signIn.create({
      strategy: 'ticket',
      ticket: ${JSON.stringify(signInToken.token)}
    });
    await window.Clerk.setActive({ session: signIn.createdSessionId });
    return signIn.createdSessionId;
  })()`);
  return { signInToken, sid };
}

async function signOut(sid) {
  await evaluate(`(async () => { await window.Clerk.signOut(); })()`);
  if (sid) {
    try { await clerk.sessions.revokeSession(sid); } catch {}
  }
}

const evidence = [];
async function check(name, code) {
  const pass = !!(await evaluate(code));
  if (!pass) throw new Error(`Assertion failed: ${name}`);
  evidence.push({ name, pass: true });
  console.log(`  ✓ ${name}`);
}

try {
  // Ensure teacher role
  setDbRole(teacherUserId, 'teacher');

  // ==========================================
  // PHASE 1: Guest Browser Checks
  // ==========================================
  console.log('\n--- Phase 1: Guest Browser Checks ---');
  await navigate('http://localhost:3000/');
  await waitFor('!!window.Clerk?.loaded');

  await check('Guest sees classes section prompt on home page',
    `document.getElementById('classes-guest') !== null && (document.body.innerText.includes('Tham gia lớp học cùng giáo viên') || document.body.innerText.includes('Join a class with your teacher'))`);

  await check('Guest sees sign in button to join classes',
    `document.querySelector('#classes-guest a[href="/sign-in"]') !== null`);

  // Responsive viewports
  for (const w of [1280, 768, 390, 320]) {
    await setViewport(w, 900);
    await check(`Guest no horizontal overflow at ${w}px`, `document.documentElement.scrollWidth <= innerWidth`);
  }

  // Switch to English and verify
  await evaluate(`(() => {
    const btn = [...document.querySelectorAll('button')].find(b => b.innerText.trim() === 'EN');
    if (btn) btn.click();
  })()`);
  await waitFor('document.documentElement.lang === "en"');
  await check('Guest UI switches to English',
    `document.documentElement.lang === 'en' && document.body.innerText.includes('Join a class with your teacher')`);

  // Switch back to Vietnamese
  await evaluate(`(() => {
    const btn = [...document.querySelectorAll('button')].find(b => b.innerText.trim() === 'VI');
    if (btn) btn.click();
  })()`);
  await waitFor('document.documentElement.lang === "vi"');
  await check('Guest UI switches back to Vietnamese',
    `document.documentElement.lang === 'vi' && document.body.innerText.includes('Tham gia lớp học cùng giáo viên')`);

  await setViewport(1280, 900);
  await screenshot('docs/validation/P2-02-guest-desktop.png');
  await setViewport(390, 844);
  await screenshot('docs/validation/P2-02-guest-mobile.png');
  await setViewport(1280, 900);

  // Guest on /teacher
  await navigate('http://localhost:3000/teacher');
  await waitFor('!!window.Clerk?.loaded');
  await check('Guest on /teacher shows access restriction',
    `document.body.innerText.includes('Cần tài khoản được cấp quyền giáo viên để xem không gian này.') || document.body.innerText.includes('A teacher account is required to view this workspace.')`);

  // ==========================================
  // PHASE 2: Teacher Workspace & Class Creation UI
  // ==========================================
  console.log('\n--- Phase 2: Teacher Workspace & Class Creation ---');
  await navigate('http://localhost:3000/');
  await waitFor('!!window.Clerk?.loaded');

  const teacherSession = await signIn(teacherUserId);
  await waitFor('document.body.innerText.includes("Maven Kazhen")');
  console.log('  Teacher signed in.');

  await navigate('http://localhost:3000/teacher');
  await waitFor('document.body.innerText.includes("Soạn bài & Quản lý lớp") || document.body.innerText.includes("Lessons & Class management")');

  // Click tab "Lớp học"
  await evaluate(`(() => {
    const btn = [...document.querySelectorAll('button')].find(b => b.innerText.includes('Lớp học') || b.innerText.includes('Classes'));
    if (btn) btn.click();
  })()`);
  await waitFor('document.body.innerText.includes("Tạo lớp học cho học sinh") || document.body.innerText.includes("Create a class for students")');

  await check('Teacher classes tab renders create class form',
    `document.getElementById('teacher-class-name') !== null && document.getElementById('teacher-custom-code') !== null`);

  // Fill in form: Class name and custom code
  await fillInput('#teacher-class-name', 'Lớp HSK 1 Cơ Bản - Khóa K12');
  await fillInput('#teacher-custom-code', testClassCode);
  await waitFor('!document.querySelector("form button[type=\\"submit\\"]").disabled');

  // Submit form
  await evaluate(`document.querySelector('form button[type="submit"]').click()`);
  await waitFor(`document.body.innerText.includes("${testClassCode}") && (document.body.innerText.includes("0 học sinh đã duyệt") || document.body.innerText.includes("0 approved students"))`);

  await check('Created class appears in teacher list with code and 0 members',
    `document.body.innerText.includes('Lớp HSK 1 Cơ Bản - Khóa K12') &&
     document.body.innerText.includes('${testClassCode}') &&
     (document.body.innerText.includes('0 học sinh đã duyệt') || document.body.innerText.includes('0 approved students'))`);

  // Test duplicate code error handling
  await fillInput('#teacher-class-name', 'Lớp Trùng Mã Thử Nghiệm');
  await fillInput('#teacher-custom-code', testClassCode);
  await waitFor('!document.querySelector("form button[type=\\"submit\\"]").disabled');

  await evaluate(`document.querySelector('form button[type="submit"]').click()`);
  await waitFor('!!document.querySelector("[role=\\"alert\\"]")');

  await check('Duplicate class code rejected with clear error alert',
    `document.querySelector('[role="alert"]').innerText.includes('Mã lớp này đã tồn tại') || document.querySelector('[role="alert"]').innerText.includes('already exists')`);

  // Responsive checks on teacher classes tab
  for (const w of [1280, 768, 390, 320]) {
    await setViewport(w, 900);
    await check(`Teacher classes view no horizontal overflow at ${w}px`, `document.documentElement.scrollWidth <= innerWidth`);
  }

  await setViewport(1280, 900);
  await screenshot('docs/validation/P2-02-teacher-desktop.png');
  await setViewport(390, 844);
  await screenshot('docs/validation/P2-02-teacher-mobile.png');
  await setViewport(1280, 900);

  await signOut(teacherSession.sid);
  console.log('  Teacher signed out.');

  // ==========================================
  // PHASE 3: Student Join Class Flow
  // ==========================================
  console.log('\n--- Phase 3: Student Join Class UI Flow ---');
  await navigate('http://localhost:3000/');
  await waitFor('!!window.Clerk?.loaded');

  const studentSession = await signIn(studentUserId);
  await waitFor('document.getElementById("classes") !== null');
  console.log('  Student signed in.');

  await check('Authenticated student sees join class input and classes section',
    `document.getElementById('class-code-input') !== null && document.getElementById('classes') !== null`);

  // 1. Test invalid class code
  await fillInput('#class-code-input', 'INVALID999');
  await waitFor('!document.querySelector("#classes form button[type=\\"submit\\"]").disabled');
  await evaluate(`document.querySelector('#classes form button[type="submit"]').click()`);
  await waitFor('!!document.querySelector("#classes [role=\\"alert\\"]")');

  await check('Invalid class code shows localized error alert',
    `document.querySelector('#classes [role="alert"]').innerText.includes('Không tìm thấy lớp học') || document.querySelector('#classes [role="alert"]').innerText.includes('Class not found')`);

  // 2. Test valid class code join
  await fillInput('#class-code-input', testClassCode);
  await waitFor('!document.querySelector("#classes form button[type=\\"submit\\"]").disabled');
  await evaluate(`document.querySelector('#classes form button[type="submit"]').click()`);
  await waitFor(`document.body.innerText.includes("${testClassCode}") && (document.body.innerText.includes("Đang chờ duyệt") || document.body.innerText.includes("Chờ duyệt") || document.body.innerText.includes("Pending"))`);

  await check('Student join request shows success and displays pending status badge',
    `document.body.innerText.includes('${testClassCode}') &&
     (document.body.innerText.includes('Đang chờ duyệt') || document.body.innerText.includes('Pending'))`);

  // 3. Test duplicate join while pending
  await fillInput('#class-code-input', testClassCode);
  await waitFor('!document.querySelector("#classes form button[type=\\"submit\\"]").disabled');
  await evaluate(`document.querySelector('#classes form button[type="submit"]').click()`);
  await waitFor('!!document.querySelector("#classes [role=\\"alert\\"]")');

  await check('Duplicate join request while pending rejected with warning',
    `document.querySelector('#classes [role="alert"]').innerText.includes('đang chờ giáo viên') || document.querySelector('#classes [role="alert"]').innerText.includes('pending teacher approval')`);

  // Responsive checks on student classes section
  for (const w of [1280, 768, 390, 320]) {
    await setViewport(w, 900);
    await check(`Student pending view no horizontal overflow at ${w}px`, `document.documentElement.scrollWidth <= innerWidth`);
  }

  await setViewport(1280, 900);
  await screenshot('docs/validation/P2-02-student-pending-desktop.png');
  await setViewport(390, 844);
  await screenshot('docs/validation/P2-02-student-pending-mobile.png');
  await setViewport(1280, 900);

  await signOut(studentSession.sid);
  console.log('  Student signed out.');

  // ==========================================
  // PHASE 4: Teacher Approve Student Flow
  // ==========================================
  console.log('\n--- Phase 4: Teacher Approval UI Flow ---');
  await navigate('http://localhost:3000/');
  await waitFor('!!window.Clerk?.loaded');

  const teacherSession2 = await signIn(teacherUserId);
  await navigate('http://localhost:3000/teacher');
  await waitFor('document.body.innerText.includes("Soạn bài & Quản lý lớp") || document.body.innerText.includes("Lessons & Class management")');

  await evaluate(`(() => {
    const btn = [...document.querySelectorAll('button')].find(b => b.innerText.includes('Lớp học') || b.innerText.includes('Classes'));
    if (btn) btn.click();
  })()`);
  await waitFor(`document.body.innerText.includes("${testClassCode}")`);

  await check('Teacher class card shows pending request count badge',
    `document.body.innerText.includes('1 chờ phê duyệt') || document.body.innerText.includes('1 pending approval')`);

  // Click manage members
  await evaluate(`(() => {
    const cards = [...document.querySelectorAll('[role="listitem"]')];
    const targetCard = cards.find(c => c.innerText.includes('${testClassCode}'));
    if (!targetCard) throw new Error('Target class card not found');
    const btn = [...targetCard.querySelectorAll('button')].find(b => b.innerText.includes('Duyệt') || b.innerText.includes('Quản lý') || b.innerText.includes('Manage'));
    if (!btn) throw new Error('Manage members button not found in card');
    btn.click();
  })()`);

  await waitFor('document.getElementById("class-members-title") !== null');
  await waitFor(`[...document.querySelectorAll('button')].some(b => b.innerText.includes('✕ Từ chối') || b.innerText.includes('✕ Reject'))`);

  await check('Class member list displays pending student with Approve and Reject buttons',
    `(document.body.innerText.includes('Chờ duyệt') || document.body.innerText.includes('Pending')) &&
     [...document.querySelectorAll('button')].some(b => b.innerText.includes('✓ Phê duyệt') || b.innerText.includes('✓ Approve')) &&
     [...document.querySelectorAll('button')].some(b => b.innerText.includes('✕ Từ chối') || b.innerText.includes('✕ Reject'))`);

  // Click "Phê duyệt"
  await evaluate(`(() => {
    const btns = [...document.querySelectorAll('button')];
    const approveBtn = btns.find(b => b.innerText.includes('✓ Phê duyệt') || b.innerText.includes('✓ Approve'));
    if (!approveBtn) throw new Error('Approve button not found');
    approveBtn.click();
  })()`);

  await waitFor(`[...document.querySelectorAll('button')].some(b => b.innerText.includes('Thu hồi quyền') || b.innerText.includes('Revoke'))`);

  await check('Teacher approval transitions student status to Đã duyệt and exposes Thu hồi quyền',
    `[...document.querySelectorAll('button')].some(b => b.innerText.includes('Thu hồi quyền') || b.innerText.includes('Revoke'))`);

  await screenshot('docs/validation/P2-02-teacher-approved.png');

  await signOut(teacherSession2.sid);
  console.log('  Teacher signed out after approval.');

  // ==========================================
  // PHASE 5: Student Approved State, Leave & Re-apply
  // ==========================================
  console.log('\n--- Phase 5: Student Approved State, Leave & Re-apply ---');
  await navigate('http://localhost:3000/');
  await waitFor('!!window.Clerk?.loaded');

  const studentSession2 = await signIn(studentUserId);
  await waitFor('document.getElementById("classes") !== null');
  await waitFor(`[...document.querySelectorAll('button')].some(b => b.innerText.includes('Rời lớp') || b.innerText.includes('Leave class'))`);

  await check('Student sees approved status badge (Đã duyệt · Thành viên) and Rời lớp button',
    `(document.body.innerText.includes('Đã duyệt') || document.body.innerText.includes('Approved')) &&
     [...document.querySelectorAll('button')].some(b => b.innerText.includes('Rời lớp') || b.innerText.includes('Leave class'))`);

  // Click "Rời lớp"
  await evaluate(`(() => {
    const cards = [...document.querySelectorAll('#classes [role="listitem"]')];
    const targetCard = cards.find(c => c.innerText.includes('${testClassCode}'));
    if (!targetCard) throw new Error('Target membership card not found');
    const leaveBtn = [...targetCard.querySelectorAll('button')].find(b => b.innerText.includes('Rời lớp') || b.innerText.includes('Leave class'));
    if (!leaveBtn) throw new Error('Leave button not found in card');
    leaveBtn.click();
  })()`);

  await waitFor(`[...document.querySelectorAll('button')].some(b => b.innerText.includes('Xác nhận') || b.innerText.includes('Confirm'))`);

  await check('Confirmation prompt appears before leaving class',
    `(document.body.innerText.includes('Rời lớp?') || document.body.innerText.includes('Leave?')) &&
     [...document.querySelectorAll('button')].some(b => b.innerText.includes('Xác nhận') || b.innerText.includes('Confirm'))`);

  // Click "Xác nhận"
  await evaluate(`(() => {
    const cards = [...document.querySelectorAll('#classes [role="listitem"]')];
    const targetCard = cards.find(c => c.innerText.includes('${testClassCode}'));
    if (!targetCard) throw new Error('Target membership card not found');
    const confirmBtn = [...targetCard.querySelectorAll('button')].find(b => b.innerText.includes('Xác nhận') || b.innerText.includes('Confirm'));
    if (!confirmBtn) throw new Error('Confirm button not found in card');
    confirmBtn.click();
  })()`);

  await waitFor(`[...document.querySelectorAll('button')].some(b => b.innerText.includes('Tham gia lại') || b.innerText.includes('Re-apply'))`);

  await check('Student successfully leaves class; status transitions to Đã rời lớp with Tham gia lại button',
    `(document.body.innerText.includes('Đã rời lớp') || document.body.innerText.includes('Left')) &&
     [...document.querySelectorAll('button')].some(b => b.innerText.includes('Tham gia lại') || b.innerText.includes('Re-apply'))`);

  // Click "Tham gia lại" (Re-apply)
  await evaluate(`(() => {
    const cards = [...document.querySelectorAll('#classes [role="listitem"]')];
    const targetCard = cards.find(c => c.innerText.includes('${testClassCode}'));
    if (!targetCard) throw new Error('Target membership card not found');
    const reapplyBtn = [...targetCard.querySelectorAll('button')].find(b => b.innerText.includes('Tham gia lại') || b.innerText.includes('Re-apply'));
    if (!reapplyBtn) throw new Error('Re-apply button not found in card');
    reapplyBtn.click();
  })()`);

  await waitFor(`document.body.innerText.includes('${testClassCode}') && (document.body.innerText.includes('Đang chờ duyệt') || document.body.innerText.includes('Pending approval'))`);

  await check('Student re-applies successfully; status transitions back to Đang chờ duyệt',
    `document.body.innerText.includes('${testClassCode}') &&
     (document.body.innerText.includes('Đang chờ duyệt') || document.body.innerText.includes('Pending approval'))`);

  await screenshot('docs/validation/P2-02-student-reapplied.png');

  await signOut(studentSession2.sid);
  console.log('  Student signed out after re-apply.');

  // ==========================================
  // PHASE 6: Save Evidence
  // ==========================================
  console.log('\n--- Phase 6: Saving Evidence ---');
  writeFileSync(
    'docs/validation/P2-02-browser-evidence.json',
    JSON.stringify(
      {
        scope: 'P2-02 Live Browser End-to-End Validation: Guest prompt, teacher class creation, student join by code, teacher approval, student approved state, student leave, and student re-application',
        timestamp: new Date().toISOString(),
        testClassCode,
        checks: evidence,
      },
      null,
      2
    )
  );
  console.log(`\nAll ${evidence.length} browser validation checks passed successfully!`);
} finally {
  ws.close();
  chrome.kill();
  try { rmSync(userDataDir, { recursive: true, force: true }); } catch {}
}
