import { Injectable, OnApplicationBootstrap } from "@nestjs/common";
import { InjectConnection } from "@nestjs/mongoose";
import { Schema, type Connection, type Model } from "mongoose";
import { ADMIN_ROLES } from "./admin-permissions.js";

export const ADMIN_AUDIT_TTL_DAYS = 365 as const;
export const ADMIN_AUDIT_TTL_SECONDS = ADMIN_AUDIT_TTL_DAYS * 86_400;
export const SECURITY_SIGNAL_TTL_SECONDS = 30 * 86_400;

export function resolveAuditTtlDays(envValue = process.env.ADMIN_AUDIT_TTL_DAYS): number {
  if (envValue === undefined || envValue.trim() === "") return ADMIN_AUDIT_TTL_DAYS;
  const parsed = Number(envValue);
  if (!Number.isSafeInteger(parsed) || parsed < ADMIN_AUDIT_TTL_DAYS) {
    throw new Error(`ADMIN_AUDIT_TTL_DAYS cannot be less than ${ADMIN_AUDIT_TTL_DAYS}.`);
  }
  return ADMIN_AUDIT_TTL_DAYS;
}

const sub = (definition: Record<string, any>) =>
  new Schema(definition, { _id: false, versionKey: false, strict: "throw" });

function strictSchema(collection: string, definition: Record<string, any>, timestamps = true) {
  return new Schema(definition, {
    collection,
    timestamps,
    strict: "throw",
    autoIndex: false,
    versionKey: false,
  });
}

export const AdminPrincipalSchema = new Schema(
  {
    _id: { type: String, required: true },
    roles: {
      type: [{ type: String, enum: [...ADMIN_ROLES] }],
      required: true,
      validate: (v: string[]) => Array.isArray(v) && (v.length > 0 || true),
    },
    status: { type: String, required: true, enum: ["active", "revoked"], default: "active" },
    grantedBy: { type: String, required: true },
    revokedBy: { type: String, default: null },
    revision: { type: Number, required: true, default: 1, min: 1 },
  },
  { collection: "admin_principals", timestamps: true, strict: "throw", autoIndex: false, versionKey: false },
);
AdminPrincipalSchema.index({ status: 1 });

export const AdminConsoleSessionSchema = strictSchema(
  "admin_console_sessions",
  {
    sid: { type: String, required: true },
    adminId: { type: String, required: true },
    createdAt: { type: Date, required: true },
    lastSeenAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date, default: null },
    ipHmac: { type: String, default: "" },
    uaHmac: { type: String, default: "" },
  },
  false,
);
AdminConsoleSessionSchema.index({ sid: 1 }, { unique: true });
AdminConsoleSessionSchema.index({ adminId: 1, revokedAt: 1 });
AdminConsoleSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const IntentApprovalSchema = sub({
  adminId: { type: String, required: true },
  at: { type: Date, required: true },
  reason: { type: String, required: true },
});

export const AdminActionIntentSchema = strictSchema("admin_action_intents", {
  actorId: { type: String, required: true },
  sid: { type: String, required: true },
  action: { type: String, required: true },
  payload: { type: Schema.Types.Mixed, required: true },
  payloadHash: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
  reason: { type: String, required: true },
  requiredApprovals: { type: Number, required: true, enum: [0, 1], default: 0 },
  approvals: { type: [IntentApprovalSchema], default: [] },
  status: {
    type: String,
    required: true,
    enum: ["pending", "approved", "executed", "expired", "cancelled"],
    default: "pending",
  },
  expiresAt: { type: Date, required: true },
  operationKey: { type: String, required: true },
  executedAt: { type: Date, default: null },
});
AdminActionIntentSchema.index({ actorId: 1, status: 1 });
AdminActionIntentSchema.index({ actorId: 1, operationKey: 1 }, { unique: true });
AdminActionIntentSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const AuditTargetSchema = sub({
  type: { type: String, required: true },
  id: { type: String, required: true },
});

