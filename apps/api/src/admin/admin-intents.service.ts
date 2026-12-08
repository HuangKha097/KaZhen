import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Types, type ClientSession, type Model } from "mongoose";
import { AdminAuditService, type AdminRequestContext } from "./admin-audit.service.js";
import { canonicalJson, sha256Hex } from "./admin-crypto.js";
import type { ActionIntentType, AdminMutationDto, ConfirmActionIntentDto, CreateActionIntentDto } from "./admin.dto.js";
import { ADMIN_ROLES, Permission, permissionsForRoles, type AdminRole } from "./admin-permissions.js";

export const INTENT_TTL_MS = 5 * 60_000;

export const INTENT_PERMISSION_MAP: Readonly<Record<ActionIntentType, Permission>> = Object.freeze({
  grant_admin_role: Permission.ADMINS_MANAGE,
  revoke_admin_role: Permission.ADMINS_MANAGE,
  revoke_admin: Permission.ADMINS_MANAGE,
  update_system_settings: Permission.SYSTEM_CONFIG,
  media_cleanup: Permission.MEDIA_MANAGE,
  export_audit_events: Permission.AUDIT_EXPORT,
  update_security_rule: Permission.SECURITY_MANAGE,
});

export function computeIntentPayloadHash(action: ActionIntentType, normalizedPayload: Record<string, unknown>): string {
  return sha256Hex(canonicalJson({ action, payload: normalizedPayload }));
}

