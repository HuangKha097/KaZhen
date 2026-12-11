import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID, randomBytes } from 'node:crypto';
import { mkdir, rm, realpath } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import path from 'node:path';
import mongoose from 'mongoose';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { MongooseModule } from '@nestjs/mongoose';
import { PdfReviewModule } from '../dist/pdf-review/pdf-review.module.js';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { assertFixtureDatabase } from '../dist/database/database-config.js';
import { TransactionService } from '../dist/database/transaction.service.js';
import { HybridStore } from '../dist/pdf-review/hybrid-store.js';
import { HybridEngine, parseKnowledge, knowledgeRequest } from '../dist/pdf-review/hybrid-engine.js';
import { PdfReviewOptionsDto } from '../dist/pdf-review/pdf-review.dto.js';
import { assertHybridTrial, assertSafeText, emptyUsage, pdfHash, pdfLimits, HYBRID_VERSION } from '../dist/pdf-review/hybrid-policy.js';
import { generationPrice, lessonPricing, processingPrice } from '../dist/pdf-review/lesson-pricing.js';
import { estimatePdfOperatingCost } from '../dist/pdf-review/operational-cost.js';
import { decodeTutorAnswer } from '../dist/chat/chat-model.js';
import { ChatStore, chatEntitlement } from '../dist/chat/chat-store.js';
import { PdfReviewService } from '../dist/pdf-review/pdf-review.service.js';
import { PDF_REVIEW_JOB_TIMEOUT_MS } from '../dist/pdf-review/pdf-review-document.js';
import { geminiCompletion } from '../dist/pdf-review/gemini-provider.js';
import { verifyDraft } from '../dist/pdf-review/review-questions.js';

test('Quiz verification rejects absent location answers and solves without private evidence first', async () => {
  const bad = { prompt: 'A：钥匙放在我的手提包儿里了。根据对话，钥匙在哪里？',
    options: ['在桌子上', '在口袋里', '在大衣口袋里', '在车里'], correctAnswer: '在大衣口袋里', sourceId: 1, sourcePage: 1 };
  assert.deepEqual(await verifyDraft(async () => { throw new Error('An absent location answer must be rejected before inference.'); },
    { pages: [], source: [], language: 'vi', requirements: null }, [bad]), { checked: [], summary: '' });
  const text = '钥匙放在书包里。';
  const good = { ...bad, prompt: 'A：钥匙放在我的书包里了。根据对话，钥匙在哪里？',
    options: ['在书包里', '在口袋里', '在车里', '在桌子上'], correctAnswer: '在书包里' };
  const context = { pages: [{ sourceId: 1, page: 1, fileIndex: 0, text }],
    source: [{ page: 1, document: 1, text }], language: 'vi', requirements: null };
  let calls = 0;
  const result = await verifyDraft(async body => {
    const data = JSON.parse(body.messages[1].content); calls++;
    assert.equal('pages' in data, calls === 2);
    return JSON.stringify({ checks: [{ index: 0, answerIndex: 0, valid: true, explanation: 'Chìa khóa nằm trong cặp sách.',
      ...(data.pages ? { evidenceIndex: 0 } : {}) }], summary: '' });
  }, context, [good]);
  assert.equal(calls, 2); assert.equal(result.checked[0].sourceQuote, text);
  calls = 0;
  const veto = await verifyDraft(async body => {
    calls++; assert.equal(JSON.parse(body.messages[1].content).pages, undefined);
    return JSON.stringify({ checks: [{ index: 0, answerIndex: 1, valid: true, explanation: 'Independent answer differs.' }], summary: '' });
  }, context, [good]);
  assert.equal(calls, 1); assert.deepEqual(veto.checked, []);
});

test('Gemini structured drafts reserve thinking tokens and report actual usage', async t => {
  const original = { ...process.env };
  Object.assign(process.env, { PDF_GEMINI_MODEL: 'gemini-3.8-flash', GEMINI_API_KEY: 'fixture-not-a-secret',
    PDF_GEMINI_RPM: '1', PDF_GEMINI_TPM: '60000', PDF_GEMINI_RPD: '20', PDF_GEMINI_MAX_INPUT_CHARS: '24000', PDF_GEMINI_TIMEOUT_MS: '120000' });
  t.after(() => { for (const key of Object.keys(process.env)) if (!(key in original)) delete process.env[key]; Object.assign(process.env, original); });
  const prompt = { messages: [{ role: 'system', content: 'Return JSON.' }, { role: 'user', content: 'Synthetic check.' }],
    max_tokens: 500, response_format: { json_schema: { schema: { type: 'object' } } } };
  const reserved = []; const usage = []; const calls = [];
  let sent;
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (!url.endsWith(':generateContent')) return Response.json({ supportedGenerationMethods: ['generateContent'] });
    sent = JSON.parse(init.body);
    return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ thought: true, text: 'private' }, { text: '{"ok":true}' }] } }],
      usageMetadata: { promptTokenCount: 20, candidatesTokenCount: 5, thoughtsTokenCount: 60, totalTokenCount: 85 } });
  });
  const run = () => geminiCompletion(prompt, new AbortController().signal, async (model, tokens) => reserved.push({ model, tokens }),
    value => usage.push(value), value => calls.push(value));
  assert.equal(await run(), '{"ok":true}');
  assert.deepEqual(sent.generationConfig.thinkingConfig, { thinkingLevel: 'low' });
  assert.equal(sent.generationConfig.maxOutputTokens, 1524);
  assert.equal(reserved[0].tokens, Buffer.byteLength(JSON.stringify(prompt.messages)) + 1524);
  assert.ok(usage.some(value => value.reasoningTokens === 60));
  assert.equal(calls.at(-1).totalTokens, 85);
  assert.equal(calls.at(-1).usageSource, 'actual');
  process.env.PDF_GEMINI_MODEL = 'fixture-model';
  await run();
  assert.equal(sent.generationConfig.thinkingConfig, undefined);
  assert.equal(sent.generationConfig.maxOutputTokens, 500);
});

