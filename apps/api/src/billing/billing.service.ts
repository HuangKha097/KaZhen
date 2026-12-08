import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { InjectConnection, InjectModel } from "@nestjs/mongoose";
import type { ClientSession, Connection, Model } from "mongoose";
import { clerkAccount, type ClerkVerifiedPhone } from "../auth/clerk-account.js";
import { hmacAuditValue, maskEmail, normalizeClientIp } from "../admin/admin-crypto.js";
import { chatPlanCatalog } from "../chat/chat-store.js";
import { TransactionService } from "../database/transaction.service.js";
import { UsersRepository } from "../users/users.repository.js";
import {
  BILLING_CURRENCY,
  PLAN_CATALOG,
  WELCOME_OFFER_PROMOTION_ID,
  calculatePlanQuote,
  calculateSubscriptionWindow,
  classroomLimitsForPlan,
  type AccountRole,
  type BillingInterval,
  type ClassroomEntitlementLimits,
  type PaidPlanId,
  type PlanId,
  type PlanQuote,
} from "./plan-catalog.js";
import {
  computePhoneHashCandidates,
  hashPhoneE164,
  maskPhoneE164,
  normalizePhoneToE164,
  validateFullName,
} from "./verification.utils.js";

export const SUPPORT_CONTACT_EMAIL = "quachhoangkha097@gmail.com";

const OTP_COOLDOWN_SECONDS = 60;
const OTP_MAX_SENDS_24H = 5;
const OTP_IP_MAX_SENDS_24H = 25;
const OTP_MAX_FAILED_ATTEMPTS = 5;
const OTP_LOCKOUT_MS = 30 * 60_000;
const DAY_MS = 24 * 60 * 60_000;

export interface ClerkAccountSnapshot {
  fullName: string;
  email: string;
  emailVerified: boolean;
  phone: string;
  phoneId?: string | null;
  phoneVerified: boolean;
  verifiedPhones?: ClerkVerifiedPhone[];
  active: boolean;
}

export interface EffectiveSubscriptionState {
  planId: PlanId | "paid";
  planName: string;
  paid: boolean;
  billingInterval: BillingInterval | null;
  status: "active" | "expired" | "free";
  startedAt: Date | null;
  expiresAt: Date | null;
  currentPeriodStart: Date | null;
  currentPeriodEnd: Date | null;
  hasEverHadPaidPlan: boolean;
  classroomLimits: ClassroomEntitlementLimits;
}

export interface AccountVerificationState {
  fullName: string;
  fullNameValid: boolean;
  emailMasked: string | null;
  emailVerified: boolean;
  phoneBound: boolean;
  phoneMasked: string | null;
  phoneVerifiedAt: Date | null;
  phoneLocked: boolean;
  phoneMismatch: boolean;
  clerkVerifiedPhoneCount: number;
  activeAccount: boolean;
  supportContactEmail: string;
}

export interface WelcomeOfferEligibility {
  eligible: boolean;
  alreadyUsed: boolean;
  usedByAccount: boolean;
  usedByPhone: boolean;
  eligiblePlanId: PaidPlanId | null;
  reasons: string[];
  message: string;
}

export interface ActivateSubscriptionInput {
  userId: string;
  planId: PaidPlanId;
  billingInterval: BillingInterval;
  activationKey: string;
  source: "admin_grant" | "payment" | "migration" | "test";
  applyWelcomeOffer?: boolean;
  now?: Date;
}

function resolveRetentionDays(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.PROMOTION_RETENTION_DAYS?.trim();
  const parsed = raw ? Number(raw) : 365;
  return Number.isSafeInteger(parsed) && parsed >= 90 && parsed <= 1825 ? parsed : 365;
}

function normalizedClerkVerifiedPhones(clerk: ClerkAccountSnapshot): Array<{ id: string | null; e164: string }> {
  const rawList: Array<{ id: string | null; phoneNumber: string }> =
    Array.isArray(clerk.verifiedPhones) && clerk.verifiedPhones.length > 0
      ? clerk.verifiedPhones.map(item => ({ id: item.id, phoneNumber: item.phoneNumber }))
      : clerk.phoneVerified && clerk.phone
        ? [{ id: clerk.phoneId ?? null, phoneNumber: clerk.phone }]
        : [];
  const seen = new Set<string>();
  const out: Array<{ id: string | null; e164: string }> = [];
  for (const item of rawList) {
    const e164 = normalizePhoneToE164(item.phoneNumber);
    if (e164 && !seen.has(e164)) {
      seen.add(e164);
      out.push({ id: item.id, e164 });
    }
  }
  return out;
}

@Injectable()
export class BillingService {
  private readonly db;
  private customAccountLookup?: (userId: string) => Promise<ClerkAccountSnapshot>;

  constructor(
    @InjectConnection() connection: Connection,
    @InjectModel("Subscription") private readonly subscriptionModel: Model<any>,
    @InjectModel("UserPhoneBinding") private readonly phoneBindingModel: Model<any>,
    @InjectModel("PromotionRedemption") private readonly redemptionModel: Model<any>,
    @InjectModel("PhoneRateLimit") private readonly rateLimitModel: Model<any>,
    private readonly usersRepository: UsersRepository,
    private readonly transactions: TransactionService,
  ) {
    this.db = connection.getClient().db(connection.name);
  }

  setAccountLookupForTesting(fn?: (userId: string) => Promise<ClerkAccountSnapshot>) {
    this.customAccountLookup = fn;
  }

  private async fetchClerkSnapshot(userId: string): Promise<ClerkAccountSnapshot> {
    if (this.customAccountLookup) return this.customAccountLookup(userId);
    return clerkAccount(userId);
  }

  // ────────────────────────── PLAN CATALOG & QUOTES ──────────────────────────

