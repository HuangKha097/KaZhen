import { randomUUID } from "node:crypto";
import { HttpException, Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from "@nestjs/common";
import { InjectConnection } from "@nestjs/mongoose";
import { mongo, type ClientSession, type Connection } from "mongoose";
import { clerkAccount } from "../auth/clerk-account.js";
import { canReviewTeachers } from "../auth/teacher-review-permission.js";
import { Permission, permissionsForRoles } from "../admin/admin-permissions.js";
import { maskEmail } from "../admin/admin-crypto.js";
import { TransactionService } from "../database/transaction.service.js";
import { MailService } from "../mail/mail.service.js";
import { NotificationService } from "../notifications/notification.service.js";
import { UsersService } from "../users/users.service.js";

export const proofFileLimit = 2 * 1024 * 1024;
export const proofCountLimit = 3;
const limits = { organization: 180, level: 180, experience: 2_000, introduction: 2_000, reason: 2_000,
  qualifications: 1_000, portfolio: 500 } as const;
type ProfessionalProfile = Record<keyof typeof limits, string>;
type ClerkProfile = Awaited<ReturnType<typeof clerkAccount>>;
export type ApplicationStatus = "DRAFT" | "PENDING" | "NEEDS_REVISION" | "APPROVED" | "REJECTED" | "SUSPENDED";
export type Review = { action: "APPROVED" | "REJECTED" | "NEEDS_REVISION" | "SUSPENDED"; note: string };
export type ProofUpload = { buffer: Buffer; originalname: string; mimetype: string };
type Proof = { id: string; name: string; mime: string; bytes?: mongo.Binary };
type Application = { _id: string; status: ApplicationStatus; revision: number; updatedAt: Date; submittedAt?: Date;
  profile?: ClerkProfile; professional: ProfessionalProfile; draft?: ProfessionalProfile; proofs: Proof[];
  submissions?: { revision: number; at: Date; professional: ProfessionalProfile; proofNames: string[] }[];
  history: { status: ApplicationStatus; revision: number; at: Date; actor: string; note?: string }[] };
type Notice = { _id: string; to?: string; reviewPath?: string; deliveryRecipient?: string; deliveryUrl?: string;
  subject: string; text: string; status: "queued" | "sent" | "failed"; attempts: number;
  nextAt: Date; expiresAt: Date; leaseUntil?: Date; firstAttemptAt?: Date; providerId?: string };

function appError(status: number, code: string, message: string) {
  return new HttpException({ code: `TEACHER_APPLICATION_${code}`, message }, status);
}

export function parseApplication(raw: unknown) {
  if (typeof raw !== "string" || raw.length > 18_000) throw appError(400, "INVALID", "Dữ liệu hồ sơ không hợp lệ.");
  let value: Record<string, unknown>;
  try { value = JSON.parse(raw); } catch { throw appError(400, "INVALID", "Dữ liệu hồ sơ không hợp lệ."); }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw appError(400, "INVALID", "Dữ liệu hồ sơ không hợp lệ.");
  const { intent, accuracy, consent, ...fields } = value;
  if ((intent !== "draft" && intent !== "submit") || Object.keys(fields).some(key => !Object.hasOwn(limits, key)) ||
    (intent === "submit" && (accuracy !== true || consent !== true))) throw appError(400, "INVALID", "Hãy xác nhận thông tin và đồng ý quy định xét duyệt.");
  const professional = {} as ProfessionalProfile;
  for (const key of Object.keys(limits) as (keyof typeof limits)[]) {
    const field = fields[key] ?? "";
    if (typeof field !== "string" || field.length > limits[key] || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(field)) {
      throw appError(400, "INVALID", "Kiểm tra lại độ dài và định dạng các trường.");
    }
    professional[key] = field.trim();
  }
  if (intent === "submit" && ["level", "experience", "introduction", "reason", "qualifications"].some(key => !professional[key as keyof ProfessionalProfile])) {
    throw appError(400, "INVALID", "Hãy điền đủ thông tin chuyên môn bắt buộc.");
  }
  if (professional.portfolio) {
    const url = URL.parse(professional.portfolio);
    if (!url || url.protocol !== "https:" || url.username || url.password) throw appError(400, "INVALID", "Portfolio cần là địa chỉ HTTPS hợp lệ.");
  }
  return { intent, professional };
}

export function teacherProof(file: ProofUpload): Proof {
  const data = file.buffer;
  const pdf = data.byteLength >= 16 && data.subarray(0, 5).toString() === "%PDF-" && /%%EOF\s*$/.test(data.subarray(-1024).toString("latin1"));
  const jpeg = data.byteLength >= 12 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff && data.at(-2) === 0xff && data.at(-1) === 0xd9;
  const png = data.byteLength >= 45 && data.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")) &&
    data.subarray(12, 16).toString() === "IHDR" && data.subarray(-12).equals(Buffer.from("0000000049454e44ae426082", "hex"));
  const mime = pdf ? "application/pdf" : jpeg ? "image/jpeg" : png ? "image/png" : undefined;
  if (!mime || mime !== file.mimetype || data.byteLength > proofFileLimit) throw appError(400, "PROOF_INVALID", "Chỉ chấp nhận PDF, JPG hoặc PNG hợp lệ, tối đa 2 MiB mỗi tệp.");
  const decoded = Buffer.from(file.originalname, "latin1").toString("utf8");
  const name = (decoded.includes("\uFFFD") ? file.originalname : decoded).split(/[\\/]/).at(-1)
    ?.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 160).trim() || "Minh chứng";
  return { id: randomUUID(), name, mime, bytes: new mongo.Binary(data) };
}