export function normalizeIntentPayload(
  action: ActionIntentType,
  raw: Record<string, unknown>,
  actorId: string,
): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new BadRequestException({ code: "VALIDATION_ERROR", fields: { payload: ["isObject"] } });
  }
  function fail(field: string, rule = "invalid"): never {
    throw new BadRequestException({ code: "VALIDATION_ERROR", fields: { [`payload.${field}`]: [rule] } });
  }

  switch (action) {
    case "grant_admin_role": {
      const targetUserId = typeof raw.targetUserId === "string" ? raw.targetUserId.trim() : "";
      const role = typeof raw.role === "string" ? raw.role : "";
      if (!targetUserId) fail("targetUserId", "isNotEmpty");
      if (!(ADMIN_ROLES as readonly string[]).includes(role)) fail("role", "isIn");
      if (targetUserId === actorId) {
        throw new ForbiddenException({ code: "ADMIN_SELF_TARGET_FORBIDDEN", message: "Cannot modify your own admin role." });
      }
      return { targetUserId, role: role as AdminRole };
    }
    case "revoke_admin_role": {
      const targetUserId = typeof raw.targetUserId === "string" ? raw.targetUserId.trim() : "";
      const role = typeof raw.role === "string" ? raw.role : "";
      const expectedRevision = raw.expectedRevision;
      if (!targetUserId) fail("targetUserId", "isNotEmpty");
      if (!(ADMIN_ROLES as readonly string[]).includes(role)) fail("role", "isIn");
      if (typeof expectedRevision !== "number" || !Number.isSafeInteger(expectedRevision) || expectedRevision < 1) {
        fail("expectedRevision", "isInt");
      }
      if (targetUserId === actorId) {
        throw new ForbiddenException({ code: "ADMIN_SELF_TARGET_FORBIDDEN", message: "Cannot modify your own admin role." });
      }
      return { targetUserId, role: role as AdminRole, expectedRevision };
    }
    case "revoke_admin": {
      const targetUserId = typeof raw.targetUserId === "string" ? raw.targetUserId.trim() : "";
      const expectedRevision = raw.expectedRevision;
      if (!targetUserId) fail("targetUserId", "isNotEmpty");
      if (typeof expectedRevision !== "number" || !Number.isSafeInteger(expectedRevision) || expectedRevision < 1) {
        fail("expectedRevision", "isInt");
      }
      if (targetUserId === actorId) {
        throw new ForbiddenException({ code: "ADMIN_SELF_TARGET_FORBIDDEN", message: "Cannot revoke yourself." });
      }
      return { targetUserId, expectedRevision };
    }
    case "update_system_settings": {
      const expectedRevision = raw.expectedRevision;
      if (typeof expectedRevision !== "number" || !Number.isSafeInteger(expectedRevision) || expectedRevision < 0) {
        fail("expectedRevision", "isInt");
      }
      const out: Record<string, unknown> = { expectedRevision };
      if (raw.maintenanceMode !== undefined) {
        if (typeof raw.maintenanceMode !== "boolean") fail("maintenanceMode", "isBoolean");
        out.maintenanceMode = raw.maintenanceMode;
      }
      if (raw.maintenanceMessage !== undefined) {
        const msg = raw.maintenanceMessage;
        if (typeof msg !== "string" || msg.length > 500) {
          fail("maintenanceMessage", "maxLength");
        }
        out.maintenanceMessage = msg.trim();
      }
      if (raw.featureFlags !== undefined) {
        if (!raw.featureFlags || typeof raw.featureFlags !== "object" || Array.isArray(raw.featureFlags)) {
          fail("featureFlags", "isObject");
        }
        const flags: Record<string, boolean> = {};
        for (const [k, v] of Object.entries(raw.featureFlags as Record<string, unknown>)) {
          if (!/^[a-zA-Z0-9_.-]{1,64}$/.test(k) || typeof v !== "boolean") fail("featureFlags", "booleanMap");
          flags[k] = v;
        }
        out.featureFlags = flags;
      }
      return out;
    }
    case "media_cleanup": {
      const batchSize = raw.batchSize === undefined ? 50 : raw.batchSize;
      const graceHours = raw.graceHours === undefined ? 24 : raw.graceHours;
      const dryRun = raw.dryRun === undefined ? false : raw.dryRun;
      if (typeof batchSize !== "number" || !Number.isSafeInteger(batchSize) || batchSize < 1 || batchSize > 200) {
        fail("batchSize", "range");
      }
      if (typeof graceHours !== "number" || !Number.isSafeInteger(graceHours) || graceHours < 24 || graceHours > 8760) {
        fail("graceHours", "min24h");
      }
      if (typeof dryRun !== "boolean") fail("dryRun", "isBoolean");
      return { batchSize, graceHours, dryRun };
    }
    case "export_audit_events": {
      const from = typeof raw.from === "string" ? raw.from : "";
      const to = typeof raw.to === "string" ? raw.to : "";
      const fromDate = new Date(from);
      const toDate = new Date(to);
      if (!from || Number.isNaN(fromDate.getTime())) fail("from", "isISO8601");
      if (!to || Number.isNaN(toDate.getTime()) || fromDate > toDate) fail("to", "dateRange");
      const filters: Record<string, string> = {};
      if (raw.filters !== undefined) {
        if (!raw.filters || typeof raw.filters !== "object" || Array.isArray(raw.filters)) fail("filters", "isObject");
        for (const key of ["actorId", "action", "targetType", "targetId", "outcome"]) {
          const val = (raw.filters as Record<string, unknown>)[key];
          if (val !== undefined) {
            if (typeof val !== "string" || val.length > 128) fail(`filters.${key}`, "isString");
            filters[key] = val;
          }
        }
      }
      return { from: fromDate.toISOString(), to: toDate.toISOString(), filters };
    }
    case "update_security_rule": {
      const ruleId = typeof raw.ruleId === "string" ? raw.ruleId.trim() : "";
      const expectedRevision = raw.expectedRevision;
      if (!ruleId || !/^[a-z0-9_]{2,64}$/.test(ruleId)) fail("ruleId", "pattern");
      if (typeof expectedRevision !== "number" || !Number.isSafeInteger(expectedRevision) || expectedRevision < 0) {
        fail("expectedRevision", "isInt");
      }
      if (!raw.thresholds || typeof raw.thresholds !== "object" || Array.isArray(raw.thresholds)) {
        fail("thresholds", "isObject");
      }
      const thresholds: Record<string, number> = {};
      for (const [k, v] of Object.entries(raw.thresholds as Record<string, unknown>)) {
        if (!/^[a-zA-Z0-9_]{1,64}$/.test(k) || typeof v !== "number" || !Number.isFinite(v) || v < 0) {
          fail("thresholds", "numericMap");
        }
        thresholds[k] = v;
      }
      const out: Record<string, unknown> = { ruleId, thresholds, expectedRevision };
      if (raw.enabled !== undefined) {
        if (typeof raw.enabled !== "boolean") fail("enabled", "isBoolean");
        out.enabled = raw.enabled;
      }
      return out;
    }
  }
}