export const AdminAuditEventSchema = strictSchema(
  "admin_audit_events",
  {
    seq: { type: Number, required: true, min: 1 },
    at: { type: Date, required: true },
    actorId: { type: String, required: true },
    action: { type: String, required: true },
    target: { type: AuditTargetSchema, required: true },
    reason: { type: String, required: true },
    stepUpLevel: { type: String, required: true, enum: ["L1", "L2", "L3", "CLI"] },
    requestId: { type: String, required: true },
    sid: { type: String, required: true },
    ipHmac: { type: String, required: true },
    uaHmac: { type: String, required: true },
    changes: { type: Schema.Types.Mixed, default: {} },
    outcome: { type: String, required: true, enum: ["success", "denied"] },
    prevHash: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
    hash: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
  },
  false,
);
AdminAuditEventSchema.index({ seq: 1 }, { unique: true });
AdminAuditEventSchema.index({ actorId: 1, at: -1 });
AdminAuditEventSchema.index({ "target.type": 1, "target.id": 1, at: -1 });
AdminAuditEventSchema.index({ at: 1 }, { expireAfterSeconds: ADMIN_AUDIT_TTL_SECONDS });

AdminAuditEventSchema.pre("save", function () {
  if (!this.isNew && this.isModified()) throw new Error("ADMIN_AUDIT_IMMUTABLE");
});
AdminAuditEventSchema.pre(
  ["updateOne", "updateMany", "findOneAndUpdate", "findOneAndReplace", "replaceOne", "deleteOne", "deleteMany", "findOneAndDelete"],
  function () {
    throw new Error("ADMIN_AUDIT_IMMUTABLE");
  },
);
AdminAuditEventSchema.pre("deleteOne", { document: true, query: false }, function () {
  throw new Error("ADMIN_AUDIT_IMMUTABLE");
});
AdminAuditEventSchema.pre("bulkWrite", function () {
  throw new Error("ADMIN_AUDIT_IMMUTABLE");
});

export const AdminAuditCheckpointSchema = strictSchema(
  "admin_audit_checkpoints",
  {
    day: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    lastSeq: { type: Number, required: true, min: 1 },
    lastHash: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
    eventCount: { type: Number, required: true, min: 0 },
    createdAt: { type: Date, required: true },
  },
  false,
);
AdminAuditCheckpointSchema.index({ day: 1 }, { unique: true });

export const AdminOperationReceiptSchema = strictSchema(
  "admin_operation_receipts",
  {
    actorId: { type: String, required: true },
    operation: { type: String, required: true },
    resourceId: { type: String, required: true },
    operationKey: { type: String, required: true },
    fingerprint: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
    response: { type: Schema.Types.Mixed, required: true },
    createdAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
  },
  false,
);
AdminOperationReceiptSchema.index({ actorId: 1, operation: 1, resourceId: 1, operationKey: 1 }, { unique: true });
AdminOperationReceiptSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const AdminIdentityOutboxSchema = strictSchema("admin_identity_outbox", {
  action: { type: String, required: true, enum: ["revoke_clerk_sessions"] },
  targetUserId: { type: String, required: true },
  status: { type: String, required: true, enum: ["queued", "completed", "failed"], default: "queued" },
  attempts: { type: Number, required: true, default: 0, min: 0 },
  nextAt: { type: Date, required: true },
  leaseUntil: { type: Date, default: null },
  lastError: { type: String, default: null },
  expiresAt: { type: Date, required: true },
});
AdminIdentityOutboxSchema.index({ status: 1, nextAt: 1 });
AdminIdentityOutboxSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const MailEventItemSchema = sub({
  restrictionId: { type: String, default: null },
  type: { type: String, required: true },
  event: { type: String, required: true },
  expiresAt: { type: Date, default: null },
});

