import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

function loadTs(filename, overrides = {}) {
  const compiled = ts.transpileModule(readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } });
  const module = { exports: {} }; const require = createRequire(filename);
  new Function('require', 'module', 'exports', compiled.outputText)(id => overrides[id] ?? require(id), module, module.exports);
  return module.exports;
}
const apiResponse = loadTs(new URL('../app/api-response.ts', import.meta.url));
const { cancelPdfJob, estimatePdfReview, generatePdfReview, runRecoverablePdfReview } = loadTs(new URL('../app/_pdf-review/pdf-review-api.ts', import.meta.url), { '../api-response': apiResponse });

test('limited Markdown renders structure and Unicode while escaping HTML, links, images and malformed input', () => {
  const filename = new URL('../app/ui/chat-markdown.tsx', import.meta.url);
  const { ChatMarkdown } = loadTs(filename);
  const render = text => renderToStaticMarkup(React.createElement(ChatMarkdown, { text }));
  const html = render('## Chào buổi sáng\n\n1. **早上好** (zǎoshang hǎo)\n2. *您早！* (Nín zǎo!)\n\nVí dụ:\n老师，早上好！');
  assert.match(html, /<h4>Chào buổi sáng<\/h4>/); assert.match(html, /<ol start="1">/);
  assert.match(html, /<strong>早上好<\/strong>/); assert.match(html, /<em>您早！<\/em>/);
  assert.match(html, /Nín zǎo/); assert.match(html, /<br\/>老师，早上好！/);
  const hostile = render('<img src=x onerror=alert(1)>\n[open](javascript:alert(1))\n![img](data:text/html,evil)');
  assert.ok(!/<(?:img|script|iframe|a)(?:\s|>)/u.test(hostile)); assert.match(hostile, /&lt;img/);
  assert.match(render('**unfinished'), /\*\*unfinished/);
  assert.match(render('**'), />\*\*</);
  assert.match(render('*'), />\*</);
  assert.match(render('```literal\n**retain**'), /\*\*retain\*\*/);
});

test('PDF client estimates before approval, sends exact credit ceiling and retains NDJSON Unicode/references', async t => {
  const previous = process.env.NEXT_PUBLIC_API_BASE_URL; process.env.NEXT_PUBLIC_API_BASE_URL = 'https://fixture.invalid/api/v1';
  t.after(() => { if (previous === undefined) delete process.env.NEXT_PUBLIC_API_BASE_URL; else process.env.NEXT_PUBLIC_API_BASE_URL = previous; });
  const requests = []; const source = { limits: { maxFiles: 2, maxPages: 50 }, enabled: true, remaining: 100000, available: 56000, reserved: 44000 };
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push({ url, options });
    if (url.endsWith('/estimate')) return Response.json({ data: { totalPages: 3, estimate: { maximum: 44000 }, balance: source } });
    return new Response([{ type: 'ready' }, { type: 'reservation', balance: source },
      { type: 'result', result: { questions: [{ prompt: '您早！', knowledgeId: 'server-owned' }], credits: { committed: 1000 } } }]
      .map(event => JSON.stringify(event) + '\n').join(''), { headers: { 'Content-Type': 'application/x-ndjson' } });
  });
  const signal = new AbortController().signal;
  const files = [new File(['%PDF-1.4'], 'lesson.pdf', { type: 'application/pdf' })];
  const target = { lessonId: 'lesson', draftVersionId: 'draft' }; const options = { count: 2, language: 'vi', revision: 'review' };
  const estimate = await estimatePdfReview('fixture', target, files, options, signal);
  assert.equal(estimate.balance.limits.maxPages, 50);
  assert.equal(estimate.totalPages, 3); assert.equal(requests[0].options.body.get('maxCredits'), null);
  const progress = [];
  const result = await generatePdfReview('fixture', target, files, { ...options, operationKey: 'approved-id', maxCredits: estimate.estimate.maximum }, signal, event => progress.push(event));
  assert.equal(result.questions[0].prompt, '您早！'); assert.equal(result.questions[0].knowledgeId, 'server-owned');
  assert.equal(requests[1].options.body.get('maxCredits'), '44000');
  assert.equal(requests[1].options.body.get('operationKey'), 'approved-id');
  assert.equal(requests[1].options.body.get('revision'), 'review');
  assert.equal(progress[1].balance.reserved, 44000);
  assert.ok(requests.every(request => request.options.headers.Authorization === 'Bearer fixture'));
});

