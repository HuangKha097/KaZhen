import { randomUUID } from "node:crypto";
import {
  BadRequestException,
  CallHandler,
  CanActivate,
  ConflictException,
  ExecutionContext,
  ForbiddenException,
  HttpException,
  Injectable,
  NestInterceptor,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { InjectConnection, InjectModel } from "@nestjs/mongoose";
import { Types, type ClientSession, type Connection, type Model } from "mongoose";
import { tap, type Observable } from "rxjs";
import { setMissingAzpObserver, type HttpRequest } from "../auth/auth.guard.js";
import { setChatPromptObserver } from "../chat/chat.service.js";
import { setContractErrorObserver, type ContractErrorSignal } from "../contract/http-contract.js";
import { pageResult, paginationWindow } from "../contract/pagination.js";
import {
  DEFAULT_ABUSE_RULES,
  RISK_AUTO_RESTRICTION_THRESHOLD,
  RISK_CASE_THRESHOLD,
  decayRiskScore,
  evaluateAbuseRules,
  mergeAbuseRuleConfigs,
  type TriggeredRuleHit,
  type UserBehaviorSnapshot,
} from "./abuse-rules.js";
import { AdminAuditService, type AdminRequestContext } from "./admin-audit.service.js";
import { hmacAuditValue, normalizeClientIp, sha256Hex, vietnamDayString } from "./admin-crypto.js";
import type {
  AdminMutationDto,
  AdminOccMutationDto,
  AdminSecurityCasesQueryDto,
  CreateUserRestrictionDto,
} from "./admin.dto.js";
import type { IpDeniedSignalSink } from "./admin.guards.js";
import { AdminIntentsService } from "./admin-intents.service.js";
import { AdminOutboxService } from "./admin-outbox.service.js";
import { RATE_LIMIT_POLICY_KEY, type RateLimitPolicyName } from "./admin-permissions.js";
import type { RestrictionType } from "./admin.schemas.js";

const FORBIDDEN_INPUT_FIELDS = new Set([
  "role",
  "score",
  "xp",
  "userid",
  "clerkuserid",
  "isadmin",
  "permissions",
  "roles",
  "amount",
  "finalpricevnd",
  "finalamountvnd",
  "discount",
  "discountamountvnd",
  "paymentstatus",
]);

export function toRouteTemplate(rawUrl: string | undefined): string {
  if (!rawUrl) return "/";
  const pathOnly = rawUrl.split("?")[0] || "/";
  return pathOnly
    .split("/")
    .map(seg => {
      if (!seg) return "";
      if (/^[a-fA-F0-9]{24}$/.test(seg)) return ":id";
      if (/^[0-9a-fA-F]{8}-[0-9a-fA-F-]{27,}$/.test(seg)) return ":id";
      if (/^user_[A-Za-z0-9_-]+$/.test(seg)) return ":userId";
      if (/^(?:teacher|admin):[A-Za-z0-9:_-]+$/.test(seg)) return ":id";
      if (/^\d{4,}$/.test(seg)) return ":id";
      return seg;
    })
    .join("/")
    .slice(0, 160);
}

function minuteBucketUtc(date = new Date()): string {
  return date.toISOString().slice(0, 16);
}

function localizedRestrictionMessage(locale: string | undefined): string {
  return locale === "en"
    ? "This action is temporarily restricted on your account to protect system stability. Please try again after the restriction expires."
    : "Thao tác này đang tạm thời bị hạn chế trên tài khoản của bạn để bảo vệ hệ thống. Vui lòng thử lại sau khi hết thời gian hạn chế.";
}

function policyLimitPerMinute(policy: RateLimitPolicyName): number {
  const readEnv = (key: string, fallback: number) => {
    const raw = process.env[key]?.trim();
    if (!raw) return fallback;
    const n = Number(raw);
    return Number.isSafeInteger(n) && n >= 1 && n <= 10_000 ? n : fallback;
  };
  switch (policy) {
    case "join_class":
      return readEnv("RATE_LIMIT_JOIN_CLASS_PER_MIN", 15);
    case "media_grant":
      return readEnv("RATE_LIMIT_MEDIA_GRANT_PER_MIN", 45);
    case "upload":
      return readEnv("RATE_LIMIT_UPLOAD_PER_MIN", 15);
    case "teacher_apply":
      return readEnv("RATE_LIMIT_TEACHER_APPLY_PER_MIN", 10);
    case "default":
    default:
      return readEnv("RATE_LIMIT_DEFAULT_PER_MIN", 120);
  }
}

export function inferRouteRatePolicy(method: string, routeTemplate: string): RateLimitPolicyName {
  if (/^\/(?:api\/v1\/)?(?:health|webhooks|admin)(?:\/|$)/.test(routeTemplate)) return "skip";
  const m = method.toUpperCase();
  if (m === "POST" && routeTemplate.endsWith("/classes/join")) return "join_class";
  if (m === "POST" && /\/(?:grant|renew)$/.test(routeTemplate)) return "media_grant";
  if (m === "POST" && /\/(?:media\/upload|media-intents|pdf-review)/.test(routeTemplate)) return "upload";
  if (m === "POST" && routeTemplate.endsWith("/teacher-applications/me")) return "teacher_apply";
  return "default";
}

@Injectable()
export class SecuritySignalService implements IpDeniedSignalSink, OnModuleInit, OnModuleDestroy {
  private readonly instanceId = randomUUID();
  private readonly db;
  private flushTimer?: NodeJS.Timeout;
  private evalTimer?: NodeJS.Timeout;

  private readonly pendingCounters = new Map<
    string,
    { key: string; bucket: string; count: number; userId: string | null; metric: string }
  >();
  private readonly enumerationTracker = new Map<string, { windowStart: number; targets: Set<string>; alerted: boolean }>();
  private readonly promptHashTracker = new Map<string, { windowStart: number; count: number; signaled: boolean }>();
  private readonly grantIpTracker = new Map<string, { ipHmac: string; expiresAt: number }>();
  private readonly slowdownTracker = new Map<string, number>();
  private readonly reducedChatTracker = new Map<string, number[]>();

  constructor(
    @InjectConnection() connection: Connection,
    @InjectModel("SecuritySignal") private readonly signalModel: Model<any>,
    @InjectModel("SecurityCounter") private readonly counterModel: Model<any>,
    @InjectModel("AbuseCase") private readonly caseModel: Model<any>,
    @InjectModel("UserRestriction") private readonly restrictionModel: Model<any>,
    @InjectModel("SystemSetting") private readonly settingModel: Model<any>,
    private readonly auditService: AdminAuditService,
    private readonly intentsService: AdminIntentsService,
    private readonly outboxService: AdminOutboxService,
  ) {
    this.db = connection.getClient().db(connection.name);
  }

  onModuleInit() {
    setContractErrorObserver(event => this.onContractError(event));
    setMissingAzpObserver((req, userId) => this.onMissingAzp(req, userId));
    setChatPromptObserver((userId, promptHash, promptLength) =>
      this.recordChatPromptHash(userId, undefined, promptHash, promptLength),
    );

    this.intentsService.registerExecutor("update_security_rule", (payload, ctx, _reason, session) =>
      this.executeUpdateSecurityRule(payload, ctx, session),
    );

    this.flushTimer = setInterval(() => {
      void this.flushCounters().catch(() => undefined);
    }, 30_000);
    this.flushTimer.unref();

    this.evalTimer = setInterval(() => {
      void this.evaluateSecurityRules().catch(() => undefined);
    }, 60_000);
    this.evalTimer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.flushTimer);
    clearInterval(this.evalTimer);
  }

  resetInMemoryStateForTesting() {
    this.pendingCounters.clear();
    this.enumerationTracker.clear();
    this.promptHashTracker.clear();
    this.grantIpTracker.clear();
    this.slowdownTracker.clear();
    this.reducedChatTracker.clear();
  }

  bumpCounter(metric: string, userId: string | null, subKey = "", delta = 1, now = new Date()) {
    const bucket = minuteBucketUtc(now);
    const key = `${metric}:${userId ?? "anon"}${subKey ? `:${subKey}` : ""}`;
    const mapKey = `${key}@${bucket}`;
    const cur = this.pendingCounters.get(mapKey);
    if (cur) {
      cur.count += delta;
    } else {
      this.pendingCounters.set(mapKey, { key, bucket, count: delta, userId, metric });
    }
  }

  async flushCounters(now = new Date()): Promise<number> {
    if (this.pendingCounters.size === 0) return 0;
    const entries = [...this.pendingCounters.values()];
    this.pendingCounters.clear();
    const expiresAt = new Date(now.getTime() + 2 * 86_400_000);
    await this.counterModel.bulkWrite(
      entries.map(item => ({
        updateOne: {
          filter: { key: item.key, bucket: item.bucket },
          update: {
            $inc: { count: item.count },
            $setOnInsert: {
              userId: item.userId,
              metric: item.metric,
              expiresAt,
            },
          },
          upsert: true,
        },
      })),
      { ordered: false },
    );
    return entries.length;
  }

  async recordSignal(params: {
    userId?: string | null;
    ipHmac: string;
    type: string;
    severity: "low" | "medium" | "high";
    routeTemplate: string;
    code?: string | null;
    meta?: Record<string, unknown>;
    at?: Date;
  }) {
    const at = params.at ?? new Date();
    const doc = await this.signalModel.create({
      userId: params.userId ?? null,
      ipHmac: params.ipHmac,
      type: params.type,
      severity: params.severity,
      routeTemplate: params.routeTemplate,
      code: params.code ?? null,
      at,
      processedAt: null,
      meta: params.meta ?? {},
    });
    return doc;
  }

  recordIpDenied(ipHmac: string, routeTemplate: string) {
    this.bumpCounter("admin_ip_denied", null, ipHmac);
    void this.recordSignal({
      userId: null,
      ipHmac,
      type: "admin_ip_denied",
      severity: "medium",
      routeTemplate,
      code: "NOT_FOUND",
    }).catch(() => undefined);
  }

  recordAuthenticatedRequest(req: HttpRequest, userId: string) {
    const day = vietnamDayString();
    this.bumpCounter(`auth_total:${day}`, null);
    const ipHmac = hmacAuditValue(normalizeClientIp(req.ip));
    this.bumpCounter("user_ip_seen", userId, ipHmac.slice(0, 16));

    // Origin anomaly check (never treated as standalone proof, only tracked as low signal)
    const originHeader = req.headers?.origin;
    const origin = Array.isArray(originHeader) ? originHeader[0] : originHeader;
    if (origin) {
      const rawAllowed =
        process.env.AUTHORIZED_PARTIES || process.env.ALLOWED_ORIGINS || process.env.FRONTEND_ORIGIN || "http://localhost:3000";
      const allowed = rawAllowed
        .split(",")
        .map(o => o.trim().replace(/\/+$/, ""))
        .filter(Boolean);
      const normOrigin = origin.trim().replace(/\/+$/, "");
      if (allowed.length > 0 && !allowed.includes(normOrigin)) {
        this.bumpCounter("origin_not_allowed", userId);
        void this.recordSignal({
          userId,
          ipHmac,
          type: "origin_not_allowed",
          severity: "low",
          routeTemplate: toRouteTemplate(String(req.originalUrl ?? req.url ?? "/")),
          code: "ORIGIN_MISMATCH",
        }).catch(() => undefined);
      }
    }
  }

  private onMissingAzp(req: HttpRequest, userId: string) {
    const day = vietnamDayString();
    this.bumpCounter(`auth_missing_azp:${day}`, null);
    this.bumpCounter("token_missing_azp", userId);
    const ipHmac = hmacAuditValue(normalizeClientIp(req.ip));
    void this.recordSignal({
      userId,
      ipHmac,
      type: "token_missing_azp",
      severity: "low",
      routeTemplate: toRouteTemplate(String(req.originalUrl ?? req.url ?? "/")),
      code: null,
    }).catch(() => undefined);
  }

  /**
   * Receives ONLY normalized prompt SHA-256 hash + char length from ChatService.
   * Raw chat text NEVER enters SecuritySignalService or MongoDB security collections.
   */
  recordChatPromptHash(userId: string, ip: string | undefined, promptHash: string, promptLength: number) {
    if (!/^[a-f0-9]{64}$/.test(promptHash)) return;
    const ipHmac = hmacAuditValue(normalizeClientIp(ip));
    this.bumpCounter("chat_request", userId);
    this.bumpCounter("chat_prompt_hash", userId, promptHash.slice(0, 24));

    const now = Date.now();
    const tKey = `${userId}:${promptHash}`;
    const entry = this.promptHashTracker.get(tKey);
    if (!entry || now - entry.windowStart > 3600_000) {
      this.promptHashTracker.set(tKey, { windowStart: now, count: 1, signaled: false });
      return;
    }
    entry.count += 1;
    if (entry.count >= 3) {
      void this.recordSignal({
        userId,
        ipHmac,
        type: "chat_duplicate_prompt_hash",
        severity: entry.count >= 10 ? "medium" : "low",
        routeTemplate: "/api/v1/chat/requests",
        code: null,
        meta: { promptHash, duplicateCount: entry.count, promptLength },
      }).catch(() => undefined);
    }
  }

  rememberMediaGrantIp(grantTicket: string, rawIp: string | undefined) {
    const ticketHash = sha256Hex(grantTicket);
    this.grantIpTracker.set(ticketHash, {
      ipHmac: hmacAuditValue(normalizeClientIp(rawIp)),
      expiresAt: Date.now() + 10 * 60_000,
    });
  }

  verifyMediaGrantIp(grantTicket: string | undefined, rawIp: string | undefined, userId?: string | null) {
    if (!grantTicket) return;
    const ticketHash = sha256Hex(grantTicket);
    const stored = this.grantIpTracker.get(ticketHash);
    if (!stored) return;
    if (stored.expiresAt <= Date.now()) {
      this.grantIpTracker.delete(ticketHash);
      return;
    }
    const currentIpHmac = hmacAuditValue(normalizeClientIp(rawIp));
    if (stored.ipHmac !== currentIpHmac) {
      this.bumpCounter("media_grant_ip_mismatch", userId ?? null);
      void this.recordSignal({
        userId: userId ?? null,
        ipHmac: currentIpHmac,
        type: "media_grant_ip_mismatch",
        severity: "medium",
        routeTemplate: "/api/v1/media/:id/stream",
        code: "GRANT_IP_MISMATCH",
      }).catch(() => undefined);
    }
  }

  private onContractError(event: ContractErrorSignal) {
    const req = event.req as Record<string, any>;
    const rawUrl = String(req?.originalUrl ?? req?.url ?? "/");
    const routeTemplate = toRouteTemplate(rawUrl);
    const userId: string | null = req?.user?.clerkUserId ? String(req.user.clerkUserId) : null;
    const ipHmac = hmacAuditValue(normalizeClientIp(req?.ip));

    // 1. Forbidden field tampering attempt (role, score, xp, userId, etc.) -> immediate HIGH signal
    if (event.status === 400 && event.code === "VALIDATION_ERROR" && event.fields) {
      const tampered = Object.keys(event.fields).filter(field => {
        const leaf = field.split(".").pop()?.toLowerCase() ?? "";
        return FORBIDDEN_INPUT_FIELDS.has(leaf);
      });
      if (tampered.length > 0) {
        this.bumpCounter("forbidden_field_tamper", userId);
        void this.recordSignal({
          userId,
          ipHmac,
          type: "forbidden_field_tamper",
          severity: "high",
          routeTemplate,
          code: "VALIDATION_ERROR",
          meta: { fieldNames: tampered },
        }).catch(() => undefined);
        return;
      }
    }

    // 2. Class join code brute-force
    if (routeTemplate.endsWith("/classes/join") && [400, 404].includes(event.status)) {
      this.bumpCounter("failed_join_class", userId);
      void this.recordSignal({
        userId,
        ipHmac,
        type: "failed_join_class",
        severity: "medium",
        routeTemplate,
        code: event.code,
      }).catch(() => undefined);
      return;
    }

    // 3. Rate limit hits (chat or global)
    if (event.status === 429 && event.code !== "ACCOUNT_RESTRICTED") {
      const isChat = routeTemplate.includes("/chat");
      this.bumpCounter(isChat ? "chat_rate_limited" : "api_rate_limited", userId);
      void this.recordSignal({
        userId,
        ipHmac,
        type: isChat ? "chat_rate_limited" : "api_rate_limited",
        severity: "medium",
        routeTemplate,
        code: event.code,
      }).catch(() => undefined);
      return;
    }

    // 4. Operation key conflict flood / upload quota hits
    if (event.status === 409 && event.code === "OPERATION_KEY_CONFLICT") {
      this.bumpCounter("operation_key_conflict", userId);
      void this.recordSignal({
        userId,
        ipHmac,
        type: "operation_key_conflict",
        severity: "low",
        routeTemplate,
        code: event.code,
      }).catch(() => undefined);
      return;
    }

    if (event.code === "OPEN_QUOTA_EXCEEDED" || event.code === "MEDIA_QUOTA_EXCEEDED") {
      this.bumpCounter("upload_quota_hit", userId);
      void this.recordSignal({
        userId,
        ipHmac,
        type: "upload_quota_hit",
        severity: "medium",
        routeTemplate,
        code: event.code,
      }).catch(() => undefined);
      return;
    }

    // 5. Enumeration / ID scanning (repeated 404 / OPEN_RESOURCE_NOT_FOUND / 403 across distinct paths)
    if (event.status === 404 || event.status === 403) {
      if (routeTemplate.startsWith("/api/v1/admin")) return;
      const actorKey = userId ?? `ip:${ipHmac}`;
      const pathOnly = rawUrl.split("?")[0] || "/";
      const targetHash = sha256Hex(pathOnly).slice(0, 16);
      const now = Date.now();
      let tracker = this.enumerationTracker.get(actorKey);
      if (!tracker || now - tracker.windowStart > 10 * 60_000) {
        tracker = { windowStart: now, targets: new Set(), alerted: false };
        this.enumerationTracker.set(actorKey, tracker);
      }
      tracker.targets.add(targetHash);
      if (tracker.targets.size >= 5) {
        this.bumpCounter("enumeration_probe", userId);
        void this.recordSignal({
          userId,
          ipHmac,
          type: "resource_enumeration_probe",
          severity: tracker.targets.size >= 20 ? "high" : "low",
          routeTemplate,
          code: event.code,
          meta: { distinctTargets10m: tracker.targets.size, targetHash },
        }).catch(() => undefined);
      }
    }
  }

  private async buildUserBehaviorSnapshot(userId: string, now: Date): Promise<{
    snapshot: UserBehaviorSnapshot;
    signalIds: string[];
  }> {
    const oneHourAgo = new Date(now.getTime() - 3600_000);
    const tenMinAgo = new Date(now.getTime() - 10 * 60_000);
    const oneHourBucket = minuteBucketUtc(oneHourAgo);

    const [signals, counters] = await Promise.all([
      this.signalModel.find({ userId, at: { $gte: oneHourAgo } }).sort({ at: -1 }).limit(300).lean<any[]>(),
      this.counterModel.find({ userId, bucket: { $gte: oneHourBucket } }).lean<any[]>(),
    ]);

    let forbiddenFieldCount1h = 0;
    let failedJoinClassCount1h = 0;
    let chatRateLimited1h = 0;
    let maxDuplicatePromptHashCount1h = 0;
    let mediaGrantIpMismatch1h = 0;
    let operationKeyConflicts1h = 0;
    let uploadQuotaHits1h = 0;
    let missingAzpCount1h = 0;
    let otherAnomalyCount1h = 0;
    const distinctIps = new Set<string>();
    const distinctNotFound10m = new Set<string>();

    for (const s of signals) {
      if (s.ipHmac) distinctIps.add(String(s.ipHmac));
      switch (s.type) {
        case "forbidden_field_tamper":
          forbiddenFieldCount1h++;
          otherAnomalyCount1h++;
          break;
        case "failed_join_class":
          failedJoinClassCount1h++;
          otherAnomalyCount1h++;
          break;
        case "chat_rate_limited":
          chatRateLimited1h++;
          otherAnomalyCount1h++;
          break;
        case "chat_duplicate_prompt_hash":
          maxDuplicatePromptHashCount1h = Math.max(
            maxDuplicatePromptHashCount1h,
            Number(s.meta?.duplicateCount ?? 1),
          );
          otherAnomalyCount1h++;
          break;
        case "media_grant_ip_mismatch":
          mediaGrantIpMismatch1h++;
          otherAnomalyCount1h++;
          break;
        case "operation_key_conflict":
          operationKeyConflicts1h++;
          otherAnomalyCount1h++;
          break;
        case "upload_quota_hit":
          uploadQuotaHits1h++;
          otherAnomalyCount1h++;
          break;
        case "token_missing_azp":
          missingAzpCount1h++;
          break;
        case "origin_not_allowed":
          otherAnomalyCount1h++;
          break;
        case "resource_enumeration_probe":
          otherAnomalyCount1h++;
          if (new Date(s.at) >= tenMinAgo) {
            if (s.meta?.targetHash) distinctNotFound10m.add(String(s.meta.targetHash));
            const reported = Number(s.meta?.distinctTargets10m ?? 0);
            for (let i = distinctNotFound10m.size; i < reported; i++) {
              distinctNotFound10m.add(`probe_${i}`);
            }
          }
          break;
      }
    }

    let chatRequests1h = 0;
    const promptCounterTotals = new Map<string, number>();
    const counterIpKeys = new Set<string>();
    for (const c of counters) {
      if (c.metric === "chat_request") chatRequests1h += Number(c.count ?? 0);
      if (c.metric === "chat_prompt_hash") {
        promptCounterTotals.set(c.key, (promptCounterTotals.get(c.key) ?? 0) + Number(c.count ?? 0));
      }
      if (c.metric === "user_ip_seen") counterIpKeys.add(String(c.key));
    }
    for (const total of promptCounterTotals.values()) {
      if (total > maxDuplicatePromptHashCount1h) maxDuplicatePromptHashCount1h = total;
    }

    return {
      snapshot: {
        forbiddenFieldCount1h,
        distinctNotFoundTargets10m: distinctNotFound10m.size,
        failedJoinClassCount1h,
        chatRequests1h,
        chatRateLimited1h,
        maxDuplicatePromptHashCount1h,
        mediaGrantIpMismatch1h,
        operationKeyConflicts1h,
        uploadQuotaHits1h,
        distinctIps1h: Math.max(distinctIps.size, counterIpKeys.size),
        missingAzpCount1h,
        otherAnomalyCount1h,
      },
      signalIds: signals.slice(0, 25).map(s => String(s._id)),
    };
  }

  /**
   * Periodic leased evaluation job: evaluates unprocessed signals, applies time decay,
   * opens/merges abuse_cases, and applies ONLY time-bounded reversible restrictions.
   * NEVER sets users.status = "suspended".
   */
  async evaluateSecurityRules(now = new Date()): Promise<{ evaluatedUsers: number; casesOpenedOrUpdated: number }> {
    await this.flushCounters(now);

    const leaseUntil = new Date(now.getTime() + 45_000);
    let lease: any = null;
    try {
      lease = await this.settingModel
        .findOneAndUpdate(
          {
            _id: "lease:security_evaluator",
            $or: [{ leaseUntil: null }, { leaseUntil: { $lte: now } }, { leaseOwner: this.instanceId }],
          },
          { $set: { leaseOwner: this.instanceId, leaseUntil } },
          { upsert: true, returnDocument: "after" },
        )
        .lean();
    } catch {
      lease = null;
    }
    if (!lease || lease.leaseOwner !== this.instanceId) {
      return { evaluatedUsers: 0, casesOpenedOrUpdated: 0 };
    }

    const globalSetting = await this.settingModel.findById("global").lean<any>();
    const configs = mergeAbuseRuleConfigs(globalSetting?.abuseRules);

    const unprocessedUserIds: string[] = await this.signalModel.distinct("userId", {
      userId: { $ne: null },
      processedAt: null,
      at: { $gte: new Date(now.getTime() - 3600_000) },
    });

    let casesOpenedOrUpdated = 0;
    let highSeverityAlertCount = 0;

    for (const userId of unprocessedUserIds.slice(0, 100)) {
      const { snapshot, signalIds } = await this.buildUserBehaviorSnapshot(userId, now);
      const hits = evaluateAbuseRules(snapshot, configs);
      await this.signalModel.updateMany(
        { userId, processedAt: null, at: { $lte: now } },
        { $set: { processedAt: now } },
      );
      if (hits.length === 0) continue;

      const latestCase = await this.caseModel
        .findOne({ userId })
        .sort({ updatedAt: -1 })
        .lean<any>();

      const baseDecayed = latestCase
        ? decayRiskScore(Number(latestCase.riskScore ?? 0), latestCase.scoreUpdatedAt, now)
        : 0;
      const openCase = await this.caseModel.findOne({
        userId,
        status: { $in: ["open", "acknowledged"] },
      });

      const existingRules = new Set<string>(openCase?.ruleIds ?? []);
      const freshHits = hits.filter((h: TriggeredRuleHit) => !existingRules.has(h.ruleId));
      const addedScore = (openCase ? freshHits : hits).reduce((sum, h) => sum + h.scoreDelta, 0);
      const nextScore = Math.min(200, Math.round((baseDecayed + addedScore) * 100) / 100);
      const hasHigh = hits.some(h => h.severity === "high") || nextScore >= RISK_AUTO_RESTRICTION_THRESHOLD;
      const severity: "low" | "medium" | "high" = hasHigh ? "high" : nextScore >= RISK_CASE_THRESHOLD ? "medium" : "low";

      let caseId: string | null = null;
      if (nextScore >= RISK_CASE_THRESHOLD || hasHigh) {
        if (openCase) {
          openCase.riskScore = nextScore;
          openCase.scoreUpdatedAt = now;
          if (severity === "high" || openCase.severity === "low") openCase.severity = severity;
          openCase.ruleIds = Array.from(new Set([...(openCase.ruleIds ?? []), ...hits.map(h => h.ruleId)]));
          openCase.signalRefs = Array.from(new Set([...(openCase.signalRefs ?? []), ...signalIds])).slice(-50);
          if (severity === "high" && !openCase.alertQueuedAt) {
            openCase.alertQueuedAt = now;
            highSeverityAlertCount++;
          }
          openCase.revision += 1;
          await openCase.save();
          caseId = String(openCase._id);
        } else {
          const created = await this.caseModel.create({
            userId,
            status: "open",
            severity,
            riskScore: nextScore,
            scoreUpdatedAt: now,
            ruleIds: hits.map(h => h.ruleId),
            signalRefs: signalIds.slice(0, 50),
            assigneeId: null,
            notes: [],
            alertQueuedAt: severity === "high" ? now : null,
            revision: 1,
          });
          if (severity === "high") highSeverityAlertCount++;
          caseId = String(created._id);
        }
        casesOpenedOrUpdated++;
      }

      // Automatic temporary restrictions ONLY when high risk (score >= 60); NEVER sets users.status = "suspended".
      if (nextScore >= RISK_AUTO_RESTRICTION_THRESHOLD) {
        const userDoc = await this.db.collection("users").findOne({ clerkUserId: userId }, { projection: { locale: 1 } });
        const locale: "vi" | "en" = userDoc?.locale === "en" ? "en" : "vi";

        for (const hit of hits) {
          if (!hit.autoRestriction) continue;
          const expiresAt = new Date(now.getTime() + hit.autoRestriction.durationMinutes * 60_000);
          const existingRestr = await this.restrictionModel.findOne({
            userId,
            type: hit.autoRestriction.type,
            status: "active",
            $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
          });

          if (existingRestr) {
            if (existingRestr.expiresAt && existingRestr.expiresAt < expiresAt) {
              existingRestr.expiresAt = expiresAt;
              existingRestr.revision += 1;
              await existingRestr.save();
              await this.outboxService.enqueueRestrictionNoticeInSession({
                restrictionId: String(existingRestr._id),
                userId,
                locale,
                type: hit.autoRestriction.type,
                event: "extended",
                expiresAt,
              });
            }
          } else {
            const createdRestr = await this.restrictionModel.create({
              userId,
              type: hit.autoRestriction.type,
              source: "system",
              status: "active",
              expiresAt,
              caseId,
              reason: "Automated temporary protection",
              createdBy: "system",
              revision: 1,
            });
            await this.outboxService.enqueueRestrictionNoticeInSession({
              restrictionId: String(createdRestr._id),
              userId,
              locale,
              type: hit.autoRestriction.type,
              event: "created",
              expiresAt,
            });
          }
        }
      }
    }

    if (highSeverityAlertCount > 0) {
      await this.outboxService.enqueueHighSeveritySecurityAlertBatch(highSeverityAlertCount, now);
    }

    return { evaluatedUsers: unprocessedUserIds.length, casesOpenedOrUpdated };
  }

  // ────────────────────────── Active Restrictions Enforcement & /me View ──────────────────────────

  async getActiveRestrictions(userId: string, now = new Date()) {
    return this.restrictionModel
      .find({
        userId,
        status: "active",
        $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
      })
      .sort({ createdAt: -1 })
      .lean<any[]>();
  }

  /** Public safe view for GET /me: strictly ONLY { type, expiresAt } — NO ruleId, caseId, score, or notes! */
  async listPublicActiveRestrictions(userId: string, now = new Date()) {
    const rows = await this.getActiveRestrictions(userId, now);
    return rows.map(r => ({
      type: String(r.type),
      expiresAt: r.expiresAt ? new Date(r.expiresAt).toISOString() : null,
    }));
  }

  async enforceActiveRestrictionsForRequest(
    userId: string,
    locale: string | undefined,
    method: string,
    routeTemplate: string,
    res: { setHeader(name: string, value: string): void },
  ) {
    const active = await this.getActiveRestrictions(userId);
    if (active.length === 0) return;

    const msg = localizedRestrictionMessage(locale);
    const upperMethod = method.toUpperCase();
    const byType = new Map<string, any>();
    for (const r of active) byType.set(r.type, r);

    const throwRestricted = (status: 403 | 429, r: any, retrySec?: number) => {
      if (status === 429 && retrySec) res.setHeader("Retry-After", String(retrySec));
      throw new HttpException(
        {
          code: "ACCOUNT_RESTRICTED",
          message: msg,
          restriction: {
            type: String(r.type),
            expiresAt: r.expiresAt ? new Date(r.expiresAt).toISOString() : null,
          },
        },
        status,
      );
    };

    if (upperMethod === "POST" && routeTemplate.endsWith("/classes/join") && byType.has("join_blocked")) {
      throwRestricted(403, byType.get("join_blocked"));
    }

    if (
      upperMethod === "POST" &&
      /\/(?:media\/upload|media-intents|pdf-review)/.test(routeTemplate) &&
      byType.has("upload_blocked")
    ) {
      throwRestricted(403, byType.get("upload_blocked"));
    }

    if (upperMethod === "POST" && routeTemplate.endsWith("/chat/requests")) {
      if (byType.has("chat_disabled")) {
        throwRestricted(403, byType.get("chat_disabled"));
      }
      if (byType.has("chat_cooldown")) {
        const r = byType.get("chat_cooldown");
        const retrySec = r.expiresAt
          ? Math.max(1, Math.min(60, Math.ceil((new Date(r.expiresAt).getTime() - Date.now()) / 1000)))
          : 30;
        throwRestricted(429, r, retrySec);
      }
      if (byType.has("chat_reduced_quota")) {
        const now = Date.now();
        const recent = (this.reducedChatTracker.get(userId) ?? []).filter(t => t > now - 3600_000);
        if (recent.length >= 5) {
          const retrySec = Math.max(1, Math.ceil((recent[0] + 3600_000 - now) / 1000));
          throwRestricted(429, byType.get("chat_reduced_quota"), retrySec);
        }
        recent.push(now);
        this.reducedChatTracker.set(userId, recent);
      }
    }

    if (byType.has("request_slowdown") && upperMethod !== "GET" && upperMethod !== "HEAD") {
      const now = Date.now();
      const last = this.slowdownTracker.get(userId) ?? 0;
      const minIntervalMs = 3_000;
      if (now - last < minIntervalMs) {
        const retrySec = Math.max(1, Math.ceil((last + minIntervalMs - now) / 1000));
        throwRestricted(429, byType.get("request_slowdown"), retrySec);
      }
      this.slowdownTracker.set(userId, now);
    }
  }

  // ────────────────────────── Phase 5 Admin Endpoints ──────────────────────────

  async getSecurityOverview() {
    await this.flushCounters();
    const now = new Date();
    const [openCasesAgg, topRulesAgg, topRiskCases, azpCounters, globalSetting] = await Promise.all([
      this.caseModel.aggregate([
        { $match: { status: { $in: ["open", "acknowledged"] } } },
        { $group: { _id: "$severity", count: { $sum: 1 } } },
      ]),
      this.caseModel.aggregate([
        { $match: { status: { $in: ["open", "acknowledged"] } } },
        { $unwind: "$ruleIds" },
        { $group: { _id: "$ruleIds", count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 10 },
      ]),
      this.caseModel
        .find({ status: { $in: ["open", "acknowledged"] } })
        .sort({ riskScore: -1, updatedAt: -1 })
        .limit(10)
        .lean<any[]>(),
      this.counterModel
        .find({ metric: { $regex: /^auth_(?:total|missing_azp):/ } })
        .lean<any[]>(),
      this.settingModel.findById("global").lean<any>(),
    ]);

    const openBySeverity: Record<string, number> = { low: 0, medium: 0, high: 0 };
    let totalOpen = 0;
    for (const row of openCasesAgg) {
      openBySeverity[String(row._id)] = Number(row.count);
      totalOpen += Number(row.count);
    }

    const dayTotals = new Map<string, { total: number; missing: number }>();
    for (const c of azpCounters) {
      const metric = String(c.metric ?? "");
      const [prefix, day] = metric.split(":");
      if (!day) continue;
      const cur = dayTotals.get(day) ?? { total: 0, missing: 0 };
      if (prefix === "auth_total") cur.total += Number(c.count ?? 0);
      if (prefix === "auth_missing_azp") cur.missing += Number(c.count ?? 0);
      dayTotals.set(day, cur);
    }
    const missingAzpByDay = [...dayTotals.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([day, v]) => ({
        day,
        missingAzpCount: v.missing,
        totalAuthRequests: v.total,
        ratio: v.total > 0 ? Math.round((v.missing / v.total) * 10_000) / 10_000 : 0,
      }));

    return {
      openCases: {
        total: totalOpen,
        bySeverity: openBySeverity,
      },
      topRules: topRulesAgg.map(r => ({ ruleId: String(r._id), caseCount: Number(r.count) })),
      topRiskUsers: topRiskCases.map(c => ({
        userId: String(c.userId),
        caseId: String(c._id),
        severity: String(c.severity),
        riskScore: decayRiskScore(Number(c.riskScore ?? 0), c.scoreUpdatedAt, now),
        status: String(c.status),
      })),
      azpTelemetry: {
        requireAzpEnabled: process.env.AUTH_REQUIRE_AZP === "true",
        missingAzpByDay,
      },
      rules: Object.values(mergeAbuseRuleConfigs(globalSetting?.abuseRules)),
      settingsRevision: Number(globalSetting?.revision ?? 0),
    };
  }

  async listCases(query: AdminSecurityCasesQueryDto) {
    const filter: Record<string, any> = {};
    if (query.status) filter.status = query.status;
    if (query.severity) filter.severity = query.severity;
    if (query.userId) filter.userId = query.userId;

    const { skip, limit } = paginationWindow(query);
    const [rows, total] = await Promise.all([
      this.caseModel.find(filter).sort({ updatedAt: -1, _id: -1 }).skip(skip).limit(limit).lean<any[]>(),
      this.caseModel.countDocuments(filter),
    ]);
    const now = new Date();
    const items = rows.map(c => ({
      id: String(c._id),
      userId: String(c.userId),
      status: String(c.status),
      severity: String(c.severity),
      riskScore: decayRiskScore(Number(c.riskScore ?? 0), c.scoreUpdatedAt, now),
      ruleIds: c.ruleIds ?? [],
      assigneeId: c.assigneeId ?? null,
      revision: Number(c.revision ?? 1),
      createdAt: c.createdAt ?? null,
      updatedAt: c.updatedAt ?? null,
    }));
    return pageResult(items, total, query);
  }

  async getCaseDetail(id: string) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException();
    const c = await this.caseModel.findById(id).lean<any>();
    if (!c) throw new NotFoundException();
    const signalOids = (c.signalRefs ?? [])
      .filter((s: string) => Types.ObjectId.isValid(s))
      .map((s: string) => new Types.ObjectId(s));
    const signals = signalOids.length
      ? await this.signalModel.find({ _id: { $in: signalOids } }).sort({ at: -1 }).lean<any[]>()
      : [];

    return {
      id: String(c._id),
      userId: String(c.userId),
      status: String(c.status),
      severity: String(c.severity),
      riskScore: decayRiskScore(Number(c.riskScore ?? 0), c.scoreUpdatedAt, new Date()),
      ruleIds: c.ruleIds ?? [],
      assigneeId: c.assigneeId ?? null,
      notes: c.notes ?? [],
      revision: Number(c.revision ?? 1),
      signals: signals.map(s => ({
        id: String(s._id),
        type: String(s.type),
        severity: String(s.severity),
        routeTemplate: String(s.routeTemplate),
        code: s.code ?? null,
        at: s.at,
      })),
      createdAt: c.createdAt ?? null,
      updatedAt: c.updatedAt ?? null,
    };
  }

  async transitionCase(
    id: string,
    nextStatus: "acknowledged" | "resolved" | "false_positive",
    ctx: AdminRequestContext,
    dto: AdminOccMutationDto,
  ) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException();
    const result = await this.auditService.mutate({
      ctx,
      operation: `admin.security.case.${nextStatus}`,
      resourceId: id,
      targetType: "abuse_case",
      operationKey: dto.operationKey,
      reason: dto.reason,
      fingerprintPayload: { id, nextStatus, expectedRevision: dto.expectedRevision, reason: dto.reason },
      work: async session => {
        const doc = await this.caseModel.findById(id).session(session);
        if (!doc) throw new NotFoundException();
        if (doc.revision !== dto.expectedRevision) {
          throw new ConflictException({
            code: "REVISION_CONFLICT",
            message: "Abuse case revision changed concurrently.",
            currentRevision: doc.revision,
          });
        }

        const now = new Date();
        const prevStatus = doc.status;
        const decayed = decayRiskScore(Number(doc.riskScore ?? 0), doc.scoreUpdatedAt, now);
        doc.status = nextStatus;
        doc.assigneeId = ctx.actorId;
        doc.notes.push({ actorId: ctx.actorId, action: nextStatus, reason: dto.reason, at: now });
        if (nextStatus === "false_positive") {
          doc.riskScore = Math.max(0, Math.round((decayed * 0.25 - 30) * 100) / 100);
          doc.scoreUpdatedAt = now;
        }
        doc.revision += 1;
        await doc.save({ session });

        if (nextStatus === "false_positive") {
          const activeAuto = await this.restrictionModel
            .find({ userId: doc.userId, source: "system", status: "active" })
            .session(session);
          const userDoc = await this.db
            .collection("users")
            .findOne({ clerkUserId: doc.userId }, { projection: { locale: 1 }, session });
          const locale: "vi" | "en" = userDoc?.locale === "en" ? "en" : "vi";

          for (const r of activeAuto) {
            r.status = "revoked";
            r.revokedBy = ctx.actorId;
            r.revokedAt = now;
            r.revision += 1;
            await r.save({ session });
            await this.outboxService.enqueueRestrictionNoticeInSession(
              {
                restrictionId: String(r._id),
                userId: doc.userId,
                locale,
                type: r.type,
                event: "removed",
              },
              session,
            );
          }
        }

        return {
          result: {
            id: String(doc._id),
            userId: doc.userId,
            status: doc.status,
            riskScore: doc.riskScore,
            revision: doc.revision,
          },
          changes: { previousStatus: prevStatus, status: nextStatus, riskScore: doc.riskScore, revision: doc.revision },
        };
      },
    });
    if (nextStatus === "false_positive") void this.outboxService.drainMailOutbox().catch(() => undefined);
    return result;
  }

  async getUserRisk(userId: string) {
    const now = new Date();
    const [latestCase, signals, restrictions] = await Promise.all([
      this.caseModel.findOne({ userId }).sort({ updatedAt: -1 }).lean<any>(),
      this.signalModel.find({ userId }).sort({ at: -1 }).limit(30).lean<any[]>(),
      this.getActiveRestrictions(userId, now),
    ]);

    const riskScore = latestCase ? decayRiskScore(Number(latestCase.riskScore ?? 0), latestCase.scoreUpdatedAt, now) : 0;
    return {
      userId,
      riskScore,
      latestCaseStatus: latestCase?.status ?? null,
      recentSignals: signals.map(s => ({
        id: String(s._id),
        type: String(s.type),
        severity: String(s.severity),
        routeTemplate: String(s.routeTemplate),
        code: s.code ?? null,
        at: s.at,
      })),
      activeRestrictions: restrictions.map(r => ({
        id: String(r._id),
        type: String(r.type),
        source: String(r.source),
        expiresAt: r.expiresAt ?? null,
        caseId: r.caseId ?? null,
        revision: Number(r.revision ?? 1),
        createdAt: r.createdAt ?? null,
      })),
    };
  }

  async createManualRestriction(userId: string, ctx: AdminRequestContext, dto: CreateUserRestrictionDto) {
    if (userId === ctx.actorId) {
      throw new ForbiddenException({ code: "ADMIN_SELF_TARGET_FORBIDDEN", message: "Cannot restrict yourself." });
    }
    const expiresAt = dto.expiresAt ? new Date(dto.expiresAt) : null;
    if (expiresAt && expiresAt <= new Date()) {
      throw new BadRequestException({ code: "VALIDATION_ERROR", fields: { expiresAt: ["futureDateRequired"] } });
    }

    const result = await this.auditService.mutate({
      ctx,
      operation: "admin.users.restrictions.create",
      resourceId: userId,
      targetType: "user_restriction",
      operationKey: dto.operationKey,
      reason: dto.reason,
      fingerprintPayload: { userId, type: dto.type, expiresAt: expiresAt?.toISOString() ?? null, reason: dto.reason },
      work: async session => {
        const userDoc = await this.db.collection("users").findOne({ clerkUserId: userId }, { session });
        if (!userDoc) throw new NotFoundException();
        const locale: "vi" | "en" = userDoc.locale === "en" ? "en" : "vi";
        const now = new Date();

        const existing = await this.restrictionModel
          .findOne({
            userId,
            type: dto.type,
            status: "active",
            $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
          })
          .session(session);

        if (existing) {
          existing.expiresAt = expiresAt;
          existing.source = "admin";
          existing.reason = dto.reason;
          existing.revision += 1;
          await existing.save({ session });
          await this.outboxService.enqueueRestrictionNoticeInSession(
            {
              restrictionId: String(existing._id),
              userId,
              locale,
              type: dto.type,
              event: "extended",
              expiresAt,
            },
            session,
          );
          return {
            result: {
              id: String(existing._id),
              userId,
              type: dto.type,
              source: "admin",
              expiresAt,
              revision: existing.revision,
            },
            targetId: String(existing._id),
            changes: { userId, type: dto.type, event: "extended", expiresAt },
          };
        }

        const created = await this.restrictionModel.create(
          [
            {
              userId,
              type: dto.type,
              source: "admin",
              status: "active",
              expiresAt,
              caseId: null,
              reason: dto.reason,
              createdBy: ctx.actorId,
              revision: 1,
            },
          ],
          { session },
        );
        const doc = created[0];
        await this.outboxService.enqueueRestrictionNoticeInSession(
          {
            restrictionId: String(doc._id),
            userId,
            locale,
            type: dto.type,
            event: "created",
            expiresAt,
          },
          session,
        );
        return {
          result: {
            id: String(doc._id),
            userId,
            type: dto.type,
            source: "admin",
            expiresAt,
            revision: 1,
          },
          targetId: String(doc._id),
          changes: { userId, type: dto.type, event: "created", expiresAt },
        };
      },
    });
    void this.outboxService.drainMailOutbox().catch(() => undefined);
    return result;
  }

  async removeRestriction(userId: string, restrictionId: string, ctx: AdminRequestContext, dto: AdminMutationDto) {
    if (!Types.ObjectId.isValid(restrictionId)) throw new NotFoundException();
    const result = await this.auditService.mutate({
      ctx,
      operation: "admin.users.restrictions.remove",
      resourceId: restrictionId,
      targetType: "user_restriction",
      operationKey: dto.operationKey,
      reason: dto.reason,
      fingerprintPayload: { userId, restrictionId, reason: dto.reason },
      work: async session => {
        const doc = await this.restrictionModel
          .findOne({ _id: new Types.ObjectId(restrictionId), userId })
          .session(session);
        if (!doc) throw new NotFoundException();
        const userDoc = await this.db.collection("users").findOne({ clerkUserId: userId }, { session });
        const locale: "vi" | "en" = userDoc?.locale === "en" ? "en" : "vi";

        const now = new Date();
        if (doc.status === "active") {
          doc.status = "revoked";
          doc.revokedBy = ctx.actorId;
          doc.revokedAt = now;
          doc.revision += 1;
          await doc.save({ session });
          await this.outboxService.enqueueRestrictionNoticeInSession(
            {
              restrictionId: String(doc._id),
              userId,
              locale,
              type: doc.type,
              event: "removed",
            },
            session,
          );
        }

        return {
          result: { id: String(doc._id), userId, type: doc.type, status: "revoked", revision: doc.revision },
          targetId: String(doc._id),
          changes: { userId, type: doc.type, status: "revoked" },
        };
      },
    });
    void this.outboxService.drainMailOutbox().catch(() => undefined);
    return result;
  }

  private async executeUpdateSecurityRule(
    payload: Record<string, unknown>,
    ctx: AdminRequestContext,
    session: ClientSession,
  ) {
    const ruleId = String(payload.ruleId);
    if (!Object.hasOwn(DEFAULT_ABUSE_RULES, ruleId)) {
      throw new NotFoundException({ code: "ADMIN_SECURITY_RULE_NOT_FOUND", message: `Unknown rule '${ruleId}'.` });
    }
    const expectedRevision = Number(payload.expectedRevision ?? 0);
    const existing = await this.settingModel.findById("global").session(session);
    const currentRevision = Number(existing?.revision ?? 0);
    if (currentRevision !== expectedRevision) {
      throw new ConflictException({
        code: "REVISION_CONFLICT",
        message: "System settings revision changed concurrently.",
        currentRevision,
      });
    }

    const currentRules = { ...(existing?.abuseRules ?? {}) } as Record<
      string,
      { enabled?: boolean; thresholds?: Record<string, number> }
    >;
    currentRules[ruleId] = {
      enabled: payload.enabled !== undefined ? Boolean(payload.enabled) : (currentRules[ruleId]?.enabled ?? true),
      thresholds: {
        ...(currentRules[ruleId]?.thresholds ?? {}),
        ...((payload.thresholds as Record<string, number>) ?? {}),
      },
    };
    const nextRevision = currentRevision + 1;

    if (existing) {
      existing.abuseRules = currentRules;
      existing.revision = nextRevision;
      existing.updatedBy = ctx.actorId;
      await existing.save({ session });
    } else {
      await this.settingModel.create(
        [
          {
            _id: "global",
            abuseRules: currentRules,
            revision: nextRevision,
            updatedBy: ctx.actorId,
          },
        ],
        { session },
      );
    }

    const merged = mergeAbuseRuleConfigs(currentRules)[ruleId];
    return {
      result: { rule: merged, revision: nextRevision },
      targetType: "security_rule",
      targetId: ruleId,
      changes: { ruleId, enabled: merged.enabled, thresholds: merged.thresholds, revision: nextRevision },
    };
  }
}

