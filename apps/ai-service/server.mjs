import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

const modelPrefixes = { 'chat-tutor': 'PDF_REVIEW_AI', 'grading': 'PDF_REVIEW_AI', 'pdf-review': 'PDF_REVIEW_AI', 'pdf-review-ocr': 'PDF_REVIEW_OCR' };
const modelsPath = '/api/v1/models';
const maxBodyBytes = 12 * 1024 * 1024;
const tutorRequestId = /^[a-f0-9-]{36}$/u;

class RequestError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function configuredModel(environment, id) {
  if (!Object.hasOwn(modelPrefixes, id)) return undefined;
  const prefix = modelPrefixes[id];
  const base = environment[`${prefix}_BASE_URL`]?.trim();
  const name = environment[`${prefix}_MODEL`]?.trim();
  if (!base && !name) return undefined;
  const url = URL.parse(base ?? '');
  if (!name || !url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new RequestError(503, 'Check the AI model configuration.');
  }
  url.pathname = url.pathname.replace(/\/+$/u, '') + '/';
  const key = environment[`${prefix}_API_KEY`]?.trim();
  return { url, name, headers: key ? { Authorization: `Bearer ${key}` } : {} };
}

async function upstream(model, path, signal, body) {
  try {
    return await fetch(new URL(path, model.url), {
      signal,
      redirect: 'error',
      headers: body ? { ...model.headers, 'Content-Type': 'application/json' } : model.headers,
      method: body ? 'POST' : 'GET',
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new RequestError(503, 'Could not connect to the configured model.');
  }
}

async function modelJson(response) {
  if (response.ok) {
    try { return await response.json(); } catch { /* Invalid upstream JSON. */ }
  } else {
    void response.body?.cancel().catch(() => undefined);
  }
  if (response.status === 503) throw new RequestError(503, 'The configured model is not ready.');
  throw new RequestError(502, 'The configured model returned an unusable response.');
}

function isMessage(message) {
  if (!['system', 'user', 'assistant'].includes(message?.role)) return false;
  if (typeof message.content === 'string') return true;
  return Array.isArray(message.content) && message.content.every(part => {
    if (part?.type === 'text') return typeof part.text === 'string';
    const url = part?.image_url?.url;
    return part?.type === 'image_url' && typeof url === 'string' && /^data:image\/jpeg;base64,[\w+/=]+$/u.test(url);
  });
}

async function readCompletion(request) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > maxBodyBytes) throw new RequestError(413, 'The request is too large.');
    chunks.push(chunk);
  }
  let body;
  try { body = JSON.parse(Buffer.concat(chunks).toString()); } catch { throw new RequestError(400, 'Expected a JSON request.'); }
  if (typeof body?.model !== 'string' || !Array.isArray(body.messages) || !body.messages.length ||
      !body.messages.every(isMessage) || (body.stream !== undefined && body.stream !== false)) {
    throw new RequestError(400, 'Expected a model and non-streaming messages with text or inline JPEG images.');
  }
  return body;
}

export function createModelQueue(capacity = 12) {
  const waiting = [];
  let busy = false;
  function drain() {
    if (busy || !waiting.length) return;
    const now = Date.now();
    const effective = item => now - item.createdAt >= 60_000 ? 0 : item.priority;
    waiting.sort((a, b) => effective(a) - effective(b) || a.createdAt - b.createdAt);
    const item = waiting.shift();
    item.cleanup();
    busy = true;
    Promise.resolve().then(item.run).then(item.resolve, item.reject).finally(() => { busy = false; drain(); });
  }
  return (priority, signal, milliseconds, run) => new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new RequestError(499, 'Request cancelled.', 'CANCELLED'));
    if (busy && waiting.length >= capacity) return reject(new RequestError(503, 'Model queue is full.', 'QUEUE_FULL'));
    const remove = error => {
      const index = waiting.indexOf(item);
      if (index < 0) return;
      waiting.splice(index, 1);
      item.cleanup();
      reject(error);
    };
    const abort = () => remove(new RequestError(499, 'Request cancelled.', 'CANCELLED'));
    const timer = setTimeout(() => remove(new RequestError(504, 'Model queue timed out.', 'QUEUE_TIMEOUT')), milliseconds);
    const item = { priority, createdAt: Date.now(), run, resolve, reject, cleanup() {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
    } };
    signal.addEventListener('abort', abort, { once: true });
    waiting.push(item);
    drain();
  });
}

