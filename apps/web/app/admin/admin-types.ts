export type AdminRole =
  | "super_admin"
  | "ops_admin"
  | "teacher_reviewer"
  | "content_moderator"
  | "support"
  | "auditor";

export type AdminPermission =
  | "admin.overview.read"
  | "admin.users.read"
  | "admin.users.pii.reveal"
  | "admin.users.suspend"
  | "admin.users.role"
  | "admin.teacher_reviews.read"
  | "admin.teacher_reviews.decide"
  | "admin.classes.read"
  | "admin.classes.moderate"
  | "admin.content.read"
  | "admin.content.moderate"
  | "admin.media.read"
  | "admin.media.manage"
  | "admin.ai.read"
  | "admin.ai.manage"
  | "admin.ops.read"
  | "admin.ops.manage"
  | "admin.security.read"
  | "admin.security.manage"
  | "admin.audit.read"
  | "admin.audit.export"
  | "admin.admins.read"
  | "admin.admins.manage"
  | "admin.system.config";

export type AdminSectionId =
  | "overview"
  | "users"
  | "teacher-applications"
  | "classes"
  | "lessons"
  | "media"
  | "ai"
  | "payments"
  | "refunds"
  | "notifications"
  | "ops"
  | "security"
  | "audit"
  | "admins"
  | "settings";

export type ActionIntentType =
  | "grant_admin_role"
  | "revoke_admin_role"
  | "revoke_admin"
  | "update_system_settings"
  | "media_cleanup"
  | "export_audit_events"
  | "update_security_rule";

export type RestrictionType =
  | "chat_cooldown"
  | "chat_reduced_quota"
  | "chat_disabled"
  | "join_blocked"
  | "upload_blocked"
  | "request_slowdown";

export interface PageMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PagedResponse<T> {
  data: T[];
  meta: PageMeta;
}

export interface AdminMe {
  adminId: string;
  roles: AdminRole[];
  permissions: AdminPermission[];
  revision: number;
  session: {
    sid: string;
    createdAt: string;
    lastSeenAt: string;
    idleExpiresAt: string;
    expiresAt: string;
  };
  stepUp: {
    hasMfa: boolean;
    f2AgeMinutes: number;
    l1: boolean;
    l2: boolean;
    l3: boolean;
  };
}

export interface AdminOverview {
  generatedAt: string;
  users: { total: number; active: number; suspended: number; deleted?: number; unknown?: number; active7d: number };
  classes: { total: number; active: number; archived: number };
  submissions: { practiceCompleted: number; challengeSubmitted: number; openSubmissions: number };
  aiQueue: { inFlightRequests: number };
  ops: { mailOutboxFailed: number; webhookFailed: number };
  audit: { expiringWithin30Days: number };
  backupStatus: string;
}

export interface AdminAiHealth {
  configured: boolean;
  status: "unconfigured" | "healthy" | "degraded" | "unreachable";
  models: string[];
  latencyMs: number | null;
}