@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly windows = new Map<string, number[]>();

  constructor(private readonly reflector: Reflector) {}

  resetForTesting() {
    this.windows.clear();
  }

  checkSlidingWindow(
    key: string,
    policy: RateLimitPolicyName,
    res: { setHeader(name: string, value: string): void },
  ) {
    if (policy === "skip") return;
    const limit = policyLimitPerMinute(policy);
    const now = Date.now();
    const cutoff = now - 60_000;
    const bucketKey = `${policy}:${key}`;
    const recent = (this.windows.get(bucketKey) ?? []).filter(t => t > cutoff);
    if (recent.length >= limit) {
      const retryAfter = Math.max(1, Math.ceil((recent[0] + 60_000 - now) / 1000));
      res.setHeader("Retry-After", String(retryAfter));
      throw new HttpException(
        { code: "RATE_LIMITED", message: "Too many requests. Retry later." },
        429,
      );
    }
    recent.push(now);
    this.windows.set(bucketKey, recent);
  }

  canActivate(context: ExecutionContext): boolean {
    const explicit = this.reflector.getAllAndOverride<RateLimitPolicyName | undefined>(
      RATE_LIMIT_POLICY_KEY,
      [context.getHandler(), context.getClass()],
    );
    const http = context.switchToHttp();
    const req = http.getRequest<Record<string, any>>();
    const res = http.getResponse<{ setHeader(name: string, value: string): void }>();
    const routeTemplate = toRouteTemplate(String(req.originalUrl ?? req.url ?? "/"));
    // Leave chat's dedicated rate limiter intact; only apply IP flood guard or route policies
    if (routeTemplate.includes("/chat/requests")) return true;

    const policy = explicit ?? inferRouteRatePolicy(String(req.method ?? "GET"), routeTemplate);
    if (policy === "skip") return true;

    // Pre-auth key: if req.user is already populated, key by userId; else key by HMAC(req.ip)
    const key = req.user?.clerkUserId
      ? `u:${req.user.clerkUserId}`
      : `ip:${hmacAuditValue(normalizeClientIp(req.ip)).slice(0, 24)}`;
    this.checkSlidingWindow(key, policy, res);
    return true;
  }
}

