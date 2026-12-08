import type { RestrictionType } from "./admin.schemas.js";

export interface AbuseRuleConfig {
  ruleId: string;
  enabled: boolean;
  severity: "low" | "medium" | "high";
  scoreDelta: number;
  thresholds: Record<string, number>;
  autoRestriction?: {
    type: RestrictionType;
    durationMinutes: number;
  };
}

export const DEFAULT_ABUSE_RULES: Readonly<Record<string, AbuseRuleConfig>> = Object.freeze({
  forbidden_field_probe: {
    ruleId: "forbidden_field_probe",
    enabled: true,
    severity: "high",
    scoreDelta: 45,
    thresholds: { minSignalsPerHour: 1 },
    autoRestriction: { type: "request_slowdown", durationMinutes: 30 },
  },
  resource_enumeration: {
    ruleId: "resource_enumeration",
    enabled: true,
    severity: "medium",
    scoreDelta: 35,
    thresholds: { minDistinctNotFound10m: 20 },
    autoRestriction: { type: "request_slowdown", durationMinutes: 30 },
  },
  join_code_bruteforce: {
    ruleId: "join_code_bruteforce",
    enabled: true,
    severity: "high",
    scoreDelta: 45,
    thresholds: { minFailedJoinsPerHour: 10 },
    autoRestriction: { type: "join_blocked", durationMinutes: 60 },
  },
  ai_tutor_spam: {
    ruleId: "ai_tutor_spam",
    enabled: true,
    severity: "medium",
    scoreDelta: 35,
    thresholds: {
      maxRequestsPerHour: 40,
      maxRateLimitedPerHour: 5,
      maxDuplicatePromptHashPerHour: 10,
    },
    autoRestriction: { type: "chat_cooldown", durationMinutes: 30 },
  },
  resource_quota_abuse: {
    ruleId: "resource_quota_abuse",
    enabled: true,
    severity: "medium",
    scoreDelta: 30,
    thresholds: {
      minGrantIpMismatchPerHour: 3,
      minOperationKeyConflictsPerHour: 10,
      minUploadQuotaHitsPerHour: 5,
    },
    autoRestriction: { type: "upload_blocked", durationMinutes: 60 },
  },
  account_multi_ip_or_script: {
    ruleId: "account_multi_ip_or_script",
    enabled: true,
    severity: "medium",
    scoreDelta: 25,
    thresholds: {
      minDistinctIpsPerHour: 5,
      minMissingAzpWithAnomalies: 3,
    },
    autoRestriction: { type: "request_slowdown", durationMinutes: 20 },
  },
});

export interface UserBehaviorSnapshot {
  forbiddenFieldCount1h: number;
  distinctNotFoundTargets10m: number;
  failedJoinClassCount1h: number;
  chatRequests1h: number;
  chatRateLimited1h: number;
  maxDuplicatePromptHashCount1h: number;
  mediaGrantIpMismatch1h: number;
  operationKeyConflicts1h: number;
  uploadQuotaHits1h: number;
  distinctIps1h: number;
  missingAzpCount1h: number;
  otherAnomalyCount1h: number;
}

export interface TriggeredRuleHit {
  ruleId: string;
  severity: "low" | "medium" | "high";
  scoreDelta: number;
  autoRestriction?: {
    type: RestrictionType;
    durationMinutes: number;
  };
}

export function mergeAbuseRuleConfigs(
  overrides?: Record<string, { enabled?: boolean; thresholds?: Record<string, number> }>,
): Record<string, AbuseRuleConfig> {
  const merged: Record<string, AbuseRuleConfig> = {};
  for (const [id, base] of Object.entries(DEFAULT_ABUSE_RULES)) {
    const custom = overrides?.[id];
    merged[id] = {
      ...base,
      enabled: custom?.enabled !== undefined ? Boolean(custom.enabled) : base.enabled,
      thresholds: {
        ...base.thresholds,
        ...(custom?.thresholds ?? {}),
      },
    };
  }
  return merged;
}

/**
 * Pure behavioral rule evaluation:
 * Never treats a single client hint (UA, Origin, or missing azp alone) as proof of abuse.
 */