export type IntentExecutor = (
  payload: Record<string, unknown>,
  ctx: AdminRequestContext,
  reason: string,
  session: ClientSession,
) => Promise<{ result: Record<string, unknown>; targetType: string; targetId: string; changes?: Record<string, unknown> }>;

@Injectable()
export class AdminIntentsService {
  private readonly executors = new Map<ActionIntentType, IntentExecutor>();

  constructor(
    @InjectModel("AdminActionIntent") private readonly intentModel: Model<any>,
    @InjectModel("AdminPrincipal") private readonly principalModel: Model<any>,
    private readonly auditService: AdminAuditService,
  ) {}

  registerExecutor(action: ActionIntentType, executor: IntentExecutor) {
    this.executors.set(action, executor);
  }

  private assertPermission(granted: Set<Permission>, action: ActionIntentType) {
    const needed = INTENT_PERMISSION_MAP[action];
    if (!granted.has(needed)) {
      throw new ForbiddenException({
        code: "ADMIN_FORBIDDEN",
        message: `Missing required permission: ${needed}`,
      });
    }
  }

  private formatIntent(doc: any) {
    return {
      id: String(doc._id),
      actorId: doc.actorId,
      action: doc.action,
      payload: doc.payload,
      payloadHash: doc.payloadHash,
      reason: doc.reason,
      requiredApprovals: doc.requiredApprovals,
      approvals: (doc.approvals ?? []).map((a: any) => ({ adminId: a.adminId, at: a.at })),
      status: doc.status,
      expiresAt: doc.expiresAt,
      executedAt: doc.executedAt ?? null,
    };
  }

  private async ensureSecondApproverAvailable(actorId: string, session?: ClientSession) {
    const others = await this.principalModel
      .find({ _id: { $ne: actorId }, status: "active" })
      .session(session ?? null)
      .lean<{ _id: string; roles: string[] }[]>();
    const canApprove = others.some(p => permissionsForRoles(p.roles).has(Permission.ADMINS_MANAGE));
    if (!canApprove) {
      throw new ConflictException({
        code: "APPROVER_UNAVAILABLE",
        message: "Two-person rule requires a second active admin with admin.admins.manage. Use CLI bootstrap first.",
      });
    }
  }

  async createIntent(ctx: AdminRequestContext, granted: Set<Permission>, dto: CreateActionIntentDto) {
    this.assertPermission(granted, dto.action);
    const payload = normalizeIntentPayload(dto.action, dto.payload, ctx.actorId);
    if (dto.action === "grant_admin_role") {
      await this.ensureSecondApproverAvailable(ctx.actorId);
    }

    const payloadHash = computeIntentPayloadHash(dto.action, payload);
    const requiredApprovals = dto.action === "grant_admin_role" ? 1 : 0;

    return this.auditService.mutate({
      ctx,
      operation: "admin.action_intent.create",
      resourceId: dto.action,
      targetType: "action_intent",
      operationKey: dto.operationKey,
      reason: dto.reason,
      fingerprintPayload: { action: dto.action, payloadHash, reason: dto.reason },
      work: async session => {
        if (dto.action === "grant_admin_role") {
          await this.ensureSecondApproverAvailable(ctx.actorId, session);
        }
        const now = new Date();
        const expiresAt = new Date(now.getTime() + INTENT_TTL_MS);
        const created = await this.intentModel.create(
          [
            {
              actorId: ctx.actorId,
              sid: ctx.sid,
              action: dto.action,
              payload,
              payloadHash,
              reason: dto.reason,
              requiredApprovals,
              approvals: [],
              status: requiredApprovals === 0 ? "approved" : "pending",
              expiresAt,
              operationKey: dto.operationKey,
              executedAt: null,
            },
          ],
          { session },
        );
        const view = this.formatIntent(created[0]);
        return {
          result: view,
          targetId: view.id,
          changes: { action: dto.action, payloadHash, requiredApprovals, status: view.status },
        };
      },
    });
  }

