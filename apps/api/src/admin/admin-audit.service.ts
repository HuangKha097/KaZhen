import { randomUUID } from "node:crypto";
import type { Writable } from "node:stream";
import {
  BadRequestException,
  HttpException,
  Injectable,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import ExcelJS from "exceljs";
import type { ClientSession, Model } from "mongoose";
import { operationFingerprint, replayOperation } from "../contract/operations.js";
import { pageResult, paginationWindow } from "../contract/pagination.js";
import { TransactionService } from "../database/transaction.service.js";
import {
  canonicalJson,
  escapeSpreadsheetCell,
  hmacAuditValue,
  normalizeClientIp,
  sanitizeAuditChanges,
  sha256Hex,
  vietnamDayBoundsUtc,
  vietnamDayString,
  vietnamIsoDisplay,
} from "./admin-crypto.js";
import type { StepUpLevel } from "./admin-permissions.js";

export const AUDIT_GENESIS_HASH = "0".repeat(64);
export const AUDIT_EXPORT_MAX_ROWS = 200_000;
export const AUDIT_EXPORT_MAX_DAYS = 366;

export interface AuditHashPayload {
  seq: number;
  at: Date | string;
  actorId: string;
  action: string;
  target: { type: string; id: string };
  reason: string;
  stepUpLevel: StepUpLevel | "CLI";
  requestId: string;
  sid: string;
  ipHmac: string;
  uaHmac: string;
  changes: Record<string, unknown>;
  outcome: "success" | "denied";
  prevHash: string;
}

export function computeAuditEventHash(event: AuditHashPayload): string {
  const atIso = event.at instanceof Date ? event.at.toISOString() : new Date(event.at).toISOString();
  return sha256Hex(
    canonicalJson({
      seq: event.seq,
      at: atIso,
      actorId: event.actorId,
      action: event.action,
      target: { type: event.target.type, id: event.target.id },
      reason: event.reason,
      stepUpLevel: event.stepUpLevel,
      requestId: event.requestId,
      sid: event.sid,
      ipHmac: event.ipHmac,
      uaHmac: event.uaHmac,
      changes: event.changes ?? {},
      outcome: event.outcome,
      prevHash: event.prevHash,
    }),
  );
}

export interface AdminRequestContext {
  actorId: string;
  sid: string;
  requestId: string;
  ip: string;
  userAgent: string;
  stepUpLevel: StepUpLevel;
}

export function extractAdminRequestContext(
  req: Record<string, any>,
  stepUpLevel: StepUpLevel = "L1",
): AdminRequestContext {
  const rawUa = req.headers?.["user-agent"];
  return {
    actorId: String(req.user?.clerkUserId ?? ""),
    sid: String(req.user?.claims?.sid ?? "unknown"),
    requestId: String(req.requestId ?? randomUUID()),
    ip: normalizeClientIp(req.ip),
    userAgent: Array.isArray(rawUa) ? (rawUa[0] ?? "") : String(rawUa ?? ""),
    stepUpLevel,
  };
}

/** Strict append-only repository: insert + read only; NO update or delete methods exist. */
@Injectable()
export class AdminAuditRepository {
  constructor(@InjectModel("AdminAuditEvent") private readonly model: Model<any>) {}

  async insert(doc: AuditHashPayload & { hash: string }, session?: ClientSession) {
    const created = await this.model.create([doc], session ? { session } : undefined);
    return created[0];
  }

  async findLatest(session?: ClientSession) {
    return this.model
      .findOne()
      .sort({ seq: -1 })
      .session(session ?? null)
      .lean();
  }

  async findLatestUpTo(endAt: Date) {
    return this.model.findOne({ at: { $lte: endAt } }).sort({ seq: -1 }).lean();
  }

  async countInWindow(start: Date, end: Date) {
    return this.model.countDocuments({ at: { $gte: start, $lte: end } });
  }

  async countFiltered(filter: Record<string, unknown>) {
    return this.model.countDocuments(filter);
  }

  async findFiltered(filter: Record<string, unknown>, skip: number, limit: number) {
    return this.model.find(filter).sort({ seq: -1 }).skip(skip).limit(limit).lean();
  }

  findCursorSortedAsc(filter: Record<string, unknown>) {
    return this.model.find(filter).sort({ seq: 1 }).lean().cursor();
  }

  async findEarliest() {
    return this.model.findOne().sort({ seq: 1 }).lean();
  }
}

@Injectable()
export class AdminAuditService implements OnModuleInit, OnModuleDestroy {
  private readonly instanceId = randomUUID();
  private timer?: NodeJS.Timeout;
  private readonly exportBuckets = new Map<string, number[]>();

  constructor(
    private readonly auditRepo: AdminAuditRepository,
    @InjectModel("AdminAuditCheckpoint") private readonly checkpointModel: Model<any>,
    @InjectModel("AdminOperationReceipt") private readonly receiptModel: Model<any>,
    @InjectModel("SystemSetting") private readonly settingModel: Model<any>,
    private readonly transactions: TransactionService,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => {
      void this.ensureYesterdayCheckpoint().catch(() => undefined);
    }, 15 * 60_000);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async appendInSession(
    session: ClientSession,
    params: {
      ctx: {
        actorId: string;
        sid: string;
        requestId: string;
        ip?: string;
        userAgent?: string;
        ipHmac?: string;
        uaHmac?: string;
        stepUpLevel: StepUpLevel | "CLI";
      };
      action: string;
      target: { type: string; id: string };
      reason: string;
      changes?: Record<string, unknown>;
      outcome: "success" | "denied";
      at?: Date;
    },
  ) {
    // Serialize audit sequence allocation on a single document inside the transaction.
    let head = await this.settingModel
      .findOneAndUpdate(
        { _id: "audit_chain_head" },
        { $setOnInsert: { lastSeq: 0, lastHash: AUDIT_GENESIS_HASH, revision: 1 } },
        { upsert: true, returnDocument: "after", session },
      )
      .lean<{ lastSeq?: number; lastHash?: string }>();

    const latestEvent = await this.auditRepo.findLatest(session);
    const baseSeq = Math.max(head?.lastSeq ?? 0, latestEvent?.seq ?? 0);
    const prevHash =
      latestEvent && latestEvent.seq >= (head?.lastSeq ?? 0)
        ? String(latestEvent.hash)
        : String(head?.lastHash ?? AUDIT_GENESIS_HASH);

    const seq = baseSeq + 1;
    const at = params.at ?? new Date();
    const ipHmac = params.ctx.ipHmac ?? hmacAuditValue(params.ctx.ip ?? "");
    const uaHmac = params.ctx.uaHmac ?? hmacAuditValue(params.ctx.userAgent ?? "");
    const sanitizedChanges = (sanitizeAuditChanges(params.changes ?? {}) ?? {}) as Record<string, unknown>;

    const withoutHash: AuditHashPayload = {
      seq,
      at,
      actorId: params.ctx.actorId,
      action: params.action,
      target: { type: params.target.type, id: params.target.id },
      reason: params.reason,
      stepUpLevel: params.ctx.stepUpLevel,
      requestId: params.ctx.requestId,
      sid: params.ctx.sid,
      ipHmac,
      uaHmac,
      changes: sanitizedChanges,
      outcome: params.outcome,
      prevHash,
    };
    const hash = computeAuditEventHash(withoutHash);
    const created = await this.auditRepo.insert({ ...withoutHash, hash }, session);

    await this.settingModel.updateOne(
      { _id: "audit_chain_head" },
      { $set: { lastSeq: seq, lastHash: hash }, $inc: { revision: 1 } },
      { session },
    );

    return created;
  }

  async recordDenied(
    ctx: AdminRequestContext,
    action: string,
    target: { type: string; id: string },
    reason: string,
  ) {
    return this.transactions.run(async session => {
      await this.appendInSession(session, {
        ctx,
        action,
        target,
        reason,
        outcome: "denied",
      });
    });
  }

  async mutate<T extends Record<string, unknown>>(params: {
    ctx: AdminRequestContext;
    operation: string;
    auditAction?: string;
    resourceId: string;
    targetType: string;
    operationKey: string;
    reason: string;
    fingerprintPayload: unknown;
    work: (session: ClientSession) => Promise<{
      result: T;
      targetId?: string;
      changes?: Record<string, unknown>;
    }>;
  }): Promise<T> {
    const fp = operationFingerprint(
      params.ctx.actorId,
      params.operation,
      params.resourceId,
      JSON.parse(canonicalJson(params.fingerprintPayload ?? {})),
    );

    const prior = await this.receiptModel
      .findOne({
        actorId: params.ctx.actorId,
        operation: params.operation,
        resourceId: params.resourceId,
        operationKey: params.operationKey,
      })
      .lean<{ fingerprint: string; response: T }>();
    if (prior) {
      return replayOperation({ fingerprint: prior.fingerprint, result: prior.response }, fp);
    }

    return this.transactions.run(async session => {
      const existing = await this.receiptModel
        .findOne({
          actorId: params.ctx.actorId,
          operation: params.operation,
          resourceId: params.resourceId,
          operationKey: params.operationKey,
        })
        .session(session)
        .lean<{ fingerprint: string; response: T }>();
      if (existing) {
        return replayOperation({ fingerprint: existing.fingerprint, result: existing.response }, fp);
      }

      const { result, targetId, changes } = await params.work(session);
      await this.appendInSession(session, {
        ctx: params.ctx,
        action: params.auditAction ?? params.operation,
        target: { type: params.targetType, id: targetId ?? params.resourceId },
        reason: params.reason,
        changes,
        outcome: "success",
      });

      const now = new Date();
      await this.receiptModel.create(
        [
          {
            actorId: params.ctx.actorId,
            operation: params.operation,
            resourceId: params.resourceId,
            operationKey: params.operationKey,
            fingerprint: fp,
            response: result,
            createdAt: now,
            expiresAt: new Date(now.getTime() + 7 * 86_400_000),
          },
        ],
        { session },
      );

      return result;
    });
  }

  buildFilter(query: {
    actorId?: string;
    action?: string;
    targetType?: string;
    targetId?: string;
    outcome?: string;
    from?: string;
    to?: string;
  }) {
    const filter: Record<string, any> = {};
    if (query.actorId) filter.actorId = query.actorId;
    if (query.action) filter.action = query.action;
    if (query.targetType) filter["target.type"] = query.targetType;
    if (query.targetId) filter["target.id"] = query.targetId;
    if (query.outcome) filter.outcome = query.outcome;
    if (query.from || query.to) {
      filter.at = {};
      if (query.from) filter.at.$gte = new Date(query.from);
      if (query.to) filter.at.$lte = new Date(query.to);
    }
    return filter;
  }

  async listEvents(
    query: {
      page: number;
      limit: number;
      actorId?: string;
      action?: string;
      targetType?: string;
      targetId?: string;
      outcome?: string;
      from?: string;
      to?: string;
    },
  ) {
    const filter = this.buildFilter(query);
    const { skip, limit } = paginationWindow(query);
    const [rows, total] = await Promise.all([
      this.auditRepo.findFiltered(filter, skip, limit),
      this.auditRepo.countFiltered(filter),
    ]);
    const items = rows.map(row => ({
      seq: row.seq,
      at: row.at,
      actorId: row.actorId,
      action: row.action,
      target: row.target,
      reason: row.reason,
      stepUpLevel: row.stepUpLevel,
      requestId: row.requestId,
      sid: row.sid,
      changes: row.changes ?? {},
      outcome: row.outcome,
      prevHash: row.prevHash,
      hash: row.hash,
    }));
    return pageResult(items, total, query);
  }

  async verifyChain(options?: { fromSeq?: number; toSeq?: number; fromDate?: Date; toDate?: Date }) {
    const filter: Record<string, any> = {};
    if (options?.fromSeq !== undefined || options?.toSeq !== undefined) {
      filter.seq = {};
      if (options.fromSeq !== undefined) filter.seq.$gte = options.fromSeq;
      if (options.toSeq !== undefined) filter.seq.$lte = options.toSeq;
    }
    if (options?.fromDate || options?.toDate) {
      filter.at = {};
      if (options.fromDate) filter.at.$gte = options.fromDate;
      if (options.toDate) filter.at.$lte = options.toDate;
    }

    const earliestInDb = await this.auditRepo.findEarliest();
    const checkpoints = await this.checkpointModel.find().sort({ lastSeq: 1 }).lean();
    const checkpointBySeq = new Map<number, { day: string; lastSeq: number; lastHash: string }>();
    for (const cp of checkpoints) {
      checkpointBySeq.set(cp.lastSeq, { day: cp.day, lastSeq: cp.lastSeq, lastHash: cp.lastHash });
    }

    let checkedCount = 0;
    let firstSeq: number | null = null;
    let lastSeq: number | null = null;
    let prevSeq: number | null = null;
    let prevHash: string | null = null;
    let anchorCheckpointDay: string | null = null;

    const cursor = this.auditRepo.findCursorSortedAsc(filter);
    for await (const raw of cursor) {
      const row = raw as AuditHashPayload & { hash: string };
      if (firstSeq === null) {
        firstSeq = row.seq;
        const startingAtEarliest = !earliestInDb || row.seq === earliestInDb.seq;
        const priorCheckpoints = checkpoints.filter(cp => cp.lastSeq < row.seq);
        const latestPriorCp = priorCheckpoints.at(-1);

        if (row.seq === 1) {
          if (row.prevHash !== AUDIT_GENESIS_HASH) {
            return {
              valid: false,
              checkedCount,
              fromSeq: firstSeq,
              toSeq: row.seq,
              anchorCheckpointDay: null,
              brokenAtSeq: row.seq,
              reason: "GENESIS_PREV_HASH_MISMATCH",
            };
          }
        } else if (startingAtEarliest && !latestPriorCp) {
          // Seq 1..N-1 missing without a TTL checkpoint means unanchored leading deletion
          return {
            valid: false,
            checkedCount,
            fromSeq: firstSeq,
            toSeq: row.seq,
            anchorCheckpointDay: null,
            brokenAtSeq: row.seq,
            reason: "MISSING_LEADING_EVENTS_WITHOUT_CHECKPOINT",
          };
        } else if (latestPriorCp) {
          anchorCheckpointDay = latestPriorCp.day;
          if (startingAtEarliest && latestPriorCp.lastSeq === row.seq - 1 && row.prevHash !== latestPriorCp.lastHash) {
            return {
              valid: false,
              checkedCount,
              fromSeq: firstSeq,
              toSeq: row.seq,
              anchorCheckpointDay,
              brokenAtSeq: row.seq,
              reason: "CHECKPOINT_ANCHOR_HASH_MISMATCH",
            };
          }
          if (startingAtEarliest && latestPriorCp.lastSeq < row.seq - 1) {
            // Check whether events between checkpoint and earliest surviving were unlawfully deleted while checkpoint still expected continuity
            // If no newer checkpoint exists before row.seq, a gap right after checkpoint indicates missing events unless TTL pruned mid-day.
          }
        }
      }

      if (prevSeq !== null) {
        if (row.seq !== prevSeq + 1) {
          return {
            valid: false,
            checkedCount,
            fromSeq: firstSeq,
            toSeq: row.seq,
            anchorCheckpointDay,
            brokenAtSeq: row.seq,
            reason: "SEQUENCE_GAP_DETECTED",
          };
        }
        if (row.prevHash !== prevHash) {
          return {
            valid: false,
            checkedCount,
            fromSeq: firstSeq,
            toSeq: row.seq,
            anchorCheckpointDay,
            brokenAtSeq: row.seq,
            reason: "PREV_HASH_CHAIN_BROKEN",
          };
        }
      }

      const expectedHash = computeAuditEventHash(row);
      if (row.hash !== expectedHash) {
        return {
          valid: false,
          checkedCount,
          fromSeq: firstSeq,
          toSeq: row.seq,
          anchorCheckpointDay,
          brokenAtSeq: row.seq,
          reason: "EVENT_HASH_TAMPERED",
        };
      }

      const cp = checkpointBySeq.get(row.seq);
      if (cp && cp.lastHash !== row.hash) {
        return {
          valid: false,
          checkedCount,
          fromSeq: firstSeq,
          toSeq: row.seq,
          anchorCheckpointDay,
          brokenAtSeq: row.seq,
          reason: "CHECKPOINT_HASH_MISMATCH",
        };
      }

      checkedCount++;
      prevSeq = row.seq;
      prevHash = row.hash;
      lastSeq = row.seq;
    }

    return {
      valid: true,
      checkedCount,
      fromSeq: firstSeq,
      toSeq: lastSeq,
      anchorCheckpointDay,
    };
  }

  async ensureYesterdayCheckpoint(now: Date = new Date()): Promise<{ created: boolean; day: string }> {
    const yesterday = vietnamDayString(new Date(now.getTime() - 86_400_000));
    const existing = await this.checkpointModel.findOne({ day: yesterday }).lean();
    if (existing) return { created: false, day: yesterday };

    const leaseExpires = new Date(now.getTime() + 60_000);
    let lease: any = null;
    try {
      lease = await this.settingModel
        .findOneAndUpdate(
          {
            _id: "lease:audit_checkpoint",
            $or: [{ leaseUntil: null }, { leaseUntil: { $lte: now } }, { leaseOwner: this.instanceId }],
          },
          { $set: { leaseOwner: this.instanceId, leaseUntil: leaseExpires, lastRunDay: yesterday } },
          { upsert: true, returnDocument: "after" },
        )
        .lean();
    } catch {
      lease = null;
    }
    if (!lease || lease.leaseOwner !== this.instanceId) return { created: false, day: yesterday };

    const { start, end } = vietnamDayBoundsUtc(yesterday);
    const lastUpToDay = await this.auditRepo.findLatestUpTo(end);
    if (!lastUpToDay) return { created: false, day: yesterday };
    const eventCount = await this.auditRepo.countInWindow(start, end);

    try {
      await this.checkpointModel.create({
        day: yesterday,
        lastSeq: lastUpToDay.seq,
        lastHash: lastUpToDay.hash,
        eventCount,
        createdAt: now,
      });
      return { created: true, day: yesterday };
    } catch (err: any) {
      if (err?.code === 11000) return { created: false, day: yesterday };
      throw err;
    }
  }

  async countExpiringWithinDays(days = 30, now = new Date()): Promise<number> {
    // TTL is 365 days on `at`: events expiring within `days` have `at <= now - (365 - days) days`.
    const cutoff = new Date(now.getTime() - (365 - days) * 86_400_000);
    return this.auditRepo.countFiltered({ at: { $lte: cutoff } });
  }

  private checkExportRateLimit(adminId: string, nowMs = Date.now()) {
    const windowStart = nowMs - 3600_000;
    const recent = (this.exportBuckets.get(adminId) ?? []).filter(ts => ts > windowStart);
    if (recent.length >= 3) {
      const retryAfter = Math.max(1, Math.ceil((recent[0] + 3600_000 - nowMs) / 1000));
      return { allowed: false, retryAfter };
    }
    recent.push(nowMs);
    this.exportBuckets.set(adminId, recent);
    return { allowed: true, retryAfter: 0 };
  }

  async exportExcelToStream(
    res: Writable & { setHeader(name: string, value: string): void; status?: (code: number) => unknown },
    ctx: AdminRequestContext,
    params: {
      from: string;
      to: string;
      filters?: { actorId?: string; action?: string; targetType?: string; targetId?: string; outcome?: string };
      reason: string;
    },
  ) {
    const fromDate = new Date(params.from);
    const toDate = new Date(params.to);
    if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime()) || fromDate > toDate) {
      throw new BadRequestException({ code: "VALIDATION_ERROR", fields: { from: ["invalidDateRange"] } });
    }
    const spanDays = (toDate.getTime() - fromDate.getTime()) / 86_400_000;
    if (spanDays > AUDIT_EXPORT_MAX_DAYS) {
      throw new BadRequestException({ code: "VALIDATION_ERROR", fields: { to: ["maxRange366Days"] } });
    }

    const rl = this.checkExportRateLimit(ctx.actorId);
    if (!rl.allowed) {
      res.setHeader("Retry-After", String(rl.retryAfter));
      throw new HttpException({ code: "RATE_LIMITED", message: "Audit export limit is 3 per hour." }, 429);
    }

    const filter = this.buildFilter({
      ...params.filters,
      from: fromDate.toISOString(),
      to: toDate.toISOString(),
    });
    const rowCount = await this.auditRepo.countFiltered(filter);
    if (rowCount > AUDIT_EXPORT_MAX_ROWS) {
      throw new HttpException(
        { code: "EXPORT_TOO_LARGE", message: `Audit export exceeds ${AUDIT_EXPORT_MAX_ROWS} rows. Narrow the time range.` },
        413,
      );
    }

    const verification = await this.verifyChain({ fromDate, toDate });
    const exportedAt = new Date();
    const fromDay = fromDate.toISOString().slice(0, 10);
    const toDay = toDate.toISOString().slice(0, 10);

    await this.transactions.run(async session => {
      await this.appendInSession(session, {
        ctx,
        action: "admin.audit.export",
        target: { type: "audit_export", id: `${fromDay}_${toDay}` },
        reason: params.reason,
        changes: {
          from: fromDate.toISOString(),
          to: toDate.toISOString(),
          rowCount,
          chainValid: verification.valid,
        },
        outcome: "success",
      });
    });

    res.status?.(200);
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="kazhen-audit-${fromDay}_${toDay}.xlsx"`);
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");

    const ExcelMod: any = (ExcelJS as any).default ?? ExcelJS;
    const workbook = new ExcelMod.stream.xlsx.WorkbookWriter({
      stream: res,
      useStyles: false,
      useSharedStrings: false,
    });

    const auditSheet = workbook.addWorksheet("Audit");
    auditSheet.columns = [
      { header: "seq", key: "seq", width: 10 },
      { header: "at", key: "at", width: 46 },
      { header: "actorId", key: "actorId", width: 28 },
      { header: "action", key: "action", width: 30 },
      { header: "targetType", key: "targetType", width: 20 },
      { header: "targetId", key: "targetId", width: 28 },
      { header: "reason", key: "reason", width: 40 },
      { header: "stepUpLevel", key: "stepUpLevel", width: 12 },
      { header: "outcome", key: "outcome", width: 12 },
      { header: "requestId", key: "requestId", width: 38 },
      { header: "prevHash", key: "prevHash", width: 66 },
      { header: "hash", key: "hash", width: 66 },
    ];

    let streamedRows = 0;
    const cursor = this.auditRepo.findCursorSortedAsc(filter);
    for await (const raw of cursor) {
      const row = raw as AuditHashPayload & { hash: string };
      auditSheet
        .addRow({
          seq: row.seq,
          at: escapeSpreadsheetCell(vietnamIsoDisplay(new Date(row.at))),
          actorId: escapeSpreadsheetCell(row.actorId),
          action: escapeSpreadsheetCell(row.action),
          targetType: escapeSpreadsheetCell(row.target?.type ?? ""),
          targetId: escapeSpreadsheetCell(row.target?.id ?? ""),
          reason: escapeSpreadsheetCell(row.reason),
          stepUpLevel: escapeSpreadsheetCell(row.stepUpLevel),
          outcome: escapeSpreadsheetCell(row.outcome),
          requestId: escapeSpreadsheetCell(row.requestId),
          prevHash: escapeSpreadsheetCell(row.prevHash),
          hash: escapeSpreadsheetCell(row.hash),
        })
        .commit();
      streamedRows++;
    }
    auditSheet.commit();

    const cpSheet = workbook.addWorksheet("Checkpoints");
    cpSheet.columns = [
      { header: "day", key: "day", width: 14 },
      { header: "lastSeq", key: "lastSeq", width: 12 },
      { header: "lastHash", key: "lastHash", width: 66 },
      { header: "eventCount", key: "eventCount", width: 14 },
      { header: "createdAt", key: "createdAt", width: 28 },
    ];
    const checkpoints = await this.checkpointModel
      .find({ day: { $gte: vietnamDayString(fromDate), $lte: vietnamDayString(toDate) } })
      .sort({ day: 1 })
      .lean();
    for (const cp of checkpoints) {
      cpSheet
        .addRow({
          day: escapeSpreadsheetCell(cp.day),
          lastSeq: cp.lastSeq,
          lastHash: escapeSpreadsheetCell(cp.lastHash),
          eventCount: cp.eventCount,
          createdAt: escapeSpreadsheetCell(new Date(cp.createdAt).toISOString()),
        })
        .commit();
    }
    cpSheet.commit();

    const metaSheet = workbook.addWorksheet("Meta");
    metaSheet.columns = [
      { header: "field", key: "field", width: 24 },
      { header: "value", key: "value", width: 64 },
    ];
    const metaRows: [string, unknown][] = [
      ["exportedBy", ctx.actorId],
      ["exportedAt", exportedAt.toISOString()],
      ["from", fromDate.toISOString()],
      ["to", toDate.toISOString()],
      ["rowCount", streamedRows],
      ["chainValid", String(verification.valid)],
      ["checkedCount", verification.checkedCount],
      ["anchorCheckpointDay", verification.anchorCheckpointDay ?? ""],
      ["brokenAtSeq", verification.brokenAtSeq ?? ""],
    ];
    for (const [field, val] of metaRows) {
      metaSheet.addRow({ field: escapeSpreadsheetCell(field), value: escapeSpreadsheetCell(val) }).commit();
    }
    metaSheet.commit();

    await workbook.commit();
  }
}