test('remaining energy follows settled balance and labels reservations without moving the bar', () => {
  const { RemainingEnergy } = loadTs(new URL('../app/ui/remaining-energy.tsx', import.meta.url));
  const render = (remaining, extra = {}) => renderToStaticMarkup(React.createElement(RemainingEnergy, {
    label: 'AI Lesson Credits', total: 100000, remaining, available: remaining, reserved: 0, frozen: 0,
    unit: 'credit', locale: 'en', t: (_vi, en) => en, ...extra,
  }));
  assert.match(render(100000), /aria-valuenow="100"/);
  assert.match(render(85000, { available: 75000, reserved: 10000 }), /aria-valuenow="85"/);
  assert.match(render(85000, { available: 75000, reserved: 10000 }), /10 reserved · 75 available/);
  assert.match(render(25000), /bg-amber-500/);
  assert.match(render(10000), /bg-red-600/);
  assert.match(render(0), /Allowance exhausted/);
  assert.doesNotMatch(render(Infinity, { total: 0 }), /NaN|Infinity|Allowance exhausted/);
});

test('PDF generation recovers a completed operation after the stream disconnects, without sending the files again', async t => {
  const previous = process.env.NEXT_PUBLIC_API_BASE_URL;
  process.env.NEXT_PUBLIC_API_BASE_URL = 'https://fixture.invalid/api/v1';
  t.after(() => { if (previous === undefined) delete process.env.NEXT_PUBLIC_API_BASE_URL; else process.env.NEXT_PUBLIC_API_BASE_URL = previous; });
  const result = { questions: [{ prompt: 'Recovered' }], credits: { committed: 2000 } };
  const key = crypto.randomUUID();
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, request) => {
    requests.push({ url, request });
    if (request.method === 'POST') return new Response('{"type":"ready"}\n', { headers: { 'Content-Type': 'application/x-ndjson' } });
    return Response.json({ data: { state: 'completed', result } });
  });
  const connection = [];
  const recovered = await runRecoverablePdfReview(async () => 'fixture', { lessonId: 'lesson', draftVersionId: 'draft' },
    [new File(['%PDF-1.4'], 'lesson.pdf')], { operationKey: key, maxCredits: 4000, count: 1, language: 'vi' },
    new AbortController().signal, false, () => {}, state => connection.push(state));
  assert.deepEqual(recovered, result);
  assert.deepEqual(connection, ['reconnecting']);
  assert.equal(requests.length, 2);
  assert.equal(requests[0].request.body.get('operationKey'), key);
  assert.equal(requests[1].url, `https://fixture.invalid/api/v1/lessons/lesson/pdf-review/drafts/draft/jobs/${key}`);
  assert.equal(requests[1].request.body, undefined);
});