export const AdminMailOutboxSchema = strictSchema("admin_mail_outbox", {
  kind: { type: String, required: true, enum: ["user_restriction", "admin_security_alert"] },
  dedupeKey: { type: String, required: true },
  recipientUserId: { type: String, default: null },
  to: { type: String, default: null },
  locale: { type: String, required: true, enum: ["vi", "en"], default: "vi" },
  events: { type: [MailEventItemSchema], default: [] },
  subject: { type: String, required: true },
  text: { type: String, required: true },
  status: { type: String, required: true, enum: ["queued", "sent", "failed"], default: "queued" },
  attempts: { type: Number, required: true, default: 0, min: 0 },
  nextAt: { type: Date, required: true },
  leaseUntil: { type: Date, default: null },
  providerId: { type: String, default: null },
  lastError: { type: String, default: null },
  expiresAt: { type: Date, required: true },
});
AdminMailOutboxSchema.index({ dedupeKey: 1 }, { unique: true });
AdminMailOutboxSchema.index({ recipientUserId: 1, kind: 1, status: 1, nextAt: 1 });
AdminMailOutboxSchema.index({ status: 1, nextAt: 1 });
AdminMailOutboxSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const SystemSettingSchema = new Schema(
  {
    _id: { type: String, required: true },
    maintenanceMode: { type: Boolean, default: false },
    maintenanceMessage: { type: String, default: "" },
    featureFlags: { type: Schema.Types.Mixed, default: {} },
    abuseRules: { type: Schema.Types.Mixed, default: {} },
    lastSeq: { type: Number, default: 0 },
    lastHash: { type: String, default: "0".repeat(64) },
    leaseOwner: { type: String, default: null },
    leaseUntil: { type: Date, default: null },
    lastRunDay: { type: String, default: null },
    revision: { type: Number, required: true, default: 1, min: 1 },
    updatedBy: { type: String, default: null },
  },
  { collection: "system_settings", timestamps: true, strict: "throw", autoIndex: false, versionKey: false },
);

export const SecuritySignalSchema = strictSchema(
  "security_signals",
  {
    userId: { type: String, default: null },
    ipHmac: { type: String, required: true },
    type: { type: String, required: true },
    severity: { type: String, required: true, enum: ["low", "medium", "high"] },
    routeTemplate: { type: String, required: true },
    code: { type: String, default: null },
    at: { type: Date, required: true },
    processedAt: { type: Date, default: null },
    meta: { type: Schema.Types.Mixed, default: {} },
  },
  false,
);
SecuritySignalSchema.index({ userId: 1, at: -1 });
SecuritySignalSchema.index({ type: 1, at: -1 });
SecuritySignalSchema.index({ at: 1 }, { expireAfterSeconds: SECURITY_SIGNAL_TTL_SECONDS });

export const SecurityCounterSchema = strictSchema(
  "security_counters",
  {
    key: { type: String, required: true },
    bucket: { type: String, required: true },
    count: { type: Number, required: true, default: 0 },
    userId: { type: String, default: null },
    metric: { type: String, default: null },
    expiresAt: { type: Date, required: true },
  },
  false,
);
SecurityCounterSchema.index({ key: 1, bucket: 1 }, { unique: true });
SecurityCounterSchema.index({ userId: 1, bucket: -1 });
SecurityCounterSchema.index({ metric: 1, bucket: -1 });
SecurityCounterSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const CaseNoteSchema = sub({
  actorId: { type: String, required: true },
  action: { type: String, required: true },
  reason: { type: String, required: true },
  at: { type: Date, required: true },
});

export const AbuseCaseSchema = strictSchema("abuse_cases", {
  userId: { type: String, required: true },
  status: {
    type: String,
    required: true,
    enum: ["open", "acknowledged", "resolved", "false_positive"],
    default: "open",
  },
  severity: { type: String, required: true, enum: ["low", "medium", "high"] },
  riskScore: { type: Number, required: true, default: 0 },
  scoreUpdatedAt: { type: Date, required: true },
  ruleIds: { type: [String], default: [] },
  signalRefs: { type: [String], default: [] },
  assigneeId: { type: String, default: null },
  notes: { type: [CaseNoteSchema], default: [] },
  alertQueuedAt: { type: Date, default: null },
  revision: { type: Number, required: true, default: 1, min: 1 },
});
AbuseCaseSchema.index({ status: 1, severity: 1, updatedAt: -1 });
AbuseCaseSchema.index({ userId: 1, status: 1 });