  async getIntent(id: string, actorId: string, granted: Set<Permission>) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException();
    const doc = await this.intentModel.findById(id).lean<any>();
    if (!doc) throw new NotFoundException();
    if (doc.actorId !== actorId && !granted.has(Permission.ADMINS_MANAGE)) {
      throw new ForbiddenException({ code: "ADMIN_FORBIDDEN", message: "Cannot read another admin's intent." });
    }
    const now = new Date();
    const effectiveStatus =
      ["pending", "approved"].includes(doc.status) && new Date(doc.expiresAt) <= now ? "expired" : doc.status;
    return this.formatIntent({ ...doc, status: effectiveStatus });
  }

  async approveIntent(id: string, ctx: AdminRequestContext, granted: Set<Permission>, dto: AdminMutationDto) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException();
    if (!granted.has(Permission.ADMINS_MANAGE)) {
      throw new ForbiddenException({ code: "ADMIN_FORBIDDEN", message: "Missing admin.admins.manage permission." });
    }

    return this.auditService.mutate({
      ctx,
      operation: "admin.action_intent.approve",
      resourceId: id,
      targetType: "action_intent",
      operationKey: dto.operationKey,
      reason: dto.reason,
      fingerprintPayload: { id, reason: dto.reason },
      work: async session => {
        const doc = await this.intentModel.findById(id).session(session);
        if (!doc) throw new NotFoundException();
        if (doc.requiredApprovals === 0) {
          throw new BadRequestException({
            code: "ADMIN_INTENT_APPROVAL_NOT_APPLICABLE",
            message: "Two-person approval only applies to admin role grants.",
          });
        }
        if (doc.actorId === ctx.actorId) {
          throw new ForbiddenException({
            code: "ADMIN_SELF_APPROVAL_FORBIDDEN",
            message: "Cannot approve your own action intent.",
          });
        }
        const now = new Date();
        if (new Date(doc.expiresAt) <= now) {
          throw new ConflictException({ code: "ADMIN_INTENT_EXPIRED", message: "Action intent has expired." });
        }
        if (doc.status !== "pending") {
          throw new ConflictException({
            code: "ADMIN_INTENT_STATE_CONFLICT",
            message: `Cannot approve action intent in status '${doc.status}'.`,
          });
        }

        doc.approvals.push({ adminId: ctx.actorId, at: now, reason: dto.reason });
        if (doc.approvals.length >= doc.requiredApprovals) doc.status = "approved";
        await doc.save({ session });
        const view = this.formatIntent(doc);
        return {
          result: view,
          targetId: id,
          changes: { action: doc.action, status: doc.status, approverId: ctx.actorId },
        };
      },
    });
  }

  async cancelIntent(id: string, ctx: AdminRequestContext, dto: AdminMutationDto) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException();
    return this.auditService.mutate({
      ctx,
      operation: "admin.action_intent.cancel",
      resourceId: id,
      targetType: "action_intent",
      operationKey: dto.operationKey,
      reason: dto.reason,
      fingerprintPayload: { id, reason: dto.reason },
      work: async session => {
        const doc = await this.intentModel.findById(id).session(session);
        if (!doc) throw new NotFoundException();
        if (doc.actorId !== ctx.actorId) {
          throw new ForbiddenException({
            code: "ADMIN_INTENT_ACTOR_MISMATCH",
            message: "Only the intent creator can cancel this intent.",
          });
        }
        if (!["pending", "approved"].includes(doc.status)) {
          throw new ConflictException({
            code: "ADMIN_INTENT_STATE_CONFLICT",
            message: `Cannot cancel intent in status '${doc.status}'.`,
          });
        }
        doc.status = "cancelled";
        await doc.save({ session });
        return {
          result: this.formatIntent(doc),
          targetId: id,
          changes: { status: "cancelled" },
        };
      },
    });
  }

  /**
   * Atomically claims an approved single-use intent for streaming actions (like audit export)
   * or transactional actions.
   */
  async claimSingleUseIntent(
    id: string,
    ctx: AdminRequestContext,
    granted: Set<Permission>,
    payloadHash: string,
    expectedAction?: ActionIntentType,
    expectedPayload?: Record<string, unknown>,
    session?: ClientSession,
  ) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException();
    const doc = await this.intentModel.findById(id).session(session ?? null).lean<any>();
    if (!doc) throw new NotFoundException();

    if (doc.actorId !== ctx.actorId) {
      throw new ForbiddenException({
        code: "ADMIN_INTENT_ACTOR_MISMATCH",
        message: "Intent belongs to a different admin principal.",
      });
    }
    if (doc.sid !== ctx.sid) {
      throw new ForbiddenException({
        code: "ADMIN_INTENT_SESSION_MISMATCH",
        message: "Intent is bound to a different console session.",
      });
    }
    this.assertPermission(granted, doc.action as ActionIntentType);

    if (expectedAction && doc.action !== expectedAction) {
      throw new ConflictException({
        code: "ADMIN_INTENT_ACTION_MISMATCH",
        message: "Intent action does not match endpoint.",
      });
    }

    const now = new Date();
    if (new Date(doc.expiresAt) <= now || doc.status === "expired") {
      throw new ConflictException({ code: "ADMIN_INTENT_EXPIRED", message: "Action intent has expired." });
    }
    if (doc.status === "executed") {
      throw new ConflictException({ code: "ADMIN_INTENT_ALREADY_USED", message: "Action intent was already confirmed." });
    }
    if (doc.status === "cancelled") {
      throw new ConflictException({ code: "ADMIN_INTENT_CANCELLED", message: "Action intent was cancelled." });
    }
    if (doc.status !== "approved" || (doc.approvals?.length ?? 0) < doc.requiredApprovals) {
      throw new ConflictException({
        code: "ADMIN_INTENT_APPROVAL_REQUIRED",
        message: "Action intent still requires second-admin approval.",
      });
    }
    if (doc.payloadHash !== payloadHash) {
      throw new ConflictException({
        code: "ADMIN_INTENT_PAYLOAD_MISMATCH",
        message: "Payload hash does not match the created intent.",
      });
    }
    if (expectedPayload) {
      const normalized = normalizeIntentPayload(doc.action as ActionIntentType, expectedPayload, ctx.actorId);
      const recomputed = computeIntentPayloadHash(doc.action as ActionIntentType, normalized);
      if (recomputed !== doc.payloadHash) {
        throw new ConflictException({
          code: "ADMIN_INTENT_PAYLOAD_MISMATCH",
          message: "Submitted payload differs from the approved intent.",
        });
      }
    }

    const claimed = await this.intentModel
      .findOneAndUpdate(
        { _id: doc._id, status: "approved", expiresAt: { $gt: now } },
        { $set: { status: "executed", executedAt: now } },
        { returnDocument: "after", session },
      )
      .lean<any>();
    if (!claimed) {
      throw new ConflictException({
        code: "ADMIN_INTENT_ALREADY_USED",
        message: "Action intent could not be claimed.",
      });
    }
    return claimed;
  }

  async confirmIntent(
    id: string,
    ctx: AdminRequestContext,
    granted: Set<Permission>,
    dto: ConfirmActionIntentDto,
    expectedAction?: ActionIntentType,
    expectedPayload?: Record<string, unknown>,
  ) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException();
    return this.auditService.mutate({
      ctx,
      operation: `admin.action_intent.confirm`,
      resourceId: id,
      targetType: "action_intent",
      operationKey: dto.operationKey,
      reason: dto.reason,
      fingerprintPayload: { id, payloadHash: dto.payloadHash, reason: dto.reason },
      work: async session => {
        const claimed = await this.claimSingleUseIntent(
          id,
          ctx,
          granted,
          dto.payloadHash,
          expectedAction,
          expectedPayload,
          session,
        );
        const action = claimed.action as ActionIntentType;
        const executor = this.executors.get(action);
        if (!executor) {
          throw new BadRequestException({
            code: "ADMIN_INTENT_USE_STREAM_ENDPOINT",
            message: `Action '${action}' must be executed via its streaming endpoint.`,
          });
        }
        const execution = await executor(claimed.payload, ctx, dto.reason, session);
        await this.auditService.appendInSession(session, {
          ctx,
          action: `admin.${action}`,
          target: { type: execution.targetType, id: execution.targetId },
          reason: dto.reason,
          changes: execution.changes,
          outcome: "success",
        });
        return {
          result: {
            intent: this.formatIntent(claimed),
            execution: execution.result,
          },
          targetId: id,
          changes: { action, executedTargetId: execution.targetId },
        };
      },
    });
  }
}
