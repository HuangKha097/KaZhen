import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';
import { writeFileSync, mkdirSync, unlinkSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { startBrowser } from './v2-p204-browser.mjs';

const require = createRequire(resolve('apps/api/package.json'));
require('reflect-metadata');
const mongoose = require('mongoose');
const { NestFactory } = require('@nestjs/core');
const { getConnectionToken } = require('@nestjs/mongoose');
const { createClerkClient } = require('@clerk/backend');

export async function runClassPermissions({ probe = false } = {}) {
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing production fixture');
  process.loadEnvFile(resolve('apps/api/.env'));
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing production fixture');
  const configuredDb = process.env.MONGODB_DB_NAME;
  const dbName = `kazhen_test_v2p204_${Date.now().toString(36)}_${randomBytes(3).toString('hex')}`;
  const { assertFixtureDatabase } = await import('../apps/api/dist/database/database-config.js');
  assert.notEqual(dbName, configuredDb);
  process.env.MONGODB_DB_NAME = dbName;
  process.env.ENABLE_DB_FIXTURES = 'true';
  process.env.NODE_ENV = 'development';
  assertFixtureDatabase(dbName);
  const conn = await mongoose.createConnection(process.env.MONGODB_URI, { dbName, serverSelectionTimeoutMS: 15000 }).asPromise();
  assert.equal(conn.name, dbName);
  assert.deepEqual(await conn.db.listCollections().toArray(), []);
  const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
  const sessions = [];
  let app;
  let browser;
  let web;
  const cloudAssets = [];
  const evidence = { ticket: 'V2-P2-04', timestamp: new Date().toISOString(), environment: 'Local NestJS, real Clerk development sessions, isolated MongoDB Atlas database', dbName, probe, checks: [], cleanup: {} };
  mkdirSync(resolve('artifacts'), { recursive: true });
  const ownershipFile = resolve('artifacts', `v2-p204-owned-${dbName}.json`);
  const saveOwnership = () => writeFileSync(ownershipFile, JSON.stringify({ dbName, sessions, cloudAssets }));
  saveOwnership();
  const record = (name, details) => { evidence.checks.push({ name, ...details }); console.log(name, JSON.stringify(details)); };
  try {
    const users = (await clerk.users.getUserList({ limit: 30 })).data;
    const identities = ['maven', 'student_kz', 'hoangkha8386', 'admin'].map(username => {
      const user = users.find(u => u.username === username);
      assert.ok(user, `Existing development QA account ${username} unavailable`);
      return user;
    });
    const [teacher, student, other, teacherOther] = identities;
    const tokens = new Map();
    const apiSessions = new Map();
    for (const [i, user] of identities.entries()) {
      await conn.db.collection('users').insertOne({ clerkUserId: user.id, role: i === 0 || i === 3 ? 'teacher' : 'student', displayName: ['Giáo viên kiểm chứng', 'Học sinh An', 'Học sinh Bình', 'Giáo viên lớp khác'][i], status: 'active', locale: 'vi', lastEventTimestamp: Date.now() });
      const session = await clerk.sessions.createSession({ userId: user.id });
      sessions.push(session.id);
      apiSessions.set(user.id, session.id);
      saveOwnership();
      tokens.set(user.id, (await clerk.sessions.getToken(session.id)).jwt);
    }
    const { AppModule } = await import('../apps/api/dist/app.module.js');
    const { configureHttpContract } = await import('../apps/api/dist/contract/http-contract.js');
    app = await NestFactory.create(AppModule, { logger: false });
    configureHttpContract(app);
    app.useBodyParser('json', { limit: '30mb' });
    app.enableCors({ origin: 'http://localhost:3000', credentials: true });
    await app.listen(3001, '127.0.0.1');
    assert.equal(app.get(getConnectionToken()).name, dbName);
    const api = async (actor, path, method = 'GET', body, expected = 200, extraHeaders = {}) => {
      if (actor) {
        const cached = tokens.get(actor.id);
        const expiry = JSON.parse(Buffer.from(cached.split('.')[1], 'base64url').toString()).exp;
        if (expiry * 1000 - Date.now() < 15000) {
          tokens.set(actor.id, (await clerk.sessions.getToken(apiSessions.get(actor.id))).jwt);
        }
      }
      const response = await fetch(`http://localhost:3001/api/v1${path}`, {
        method, headers: { 'Content-Type': 'application/json', ...(actor ? { Authorization: `Bearer ${tokens.get(actor.id)}` } : {}), ...extraHeaders },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const json = await response.json();
      if (expected !== null) assert.equal(response.status, expected, `${method} ${path}: ${JSON.stringify(json)}`);
      return { status: response.status, data: json.data, error: json.error, cacheControl: response.headers.get('cache-control') };
    };
    const cls = (await api(teacher, '/classes', 'POST', { name: 'V2-P2-04 Lớp cách ly' }, 201)).data;
    const classId = cls.id;
    assert.ok(classId);
    await api(student, '/classes/join', 'POST', { code: cls.code }, 201);
    const members = (await api(teacher, `/classes/${classId}/members`)).data;
    await api(teacher, `/classes/${classId}/members/${members[0].id}`, 'PATCH', { status: 'approved' });
    // Valid local media metadata isolates authorization probes from provider calls.
    let assetId = `fixture_${randomBytes(6).toString('hex')}`;
    if (probe) {
      await conn.db.collection('mediaassets').insertOne({ assetId, publicId: assetId, scope: 'class', classId, ownerId: teacher.id, format: 'mp3', status: 'ready', duration: 1, bytes: 128 });
    } else {
      // A generated one-second tone is fixture media, not a product recording.
      const wav = Buffer.alloc(44 + 16000);
      wav.write('RIFF', 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
      wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
      wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
      wav.write('data', 36); wav.writeUInt32LE(16000, 40);
      for (let i = 0; i < 8000; i++) wav.writeInt16LE(Math.round(Math.sin(i * Math.PI * 880 / 8000) * 5000), 44 + i * 2);
      const upload = (await api(teacher, '/media/upload', 'POST', { fileBase64: wav.toString('base64'), mimetype: 'audio/wav', scope: 'class', classId, ownerId: teacher.id }, 201)).data.asset;
      assetId = upload.assetId;
      cloudAssets.push(upload.publicId);
      saveOwnership();
      record('Real Cloudinary authenticated fixture audio uploaded', { bytes: upload.bytes, duration: upload.duration, scope: upload.scope });
    }
    const grant = await api(null, `/media/${encodeURIComponent(assetId)}/grant`, 'POST', { userId: student.id }, null);
    if (!probe) assert.equal(grant.status, 403);
    record('Guest forged approved userId audio grant', { status: grant.status, bypass: grant.status === 201 });
    const { getVietnamIsoWeekAndYear } = await import('../apps/api/dist/progress/vietnam-time.js');
    const now = new Date();
    const challenge = (await api(teacher, `/classes/${classId}/challenges`, 'POST', {
      ...getVietnamIsoWeekAndYear(now), title: 'V2-P2-04 Đề riêng', startAt: new Date(now.getTime() - 60000).toISOString(), deadline: new Date(Math.ceil((now.getTime() + 180000) / 60000) * 60000).toISOString(),
      questions: [{ questionId: 'q1', prompt: 'V2-P2-04: 汉语 là gì?', audioAssetId: probe ? null : assetId, options: ['Tiếng Trung', 'Tiếng Nhật'], correctIndex: 0, explanation: 'Lời giải riêng V2-P2-04' }],
    }, 201)).data;
    await conn.db.collection('users').updateOne({ clerkUserId: teacher.id }, { $set: { role: 'student' } });
    const demoted = await api(teacher, `/classes/${classId}/challenges/current`, 'GET', undefined, null);
    if (!probe) assert.equal(demoted.status, 403);
    record('Demoted teacher current draft access', { status: demoted.status, bypass: !!demoted.data?.questions?.some(q => q.correctIndex !== undefined) });
    if (!probe) await api(teacher, `/media/${encodeURIComponent(assetId)}/grant`, 'POST', { userId: teacher.id }, 403);
    await conn.db.collection('users').updateOne({ clerkUserId: teacher.id }, { $set: { role: 'teacher' } });
    if (probe) await api(teacher, `/classes/${classId}/challenges/${challenge.id}/publish`, 'POST', {}, 200);
    else {
      const noSecrets = (value, fields = ['score', 'rank', 'correctCount', 'correctIndex', 'explanation']) => {
        if (!value || typeof value !== 'object') return;
        for (const [key, child] of Object.entries(value)) { assert.ok(!fields.includes(key), `Private field leaked: ${key}`); noSecrets(child, fields); }
      };
      const path = `/classes/${classId}/challenges`;
      const challengePath = `${path}/${challenge.id}`;
      // Student/other-teacher authoring, draft and version access.
      for (const actor of [student, teacherOther]) {
        await api(actor, path, 'GET', undefined, 403);
        await api(actor, challengePath, 'GET', undefined, 403);
        await api(actor, challengePath, 'PATCH', { title: 'Forbidden edit' }, 403);
        await api(actor, `${challengePath}/publish`, 'POST', {}, 403);
      }
      assert.equal((await api(student, `${path}/current`)).data, null);
      await api(student, `/challenges/${challenge.id}/start`, 'POST', {}, 400);
      await api(student, `/media/${encodeURIComponent(assetId)}/grant`, 'POST', { userId: student.id }, 403);
      const wrongAudio = challenge.questions.map(q => ({ ...q, audioAssetId: 'unavailable_fixture_audio' }));
      await api(teacher, challengePath, 'PATCH', { questions: wrongAudio });
      await api(teacher, `${challengePath}/publish`, 'POST', {}, 400);
      await api(teacher, challengePath, 'PATCH', { questions: challenge.questions });
      record('Draft/version/answer/audio and teacher-authoring privacy', { pass: true, invalidAudioPublishStatus: 400 });

      const webRequire = createRequire(resolve('apps/web/package.json'));
      web = spawn(process.execPath, [webRequire.resolve('next/dist/bin/next'), 'start', '--port', '3000'], { cwd: resolve('apps/web'), stdio: 'ignore', windowsHide: true });
      for (let i = 0; i < 80; i++) { try { if ((await fetch('http://localhost:3000')).ok) break; } catch {} await new Promise(r => setTimeout(r, 300)); }
      browser = await startBrowser();
      evidence.browser = { engine: browser.version, viewport: '1280x1000 desktop; real headless Chrome on Windows, no physical mobile device' };
      const signIn = async (page, actor, route) => {
        await page.goto(route);
        const ticket = await clerk.signInTokens.createSignInToken({ userId: actor.id, expiresInSeconds: 120 });
        try {
          const sessionId = await page.evaluate(`(async()=>{const s=await window.Clerk.client.signIn.create({strategy:'ticket',ticket:${JSON.stringify(ticket.token)}});await window.Clerk.setActive({session:s.createdSessionId});return s.createdSessionId;})()`);
          sessions.push(sessionId);
          saveOwnership();
        } finally {
          try { await clerk.signInTokens.revokeSignInToken(ticket.id); }
          catch (error) { if (!error.errors?.some(e => e.code === 'sign_in_token_cannot_be_revoked_code')) throw error; }
        }
        await page.goto(route);
      };
      const teacherPage = await browser.page();
      await signIn(teacherPage, teacher, '/teacher?tab=challenges');
      await teacherPage.wait('document.body.innerText.includes("V2-P2-04 Đề riêng")');
      await teacherPage.click('Soạn / Quản lý');
      await teacherPage.wait('!!document.querySelector("#challenge-title")');
      await teacherPage.fill('#challenge-title', 'V2-P2-04 Đề riêng đã soạn');
      await teacherPage.click('Lưu');
      await teacherPage.wait('document.body.innerText.includes("Đã lưu") || document.body.innerText.includes("thành công")', 'Draft saved');
      const edited = (await api(teacher, challengePath)).data;
      assert.equal(edited.title, 'V2-P2-04 Đề riêng đã soạn');
      assert.ok(edited.version > challenge.version);
      await teacherPage.shot('teacher-draft');
      await teacherPage.click('Xuất bản thử thách');
      await teacherPage.wait('document.body.innerText.includes("Xác nhận xuất bản")');
      await teacherPage.click('Đồng ý');
      await teacherPage.wait('document.body.innerText.includes("Đã xuất bản")');
      record('Browser teacher authored, saved real version and published', { pass: true, version: (await api(teacher, challengePath)).data.version });

      // Independent class/other teacher and current membership matrix.
      const classOther = (await api(teacherOther, '/classes', 'POST', { name: 'V2-P2-04 Lớp khác' }, 201)).data;
      await api(other, '/classes/join', 'POST', { code: classOther.code }, 201);
      const otherMembers = (await api(teacherOther, `/classes/${classOther.id}/members`)).data;
      await api(teacherOther, `/classes/${classOther.id}/members/${otherMembers[0].id}`, 'PATCH', { status: 'approved' });
      const accessMatrix = async (actor, expected) => {
        for (const p of [`${path}/current`, `/challenges/${challenge.id}/attempt`, `/challenges/${challenge.id}/leaderboard`, `${challengePath}/leaderboard`]) await api(actor, p, 'GET', undefined, expected);
        await api(actor, `/challenges/${challenge.id}/start`, 'POST', {}, expected);
        await api(actor, `/media/${encodeURIComponent(assetId)}/grant`, 'POST', { userId: student.id }, actor ? expected : 403);
      };
      await accessMatrix(null, 401);
      await accessMatrix(other, 403);
      await api(other, '/classes/join', 'POST', { code: cls.code }, 201);
      const memberOther = (await api(teacher, `/classes/${classId}/members`)).data.find(m => m.userId === other.id);
      const decide = status => api(teacher, `/classes/${classId}/members/${memberOther.id}`, 'PATCH', { status });
      await accessMatrix(other, 403); // pending
      await decide('rejected'); await accessMatrix(other, 403);
      await decide('revoked'); await accessMatrix(other, 403);
      await decide('approved');
      record('Guest/outside/other-class/pending/rejected/revoked API matrix', { pass: true });

      const studentPage = await browser.page();
      await signIn(studentPage, student, '/teacher');
      await studentPage.wait('document.body.innerText.includes("Cần tài khoản được cấp quyền giáo viên")');
      await studentPage.goto('/classes');
      await studentPage.wait('document.body.innerText.includes("V2-P2-04 Đề riêng đã soạn")');
      await studentPage.click('Xem quy chế & Bắt đầu');
      await studentPage.wait('document.body.innerText.includes("1 lượt") || document.body.innerText.includes("một lượt")');
      await studentPage.shot('student-rules');
      await studentPage.click('Tôi đã hiểu quy chế & Bắt đầu làm bài');
      await studentPage.wait('!!document.querySelector("[role=radio]")');
      await studentPage.wait('document.querySelector("audio")?.readyState >= 1', 'Authenticated audio metadata in browser');
      await studentPage.evaluate(`document.querySelector('button[aria-label="Phát âm thanh"]').click()`);
      await studentPage.wait('document.querySelector("audio")?.currentTime > 0', 'Real browser audio playback');
      const started = (await api(student, `/challenges/${challenge.id}/attempt`)).data;
      noSecrets(started);
      const locked = (await api(teacher, challengePath)).data;
      assert.equal(locked.isLocked, true);
      for (const [actor, status] of [[null, 401], [student, 403], [other, 403], [teacherOther, 403], [teacher, 409]]) {
        await api(actor, `/media/${encodeURIComponent(assetId)}`, 'DELETE', undefined, status);
      }
      const assetSnapshot = await conn.db.collection('mediaassets').findOne({ assetId });
      await conn.db.collection('mediaassets').updateOne({ assetId }, { $set: { createdAt: new Date(Date.now() - 25 * 3600000) } });
      for (const [actor, status] of [[null, 401], [student, 403], [other, 403]]) {
        await api(actor, '/media/unlinked?olderThanHours=24', 'DELETE', undefined, status);
      }
      const cleaned = (await api(teacher, '/media/unlinked?olderThanHours=24', 'DELETE')).data;
      assert.equal(cleaned.deletedAssetIds.includes(assetId), false);
      assert.equal(await conn.db.collection('mediaassets').countDocuments({ assetId }), 1);
      await conn.db.collection('mediaassets').updateOne({ assetId }, { $set: { createdAt: assetSnapshot.createdAt } });
      record('Guest/student/other-teacher deletion denied; owner cannot delete linked audio; cleanup preserves challenge audio', { pass: true });
      for (const body of [{ title: 'Changed' }, { deadline: new Date(Date.now() + 1000).toISOString() }, { questions: wrongAudio }]) await api(teacher, challengePath, 'PATCH', body, 409);
      await api(teacher, `${challengePath}/publish`, 'POST', {}, 409);
      await studentPage.evaluate('document.querySelectorAll("[role=radio]")[1].click()');
      await studentPage.wait('document.body.innerText.includes("Đã lưu trên máy chủ")');
      await studentPage.goto('/classes');
      await studentPage.wait('document.body.innerText.includes("Tiếp tục làm bài")');
      await studentPage.click('Tiếp tục làm bài');
      await studentPage.wait('!!document.querySelector("[role=radio][aria-checked=true]")');
      const resumed = (await api(student, `/challenges/${challenge.id}/start`, 'POST', {})).data;
      assert.equal(resumed.id, started.id); assert.equal(resumed.startedAt, started.startedAt);
      await studentPage.evaluate('document.querySelectorAll("[role=radio]")[0].click()');
      await studentPage.wait('document.body.innerText.includes("Đã lưu trên máy chủ")');
      await studentPage.shot('student-resume');
      const audioGrant = (await api(student, `/media/${encodeURIComponent(assetId)}/grant`, 'POST', { userId: other.id }, 201)).data;
      assert.equal((await conn.db.collection('mediagrants').findOne({ grantTicket: audioGrant.grantTicket })).userId, student.id);
      const stream = await fetch(`http://localhost:3001${audioGrant.streamUrl}`, { headers: { Range: 'bytes=0-100' } });
      assert.ok([200,206].includes(stream.status), `Cloudinary stream: ${stream.status}`);
      const streamBytes = (await stream.arrayBuffer()).byteLength; assert.ok(streamBytes > 0);
      const directPublic = `https://res.cloudinary.com/${process.env.CLOUDINARY_CLOUD_NAME}/video/upload/${assetId}.mp3`;
      const publicResponse = await fetch(directPublic); assert.ok(!publicResponse.ok);
      record('Approved browser start/save/edit/resume; locked version; authenticated audio', { pass: true, attemptId: started.id, startedAt: started.startedAt, streamStatus: stream.status, streamBytes, publicUrlStatus: publicResponse.status });
      const beforeProgress = (await api(student, '/me/progress')).data;
      assert.equal(beforeProgress.totalXp, 0);
      await studentPage.click('Nộp bài thi');
      await studentPage.wait('document.body.innerText.includes("Xác nhận nộp bài thi")');
      await studentPage.click('Xác nhận nộp bài', true);
      await studentPage.wait('document.body.innerText.includes("Nộp bài thử thách thành công")');
      await studentPage.shot('student-submitted-before-deadline');
      const stored = await conn.db.collection('challengeattempts').findOne({ userId: student.id });
      assert.equal(stored.status, 'submitted'); assert.equal(stored.score, 100);
      assert.equal(stored.durationSeconds, Math.round((stored.submittedAt - stored.startedAt) / 1000));
      const receipt = (await api(student, `/challenges/${challenge.id}/submit`, 'POST', { operationKey: stored.operationKey, answers: [{ questionId: 'q1', selectedIndex: 0 }] })).data;
      noSecrets(receipt); assert.equal(receipt.reward.isNewReward, false);
      const afterProgress = (await api(student, '/me/progress')).data;
      assert.equal(afterProgress.totalXp, 10); assert.equal(afterProgress.hasCompletedToday, true);
      assert.equal(afterProgress.currentStreak, 1);
      assert.equal(await conn.db.collection('xpEvents').countDocuments({ userId: student.id, eventType: 'challenge_completion' }), 1);
      assert.equal(await conn.db.collection('dailyActivities').countDocuments({ userId: student.id }), 1);
      record('Real persisted submission/retry XP/streak deltas', { pass: true, xpBefore: 0, xpAfterSubmit: 10, xpAfterReplay: afterProgress.totalXp, streak: afterProgress.currentStreak, durationSeconds: stored.durationSeconds });
      await studentPage.click('Đã hiểu & Quay lại trang học');
      await studentPage.click('Trạng thái công bố');
      await studentPage.wait('document.body.innerText.includes("Đang chờ thời điểm công bố")');
      await studentPage.shot('publication-pending');
      const pending = await api(student, `/challenges/${challenge.id}/leaderboard`); noSecrets(pending.data);
      assert.equal(pending.cacheControl, 'no-store');
      for (const p of [`/challenges/${challenge.id}/leaderboard`, `${challengePath}/leaderboard`, `/challenges/${challenge.id}/attempt`]) {
        const forged = await api(student, p, 'GET', undefined, 200, { 'x-test-as-of-date': new Date(now.getTime() + 1200000).toISOString() });
        noSecrets(forged.data);
        if (p.endsWith('/leaderboard')) assert.equal(forged.data.isPublished, false);
      }
      record('Development ignores forged publication clock on both routes and own history', { pass: true });

      // Revoke during an active attempt and after a valid submission.
      const otherAttempt = (await api(other, `/challenges/${challenge.id}/start`, 'POST', {}, 201)).data;
      const otherAudio = (await api(other, `/media/${encodeURIComponent(assetId)}/grant`, 'POST', { userId: other.id }, 201)).data;
      const otherPage = await browser.page();
      await signIn(otherPage, other, '/classes');
      await otherPage.wait('!!document.querySelector("#weekly-challenges select")');
      await otherPage.evaluate(`(()=>{const s=document.querySelector('#weekly-challenges select');s.value=${JSON.stringify(classId)};s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
      await otherPage.wait('document.body.innerText.includes("Tiếp tục làm bài")');
      await otherPage.click('Tiếp tục làm bài');
      await otherPage.wait('!!document.querySelector("[role=radio]")');
      await decide('revoked'); await accessMatrix(other, 403);
      await otherPage.evaluate('document.querySelector("[role=radio]").click()');
      await otherPage.wait('!document.querySelector("[role=radio]") && !document.body.innerText.includes("V2-P2-04: 汉语 là gì?")');
      await otherPage.shot('revoked-mid-attempt');
      await api(other, `/challenges/${challenge.id}/attempt`, 'PATCH', { revision: otherAttempt.revision, answers: [{ questionId: 'q1', selectedIndex: 0 }] }, 403);
      await api(other, `/challenges/${challenge.id}/submit`, 'POST', { operationKey: randomUUID(), answers: [{ questionId: 'q1', selectedIndex: 0 }] }, 403);
      const revokedStream = await fetch(`http://localhost:3001${otherAudio.streamUrl}`, { headers: { Range: 'bytes=0-100' } }); assert.equal(revokedStream.status, 403); await revokedStream.arrayBuffer();
      await api(other, `/media/${encodeURIComponent(assetId)}/renew`, 'POST', { grantTicket: otherAudio.grantTicket, userId: student.id }, 403);
      assert.equal((await api(other, '/me/progress')).data.totalXp, 0);
      await decide('approved');
      assert.equal((await api(other, `/challenges/${challenge.id}/start`, 'POST', {})).data.startedAt, otherAttempt.startedAt);
      const otherSubmit = { operationKey: randomUUID(), answers: [{ questionId: 'q1', selectedIndex: 1 }] };
      await api(other, `/challenges/${challenge.id}/submit`, 'POST', otherSubmit);
      const otherHistory = await conn.db.collection('challengeattempts').findOne({ userId: other.id });
      await decide('revoked'); await accessMatrix(other, 403);
      assert.equal((await api(other, '/me/progress')).data.totalXp, 10);
      assert.equal(await conn.db.collection('challengeattempts').countDocuments({ _id: otherHistory._id, status: 'submitted' }), 1);
      assert.equal(await conn.db.collection('xpEvents').countDocuments({ userId: other.id }), 1);
      record('Revocation mid-attempt and after submit; audio denial; own history/XP retained', { pass: true });

      // Wait for the original deadline without changing a locked DB document.
      while (Date.now() <= new Date(challenge.deadline).getTime()) {
        const remaining = Math.ceil((new Date(challenge.deadline).getTime() - Date.now()) / 1000);
        console.log(`Waiting for unchanged server deadline: ${remaining}s`);
        await new Promise(r => setTimeout(r, Math.min(20000, Math.max(1, remaining * 1000))));
      }
      const published = (await api(student, `/challenges/${challenge.id}/leaderboard`)).data;
      assert.equal(published.isPublished, true); assert.equal(published.items.length, 1); assert.equal(published.myResult.score, 100);
      noSecrets(published.items, ['email', 'clerkUserId', 'userId', 'answers', 'correctIndex', 'explanation']);
      assert.equal(published.questions[0].correctIndex, 0);
      assert.equal(published.questions[0].explanation, 'Lời giải riêng V2-P2-04');
      const unchanged = (await api(teacher, challengePath)).data;
      assert.equal(unchanged.deadline, challenge.deadline); assert.equal(unchanged.version, locked.version); assert.deepEqual(unchanged.questions, locked.questions);
      await studentPage.goto('/classes');
      await studentPage.wait('document.body.innerText.includes("Xem bảng xếp hạng & kết quả")');
      await studentPage.click('Xem bảng xếp hạng & kết quả');
      await studentPage.wait('document.body.innerText.includes("100.00")');
      await studentPage.shot('publication-leaderboard');
      await studentPage.click('Kết quả & Lời giải của bạn');
      await studentPage.wait('document.body.innerText.includes("Lời giải riêng V2-P2-04")');
      await studentPage.shot('publication-own-result');
      record('Original deadline publication, score/answers/browser and unchanged challenge version', { pass: true, submissions: published.items.length, rank: published.myResult.rank, score: published.myResult.score, deadline: challenge.deadline });
      await decide('approved');
      const restored = (await api(other, `/challenges/${challenge.id}/leaderboard`)).data;
      assert.equal(restored.items.length, 2); assert.equal(restored.myResult.score, 0);
      await api(other, `/challenges/${challenge.id}/submit`, 'POST', otherSubmit);
      assert.equal((await api(other, '/me/progress')).data.totalXp, 10);
      await api(other, `/classes/${classId}/leave`, 'POST', {});
      await accessMatrix(other, 403);
      assert.equal((await api(student, `/challenges/${challenge.id}/leaderboard`)).data.items.length, 1);
      // Revoke the viewer after publication, force a real refetch via locale.
      await api(teacher, `/classes/${classId}/members/${members[0].id}`, 'PATCH', { status: 'revoked' });
      await accessMatrix(student, 403);
      await studentPage.evaluate(`document.querySelector('button[aria-label="English"]').click()`);
      await studentPage.wait('!document.body.innerText.includes("Lời giải riêng V2-P2-04") && !document.body.innerText.includes("100.00") && document.querySelector("[role=alert]")');
      assert.equal(await studentPage.evaluate('document.body.innerText.includes("Lời giải riêng V2-P2-04")'), false);
      assert.equal(await studentPage.evaluate('document.body.innerText.includes("100.00")'), false);
      await studentPage.shot('revoked-after-publication');
      assert.equal((await api(student, '/me/progress')).data.totalXp, 10);
      assert.equal(await conn.db.collection('challengeattempts').countDocuments({ userId: student.id, status: 'submitted' }), 1);
      record('Reapprove/leave/current-membership ranking; revoked browser clears cached results', { pass: true, validXpRetained: 10 });
      await teacherPage.goto('/teacher?tab=challenges');
      await teacherPage.wait('document.body.innerText.includes("Đã khóa đề")');
      await teacherPage.click('Bảng xếp hạng');
      await teacherPage.wait('document.body.innerText.includes("Chưa có bài nộp")');
      await teacherPage.shot('teacher-current-membership-empty');
      record('Teacher sees empty ranking after all submitted members lose permission', { pass: true });
    }
    if (probe) {
      const early = await api(student, `/challenges/${challenge.id}/leaderboard`, 'GET', undefined, null, { 'x-test-as-of-date': new Date(now.getTime() + 1200000).toISOString() });
      record('Client forged future publication header in development', { status: early.status, bypass: early.data?.isPublished === true });
    }
    evidence.success = true;
  } catch (error) {
    evidence.success = false;
    evidence.failure = error.message;
    throw error;
  } finally {
    const cleanupErrors = [];
    const clean = async (name, action) => { try { await action(); } catch (error) { cleanupErrors.push({ name, message: error.message }); } };
    if (browser) await clean('browser', async () => { evidence.cleanup.browser = await browser.close(); });
    if (web) web.kill();
    if (app) await clean('api', () => app.close());
    let revoked = 0;
    for (const sessionId of sessions) await clean('clerk-session', async () => { await clerk.sessions.revokeSession(sessionId); revoked++; });
    evidence.cleanup.clerkSessionsRevoked = revoked;
    const { v2: cloudinary } = require('cloudinary');
    let destroyedAssets = 0;
    for (const publicId of cloudAssets) await clean('cloudinary-asset', async () => {
      const destroyed = await cloudinary.uploader.destroy(publicId, { resource_type: 'video', type: 'authenticated', invalidate: true });
      assert.ok(['ok', 'not found'].includes(destroyed.result));
      destroyedAssets++;
    });
    evidence.cleanup.cloudinaryAssetsDestroyed = destroyedAssets;
    await clean('database', async () => {
      assert.equal(conn.name, dbName); assertFixtureDatabase(dbName);
      await conn.dropDatabase(); evidence.cleanup.databaseDropped = true;
    });
    await clean('connection', () => conn.close());
    evidence.cleanup.errors = cleanupErrors;
    writeFileSync(resolve(`docs/validation/V2-P2-04-${probe ? 'probe' : 'runtime'}-evidence.json`), JSON.stringify(evidence, null, 2));
    if (!cleanupErrors.length) unlinkSync(ownershipFile);
    if (cleanupErrors.length && evidence.success) throw new Error('Fixture cleanup incomplete; see runtime evidence');
  }
}

if (process.argv[1] === resolve('.tools/v2-p204-runtime.mjs')) await runClassPermissions({ probe: process.argv.includes('--probe') });