export const RESTRICTION_TYPES = [
  "chat_cooldown",
  "chat_reduced_quota",
  "chat_disabled",
  "join_blocked",
  "upload_blocked",
  "request_slowdown",
] as const;
export type RestrictionType = typeof RESTRICTION_TYPES[number];

export const UserRestrictionSchema = strictSchema("user_restrictions", {
  userId: { type: String, required: true },
  type: { type: String, required: true, enum: [...RESTRICTION_TYPES] },
  source: { type: String, required: true, enum: ["system", "admin"] },
  status: { type: String, required: true, enum: ["active", "revoked"], default: "active" },
  expiresAt: { type: Date, default: null },
  caseId: { type: String, default: null },
  reason: { type: String, default: "" },
  createdBy: { type: String, default: "system" },
  revokedBy: { type: String, default: null },
  revokedAt: { type: Date, default: null },
  revision: { type: Number, required: true, default: 1, min: 1 },
});
UserRestrictionSchema.pre("validate", function () {
  if (this.get("source") === "system" && !(this.get("expiresAt") instanceof Date)) {
    this.invalidate("expiresAt", "System restrictions must have an expiration date.");
  }
});
UserRestrictionSchema.index({ userId: 1, type: 1 });
UserRestrictionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const ADMIN_MODELS = [
  { name: "AdminPrincipal", schema: AdminPrincipalSchema },
  { name: "AdminConsoleSession", schema: AdminConsoleSessionSchema },
  { name: "AdminActionIntent", schema: AdminActionIntentSchema },
  { name: "AdminAuditEvent", schema: AdminAuditEventSchema },
  { name: "AdminAuditCheckpoint", schema: AdminAuditCheckpointSchema },
  { name: "AdminOperationReceipt", schema: AdminOperationReceiptSchema },
  { name: "AdminIdentityOutbox", schema: AdminIdentityOutboxSchema },
  { name: "AdminMailOutbox", schema: AdminMailOutboxSchema },
  { name: "SystemSetting", schema: SystemSettingSchema },
  { name: "SecuritySignal", schema: SecuritySignalSchema },
  { name: "SecurityCounter", schema: SecurityCounterSchema },
  { name: "AbuseCase", schema: AbuseCaseSchema },
  { name: "UserRestriction", schema: UserRestrictionSchema },
] as const;

@Injectable()
export class AdminIndexesService implements OnApplicationBootstrap {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  async onApplicationBootstrap() {
    resolveAuditTtlDays();
    await this.ensure();
  }

  async ensure() {
    for (const { name } of ADMIN_MODELS) {
      const model = this.connection.model(name);
      await model.createCollection();
      await model.createIndexes();
    }
    return this.verify();
  }

  async verify() {
    const auditIndexes = await this.connection.model("AdminAuditEvent").listIndexes();
    const auditTtl = auditIndexes.find(idx => JSON.stringify(idx.key) === '{"at":1}');
    if (!auditTtl || auditTtl.expireAfterSeconds !== ADMIN_AUDIT_TTL_SECONDS) {
      throw new Error(`admin_audit_events TTL index invalid: expected ${ADMIN_AUDIT_TTL_SECONDS}s`);
    }
    const checkpointIndexes = await this.connection.model("AdminAuditCheckpoint").listIndexes();
    if (checkpointIndexes.some(idx => idx.expireAfterSeconds !== undefined)) {
      throw new Error("admin_audit_checkpoints must not have a TTL index.");
    }
    return true;
  }
}
