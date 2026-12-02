import 'reflect-metadata';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { v2 as cloudinary } from 'cloudinary';
import { Module, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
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
import { PdfReviewService } from '../dist/lessons/pdf-review.service.js';
import { PracticeAttemptsController } from '../dist/practice/practice.controller.js';
import { PracticeService } from '../dist/practice/practice.service.js';

const first = 'Li Ming studies Chinese every Monday.';
const second = 'Wang Fang reads Chinese books on Saturday.';
const scanned = 'Zhang Wei writes Chinese characters on Wednesday.';
const version = '0123456789abcdef01234567';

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
      findReviewQuizzes: async () => saved, findByLessonVersionId: async () => saved },
    { findById: async () => ({ teacherId: 'teacher' }) },
    { getUserMemberships: async () => [{ classId: 'class', status: 'approved' }], canAccessClassContent: async () => hasClassAccess },
  );
  const practice = new PracticeService({ findById: async () => ({ userId: 'student', activityId: 'activity', lessonId: 'lesson' }) }, {},
    { findById: async () => saved[0] }, {}, { findById: async () => lesson }, { canAccessClassContent: async () => hasClassAccess });
  let modelCalls = 0;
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
    if (request.url === '/mock-image.jpg') {
      response.writeHead(200, { 'Content-Type': 'image/jpeg' }).end(previewJpeg);
      return;
    }
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const payload = JSON.parse(Buffer.concat(chunks).toString());
    modelCalls++;
    if (!modelReady || modelCalls === failAfter) {
      response.writeHead(503).end();
      return;
    }
    let content;
    if (payload.model === 'test-ocr') {
      assert.match(payload.messages[0].content[1].image_url.url, /^data:image\/jpeg;base64,\/9j\//u);
      content = scanned;
    } else if (payload.response_format?.json_schema.name === 'pdf_review_check') {
      const input = JSON.parse(payload.messages[1].content);
      assert.equal(input.requirements, expectRequirements);
      assert.ok(input.questions.every(question => !('correctAnswer' in question) && !('correctIndex' in question)));
      const checks = input.questions.map(question => {
        assert.ok(question.choices.every((choice, index) => choice.index === index && !/^[A-D]\. /u.test(choice.text)));
        const answerIndex = question.choices.find(choice => !['Tuesday', 'Friday', 'Sunday'].includes(choice.text)).index;
        return { index: question.index, valid: true, answerIndex: rejectAnswers ? (answerIndex + 1) % 4 : answerIndex,
          explanation: 'This answer follows from the details in the document.' };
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
      const sourceQuote = source.text.replace(/^Image observations: /u, '').split('.')[0] + '.';
      const answer = sourceQuote.split(' ').at(-1).slice(0, -1);
      const valid = {
        prompt: `Which day appears on page ${source.page}?`, options: ['A. ' + answer, 'B. Tuesday', 'C. Friday', 'D. Sunday'], correctIndex: 0,
        explanation: 'The schedule appears in the reading.', sourcePage: source.page, sourceQuote,
      };
      content = JSON.stringify({ questions: fullBatches ? Array.from({ length: payload.response_format.json_schema.schema.properties.questions.maxItems }, (_, index) => ({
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
  for (const key of ['PDF_REVIEW_AI_BASE_URL', 'PDF_REVIEW_AI_MODEL', 'PDF_REVIEW_OCR_BASE_URL', 'PDF_REVIEW_OCR_MODEL', 'PDF_REVIEW_AI_VISION']) {
    const old = process.env[key];
    delete process.env[key];
    t.after(() => { if (old !== undefined) process.env[key] = old; else delete process.env[key]; });
  }
  process.env.PDF_REVIEW_AI_BASE_URL = base;
  process.env.PDF_REVIEW_AI_MODEL = 'test-qwen';

  class TestModule {}
  Module({
    controllers: [LessonsController, PdfReviewController, PracticeAttemptsController, ChallengePdfReviewController],
    providers: [AuthGuard, RolesGuard, PdfReviewService, { provide: ChallengesService, useValue: {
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
    form.set('file', new Blob([bytes], { type: 'application/pdf' }), 'review.pdf');
    for (const [field, value] of Object.entries({ draftVersionId: version, language: 'vi', count: 4, ...fields })) form.set(field, String(value));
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

  async function challengeReview(token, count = 2) {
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
    `Student ${index + 1} studies Chinese on Monday. ${first.repeat(8)}`);
  const beforeAllPages = sourceBatches.length;
  const wholePdf = await generate('teacher', { count: 2 }, fixturePdf(allPages, 4200));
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

  failAfter = modelCalls + 3;
  const partial = await (await generate('teacher', { count: 25 }, longPdf)).json();
  assert.equal(partial.data.interrupted, true);
  assert.equal(partial.data.questions.length, 5);
  failAfter = undefined;
  fullBatches = false;

  modelReady = false;
  const unavailable = await generate();
  assert.equal(unavailable.status, 503);
  assert.equal((await unavailable.json()).error.code, 'PDF_REVIEW_UNAVAILABLE');
  modelReady = true;

  process.env.PDF_REVIEW_OCR_BASE_URL = base;
  process.env.PDF_REVIEW_OCR_MODEL = 'test-ocr';
  const ocr = await generate('teacher', { startPage: 3, endPage: 3 });
  const ocrJson = await ocr.json();
  assert.equal(ocr.status, 200, JSON.stringify(ocrJson));
  assert.deepEqual(ocrJson.data.ocrPages, [3]);
  assert.equal(ocrJson.data.questions[0].sourceQuote, scanned);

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
  t.mock.method(cloudinary, 'url', () => `${new URL(base).origin}/mock-image.jpg`);

  const { sourcePage, sourceQuote, ...unit } = questions[0];
  const save = () => fetch(`${endpoint}/activities`, {
    method: 'POST', headers: { Authorization: 'Bearer teacher', 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'quiz', readingText, title: 'PDF reading review', expectedDraftVersionId: version, units: [{ ...unit, id: 'u1', pdfImage: jpegData }] }),
  });
  currentVersion = 'ffffff6789abcdef01234567';
  const stale = await save();
  assert.equal(stale.status, 409);
  assert.equal((await stale.json()).error.code, 'PDF_REVIEW_DRAFT_CHANGED');
  assert.equal((await generate()).status, 409);
  assert.equal(saved.length, 0);
  assert.equal(upload.mock.callCount(), 0);

  currentVersion = version;
  assert.equal((await save()).status, 201);
  assert.equal(saved[0].lessonVersionId, version);
  assert.equal(saved[0].units[0].correctAnswer, 'Saturday');
  assert.match(saved[0].units[0].pdfImageId, /^kazhen\/pdf-question-images\//u);
  assert.ok(!('pdfImage' in saved[0].units[0]));
  assert.ok(!('sourceQuote' in saved[0].units[0]));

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

  const questionImage = `${await app.getUrl()}/api/v1/practice-attempts/attempt/units/u1/image`;
  assert.equal((await fetch(questionImage, { headers: { Authorization: 'Bearer another-teacher' } })).status, 403);
  const publishedImage = await fetch(questionImage, student);
  assert.equal(publishedImage.status, 200);
  assert.deepEqual(Buffer.from(await publishedImage.arrayBuffer()), previewJpeg);
  hasClassAccess = false;
  assert.equal((await fetch(questionImage, student)).status, 403);
});
