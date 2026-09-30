import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { browser, evaluate } from './p106-browser.mjs';

process.loadEnvFile('apps/api/.env');
const require = createRequire(resolve('apps/api/package.json'));
const { createClerkClient } = require('@clerk/backend');
const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });

const users = await clerk.users.getUserList({ username: ['maven'] });
if (users.data.length !== 1) throw new Error('Expected existing development account not found');
const userId = users.data[0].id;
const signInToken = await clerk.signInTokens.createSignInToken({ userId, expiresInSeconds: 120 });

function setDbRole(role) {
  const res = spawnSync(process.execPath, ['apps/api/scripts/assign-role.mjs', userId, role], {
    encoding: 'utf8',
  });
  if (res.status !== 0) throw new Error(`assign-role to ${role} failed: ${res.stderr || res.stdout}`);
}

let sessionId;
const evidence = [];
function check(name, code) {
  if (!evaluate(code)) throw new Error(`Assertion failed: ${name}`);
  evidence.push({ name, pass: true });
}

try {
  // Ensure starting as student
  setDbRole('student');

  browser('open', 'http://localhost:3000/');
  browser('wait', '--fn', 'window.Clerk?.loaded');

  // Sign in using one-use ticket in memory
  sessionId = evaluate(`(async()=>{
    const signIn = await window.Clerk.client.signIn.create({
      strategy: 'ticket',
      ticket: ${JSON.stringify(signInToken.token)}
    });
    await window.Clerk.setActive({ session: signIn.createdSessionId });
    return signIn.createdSessionId;
  })()`);

  browser('wait', '--fn', `document.body.innerText.includes('Maven Kazhen')`);
  check('Authenticated profile is rendered', `document.body.innerText.includes('Maven Kazhen')`);

  // 1. As a student, teacher route should restrict access
  browser('open', 'http://localhost:3000/teacher');
  browser('wait', '--fn', 'window.Clerk?.loaded');
  browser('wait', '--fn', `document.body.innerText.includes('teacher account is required') || document.body.innerText.includes('quyền giáo viên')`);
  check('Student accessing teacher route shows access restriction',
    `document.body.innerText.includes('teacher account is required') || document.body.innerText.includes('quyền giáo viên')`);

  // 2. Assign teacher role via official assign-role CLI
  setDbRole('teacher');

  // Reload /teacher to pick up teacher profile
  browser('reload');
  browser('wait', '--fn', `document.body.innerText.includes('Lessons & Class management') || document.body.innerText.includes('Soạn bài & Quản lý lớp')`);
  check('Teacher workspace renders with real teacher role',
    `(document.body.innerText.includes('Lessons & Class management') || document.body.innerText.includes('Soạn bài & Quản lý lớp')) &&
     (document.body.innerText.includes('Learning content is not available yet') || document.body.innerText.includes('Học liệu chưa khả dụng')) &&
     !document.body.innerText.includes('Nhập Excel')`);

  // Switch tabs
  const isEn = evaluate(`document.documentElement.lang === 'en'`);
  const classTabName = isEn ? 'Classes' : 'Lớp học';
  const audioTabName = 'Audio';
  const lessonTabName = isEn ? 'Learning content' : 'Học liệu';

  browser('find', 'role', 'button', 'click', '--name', classTabName);
  check('Teacher class tab changes panel',
    `document.body.innerText.includes('Class management is not available yet') || document.body.innerText.includes('Quản lý lớp chưa khả dụng')`);

  browser('find', 'role', 'button', 'click', '--name', audioTabName);
  check('Teacher audio tab changes panel without upload feature',
    `(document.body.innerText.includes('Audio management is not available yet') || document.body.innerText.includes('Quản lý audio chưa khả dụng')) &&
     !document.querySelector('input[type=file]')`);

  browser('find', 'role', 'button', 'click', '--name', lessonTabName);
  browser('set', 'viewport', '1280', '900');
  browser('screenshot', 'docs/validation/P1-06-teacher.png', '--full');

  for (const w of [1280, 390, 320]) {
    browser('set', 'viewport', String(w), '844');
    check(`Teacher no overflow at ${w}px`, `document.documentElement.scrollWidth === innerWidth`);
  }
  browser('screenshot', 'docs/validation/P1-06-teacher-mobile.png', '--full');
  browser('set', 'viewport', '1280', '900');

  // 3. Test failed locale save preserves previous language and reports error alert
  browser('network', 'route', 'http://localhost:3001/api/v1/me', '--abort');
  const currentLang = evaluate(`document.documentElement.lang`);
  const otherLangBtn = currentLang === 'en' ? 'Tiếng Việt' : 'English';

  browser('find', 'role', 'button', 'click', '--name', otherLangBtn);
  browser('wait', '--fn', `!!document.querySelector('[role=alert]')`);
  check('Failed locale save retains previous language and reports error',
    `document.documentElement.lang === '${currentLang}' &&
     (document.body.innerText.includes('Không lưu được ngôn ngữ') || document.body.innerText.includes('Could not save language'))`);

  // 4. Test profile network failure blocks teacher workspace and exposes retry
  browser('reload');
  browser('wait', '--fn', `document.body.innerText.includes('Không thể tải hồ sơ') || document.body.innerText.includes('Unable to load profile')`);
  check('Profile failure blocks teacher workspace and exposes retry',
    `!document.body.innerText.includes('Lessons & Class management') &&
     !document.body.innerText.includes('Soạn bài & Quản lý lớp') &&
     (document.body.innerText.includes('Thử lại') || document.body.innerText.includes('Try again'))`);

  // Unroute network, revert to student in DB, and click retry
  browser('network', 'unroute');
  setDbRole('student');

  const retryBtn = isEn ? 'Try again' : 'Thử lại';
  browser('find', 'role', 'button', 'click', '--name', retryBtn);
  browser('wait', '--fn', `document.body.innerText.includes('teacher account is required') || document.body.innerText.includes('quyền giáo viên')`);
  check('Retry returns to real student access restriction',
    `document.body.innerText.includes('teacher account is required') || document.body.innerText.includes('quyền giáo viên')`);

  writeFileSync(
    'docs/validation/P1-06-auth-ui-evidence.json',
    JSON.stringify(
      {
        scope: 'Real Clerk development session, live Next.js port 3000 and NestJS port 3001, MongoDB Atlas role transitions via assign-role CLI and network failure simulations',
        checks: evidence,
      },
      null,
      2
    )
  );
  console.log(JSON.stringify(evidence, null, 2));
} finally {
  browser('network', 'unroute');
  // Always ensure maven is reverted to student
  try { setDbRole('student'); } catch {}
  if (sessionId) {
    try { await clerk.sessions.revokeSession(sessionId); } catch {}
  }
  try { await clerk.signInTokens.revokeSignInToken(signInToken.id); } catch {}
  browser('close');
}
