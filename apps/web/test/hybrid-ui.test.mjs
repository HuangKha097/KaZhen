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
const { estimatePdfReview, generatePdfReview, pdfCreditEntitlement } = loadTs(new URL('../app/_pdf-review/pdf-review-api.ts', import.meta.url), { '../api-response': apiResponse });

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
  const requests = []; const source = { limits: { maxFiles: 2, maxPages: 50 }, enabled: true };
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push({ url, options });
    if (url.endsWith('/entitlement')) return Response.json({ data: source });
    if (url.endsWith('/estimate')) return Response.json({ data: { totalPages: 3, estimate: { maximum: 44000 }, balance: source } });
    return new Response(JSON.stringify({ type: 'ready' }) + '\n' + JSON.stringify({ type: 'result', result: { questions: [{ prompt: '您早！', knowledgeId: 'server-owned' }], credits: { committed: 1000 } } }) + '\n', { headers: { 'Content-Type': 'application/x-ndjson' } });
  });
  const signal = new AbortController().signal;
  assert.equal((await pdfCreditEntitlement('fixture', signal)).limits.maxPages, 50);
  const files = [new File(['%PDF-1.4'], 'lesson.pdf', { type: 'application/pdf' })];
  const target = { lessonId: 'lesson', draftVersionId: 'draft' }; const options = { count: 2, language: 'vi' };
  const estimate = await estimatePdfReview('fixture', target, files, options, signal);
  assert.equal(estimate.totalPages, 3); assert.equal(requests[1].options.body.get('maxCredits'), null);
  const result = await generatePdfReview('fixture', target, files, { ...options, operationKey: 'approved-id', maxCredits: estimate.estimate.maximum }, signal, () => {});
  assert.equal(result.questions[0].prompt, '您早！'); assert.equal(result.questions[0].knowledgeId, 'server-owned');
  assert.equal(requests[2].options.body.get('maxCredits'), '44000');
  assert.equal(requests[2].options.body.get('operationKey'), 'approved-id');
  assert.ok(requests.every(request => request.options.headers.Authorization === 'Bearer fixture'));
});
