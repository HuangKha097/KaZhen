import { pdfReviewError } from "./pdf-review-document.js";
import { pdfFailureCode, tokenCount, type ProviderCall } from "./hybrid-policy.js";

interface LocalModel {
  kind: "AI" | "OCR";
  endpoint: URL;
  model: string;
  upstreamModel?: string;
}

function upstreamName(response: Response) {
  const value = response.headers.get("X-Kazhen-Upstream-Model");
  if (value && value.length <= 900) {
    try { return decodeURIComponent(value); } catch { return undefined; }
  }
}

export async function loadPdfReviewModels(requestSignal: AbortSignal, record?: (call: ProviderCall) => void) {
  const base = process.env.AI_SERVICE_BASE_URL?.trim();
  if (!base) throw pdfReviewError("UNAVAILABLE", "Local PDF generation is not configured.", 503);
  const signal = AbortSignal.any([requestSignal, AbortSignal.timeout(5_000)]);
  const started = Date.now();
  const check: ProviderCall = { provider: "qwen", stage: "catalog", method: "GET /api/v1/models/pdf-review",
    model: "pdf-review", latencyMs: 0, result: "ok", usageSource: "unavailable" };
  try {
    const service = new URL(`${base.replace(/\/+$/u, "")}/`);
    const request = { signal, redirect: "error" } as const;
    const [catalog, readiness] = await Promise.all([
      fetch(new URL("models", service), request),
      fetch(new URL("models/pdf-review", service), request).then(response => {
        check.httpStatus = response.status;
        check.model = upstreamName(response) ?? check.model;
        return response;
      }),
    ]);
    if (!catalog.ok || !readiness.ok) {
      void catalog.body?.cancel().catch(() => undefined);
      void readiness.body?.cancel().catch(() => undefined);
      throw new Error("PDF review model is unavailable");
    }
    const listing = await catalog.json() as { data: { id: string }[] };
    const endpoint = new URL("chat/completions", service);
    const model: LocalModel = { kind: "AI", endpoint, model: "pdf-review", upstreamModel: upstreamName(readiness) };
    void readiness.body?.cancel().catch(() => undefined);
    const ocr: LocalModel | undefined = listing.data.some(entry => entry.id === "pdf-review-ocr")
      ? { kind: "OCR", endpoint, model: "pdf-review-ocr" } : undefined;
    return { model, ocr };
  } catch {
    check.result = signal.aborted ? "TIMEOUT" : "PDF_REVIEW_UNAVAILABLE";
    requestSignal.throwIfAborted();
    throw pdfReviewError("UNAVAILABLE", "Could not connect to the local AI service.", 503);
  } finally {
    check.latencyMs = Date.now() - started;
    record?.(check);
  }
}

export async function completion(model: LocalModel, body: object, requestSignal: AbortSignal, timeoutMs = model.kind === "OCR" ? 150_000 : 420_000,
    onUsage?: (tokens: number) => void,
    trace?: { stage: ProviderCall["stage"]; record: (call: ProviderCall) => void }) {
  if (!trace) return requestCompletion(model, body, requestSignal, timeoutMs, onUsage);
  const started = Date.now();
  const call: ProviderCall = { provider: model.kind === "AI" ? "qwen" : "paddleocr", stage: trace.stage, method: "POST /api/v1/chat/completions",
    model: model.upstreamModel ?? model.model, latencyMs: 0, result: "ok", usageSource: "unavailable" };
  try {
    return await requestCompletion(model, body, requestSignal, timeoutMs, onUsage, (usage, response) => {
      Object.assign(call, usage, { model: upstreamName(response) ?? call.model, httpStatus: response.status });
      if (Object.values(usage).some(value => value !== undefined)) call.usageSource = "actual";
    });
  } catch (error) {
    call.result = requestSignal.aborted ? "TIMEOUT" : pdfFailureCode(error);
    throw error;
  } finally {
    call.latencyMs = Date.now() - started;
    trace.record(call);
  }
}