export function evaluateAbuseRules(
  snapshot: UserBehaviorSnapshot,
  configs: Record<string, AbuseRuleConfig> = mergeAbuseRuleConfigs(),
): TriggeredRuleHit[] {
  const hits: TriggeredRuleHit[] = [];

  const forbiddenRule = configs.forbidden_field_probe;
  if (forbiddenRule?.enabled && snapshot.forbiddenFieldCount1h >= (forbiddenRule.thresholds.minSignalsPerHour ?? 1)) {
    hits.push({
      ruleId: forbiddenRule.ruleId,
      severity: forbiddenRule.severity,
      scoreDelta: forbiddenRule.scoreDelta,
      autoRestriction: forbiddenRule.autoRestriction,
    });
  }

  const enumRule = configs.resource_enumeration;
  if (enumRule?.enabled && snapshot.distinctNotFoundTargets10m >= (enumRule.thresholds.minDistinctNotFound10m ?? 20)) {
    hits.push({
      ruleId: enumRule.ruleId,
      severity: enumRule.severity,
      scoreDelta: enumRule.scoreDelta,
      autoRestriction: enumRule.autoRestriction,
    });
  }

  const joinRule = configs.join_code_bruteforce;
  if (joinRule?.enabled && snapshot.failedJoinClassCount1h >= (joinRule.thresholds.minFailedJoinsPerHour ?? 10)) {
    hits.push({
      ruleId: joinRule.ruleId,
      severity: joinRule.severity,
      scoreDelta: joinRule.scoreDelta,
      autoRestriction: joinRule.autoRestriction,
    });
  }

  const chatRule = configs.ai_tutor_spam;
  if (chatRule?.enabled) {
    const overReq = snapshot.chatRequests1h > (chatRule.thresholds.maxRequestsPerHour ?? 40);
    const over429 = snapshot.chatRateLimited1h >= (chatRule.thresholds.maxRateLimitedPerHour ?? 5);
    const overDup =
      snapshot.maxDuplicatePromptHashCount1h >= (chatRule.thresholds.maxDuplicatePromptHashPerHour ?? 10);
    const hitCount = [overReq, over429, overDup].filter(Boolean).length;
    if (hitCount > 0) {
      hits.push({
        ruleId: chatRule.ruleId,
        severity: hitCount >= 2 ? "high" : chatRule.severity,
        scoreDelta: hitCount >= 2 ? chatRule.scoreDelta + 25 : chatRule.scoreDelta,
        autoRestriction:
          hitCount >= 2
            ? { type: "chat_reduced_quota", durationMinutes: 120 }
            : chatRule.autoRestriction,
      });
    }
  }

  const resourceRule = configs.resource_quota_abuse;
  if (resourceRule?.enabled) {
    const ipMismatch = snapshot.mediaGrantIpMismatch1h >= (resourceRule.thresholds.minGrantIpMismatchPerHour ?? 3);
    const opConflict =
      snapshot.operationKeyConflicts1h >= (resourceRule.thresholds.minOperationKeyConflictsPerHour ?? 10);
    const uploadHits = snapshot.uploadQuotaHits1h >= (resourceRule.thresholds.minUploadQuotaHitsPerHour ?? 5);
    if (ipMismatch || opConflict || uploadHits) {
      hits.push({
        ruleId: resourceRule.ruleId,
        severity: resourceRule.severity,
        scoreDelta: resourceRule.scoreDelta,
        autoRestriction: resourceRule.autoRestriction,
      });
    }
  }

  const accountRule = configs.account_multi_ip_or_script;
  if (accountRule?.enabled) {
    const multiIp = snapshot.distinctIps1h >= (accountRule.thresholds.minDistinctIpsPerHour ?? 5);
    // C6.4c: missing azp ONLY contributes score when accompanied by other behavioral anomalies
    const missingAzpCombo =
      snapshot.missingAzpCount1h >= (accountRule.thresholds.minMissingAzpWithAnomalies ?? 3) &&
      snapshot.otherAnomalyCount1h >= 1;
    if (multiIp || missingAzpCombo) {
      hits.push({
        ruleId: accountRule.ruleId,
        severity: accountRule.severity,
        scoreDelta: accountRule.scoreDelta,
        autoRestriction: accountRule.autoRestriction,
      });
    }
  }

  return hits;
}

export function decayRiskScore(
  previousScore: number,
  previousUpdatedAt: Date | null | undefined,
  now: Date = new Date(),
  halfLifeHours = 24,
): number {
  if (!previousScore || previousScore <= 0) return 0;
  if (!previousUpdatedAt) return previousScore;
  const elapsedMs = Math.max(0, now.getTime() - new Date(previousUpdatedAt).getTime());
  const factor = Math.pow(0.5, elapsedMs / (halfLifeHours * 3600_000));
  const next = previousScore * factor;
  return next < 0.5 ? 0 : Math.round(next * 100) / 100;
}

export const RISK_CASE_THRESHOLD = 30;
export const RISK_AUTO_RESTRICTION_THRESHOLD = 60;
