import { pdfReviewError } from "./pdf-review-document.js";
import { assertSafeText, pdfFailureCode, positiveSetting, tokenCount, type AiUsage, type ProviderCall } from "./hybrid-policy.js";

type GenerationPrompt = { messages: { role: string; content: string }[]; max_tokens: number; response_format: { json_schema: { schema: object } } };

export function geminiConfiguration() {
  const model = process.env.PDF_GEMINI_MODEL?.trim();
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!model || !/^[a-zA-Z0-9._-]+$/u.test(model) || !key) throw pdfReviewError("CONFIGURATION", "The external reasoning provider has not been configured.", 503);
  return { model, key, rpm: positiveSetting("PDF_GEMINI_RPM", 10_000),
    tpm: positiveSetting("PDF_GEMINI_TPM", 100_000_000), rpd: positiveSetting("PDF_GEMINI_RPD", 1_000_000),
    maxInput: positiveSetting("PDF_GEMINI_MAX_INPUT_CHARS", 100_000), timeoutMs: positiveSetting("PDF_GEMINI_TIMEOUT_MS", 180_000) };
}

export async function geminiCompletion(body: object, signal: AbortSignal, reserveQuota: (model: string, tokens: number) => Promise<void>,
    meter: (usage: Partial<AiUsage>) => void, track?: (call: ProviderCall) => void) {
  const config = geminiConfiguration();
  const prompt = body as GenerationPrompt;
  const source = prompt.messages.find(message => message.role === "user")?.content;
  if (typeof source !== "string" || source.length > config.maxInput || !Number.isSafeInteger(prompt.max_tokens) || prompt.max_tokens < 1 || prompt.max_tokens > 16_000) {
    throw pdfReviewError("TOKEN_BUDGET", "This batch exceeds the configured reasoning budget.", 422);
  }
  assertSafeText(source);
  // This model's output limit includes thinking; leave room for the structured draft.
  const structuredThinking = config.model === "gemini-3.8-flash";
  const maxOutputTokens = Math.min(16_000, prompt.max_tokens + (structuredThinking ? 1_024 : 0));
  const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(config.timeoutMs)]);
  const headers = { "Content-Type": "application/json", "x-goog-api-key": config.key };
  const started = Date.now();
  let inferenceStarted: number | undefined;
  let catalogReported = false;
  let httpStatus: number | undefined;
  let metadata: Pick<ProviderCall, "inputTokens" | "outputTokens" | "thinkingTokens" | "cachedTokens" | "totalTokens"> = {};
  const report = (stage: "catalog" | "draft", result: string, at: number) => track?.({
    provider: "gemini", model: config.model, stage, method: stage === "catalog" ? "GET /v1beta/models/{model}" : "POST /v1beta/models/{model}:generateContent",
    result, httpStatus, latencyMs: Date.now() - at, usageSource: Object.values(metadata).some(value => value !== undefined) ? "actual" : "unavailable", ...metadata,
  });
  try {
    // Validate configured IDs against the provider; never guess a model or follow a redirect.
    const catalog = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${config.model}`, { headers, signal: requestSignal, redirect: "error" });
    httpStatus = catalog.status;
    if (!catalog.ok) { await catalog.body?.cancel(); throw pdfReviewError("PROVIDER_CONFIGURATION", "The configured reasoning model could not be verified.", 503); }
    const info = await catalog.json() as { supportedGenerationMethods?: string[] };
    if (!info.supportedGenerationMethods?.includes("generateContent")) throw pdfReviewError("PROVIDER_CONFIGURATION", "The configured model does not support generation.", 503);
    report("catalog", "ok", started);
    catalogReported = true;
    // UTF-8 byte count is a conservative input token ceiling; reserve output including reasoning.
    await reserveQuota(config.model, Buffer.byteLength(JSON.stringify(prompt.messages)) + maxOutputTokens);
    meter({ requests: 1 });
    inferenceStarted = Date.now();
    httpStatus = undefined;
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${config.model}:generateContent`, {
      method: "POST", headers, signal: requestSignal, redirect: "error",
      body: JSON.stringify({ systemInstruction: { parts: [{ text: prompt.messages.filter(message => message.role === "system").map(message => message.content).join("\n") }] },
        contents: [{ role: "user", parts: [{ text: source }] }],
        generationConfig: { temperature: 0.2, maxOutputTokens, responseMimeType: "application/json", responseJsonSchema: prompt.response_format.json_schema.schema,
          ...(structuredThinking ? { thinkingConfig: { thinkingLevel: "low" } } : {}) } }),
    });
    httpStatus = response.status;
    if (!response.ok) {
      await response.body?.cancel();
      throw pdfReviewError(response.status === 429 ? "PROVIDER_QUOTA" : "PROVIDER_FAILURE", "The reasoning provider is temporarily unavailable. Your knowledge is retained.", response.status === 429 ? 429 : 502);
    }
    // Bound the response before parsing; provider output is untrusted too.
    const reader = response.body?.getReader();
    if (!reader) throw new Error();
    const chunks: Uint8Array[] = []; let size = 0;
    try { for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.byteLength;
      if (size > 512_000) throw new Error(); chunks.push(value); } } finally { await reader.cancel().catch(() => undefined); }
    const result = JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
      candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean }[] } }[];
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number; cachedContentTokenCount?: number; totalTokenCount?: number };
    };
    const usage = result.usageMetadata;
    metadata = { inputTokens: tokenCount(usage?.promptTokenCount), outputTokens: tokenCount(usage?.candidatesTokenCount),
      thinkingTokens: tokenCount(usage?.thoughtsTokenCount), cachedTokens: tokenCount(usage?.cachedContentTokenCount), totalTokens: tokenCount(usage?.totalTokenCount) };
    if (metadata.inputTokens !== undefined) meter({ inputTokens: metadata.inputTokens });
    if (metadata.outputTokens !== undefined) meter({ outputTokens: metadata.outputTokens });
    if (metadata.thinkingTokens !== undefined) meter({ reasoningTokens: metadata.thinkingTokens });
    const candidate = result.candidates?.[0];
    const text = candidate?.content?.parts?.filter(part => !part.thought).map(part => part.text ?? "").join("");
    if (candidate?.finishReason !== "STOP" || !text) throw pdfReviewError("PROVIDER_OUTPUT", "The reasoning provider returned incomplete material.", 502);
    try {
      const draft = JSON.parse(text);
      if (draft === null || typeof draft !== "object" || Array.isArray(draft)) throw new Error();
    } catch { throw pdfReviewError("PROVIDER_OUTPUT", "The reasoning provider did not return a structured draft.", 502); }
    assertSafeText(text);
    report("draft", "ok", inferenceStarted);
    return text;
  } catch (error) {
    const reason = requestSignal.aborted ? "TIMEOUT" : pdfFailureCode(error);
    if (inferenceStarted !== undefined) report("draft", reason, inferenceStarted);
    else if (!catalogReported) report("catalog", reason, started);
    signal.throwIfAborted();
    if (error instanceof Error && "getStatus" in error) throw error;
    throw pdfReviewError("PROVIDER_FAILURE", "The reasoning provider did not complete safely.", 502);
  }
}