function withoutFiles(row: Application | null) {
  if (!row) return null;
  const { _id, proofs, draft: _draft, submissions: _submissions, ...metadata } = row;
  return { id: _id, ...metadata, proofs: proofs.map(({ id, name, mime }) => ({ id, name, mime })) };
}

@Injectable()
export class TeacherApplications implements OnModuleInit, OnModuleDestroy {
  private readonly applications;
  private readonly outbox;
  private readonly adminPrincipals;
  private readonly logger = new Logger(TeacherApplications.name);
  private timer?: NodeJS.Timeout;
  private draining = false;

  constructor(@InjectConnection() connection: Connection, private readonly users: UsersService,
    private readonly transactions: TransactionService, private readonly mail: MailService,
    @Optional() private readonly notifications?: NotificationService) {
    const db = connection.getClient().db(connection.name);
    this.applications = db.collection<Application>("teacher_applications");
    this.outbox = db.collection<Notice>("teacher_application_mail");
    this.adminPrincipals = db.collection<{ _id: string; status: string; roles: string[] }>("admin_principals");
  }

  async onModuleInit() {
    await this.applications.createIndex({ status: 1, updatedAt: -1 });
    await this.outbox.createIndex({ status: 1, nextAt: 1 });
    await this.outbox.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
    if (process.env.RESEND_API_KEY) this.timer = setInterval(() => this.kickMail(), 30_000).unref();
  }
  onModuleDestroy() { clearInterval(this.timer); }

  async status(userId: string) {
    return (await this.applications.findOne({ _id: userId }, { projection: { status: 1 } }))?.status ?? "NOT_APPLIED";
  }

  async eligibility(userId: string) {
    const user = await this.users.findOrCreateFromClerk(userId);
    const profile = await clerkAccount(userId);
    const missing = [
      ...(!profile.fullName ? ["fullName"] : []),
      ...(!profile.email || !profile.emailVerified ? ["verifiedEmail"] : []),
      ...(!profile.active || user.status !== "active" ? ["activeAccount"] : []),
    ];
    return { profile, missing, role: user.role };
  }

  async own(userId: string) {
    const [eligibility, row] = await Promise.all([
      this.eligibility(userId), this.applications.findOne({ _id: userId }, { projection: { "proofs.bytes": 0 } }),
    ]);
    const application = withoutFiles(row);
    return { ...eligibility, application: application && { ...application, professional: row?.draft ?? application.professional,
      history: application.history.map(({ actor: _actor, ...event }) => event) } };
  }