test('PDF recovery retries an interrupted upload using the original approval and operation key', async t => {
  const previous = process.env.NEXT_PUBLIC_API_BASE_URL;
  process.env.NEXT_PUBLIC_API_BASE_URL = 'https://fixture.invalid/api/v1';
  t.after(() => { if (previous === undefined) delete process.env.NEXT_PUBLIC_API_BASE_URL; else process.env.NEXT_PUBLIC_API_BASE_URL = previous; });
  const key = crypto.randomUUID();
  const result = { questions: [], credits: { committed: 2000 } };
  let requests = 0;
  t.mock.method(globalThis, 'fetch', async (url, request) => {
    if (++requests === 1) {
      assert.equal(url, `https://fixture.invalid/api/v1/classes/class/challenges/pdf-review/jobs/${key}`);
      return Response.json({ data: { state: 'missing' } });
    }
    assert.equal(request.body.get('operationKey'), key);
    assert.equal(request.body.get('maxCredits'), '3000');
    assert.equal(request.body.get('file').name, 'lesson.pdf');
    return new Response(JSON.stringify({ type: 'result', result }) + '\n', { headers: { 'Content-Type': 'application/x-ndjson' } });
  });
  assert.deepEqual(await runRecoverablePdfReview(async () => 'fixture', { classId: 'class' },
    [new File(['%PDF-1.4'], 'lesson.pdf')], { operationKey: key, maxCredits: 3000, count: 1, language: 'vi' },
    new AbortController().signal, true, () => {}, () => {}), result);
  assert.equal(requests, 2);
});

test('explicit cancellation uses the approved job scope and reports an already completed result', async t => {
  const previous = process.env.NEXT_PUBLIC_API_BASE_URL;
  process.env.NEXT_PUBLIC_API_BASE_URL = 'https://fixture.invalid/api/v1';
  t.after(() => { if (previous === undefined) delete process.env.NEXT_PUBLIC_API_BASE_URL; else process.env.NEXT_PUBLIC_API_BASE_URL = previous; });
  const key = crypto.randomUUID();
  const result = { questions: [], credits: { committed: 2000 } };
  t.mock.method(globalThis, 'fetch', async (url, request) => {
    assert.equal(request.method, 'DELETE');
    assert.equal(request.headers.Authorization, 'Bearer fixture');
    assert.equal(request.body, undefined);
    if (url === `https://fixture.invalid/api/v1/classes/class/challenges/pdf-review/jobs/${key}`) {
      return Response.json({ data: { state: 'failed', code: 'PDF_REVIEW_CANCELLED' } });
    }
    assert.equal(url, `https://fixture.invalid/api/v1/lessons/lesson/pdf-review/drafts/draft/jobs/${key}`);
    return Response.json({ data: { state: 'completed', result } });
  });
  assert.deepEqual(await cancelPdfJob('fixture', { classId: 'class' }, key), { state: 'failed', code: 'PDF_REVIEW_CANCELLED' });
  assert.deepEqual(await cancelPdfJob('fixture', { lessonId: 'lesson', draftVersionId: 'draft' }, key), { state: 'completed', result });
});

test('the PDF progress card follows the teacher away from the editor and links to the correct class draft', () => {
  const provider = loadTs(new URL('../app/_pdf-review/pdf-job-provider.tsx', import.meta.url), {
    '@clerk/nextjs': {}, '../ui-provider': {}, './pdf-review-api': {}, './pdf-review-recovery': {},
  });
  let pathname = '/teacher/classes';
  const { PdfJobCard } = loadTs(new URL('../app/_pdf-review/pdf-job-card.tsx', import.meta.url), {
    'next/link': props => React.createElement('a', props),
    'next/navigation': { usePathname: () => pathname, useSearchParams: () => new URLSearchParams('class=class-1') },
    '../ui-provider': { useUi: () => ({ t: (_vi, en) => en }) },
    './pdf-review-loading': { pdfStageMessage: () => 'Checking documents.' },
    './pdf-job-provider': { ...provider, usePdfJobs: () => ({ cancel() {}, job: {
      pointer: { target: { classId: 'class-1' }, challengeDraft: 'new', operationKey: 'fixture' },
      phase: 'running', practice: false, count: 8, verified: 3, fileNames: [],
    } }) },
  });
  const render = () => renderToStaticMarkup(React.createElement(PdfJobCard));
  assert.match(render(), /3\/8 questions checked/);
  assert.match(render(), /value="3" max="8"/);
  assert.match(render(), />Cancel<\/button>/);
  assert.match(render(), /href="\/teacher\/challenges\/new\/pdf\?class=class-1"/);
  pathname = '/teacher/challenges/new/pdf';
  assert.equal(render(), '');
});
