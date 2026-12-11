import type { ProviderCall } from "./hybrid-policy.js";

export function estimatePdfOperatingCost(calls: readonly ProviderCall[], durationMs: number, callsOmitted: number) {
  const raw = process.env.PDF_ESTIMATED_INFRA_VND_PER_MINUTE;
  const rate = raw === undefined || raw.trim() === "" ? NaN : Number(raw);
  const validRate = Number.isSafeInteger(rate) && rate >= 0 && rate <= 1_000_000;
  const localMs = calls.filter(call => call.provider !== "gemini" && call.stage !== "catalog")
    .reduce((sum, call) => sum + call.latencyMs, 0);
  const externalCalls = calls.some(call => call.provider === "gemini" && call.stage === "draft");
  return {
    infrastructureEstimateVnd: validRate ? Math.round(durationMs * rate / 60_000) : null,
    localInferenceEstimateVnd: validRate && callsOmitted === 0 ? Math.round(Math.min(localMs, durationMs) * rate / 60_000) : null,
    externalEstimateVnd: callsOmitted === 0 && (!externalCalls || process.env.PDF_GEMINI_COST_FREE_TIER_CONFIRMED === "1") ? 0 : null,
  };
}