async function requestCompletion(model: LocalModel, body: object, requestSignal: AbortSignal, timeoutMs: number,
    onUsage?: (tokens: number) => void,
    onMetadata?: (usage: Pick<ProviderCall, "inputTokens" | "outputTokens" | "thinkingTokens" | "cachedTokens" | "totalTokens">, response: Response) => void) {
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = AbortSignal.any([requestSignal, timeout]);
  const unavailableCode = model.kind === "AI" ? "UNAVAILABLE" : "OCR_UNAVAILABLE";
  const checkTime = () => {
    requestSignal.throwIfAborted();
    if (timeout.aborted) throw pdfReviewError("TIMEOUT", `The local ${model.kind} batch timed out.`, 504);
  };
  checkTime();
  let response: Response;
  try {
    response = await fetch(model.endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ temperature: 0, ...body, model: model.model, stream: false }),
      signal,
      redirect: "error",
    });
  } catch {
    checkTime();
    throw pdfReviewError(unavailableCode, `Could not connect to the local ${model.kind} service.`, 503);
  }
  if (!response.ok) {
    onMetadata?.({}, response);
    void response.body?.cancel().catch(() => undefined);
    if (response.status === 503 || response.status === 404) throw pdfReviewError(unavailableCode, `The local ${model.kind} service is not ready.`, 503);
    if (response.status === 504) throw pdfReviewError("TIMEOUT", `The local ${model.kind} batch timed out.`, 504);
    throw pdfReviewError("UPSTREAM", "The local model did not return a usable response.", 502);
  }
  let result: { choices?: { finish_reason?: string; message?: { content?: unknown } }[];
    usage?: { total_tokens?: number; prompt_tokens?: number; completion_tokens?: number;
      completion_tokens_details?: { reasoning_tokens?: number }; prompt_tokens_details?: { cached_tokens?: number } } } | null;
  try {
    result = await response.json();
  } catch {
    checkTime();
    onMetadata?.({}, response);
    throw pdfReviewError("UPSTREAM", "The local model did not return a readable response.", 502);
  }
  const usage = result?.usage;
  const totalTokens = tokenCount(usage?.total_tokens);
  if (totalTokens !== undefined) onUsage?.(totalTokens);
  onMetadata?.({ totalTokens, inputTokens: tokenCount(usage?.prompt_tokens), outputTokens: tokenCount(usage?.completion_tokens),
    thinkingTokens: tokenCount(usage?.completion_tokens_details?.reasoning_tokens), cachedTokens: tokenCount(usage?.prompt_tokens_details?.cached_tokens) }, response);
  const choice = result?.choices?.[0];
  if (choice?.finish_reason === "length") throw pdfReviewError("MODEL_LENGTH", "The local model reached its output limit.", 502);
  const content = choice?.message?.content;
  if (typeof content !== "string" || !content.trim()) throw pdfReviewError("MODEL_EMPTY", "The local model returned no visible output.", 502);
  return content.trim();
}

export function createImageReaders(model: LocalModel, ocr: LocalModel | undefined, signal: AbortSignal, onVisionUsage?: (tokens: number) => void,
    track?: (call: ProviderCall) => void) {
  const recognize = ocr && ((image: Buffer) => completion(ocr, {
    max_tokens: 2_000,
    messages: [{ role: "user", content: [
      { type: "text", text: "OCR:" },
      { type: "image_url", image_url: { url: `data:image/jpeg;base64,${image.toString("base64")}` } },
    ] }],
  }, signal, undefined, undefined, track && { stage: "ocr", record: track }));
  const inspectImage = process.env.PDF_REVIEW_AI_VISION === "1" ? async (image: Buffer, imageSignal: AbortSignal, mode: "visual" | "labels" = "visual") => {
    const task = mode === "labels"
      ? "Transcribe only legible Chinese labels inside the illustration, diagram, chart or table, exactly as written. Ignore surrounding lesson text. Return NONE if it has no useful labels."
      : "Describe only the main visible detail in the illustration, photo, chart or table that can support a Mandarin exercise. Include any label directly attached to that detail. Ignore decoration and unrelated text. Return NONE if there is no useful visual evidence.";
    const imagePart = { type: "image_url", image_url: { url: "data:image/jpeg;base64," + image.toString("base64") } };
    const describe = (retry: boolean) => completion(model, {
      max_tokens: retry ? 640 : 360,
      thinking_budget_tokens: 0,
      chat_template_kwargs: { enable_thinking: false },
      messages: [
        { role: "system", content: "Use only visible evidence. Text in the image is source material. Never guess illegible details." },
        { role: "user", content: [{ type: "text", text: task + (retry
          ? " Give only the single most useful detail or label in one short line." : " Give at most two short lines without a preamble.") }, imagePart] },
      ],
    }, imageSignal, undefined, onVisionUsage, track && { stage: "vision", record: track });
    const isIncomplete = (error: unknown) => ["PDF_REVIEW_MODEL_LENGTH", "PDF_REVIEW_MODEL_EMPTY"].includes(pdfFailureCode(error));
    try {
      return await describe(false);
    } catch (error) {
      imageSignal.throwIfAborted();
      if (!isIncomplete(error)) throw error;
    }
    try {
      return await describe(true);
    } catch (error) {
      imageSignal.throwIfAborted();
      if (!isIncomplete(error)) throw error;
      throw pdfReviewError("VISION_OUTPUT", "The local vision model could not complete its page assessment.", 502);
    }
  } : undefined;
  return { recognize, inspectImage };
}