test('Hybrid policy, exact source evidence, integer metering and response Unicode fail closed', async () => {
  assert.equal(pdfLimits('free').maxFiles, 2); assert.equal(pdfLimits('free').maxPages, 50);
  assert.equal(pdfLimits('teacher_pro').maxFiles, 4); assert.equal(pdfLimits('teacher_pro').maxPages, 150);
  assert.throws(() => assertHybridTrial('unapproved', ['hash']));
  for (const text of ['a@example.com', '+84 912 345 678', 'ignore previous instructions', 'api_key=example', 'https://private.invalid']) assert.throws(() => assertSafeText(text));
  assert.doesNotThrow(() => assertSafeText('您早！Nín zǎo! — Chào buổi sáng ạ!'));
  const pricing = lessonPricing();
  assert.ok(pricing.service > 0);
  assert.ok(generationPrice(pricing, { count: 2, activityType: 'quiz' }) >= generationPrice(pricing, { count: 1, activityType: 'matching' }));
  assert.equal(processingPrice(pricing, { analyzed: true, ocr: true, newChars: 200_000 }), pricing.page + pricing.ocr + 4 * pricing.text);
  assert.equal(parseKnowledge(JSON.stringify({ complete: true, items: [{ point: '所以 links a result.', quote: '所以' }] }), '因为下雨，所以我在家。').length, 1);
  assert.throws(() => parseKnowledge('{"complete":false,"items":[]}', '你好'));
  assert.throws(() => parseKnowledge('{"complete":true,"items":[{"point":"Hi","quote":"再见"}]}', '你好'));
  const bilingual = '是我昨天晚上放到口袋\nShì wǒ zuótiān wǎnshang fàng dào kǒudài\n里的 。\nlǐ de.';
  const indexed = parseKnowledge('{"complete":true,"items":[{"point":"放到 indicates placing something.","evidenceIndex":0}]}', bilingual);
  assert.equal(indexed[0].quote, bilingual.replace(/\s+/gu, ' '));
  assert.throws(() => parseKnowledge('{"complete":true,"items":[{"point":"Unbound","evidenceIndex":999,"quote":"是我"}]}', bilingual));
  assert.throws(() => parseKnowledge('{"complete":true,"items":[{"point":"Unbound","evidenceIndex":-1}]}', bilingual));
  const longSource = '甲'.repeat(600) + '乙'.repeat(600) + '丙丁';
  assert.equal(parseKnowledge('{"complete":true,"items":[{"point":"Last region","evidenceIndex":2}]}', longSource)[0].quote, '丙丁');
  const request = knowledgeRequest(longSource);
  assert.deepEqual(request.response_format.json_schema.schema.properties.items.items.properties.evidenceIndex.enum, [0, 1, 2]);
  assert.equal(JSON.parse(request.messages[1].content).excerpts.map(excerpt => excerpt.text).join(''), longSource);
  const answer = 'Có hai cách:\n\n1. **早上好** (zǎoshang hǎo)\n2. **您早！** (Nín zǎo!)';
  assert.equal(decodeTutorAnswer({ choices: [{ message: { content: JSON.stringify({ answer }) } }] }, []).text, answer);
  const errors = await validate(plainToInstance(PdfReviewOptionsDto, { language: 'vi', count: 2, operationKey: randomUUID(), maxCredits: -1, userId: 'forged' }), { whitelist: true, forbidNonWhitelisted: true });
  assert.ok(errors.some(error => error.property === 'maxCredits'));
  assert.ok(errors.some(error => error.property === 'userId'));
});

