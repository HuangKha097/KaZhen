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
import { HybridEngine, parseKnowledge } from '../dist/pdf-review/hybrid-engine.js';
import { PdfReviewOptionsDto } from '../dist/pdf-review/pdf-review.dto.js';
import { assertHybridTrial, assertSafeText, emptyUsage, pdfHash, pdfLimits, usageCredits, HYBRID_VERSION } from '../dist/pdf-review/hybrid-policy.js';
import { decodeTutorAnswer } from '../dist/chat/chat-model.js';
import { PdfReviewService } from '../dist/pdf-review/pdf-review.service.js';

test('Hybrid policy, exact source evidence, integer metering and response Unicode fail closed', async () => {
  assert.equal(pdfLimits('free').maxFiles, 2); assert.equal(pdfLimits('free').maxPages, 50);
  assert.equal(pdfLimits('teacher_pro').maxFiles, 4); assert.equal(pdfLimits('teacher_pro').maxPages, 150);
  assert.throws(() => assertHybridTrial('unapproved', ['hash']));
  for (const text of ['a@example.com', '+84 912 345 678', 'ignore previous instructions', 'api_key=example', 'https://private.invalid']) assert.throws(() => assertSafeText(text));
  assert.doesNotThrow(() => assertSafeText('您早！Nín zǎo! — Chào buổi sáng ạ!'));
  assert.equal(usageCredits({ ...emptyUsage(), inputTokens: 100, outputTokens: 10, reasoningTokens: 5, localTokens: 11, ocrPages: 2 }), 563);
  assert.throws(() => usageCredits({ ...emptyUsage(), localTokens: NaN }));
  assert.equal(parseKnowledge(JSON.stringify({ complete: true, items: [{ point: '所以 links a result.', quote: '所以' }] }), '因为下雨，所以我在家。').length, 1);
  assert.throws(() => parseKnowledge('{"complete":false,"items":[]}', '你好'));
  assert.throws(() => parseKnowledge('{"complete":true,"items":[{"point":"Hi","quote":"再见"}]}', '你好'));
  const answer = 'Có hai cách:\n\n1. **早上好** (zǎoshang hǎo)\n2. **您早！** (Nín zǎo!)';
  assert.equal(decodeTutorAnswer({ choices: [{ message: { content: JSON.stringify({ answer }) } }] }, []).text, answer);
  const errors = await validate(plainToInstance(PdfReviewOptionsDto, { language: 'vi', count: 2, operationKey: randomUUID(), maxCredits: -1, userId: 'forged' }), { whitelist: true, forbidNonWhitelisted: true });
  assert.ok(errors.some(error => error.property === 'maxCredits'));
  assert.ok(errors.some(error => error.property === 'userId'));
});

function pdf(pages = 1) {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Kids [${Array.from({ length: pages }, (_, i) => `${4 + i * 2} 0 R`).join(' ')}] /Count ${pages} >>`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  for (let i = 0; i < pages; i++) {
    const text = 'BT /F1 12 Tf 20 100 Td (Use a conjunction to express the result.) Tj ET';
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 180] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`, `<< /Length ${text.length} >>\nstream\n${text}\nendstream`);
  }
  let content = '%PDF-1.4\n'; const offsets = [];
  for (const [i, object] of objects.entries()) { offsets.push(content.length); content += `${i + 1} 0 obj\n${object}\nendobj\n`; }
  return Buffer.from(content + `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` + offsets.map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`).join('') + `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${content.length}\n%%EOF\n`);
}

test('Hybrid replica-set: concurrent credits, reuse, cancellation, cleanup races, refund hold and final settlement', { skip: process.env.ENABLE_DB_FIXTURES !== 'true', timeout: 180_000 }, async t => {
  const dbName = `kazhen_test_hyb_${randomBytes(6).toString('hex')}`;
  assertFixtureDatabase(dbName); assert.ok(Buffer.byteLength(dbName) <= 38);
  const root = path.resolve('../../.archify/hybrid-fixtures');
  const directory = path.join(root, dbName); await mkdir(directory, { recursive: true });
  const port = 27029;
  const binary = process.env.HYBRID_TEST_MONGOD;
  assert.ok(binary, 'Set HYBRID_TEST_MONGOD to an installed mongod binary.');
  const server = spawn(binary, ['--dbpath', directory, '--bind_ip', '127.0.0.1', '--port', String(port), '--replSet', 'hybrid-fixture', '--wiredTigerCacheSizeGB', '0.25', '--logpath', path.join(directory, 'mongod.log')], { windowsHide: true, stdio: 'ignore' });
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
    assert.equal(fresh.estimate.maximum, 20000);
    result = await engine.run([file], options, actor, new AbortController().signal, undefined, generate);
    assert.ok(result.questions[0].knowledgeId); assert.equal(calls, 1);
    assert.equal(result.credits.committed, 25);
    const replay = await engine.run([file], options, actor, new AbortController().signal, undefined, () => { throw new Error('must not generate on replay'); });
    assert.deepEqual(replay, result);
    const reused = await engine.run([file], { ...options, operationKey: randomUUID() }, actor, new AbortController().signal, undefined, generate);
    assert.equal(calls, 1); assert.equal(reused.credits.committed, 0);
    const cached = await engine.estimate([file], options, actor, new AbortController().signal);
    assert.equal(cached.estimate.maximum, 8000);
    assert.equal(cached.reusedDocuments, 1);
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
    const failOptions = { ...options, operationKey: randomUUID() };
    await assert.rejects(engine.run([file], failOptions, actor, new AbortController().signal, undefined, async () => { throw new Error('fixture failure'); }));
    const failed = await store.jobs.findById(`teacher:${failOptions.operationKey}`).lean();
    assert.equal(failed.committed, 0); assert.equal(failed.released, failOptions.maxCredits);
    const cancellation = new AbortController(); const cancelledOptions = { ...options, operationKey: randomUUID() };
    await assert.rejects(engine.run([file], cancelledOptions, actor, cancellation.signal, undefined, async () => { cancellation.abort(); return { questions: [] }; }));
    assert.equal((await store.jobs.findById(`teacher:${cancelledOptions.operationKey}`).lean()).committed, 0);
    const job = await store.reserve('expired', randomUUID(), 'same', 100, []);
    await store.jobs.updateOne({ _id: job._id }, { $set: { leaseUntil: new Date(0) } });
    const recovered = new HybridStore(connection, new TransactionService(connection));
    await recovered.cleanup(); assert.equal((await recovered.balance('expired')).reserved, 0);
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
          usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 40, thoughtsTokenCount: 10 } });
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
    assert.equal(response.questions.length, 2); assert.equal(generation, 2); assert.equal(verification, 2);
    assert.match(response.questions[0].prompt, /one/); assert.match(response.questions[1].prompt, /three/);
    const job = await store.jobs.findById(`teacher:${request.operationKey}`).lean();
    assert.equal(job.usage.requests, 2); assert.equal(job.billableUsage.requests, 1);
    assert.equal(job.usage.inputTokens, 200); assert.equal(job.billableUsage.inputTokens, 100);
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