  getPublicPlanCatalog() {
    const aiCatalog = chatPlanCatalog();
    return {
      currency: BILLING_CURRENCY,
      promotionId: WELCOME_OFFER_PROMOTION_ID,
      paymentGatewayReady: false,
      supportContactEmail: SUPPORT_CONTACT_EMAIL,
      trial: aiCatalog.trial,
      plans: {
        free: {
          ...PLAN_CATALOG.free,
          aiTutorMonthlyLimit: 0,
          aiTutorTrialCredits: aiCatalog.trial,
        },
        student_plus: {
          ...PLAN_CATALOG.student_plus,
          aiTutorMonthlyLimit: aiCatalog.student_plus.limit,
        },
        teacher_pro: {
          ...PLAN_CATALOG.teacher_pro,
          aiTutorMonthlyLimit: aiCatalog.teacher_pro.limit,
        },
      },
    };
  }

  // ────────────────────────── SUBSCRIPTION STATE ──────────────────────────

  async getEffectiveSubscription(
    userId: string,
    now: Date = new Date(),
    session?: ClientSession,
  ): Promise<EffectiveSubscriptionState> {
    const [activeSub, anySub, aiAccount] = await Promise.all([
      this.subscriptionModel
        .findOne({ userId, status: "active" })
        .sort({ expiresAt: -1 })
        .session(session ?? null)
        .lean<any>(),
      this.subscriptionModel
        .exists({ userId })
        .session(session ?? null),
      this.db.collection<any>("ai_chat_accounts").findOne({ _id: userId }, { session }),
    ]);

    const legacyHasPaidHistory = Boolean(
      aiAccount?.plan ||
        (Array.isArray(aiAccount?.adjustments) &&
          aiAccount.adjustments.some((entry: any) => entry?.plan && entry.plan !== "free")),
    );
    const hasEverHadPaidPlan = Boolean(anySub || legacyHasPaidHistory);

    // 1. Check active subscription document
    if (activeSub && activeSub.expiresAt instanceof Date && activeSub.expiresAt > now) {
      const planId = activeSub.planId as PaidPlanId;
      const billingInterval = activeSub.billingInterval as BillingInterval;
      const window = calculateSubscriptionWindow(new Date(activeSub.startedAt), billingInterval, now);
      return {
        planId,
        planName: PLAN_CATALOG[planId].name,
        paid: true,
        billingInterval,
        status: "active",
        startedAt: new Date(activeSub.startedAt),
        expiresAt: new Date(activeSub.expiresAt),
        currentPeriodStart: window.currentPeriodStart,
        currentPeriodEnd: window.currentPeriodEnd,
        hasEverHadPaidPlan: true,
        classroomLimits: classroomLimitsForPlan(planId),
      };
    }

    // 2. Fallback to existing legacy ai_chat_accounts active plan (preserves existing Premium users!)
    if (aiAccount?.plan && aiAccount?.planUntil instanceof Date && aiAccount.planUntil > now) {
      const legacyPlan =
        aiAccount.plan === "student_plus" || aiAccount.plan === "teacher_pro"
          ? (aiAccount.plan as PaidPlanId)
          : ("paid" as const);
      const planName =
        legacyPlan === "paid"
          ? process.env.CHAT_PAID_PLAN_NAME?.trim() || "Premium"
          : PLAN_CATALOG[legacyPlan].name;
      const effectivePlanId =
        legacyPlan === "paid" && planName.toLowerCase() === "teacher pro"
          ? ("teacher_pro" as const)
          : legacyPlan === "paid" && planName.toLowerCase() === "student plus"
            ? ("student_plus" as const)
            : legacyPlan;
      const billingInterval: BillingInterval =
        aiAccount.billingInterval === "YEARLY" ? "YEARLY" : "MONTHLY";
      return {
        planId: effectivePlanId,
        planName,
        paid: true,
        billingInterval,
        status: "active",
        startedAt: aiAccount.planStartedAt instanceof Date ? aiAccount.planStartedAt : null,
        expiresAt: aiAccount.planUntil,
        currentPeriodStart: null,
        currentPeriodEnd: null,
        hasEverHadPaidPlan: true,
        classroomLimits: classroomLimitsForPlan(effectivePlanId),
      };
    }

    const expiredSub = activeSub && activeSub.expiresAt instanceof Date && activeSub.expiresAt <= now;
    const expiredLegacy =
      aiAccount?.plan && aiAccount?.planUntil instanceof Date && aiAccount.planUntil <= now;
    return {
      planId: "free",
      planName: PLAN_CATALOG.free.name,
      paid: false,
      billingInterval: null,
      status: expiredSub || expiredLegacy ? "expired" : "free",
      startedAt: null,
      expiresAt: null,
      currentPeriodStart: null,
      currentPeriodEnd: null,
      hasEverHadPaidPlan,
      classroomLimits: classroomLimitsForPlan("free"),
    };
  }

  async getClassroomLimitsForTeacher(
    teacherId: string,
    session?: ClientSession,
  ): Promise<{ planId: PlanId | "paid"; paid: boolean; limits: ClassroomEntitlementLimits }> {
    const sub = await this.getEffectiveSubscription(teacherId, new Date(), session);
    return {
      planId: sub.planId,
      paid: sub.paid,
      limits: sub.classroomLimits,
    };
  }

  // ────────────────────────── PROFILE NAME & PHONE VERIFICATION ──────────────────────────

  async updateValidatedFullName(userId: string, rawFullName: string) {
    const check = validateFullName(rawFullName);
    if (!check.valid) {
      throw new BadRequestException({
        code: "INVALID_FULL_NAME",
        message: "Vui lòng cập nhật họ và tên hợp lệ trong hồ sơ.",
      });
    }
    await this.usersRepository.findOrCreateFromClerk(userId);
    const updated = await this.usersRepository.updateProfile(userId, { displayName: check.normalized });
    if (!updated) {
      throw new ForbiddenException({
        code: "ACCOUNT_INACTIVE",
        message: "Tài khoản hiện không hoạt động.",
      });
    }
    return {
      fullName: updated.displayName,
      fullNameValid: true,
    };
  }