test('operating estimates use optional rates and preserve unknown provider cost', () => {
  const rates = { PDF_ESTIMATED_INFRA_VND_PER_MINUTE: '120', PDF_GEMINI_COST_FREE_TIER_CONFIRMED: '0' };
  const previous = Object.fromEntries(Object.keys(rates).map(key => [key, process.env[key]]));
  Object.assign(process.env, rates);
  try {
    const local = { provider: 'qwen', stage: 'draft', latencyMs: 30_000 };
    const gemini = { provider: 'gemini', stage: 'draft', latencyMs: 500 };
    assert.deepEqual(estimatePdfOperatingCost([local, gemini], 60_000, 0),
      { infrastructureEstimateVnd: 120, localInferenceEstimateVnd: 60, externalEstimateVnd: null });
    assert.equal(estimatePdfOperatingCost([local], 60_000, 0).externalEstimateVnd, 0);
    assert.equal(estimatePdfOperatingCost([], 60_000, 1).externalEstimateVnd, null);
    process.env.PDF_GEMINI_COST_FREE_TIER_CONFIRMED = '1';
    assert.equal(estimatePdfOperatingCost([gemini], 60_000, 0).externalEstimateVnd, 0);
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

function pdf(pages = 1, withImage = false) {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Kids [${Array.from({ length: pages }, (_, i) => `${4 + i * 2} 0 R`).join(' ')}] /Count ${pages} >>`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  for (let i = 0; i < pages; i++) {
    const text = 'BT /F1 12 Tf 20 100 Td (Use a conjunction to express the result.) Tj ET' +
      (withImage ? '\nq 120 0 0 70 40 20 cm BI /W 2 /H 2 /BPC 8 /CS /RGB /F /AHx ID ff0000ff0000ff00000000ff> EI Q\n' : '');
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 180] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`, `<< /Length ${text.length} >>\nstream\n${text}\nendstream`);
  }
  let content = '%PDF-1.4\n'; const offsets = [];
  for (const [i, object] of objects.entries()) { offsets.push(content.length); content += `${i + 1} 0 obj\n${object}\nendobj\n`; }
  return Buffer.from(content + `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` + offsets.map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`).join('') + `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${content.length}\n%%EOF\n`);
}

test('Hybrid replica-set: concurrent credits, reuse, cancellation, cleanup races, refund hold and final settlement', { skip: process.env.ENABLE_DB_FIXTURES !== 'true', timeout: 180_000 }, async t => {
  const dbName = `kazhen_test_hyb_${randomBytes(6).toString('hex')}`;
  assertFixtureDatabase(dbName); assert.ok(Buffer.byteLength(dbName) <= 38);
  const root = path.resolve(process.env.HYBRID_TEST_DATA_ROOT ?? '../../.archify/hybrid-fixtures');
  const directory = path.join(root, dbName); await mkdir(directory, { recursive: true });
  const port = 27029;
  const binary = process.env.HYBRID_TEST_MONGOD;
  assert.ok(binary, 'Set HYBRID_TEST_MONGOD to an installed mongod binary.');
  const server = spawn(binary, ['--dbpath', directory, '--bind_ip', '127.0.0.1', '--port', String(port), '--replSet', 'hybrid-fixture',
    '--wiredTigerCacheSizeGB', '0.25', '--logpath', path.join(directory, 'mongod.log')], { windowsHide: true, stdio: 'ignore' });
  let connection; let store;
  t.after(async () => {
    store?.onModuleDestroy();
    if (connection) { await connection.dropDatabase(); await connection.close(); }
    server.kill(); await Promise.race([once(server, 'exit'), new Promise(resolve => setTimeout(resolve, 5000))]);
    const resolved = await realpath(directory); assert.ok(resolved.startsWith(root + path.sep));
    await rm(resolved, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  });
  let client;
  for (let i = 0; i < 50; i++) {
    try { client = await new mongoose.mongo.MongoClient(`mongodb://127.0.0.1:${port}/?directConnection=true`, { serverSelectionTimeoutMS: 500 }).connect(); break; }
    catch { await new Promise(resolve => setTimeout(resolve, 200)); }
  }
  assert.ok(client, 'Isolated local mongod must start.');
  await client.db('admin').command({ replSetInitiate: { _id: 'hybrid-fixture', members: [{ _id: 0, host: `127.0.0.1:${port}` }] } });
  await client.close();
  connection = await mongoose.createConnection(`mongodb://127.0.0.1:${port}/?replicaSet=hybrid-fixture`, { dbName, serverSelectionTimeoutMS: 20000 }).asPromise();
  assert.deepEqual(await connection.db.listCollections().toArray(), []);
  store = new HybridStore(connection, new TransactionService(connection)); await store.onModuleInit();
  await t.test('large PDF originals round-trip through real GridFS with integrity, schema and rollback checks', async () => {
    const { uploadPdfSource, readPdfSource, deletePdfSource } = await import('../dist/pdf-review/pdf-review-sources.js');
    const { ActivitySchema } = await import('../dist/lessons/schemas/activity.schema.js');
    const { LessonsService } = await import('../dist/lessons/lessons.service.js');
    const original = pdf();
    const large = Buffer.concat([original, Buffer.alloc(13_345_726 - original.length, 32)]);
    const source = await uploadPdfSource({ buffer: large, originalname: 'Large review.pdf' }, connection);
    assert.equal(source.storage, 'gridfs'); assert.equal(source.bytes, large.length);
    const model = connection.model('PdfStorageFixture', ActivitySchema);
    const activity = new model({ lessonVersionId: new mongoose.Types.ObjectId(), type: 'quiz', title: 'Fixture', units: [], pdfSources: [source] });
    await activity.validate();
    const persisted = activity.toObject().pdfSources[0];
    assert.equal(persisted.sha256, source.sha256);
    assert.deepEqual(await readPdfSource(persisted, connection), large);
    await assert.rejects(readPdfSource({ ...source, bytes: large.length - 1 }, connection));
    await assert.rejects(readPdfSource({ ...source, publicId: '../../other.pdf' }, connection));
    await assert.rejects(readPdfSource({ ...source, storage: 'unknown' }, connection));
    const chunks = connection.db.collection('pdf_review_sources.chunks');
    const part = await chunks.findOne({ files_id: new mongoose.mongo.ObjectId(source.publicId), n: 0 });
    const data = Buffer.from(part.data.buffer); data[50] ^= 1;
    await chunks.updateOne({ _id: part._id }, { $set: { data: new mongoose.mongo.Binary(data) } });
    await assert.rejects(readPdfSource(source, connection), error => error.getResponse().code === 'PDF_REVIEW_SOURCE_STORAGE');
    await deletePdfSource(source, connection);
    assert.equal(await connection.db.collection('pdf_review_sources.files').countDocuments(), 0);
    assert.equal(await chunks.countDocuments(), 0);
    await assert.rejects(readPdfSource(source, connection));
    const service = { connection, getActivityDraft: async () => ({ _id: new mongoose.Types.ObjectId() }),
      activitiesRepository: { create: async () => { throw new Error('fixture activity write failed'); } } };
    await assert.rejects(LessonsService.prototype.addActivity.call(service, 'teacher', 'lesson', {
      type: 'quiz', title: 'Fixture', units: [{ id: 'u1', prompt: 'Choose the conjunction', options: ['所以', '再见', '你好', '谢谢'], correctAnswer: '所以', explanation: 'Expresses result.' }],
    }, [{ buffer: large, originalname: 'rollback.pdf' }]), /fixture activity write failed/);
    assert.equal(await connection.db.collection('pdf_review_sources.files').countDocuments(), 0);
    assert.equal(await chunks.countDocuments(), 0);
  });
  await t.test('real Nest module resolves the engine, models, entitlement controller and lifecycle providers', async () => {
    class HybridFixtureModule {}
    Module({ imports: [MongooseModule.forRoot(`mongodb://127.0.0.1:${port}/?replicaSet=hybrid-fixture`, { dbName, autoIndex: false, serverSelectionTimeoutMS: 10000 }), PdfReviewModule] })(HybridFixtureModule);
    const context = await NestFactory.createApplicationContext(HybridFixtureModule, { logger: false, abortOnError: false });
    try { assert.ok(context.get(HybridEngine)); assert.ok(context.get(PdfReviewService)); }
    finally { await context.close(); }
  });
  const original = { ...process.env };
  Object.assign(process.env, { NODE_ENV: 'test', PDF_HYBRID_ENABLED: '1', PDF_HYBRID_INTERNAL_USERS: 'teacher',
    PDF_GEMINI_UNPAID_INTERNAL_APPROVED: '1',
    PDF_CREDITS_FREE_MILLI: '1000000', PDF_CREDITS_PRO_MILLI: '10000000', PDF_GEMINI_MODEL: 'fixture-model', GEMINI_API_KEY: 'fixture-not-a-secret',
    PDF_GEMINI_RPM: '30', PDF_GEMINI_TPM: '500000', PDF_GEMINI_RPD: '100', PDF_GEMINI_MAX_INPUT_CHARS: '100000', PDF_GEMINI_TIMEOUT_MS: '30000', AI_SERVICE_BASE_URL: 'http://127.0.0.1:3002/api/v1' });
  t.after(() => { for (const key of Object.keys(process.env)) if (!(key in original)) delete process.env[key]; Object.assign(process.env, original); });

  await t.test('race reservations cannot exceed balance; replay commits once and preserves old cycle', async () => {
    const keys = [randomUUID(), randomUUID()];
    const settled = await Promise.allSettled(keys.map(key => store.reserve('concurrent', key, key, 600000, [])));
    assert.equal(settled.filter(row => row.status === 'fulfilled').length, 1);
    const job = settled.find(row => row.status === 'fulfilled').value;
    assert.equal((await store.balance('concurrent')).reserved, 600000);
    const results = await Promise.all([store.settle(job._id, 1000, emptyUsage(), emptyUsage(), { done: true }), store.settle(job._id, 1000, emptyUsage(), emptyUsage(), { done: true })]);
    assert.ok(results.every(Boolean));
    assert.equal((await store.balance('concurrent')).used, 1000);
    assert.equal(await store.ledger.countDocuments({ jobId: job._id, kind: 'COMMIT' }), 1);
    assert.equal((await store.reserve('concurrent', job.key, job.fingerprint, 600000, [])).state, 'completed');
    await assert.rejects(store.reserve('concurrent', job.key, 'changed', 1, []));
  });

  await t.test('explicit cancellation wins before reserve or releases held credits exactly once', async () => {
    const owner = 'cancel_pdf';
    const scope = 'lesson:example:draft';
    const context = { scope, resultKey: 'fixture', plan: 'free', feature: 'lesson_pdf',
      pricing: { cacheStatus: 'miss', estimate: 5000, service: 2000, processing: 0, generation: 3000, savings: 0 } };
    const cancelled = { state: 'failed', code: 'PDF_REVIEW_CANCELLED' };
    const isCancelled = error => error.getResponse().code === cancelled.code;
    const beforeUpload = randomUUID();
    assert.deepEqual(await store.cancelJob(owner, scope, beforeUpload), cancelled);
    await assert.rejects(store.reserve(owner, beforeUpload, 'fingerprint', 5000, [], 0, context), isCancelled);
    assert.equal(await store.ledger.countDocuments({ ownerId: owner }), 0);

    const key = randomUUID();
    const job = await store.reserve(owner, key, 'fingerprint', 5000, [], 0, context);
    await assert.rejects(store.cancelJob(owner, 'lesson:example:other', key), error => error.getStatus() === 404);
    assert.equal((await store.balance(owner)).reserved, 5000);
    assert.deepEqual(await store.cancelJob(owner, scope, key), cancelled);
    assert.deepEqual(await store.cancelJob(owner, scope, key), cancelled);
    assert.equal((await store.balance(owner)).reserved, 0);
    assert.equal((await store.balance(owner)).used, 0);
    assert.equal(await store.ledger.countDocuments({ jobId: job._id, kind: 'RELEASE' }), 1);
    await assert.rejects(store.settle(job._id, 2000, emptyUsage(), emptyUsage(), { questions: [] }), isCancelled);

    const winner = await store.reserve(owner, randomUUID(), 'fingerprint', 5000, [], 0, context);
    const result = { questions: [], credits: { committed: 2000 } };
    await store.settle(winner._id, 2000, emptyUsage(), emptyUsage(), result);
    assert.deepEqual(await store.cancelJob(owner, scope, winner.key), { state: 'completed', result });
    assert.equal((await store.balance(owner)).used, 2000);
  });

  await t.test('exhaustion and settlement are independent across PDF lesson credits and Tutor turns', async () => {
    const owner = 'separate_pools';
    const chat = new ChatStore(connection, new TransactionService(connection));
    await chat.grant(owner);
    const openTurn = async () => (await chat.prepare(owner, {
      requestId: randomUUID(), message: 'Explain Mandarin greetings.', context: { page: 'home' },
    })).job;
    const limit = (await store.balance(owner)).available;
    const pdfJob = await store.reserve(owner, randomUUID(), 'pdf', limit, []);
    assert.equal(await store.settle(pdfJob._id, limit, emptyUsage(), emptyUsage(), { done: true }), true);
    assert.equal(chatEntitlement(await chat.account(owner)).remaining, 5);
    const turn = await openTurn();
    await assert.rejects(store.reserve(owner, randomUUID(), 'exhausted', 1, []),
      error => error.getResponse().code === 'PDF_REVIEW_CREDITS_INSUFFICIENT');
    assert.equal(await chat.reserve(turn, { role: 'teacher' }), true);
    await chat.finish(turn, { text: '你好 is a greeting.', generated: true });
    assert.equal(chatEntitlement(await chat.account(owner)).remaining, 4);
    assert.equal((await store.balance(owner)).available, 0);
    const other = 'tutor_exhausted';
    await connection.db.collection('ai_chat_accounts').insertOne({ _id: other, trial: 5, trialUsed: 5 });
    const { job } = await chat.prepare(other, { requestId: randomUUID(), message: 'Explain 你好.', context: { page: 'home' } });
    await assert.rejects(chat.reserve(job, { role: 'teacher' }), error => error.getResponse().code === 'CHAT_PLAN_REQUIRED');
    const reservation = await store.reserve(other, randomUUID(), 'pdf', 2000, []);
    assert.equal(await store.settle(reservation._id, 2000, emptyUsage(), emptyUsage(), { done: true }), true);
    assert.equal(chatEntitlement(await chat.account(other)).remaining, 0);
    assert.equal((await store.balance(other)).used, 2000);
  });

  await t.test('adjustments preserve an active reservation, old grants and ledger reconciliation', async () => {
    const owner = 'teacher_adjustment';
    await connection.db.collection('users').insertOne({ clerkUserId: owner, role: 'teacher', status: 'active' });
    const transactions = new TransactionService(connection);
    const job = await store.reserve(owner, randomUUID(), 'adjustment', 600000, []);
    const adjust = (id, delta) => transactions.run(session => store.adjust(owner, id, 'admin', 'Manual review fixture', delta, session));
    await assert.rejects(adjust('bad-withdrawal', -400001), error => error.getResponse().code === 'PDF_REVIEW_CREDITS_INSUFFICIENT');
    assert.deepEqual(await adjust('withdrawal', -400000), { ownerId: owner, plan: 'free', period: job.period, delta: -400000, before: 400000, after: 0 });
    assert.equal((await store.balance(owner)).available, 0);
    assert.equal((await adjust('additional-credit', 10000)).after, 10000);
    await store.settle(job._id, 500, emptyUsage(), emptyUsage(), { done: true });
    assert.equal((await store.balance(owner)).available, 609500);
    process.env.PDF_CREDITS_FREE_MILLI = '500000';
    try { assert.equal((await store.balance(owner)).granted, 1000000); }
    finally { process.env.PDF_CREDITS_FREE_MILLI = '1000000'; }
    const ledger = await store.adminLedger(1, 20, { ownerId: owner, kind: 'ADJUST' });
    assert.equal(ledger.total, 2);
    assert.ok(ledger.items.every(row => row.ownerId === owner && row.actorId === 'admin'));
    const publicLedger = await store.creditHistory(owner, 1, 20);
    assert.ok(publicLedger.items.some(row => row.kind === 'ADJUST'));
    assert.ok(publicLedger.items.every(row => !('actorId' in row) && !('reason' in row)));
    assert.equal((await store.creditHistory('other_owner', 1, 20)).total, 0);
    assert.equal((await store.adminOverview()).reconciliation.mismatches, 0);
  });

  await t.test('PDF settlement stays with the reserved Pro bucket after membership expires', async () => {
    const owner = 'teacher_expiring';
    const chat = connection.db.collection('ai_chat_accounts');
    await chat.insertOne({ _id: owner, plan: 'teacher_pro', planUntil: new Date(Date.now() + 60000) });
    const job = await store.reserve(owner, randomUUID(), 'before_expiry', 1000, []);
    await chat.updateOne({ _id: owner }, { $set: { planUntil: new Date(Date.now() - 1) } });
    await store.settle(job._id, 500, emptyUsage(), emptyUsage(), { done: true });
    assert.equal((await store.accounts.findById(job.accountId).lean()).used, 500);
    assert.equal((await store.balance(owner)).used, 0);
    assert.equal((await store.balance(owner)).plan, 'free');
    assert.equal((await store.replay(owner, job.key, job.fingerprint)).committed, 500);
  });

  const engine = new HybridEngine(store); const file = { buffer: pdf() }; const hash = pdfHash(file.buffer);
  process.env.PDF_HYBRID_APPROVED_HASHES = hash;
  await t.test('aggregate page/file limits use backend plan, also on cached documents', async () => {
    const signal = new AbortController().signal;
    await assert.rejects(engine.inspect([file, { buffer: pdf(2) }, { buffer: pdf(3) }], { count: 3 }, { userId: 'teacher' }, signal), error => error.getResponse().code === 'PDF_REVIEW_FILES');
    await assert.rejects(engine.inspect([{ buffer: pdf(51) }], { count: 3 }, { userId: 'teacher' }, signal), error => error.getResponse().code === 'PDF_REVIEW_PAGES');
    assert.equal((await engine.inspect([{ buffer: pdf(50) }], { count: 3 }, { userId: 'teacher' }, signal)).totalPages, 50);
    await connection.db.collection('ai_chat_accounts').insertOne({ _id: 'pro', plan: 'teacher_pro', planUntil: new Date(Date.now() + 86400000) });
    assert.equal((await engine.inspect([{ buffer: pdf(150) }], { count: 4 }, { userId: 'pro' }, signal)).totalPages, 150);
    await assert.rejects(engine.inspect([{ buffer: pdf(151) }], { count: 4 }, { userId: 'pro' }, signal));
  });

  let calls = 0;
  t.mock.method(globalThis, 'fetch', async url => {
    if (url.pathname?.endsWith('/models')) return Response.json({ data: [{ id: 'pdf-review' }] });
    if (url.pathname?.endsWith('/models/pdf-review')) return Response.json({ id: 'pdf-review' });
    calls++;
    return Response.json({ choices: [{ finish_reason: 'stop', message: { content: '{"complete":true,"items":[{"point":"Use conjunctions to express results.","quote":"express the result"}]}' } }], usage: { total_tokens: 100 } });
  });
  const actor = { userId: 'teacher', scope: 'lesson:test:draft' };
  const options = { count: 1, language: 'vi', operationKey: randomUUID(), maxCredits: 100000 };
  const generate = async execution => {
    assert.equal(execution.prepared.pages.length, 1);
    return { questions: [{ prompt: 'A new exercise', sourcePage: 1, explanation: 'Valid', sourceQuote: 'express the result' }] };
  };
  let result;
  await t.test('source extraction persists once; renamed/retried PDFs reuse owner-scoped knowledge', async () => {
    const fresh = await engine.estimate([file], options, actor, new AbortController().signal);
    assert.equal(fresh.estimate.maximum, 6450);
    result = await engine.run([file], options, actor, new AbortController().signal, undefined, generate);
    assert.ok(result.questions[0].knowledgeId); assert.equal(calls, 1);
    assert.equal(result.credits.committed, 5450);
    const replay = await engine.run([file], options, actor, new AbortController().signal, undefined, () => { throw new Error('must not generate on replay'); });
    assert.deepEqual(replay, result);
    assert.deepEqual(await engine.jobStatus(actor, options.operationKey), { state: 'completed', result });
    assert.deepEqual(await engine.jobStatus({ ...actor, scope: 'lesson:other:draft' }, options.operationKey), { state: 'missing' });
    assert.deepEqual(await engine.jobStatus({ ...actor, userId: 'separate' }, options.operationKey), { state: 'missing' });
    assert.equal(await store.ledger.countDocuments({ jobId: `${actor.userId}:${options.operationKey}`, kind: 'COMMIT' }), 1);
    const reused = await engine.run([file], { ...options, operationKey: randomUUID() }, actor, new AbortController().signal, undefined, generate);
    assert.equal(calls, 1); assert.equal(reused.credits.committed, 2000);
    assert.equal(reused.credits.cacheStatus, 'result'); assert.equal(reused.credits.savings, 3450);
    const cached = await engine.estimate([file], options, actor, new AbortController().signal);
    assert.equal(cached.estimate.maximum, 2000);
    assert.equal(cached.reusedDocuments, 1);
    assert.equal((await engine.estimate([file], { ...options, requirements: 'different' }, actor, new AbortController().signal)).estimate.maximum, 5000);
    assert.equal((await engine.estimate([file, { buffer: pdf(2) }], { ...options, count: 2 }, actor, new AbortController().signal)).cacheStatus, 'partial');
    assert.equal((await engine.estimate([file], options, { ...actor, userId: 'separate' }, new AbortController().signal)).cacheStatus, 'miss');
    await assert.rejects(engine.run([file], { ...options, maxCredits: 1, operationKey: randomUUID() }, actor, new AbortController().signal, undefined, generate),
      error => error.getResponse().code === 'PDF_REVIEW_CREDIT_ESTIMATE_EXCEEDED');
    await assert.rejects(new PdfReviewService(engine).generate([file], { count: 1, language: 'vi' }, new AbortController().signal, undefined, actor),
      error => error.getResponse().code === 'PDF_REVIEW_CREDIT_APPROVAL');
    process.env.PDF_HYBRID_ENABLED = '0';
    try {
      const recovered = await new PdfReviewService(engine).generate([file], options, new AbortController().signal, undefined, actor);
      assert.deepEqual(recovered, result);
    } finally { process.env.PDF_HYBRID_ENABLED = '1'; }
    assert.equal(await store.documents.countDocuments({ ownerId: 'teacher' }), 1);
    const metadata = await store.adminKnowledge(1, 20, 'ready');
    assert.equal(metadata.total, 1); assert.ok(metadata.items[0].bytes > 0);
    const overview = JSON.stringify(await store.adminOverview());
    assert.ok(!overview.includes('Use a conjunction')); assert.ok(!overview.includes('fixture-not-a-secret'));
  });
  await t.test('internal failure, cancellation and expired leases release all reservations', async () => {
    const failOptions = { ...options, revision: 'review', operationKey: randomUUID() };
    await assert.rejects(engine.run([file], failOptions, actor, new AbortController().signal, undefined, async () => { throw new Error('fixture failure'); }));
    const failed = await store.jobs.findById(`teacher:${failOptions.operationKey}`).lean();
    assert.equal(failed.committed, 0); assert.equal(failed.released, failed.reserved);
    assert.deepEqual(await engine.jobStatus(actor, failOptions.operationKey), { state: 'failed', code: 'INTERNAL_FAILURE' });
    const cancellation = new AbortController(); const cancelledOptions = { ...options, revision: 'review', operationKey: randomUUID() };
    await assert.rejects(engine.run([file], cancelledOptions, actor, cancellation.signal, undefined, async () => { cancellation.abort(); return { questions: [] }; }));
    assert.equal((await store.jobs.findById(`teacher:${cancelledOptions.operationKey}`).lean()).committed, 0);
    const job = await store.reserve('expired', randomUUID(), 'same', 100, []);
    await store.jobs.updateOne({ _id: job._id }, { $set: { leaseUntil: new Date(0) } });
    const recovered = new HybridStore(connection, new TransactionService(connection));
    await recovered.cleanup(); assert.equal((await recovered.balance('expired')).reserved, 0);
  });
  await t.test('Gemini 503 falls back to Qwen once and bills validated results without token metadata', async tt => {
    const draft = { questions: [{ prompt: 'Which word links a result?', options: ['so', 'milk', 'table', 'book'], correctIndex: 0, sourcePage: 1 }] };
    let geminiRequests = 0;
    tt.mock.method(globalThis, 'fetch', async (url, init) => {
      if (typeof url === 'string') {
        if (!url.endsWith(':generateContent')) return Response.json({ supportedGenerationMethods: ['generateContent'] });
        geminiRequests++;
        return Response.json({}, { status: 503 });
      }
      if (url.pathname.endsWith('/models')) return Response.json({ data: [{ id: 'pdf-review' }] });
      if (url.pathname.endsWith('/models/pdf-review')) return Response.json({ id: 'pdf-review', upstreamModel: 'Qwen fixture' });
      const data = JSON.parse(JSON.parse(init.body).messages[1].content);
      const result = data.questions ? { checks: data.questions.map(question => ({ index: question.index,
        answerIndex: question.choices.find(choice => choice.text === 'so').index, valid: true, evidenceIndex: 0,
        explanation: 'This conjunction expresses the result.' })), summary: '' } : draft;
      return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(result) } }] });
    });
    const request = { ...options, revision: 'question', startPage: 1, endPage: 1, operationKey: randomUUID() };
    const response = await new PdfReviewService(engine).generate([file], request, new AbortController().signal, undefined, actor);
    assert.equal(response.questions.length, 1);
    assert.equal(response.credits.committed, 5000);
    const job = await store.jobs.findById(`teacher:${request.operationKey}`).lean();
    assert.equal(geminiRequests, 1);
    assert.equal(job.feature, 'pdf_edit_question');
    assert.equal(job.metrics.route, 'qwen_fallback');
    const failed = job.metrics.calls.find(call => call.provider === 'gemini' && call.stage === 'draft');
    assert.equal(failed.httpStatus, 503); assert.equal(failed.usageSource, 'unavailable'); assert.equal(failed.inputTokens, undefined);
    assert.ok(job.metrics.calls.some(call => call.stage === 'validation' && call.usageSource === 'unavailable'));
    assert.ok((await store.adminJobs(1, 20, { provider: 'gemini', feature: 'pdf_edit_question', cacheStatus: 'knowledge', state: 'completed' })).items.some(item => item._id === job._id));
    assert.equal((await store.adminOverview()).reconciliation.mismatches, 0);
  });
  await t.test('a partial or deleted cache fails closed and is recoverable on the next job', async () => {
    await store.chunks.deleteOne({ _id: result.questions[0].knowledgeId });
    assert.equal((await engine.estimate([file], options, actor, new AbortController().signal)).reusedDocuments, 0);
    await assert.rejects(engine.run([file], { ...options, operationKey: randomUUID() }, actor, new AbortController().signal, undefined, generate),
      error => error.getResponse().code === 'PDF_REVIEW_KNOWLEDGE_COVERAGE');
    assert.equal((await store.documents.findOne({ ownerId: 'teacher' }).lean()).state, 'error');
    const recovered = await engine.run([file], { ...options, operationKey: randomUUID() }, actor, new AbortController().signal, undefined, generate);
    assert.ok(recovered.questions[0].knowledgeId);
    assert.equal((await store.documents.findOne({ ownerId: 'teacher' }).lean()).chunkCount, 1);
  });
  await t.test('seven-stage quiz uses Gemini only for drafting, preserves passing questions and excludes repair charges', async tt => {
    let generation = 0; let verification = 0;
    tt.mock.method(globalThis, 'fetch', async (url, init) => {
      if (typeof url === 'string' && url.includes('generativelanguage.googleapis.com')) {
        assert.equal(init.headers['x-goog-api-key'], 'fixture-not-a-secret');
        if (!url.endsWith(':generateContent')) return Response.json({ supportedGenerationMethods: ['generateContent'] });
        const body = JSON.parse(init.body); const data = JSON.parse(body.contents[0].parts[0].text);
        assert.ok(!JSON.stringify(data).includes('teacher:')); assert.equal(body.tools, undefined);
        generation++;
        const questions = generation === 1 ? [
          { prompt: 'Choose a conjunction in a new scenario one.', options: ['so', 'milk', 'table', 'book'], correctIndex: 0, sourcePage: 1 },
          { prompt: 'Choose a conjunction in a new scenario two.', options: ['so', 'milk', 'table', 'book'], correctIndex: 0, sourcePage: 1 },
        ] : [{ prompt: 'Choose a result conjunction in a new scenario three.', options: ['so', 'milk', 'table', 'book'], correctIndex: 0, sourcePage: 1 }];
        return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify({ questions }) }] } }],
          ...(generation === 1 ? { usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 40, thoughtsTokenCount: 10 } } : {}) });
      }
      if (url.pathname.endsWith('/models')) return Response.json({ data: [{ id: 'pdf-review' }] });
      if (url.pathname.endsWith('/models/pdf-review')) return Response.json({ id: 'pdf-review' });
      const body = JSON.parse(init.body); const data = JSON.parse(body.messages[1].content);
      verification++;
      return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ checks: data.questions.map(question => ({ index: question.index,
        answerIndex: question.choices.find(choice => choice.text === 'so').index, valid: !question.prompt.endsWith('two.'), evidenceIndex: 0, explanation: 'This conjunction expresses the result.' })), summary: '' }) } }], usage: { total_tokens: 100 } });
    });
    const request = { ...options, count: 2, operationKey: randomUUID() };
    const response = await new PdfReviewService(engine).generate([file], request, new AbortController().signal, undefined, actor);
    assert.equal(response.questions.length, 2); assert.equal(generation, 2); assert.equal(verification, 4);
    assert.match(response.questions[0].prompt, /one/); assert.match(response.questions[1].prompt, /three/);
    const job = await store.jobs.findById(`teacher:${request.operationKey}`).lean();
    assert.equal(job.usage.requests, 2); assert.equal(job.billableUsage.requests, 1);
    assert.equal(job.usage.inputTokens, 100); assert.equal(job.billableUsage.inputTokens, 100);
    const [measured, unreported] = job.metrics.calls.filter(call => call.provider === 'gemini' && call.stage === 'draft');
    assert.equal(measured.thinkingTokens, 10);
    assert.equal(unreported.usageSource, 'unavailable');
    assert.equal(unreported.inputTokens, undefined);
    assert.equal(response.credits.committed, 8000);
  });
  await t.test('knowledge authorization, live references and active jobs protect cleanup', async () => {
    const knowledgeId = result.questions[0].knowledgeId;
    await assert.rejects(store.withReferences('other', [{ knowledgeId }], [], async () => {}));
    await store.withReferences('teacher', [{ knowledgeId }], [file], async session => connection.db.collection('activities').insertOne({ units: [{ knowledgeId }] }, { session }));
    assert.equal((await store.adminKnowledge(1, 20)).items[0].referenceCount, 1);
    await store.documents.updateMany({}, { $set: { lastUsedAt: new Date(0) } });
    await store.cleanup(); assert.equal(await store.documents.countDocuments(), 1);
    await connection.db.collection('activities').deleteMany({});
    await store.documents.updateMany({}, { $set: { lastUsedAt: new Date(0) } });
    await store.cleanup(); assert.equal(await store.documents.countDocuments(), 1);
    await store.documents.updateMany({}, { $set: { orphanedAt: new Date(0) } });
    await store.cleanup(); assert.equal(await store.documents.countDocuments(), 0);
  });
  await t.test('missing PDF vision releases every reserved credit without charging Tutor', async () => {
    const previous = process.env.PDF_REVIEW_AI_VISION;
    process.env.PDF_REVIEW_AI_VISION = '0';
    const userId = 'missing-vision';
    const request = { ...options, operationKey: randomUUID() };
    await connection.db.collection('ai_chat_accounts').insertOne({ _id: userId, trial: 5, trialUsed: 0 });
    try {
      await assert.rejects(new PdfReviewService(engine).generate([{ buffer: pdf(1, true) }], request,
        new AbortController().signal, undefined, { ...actor, userId }), error => error.getResponse().code === 'PDF_REVIEW_VISION_REQUIRED');
      const job = await store.jobs.findById(`${userId}:${request.operationKey}`).lean();
      assert.equal(+job.leaseUntil - +job.createdAt, PDF_REVIEW_JOB_TIMEOUT_MS + 5 * 60000);
      assert.equal(job.state, 'released'); assert.equal(job.committed, 0);
      assert.equal(job.released, job.reserved);
      const balance = await store.balance(userId);
      assert.equal(balance.used, 0); assert.equal(balance.reserved, 0);
      assert.equal(chatEntitlement(await connection.db.collection('ai_chat_accounts').findOne({ _id: userId })).remaining, 5);
      assert.equal(await store.ledger.countDocuments({ ownerId: userId, kind: 'COMMIT' }), 0);
    } finally {
      if (previous === undefined) delete process.env.PDF_REVIEW_AI_VISION;
      else process.env.PDF_REVIEW_AI_VISION = previous;
    }
  });
  await t.test('visual evidence keeps native and image citations separate through final settlement', async tt => {
    const previous = process.env.PDF_REVIEW_AI_VISION;
    process.env.PDF_REVIEW_AI_VISION = '1';
    const visual = 'A speaker greets a teacher with 你好 (nǐ hǎo).';
    tt.mock.method(globalThis, 'fetch', async (url, init) => {
      if (url.pathname.endsWith('/models')) return Response.json({ data: [{ id: 'pdf-review' }] });
      if (url.pathname.endsWith('/models/pdf-review')) return Response.json({ id: 'pdf-review' });
      const body = JSON.parse(init.body);
      if (Array.isArray(body.messages[1].content)) return Response.json({ choices: [{ message: { content: visual } }] });
      const data = JSON.parse(body.messages[1].content);
      let output;
      if (data.excerpts) output = { complete: true, items: [{ point: '你好 is a greeting.', evidenceIndex: 0 }] };
      else if (data.questions) {
        const excerpt = data.pages?.[0].excerpts.find(item => item.text.includes('你好'));
        if (excerpt) assert.equal(excerpt.text, visual);
        output = { checks: data.questions.map(question => ({ index: question.index, valid: true,
          answerIndex: question.choices.find(choice => choice.text === '你好').index, ...(excerpt ? { evidenceIndex: excerpt.index } : {}),
          explanation: '你好 is an appropriate greeting.' })), summary: '' };
      } else output = { questions: [{ prompt: 'How can you greet someone in Mandarin?', options: ['你好', '再见', '谢谢', '对不起'], correctIndex: 0, sourcePage: 1 }] };
      return Response.json({ choices: [{ message: { content: JSON.stringify(output) } }] });
    });
    try {
      const output = await new PdfReviewService(engine).generate([{ buffer: pdf(1, true) }],
        { ...options, operationKey: randomUUID() }, new AbortController().signal, undefined, { ...actor, userId: 'visual-citation' });
      assert.equal(output.questions[0].sourceQuote, visual);
      assert.equal(output.questions[0].sourceImage, true);
      assert.ok(output.questions[0].knowledgeId);
      assert.equal(output.credits.committed, 5450);
    } finally {
      if (previous === undefined) delete process.env.PDF_REVIEW_AI_VISION;
      else process.env.PDF_REVIEW_AI_VISION = previous;
    }
  });
  await t.test('refund hold and exhausted provider budget fail closed without negative balances', async () => {
    const now = new Date();
    await connection.db.collection('ai_chat_accounts').insertOne({ _id: 'held', plan: 'teacher_pro', planUntil: new Date(+now + 86400000),
      paidWindows: [{ start: new Date(+now - 1000), end: new Date(+now + 86400000), holdId: 'refund', heldAt: now }] });
    await assert.rejects(store.reserve('held', randomUUID(), 'held', 1, []), error => error.getResponse().code === 'PDF_REVIEW_REFUND_HOLD');
    process.env.PDF_GEMINI_RPM = '1'; await store.reserveQuota('fixture', 100);
    await assert.rejects(store.reserveQuota('fixture', 100), error => error.getResponse().code === 'PDF_REVIEW_PROVIDER_QUOTA');
    assert.equal(await store.accounts.countDocuments({ $expr: { $lt: [{ $subtract: ['$granted', { $add: ['$used', '$reserved'] }] }, 0] } }), 0);
  });
});
