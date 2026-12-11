import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, OnApplicationBootstrap } from "@nestjs/common";
import { InjectConnection, InjectModel } from "@nestjs/mongoose";
import { Types, type ClientSession, type Connection, type Model, type PipelineStage } from "mongoose";
import { pageResult, paginationWindow } from "../contract/pagination.js";
import { TransactionService } from "../database/transaction.service.js";
import type { AdminNotificationQueryDto, InboxQueryDto } from "./notification.dto.js";
import { PLAN_CATALOG } from "../billing/plan-catalog.js";
import type { NotificationDraft, NotificationRecord, NotificationRecipient } from "./notification.schemas.js";

export const NOTIFICATION_WINDOW_MS = 7 * 86400000;
const DELIVERY_BATCH = 200;
const ADMIN_HISTORY_MS = 90 * 86400000;
const MAINTENANCE_BATCH = 20;
type SystemNotification = Pick<NotificationDraft, "title" | "message" | "type" | "actionUrl"> &
  Pick<NotificationRecord, "titleEn" | "messageEn" | "targetUserKey" | "classId" | "eventRef" | "nextAttemptAt"> & { eventKey: string };

// Restrict links to views owned by KaZhen. Root-relative URLs with encoded slash or redirect query parameters are rejected.
export function notificationActionUrl(raw?: string | null): string | null {
  if (!raw) return null;
  if (/^\/admin\?section=refunds&refundId=[a-f0-9]{24}$/.test(raw)) return raw;
  if (/[%\\\s\u0000-\u001f\u007f]/u.test(raw)) throw new BadRequestException({ code: "INVALID_NOTIFICATION_ACTION" });
  if (!/^\/(?:$|(?:profile|classes|lessons|practice|teacher|upgrade-plans)(?:\/[A-Za-z0-9_-]+)*\/?(?:\?[A-Za-z0-9_-]+=[A-Za-z0-9_-]+(?:&[A-Za-z0-9_-]+=[A-Za-z0-9_-]+)*)?(?:#[A-Za-z0-9_-]+)?$)/.test(raw)) {
    throw new BadRequestException({ code: "INVALID_NOTIFICATION_ACTION" });
  }
  const query = raw.split("?")[1]?.split("#")[0];
  if (query && [...new URLSearchParams(query).keys()].some(key => !["tab", "classId"].includes(key))) {
    throw new BadRequestException({ code: "INVALID_NOTIFICATION_ACTION" });
  }
  return raw;
}

@Injectable()
export class NotificationService implements OnApplicationBootstrap {
  private readonly db;
  private readonly logger = new Logger(NotificationService.name);
  private readonly pending = new Map<string, SystemNotification>();
  private maintaining = false;

  constructor(
    @InjectConnection() connection: Connection,
    @InjectModel("Notification") private readonly notifications: Model<NotificationRecord>,
    @InjectModel("NotificationRecipient") private readonly recipients: Model<NotificationRecipient>,
    private readonly transactions: TransactionService,
  ) {
    this.db = connection.getClient().db(connection.name);
  }

  async onApplicationBootstrap() {
    for (const model of [this.notifications, this.recipients]) {
      await model.createCollection();
      await model.createIndexes();
    }
  }

  private visible(userId: Types.ObjectId, now: Date, unread?: boolean, notificationId?: Types.ObjectId): PipelineStage[] {
    return [
      { $match: { userId, expiresAt: { $gt: now }, ...(unread ? { readAt: null } : {}), ...(notificationId ? { notificationId } : {}) } },
      { $sort: { deliveredAt: -1, _id: -1 } },
      { $lookup: {
        from: "notifications", localField: "notificationId", foreignField: "_id", as: "notification",
        pipeline: [
          { $match: { status: "PUBLISHED", publishedAt: { $lte: now }, expiresAt: { $gt: now } } },
          { $project: { _id: 0, title: 1, message: 1, titleEn: 1, messageEn: 1, type: 1, priority: 1, actionUrl: 1, publishedAt: 1 } },
        ],
      } },
      { $unwind: "$notification" },
    ];
  }

  async inbox(userId: Types.ObjectId | undefined, query: InboxQueryDto, now = new Date()) {
    if (!userId) return pageResult([], 0, query);
    const { skip, limit } = paginationWindow(query);
    const [page] = await this.recipients.aggregate<{ items: Record<string, unknown>[]; total: { count: number }[] }>([
      ...this.visible(userId, now, query.filter === "unread"),
      { $facet: {
        items: [{ $skip: skip }, { $limit: limit }, { $replaceWith: { $mergeObjects: ["$notification", { id: { $toString: "$notificationId" }, readAt: "$readAt" }] } }],
        total: [{ $count: "count" }],
      } },
    ]);
    return pageResult(page.items, page.total[0]?.count ?? 0, query);
  }

  async unreadCount(userId: Types.ObjectId | undefined, now = new Date()) {
    const rows = userId ? await this.recipients.aggregate<{ count: number }>([...this.visible(userId, now, true), { $count: "count" }]) : [];
    return { count: rows[0]?.count ?? 0 };
  }

  async markRead(userId: Types.ObjectId | undefined, id: string, now = new Date()) {
    if (!userId || !/^[a-f0-9]{24}$/i.test(id)) throw new NotFoundException();
    const [receipt] = await this.recipients.aggregate<{ _id: Types.ObjectId; readAt: Date | null }>([
      ...this.visible(userId, now, false, new Types.ObjectId(id)), { $project: { readAt: 1 } },
    ]);
    if (!receipt) throw new NotFoundException();
    await this.recipients.updateOne({ _id: receipt._id, userId, readAt: null }, { $set: { readAt: now } });
    return this.unreadCount(userId);
  }

  async markAllRead(userId: Types.ObjectId | undefined, now = new Date()) {
    if (!userId) return { count: 0 };
    const cursor = this.recipients.aggregate<{ _id: Types.ObjectId }>([
      ...this.visible(userId, now, true), { $project: { _id: 1 } },
    ]).cursor({ batchSize: DELIVERY_BATCH });
    const ids: Types.ObjectId[] = [];
    const flush = async () => {
      if (ids.length) await this.recipients.updateMany({ _id: { $in: ids }, userId, readAt: null }, { $set: { readAt: now } });
      ids.length = 0;
    };
    try {
      for await (const receipt of cursor) {
        ids.push(receipt._id);
        if (ids.length === DELIVERY_BATCH) await flush();
      }
      await flush();
    } finally {
      await cursor.close();
    }
    return this.unreadCount(userId);
  }

  private audiencePipeline(target: Pick<NotificationDraft, "audience" | "userIds"> & Partial<Pick<NotificationRecord, "targetUserKey" | "classId" | "eventRef" | "type">>, now: Date): Record<string, unknown>[] {
    const { audience } = target;
    const match: Record<string, unknown> = { status: target.targetUserKey && target.type === "ACCOUNT" ? { $in: ["active", "suspended"] } : "active" };
    if (audience.startsWith("STUDENT") || target.classId) match.role = "student";
    if (audience.startsWith("TEACHER")) match.role = "teacher";
    if (target.targetUserKey) match.clerkUserId = target.targetUserKey;
    else if (audience === "SPECIFIC_USERS" && !target.classId) {
      match._id = { $in: [...new Set(target.userIds ?? [])].map(id => new Types.ObjectId(id)) };
    }
    const pipeline: Record<string, unknown>[] = [{ $match: match }];
    if (target.classId) pipeline.push(
      { $lookup: { from: "classmemberships", localField: "clerkUserId", foreignField: "userId", as: "membership",
        pipeline: [{ $match: { classId: target.classId, status: "approved" } }, { $limit: 1 }] } },
      { $match: { "membership.0": { $exists: true } } },
    );
    if (target.eventRef?.kind === "CHALLENGE_RESULT") pipeline.push(
      { $lookup: { from: "challengeattempts", localField: "clerkUserId", foreignField: "userId", as: "attempt",
        pipeline: [{ $match: { challengeId: new Types.ObjectId(target.eventRef.id), status: "submitted" } }, { $limit: 1 }] } },
      { $match: { "attempt.0": { $exists: true } } },
    );
    if (["STUDENT_FREE", "TEACHER_FREE", "STUDENT_PLUS", "TEACHER_PRO"].includes(audience)) {
      const legacyName = process.env.CHAT_PAID_PLAN_NAME?.trim().toLowerCase();
      const genericPlan = legacyName === "teacher pro" ? "teacher_pro" : legacyName === "student plus" ? "student_plus" : "paid";
      pipeline.push(
        { $lookup: { from: "subscriptions", localField: "clerkUserId", foreignField: "userId", as: "plan",
          pipeline: [{ $match: { status: "active", expiresAt: { $gt: now } } }, { $sort: { expiresAt: -1 } }, { $limit: 1 }, { $project: { planId: 1 } }] } },
        { $lookup: { from: "ai_chat_accounts", localField: "clerkUserId", foreignField: "_id", as: "legacy",
          pipeline: [{ $match: { planUntil: { $gt: now }, plan: { $exists: true, $nin: [null, ""] } } }, { $project: { plan: 1 } }] } },
        { $set: { effectivePlan: { $ifNull: [{ $first: "$plan.planId" }, { $let: { vars: { legacy: { $first: "$legacy.plan" } }, in: {
          $cond: [{ $in: ["$$legacy", ["student_plus", "teacher_pro"]] }, "$$legacy", { $cond: ["$$legacy", genericPlan, "free"] }],
        } } }] } } },
        { $match: { effectivePlan: audience.endsWith("_FREE") ? "free" : audience.toLowerCase() } },
      );
    }
    return [...pipeline, { $project: { _id: 1 } }];
  }

  async preview(target: Pick<NotificationDraft, "audience" | "userIds">) {
    const rows = await this.db.collection("users").aggregate<{ count: number }>([
      ...this.audiencePipeline(target, new Date()), { $count: "count" },
    ]).toArray();
    return { count: rows[0]?.count ?? 0 };
  }

  private draftFields(input: NotificationDraft): NotificationDraft {
    return {
      title: input.title, message: input.message, type: input.type, priority: input.priority,
      audience: input.audience, actionUrl: notificationActionUrl(input.actionUrl),
      userIds: input.audience === "SPECIFIC_USERS" ? [...new Set((input.userIds ?? []).map(id => id.toLowerCase()))] : [],
    };
  }

  async createDraft(input: NotificationDraft, actor: string, session: ClientSession) {
    const [created] = await this.notifications.create([{
      ...this.draftFields(input), source: "ADMIN", status: "DRAFT", createdBy: actor,
    }], { session });
    return { id: String(created._id), revision: created.revision };
  }

  private async editable(id: string, revision: number, status: "DRAFT" | "PUBLISHED", session?: ClientSession) {
    const note = await this.notifications.findById(id).session(session ?? null).lean<NotificationRecord>();
    if (!note || note.source !== "ADMIN") throw new NotFoundException();
    if (note.status !== status || note.revision !== revision) throw new ConflictException({ code: "NOTIFICATION_CHANGED", message: "Thông báo đã thay đổi. Hãy tải lại trước khi thao tác." });
    return note;
  }

  async updateDraft(id: string, revision: number, input: NotificationDraft, session?: ClientSession) {
    const note = await this.editable(id, revision, "DRAFT", session);
    const updated = await this.notifications.updateOne({ _id: note._id, status: "DRAFT", revision }, {
      $set: this.draftFields(input), $inc: { revision: 1 },
    }, { runValidators: true, session });
    if (!updated.modifiedCount) throw new ConflictException({ code: "NOTIFICATION_CHANGED" });
    return { id, revision: revision + 1 };
  }

  async publishDraft(id: string, revision: number, session: ClientSession) {
    const note = await this.editable(id, revision, "DRAFT", session);
    const delivery = await this.distribute(note, session);
    if (!delivery.count) throw new ConflictException({ code: "NO_NOTIFICATION_RECIPIENTS", message: "Không có người nhận hợp lệ." });
    await this.notifications.updateOne({ _id: note._id, status: "DRAFT", revision }, {
      $set: { status: "PUBLISHED", publishedAt: delivery.publishedAt, expiresAt: delivery.expiresAt, recipientCount: delivery.count },
      $inc: { revision: 1 },
    }, { session });
    return { id, recipientCount: delivery.count, publishedAt: delivery.publishedAt };
  }

  async deleteDraft(id: string, revision: number, session: ClientSession) {
    const note = await this.editable(id, revision, "DRAFT", session);
    await this.notifications.deleteOne({ _id: note._id, status: "DRAFT", revision }, { session });
    return { id };
  }

  async revoke(id: string, revision: number, actor: string, reason: string, session: ClientSession) {
    const note = await this.editable(id, revision, "PUBLISHED", session);
    const revokedAt = new Date();
    await this.notifications.updateOne({ _id: note._id, status: "PUBLISHED", revision }, {
      $set: { status: "REVOKED", revokedAt, revokedBy: actor, revokeReason: reason }, $inc: { revision: 1 },
    }, { session });
    return { id, revokedAt };
  }

  private readTotals(): (PipelineStage.Lookup | PipelineStage.Set | PipelineStage.Unset)[] {
    return [
      { $lookup: { from: "notification_recipients", localField: "_id", foreignField: "notificationId", as: "reads",
        pipeline: [{ $match: { readAt: { $type: "date" } } }, { $count: "total" }] } },
      { $set: { readCount: { $ifNull: [{ $first: "$reads.total" }, 0] } } },
      { $unset: ["reads", "__v", "eventKey", "targetUserKey", "eventRef", "classId"] },
    ];
  }

  async adminDetail(id: string) {
    const [item] = await this.notifications.aggregate([{ $match: { _id: new Types.ObjectId(id) } }, ...this.readTotals()]);
    if (!item) throw new NotFoundException();
    const selectedUsers = item.userIds?.length ? await this.db.collection("users").find(
      { _id: { $in: item.userIds.map((userId: string) => new Types.ObjectId(userId)) } },
      { projection: { displayName: 1 } },
    ).toArray() : [];
    return { ...item, id, selectedUsers: selectedUsers.map(user => ({ id: String(user._id), displayName: user.displayName })) };
  }

  async adminList(query: AdminNotificationQueryDto) {
    const { skip, limit } = paginationWindow(query);
    const match = {
      ...(query.status && { status: query.status }), ...(query.type && { type: query.type }), ...(query.source && { source: query.source }),
      ...(query.query && { title: new RegExp(query.query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") }),
    };
    const [result] = await this.notifications.aggregate([
      { $match: match }, { $sort: { createdAt: -1, _id: -1 } },
      { $facet: {
        items: [{ $skip: skip }, { $limit: limit }, ...this.readTotals(),
          { $set: { id: { $toString: "$_id" } } }, { $unset: ["message", "messageEn", "userIds", "revokeReason", "_id"] }],
        total: [{ $count: "count" }],
      } },
    ]);
    return pageResult(result.items, result.total[0]?.count ?? 0, query);
  }

  async adminStats(now = new Date()) {
    const from = new Date(now.getTime() - ADMIN_HISTORY_MS);
    const [drafts, [delivery]] = await Promise.all([
      this.notifications.countDocuments({ status: "DRAFT" }),
      this.notifications.aggregate([
        { $match: { status: { $in: ["PUBLISHED", "REVOKED"] }, publishedAt: { $gte: from } } },
        ...this.readTotals(),
        { $group: { _id: null, sent: { $sum: 1 }, delivered: { $sum: "$recipientCount" }, read: { $sum: "$readCount" } } },
      ]),
    ]);
    return { drafts, sent: delivery?.sent ?? 0, delivered: delivery?.delivered ?? 0, read: delivery?.read ?? 0,
      readRate: delivery?.delivered ? delivery.read / delivery.delivered : 0 };
  }

  // Call after the primary operation commits. The unique key also handles replay on another API instance.
  async enqueueInSession(event: SystemNotification, session: ClientSession): Promise<void> {
    if (!event.targetUserKey) throw new BadRequestException({ code: "SYSTEM_NOTIFICATION_WITHOUT_TARGET" });
    const now = new Date();
    await this.notifications.updateOne({ eventKey: event.eventKey }, { $setOnInsert: {
      ...event, actionUrl: notificationActionUrl(event.actionUrl), audience: "SPECIFIC_USERS",
      status: "QUEUED", source: "SYSTEM", priority: "NORMAL", nextAttemptAt: now, createdAt: now, updatedAt: now,
    } }, { upsert: true, timestamps: false, session });
  }

  async emit(event: SystemNotification): Promise<void> {
    try {
      if (!event.targetUserKey && !event.classId) throw new Error("SYSTEM_NOTIFICATION_WITHOUT_TARGET");
      const now = new Date();
      const fields = {
        ...event, actionUrl: notificationActionUrl(event.actionUrl), audience: event.targetUserKey ? "SPECIFIC_USERS" : "STUDENTS",
        status: "QUEUED", source: "SYSTEM", priority: "NORMAL", nextAttemptAt: event.nextAttemptAt ?? now,
        createdAt: now, updatedAt: now,
      };
      await this.notifications.updateOne({ eventKey: event.eventKey }, { $setOnInsert: fields }, { upsert: true, timestamps: false, timeoutMS: 2000 });
      this.pending.delete(event.eventKey);
    } catch (error) {
      if ((error as { code?: number })?.code === 11000) {
        this.pending.delete(event.eventKey);
      } else {
        if (this.pending.size < 100) this.pending.set(event.eventKey, event);
        this.logger.warn("SYSTEM_NOTIFICATION_ENQUEUE_FAILED");
      }
    }
  }

  async advanceQueued(eventKeys: string[]) {
    try {
      await this.notifications.updateMany({ eventKey: { $in: eventKeys }, status: "QUEUED" },
        { $min: { nextAttemptAt: new Date() } }, { timeoutMS: 2000 });
    } catch {
      this.logger.warn("SYSTEM_NOTIFICATION_SCHEDULE_UPDATE_FAILED");
    }
  }

  private async dueAt(note: NotificationRecord, now: Date, session: ClientSession): Promise<Date | null> {
    if (note.classId && !await this.db.collection("classes").findOne(
      { _id: new Types.ObjectId(note.classId), status: "active" }, { session, projection: { _id: 1 } },
    )) return null;
    const ref = note.eventRef;
    if (!ref) return now;
    if (ref.kind === "SUBSCRIPTION_EXPIRY") {
      const subscriptions = this.db.collection("subscriptions");
      const expired = await subscriptions.findOne({ _id: new Types.ObjectId(ref.id), status: { $in: ["active", "expired"] }, expiresAt: { $lte: now, $gt: new Date(now.getTime() - NOTIFICATION_WINDOW_MS) }, supersededAt: null, revokedAt: null }, { session });
      if (!expired) return null;
      const successor = await subscriptions.findOne({ _id: { $ne: expired._id }, userId: expired.userId, status: { $in: ["active", "expired"] },
        $or: [{ startedAt: { $gte: expired.expiresAt } }, { status: "active", expiresAt: { $gt: now } }] }, { session, projection: { _id: 1 } });
      const legacy = await this.db.collection("ai_chat_accounts").findOne({ _id: expired.userId, planUntil: { $gt: now }, plan: { $exists: true, $nin: [null, ""] } }, { session, projection: { _id: 1 } });
      return successor || legacy ? null : now;
    }
    const id = new Types.ObjectId(ref.id);
    if (ref.kind === "LESSON") {
      const lesson = await this.db.collection("lessons").findOne({ _id: id, classId: note.classId, status: "published" }, { session });
      return lesson ? now : null;
    }
    if (ref.kind === "ACTIVITY") {
      const activity = await this.db.collection("openActivities").findOne({ _id: id, status: "published" }, { session });
      if (!activity || String(activity.classId) !== note.classId) return null;
      const version = await this.db.collection("openActivityVersions").findOne({ _id: activity.publishedVersionId }, { session });
      return version && (!version.snapshot.deadline || version.snapshot.deadline > now) ? version.snapshot.opensAt ?? now : null;
    }
    const challenge = await this.db.collection("weeklychallenges").findOne({ _id: id }, { session });
    if (!challenge || String(challenge.classId) !== note.classId) return null;
    if (ref.kind === "CHALLENGE_RESULT") return ["published", "closed"].includes(challenge.status) ? challenge.deadline : null;
    return challenge.status === "published" && challenge.deadline > now ? challenge.startAt : null;
  }

  private async deliverQueued(id: Types.ObjectId, attempts: number, now: Date) {
    try {
      await this.transactions.run(async session => {
        const note = await this.notifications.findOne({ _id: id, status: "QUEUED", nextAttemptAt: { $lte: now } }).session(session).lean<NotificationRecord>();
        if (!note) return;
        const dueAt = await this.dueAt(note, now, session);
        if (dueAt && dueAt > now) {
          await this.notifications.updateOne({ _id: id }, { $set: { nextAttemptAt: dueAt } }, { session });
          return;
        }
        const delivery = dueAt ? await this.distribute(note, session, now) : null;
        await this.notifications.updateOne({ _id: id }, {
          $set: delivery?.count ? { status: "PUBLISHED", publishedAt: now, expiresAt: delivery.expiresAt, recipientCount: delivery.count } :
            { status: "REVOKED", revokedAt: now },
          $unset: { nextAttemptAt: 1, lastError: 1 }, $inc: { revision: 1 },
        }, { session });
      });
    } catch {
      await this.notifications.updateOne({ _id: id, status: "QUEUED", nextAttemptAt: { $lte: now } }, {
        $set: { lastError: "DELIVERY_FAILED", nextAttemptAt: new Date(now.getTime() + 15000 * 2 ** Math.min(attempts, 6)) },
        $inc: { attempts: 1 },
      });
      this.logger.warn("SYSTEM_NOTIFICATION_DELIVERY_FAILED");
    }
  }

  private async queueExpiries(now: Date) {
    const candidates = await this.db.collection("subscriptions").aggregate([
      { $match: { status: { $in: ["active", "expired"] }, expiresAt: { $lte: now, $gt: new Date(now.getTime() - NOTIFICATION_WINDOW_MS) }, supersededAt: null, revokedAt: null } },
      { $set: { eventKey: { $concat: ["subscription.expired:", { $toString: "$_id" }, ":", { $toString: "$expiresAt" }] } } },
      { $lookup: { from: "notifications", localField: "eventKey", foreignField: "eventKey", as: "sent", pipeline: [{ $limit: 1 }] } },
      { $match: { "sent.0": { $exists: false } } }, { $limit: MAINTENANCE_BATCH },
      { $project: { eventKey: 1, userId: 1, planId: 1, source: 1 } },
    ]).toArray();
    for (const row of candidates) {
      const promotion = row.source === "admin_grant";
      const plan = row.planId === "teacher_pro" ? PLAN_CATALOG.teacher_pro.name : PLAN_CATALOG.student_plus.name;
      await this.emit({
        eventKey: row.eventKey, type: promotion ? "PROMOTION" : "BILLING", targetUserKey: row.userId,
        eventRef: { kind: "SUBSCRIPTION_EXPIRY", id: String(row._id) }, actionUrl: "/upgrade-plans", nextAttemptAt: now,
        title: promotion ? "Ưu đãi của bạn đã hết hạn" : "Gói dịch vụ đã hết hạn",
        message: `Thời gian sử dụng ${plan} đã kết thúc. Bạn có thể kiểm tra gói dịch vụ hiện tại.`,
        titleEn: promotion ? "Your offer has expired" : "Your plan has expired",
        messageEn: `Your ${plan} access has ended. View your current plan for details.`,
      });
    }
  }

  async maintain(now = new Date()) {
    if (this.maintaining) return;
    this.maintaining = true;
    try {
      for (const event of [...this.pending.values()].slice(0, MAINTENANCE_BATCH)) await this.emit(event);
      await this.queueExpiries(now);
      const due = await this.notifications.find({ status: "QUEUED", nextAttemptAt: { $lte: now } })
        .sort({ nextAttemptAt: 1 }).limit(MAINTENANCE_BATCH).select({ attempts: 1 }).lean();
      for (const note of due) await this.deliverQueued(note._id, note.attempts ?? 0, now);
    } catch {
      this.logger.warn("SYSTEM_NOTIFICATION_MAINTENANCE_FAILED");
    } finally {
      this.maintaining = false;
    }
  }

  async distribute(notification: NotificationRecord, session: ClientSession, now = new Date()) {
    const expiresAt = new Date(now.getTime() + NOTIFICATION_WINDOW_MS);
    const cursor = this.db.collection("users").aggregate<{ _id: Types.ObjectId }>(this.audiencePipeline(notification, now), { session, batchSize: DELIVERY_BATCH });
    let count = 0;
    let batch: Omit<NotificationRecipient, "_id">[] = [];
    const flush = async () => {
      if (!batch.length) return;
      await this.recipients.insertMany(batch, { session, ordered: true });
      count += batch.length;
      batch = [];
    };
    try {
      for await (const user of cursor) {
        batch.push({ userId: user._id, notificationId: notification._id, deliveredAt: now, expiresAt, readAt: null });
        if (batch.length === DELIVERY_BATCH) await flush();
      }
      await flush();
    } finally {
      await cursor.close();
    }
    return { count, publishedAt: now, expiresAt };
  }
}
