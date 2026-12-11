import 'reflect-metadata';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { EventEmitter } from 'node:events';
import { Writable } from 'node:stream';
import { test } from 'node:test';
import { v2 as cloudinary } from 'cloudinary';
import { Module, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { createAiServer } from '../../ai-service/server.mjs';
import { AuthGuard } from '../dist/auth/auth.guard.js';
import { OptionalAuthGuard } from '../dist/auth/optional-auth.guard.js';
import { RolesGuard } from '../dist/auth/roles.guard.js';
import { UsersRepository } from '../dist/users/users.repository.js';
import { configureHttpContract } from '../dist/contract/http-contract.js';
import { LessonsController } from '../dist/lessons/lessons.controller.js';
import { LessonsService } from '../dist/lessons/lessons.service.js';
import { ChallengePdfReviewController } from '../dist/challenges/challenge-pdf-review.controller.js';
import { ChallengesService } from '../dist/challenges/challenges.service.js';
import { PdfReviewController } from '../dist/lessons/pdf-review.controller.js';
import { PdfReviewService } from '../dist/pdf-review/pdf-review.service.js';
import { writePdfReviewStream } from '../dist/pdf-review/pdf-review-stream.js';
import { PracticeAttemptsController } from '../dist/practice/practice.controller.js';
import { PracticeService } from '../dist/practice/practice.service.js';

const first = 'Li Ming studies Chinese every Monday.';
const second = 'Wang Fang reads Chinese books on Saturday.';
const scanned = 'Zhang Wei writes Chinese characters on Wednesday.';
const version = '0123456789abcdef01234567';

test('closing the NDJSON viewer leaves an accepted PDF job running', async () => {
  const response = new EventEmitter();
  const written = [];
  response.writeHead = () => {};
  response.write = line => written.push(JSON.parse(line));
  response.end = () => assert.fail('a closed viewer must not receive an end frame');
  const gate = Promise.withResolvers();
  let finished = false;
  const stream = writePdfReviewStream(response, async (signal, progress) => {
    await gate.promise;
    signal.throwIfAborted();
    progress({ type: 'check', batch: 1, total: 1, reviewed: 1 });
    finished = true;
    return { questions: [] };
  });
  assert.deepEqual(written, [{ type: 'ready' }]);
  response.emit('close');
  gate.resolve();
  await stream;
  assert.equal(finished, true);
  assert.deepEqual(written, [{ type: 'ready' }]);
});

test('confirmed PDF cancellation aborts the active model signal for the matching job', async () => {
  const actor = { userId: 'teacher', scope: 'lesson:example:draft' };
  const operationKey = crypto.randomUUID();
  const started = Promise.withResolvers();
  const status = { state: 'failed', code: 'PDF_REVIEW_CANCELLED' };
  const service = new PdfReviewService({
    replay: async () => undefined,
    isCancelled: async () => false,
    cancelJob: async () => status,
    run: async (_files, _options, _actor, signal) => {
      await new Promise(resolve => {
        signal.addEventListener('abort', resolve, { once: true });
        started.resolve(signal);
      });
      signal.throwIfAborted();
    },
  });
  const generation = service.generate({ buffer: fixturePdf([first]) }, { count: 1, language: 'vi', operationKey }, new AbortController().signal, undefined, actor);
  const rejection = assert.rejects(generation, error => error.getResponse().code === status.code);
  const signal = await started.promise;
  await service.cancelJob({ ...actor, scope: 'lesson:example:other' }, operationKey);
  assert.equal(signal.aborted, false);
  assert.deepEqual(await service.cancelJob(actor, operationKey), status);
  await rejection;
  assert.equal(signal.aborted, true);
});

test('PDF source storage retains legacy Cloudinary access and fails closed on upload or download errors', async t => {
  const { uploadPdfSource, readPdfSource, deletePdfSource } = await import('../dist/pdf-review/pdf-review-sources.js');
  const original = fixturePdf([first]);
  const assets = new Map(); let failUpload = false; let corrupt = false;
  t.mock.method(cloudinary.uploader, 'upload_stream', (options, callback) => {
    assert.equal(options.type, 'authenticated'); assert.equal(options.resource_type, 'raw');
    assert.equal(options.disable_promise, true);
    const buffers = [];
    return new Writable({ write(chunk, _, done) { buffers.push(Buffer.from(chunk)); done(); }, final(done) {
      if (failUpload) callback({ http_code: 400, message: 'fixture failure' });
      else { assets.set(options.public_id, Buffer.concat(buffers)); callback(null, { public_id: options.public_id }); }
      done();
    } });
  });
  t.mock.method(cloudinary.uploader, 'destroy', async id => { assets.delete(id); return { result: 'ok' }; });
  t.mock.method(cloudinary.utils, 'private_download_url', (id, format, options) => {
    assert.equal(format, ''); assert.equal(options.type, 'authenticated'); assert.equal(options.resource_type, 'raw');
    assert.ok(options.expires_at > Date.now() / 1000 && options.expires_at <= Date.now() / 1000 + 61);
    return 'https://pdf-storage.invalid/' + encodeURIComponent(id);
  });
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.redirect, 'error');
    const bytes = assets.get(decodeURIComponent(new URL(url).pathname.slice(1)));
    return bytes ? new Response(corrupt ? 'invalid PDF' : bytes) : new Response('', { status: 404 });
  });
  const source = await uploadPdfSource({ buffer: original, originalname: 'review.pdf' });
  assert.equal(source.storage, undefined);
  assert.deepEqual(await readPdfSource(source.publicId), original);
  corrupt = true;
  await assert.rejects(readPdfSource(source), error => error.getResponse().code === 'PDF_REVIEW_SOURCE_STORAGE');
  corrupt = false;
  await assert.rejects(readPdfSource('../../other.pdf'), error => error.getResponse().code === 'PDF_REVIEW_SOURCE_NOT_FOUND');
  await deletePdfSource(source); assert.equal(assets.size, 0);
  await assert.rejects(readPdfSource(source));
  failUpload = true;
  await assert.rejects(uploadPdfSource({ buffer: original, originalname: 'retry.pdf' }), error => error.getResponse().code === 'PDF_REVIEW_SOURCE_STORAGE');
  assert.equal(assets.size, 0);
  const large = Buffer.concat([original, Buffer.alloc(10 * 1024 * 1024 + 1 - original.length, 32)]);
  await assert.rejects(uploadPdfSource({ buffer: large, originalname: 'large.pdf' }), error => error.getResponse().code === 'PDF_REVIEW_SOURCE_STORAGE');
});