  private async checkAndUpdateRateLimit(
    scope: "user" | "phone" | "ip",
    identifier: string,
    mode: "send" | "fail",
    now: Date,
  ): Promise<{ lockedUntil: Date | null; failedAttempts: number }> {
    const key = `${scope}:${identifier}`;
    const existing = await this.rateLimitModel.findOne({ key }).lean<any>();
    const maxSends = scope === "ip" ? OTP_IP_MAX_SENDS_24H : OTP_MAX_SENDS_24H;

    if (existing?.lockedUntil && new Date(existing.lockedUntil) > now) {
      throw new HttpException(
        {
          code: "OTP_RATE_LIMITED",
          message: "Bạn đã yêu cầu quá nhiều mã xác minh. Vui lòng thử lại sau.",
          retryAfterSeconds: Math.max(1, Math.ceil((new Date(existing.lockedUntil).getTime() - now.getTime()) / 1000)),
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const windowExpired = !existing?.windowStartedAt || now.getTime() - new Date(existing.windowStartedAt).getTime() >= DAY_MS;
    const currentSends = windowExpired ? 0 : Number(existing?.sendCount24h ?? 0);
    const currentFails = windowExpired ? 0 : Number(existing?.failedAttempts ?? 0);

    if (mode === "send") {
      if (scope !== "ip" && existing?.lastSentAt) {
        const elapsedSec = (now.getTime() - new Date(existing.lastSentAt).getTime()) / 1000;
        if (elapsedSec < OTP_COOLDOWN_SECONDS) {
          throw new HttpException(
            {
              code: "OTP_COOLDOWN",
              message: "Bạn đã yêu cầu quá nhiều mã xác minh. Vui lòng thử lại sau.",
              retryAfterSeconds: Math.max(1, Math.ceil(OTP_COOLDOWN_SECONDS - elapsedSec)),
            },
            HttpStatus.TOO_MANY_REQUESTS,
          );
        }
      }
      if (currentSends >= maxSends) {
        const lockedUntil = new Date(now.getTime() + OTP_LOCKOUT_MS);
        await this.rateLimitModel.updateOne(
          { key },
          {
            $set: {
              scope,
              lockedUntil,
              expiresAt: new Date(now.getTime() + DAY_MS),
            },
          },
          { upsert: true },
        );
        throw new HttpException(
          {
            code: "OTP_RATE_LIMITED",
            message: "Bạn đã yêu cầu quá nhiều mã xác minh. Vui lòng thử lại sau.",
            retryAfterSeconds: Math.ceil(OTP_LOCKOUT_MS / 1000),
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }

      await this.rateLimitModel.updateOne(
        { key },
        {
          $set: {
            scope,
            sendCount24h: currentSends + 1,
            windowStartedAt: windowExpired ? now : new Date(existing.windowStartedAt),
            lastSentAt: now,
            failedAttempts: currentFails,
            lockedUntil: null,
            expiresAt: new Date(now.getTime() + DAY_MS),
          },
        },
        { upsert: true },
      );
      return { lockedUntil: null, failedAttempts: currentFails };
    }

    // mode === "fail"
    const nextFails = currentFails + 1;
    const shouldLock = nextFails >= OTP_MAX_FAILED_ATTEMPTS;
    const lockedUntil = shouldLock ? new Date(now.getTime() + OTP_LOCKOUT_MS) : null;
    await this.rateLimitModel.updateOne(
      { key },
      {
        $set: {
          scope,
          sendCount24h: currentSends,
          windowStartedAt: windowExpired ? now : new Date(existing.windowStartedAt),
          lastSentAt: existing?.lastSentAt ?? null,
          failedAttempts: nextFails,
          lockedUntil,
          expiresAt: new Date(now.getTime() + DAY_MS),
        },
      },
      { upsert: true },
    );
    return { lockedUntil, failedAttempts: nextFails };
  }

  async requestPhoneOtpCheck(userId: string, rawPhone: string, rawClientIp?: string) {
    const user = await this.usersRepository.findOrCreateFromClerk(userId);
    if (user.status !== "active") {
      throw new ForbiddenException({ code: "ACCOUNT_INACTIVE", message: "Tài khoản hiện không hoạt động." });
    }
    const existingBinding = await this.phoneBindingModel.findOne({ userId, status: "active" }).lean<any>();
    if (existingBinding) {
      throw new ConflictException({
        code: "PHONE_LOCKED",
        message: "Để thay đổi số điện thoại đã xác minh, vui lòng liên hệ quản trị viên.",
      });
    }
    const e164 = normalizePhoneToE164(rawPhone);
    if (!e164) {
      throw new BadRequestException({
        code: "INVALID_PHONE_NUMBER",
        message: "Số điện thoại không hợp lệ. Vui lòng nhập theo định dạng Việt Nam (VD: 0912345678 hoặc +84912345678).",
      });
    }

    const now = new Date();
    const phoneHash = hashPhoneE164(e164);
    const ip = normalizeClientIp(rawClientIp);
    const ipHmac = ip ? hmacAuditValue(ip) : null;

    // Enforce backend rate limits without revealing whether the phone is already bound to another account.
    await this.checkAndUpdateRateLimit("user", userId, "send", now);
    await this.checkAndUpdateRateLimit("phone", phoneHash, "send", now);
    if (ipHmac) {
      await this.checkAndUpdateRateLimit("ip", ipHmac, "send", now);
    }

    return {
      allowed: true,
      normalizedPhoneE164: e164,
      cooldownSeconds: OTP_COOLDOWN_SECONDS,
    };
  }

  async recordPhoneOtpFailure(userId: string, rawPhone: string, rawClientIp?: string) {
    const now = new Date();
    const e164 = normalizePhoneToE164(rawPhone);
    const phoneHash = e164 ? hashPhoneE164(e164) : null;
    const ip = normalizeClientIp(rawClientIp);
    const ipHmac = ip ? hmacAuditValue(ip) : null;

    const userState = await this.checkAndUpdateRateLimit("user", userId, "fail", now);
    if (phoneHash) await this.checkAndUpdateRateLimit("phone", phoneHash, "fail", now);
    if (ipHmac) await this.checkAndUpdateRateLimit("ip", ipHmac, "fail", now);

    if (userState.lockedUntil) {
      throw new HttpException(
        {
          code: "OTP_RATE_LIMITED",
          message: "Bạn đã yêu cầu quá nhiều mã xác minh. Vui lòng thử lại sau.",
          retryAfterSeconds: Math.ceil(OTP_LOCKOUT_MS / 1000),
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    return {
      locked: false,
      attemptsRemaining: Math.max(0, OTP_MAX_FAILED_ATTEMPTS - userState.failedAttempts),
      message: "Mã xác minh không hợp lệ hoặc đã hết hạn.",
    };
  }

  /**
   * Binds an OTP-verified phone number to the user account after server-side Clerk verification.
   * Never trusts client-provided phoneVerified flags and never marks Welcome Offer as REDEEMED.
   */
  async bindVerifiedPhone(userId: string, rawPhone: string, rawClientIp?: string) {
    const user = await this.usersRepository.findOrCreateFromClerk(userId);
    if (user.status !== "active") {
      throw new ForbiddenException({ code: "ACCOUNT_INACTIVE", message: "Tài khoản hiện không hoạt động." });
    }

    const e164 = normalizePhoneToE164(rawPhone);
    if (!e164) {
      throw new BadRequestException({
        code: "INVALID_PHONE_NUMBER",
        message: "Số điện thoại không hợp lệ.",
      });
    }

    const now = new Date();
    const phoneHash = hashPhoneE164(e164);
    const hashCandidates = computePhoneHashCandidates(e164);

    // Reject if user is currently locked out from OTP abuse
    const userLock = await this.rateLimitModel.findOne({ key: `user:${userId}` }).lean<any>();
    if (userLock?.lockedUntil && new Date(userLock.lockedUntil) > now) {
      throw new HttpException(
        {
          code: "OTP_RATE_LIMITED",
          message: "Bạn đã yêu cầu quá nhiều mã xác minh. Vui lòng thử lại sau.",
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // Enforce phone lock before calling Clerk: once bound, user cannot self-change or add a second number.
    const preExisting = await this.phoneBindingModel.findOne({ userId, status: "active" }).lean<any>();
    if (preExisting) {
      if (hashCandidates.includes(preExisting.phoneHash)) {
        return {
          bound: true,
          alreadyBound: true,
          phoneMasked: preExisting.phoneMasked,
          phoneVerifiedAt: preExisting.phoneVerifiedAt,
          message: "Xác minh số điện thoại thành công!",
        };
      }
      throw new ConflictException({
        code: "PHONE_LOCKED",
        message: "Để thay đổi số điện thoại đã xác minh, vui lòng liên hệ quản trị viên.",
      });
    }

    // Verify ownership directly against Clerk Backend API (never trust client phoneVerified!)
    const clerk = await this.fetchClerkSnapshot(userId);
    if (!clerk.active) {
      throw new ForbiddenException({ code: "ACCOUNT_INACTIVE", message: "Tài khoản hiện không hoạt động." });
    }
    const verifiedClerkPhones = normalizedClerkVerifiedPhones(clerk);
    const matched = verifiedClerkPhones.find(item => item.e164 === e164);
    if (!matched) {
      await this.recordPhoneOtpFailure(userId, e164, rawClientIp);
      throw new BadRequestException({
        code: "PHONE_NOT_VERIFIED",
        message: "Mã xác minh không hợp lệ hoặc đã hết hạn.",
      });
    }

    const phoneMasked = maskPhoneE164(e164);

    try {
      const created = await this.transactions.run(async session => {
        const currentUserBinding = await this.phoneBindingModel
          .findOne({ userId, status: "active" })
          .session(session)
          .lean<any>();
        if (currentUserBinding) {
          if (hashCandidates.includes(currentUserBinding.phoneHash)) {
            return { doc: currentUserBinding, alreadyBound: true };
          }
          throw new ConflictException({
            code: "PHONE_LOCKED",
            message: "Để thay đổi số điện thoại đã xác minh, vui lòng liên hệ quản trị viên.",
          });
        }

        // Check uniqueness across current + rotated phone hashes
        const duplicatePhone = await this.phoneBindingModel
          .findOne({ phoneHash: { $in: hashCandidates }, status: "active" })
          .session(session)
          .lean<any>();
        if (duplicatePhone) {
          throw new ConflictException({
            code: "PHONE_CANNOT_LINK",
            message: "Số điện thoại này không thể liên kết. Vui lòng kiểm tra lại hoặc liên hệ quản trị viên.",
          });
        }

        const docs = await this.phoneBindingModel.create(
          [
            {
              userId,
              phoneHash,
              phoneMasked,
              phoneVerifiedAt: now,
              verificationProvider: "clerk",
              verificationProviderId: matched.id,
              status: "active",
              revision: 1,
            },
          ],
          { session },
        );
        return { doc: docs[0], alreadyBound: false };
      });

      // Clear failed-attempt counter on successful bind
      await this.rateLimitModel.updateMany(
        { key: { $in: [`user:${userId}`, `phone:${phoneHash}`] } },
        { $set: { failedAttempts: 0, lockedUntil: null } },
      );

      return {
        bound: true,
        alreadyBound: created.alreadyBound,
        phoneMasked: created.doc.phoneMasked,
        phoneVerifiedAt: created.doc.phoneVerifiedAt,
        message: "Xác minh số điện thoại thành công!",
      };
    } catch (err: any) {
      if (err?.code === 11000) {
        const existingUser = await this.phoneBindingModel.findOne({ userId, status: "active" }).lean<any>();
        if (existingUser) {
          if (hashCandidates.includes(existingUser.phoneHash)) {
            return {
              bound: true,
              alreadyBound: true,
              phoneMasked: existingUser.phoneMasked,
              phoneVerifiedAt: existingUser.phoneVerifiedAt,
              message: "Xác minh số điện thoại thành công!",
            };
          }
          throw new ConflictException({
            code: "PHONE_LOCKED",
            message: "Để thay đổi số điện thoại đã xác minh, vui lòng liên hệ quản trị viên.",
          });
        }
        throw new ConflictException({
          code: "PHONE_CANNOT_LINK",
          message: "Số điện thoại này không thể liên kết. Vui lòng kiểm tra lại hoặc liên hệ quản trị viên.",
        });
      }
      throw err;
    }
  }

  /**
   * Called inside user.deleted webhook transaction: releases active phone binding so the phone is no longer
   * actively attached to a deleted account, while preserving the binding history and NEVER deleting
   * promotion_redemptions (anti-abuse persistence across account deletion & re-registration).
   */
  async releasePhoneBindingOnAccountDeletion(userId: string, session?: ClientSession) {
    const now = new Date();
    await this.phoneBindingModel.updateMany(
      { userId, status: "active" },
      {
        $set: {
          status: "released",
          releasedAt: now,
          releasedReason: "account_deleted",
          releasedBy: "system:user_deleted",
        },
        $inc: { revision: 1 },
      },
      { session },
    );
  }

  // ────────────────────────── VERIFICATION & WELCOME OFFER ELIGIBILITY ──────────────────────────

  private async hasSevereConfirmedAbuse(userId: string, now: Date, session?: ClientSession): Promise<boolean> {
    const [activeRestriction, severeCase] = await Promise.all([
      this.db.collection("user_restrictions").findOne(
        {
          userId,
          status: "active",
          $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
        },
        { session },
      ),
      this.db.collection("abuse_cases").findOne(
        {
          userId,
          severity: "high",
          status: { $in: ["open", "acknowledged"] },
        },
        { session },
      ),
    ]);
    return Boolean(activeRestriction || severeCase);
  }

  async evaluateAccountAndEligibility(
    userId: string,
    targetPlanId?: PaidPlanId,
    now: Date = new Date(),
    session?: ClientSession,
  ): Promise<{
    userRole: AccountRole;
    subscription: EffectiveSubscriptionState;
    verification: AccountVerificationState;
    welcomeOffer: WelcomeOfferEligibility;
    activeBinding: any | null;
  }> {
    const user = await this.usersRepository.findOrCreateFromClerk(userId, session);
    const userRole: AccountRole = user.role === "teacher" ? "teacher" : "student";
    const [clerk, activeBinding, subscription, accountRedemption, severeAbuse] = await Promise.all([
      this.fetchClerkSnapshot(userId),
      this.phoneBindingModel.findOne({ userId, status: "active" }).session(session ?? null).lean<any>(),
      this.getEffectiveSubscription(userId, now, session),
      this.redemptionModel
        .findOne({ promotionId: WELCOME_OFFER_PROMOTION_ID, userId })
        .session(session ?? null)
        .lean<any>(),
      this.hasSevereConfirmedAbuse(userId, now, session),
    ]);

    const effectiveName = (user.displayName?.trim() || clerk.fullName?.trim() || "").trim();
    const nameCheck = validateFullName(effectiveName);
    const verifiedClerkPhones = normalizedClerkVerifiedPhones(clerk);

    let phoneMismatch = false;
    let matchedPhoneHashes: string[] = [];
    if (activeBinding) {
      matchedPhoneHashes = [activeBinding.phoneHash];
      // Verify Clerk's current verified phone state matches the official KaZhen binding
      const clerkMatchesOfficial = verifiedClerkPhones.some(item =>
        computePhoneHashCandidates(item.e164).includes(activeBinding.phoneHash),
      );
      if (!clerkMatchesOfficial || verifiedClerkPhones.length > 1) {
        phoneMismatch = true;
      }
      // Include current rotated hashes for any verified phone matching the binding
      for (const item of verifiedClerkPhones) {
        const candidates = computePhoneHashCandidates(item.e164);
        if (candidates.includes(activeBinding.phoneHash)) {
          matchedPhoneHashes = [...new Set([...matchedPhoneHashes, ...candidates])];
        }
      }
    }

    const phoneRedemption =
      matchedPhoneHashes.length > 0
        ? await this.redemptionModel
            .findOne({
              promotionId: WELCOME_OFFER_PROMOTION_ID,
              phoneHash: { $in: matchedPhoneHashes },
            })
            .session(session ?? null)
            .lean<any>()
        : null;

    const activeAccount = user.status === "active" && clerk.active;
    const verification: AccountVerificationState = {
      fullName: nameCheck.normalized || effectiveName,
      fullNameValid: nameCheck.valid,
      emailMasked: maskEmail(clerk.email),
      emailVerified: Boolean(clerk.email && clerk.emailVerified),
      phoneBound: Boolean(activeBinding),
      phoneMasked: activeBinding?.phoneMasked ?? null,
      phoneVerifiedAt: activeBinding?.phoneVerifiedAt ?? null,
      phoneLocked: Boolean(activeBinding),
      phoneMismatch,
      clerkVerifiedPhoneCount: verifiedClerkPhones.length,
      activeAccount,
      supportContactEmail: SUPPORT_CONTACT_EMAIL,
    };

    const rolePlanId: PaidPlanId = userRole === "teacher" ? "teacher_pro" : "student_plus";
    const checkedPlanId = targetPlanId ?? rolePlanId;
    const roleMatchesPlan = PLAN_CATALOG[checkedPlanId].allowedRoles.includes(userRole);

    const usedByAccount = Boolean(accountRedemption);
    const usedByPhone = Boolean(phoneRedemption);
    const alreadyUsed = usedByAccount || usedByPhone || subscription.hasEverHadPaidPlan;

    const reasons: string[] = [];
    if (!activeAccount) reasons.push("ACCOUNT_INACTIVE");
    if (!roleMatchesPlan) reasons.push("ROLE_PLAN_MISMATCH");
    if (!verification.fullNameValid) reasons.push("INVALID_FULL_NAME");
    if (!verification.emailVerified) reasons.push("EMAIL_NOT_VERIFIED");
    if (!verification.phoneBound) reasons.push("PHONE_NOT_VERIFIED");
    if (verification.phoneMismatch) reasons.push("PHONE_MISMATCH");
    if (alreadyUsed) reasons.push("WELCOME_OFFER_ALREADY_USED");
    if (severeAbuse) reasons.push("ABUSE_RESTRICTED");

    const eligible = reasons.length === 0;

    let message = "";
    if (eligible) {
      message = "Tài khoản đủ điều kiện nhận ưu đãi chào mừng.";
    } else if (reasons.includes("WELCOME_OFFER_ALREADY_USED")) {
      message = "Bạn đã sử dụng ưu đãi chào mừng trước đó.";
    } else if (reasons.includes("PHONE_MISMATCH")) {
      message =
        "Số điện thoại đã được xác minh và liên kết với tài khoản của bạn. Nếu cần thay đổi, vui lòng liên hệ quản trị viên để được hỗ trợ.";
    } else if (reasons.includes("INVALID_FULL_NAME")) {
      message = "Vui lòng cập nhật họ và tên hợp lệ trong hồ sơ.";
    } else if (reasons.includes("PHONE_NOT_VERIFIED")) {
      message = "Bạn cần xác minh số điện thoại để nhận ưu đãi.";
    } else if (reasons.includes("EMAIL_NOT_VERIFIED")) {
      message = "Bạn cần xác minh địa chỉ email để nhận ưu đãi.";
    } else if (reasons.includes("ROLE_PLAN_MISMATCH")) {
      message = "Vai trò tài khoản hiện tại không phù hợp với gói đăng ký này.";
    } else {
      message = "Tài khoản hiện chưa đủ điều kiện nhận ưu đãi chào mừng.";
    }

    return {
      userRole,
      subscription,
      verification,
      welcomeOffer: {
        eligible,
        alreadyUsed,
        usedByAccount,
        usedByPhone,
        eligiblePlanId: roleMatchesPlan ? checkedPlanId : rolePlanId,
        reasons,
        message,
      },
      activeBinding,
    };
  }

  async getBillingSummary(userId: string) {
    const evalResult = await this.evaluateAccountAndEligibility(userId);
    const rolePlanId: PaidPlanId = evalResult.userRole === "teacher" ? "teacher_pro" : "student_plus";

    const buildQuotesForPlan = (planId: PaidPlanId) => {
      const eligibleForThisPlan =
        evalResult.welcomeOffer.eligible && PLAN_CATALOG[planId].allowedRoles.includes(evalResult.userRole);
      return {
        MONTHLY: calculatePlanQuote({
          planId,
          billingInterval: "MONTHLY",
          welcomeOfferEligible: eligibleForThisPlan,
        }),
        YEARLY: calculatePlanQuote({
          planId,
          billingInterval: "YEARLY",
          welcomeOfferEligible: eligibleForThisPlan,
        }),
      };
    };

    return {
      role: evalResult.userRole,
      eligiblePlanId: rolePlanId,
      paymentGatewayReady: false,
      subscription: evalResult.subscription,
      verification: evalResult.verification,
      welcomeOffer: evalResult.welcomeOffer,
      quotes: {
        student_plus: buildQuotesForPlan("student_plus"),
        teacher_pro: buildQuotesForPlan("teacher_pro"),
      },
      classroomEntitlement: evalResult.subscription.classroomLimits,
    };
  }

  /**
   * Calculates a server-authoritative price quote for a specific plan and billing interval.
   * Never marks Welcome Offer as REDEEMED and never activates Premium.
   */
  async quotePlan(userId: string, planId: PaidPlanId, billingInterval: BillingInterval) {
    const evalResult = await this.evaluateAccountAndEligibility(userId, planId);
    if (!PLAN_CATALOG[planId].allowedRoles.includes(evalResult.userRole)) {
      throw new ForbiddenException({
        code: "ROLE_PLAN_MISMATCH",
        message:
          planId === "teacher_pro"
            ? "Gói Teacher Pro chỉ áp dụng cho tài khoản Giảng viên."
            : "Gói Student Plus chỉ áp dụng cho tài khoản Học viên.",
      });
    }

    const quote: PlanQuote = calculatePlanQuote({
      planId,
      billingInterval,
      welcomeOfferEligible: evalResult.welcomeOffer.eligible,
    });

    return {
      quote,
      welcomeOffer: evalResult.welcomeOffer,
      paymentGatewayReady: false,
    };
  }

  // ────────────────────────── INTERNAL ATOMIC SUBSCRIPTION ACTIVATION ──────────────────────────
  // NOT exposed via any public endpoint. Ready for future Payment Gateway webhook & tested directly.

  async activateSubscriptionInternal(input: ActivateSubscriptionInput) {
    const now = input.now ?? new Date();
    const activationKey = input.activationKey.trim();
    if (!activationKey || activationKey.length > 128) {
      throw new BadRequestException({ code: "INVALID_ACTIVATION_KEY", message: "Invalid activation key." });
    }

    const runWork = async (session: ClientSession) => {
      // 1. Idempotency check: safe replay without duplicating Subscription, Redemption, or Credits
      const existingByKey = await this.subscriptionModel
        .findOne({ activationKey })
        .session(session)
        .lean<any>();
      if (existingByKey) {
        return {
          subscription: existingByKey,
          idempotentReplay: true,
          welcomeOfferRedeemed: Boolean(existingByKey.welcomeOfferApplied),
        };
      }

      // 2. Verify user & role match
      const user = await this.usersRepository.findByClerkId(input.userId, session);
      if (!user || user.status !== "active") {
        throw new ForbiddenException({ code: "ACCOUNT_INACTIVE", message: "Tài khoản không hoạt động." });
      }
      const userRole: AccountRole = user.role === "teacher" ? "teacher" : "student";
      if (!PLAN_CATALOG[input.planId].allowedRoles.includes(userRole)) {
        throw new ForbiddenException({
          code: "ROLE_PLAN_MISMATCH",
          message: "Vai trò tài khoản không phù hợp với gói đăng ký.",
        });
      }

      // 3. Protect existing active subscription: never shorten active Premium or silently convert interval
      const activeSub = await this.subscriptionModel
        .findOne({ userId: input.userId, status: "active" })
        .session(session)
        .lean<any>();
      if (activeSub) {
        if (new Date(activeSub.expiresAt) > now) {
          throw new ConflictException({
            code: "ACTIVE_SUBSCRIPTION_EXISTS",
            message: "Tài khoản đang có gói Premium còn hiệu lực.",
          });
        }
        // Mark expired before creating new active subscription so partial unique index remains satisfied
        await this.subscriptionModel.updateOne(
          { _id: activeSub._id, status: "active" },
          { $set: { status: "expired" }, $inc: { revision: 1 } },
          { session },
        );
      }

      // 4. Evaluate Welcome Offer eligibility strictly server-side inside transaction
      let welcomeOfferApplied = false;
      let bindingPhoneHash: string | null = null;
      if (input.applyWelcomeOffer) {
        const evalResult = await this.evaluateAccountAndEligibility(input.userId, input.planId, now, session);
        if (!evalResult.welcomeOffer.eligible || !evalResult.activeBinding) {
          throw new ConflictException({
            code: "WELCOME_OFFER_INELIGIBLE",
            message: evalResult.welcomeOffer.message,
            reasons: evalResult.welcomeOffer.reasons,
          });
        }
        welcomeOfferApplied = true;
        bindingPhoneHash = evalResult.activeBinding.phoneHash;
      }

      // 5. Server-side integer VND pricing
      const quote = calculatePlanQuote({
        planId: input.planId,
        billingInterval: input.billingInterval,
        welcomeOfferEligible: welcomeOfferApplied,
      });

      // 6. Persist Welcome Offer redemption BEFORE activating subscription (protected by unique indexes)
      if (welcomeOfferApplied && bindingPhoneHash) {
        const retentionUntil = new Date(now.getTime() + resolveRetentionDays() * DAY_MS);
        await this.redemptionModel.create(
          [
            {
              promotionId: WELCOME_OFFER_PROMOTION_ID,
              userId: input.userId,
              phoneHash: bindingPhoneHash,
              planId: input.planId,
              billingInterval: input.billingInterval,
              currency: BILLING_CURRENCY,
              originalPriceVnd: quote.originalPriceVnd,
              discountAmountVnd: quote.discountAmountVnd,
              finalPriceVnd: quote.finalPriceVnd,
              status: "redeemed",
              activationKey,
              redeemedAt: now,
              retentionUntil,
            },
          ],
          { session },
        );
      }

      // 7. Create Subscription record
      const window = calculateSubscriptionWindow(now, input.billingInterval, now);
      const [created] = await this.subscriptionModel.create(
        [
          {
            userId: input.userId,
            planId: input.planId,
            billingInterval: input.billingInterval,
            status: "active",
            startedAt: window.startedAt,
            expiresAt: window.expiresAt,
            currentPeriodStart: window.currentPeriodStart,
            currentPeriodEnd: window.currentPeriodEnd,
            currency: BILLING_CURRENCY,
            originalPriceVnd: quote.originalPriceVnd,
            discountAmountVnd: quote.discountAmountVnd,
            finalPriceVnd: quote.finalPriceVnd,
            welcomeOfferApplied,
            source: input.source,
            activationKey,
            revision: 1,
          },
        ],
        { session },
      );

      // 8. Synchronize ai_chat_accounts entitlement WITHOUT resetting current-month paidUsed
      //    and WITHOUT granting 12 months of credits at once (monthly metering remains unchanged!).
      await this.db.collection("ai_chat_accounts").updateOne(
        { _id: input.userId as any },
        {
          $set: {
            plan: input.planId,
            planUntil: window.expiresAt,
            billingInterval: input.billingInterval,
            planStartedAt: window.startedAt,
          },
        },
        { upsert: true, session },
      );

      return {
        subscription: created.toObject ? created.toObject() : created,
        idempotentReplay: false,
        welcomeOfferRedeemed: welcomeOfferApplied,
      };
    };

    try {
      return await this.transactions.run(runWork);
    } catch (err: any) {
      if (err?.code === 11000) {
        const replay = await this.subscriptionModel.findOne({ activationKey }).lean<any>();
        if (replay) {
          return {
            subscription: replay,
            idempotentReplay: true,
            welcomeOfferRedeemed: Boolean(replay.welcomeOfferApplied),
          };
        }
        throw new ConflictException({
          code: "SUBSCRIPTION_ACTIVATION_CONFLICT",
          message: "Không thể kích hoạt ưu đãi hoặc gói đăng ký do xung đột dữ liệu.",
        });
      }
      throw err;
    }
  }

  // ────────────────────────── ADMIN SUPPORT METHODS ──────────────────────────

  async adminGetUserBilling(userId: string) {
    const user = await this.usersRepository.findByClerkId(userId);
    if (!user) throw new NotFoundException();

    const [bindings, redemptions, subscriptions, effective] = await Promise.all([
      this.phoneBindingModel.find({ userId }).sort({ createdAt: -1 }).limit(10).lean<any[]>(),
      this.redemptionModel.find({ userId }).sort({ redeemedAt: -1 }).limit(10).lean<any[]>(),
      this.subscriptionModel.find({ userId }).sort({ startedAt: -1 }).limit(10).lean<any[]>(),
      this.getEffectiveSubscription(userId),
    ]);

    let clerkMismatch: boolean | null = null;
    const activeBinding = bindings.find(b => b.status === "active");
    if (activeBinding) {
      try {
        const clerk = await this.fetchClerkSnapshot(userId);
        const phones = normalizedClerkVerifiedPhones(clerk);
        clerkMismatch = !phones.some(item => computePhoneHashCandidates(item.e164).includes(activeBinding.phoneHash));
      } catch {
        clerkMismatch = null;
      }
    }

    return {
      userId,
      role: user.role,
      effectiveSubscription: effective,
      phoneBindings: bindings.map(b => ({
        id: String(b._id),
        phoneMasked: b.phoneMasked,
        phoneHashPrefix: String(b.phoneHash).slice(0, 12),
        status: b.status,
        phoneVerifiedAt: b.phoneVerifiedAt,
        releasedAt: b.releasedAt ?? null,
        releasedReason: b.releasedReason ?? null,
        releasedBy: b.releasedBy ?? null,
      })),
      clerkPhoneMismatch: clerkMismatch,
      promotionRedemptions: redemptions.map(r => ({
        id: String(r._id),
        promotionId: r.promotionId,
        planId: r.planId,
        billingInterval: r.billingInterval,
        originalPriceVnd: r.originalPriceVnd,
        discountAmountVnd: r.discountAmountVnd,
        finalPriceVnd: r.finalPriceVnd,
        status: r.status,
        redeemedAt: r.redeemedAt,
        retentionUntil: r.retentionUntil,
      })),
      subscriptions: subscriptions.map(s => ({
        id: String(s._id),
        planId: s.planId,
        billingInterval: s.billingInterval,
        status: s.status,
        startedAt: s.startedAt,
        expiresAt: s.expiresAt,
        finalPriceVnd: s.finalPriceVnd,
        welcomeOfferApplied: s.welcomeOfferApplied,
        source: s.source,
      })),
    };
  }

  /**
   * Admin-only phone change support (lost SIM, duplicate phone, or mismatch recovery).
   * Never resets promotion_redemptions and never logs raw phone numbers or OTP codes.
   */
  async adminManageUserPhoneInSession(params: {
    userId: string;
    actorId: string;
    action: "release" | "rebind";
    newPhoneNumber?: string;
    reason: string;
    session: ClientSession;
  }): Promise<{ result: Record<string, unknown>; changes: Record<string, unknown> }> {
    const { userId, actorId, action, newPhoneNumber, reason, session } = params;
    const user = await this.usersRepository.findByClerkId(userId, session);
    if (!user) throw new NotFoundException();
    const now = new Date();

    const activeBinding = await this.phoneBindingModel
      .findOne({ userId, status: "active" })
      .session(session)
      .lean<any>();

    if (action === "release") {
      if (!activeBinding) {
        return {
          result: { userId, action: "release", released: false, welcomeOfferHistoryPreserved: true },
          changes: { action: "release", released: false },
        };
      }
      await this.phoneBindingModel.updateOne(
        { _id: activeBinding._id, status: "active" },
        {
          $set: {
            status: "released",
            releasedAt: now,
            releasedReason: reason.slice(0, 200),
            releasedBy: actorId,
          },
          $inc: { revision: 1 },
        },
        { session },
      );
      return {
        result: {
          userId,
          action: "release",
          released: true,
          previousPhoneMasked: activeBinding.phoneMasked,
          welcomeOfferHistoryPreserved: true,
        },
        changes: {
          action: "release",
          released: true,
          previousPhoneHashPrefix: String(activeBinding.phoneHash).slice(0, 12),
          welcomeOfferHistoryPreserved: true,
        },
      };
    }

    // action === "rebind": requires the new phone to be OTP-verified in Clerk first!
    const e164 = normalizePhoneToE164(newPhoneNumber);
    if (!e164) {
      throw new BadRequestException({ code: "INVALID_PHONE_NUMBER", message: "Invalid new phone number." });
    }
    const clerk = await this.fetchClerkSnapshot(userId);
    const verifiedClerkPhones = normalizedClerkVerifiedPhones(clerk);
    const matched = verifiedClerkPhones.find(item => item.e164 === e164);
    if (!matched) {
      throw new BadRequestException({
        code: "PHONE_NOT_VERIFIED",
        message: "New phone number must be OTP-verified in Clerk before rebinding.",
      });
    }

    const newPhoneHash = hashPhoneE164(e164);
    const newHashCandidates = computePhoneHashCandidates(e164);
    const conflictingOther = await this.phoneBindingModel
      .findOne({ phoneHash: { $in: newHashCandidates }, status: "active", userId: { $ne: userId } })
      .session(session)
      .lean<any>();
    if (conflictingOther) {
      throw new ConflictException({
        code: "PHONE_ALREADY_BOUND",
        message: "Target phone number is currently bound to another active account.",
      });
    }

    if (activeBinding) {
      await this.phoneBindingModel.updateOne(
        { _id: activeBinding._id, status: "active" },
        {
          $set: {
            status: "replaced",
            releasedAt: now,
            releasedReason: reason.slice(0, 200),
            releasedBy: actorId,
          },
          $inc: { revision: 1 },
        },
        { session },
      );
    }

    const phoneMasked = maskPhoneE164(e164);
    await this.phoneBindingModel.create(
      [
        {
          userId,
          phoneHash: newPhoneHash,
          phoneMasked,
          phoneVerifiedAt: now,
          verificationProvider: "clerk",
          verificationProviderId: matched.id,
          status: "active",
          revision: 1,
        },
      ],
      { session },
    );

    return {
      result: {
        userId,
        action: "rebind",
        phoneMasked,
        welcomeOfferHistoryPreserved: true,
      },
      changes: {
        action: "rebind",
        previousPhoneHashPrefix: activeBinding ? String(activeBinding.phoneHash).slice(0, 12) : null,
        newPhoneHashPrefix: newPhoneHash.slice(0, 12),
        welcomeOfferHistoryPreserved: true,
      },
    };
  }
}