export function createAiServer(environment = process.env) {
  const capacity = Number(environment.AI_MODEL_QUEUE_CAPACITY ?? 12);
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 100) throw new Error('Invalid AI_MODEL_QUEUE_CAPACITY.');
  const schedule = createModelQueue(capacity);
  const tutorJobs = new Map();
  let tutorFailures = 0;
  let openUntil = 0;
  let probeRunning = false;
  return createServer(async (request, response) => {
    const disconnect = new AbortController();
    response.once('close', () => disconnect.abort());
    const reply = (status, body, headers = {}) => {
      if (response.destroyed) return;
      response.writeHead(status, { 'Content-Type': 'application/json', ...(status === 413 ? { Connection: 'close' } : {}), ...headers });
      response.end(JSON.stringify(body));
    };
    try {
      if (request.method === 'DELETE' && request.url?.startsWith('/api/v1/tutor-requests/')) {
        const job = tutorJobs.get(request.url.slice('/api/v1/tutor-requests/'.length));
        if (!job) throw new RequestError(404, 'Tutor request not found.');
        if (job.started) throw new RequestError(409, 'Tutor inference has already started.');
        job.cancel.abort();
        return reply(200, { cancelled: true });
      }
      if (request.method === 'GET' && request.url === modelsPath) {
        const data = Object.keys(modelPrefixes).filter(id => configuredModel(environment, id)).map(id => ({ id, object: 'model' }));
        return reply(200, { object: 'list', data });
      }
      if (request.method === 'GET' && request.url?.startsWith(`${modelsPath}/`)) {
        const id = request.url.slice(modelsPath.length + 1);
        const model = configuredModel(environment, id);
        if (!model) throw new RequestError(404, 'The requested model is not configured.');
        const signal = AbortSignal.any([disconnect.signal, AbortSignal.timeout(4_000)]);
        const status = await upstream(model, 'health', signal);
        void status.body?.cancel().catch(() => undefined);
        // Compatible completion servers may omit the llama.cpp health route.
        if (!status.ok && ![404, 405].includes(status.status)) throw new RequestError(503, 'The configured model is not ready.');
        const catalog = await modelJson(await upstream(model, 'models', signal));
        if (!Array.isArray(catalog?.data) || !catalog.data.some(item => item?.id === model.name)) {
          throw new RequestError(503, 'The configured model is missing from the upstream catalog.');
        }
        return reply(200, { id, object: 'model' }, { 'X-Kazhen-Upstream-Model': encodeURIComponent(model.name) });
      }
      if (request.method === 'POST' && request.url === '/api/v1/chat/completions') {
        const body = await readCompletion(request);
        const model = configuredModel(environment, body.model);
        if (!model) throw new RequestError(404, 'The requested model is not configured.');
        const tutor = body.model === 'chat-tutor';
        const { messages, max_tokens, temperature, response_format, thinking_budget_tokens, chat_template_kwargs } = body;
        const complete = async () => {
          disconnect.signal.throwIfAborted();
          if (tutor && (openUntil > Date.now() || probeRunning)) throw new RequestError(503, 'Tutor is temporarily unavailable.', 'AI_SERVICE_UNAVAILABLE');
          const probe = tutor && openUntil !== 0;
          if (probe) probeRunning = true;
          // Keep the slot until the upstream returns or its execution deadline expires.
          // Closing a tutor client socket does not establish that llama.cpp stopped computing.
          const timeout = AbortSignal.timeout(tutor ? 85_000 : 420_000);
          const signal = tutor ? timeout : AbortSignal.any([disconnect.signal, timeout]);
          try {
            const result = await modelJson(await upstream(model, 'chat/completions', signal, {
              model: model.name, stream: false, messages, max_tokens, temperature, response_format, thinking_budget_tokens, chat_template_kwargs,
            }));
            if (tutor) { tutorFailures = 0; openUntil = 0; }
            return result;
          } catch (error) {
            if (tutor && (probe || ++tutorFailures >= 3)) openUntil = Date.now() + 30_000;
            if (tutor && timeout.aborted) throw new RequestError(504, 'Tutor inference timed out.', 'INFERENCE_TIMEOUT');
            throw error;
          } finally { if (probe) probeRunning = false; }
        };
        if (tutor && openUntil > Date.now()) throw new RequestError(503, 'Tutor is temporarily unavailable.', 'AI_SERVICE_UNAVAILABLE');
        if (!tutor) {
          const result = body.model === 'pdf-review-ocr' ? await complete()
            : await schedule(body.model === 'grading' ? 2 : 3, disconnect.signal, 180_000, complete);
          return reply(200, { ...result, model: body.model }, { 'X-Kazhen-Upstream-Model': encodeURIComponent(model.name) });
        }
        const id = body.request_id;
        if (id !== undefined && (typeof id !== 'string' || !tutorRequestId.test(id) || tutorJobs.has(id))) {
          throw new RequestError(400, 'Invalid tutor request ID.');
        }
        const job = { started: false, cancel: new AbortController() };
        if (id) tutorJobs.set(id, job);
        response.writeHead(200, { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-store' });
        response.write(JSON.stringify({ state: 'QUEUED' }) + '\n');
        try {
          const result = await schedule(1, AbortSignal.any([disconnect.signal, job.cancel.signal]), 75_000, () => {
            job.started = true;
            if (!response.destroyed) response.write(JSON.stringify({ state: 'THINKING' }) + '\n');
            return complete();
          });
          if (!response.destroyed) response.end(JSON.stringify({ result }) + '\n');
        } catch (error) {
          if (!response.destroyed) response.end(JSON.stringify({ error: {
            code: error.code ?? (error.status === 503 ? 'AI_SERVICE_UNAVAILABLE' : 'INFERENCE_FAILURE'), status: error.status ?? 502,
          } }) + '\n');
        } finally { if (id) tutorJobs.delete(id); }
        return;
      }
      throw new RequestError(404, 'Route not found.');
    } catch (error) {
      if (error instanceof RequestError) return reply(error.status, { error: { message: error.message, code: error.code } });
      reply(500, { error: { message: 'AI Service could not process the request.' } });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.AI_SERVICE_PORT ?? 3002);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('AI_SERVICE_PORT must be between 1 and 65535.');
  createAiServer().listen(port, process.env.AI_SERVICE_HOST ?? '127.0.0.1');
}