  async save(userId: string, raw: unknown, files: ProofUpload[]) {
    const { intent, professional } = parseApplication(raw);
    if (files.length > proofCountLimit || (intent === "draft" && files.length)) throw appError(400, "PROOF_INVALID", "Minh chứng chỉ được lưu khi gửi hồ sơ.");
    const proofs = files.map(teacherProof);
    const eligible = intent === "submit" ? await this.eligibility(userId) : undefined;
    if (eligible?.missing.length) throw appError(409, "PROFILE_INCOMPLETE", "Hãy bổ sung thông tin hồ sơ Clerk trước khi gửi.");
    await this.users.findOrCreateFromClerk(userId);
    const result = await this.transactions.run(async session => {
      const [user, current] = [await this.users.findByClerkId(userId, session),
        await this.applications.findOne({ _id: userId }, { projection: { "proofs.bytes": 0 }, session })];
      if (user?.role !== "student" || user.status !== "active" || canReviewTeachers(userId)) throw appError(403, "ROLE_FORBIDDEN", "Tài khoản này không thể gửi hồ sơ giảng viên.");
      if (current && !["DRAFT", "NEEDS_REVISION", "REJECTED"].includes(current.status)) {
        throw appError(409, "ALREADY_PENDING", "Hồ sơ hiện tại chưa thể chỉnh sửa.");
      }
      const now = new Date();
      const status = intent === "submit" ? "PENDING" : current?.status ?? "DRAFT";
      const revision = (current?.revision ?? 0) + (status === "PENDING" ? 1 : 0);
      if (status === "PENDING" && !proofs.length && !current?.proofs.length) throw appError(400, "PROOF_REQUIRED", "Hãy đính kèm ít nhất một minh chứng.");
      const row: Application = { _id: userId, status, revision, updatedAt: now,
        professional: intent === "draft" && current ? current.professional : professional,
        ...(status === "PENDING" ? { profile: eligible!.profile, submittedAt: now } : {}),
        proofs: proofs.length ? proofs : current?.proofs ?? [],
        history: status === "PENDING" ? [...(current?.history ?? []), { at: now, actor: userId, status, revision }] : current?.history ?? [] };
      if (row.history.length > 100) throw appError(409, "HISTORY_LIMIT", "Vui lòng liên hệ KaZhen để tiếp tục xử lý hồ sơ.");
      if (current) {
        const { _id: _key, proofs: _proofs, ...set } = row;
        await this.applications.updateOne({ _id: userId }, {
          $set: { ...set, ...(proofs.length ? { proofs } : {}), ...(intent === "draft" ? { draft: professional } : {}) },
          ...(status === "PENDING" ? { $unset: { draft: "" },
            $push: { submissions: { revision, at: now, professional, proofNames: row.proofs.map(proof => proof.name) } } } : {}),
        }, { session });
      } else {
        if (status === "PENDING") row.submissions = [{ revision, at: now, professional, proofNames: proofs.map(proof => proof.name) }];
        await this.applications.insertOne(row, { session });
      }
      if (status === "PENDING") await this.notifyAdmin(row, session);
      const view = withoutFiles(row)!;
      return { ...view, professional, history: view.history.map(({ actor: _actor, ...event }) => event) };
    }).catch((error: unknown) => {
      if (error instanceof mongo.MongoServerError && error.code === 11000) {
        throw appError(409, "ALREADY_PENDING", "Hồ sơ đã được ghi nhận. Hãy tải lại trạng thái.");
      }
      throw error;
    });
    if (result.status === "PENDING") this.kickMail();
    return result;
  }

  private async hasReviewerPermission(actor: string, mode: "read" | "decide"): Promise<boolean> {
    if (canReviewTeachers(actor)) return true;
    const principal = await this.adminPrincipals.findOne({ _id: actor, status: "active" });
    if (!principal || !Array.isArray(principal.roles)) return false;
    const perms = permissionsForRoles(principal.roles);
    return mode === "decide"
      ? perms.has(Permission.TEACHER_REVIEWS_DECIDE)
      : perms.has(Permission.TEACHER_REVIEWS_READ) || perms.has(Permission.TEACHER_REVIEWS_DECIDE);
  }

  private async assertReviewer(actor: string, userId?: string, mode: "read" | "decide" = "read") {
    if (userId === actor || !(await this.hasReviewerPermission(actor, mode))) {
      throw appError(403, "ROLE_FORBIDDEN", "Bạn không có quyền xét duyệt hồ sơ này.");
    }
  }

  async list(actor: string, status?: string, after?: string) {
    await this.assertReviewer(actor, undefined, "read");
    if (status && !["PENDING", "NEEDS_REVISION", "APPROVED", "REJECTED", "SUSPENDED"].includes(status)) {
      throw appError(400, "INVALID", "Trạng thái bộ lọc không hợp lệ.");
    }
    if (after && !/^user_[a-zA-Z0-9_-]{1,100}$/.test(after)) throw appError(400, "INVALID", "Trang không hợp lệ.");
    const rows = await this.applications.find({ status: status as ApplicationStatus || { $ne: "DRAFT" }, _id: { $ne: actor, ...(after ? { $gt: after } : {}) } },
      { projection: { status: 1, revision: 1, submittedAt: 1, "profile.fullName": 1 } }).sort({ _id: 1 }).limit(26).toArray();
    return { items: rows.slice(0, 25).map(row => ({ id: row._id, status: row.status, revision: row.revision,
      submittedAt: row.submittedAt, fullName: row.profile?.fullName })), next: rows.length > 25 ? rows[24]._id : null };
  }