function fixturePdf(lines, width = 420, withImage = false) {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${lines.map((_, index) => `${4 + index * 2} 0 R`).join(' ')}] /Count ${lines.length} >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  for (const [index, line] of lines.entries()) {
    const text = line ? `BT /F1 16 Tf 30 200 Td (${line}) Tj ET` : '';
    const content = text + (withImage ? '\nq 120 0 0 70 40 40 cm BI /W 2 /H 2 /BPC 8 /CS /RGB /F /AHx ID ff0000ff0000ff00000000ff> EI Q\n' : '');
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} 260] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + index * 2} 0 R >>`);
    objects.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
  }
  let data = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = data.length;
    data += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  return Buffer.from(`${data}xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${data.length}\n%%EOF\n`);
}

test('PDF review prefers embedded text, bounds image work, and maps sources across three files', async (t) => {
  const { extractReviewPages } = await import('../dist/pdf-review/pdf-review-document.js');
  const signal = new AbortController().signal;
  let scans = 0;
  let visuals = 0;
  const mixed = await extractReviewPages(fixturePdf(Array(12).fill(first), 420, true), {}, signal, {
    recognize: async () => { scans++; return scanned; },
    inspectImage: async () => { visuals++; return 'A visible diagram contains labelled squares.'; },
    ocrLimit: 9, visualLimit: 6,
  });
  assert.equal(scans, 0);
  assert.equal(visuals, 6);
  assert.equal(mixed.pages.length, 12);
  assert.ok(mixed.pages.every(page => page.text === first && page.method === 'text'));

  const scan = await extractReviewPages(fixturePdf(Array(12).fill(''), 420, true), {}, signal, {
    recognize: async () => { scans++; return scanned; }, ocrLimit: 9, visualLimit: 6,
  });
  assert.equal(scans, 9);
  assert.equal(scan.pages.length, 9);
  assert.equal(scan.skippedPages.length, 3);
  assert.equal(scan.pages.at(-1).page, 12);

  const settings = { AI_SERVICE_BASE_URL: 'http://127.0.0.1:3002/api/v1', PDF_REVIEW_AI_VISION: '0' };
  const previous = Object.fromEntries(Object.keys(settings).map(key => [key, process.env[key]]));
  Object.assign(process.env, settings);
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (url.pathname === '/api/v1/models') return Response.json({ data: [{ id: 'pdf-review' }] });
    if (url.pathname === '/api/v1/models/pdf-review') return Response.json({ id: 'pdf-review' });
    const payload = JSON.parse(init.body);
    const { pages, questions } = JSON.parse(payload.messages[1].content);
    if (questions) {
      if (pages) assert.deepEqual(pages.map(page => page.page), [1, 2, 3]);
      assert.deepEqual(questions.map(question => question.page), [1, 2, 3]);
    }
    const content = questions ? {
      checks: questions.map(({ index, choices }) => ({ index, valid: true,
        answerIndex: choices.find(choice => choice.text === 'Saturday').index, explanation: 'The cited passage specifies Saturday.', evidenceIndex: 0 })),
      summary: '',
    } : { questions: pages.map(page => ({ prompt: `What day would work for joining the session in example ${page.page}?`, options: ['Saturday', 'Monday', 'Tuesday', 'Friday'],
      correctIndex: 0, sourcePage: page.page })) };
    return Response.json({ choices: [{ message: { content: JSON.stringify(content) } }] });
  });
  const service = new PdfReviewService();
  const files = [fixturePdf([first]), fixturePdf([scanned]), fixturePdf([second])].map(buffer => ({ buffer }));
  await assert.rejects(service.generate([...files, files[0]], { count: 1, language: 'en' }, signal),
    error => error.getResponse().code === 'PDF_REVIEW_FILES');
  await assert.rejects(service.generate(files, { count: 2, language: 'en' }, signal),
    error => error.getResponse().code === 'PDF_REVIEW_FILE_COVERAGE');
  await assert.rejects(service.generate([files[0], { buffer: fixturePdf(['']) }, files[2]], { count: 3, language: 'en' }, signal),
    error => error.getResponse().code === 'PDF_REVIEW_FILE_COVERAGE');
  const result = await service.generate(files, { count: 3, language: 'en' }, signal);
  assert.deepEqual(result.questions.map(question => question.sourceFileIndex ?? 0), [0, 1, 2]);
  assert.deepEqual(result.questions.map(question => question.sourcePage), [1, 1, 1]);
  assert.equal(result.questions[2].sourceQuote, second);
});

test('complete PDF coverage identifies missing vision before OCR and tracks each inspected image', async () => {
  const { extractReviewPages } = await import('../dist/pdf-review/pdf-review-document.js');
  const signal = new AbortController().signal;
  const bytes = fixturePdf(['', first], 420, true);
  const events = [];
  let scans = 0;
  const settings = { requireCoverage: true, ocrLimit: 2, visualLimit: 2,
    recognize: async () => { scans++; return scanned; }, onPage: event => events.push(event) };
  await assert.rejects(extractReviewPages(bytes, {}, signal, settings), error => error.getResponse().code === 'PDF_REVIEW_VISION_REQUIRED');
  assert.equal(scans, 0);
  assert.deepEqual(events.filter(event => event.stage === 'image-skipped').map(event => event.page), [1, 2]);
  const full = await extractReviewPages(bytes, {}, signal, { ...settings, inspectImage: async () => 'NONE' });
  assert.equal(full.pages.length, 2);
  assert.equal(full.pages[0].method, 'ocr');
  assert.deepEqual(full.unreadVisualPages, []);
  const partial = await extractReviewPages(bytes, {}, signal, { ...settings, visualLimit: 1, inspectImage: async () => 'NONE' });
  assert.equal(partial.unreadVisualPages.length, 1);
  await assert.rejects(extractReviewPages(bytes, {}, signal, { ...settings, inspectImage: async () => '' }),
    error => error.getResponse().code === 'PDF_REVIEW_VISION_OUTPUT');
  const { pdfReviewError } = await import('../dist/pdf-review/pdf-review-document.js');
  await assert.rejects(extractReviewPages(bytes, {}, signal, { ...settings,
    inspectImage: async () => { throw pdfReviewError('TIMEOUT', 'Local model timeout.', 504); } }),
    error => error.getResponse().code === 'PDF_REVIEW_TIMEOUT');
  const decorative = await extractReviewPages(bytes, {}, signal, { requireCoverage: true, ocrLimit: 0, visualLimit: 2,
    inspectImage: async () => 'NONE' });
  assert.deepEqual(decorative.skippedPages, [1]);
  assert.deepEqual(decorative.unreadVisualPages, []);
});

test('repeated decorative layers reuse NONE without reusing useful figure descriptions', async () => {
  const { extractReviewPages } = await import('../dist/pdf-review/pdf-review-document.js');
  const bytes = fixturePdf([first, second], 420, true);
  const settings = { requireCoverage: true, ocrLimit: 2, visualLimit: 2 };
  let inspections = 0;
  const source = await extractReviewPages(bytes, {}, new AbortController().signal, { ...settings,
    inspectImage: async () => { inspections++; return 'NONE'; } });
  assert.equal(inspections, 1);
  assert.equal(source.pages.length, 2);
  assert.deepEqual(source.unreadVisualPages, []);
  inspections = 0;
  await extractReviewPages(bytes, {}, new AbortController().signal, { ...settings,
    inspectImage: async () => { inspections++; return 'A useful labelled illustration.'; } });
  assert.equal(inspections, 4); // Each useful figure is checked again with its original native labels.
  const changedPages = Buffer.from(bytes);
  // Change only the second page's pixels, preserving all PDF offsets.
  const marker = Buffer.from('ff0000ff0000ff00000000ff');
  const secondImage = changedPages.indexOf(marker, changedPages.indexOf(marker) + marker.length);
  Buffer.from('00ff0000ff0000ff000000ff').copy(changedPages, secondImage);
  inspections = 0;
  await extractReviewPages(changedPages, {}, new AbortController().signal, { ...settings,
    inspectImage: async () => { inspections++; return 'NONE'; } });
  assert.equal(inspections, 2);
});

test('generation context budgets knowledge with source text and preserves native and image evidence', async () => {
  const { planSourceBatches } = await import('../dist/pdf-review/source-batches.js');
  const pages = Array.from({ length: 17 }, (_, index) => ({ page: index + 1, sourceId: index + 1, fileIndex: 0,
    method: 'text', text: 'A Mandarin example with its pinyin and explanation. '.repeat(15),
    knowledge: Array.from({ length: 12 }, (_, point) => `Language point ${point}: ${'A useful complete Mandarin learning fact. '.repeat(3)}`),
  }));
  pages[16].knowledge.push('Aspectmarker is the requested language point.');
  const before = structuredClone(pages);
  const batches = planSourceBatches(pages, [2], 'Aspectmarker');
  assert.equal(batches.length, 1);
  assert.ok(batches[0].pages.length <= 4);
  assert.ok(batches[0].pages.some(page => page.knowledge.includes('Aspectmarker is the requested language point.')));
  assert.ok(batches[0].pages.reduce((sum, page) => sum + page.text.length + page.knowledge.join('\n').length, 0) <= 6000);
  for (const page of batches[0].pages) assert.ok(page.knowledge.every(point => pages[page.page - 1].knowledge.includes(point)));
  assert.deepEqual(pages, before);
  const mixed = planSourceBatches([{ ...pages[0],
    text: 'Image observations: ' + 'A labelled visual example. '.repeat(250) + '\nPage text: ' + '我在学习中文。'.repeat(800),
  }], [1])[0].pages[0];
  assert.ok(mixed.text.startsWith('Image observations: '));
  assert.ok(mixed.text.includes('\nPage text: '));
  assert.ok(mixed.text.includes('我在学习中文。'));
  assert.ok(mixed.text.length + mixed.knowledge.join('\n').length <= 6000);
});

test('a 104-page PDF review plans model calls by question count and uses backup sources only if needed', async (t) => {
  const settings = { AI_SERVICE_BASE_URL: 'http://127.0.0.1:3002/api/v1', PDF_REVIEW_AI_VISION: '0' };
  for (const [key, value] of Object.entries(settings)) {
    const previous = process.env[key];
    process.env[key] = value;
    t.after(() => { if (previous === undefined) delete process.env[key]; else process.env[key] = previous; });
  }
  const files = ['A', 'B'].map(document => ({ buffer: fixturePdf(Array.from({ length: 52 }, (_, index) => {
    if (index === 5) return '';
    return `Document ${document} presents reference rule ${index + 1} for the Mandarin exercise.
      ${index === 37 ? 'Aspectmarker lesson focus.' : 'Students review how to apply this material.'}`;
  }), 1000, true) }));
  const drafts = [];
  const quotas = [];
  let checkCalls = 0;
  let omitSecondFile = false;
  let rejectAllForSecond = false;
  let useBackupCandidates = false;
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (url.pathname === '/api/v1/models') return Response.json({ data: [{ id: 'pdf-review' }, { id: 'pdf-review-ocr' }] });
    if (url.pathname === '/api/v1/models/pdf-review') return Response.json({ id: 'pdf-review' });
    const payload = JSON.parse(init.body);
    assert.equal(payload.model, 'pdf-review', 'A long PDF with enough embedded text should not need OCR for a short review');
    const { documentQuotas, backupDocuments, pages, questions } = JSON.parse(payload.messages[1].content);
    if (questions && pages) checkCalls++;
    const sources = questions ? [] : documentQuotas.flatMap(({ document, count }) => {
      if (omitSecondFile && !drafts.length && document === 2) return [];
      const overQuota = (omitSecondFile && !drafts.length && document === 1) || (useBackupCandidates && backupDocuments.includes(document));
      return pages.filter(page => page.document === document).slice(0, count + Number(overQuota));
    });
    const content = questions ? { checks: questions.map(({ index, page, choices }) => {
      if (pages) assert.ok(pages.some(source => source.page === page));
      return { index, valid: true, answerIndex: choices.find(choice => choice.text === 'Saturday').index,
        explanation: 'Supported by the supplied reference.', evidenceIndex: (rejectAllForSecond && page > 52) ||
          (useBackupCandidates && page === drafts[0].find(source => source.document === 2).page) ? 999 : 0 };
    }), summary: '' } : {
      questions: sources.map(source => ({
        prompt: `How would a learner apply the idea in exercise ${source.page}?`,
        options: ['Saturday', 'Tuesday', 'Friday', 'Sunday'], correctIndex: 0,
        sourcePage: source.page,
      })),
    };
    if (!questions) { drafts.push(pages); quotas.push(documentQuotas); }
    return Response.json({ choices: [{ message: { content: JSON.stringify(content) } }] });
  });

  const service = new PdfReviewService();
  const options = { count: 3, language: 'en', requirements: 'Aspectmarker' };
  const events = [];
  const result = await service.generate(files, options, new AbortController().signal, event => events.push(event));
  assert.equal(events.filter(event => event.type === 'page' && event.stage === 'read').length, 104);
  assert.deepEqual(result.documents.map(document => document.skippedPages), [[6], [6]]);
  assert.equal(result.questions.length, 3);
  assert.deepEqual(result.questions.map(question => question.sourceFileIndex ?? 0), [0, 0, 1]);
  assert.deepEqual(quotas[0], [{ document: 1, count: 2 }, { document: 2, count: 1 }]);
  assert.equal(drafts.length, 1);
  assert.equal(checkCalls, 1);
  assert.equal(drafts[0].length, 12);
  assert.deepEqual([1, 2].map(document => drafts[0].filter(page => page.document === document).length), [8, 4]);
  assert.ok(drafts[0].filter(page => page.physicalPage === 38 && page.text.includes('Aspectmarker')).length === 2);
  assert.ok(drafts[0].reduce((sum, page) => sum + page.text.length, 0) <= 4_200);

  drafts.length = 0;
  quotas.length = 0;
  checkCalls = 0;
  const ten = await service.generate(files, { ...options, count: 10 }, new AbortController().signal);
  assert.deepEqual([0, 1].map(fileIndex => ten.questions.filter(question => (question.sourceFileIndex ?? 0) === fileIndex).length), [5, 5]);
  assert.equal(drafts.length, 2);
  assert.equal(checkCalls, 2);

  drafts.length = 0;
  quotas.length = 0;
  checkCalls = 0;
  useBackupCandidates = true;
  const fromBackups = await service.generate(files, options, new AbortController().signal);
  assert.deepEqual(fromBackups.questions.map(question => question.sourceFileIndex ?? 0), [0, 0, 1]);
  assert.equal(fromBackups.questions.at(-1).sourcePage, drafts[0].filter(source => source.document === 2)[1].physicalPage);
  assert.equal(drafts.length, 1);
  assert.equal(checkCalls, 1);
  useBackupCandidates = false;

  drafts.length = 0;
  quotas.length = 0;
  checkCalls = 0;
  omitSecondFile = true;
  const recovered = await service.generate(files, options, new AbortController().signal);
  assert.equal(recovered.questions.length, 3);
  assert.deepEqual(recovered.questions.map(question => question.sourceFileIndex ?? 0), [0, 0, 1]);
  assert.equal(drafts.length, 2);
  assert.equal(checkCalls, 2);
  assert.deepEqual(quotas[1], [{ document: 2, count: 1 }]);
  const primaryPages = new Set(drafts[0].map(page => page.page));
  assert.ok(drafts[1].every(page => !primaryPages.has(page.page)));

  rejectAllForSecond = true;
  await assert.rejects(service.generate(files, options, new AbortController().signal),
    error => error.getResponse().code === 'PDF_REVIEW_INCOMPLETE');
});

test('teacher PDF review filters citations, keeps the draft private and publishes reviewed units to the class', async (t) => {
  const fixtureAuth = (context, optional = false) => {
    const req = context.switchToHttp().getRequest();
    const token = req.headers.authorization?.replace(/^Bearer /, '');
    if (!token && optional) return true;
    if (!token) throw new UnauthorizedException();
    req.user = { clerkUserId: token };
    req.dbUser = { role: token === 'student' ? 'student' : 'teacher' };
    return true;
  };
  t.mock.method(AuthGuard.prototype, 'canActivate', fixtureAuth);
  t.mock.method(OptionalAuthGuard.prototype, 'canActivate', context => fixtureAuth(context, true));

  let currentVersion = version;
  const lesson = { _id: 'lesson', teacherId: 'teacher', status: 'draft', classId: 'class', scope: 'class' };
  const draft = { _id: version, lessonId: lesson._id, version: 1, status: 'draft' };
  const saved = [];
  const storedPdfs = new Map();
  let hasClassAccess = true;
  let previewJpeg;
  const lessons = new LessonsService(
    { findById: async () => lesson, update: async (_, change) => Object.assign(lesson, change),
      findPublishedAvailable: async () => lesson.status === 'published' ? [lesson] : [] },
    { findDraft: async () => draft.status === 'draft' ? { ...draft, _id: currentVersion } : null,
      update: async (_, change) => Object.assign(draft, change), archivePreviousPublished: async () => {},
      findPublishedForLessons: async () => draft.status === 'published' ? [draft] : [],
      findPublished: async () => draft.status === 'published' ? draft : null },
    { create: async data => { const activity = { _id: 'activity', ...data }; saved.push(activity); return activity; },
      findSummaryActivities: async () => saved, findByLessonVersionId: async () => saved },
    { findById: async () => ({ teacherId: 'teacher' }) },
    { getUserMemberships: async () => [{ classId: 'class', status: 'approved' }], canAccessClassContent: async () => hasClassAccess },
  );
  const practice = new PracticeService({ findById: async () => ({ _id: 'attempt', userId: 'student', activityId: 'activity', lessonId: 'lesson', lessonVersionId: version }) },
    { findByAttemptId: async () => [] },
    { findById: async () => saved[0] }, {}, { findById: async () => lesson }, { canAccessClassContent: async () => hasClassAccess });
  let modelCalls = 0;
  let scanText = scanned;
  let rejectAnswers = false;
  let expectRequirements = null;
  const imageObservation = "The diagram shows three red squares and one blue square.";
  let chooseLastPage = false;
  let modelReady = true;
  let failAfter;
  let fullBatches = false;
  let responseGate;
  const sourceBatches = [];
  const model = createServer(async (request, response) => {
    if (request.url === '/v1/health') {
      response.writeHead(modelReady ? 200 : 503).end();
      return;
    }
    if (request.url === '/v1/models') {
      response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ data: [{ id: 'test-qwen' }, { id: 'test-ocr' }] }));
      return;
    }
    if (request.url === '/mock-image.jpg') {
      response.writeHead(200, { 'Content-Type': 'image/jpeg' }).end(previewJpeg);
      return;
    }
    if (request.url.startsWith('/mock-source/')) {
      const pdf = storedPdfs.get(decodeURIComponent(request.url.slice('/mock-source/'.length)));
      response.writeHead(pdf ? 200 : 404, { 'Content-Type': 'application/pdf' }).end(pdf);
      return;
    }
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const payload = JSON.parse(Buffer.concat(chunks).toString());
    assert.ok(['test-qwen', 'test-ocr'].includes(payload.model));
    assert.equal(request.headers.authorization, payload.model === 'test-qwen' ? 'Bearer fixture-qwen-key' : 'Bearer fixture-ocr-key');
    modelCalls++;
    if (!modelReady || modelCalls === failAfter) {
      response.writeHead(503).end();
      return;
    }
    let content;
    if (payload.model === 'test-ocr') {
      assert.match(payload.messages[0].content[1].image_url.url, /^data:image\/jpeg;base64,\/9j\//u);
      content = scanText;
    } else if (payload.response_format?.json_schema.name === 'pdf_practice') {
      const input = JSON.parse(payload.messages[1].content);
      const [source] = input.pages;
      assert.equal(source.sourcePage, 2);
      assert.equal(input.requirements, 'HSK 1');
      const fields = payload.response_format.json_schema.schema.properties.units.items.properties;
      const candidates = 'tiles' in fields ? [
        { transcript: '我想喝茶。水很凉。', tiles: ['我', '想喝茶。', '水很凉。'], meaning: 'Two sentences', explanation: 'Combined incorrectly.' },
        { transcript: '我想喝茶。', tiles: ['我想喝茶。', '水很凉。'], meaning: 'Tôi muốn uống trà. 我想喝茶。', explanation: '主语放在动词之前。' },
      ] : 'transcript' in fields ? [
        { transcript: '我想吃饭。', explanation: 'Invented sentence.' },
        { transcript: '我想喝茶。', explanation: 'Người nói muốn uống trà.' },
      ] : [
        { hanzi: '飞机', pinyin: 'fēijī', meaning: 'Máy bay' },
        ...(source.terms ? [{ hanzi: '我想喝茶', pinyin: 'wǒ xiǎng hē chá', meaning: 'Tôi muốn uống trà' }] : []),
        { hanzi: '水', pinyin: 'shuǐ', meaning: 'Nước' },
        { hanzi: '茶', pinyin: 'chá', meaning: 'Trà' },
      ];
      assert.ok(JSON.stringify(source.source).includes('我想喝茶。'));
      content = JSON.stringify({ units: candidates.map(candidate => ({ ...candidate, sourcePage: source.sourcePage })) });
    } else if (payload.response_format?.json_schema.name === 'pdf_review_check') {
      const input = JSON.parse(payload.messages[1].content);
      assert.equal(input.requirements, expectRequirements);
      assert.ok(input.questions.every(question => !('correctAnswer' in question) && !('correctIndex' in question)));
      const checks = input.questions.map(question => {
        assert.ok(question.choices.every((choice, index) => choice.index === index && !/^[A-D]\. /u.test(choice.text)));
        const answerIndex = question.choices.find(choice => !['Tuesday', 'Friday', 'Sunday'].includes(choice.text)).index;
        return { index: question.index, valid: true, answerIndex: rejectAnswers ? (answerIndex + 1) % 4 : answerIndex,
          explanation: 'This answer follows from the details in the document.', evidenceIndex: 0 };
      });
      content = JSON.stringify({ checks, summary: 'A short review of when students study and read Mandarin.' });
    } else if (Array.isArray(payload.messages[1]?.content)) {
      assert.match(payload.messages[1].content[1].image_url.url, /^data:image\/jpeg;base64,\/9j\//u);
      content = imageObservation;
    } else {
      const input = JSON.parse(payload.messages[1].content);
      assert.equal(input.requirements, expectRequirements);
      const { pages } = input;
      sourceBatches.push(pages);
      const source = chooseLastPage ? pages.at(-1) : pages[0];
      const questionFrom = page => {
        const sourceQuote = page.text.replace(/^Image observations: /u, '').split('.')[0] + '.';
        const answer = sourceQuote.split(' ').at(-1).slice(0, -1);
        return {
          prompt: `Which day appears on page ${page.page}?`, options: ['A. ' + answer, 'B. Tuesday', 'C. Friday', 'D. Sunday'], correctIndex: 0,
          explanation: 'The schedule appears in the reading.', sourcePage: page.page, sourceQuote,
        };
      };
      const valid = questionFrom(source);
      content = JSON.stringify({ questions: input.documentQuotas.length > 1 ? input.documentQuotas.map(({ document }) =>
        questionFrom(pages.find(page => page.document === document))) : fullBatches ? Array.from({ length: payload.response_format.json_schema.schema.properties.questions.maxItems }, (_, index) => ({
        ...valid, prompt: `Question ${index + 1} about page ${source.page}?`,
      })) : [
        { ...valid, prompt: 'Wrong page', sourcePage: source.page + 1 },
        { ...valid, prompt: 'Invented quote', sourceQuote: 'Not present anywhere.' },
        { ...valid, prompt: 'Repeated options', options: ['Monday', 'Monday', 'Friday', 'Sunday'] },
        valid,
        valid,
      ] });
    }
    if (responseGate) await responseGate;
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify({ choices: [{ message: { content } }] }));
  });
  await new Promise(resolve => model.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => model.close(resolve)));
  const base = `http://127.0.0.1:${model.address().port}/v1`;
  const aiSettings = { PDF_REVIEW_AI_BASE_URL: base, PDF_REVIEW_AI_MODEL: 'test-qwen', PDF_REVIEW_AI_API_KEY: 'fixture-qwen-key' };
  const aiService = createAiServer(aiSettings);
  await new Promise(resolve => aiService.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => aiService.close(resolve)));
  for (const key of ['AI_SERVICE_BASE_URL', 'PDF_REVIEW_AI_VISION']) {
    const old = process.env[key];
    delete process.env[key];
    t.after(() => { if (old !== undefined) process.env[key] = old; else delete process.env[key]; });
  }
  const aiBase = `http://127.0.0.1:${aiService.address().port}/api/v1`;
  process.env.AI_SERVICE_BASE_URL = aiBase;
  assert.deepEqual(await (await fetch(`${aiBase}/models/pdf-review`)).json(), { id: 'pdf-review', object: 'model' });
  assert.equal((await fetch(`${aiBase}/models/pdf-review-ocr`)).status, 404);
  const completionRequest = body => fetch(`${aiBase}/chat/completions`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  assert.equal((await completionRequest({ model: 'unknown', messages: [{ role: 'user', content: 'test' }] })).status, 404);
  assert.equal((await completionRequest({ model: 'pdf-review', messages: [{ role: 'user', content: [
    { type: 'image_url', image_url: { url: 'http://127.0.0.1/image.jpg' } },
  ] }] })).status, 400);
  assert.equal(modelCalls, 0);

  class TestModule {}
  const localPipeline = new PdfReviewService();
  Module({
    controllers: [LessonsController, PdfReviewController, PracticeAttemptsController, ChallengePdfReviewController],
    // These cases exercise citation and draft behavior in the local runner. The replica-set suite exercises paid entry and settlement.
    providers: [AuthGuard, RolesGuard, { provide: PdfReviewService, useValue: {
      generate: (files, options, signal, progress) => localPipeline.generate(files, options, signal, progress),
    } }, { provide: ChallengesService, useValue: {
      assertTeacherClass: async (teacherId, classId) => {
        if (teacherId !== 'teacher' || classId !== 'class') throw new ForbiddenException();
      },
    } }, { provide: UsersRepository, useValue: {} }, { provide: LessonsService, useValue: lessons }, { provide: PracticeService, useValue: practice }],
  })(TestModule);
  const app = await NestFactory.create(TestModule, { logger: false, abortOnError: false });
  t.after(() => app.close());
  configureHttpContract(app);
  await app.listen(0, '127.0.0.1');
  const endpoint = `${await app.getUrl()}/api/v1/lessons/lesson`;
  function generate(token = 'teacher', fields = {}, bytes = fixturePdf([first, second, '']), suffix = '') {
    const form = new FormData();
    for (const [index, buffer] of (Array.isArray(bytes) ? bytes : [bytes]).entries()) {
      form.append('file', new Blob([buffer], { type: 'application/pdf' }), `review-${index + 1}.pdf`);
    }
    for (const [field, value] of Object.entries({ draftVersionId: version, language: 'vi', count: 1, ...fields })) form.set(field, String(value));
    return fetch(`${endpoint}/pdf-review${suffix}`, { method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {}, body: form });
  }

  for (const [token, status] of [['', 401], ['student', 403], ['another-teacher', 403]]) {
    assert.equal((await generate(token)).status, status);
  }
  assert.equal((await generate('teacher', { count: 51 })).status, 400);
  assert.equal((await generate('teacher', {}, Buffer.from('not-pdf'))).status, 400);
  assert.equal((await generate('teacher', { startPage: 2, endPage: 1 })).status, 400);
  const requiresOcr = await generate('teacher', { startPage: 3, endPage: 3 });
  assert.equal(requiresOcr.status, 422);
  assert.equal((await requiresOcr.json()).error.code, 'PDF_REVIEW_OCR_REQUIRED');
  assert.equal(modelCalls, 0);

  const generated = await generate('teacher', { startPage: 2 });
  const json = await generated.json();
  assert.equal(generated.status, 200, JSON.stringify(json));
  assert.equal(generated.headers.get('cache-control'), 'no-store');
  assert.equal(saved.length, 0);
  const { questions, readingText, skippedPages, ocrPages } = json.data;
  assert.equal(questions.length, 1);
  assert.deepEqual(skippedPages, [3]);
  assert.deepEqual(ocrPages, []);
  assert.equal(questions[0].sourcePage, 2);
  assert.equal(questions[0].sourceQuote, second);
  assert.match(readingText, /short review/u);
  assert.ok(!readingText.includes(second));
  assert.match(questions[0].explanation, /details in the document/u);
  assert.equal(questions[0].correctAnswer, 'Saturday');
  assert.ok(questions[0].options.includes('Saturday'));

  const attachments = [fixturePdf([first]), fixturePdf(['', scanned]), fixturePdf([second])];
  assert.equal((await generate('teacher', {}, [...attachments, attachments[0]])).status, 400);
  assert.equal((await generate('teacher', { count: 3, startPage: 1 }, attachments)).status, 400);
  const multiResponse = await generate('teacher', { count: 3 }, attachments, '/stream');
  const multiEvents = (await multiResponse.text()).trim().split('\n').map(line => JSON.parse(line));
  assert.ok(multiEvents.some(event => event.type === 'page' && event.fileIndex === 1 && event.stage === 'skipped'));
  const multiReview = multiEvents.at(-1).result;
  assert.deepEqual(multiReview.documents.map(document => document.skippedPages), [[], [1], []]);
  assert.deepEqual(multiReview.questions.map(question => question.sourceFileIndex ?? 0), [0, 1, 2]);
  assert.deepEqual(multiReview.questions.map(question => question.sourcePage), [1, 2, 1]);
  assert.equal(multiReview.questions[2].sourceQuote, second);

  async function challengeReview(token, count = 1) {
    const form = new FormData();
    form.set('file', new Blob([fixturePdf([first, second])], { type: 'application/pdf' }), 'review.pdf');
    form.set('language', 'vi');
    form.set('count', String(count));
    return fetch(`${await app.getUrl()}/api/v1/classes/class/challenges/pdf-review/stream`, {
      method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {}, body: form,
    });
  }
  for (const [token, status] of [['', 401], ['student', 403], ['another-teacher', 403]]) {
    assert.equal((await challengeReview(token)).status, status);
  }
  assert.equal((await challengeReview('teacher', 51)).status, 400);
  const challengeStream = await challengeReview('teacher');
  assert.equal(challengeStream.status, 200);
  const challengeEvents = (await challengeStream.text()).trim().split('\n').map(line => JSON.parse(line));
  const challengeResult = challengeEvents.find(event => event.type === 'result')?.result;
  assert.equal(challengeResult?.questions[0].sourceQuote, first);
  assert.equal(saved.length, 0);

  expectRequirements = 'Ask a question about an application in a new situation.';
  rejectAnswers = true;
  const rejectedStream = await generate('teacher', { count: 1, requirements: expectRequirements }, fixturePdf([first]), '/stream');
  const rejectedEvents = (await rejectedStream.text()).trim().split('\n').map(line => JSON.parse(line));
  assert.ok(rejectedEvents.some(event => event.type === 'check' && event.reviewed === 1 && event.accepted === 0));
  assert.equal(rejectedEvents.at(-1).code, 'PDF_REVIEW_NO_QUESTIONS');
  rejectAnswers = false;
  expectRequirements = null;

  process.env.PDF_REVIEW_AI_VISION = '1';
  const mixedPdf = await generate('teacher', { count: 1 }, fixturePdf([first], 420, true), '/stream');
  const mixedEvents = (await mixedPdf.text()).trim().split('\n').map(line => JSON.parse(line));
  assert.ok(mixedEvents.some(event => event.type === 'page' && event.stage === 'image'));
  assert.deepEqual(mixedEvents.at(-1).result.visualPages, [1]);
  assert.equal(mixedEvents.at(-1).result.questions[0].sourceImage, true);
  delete process.env.PDF_REVIEW_AI_VISION;
  chooseLastPage = true;
  const allPages = Array.from({ length: 34 }, (_, index) =>
    `Student ${index + 1} studies Chinese on Monday. ${first.repeat(12)}`);
  const beforeAllPages = sourceBatches.length;
  const wholePdf = await generate('teacher', { count: 2 }, fixturePdf(allPages, 6500));
  const wholePdfJson = await wholePdf.json();
  assert.equal(wholePdf.status, 200, JSON.stringify(wholePdfJson));
  const batches = sourceBatches.slice(beforeAllPages);
  assert.ok(batches.length > 1);
  assert.deepEqual(batches.flat().map(source => source.page), allPages.map((_, index) => index + 1));
  assert.ok(batches[0][0].text.length < allPages[0].length);
  assert.ok(batches.every(batch => batch.reduce((total, source) => total + source.text.length, 0) <= 6000));
  assert.equal(wholePdfJson.data.questions.length, 2);
  assert.equal(wholePdfJson.data.questions.at(-1).sourcePage, 34);
  assert.match(wholePdfJson.data.readingText, /short review/u);
  chooseLastPage = false;

  fullBatches = true;
  const longPdf = fixturePdf(Array.from({ length: 50 }, (_, index) => `Student ${index + 1} studies Chinese on Monday.`));
  for (const count of [25, 50]) {
    const originalBatches = sourceBatches.length;
    let releaseModel;
    responseGate = new Promise(resolve => { releaseModel = resolve; });
    const stream = await generate('teacher', { count }, longPdf, '/stream');
    assert.equal(stream.status, 200);
    assert.match(stream.headers.get('content-type'), /^application\/x-ndjson/u);
    const reader = stream.body.getReader();
    const decoder = new TextDecoder();
    let received = '';
    try {
      while (!received.includes('"type":"batch"')) {
        const { value, done } = await reader.read();
        assert.equal(done, false);
        received += decoder.decode(value, { stream: true });
      }
      assert.match(received, /"type":"page","page":50,"processed":50/u);
      assert.doesNotMatch(received, /"type":"result"/u);
    } finally {
      releaseModel();
      responseGate = undefined;
    }
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      received += decoder.decode(value, { stream: true });
    }
    const events = received.trim().split('\n').map(line => JSON.parse(line));
    assert.equal(events.at(-1).result.questions.length, count);
    assert.equal(events.filter(event => event.type === 'question').length, count);
    assert.ok(events.filter(event => event.type === 'batch').every(event => event.questions <= 5));
    assert.deepEqual(sourceBatches.slice(originalBatches).flat().map(page => page.page), Array.from({ length: 50 }, (_, index) => index + 1));
  }

  failAfter = modelCalls + 4;
  const interrupted = await generate('teacher', { count: 25 }, longPdf, '/stream');
  const interruptedEvents = (await interrupted.text()).trim().split('\n').map(line => JSON.parse(line));
  assert.equal(interruptedEvents.filter(event => event.type === 'question').length, 5);
  assert.ok(!interruptedEvents.some(event => event.type === 'result'));
  assert.equal(interruptedEvents.at(-1).code, 'PDF_REVIEW_UNAVAILABLE');
  failAfter = undefined;
  fullBatches = false;

  modelReady = false;
  const unavailable = await generate();
  assert.equal(unavailable.status, 503);
  assert.equal((await unavailable.json()).error.code, 'PDF_REVIEW_UNAVAILABLE');
  const unavailableStream = await generate('teacher', { count: 10 }, longPdf, '/stream');
  const unavailableEvents = (await unavailableStream.text()).trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(unavailableEvents.map(event => event.type), ['ready', 'error']);
  assert.equal(unavailableEvents[1].code, 'PDF_REVIEW_UNAVAILABLE');
  modelReady = true;

  Object.assign(aiSettings, { PDF_REVIEW_OCR_BASE_URL: base, PDF_REVIEW_OCR_MODEL: 'test-ocr', PDF_REVIEW_OCR_API_KEY: 'fixture-ocr-key' });
  const ocr = await generate('teacher', { startPage: 3, endPage: 3 });
  const ocrJson = await ocr.json();
  assert.equal(ocr.status, 200, JSON.stringify(ocrJson));
  assert.deepEqual(ocrJson.data.ocrPages, [3]);
  assert.equal(ocrJson.data.questions[0].sourceQuote, scanned);

  await t.test('lesson PDF stream generates the selected practice format from the selected pages', async () => {
    scanText = '我想喝茶。水很凉。谢谢你的帮助！';
    const pdf = fixturePdf([first, ''], 420, true);
    assert.equal((await generate('teacher', { activityType: 'unknown' }, pdf, '/stream')).status, 400);
    const tooFew = await generate('teacher', { activityType: 'matching', count: 1 }, pdf);
    assert.equal(tooFew.status, 400);
    assert.equal((await tooFew.json()).error.code, 'PDF_REVIEW_MATCH_COUNT');
    for (const [activityType, count] of Object.entries({ matching: 2, sentence_order: 1, dictation: 1, flashcard: 1 })) {
      const result = await generate('teacher', { activityType, count, startPage: 2, endPage: 2, requirements: 'HSK 1' }, pdf, '/stream');
      const events = (await result.text()).trim().split('\n').map(line => JSON.parse(line));
      assert.equal(events.at(-1).type, 'result', JSON.stringify(events.at(-1)));
      const { activity, ocrPages } = events.at(-1).result;
      assert.equal(activity.type, activityType);
      assert.deepEqual(ocrPages, [2]);
      assert.equal(activity.units.length, count);
      assert.ok(activity.units.every(unit => unit.sourcePage === 2 && unit.sourceFileIndex === 0));
      assert.equal(events.filter(event => event.type === 'question').length, count);
      if (activityType === 'matching') assert.deepEqual(activity.units.map(unit => unit.prompt), ['水', '茶']);
      if (activityType === 'flashcard') assert.equal(activity.units[0].pinyin, 'shuǐ');
      if (activityType === 'sentence_order') {
        assert.equal(activity.units[0].options.join(''), '我想喝茶。');
        assert.ok(activity.units[0].options.length >= 2, 'Incorrect tiles are replaced with word segments from the cited sentence');
        assert.equal(activity.units[0].prompt, 'Xếp các thẻ thành câu.');
        assert.equal(activity.units[0].explanation, '', 'An unlocalized explanation is left for the teacher to fill');
      }
      if (activityType === 'dictation') {
        assert.equal(activity.units[0].correctAnswer, '我想喝茶。');
        assert.equal(activity.units[0].requiresAudio, true);
        assert.equal(activity.units[0].audioAssetId, undefined);
      }
    }
    assert.equal(saved.length, 0);
    scanText = scanned;
  });

  function previewPage(token = 'teacher', page = 2) {
    const form = new FormData();
    form.set('file', new Blob([fixturePdf([first, second])], { type: 'application/pdf' }), 'review.pdf');
    form.set('draftVersionId', version);
    return fetch(`${endpoint}/pdf-review/pages/${page}`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
  }
  assert.equal((await previewPage('student')).status, 403);
  assert.equal((await previewPage('teacher', 3)).status, 400);
  const preview = await previewPage();
  assert.equal(preview.status, 200);
  assert.equal(preview.headers.get('content-type'), 'image/jpeg');
  previewJpeg = Buffer.from(await preview.arrayBuffer());
  assert.deepEqual([...previewJpeg.subarray(0, 3)], [255, 216, 255]);
  const jpegData = `data:image/jpeg;base64,${previewJpeg.toString('base64')}`;
  const upload = t.mock.method(cloudinary.uploader, 'upload', async (input, options) => {
    assert.equal(input, jpegData);
    assert.equal(options.type, 'authenticated');
    return { public_id: options.public_id };
  });
  const uploadPdf = t.mock.method(cloudinary.uploader, 'upload_stream', (options, callback) => {
    assert.equal(options.type, 'authenticated');
    assert.equal(options.resource_type, 'raw');
    return new Writable({ write(chunk, _, done) {
      storedPdfs.set(options.public_id, Buffer.from(chunk));
      callback(null, { public_id: options.public_id });
      done();
    } });
  });
  t.mock.method(cloudinary.utils, 'private_download_url', (publicId, format, options) => {
    assert.equal(format, ''); assert.equal(options.type, 'authenticated');
    return new URL(base).origin + '/mock-source/' + encodeURIComponent(publicId);
  });
  t.mock.method(cloudinary, 'url', (publicId, options) => {
    assert.equal(options.sign_url, true);
    const path = options.resource_type === 'raw' ? `/mock-source/${encodeURIComponent(publicId)}` : '/mock-image.jpg';
    return `${new URL(base).origin}${path}`;
  });

  const { sourcePage, sourceQuote, ...unit } = questions[0];
  const sources = [fixturePdf([first]), fixturePdf([second])];
  const save = (token = 'teacher', pdfs = sources) => {
    const body = new FormData();
    body.set('activity', JSON.stringify({ type: 'quiz', readingText, title: 'PDF reading review', expectedDraftVersionId: version,
      units: [{ ...unit, id: 'u1', pdfImage: jpegData }] }));
    for (const [index, pdf] of pdfs.entries()) body.append('file', new Blob([pdf], { type: 'application/pdf' }), `Ôn tập ${index + 1}.pdf`);
    return fetch(`${endpoint}/pdf-review/activity`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body });
  };
  currentVersion = 'ffffff6789abcdef01234567';
  const stale = await save();
  assert.equal(stale.status, 409);
  assert.equal((await stale.json()).error.code, 'PDF_REVIEW_DRAFT_CHANGED');
  assert.equal((await generate()).status, 409);
  assert.equal(saved.length, 0);
  assert.equal(upload.mock.callCount(), 0);
  assert.equal(uploadPdf.mock.callCount(), 0);

  currentVersion = version;
  assert.equal((await save('student')).status, 403);
  assert.equal((await save('another-teacher')).status, 403);
  assert.equal((await save('teacher', [sources[0], Buffer.from('invalid')])).status, 400);
  assert.equal(uploadPdf.mock.callCount(), 0);
  assert.equal((await save()).status, 201);
  assert.equal(saved[0].lessonVersionId, version);
  assert.equal(saved[0].units[0].correctAnswer, 'Saturday');
  assert.match(saved[0].units[0].pdfImageId, /^kazhen\/pdf-question-images\//u);
  assert.ok(!('pdfImage' in saved[0].units[0]));
  assert.ok(!('sourceQuote' in saved[0].units[0]));
  assert.deepEqual(saved[0].pdfSources.map(file => file.name), ['Ôn tập 1.pdf', 'Ôn tập 2.pdf']);
  assert.equal(uploadPdf.mock.callCount(), 2);

  const student = { headers: { Authorization: 'Bearer student' } };
  assert.equal((await fetch(endpoint, student)).status, 404);
  assert.equal((await fetch(`${endpoint}/publish`, { method: 'POST', headers: { Authorization: 'Bearer teacher' } })).status, 200);
  const classReviews = await fetch(`${await app.getUrl()}/api/v1/lessons?classId=class&review=1`, student);
  assert.deepEqual((await classReviews.json()).data[0].reviewSkills, ['reading']);
  const detail = await fetch(endpoint, student);
  const [activity] = (await detail.json()).data.activities;
  assert.equal(activity.readingText, readingText);
  assert.ok(!('correctAnswer' in activity.units[0]));
  assert.equal(activity.units[0].hasPdfImage, true);
  assert.ok(!('pdfImageId' in activity.units[0]));

  const attemptUrl = `${await app.getUrl()}/api/v1/practice-attempts/attempt`;
  const questionImage = `${attemptUrl}/units/u1/image`;
  assert.equal((await fetch(questionImage, { headers: { Authorization: 'Bearer another-teacher' } })).status, 403);
  const publishedImage = await fetch(questionImage, student);
  assert.equal(publishedImage.status, 200);
  assert.deepEqual(Buffer.from(await publishedImage.arrayBuffer()), previewJpeg);
  const attempt = (await (await fetch(attemptUrl, student)).json()).data;
  assert.deepEqual(attempt.activity.pdfSourceNames, ['Ôn tập 1.pdf', 'Ôn tập 2.pdf']);
  assert.ok(!('pdfSources' in attempt.activity));
  const reviewSource = `${attemptUrl}/review-sources/1`;
  assert.equal((await fetch(reviewSource)).status, 401);
  assert.equal((await fetch(reviewSource, { headers: { Authorization: 'Bearer another-teacher' } })).status, 403);
  assert.equal((await fetch(`${attemptUrl}/review-sources/2`, student)).status, 404);
  const originalPdf = await fetch(reviewSource, student);
  assert.equal(originalPdf.headers.get('content-type'), 'application/pdf');
  assert.deepEqual(Buffer.from(await originalPdf.arrayBuffer()), sources[1]);
  hasClassAccess = false;
  assert.equal((await fetch(questionImage, student)).status, 403);
  assert.equal((await fetch(reviewSource, student)).status, 403);
  assert.ok(!('pdfSourceNames' in (await (await fetch(attemptUrl, student)).json()).data.activity));
});