@Injectable()
export class SecurityEnforcementInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly rateLimiter: RateLimitGuard,
    private readonly signals: SecuritySignalService,
  ) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<any>> {
    const http = context.switchToHttp();
    const req = http.getRequest<HttpRequest & { method?: string; query?: Record<string, any> }>();
    const res = http.getResponse<{ setHeader(name: string, value: string): void }>();
    const routeTemplate = toRouteTemplate(String(req.originalUrl ?? req.url ?? "/"));

    if (routeTemplate.endsWith("/stream") && req.query?.grantTicket) {
      this.signals.verifyMediaGrantIp(String(req.query.grantTicket), req.ip, req.user?.clerkUserId);
    }

    const userId = req.user?.clerkUserId;
    if (userId && !routeTemplate.startsWith("/api/v1/admin")) {
      this.signals.recordAuthenticatedRequest(req, userId);

      const explicit = this.reflector.getAllAndOverride<RateLimitPolicyName | undefined>(
        RATE_LIMIT_POLICY_KEY,
        [context.getHandler(), context.getClass()],
      );
      if (!routeTemplate.includes("/chat/requests")) {
        const policy = explicit ?? inferRouteRatePolicy(String(req.method ?? "GET"), routeTemplate);
        this.rateLimiter.checkSlidingWindow(`user:${userId}`, policy, res);
      }

      await this.signals.enforceActiveRestrictionsForRequest(
        userId,
        req.dbUser?.locale,
        String(req.method ?? "GET"),
        routeTemplate,
        res,
      );
    }

    const isGrantIssue = String(req.method ?? "").toUpperCase() === "POST" && routeTemplate.endsWith("/grant");
    return next.handle().pipe(
      tap(data => {
        if (isGrantIssue && data && typeof data === "object" && typeof (data as any).grantTicket === "string") {
          this.signals.rememberMediaGrantIp((data as any).grantTicket, req.ip);
        }
      }),
    );
  }
}