  async detail(actor: string, userId: string, redactPii = false) {
    await this.assertReviewer(actor, userId, "read");
    const row = await this.applications.findOne({ _id: userId, status: { $ne: "DRAFT" } }, { projection: { "proofs.bytes": 0 } });
    if (!row) throw appError(404, "NOT_FOUND", "Không tìm thấy hồ sơ.");
    const mail = await this.outbox.findOne({ _id: `application:${userId}:${row.revision}` }, { projection: { status: 1, attempts: 1 } });
    const base = withoutFiles(row)!;
    const profile = redactPii && base.profile
      ? {
          fullName: base.profile.fullName,
          emailMasked: maskEmail(base.profile.email),
          emailVerified: base.profile.emailVerified,
          phoneVerified: base.profile.phoneVerified,
          active: base.profile.active,
        }
      : base.profile;
    return { ...base, profile, submissions: row.submissions, mail: mail ? { status: mail.status, attempts: mail.attempts } : null };
  }

  async proof(actor: string, userId: string, fileId: string) {
    if (actor !== userId) await this.assertReviewer(actor, userId, "read");
    const proof = (await this.applications.findOne({ _id: userId, "proofs.id": fileId,
      ...(actor !== userId ? { status: { $ne: "DRAFT" } } : {}) }, { projection: { "proofs.$": 1 } }))?.proofs[0];
    if (!proof?.bytes) throw appError(404, "NOT_FOUND", "Không tìm thấy minh chứng.");
    return { ...proof, buffer: Buffer.from(proof.bytes.value()) };
  }

  async reviewInSession(actor: string, userId: string, revision: number, review: Review, session: ClientSession) {
    if (userId === actor) throw appError(403, "ROLE_FORBIDDEN", "Bạn không có quyền xét duyệt hồ sơ này.");
    const current = await this.applications.findOne({ _id: userId }, { projection: { "proofs.bytes": 0 }, session });
    const suspended = review.action === "SUSPENDED";
    if (!current || current.revision !== revision || (suspended ? current.status !== "APPROVED" : current.status !== "PENDING")) {
      throw appError(409, "STALE_REVIEW", "Hồ sơ đã thay đổi. Hãy tải lại trước khi xét duyệt.");
    }
    if (review.action === "APPROVED" || suspended) await this.users.assignRole(userId, suspended ? "student" : "teacher", session);
    const now = new Date();
    const event = { actor, at: now, status: review.action, note: review.note, revision };
    await this.applications.updateOne({ _id: userId }, { $set: { status: review.action, updatedAt: now },
      $push: { history: event } }, { session });
    if (current.profile?.email) await this.outbox.insertOne({
      _id: `review:${userId}:${revision}:${review.action}`, to: current.profile.email,
      subject: "[KaZhen] Kết quả xét duyệt giảng viên",
      text: `Hồ sơ giảng viên của bạn: ${statusLabel[review.action]}.\n${review.note}\nXem chi tiết trong mục Trở thành giảng viên tại KaZhen.`,
      status: "queued", attempts: 0, nextAt: now, expiresAt: new Date(+now + 7 * 86_400_000),
    }, { session });
    return { status: review.action, revision };
  }

  kickMailQueue() {
    this.kickMail();
  }

  async notifyReview(userId: string, revision: number, action: Review["action"]) {
    const statusEn = { APPROVED: "approved", REJECTED: "declined", NEEDS_REVISION: "marked for revision", SUSPENDED: "suspended" };
    const approved = action === "APPROVED";
    await this.notifications?.emit({
      eventKey: `account.teacher:${userId}:${revision}:${action}`, targetUserKey: userId, type: "ACCOUNT",
      actionUrl: approved ? "/teacher" : "/profile?tab=teacher-application",
      title: approved ? "Hồ sơ giảng viên đã được duyệt" : "Cập nhật hồ sơ giảng viên",
      message: approved ? "Bạn có thể sử dụng các tính năng dành cho giáo viên trên KaZhen." :
        `Hồ sơ giảng viên của bạn có trạng thái: ${statusLabel[action].toLowerCase()}. Mở hồ sơ để xem chi tiết.`,
      titleEn: approved ? "Teacher application approved" : "Teacher application update",
      messageEn: approved ? "You can now use the teacher tools on KaZhen." :
        `Your teacher application was ${statusEn[action]}. Open your profile for details.`,
    });
  }

  async review(actor: string, userId: string, revision: number, review: Review) {
    await this.assertReviewer(actor, userId, "decide");
    const result = await this.transactions.run(session => this.reviewInSession(actor, userId, revision, review, session));
    this.kickMail();
    await this.notifyReview(userId, revision, review.action);
    return result;
  }