export interface AdminUserRow {
  id?: string;
  clerkUserId: string;
  displayName: string;
  emailMasked: string | null;
  role: "student" | "teacher";
  status: "active" | "suspended" | "deleted" | "unknown";
  locale: string;
  revision: number;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface AdminUserDetail extends AdminUserRow {
  totalXp: number;
  ownedClassesCount: number;
  memberClassesCount: number;
  teacherApplicationStatus: string;
  isAdminPrincipal: boolean;
}

export interface AdminClassRow {
  id: string;
  name: string;
  code: string;
  status: string;
  teacherId: string;
  teacherDisplayName: string;
  memberCounts: Record<string, number>;
  lessonCount: number;
  openActivityCount: number;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface AdminClassDetail {
  id: string;
  name: string;
  code: string;
  status: string;
  teacherId: string;
  teacherDisplayName: string;
  memberCounts: Record<string, number>;
  activitiesCount: { lessons: number; weeklyChallenges: number; openActivities: number };
  createdAt: string | null;
  updatedAt: string | null;
}

export interface AdminLessonRow {
  id: string;
  title: string;
  slug: string;
  description: string;
  teacherId: string;
  scope: "public";
  status: "draft" | "published" | "archived";
  currentVersion: number;
  publishedVersion: number | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface AdminMediaStats {
  lessonAudio: { status: string; count: number; totalBytes: number }[];
  submissionMedia: { status: string; count: number; totalBytes: number }[];
  eligibleOrphansCount: number;
  backupHoldsCount: number;
  reservedIntents: { count: number; reservedBytes: number };
}

export interface AdminMediaOrphanRow {
  id: string;
  status: string;
  kind: string;
  format: string;
  bytes: number;
  orphanedAt: string | null;
  backupHoldsCount: number;
  hasDeletionFence: boolean;
  eligibleForCleanup: boolean;
}

export interface AdminAiAccountRow {
  userId: string;
  status: string | null;
  role: string | null;
  displayName: string | null;
  credits: AdminTutorBalance;
  pdf: AdminPdfBalance | null;
  plan: { id: string; name: string; expiresAt: string | null };
  paid: boolean;
  remaining: number;
  trial: number;
  trialUsed: number;
  paidPeriod: string | null;
  paidUsed: number;
  bonusCredits: number;
  adjustmentsCount: number;
}

export interface AdminAiAccountDetail {
  userId: string;
  exists: boolean;
  profile: { displayName: string; role: string; status: string } | null;
  pdf: AdminPdfBalance | null;
  entitlement: {
    paid: boolean;
    remaining: number;
    plan: { id: string; name: string; expiresAt: string | null };
    period: string;
    credits: AdminTutorBalance;
  };
  trial: number;
  trialUsed: number;
  paidPeriod: string | null;
  paidUsed: number;
  bonusCredits: number;
  adjustments: {
    id: string;
    at: string;
    actorId: string;
    delta: number;
    previousPlan: string | null;
    plan: string | null;
    planUntil: string | null;
    reason: string;
    before: number | null;
    after: number | null;
  }[];
}

type AdminTutorBalance = import("../ui/chat-api").Entitlement["credits"];
type AdminPdfBalance = Omit<import("../_pdf-review/pdf-review-api").PdfCreditEntitlement, "enabled">;

export interface AdminCreditOverview {
  credits: { _id: { period: string; plan: string; status: "available" | "frozen" | "inactive" | "expired" }; granted: number; used: number; reserved: number; balance: number; adjusted: number }[];
  states: { _id: string; jobs: number; requests: number; inputTokens: number; outputTokens: number; reasoningTokens: number; localTokens: number; released: number; committed: number; reserved: number;
    ocrPages: number; internalRequests: number; internalLocalTokens: number }[];
  quality: { reusedDocuments: number; processedDocuments: number; retries: number }[];
  tutorUsage: { _id: string; retained: number; charged: number; knownCharges: number; attempts: number; measured: number; inputTokens: number; outputTokens: number; internalAttempts: number }[];
  tutorCredits: { period: string; plans: { plan: string; accounts: number; granted: number; used: number; reserved: number; available: number; frozen: number; bonus: number }[]; expired: null };
  reconciliation: { accounts: number; mismatches: number };
  limits: Record<"free" | "teacher_pro", { maxFiles: number; maxPages: number; monthlyAllowance: number | null }>;
  tutorPlanCatalog: { trial: number; student_plus: { limit: number }; teacher_pro: { limit: number } };
  providerCost: number | null;
  costEstimate?: { operations: number; infrastructureEstimateVnd: number; infrastructureEstimated: number;
    externalEstimateVnd: number; externalEstimated: number } | null;
  tracked?: { attempts: number; completed: number; cacheHits: number; savings: number; geminiRouted: number; fallbacks: number; telemetryOmitted: number } | null;
  providerUsage?: { _id: string; requests: number; withUsage: number; inputTokens: number; outputTokens: number;
    thinkingTokens: number; cachedTokens: number; totalTokens: number; inputTokensReported: number; outputTokensReported: number;
    thinkingTokensReported: number; cachedTokensReported: number; totalTokensReported: number }[];
}

export type AdminCreditKind = "GRANT" | "RESERVE" | "COMMIT" | "RELEASE" | "ADJUST";
export interface AdminCreditTransaction {
  _id: string; ownerId: string; accountId: string; kind: AdminCreditKind; at: string; amount: number; balance: number;
  jobId?: string; before?: number; actorId?: string; reason?: string;
}
export interface AdminPdfUsage {
  _id: string; ownerId: string; state: string; period: string; createdAt: string; finishedAt?: string; committed: number; released: number;
  reserved: number; requestId?: string; plan?: string; feature?: string; pricingVersion: string;
  pricing?: { cacheStatus: string; estimate: number; service: number; processing: number; generation: number; savings: number };
  operatingCost?: { infrastructureEstimateVnd: number | null; localInferenceEstimateVnd: number | null; externalEstimateVnd: number | null };
  failureCode?: string; usage: { requests: number; inputTokens: number; outputTokens: number; reasoningTokens: number; localTokens: number; ocrPages: number };
  metrics?: { retries: number; reusedDocuments: number; model: string; fallbackReason?: string; route?: string; callsOmitted?: number;
    sourcePages?: number; requested?: number; verified?: number;
    calls?: { provider: string; stage: string; model: string; method: string; latencyMs: number; result: string; usageSource: string; httpStatus?: number;
      inputTokens?: number; outputTokens?: number; thinkingTokens?: number; cachedTokens?: number; totalTokens?: number }[] };
}
export interface AdminTutorUsage {
  _id: string; userId: string; state: string; startedAt: string; creditCharged?: boolean; reservationBucket?: string;
  localUsage?: { attempts: number; measured: number; inputTokens: number; outputTokens: number }; retryCount: number;
}

export interface AdminAiFeedbackRow {
  requestId: string;
  userRefHmac: string;
  reason: string;
  feedbackAt: string | null;
  state: string;
  generated: boolean;
  topic: string | null;
  replyCode: string | null;
}

export interface AdminMailOutboxRow {
  id: string;
  source: "teacher_application_mail" | "admin_mail_outbox";
  kind?: string;
  status: string;
  attempts: number;
  recipientMasked: string | null;
  subject: string;
  nextAt: string;
  expiresAt: string;
  lastError?: string | null;
}

export interface AdminWebhookReceiptRow {
  id: string;
  provider: string | null;
  eventId: string | null;
  status: string;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface AbuseRuleConfig {
  ruleId: string;
  enabled: boolean;
  severity: "low" | "medium" | "high";
  scoreDelta: number;
  thresholds: Record<string, number>;
  autoRestriction?: { type: RestrictionType; durationMinutes: number };
}

export interface AdminSecurityOverview {
  openCases: { total: number; bySeverity: Record<string, number> };
  topRules: { ruleId: string; caseCount: number }[];
  topRiskUsers: { userId: string; caseId: string; severity: string; riskScore: number; status: string }[];
  azpTelemetry: {
    requireAzpEnabled: boolean;
    missingAzpByDay: { day: string; missingAzpCount: number; totalAuthRequests: number; ratio: number }[];
  };
  rules: AbuseRuleConfig[];
  settingsRevision: number;
}

export interface AdminAbuseCaseRow {
  id: string;
  userId: string;
  status: "open" | "acknowledged" | "resolved" | "false_positive";
  severity: "low" | "medium" | "high";
  riskScore: number;
  ruleIds: string[];
  assigneeId: string | null;
  revision: number;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface AdminAbuseCaseDetail extends AdminAbuseCaseRow {
  notes: { actorId: string; action: string; reason: string; at: string }[];
  signals: {
    id: string;
    type: string;
    severity: string;
    routeTemplate: string;
    code: string | null;
    at: string;
  }[];
}

export interface AdminUserRisk {
  userId: string;
  riskScore: number;
  latestCaseStatus: string | null;
  recentSignals: {
    id: string;
    type: string;
    severity: string;
    routeTemplate: string;
    code: string | null;
    at: string;
  }[];
  activeRestrictions: {
    id: string;
    type: RestrictionType;
    source: "system" | "admin";
    expiresAt: string | null;
    caseId: string | null;
    revision: number;
    createdAt: string | null;
  }[];
}

export interface AdminAuditEventRow {
  seq: number;
  at: string;
  actorId: string;
  action: string;
  target: { type: string; id: string };
  reason: string;
  stepUpLevel: "L1" | "L2" | "L3" | "CLI";
  requestId: string;
  sid: string;
  changes: Record<string, unknown>;
  outcome: "success" | "denied";
  prevHash: string;
  hash: string;
}

export interface AdminAuditVerifyResult {
  valid: boolean;
  checkedCount: number;
  fromSeq: number | null;
  toSeq: number | null;
  anchorCheckpointDay: string | null;
  brokenAtSeq?: number;
  reason?: string;
}

export interface AdminPrincipalRow {
  adminId: string;
  displayName?: string;
  roles: AdminRole[];
  permissions: AdminPermission[];
  status: "active" | "revoked";
  grantedBy: string;
  revokedBy: string | null;
  revision: number;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface AdminConsoleSessionRow {
  sid: string;
  adminId: string;
  displayName?: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  revokedAt: string | null;
}

export interface AdminSystemSettings {
  maintenanceMode: boolean;
  maintenanceMessage: string;
  featureFlags: Record<string, boolean>;
  revision: number;
  updatedBy: string | null;
  updatedAt: string | null;
}

export interface AdminActionIntent {
  id: string;
  actorId: string;
  action: ActionIntentType;
  payload: Record<string, unknown>;
  payloadHash: string;
  reason: string;
  requiredApprovals: 0 | 1;
  approvals: { adminId: string; at: string }[];
  status: "pending" | "approved" | "executed" | "expired" | "cancelled";
  expiresAt: string;
  executedAt: string | null;
}

export interface AdminTeacherAppRow {
  id: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "NEEDS_REVISION" | "SUSPENDED" | "DRAFT";
  revision: number;
  submittedAt?: string;
  fullName?: string;
}

export interface AdminTeacherAppDetail {
  id: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "NEEDS_REVISION" | "SUSPENDED" | "DRAFT";
  revision: number;
  profile?: {
    fullName?: string;
    emailMasked?: string | null;
    email?: string | null;
    emailVerified?: boolean;
    phoneVerified?: boolean;
    active?: boolean;
  };
  professional: Record<string, string>;
  proofs: { id: string; name: string; mime: string; size?: number }[];
  history: { actor: string; at: string; status: string; note?: string; revision: number }[];
  mail: { status: "queued" | "sent" | "failed"; attempts: number } | null;
}

export interface AdminPaymentsOverview {
  gatewayReady: boolean;
  activeEnvironment: "sandbox" | "live";
  currency: "VND";
  confirmedPaymentsCount: number;
  confirmedRevenueVnd: number;
  totalIncomingBankAmountVnd: number;
  activePaidSubscriptions: number;
  trialSubscriptions: number;
  pendingOrders: number;
  needsReviewOrders: number;
  unmatchedTransactions: number;
  reconciliationRequiredCount: number;
}

export interface AdminPaymentOrderRow {
  id: string;
  paymentCode: string;
  userId: string;
  userDisplayName: string;
  userRole: string;
  planId: string;
  planName: string;
  billingInterval: string;
  originalAmountVnd: number;
  discountAmountVnd: number;
  finalAmountVnd: number;
  welcomeOfferApplied: boolean;
  currency: "VND";
  provider: string;
  environment: string;
  status: "PENDING" | "PAID" | "EXPIRED" | "CANCELLED" | "NEEDS_REVIEW";
  reviewReason: string | null;
  providerTransactionId: string | null;
  subscriptionId: string | null;
  expiresAt: string | null;
  paidAt: string | null;
  createdAt: string | null;
}

export interface AdminPaymentTransactionRow {
  id: string;
  provider: string;
  environment: string;
  providerTransactionId: string;
  referenceCode: string | null;
  gateway: string;
  accountNumberMasked: string;
  transferType: string;
  amountVnd: number;
  currency: "VND";
  extractedPaymentCode: string | null;
  contentSnippet: string;
  transactionTimestamp: string | null;
  paymentOrderId: string | null;
  userId: string | null;
  processingStatus: "RECEIVED" | "PROCESSED" | "NEEDS_REVIEW" | "UNMATCHED" | "IGNORED" | "RECONCILED";
  reconciliationReason: string | null;
  reconciledBy: string | null;
  reconciledAt: string | null;
  reconcileNote: string | null;
  createdAt: string | null;
}