  private async notifyAdmin(row: Application, session: ClientSession) {
    const { professional, profile, submittedAt } = row;
    const reviewPath = "/admin?section=teacher-applications";
    const text = [
      `Hồ sơ ${row._id} · Lần gửi ${row.revision} · Chờ xét duyệt`,
      `Họ tên: ${profile!.fullName}`, `Email đã xác minh: ${profile!.email}`,
      `Điện thoại: ${profile!.phone} (${profile!.phoneVerified ? "đã xác minh" : "chưa xác minh"})`,
      `Đơn vị: ${professional.organization}`, `Trình độ: ${professional.level}`, `Kinh nghiệm: ${professional.experience}`,
      `Giới thiệu: ${professional.introduction}`, `Lý do: ${professional.reason}`, `Chứng chỉ: ${professional.qualifications}`,
      `Portfolio: ${professional.portfolio}`, `Số minh chứng: ${row.proofs.length}`, `Gửi lúc: ${submittedAt!.toISOString()}`,
    ].join("\n");
    await this.outbox.insertOne({ _id: `application:${row._id}:${row.revision}`,
      subject: "[KAZHEN] Yêu cầu xét duyệt giảng viên mới", text, reviewPath, status: "queued", attempts: 0,
      nextAt: row.updatedAt, expiresAt: new Date(+row.updatedAt + 7 * 86_400_000) }, { session });
  }

  private kickMail() {
    if (this.draining || !process.env.RESEND_API_KEY) return;
    this.draining = true;
    void this.drainMail().catch(() => this.logger.warn("Teacher notification outbox unavailable."))
      .finally(() => { this.draining = false; });
  }

  private async drainMail() {
    const now = new Date();
    await this.outbox.updateMany({ status: "queued", firstAttemptAt: { $lte: new Date(+now - 23 * 3_600_000) } },
      { $set: { status: "failed" }, $unset: { text: "", to: "", deliveryRecipient: "", deliveryUrl: "" } });
    const reviewer = process.env.TEACHER_REVIEW_EMAIL?.trim();
    const origin = URL.parse((process.env.FRONTEND_ORIGIN || process.env.ALLOWED_ORIGINS?.split(",")[0] || "").trim());
    const validOrigin = origin && ["https:", "http:"].includes(origin.protocol) && !origin.username && !origin.password;
    const leaseUntil = new Date(+now + 60_000);
    const notice = await this.outbox.findOneAndUpdate({ status: "queued", nextAt: { $lte: now }, expiresAt: { $gt: now },
      ...(reviewer && validOrigin ? {} : { $or: [{ to: { $exists: true } }, { deliveryRecipient: { $exists: true } }] }),
      $and: [{ $or: [{ leaseUntil: { $exists: false } }, { leaseUntil: { $lte: now } }] }] },
      [{ $set: { leaseUntil, attempts: { $add: ["$attempts", 1] }, firstAttemptAt: { $ifNull: ["$firstAttemptAt", now] } } }],
      { sort: { nextAt: 1 }, returnDocument: "after" });
    if (!notice) return;
    const to = notice.deliveryRecipient ?? notice.to ?? reviewer!;
    const href = notice.deliveryUrl || (notice.reviewPath && validOrigin ? new URL(notice.reviewPath, origin).href : "");
    await this.outbox.updateOne({ _id: notice._id, leaseUntil }, { $set: { deliveryRecipient: to, deliveryUrl: href } });
    const text = href ? notice.text + "\n" + href : notice.text;
    const escape = (value: string) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
    const html = "<pre>" + escape(notice.text) + "</pre>" + (href ? `<p><a href="${escape(href)}">Mở hồ sơ xét duyệt</a></p>` : "");
    const sent = await this.mail.sendMail({ to, subject: notice.subject, text, html,
      idempotencyKey: notice._id });
    const status = sent.success ? "sent" : notice.attempts >= 5 ? "failed" : "queued";
    await this.outbox.updateOne({ _id: notice._id, leaseUntil }, { $set: { status,
      ...(sent.messageId ? { providerId: sent.messageId } : {}),
      nextAt: new Date(Date.now() + 30_000 * 2 ** notice.attempts) },
      $unset: { leaseUntil: "", ...(status !== "queued" ? { text: "", to: "", deliveryRecipient: "", deliveryUrl: "" } : {}) } });
  }
}

export const statusLabel = {
  NOT_APPLIED: "Chưa đăng ký", DRAFT: "Bản nháp", PENDING: "Chờ xét duyệt", NEEDS_REVISION: "Cần bổ sung",
  APPROVED: "Đã duyệt", REJECTED: "Từ chối", SUSPENDED: "Đã đình chỉ",
};
