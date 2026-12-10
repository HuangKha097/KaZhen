import { createHash, randomUUID } from "node:crypto";
import { pdfLimitsForPlan } from "./plan-catalog.js";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from "@nestjs/common";
import { InjectConnection, InjectModel } from "@nestjs/mongoose";
import { Types, type ClientSession, type Connection, type Model } from "mongoose";
import { chatPlanCatalog } from "../chat/chat-store.js";
import { pageResult, paginationWindow } from "../contract/pagination.js";
import { TransactionService } from "../database/transaction.service.js";
import { NotificationService } from "../notifications/notification.service.js";
import { UsersRepository } from "../users/users.repository.js";
import {
  BILLING_CURRENCY,
  PLAN_CATALOG,
  WELCOME_OFFER_PROMOTION_ID,
  addMonthsClampedUtc,
  calculatePlanQuote,
  calculateSubscriptionWindow,
  classroomLimitsForPlan,
  type AccountRole,
  type BillingInterval,
  type ClassroomEntitlementLimits,
  type PaidPlanId,
  type PlanId,
} from "./plan-catalog.js";
import {
  buildSepayVietQrUrl,
  extractPaymentCodeFromPayload,
  generatePaymentCode,
  isSepayConnectionTestPayload,
  maskBankAccount,
  resolveSepayConfig,
  validateSepayWebhookPayload,
  verifySepayWebhookHmac,
  type SepayConfig,
} from "./sepay.utils.js";
import { validateFullName } from "./verification.utils.js";
import { currentPeriod, periodForOrder } from "./refund-policy.js";

export const SUPPORT_CONTACT_EMAIL = "quachhoangkha097@gmail.com";

const DAY_MS = 24 * 60 * 60_000;

export interface EffectiveSubscriptionState {
  planId: PlanId | "paid";
  planName: string;
  paid: boolean;
  adminPromotion?: true;
  billingInterval: BillingInterval | null;
  status: "active" | "expired" | "free";
  startedAt: Date | null;
  expiresAt: Date | null;
  currentPeriodStart: Date | null;
  currentPeriodEnd: Date | null;
  hasEverHadPaidPlan: boolean;
  classroomLimits: ClassroomEntitlementLimits;
}

export interface ActivateSubscriptionInput {
  userId: string;
  planId: PaidPlanId;
  billingInterval: BillingInterval;
  activationKey: string;
  source: "admin_grant" | "payment" | "migration" | "test";
  allowSamePlanRenewal?: boolean;
  paymentOrderId?: string | null;
  expectedFinalPriceVnd?: number;
  now?: Date;
}

@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);
  private readonly db;
  private customSepayConfig?: () => SepayConfig;

  constructor(
    @InjectConnection() connection: Connection,
    @InjectModel("Subscription") private readonly subscriptionModel: Model<any>,
    @InjectModel("UserPhoneBinding") private readonly phoneBindingModel: Model<any>,
    @InjectModel("PromotionRedemption") private readonly redemptionModel: Model<any>,
    private readonly usersRepository: UsersRepository,
    private readonly transactions: TransactionService,
    @Optional() @InjectModel("PaymentOrder") private readonly orderModel?: Model<any>,
    @Optional() @InjectModel("PaymentTransaction") private readonly txModel?: Model<any>,
    @Optional() private readonly notifications?: NotificationService,
  ) {
    this.db = connection.getClient().db(connection.name);
  }

  setSepayConfigForTesting(fn?: () => SepayConfig) {
    this.customSepayConfig = fn;
  }

  getSepayConfig(): SepayConfig {
    if (this.customSepayConfig) return this.customSepayConfig();
    return resolveSepayConfig(process.env);
  }

  // ────────────────────────── PLAN CATALOG & QUOTES ──────────────────────────

  getPublicPlanCatalog() {
    const aiCatalog = chatPlanCatalog();
    const sepay = this.getSepayConfig();
    return {
      currency: BILLING_CURRENCY,
      promotionId: WELCOME_OFFER_PROMOTION_ID,
      paymentGatewayReady: sepay.ready,
      paymentEnvironment: sepay.environment,
      supportContactEmail: SUPPORT_CONTACT_EMAIL,
      trial: aiCatalog.trial,
      plans: {
        free: {
          ...PLAN_CATALOG.free,
          pdfLimits: pdfLimitsForPlan("free"),
          aiTutorMonthlyLimit: 0,
          aiTutorTrialCredits: aiCatalog.trial,
        },
        student_plus: {
          ...PLAN_CATALOG.student_plus,
          aiTutorMonthlyLimit: aiCatalog.student_plus.limit,
        },
        teacher_pro: {
          ...PLAN_CATALOG.teacher_pro,
          pdfLimits: pdfLimitsForPlan("teacher_pro"),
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
    const activeSub = await this.subscriptionModel
        .findOne({ userId, status: "active" })
        .sort({ expiresAt: -1 })
        .session(session ?? null)
        .lean<any>();
    const anySub = await this.subscriptionModel
        .exists({ userId })
        .session(session ?? null);
    const aiAccount = await this.db.collection<any>("ai_chat_accounts").findOne({ _id: userId }, { session });

    const legacyHasPaidHistory = Boolean(
      aiAccount?.plan ||
        (Array.isArray(aiAccount?.adjustments) &&
          aiAccount.adjustments.some((entry: any) => entry?.plan && entry.plan !== "free")),
    );
    const hasEverHadPaidPlan = Boolean(anySub || legacyHasPaidHistory);

    // 1. Check active subscription document
    const periodAllowed = !activeSub?.entitlementPeriods || !!currentPeriod(activeSub.entitlementPeriods, now);
    if (activeSub && activeSub.expiresAt instanceof Date && activeSub.expiresAt > now && periodAllowed) {
      const planId = activeSub.planId as PaidPlanId;
      const billingInterval = activeSub.billingInterval as BillingInterval;
      const window = calculateSubscriptionWindow(new Date(activeSub.startedAt), billingInterval, now);
      const adminPromotion = Boolean(activeSub.adminGrantedBy);
      return {
        planId,
        planName: PLAN_CATALOG[planId].name,
        paid: !adminPromotion,
        ...(adminPromotion ? { adminPromotion: true as const } : {}),
        billingInterval: adminPromotion ? null : billingInterval,
        status: "active",
        startedAt: new Date(activeSub.startedAt),
        expiresAt: new Date(activeSub.expiresAt),
        currentPeriodStart: window.currentPeriodStart,
        currentPeriodEnd: adminPromotion ? activeSub.expiresAt : window.currentPeriodEnd,
        hasEverHadPaidPlan: true,
        classroomLimits: classroomLimitsForPlan(planId),
      };
    }

    // 2. Fallback to existing legacy ai_chat_accounts active plan (preserves existing Premium users!)
    if (aiAccount?.plan && aiAccount?.planUntil instanceof Date && aiAccount.planUntil > now &&
      (!aiAccount.paidWindows || !!currentPeriod(aiAccount.paidWindows, now))) {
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

  async getBillingSummary(userId: string) {
    const user = await this.usersRepository.findOrCreateFromClerk(userId);
    const role: AccountRole = user.role === "teacher" ? "teacher" : "student";
    const subscription = await this.getEffectiveSubscription(userId);
    const quotesFor = (planId: PaidPlanId) => ({
      MONTHLY: calculatePlanQuote({ planId, billingInterval: "MONTHLY", welcomeOfferEligible: false }),
      YEARLY: calculatePlanQuote({ planId, billingInterval: "YEARLY", welcomeOfferEligible: false }),
    });
    return {
      role,
      eligiblePlanId: role === "teacher" ? "teacher_pro" : "student_plus",
      paymentGatewayReady: this.getSepayConfig().ready,
      paymentEnvironment: this.getSepayConfig().environment,
      subscription,
      quotes: { student_plus: quotesFor("student_plus"), teacher_pro: quotesFor("teacher_pro") },
      classroomEntitlement: subscription.classroomLimits,
    };
  }

  async quotePlan(userId: string, planId: PaidPlanId, billingInterval: BillingInterval) {
    const user = await this.usersRepository.findOrCreateFromClerk(userId);
    if (!user || user.status !== "active") throw new ForbiddenException({ code: "ACCOUNT_INACTIVE" });
    if (!PLAN_CATALOG[planId].allowedRoles.includes(user.role as AccountRole)) {
      throw new ForbiddenException({ code: "ROLE_PLAN_MISMATCH" });
    }
    return {
      quote: calculatePlanQuote({ planId, billingInterval, welcomeOfferEligible: false }),
      paymentGatewayReady: this.getSepayConfig().ready,
    };
  }

  // ────────────────────────── INTERNAL ATOMIC SUBSCRIPTION ACTIVATION ──────────────────────────
  // NOT exposed via any public endpoint. Invoked inside payment webhook / reconciliation transactions.

  private async activateSubscriptionInSession(input: ActivateSubscriptionInput, session: ClientSession) {
    const now = input.now ?? new Date();
    const activationKey = input.activationKey.trim();
    if (!activationKey || activationKey.length > 128) {
      throw new BadRequestException({ code: "INVALID_ACTIVATION_KEY", message: "Invalid activation key." });
    }

    // 1. Idempotency check (both initial activationKey and renewalHistory.activationKey)
    const existingByKey = await this.subscriptionModel
      .findOne({
        $or: [{ activationKey }, { "renewalHistory.activationKey": activationKey }],
      })
      .session(session)
      .lean<any>();
    if (existingByKey) {
      return {
        subscription: existingByKey,
        idempotentReplay: true,
        renewed: existingByKey.activationKey !== activationKey,
        welcomeOfferRedeemed: Boolean(existingByKey.welcomeOfferApplied),
      };
    }

    // Financial orders keep their original price even after catalog changes.
    const orderSnapshot = input.paymentOrderId
      ? await this.orderModel!.findOne({ _id: input.paymentOrderId, userId: input.userId, planId: input.planId, billingInterval: input.billingInterval }).session(session).lean<any>()
      : null;
    if (input.paymentOrderId && !orderSnapshot) throw new ConflictException({ code: "PAYMENT_ORDER_NOT_FOUND" });
    const priceSnapshot = orderSnapshot ? {
      originalPriceVnd: Number(orderSnapshot.originalAmountVnd),
      discountAmountVnd: Number(orderSnapshot.discountAmountVnd),
      finalPriceVnd: Number(orderSnapshot.finalAmountVnd),
    } : undefined;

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

    // 3. Check existing active subscription:
    //    - If expired: mark expired before creating fresh subscription.
    //    - If active and allowSamePlanRenewal=true with same planId: extend calendar period from current expiresAt!
    //    - Otherwise: reject without shortening or overwriting active Premium.
    const activeSub = await this.subscriptionModel
      .findOne({ userId: input.userId, status: "active" })
      .session(session)
      .lean<any>();

    const convertingPromotion = activeSub?.adminGrantedBy && orderSnapshot && activeSub.expiresAt > now;
    if (convertingPromotion && activeSub.planId !== input.planId) {
      throw new ConflictException({ code: "ACTIVE_SUBSCRIPTION_EXISTS" });
    }
    const carriedUntil: Date | null = convertingPromotion ? activeSub.expiresAt : null;
    if (activeSub && !convertingPromotion) {
      const currentExpires = new Date(activeSub.expiresAt);
      if (currentExpires > now) {
        if (orderSnapshot?.welcomeOfferApplied) {
          throw new ConflictException({ code: "WELCOME_OFFER_INELIGIBLE", message: "Ưu đãi chào mừng đã được sử dụng." });
        }
        if (!input.allowSamePlanRenewal || activeSub.planId !== input.planId) {
          throw new ConflictException({
            code: "ACTIVE_SUBSCRIPTION_EXISTS",
            message: "Tài khoản đang có gói Premium còn hiệu lực.",
          });
        }

        // Manual renewal of same active plan: extend calendar months from currentExpires (never shortens!)
        const addedMonths = input.billingInterval === "YEARLY" ? 12 : 1;
        const newExpiresAt = addMonthsClampedUtc(currentExpires, addedMonths);
        const quote = priceSnapshot ?? calculatePlanQuote({
          planId: input.planId,
          billingInterval: input.billingInterval,
          welcomeOfferEligible: false,
        });
        if (input.expectedFinalPriceVnd !== undefined && quote.finalPriceVnd !== input.expectedFinalPriceVnd) {
          throw new ConflictException({
            code: "SUBSCRIPTION_PRICE_MISMATCH",
            message: "Số tiền gia hạn không khớp với bảng giá hiện hành.",
          });
        }

        const effectiveInterval: BillingInterval =
          activeSub.billingInterval === "YEARLY" || input.billingInterval === "YEARLY"
            ? "YEARLY"
            : "MONTHLY";

        const updated = await this.subscriptionModel
          .findOneAndUpdate(
            {
              _id: activeSub._id,
              status: "active",
              revision: activeSub.revision,
              "renewalHistory.activationKey": { $ne: activationKey },
            },
            {
              $set: {
                expiresAt: newExpiresAt,
                billingInterval: effectiveInterval,
              },
              $push: {
                ...(activeSub.entitlementPeriods ? { entitlementPeriods: periodForOrder(input.paymentOrderId ?? null, currentExpires, newExpiresAt, addedMonths, now) } : {}),
                renewalHistory: {
                  activationKey,
                  paymentOrderId: input.paymentOrderId ?? null,
                  billingInterval: input.billingInterval,
                  addedMonths,
                  previousExpiresAt: currentExpires,
                  newExpiresAt,
                  finalPriceVnd: quote.finalPriceVnd,
                  renewedAt: now,
                },
              },
              $inc: { revision: 1 },
            },
            { returnDocument: "after", session },
          )
          .lean<any>();

        if (!updated) {
          throw new ConflictException({
            code: "SUBSCRIPTION_ACTIVATION_CONFLICT",
            message: "Xung đột đồng thời khi gia hạn gói đăng ký.",
          });
        }

        // Sync ai_chat_accounts planUntil WITHOUT resetting paidUsed
        await this.db.collection("ai_chat_accounts").updateOne(
          { _id: input.userId as any },
          {
            $set: {
              plan: input.planId,
              planUntil: newExpiresAt,
              billingInterval: effectiveInterval,
              ...(updated.entitlementPeriods ? { paidWindows: updated.entitlementPeriods, billingSubscriptionId: String(updated._id) } : {}),
            },
          },
          { upsert: true, session },
        );

        return {
          subscription: updated,
          idempotentReplay: false,
          renewed: true,
          welcomeOfferRedeemed: false,
        };
      }

      // Active record is already past expiresAt -> transition to expired before creating new record
      await this.subscriptionModel.updateOne(
        { _id: activeSub._id, status: "active" },
        { $set: { status: "expired" }, $inc: { revision: 1 } },
        { session },
      );
    }

    // Also check legacy ai_chat_accounts active plan without a Subscription doc (preserve legacy remaining time!)
    const legacyAi = await this.db.collection<any>("ai_chat_accounts").findOne({ _id: input.userId as any }, { session });
    const legacyActiveUntil =
      !activeSub && legacyAi?.plan && legacyAi?.planUntil instanceof Date && legacyAi.planUntil > now
        ? (legacyAi.planUntil as Date)
        : null;
    if (legacyActiveUntil && !input.allowSamePlanRenewal) {
      throw new ConflictException({
        code: "ACTIVE_SUBSCRIPTION_EXISTS",
        message: "Tài khoản đang có gói Premium còn hiệu lực.",
      });
    }

    const welcomeOfferApplied = Boolean(orderSnapshot?.welcomeOfferApplied);
    if (welcomeOfferApplied) {
      const previouslyApplied = await this.subscriptionModel.exists({ userId: input.userId, welcomeOfferApplied: true }).session(session);
      const previouslyRedeemed = await this.redemptionModel.exists({ userId: input.userId, promotionId: WELCOME_OFFER_PROMOTION_ID }).session(session);
      if (previouslyApplied || previouslyRedeemed) throw new ConflictException({ code: "WELCOME_OFFER_INELIGIBLE" });
    }

    // 5. Server-side integer VND pricing
    const quote = priceSnapshot ?? calculatePlanQuote({
      planId: input.planId,
      billingInterval: input.billingInterval,
      welcomeOfferEligible: false,
    });
    if (input.expectedFinalPriceVnd !== undefined && quote.finalPriceVnd !== input.expectedFinalPriceVnd) {
      throw new ConflictException({
        code: "SUBSCRIPTION_PRICE_MISMATCH",
        message: "Số tiền ưu đãi hoặc gói đăng ký không còn khớp điều kiện tài khoản.",
      });
    }

    if (convertingPromotion) {
      const closed = await this.subscriptionModel.updateOne(
        { _id: activeSub._id, status: "active", revision: activeSub.revision },
        { $set: { status: "cancelled", supersededAt: now }, $inc: { revision: 1 } },
        { session },
      );
      if (closed.modifiedCount !== 1) throw new ConflictException({ code: "SUBSCRIPTION_ACTIVATION_CONFLICT" });
    }

    // 7. Create Subscription record (if extending a legacy ai_chat_account, anchor expiry from legacyActiveUntil)
    const baseWindow = calculateSubscriptionWindow(now, input.billingInterval, now);
    const anchor = carriedUntil ?? legacyActiveUntil;
    const finalExpiresAt = anchor
      ? addMonthsClampedUtc(anchor, input.billingInterval === "YEARLY" ? 12 : 1)
      : baseWindow.expiresAt;

    const [created] = await this.subscriptionModel.create(
      [
        {
          userId: input.userId,
          planId: input.planId,
          billingInterval: input.billingInterval,
          status: "active",
          startedAt: baseWindow.startedAt,
          expiresAt: finalExpiresAt,
          currentPeriodStart: baseWindow.currentPeriodStart,
          currentPeriodEnd: baseWindow.currentPeriodEnd,
          currency: BILLING_CURRENCY,
          originalPriceVnd: quote.originalPriceVnd,
          discountAmountVnd: quote.discountAmountVnd,
          finalPriceVnd: quote.finalPriceVnd,
          welcomeOfferApplied,
          source: input.source,
          activationKey,
          paymentOrderId: input.paymentOrderId ?? null,
          renewalHistory: [],
          entitlementPeriods: [
            ...(anchor && anchor > now ? [periodForOrder(null, now, anchor, 0, now)] : []),
            periodForOrder(input.paymentOrderId ?? null, anchor ?? now, finalExpiresAt, input.billingInterval === "YEARLY" ? 12 : 1, now),
          ],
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
          planUntil: finalExpiresAt,
          billingInterval: input.billingInterval,
          planStartedAt: baseWindow.startedAt,
          billingSubscriptionId: String(created._id),
          paidWindows: created.entitlementPeriods,
        },
      },
      { upsert: true, session },
    );

    return {
      subscription: created.toObject ? created.toObject() : created,
      idempotentReplay: false,
      renewed: Boolean(legacyActiveUntil),
      welcomeOfferRedeemed: welcomeOfferApplied,
    };
  }

  async activateSubscriptionInternal(input: ActivateSubscriptionInput) {
    const activationKey = input.activationKey.trim();
    if (!activationKey || activationKey.length > 128) {
      throw new BadRequestException({ code: "INVALID_ACTIVATION_KEY", message: "Invalid activation key." });
    }
    try {
      return await this.transactions.run(session => this.activateSubscriptionInSession(input, session));
    } catch (err: any) {
      if (err?.code === 11000) {
        const replay = await this.subscriptionModel
          .findOne({
            $or: [{ activationKey }, { "renewalHistory.activationKey": activationKey }],
          })
          .lean<any>();
        if (replay) {
          return {
            subscription: replay,
            idempotentReplay: true,
            renewed: replay.activationKey !== activationKey,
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

  async grantPromotionInSession(input: {
    userId: string; planId: PaidPlanId; durationDays: number; confirmRepeat?: boolean;
    actorId: string; reason: string; activationKey: string;
  }, session: ClientSession) {
    const { userId, planId, durationDays, actorId, reason, activationKey } = input;
    const user = await this.usersRepository.findByClerkId(userId, session);
    if (!user || user.status !== "active") throw new ForbiddenException({ code: "ACCOUNT_INACTIVE" });
    if (!PLAN_CATALOG[planId]?.allowedRoles.includes(user.role as AccountRole)) {
      throw new ForbiddenException({ code: "ROLE_PLAN_MISMATCH" });
    }
    if (!Number.isInteger(durationDays) || durationDays < 1 || durationDays > 365) {
      throw new BadRequestException({ code: "INVALID_PROMOTION_DURATION" });
    }
    const now = new Date();
    const effective = await this.getEffectiveSubscription(userId, now, session);
    if (effective.status === "active") {
      throw new ConflictException({
        code: effective.adminPromotion ? "ACTIVE_PROMOTION_EXISTS" : "ACTIVE_SUBSCRIPTION_EXISTS",
        message: effective.adminPromotion ? "Tài khoản đang có ưu đãi còn hiệu lực." : "Tài khoản đang có gói trả phí còn hiệu lực.",
      });
    }
    const previousGrant = await this.subscriptionModel.exists({ userId, $or: [{ source: "admin_grant" }, { welcomeOfferApplied: true }] }).session(session);
    const previousRedemption = await this.redemptionModel.exists({ userId }).session(session);
    if ((previousGrant || previousRedemption) && !input.confirmRepeat) {
      throw new ConflictException({ code: "PROMOTION_REPEAT_CONFIRMATION_REQUIRED", message: "Hãy xác nhận cấp lại ưu đãi cho tài khoản này." });
    }
    const account = await this.db.collection("users").updateOne(
      { clerkUserId: userId, status: "active", role: user.role }, { $inc: { revision: 1 } }, { session },
    );
    if (account.matchedCount !== 1) throw new ConflictException({ code: "ACCOUNT_CHANGED" });
    await this.subscriptionModel.updateOne(
      { userId, status: "active", expiresAt: { $lte: now } },
      { $set: { status: "expired" }, $inc: { revision: 1 } }, { session },
    );
    const expiresAt = new Date(now.getTime() + durationDays * DAY_MS);
    const originalPriceVnd = PLAN_CATALOG[planId].monthlyPriceVnd;
    const [grant] = await this.subscriptionModel.create([{
      userId, planId, source: "admin_grant", adminGrantedBy: actorId, grantReason: reason,
      billingInterval: "MONTHLY", status: "active", startedAt: now, expiresAt,
      currentPeriodStart: now, currentPeriodEnd: expiresAt, activationKey,
      originalPriceVnd, discountAmountVnd: originalPriceVnd, finalPriceVnd: 0,
    }], { session });
    await this.db.collection("ai_chat_accounts").updateOne(
      { _id: userId as any },
      { $set: { plan: planId, planUntil: expiresAt, planStartedAt: now, billingInterval: "MONTHLY" },
        $unset: { paidWindows: "", billingSubscriptionId: "" } },
      { session, upsert: true },
    );
    const result = { id: String(grant._id), planId, startedAt: now, expiresAt };
    return { result, targetId: result.id, changes: result };
  }

  async revokePromotionInSession(userId: string, promotionId: string, actorId: string, reason: string, session: ClientSession) {
    if (!/^[a-f0-9]{24}$/i.test(promotionId)) throw new NotFoundException();
    const now = new Date();
    const grant = await this.subscriptionModel.findOneAndUpdate(
      { _id: promotionId, userId, adminGrantedBy: { $exists: true }, status: "active", expiresAt: { $gt: now } },
      { $set: { status: "cancelled", revokedAt: now, revokedBy: actorId, revokeReason: reason }, $inc: { revision: 1 } },
      { session, returnDocument: "before" },
    ).lean<any>();
    if (!grant) throw new NotFoundException({ code: "ACTIVE_PROMOTION_NOT_FOUND" });
    await this.db.collection("ai_chat_accounts").updateOne(
      { _id: userId as any, plan: grant.planId, planUntil: grant.expiresAt, planStartedAt: grant.startedAt },
      { $unset: { plan: "", planUntil: "", planStartedAt: "", billingInterval: "" } }, { session },
    );
    return { result: { id: promotionId, planId: grant.planId as PaidPlanId, revokedAt: now }, targetId: promotionId, changes: { planId: grant.planId, revokedAt: now } };
  }

  async adminGetUserBilling(userId: string) {
    const user = await this.usersRepository.findByClerkId(userId);
    if (!user) throw new NotFoundException();

    const [redemptions, subscriptions, effective, grants] = await Promise.all([
      this.redemptionModel.find({ userId }).sort({ redeemedAt: -1 }).limit(10).lean<any[]>(),
      this.subscriptionModel.find({ userId }).sort({ startedAt: -1 }).limit(10).lean<any[]>(),
      this.getEffectiveSubscription(userId),
      this.subscriptionModel.find({ userId, adminGrantedBy: { $exists: true } }).sort({ startedAt: -1 }).limit(50).lean<any[]>(),
    ]);

    return {
      userId,
      role: user.role,
      effectiveSubscription: effective,
      hadPromotion: Boolean(grants.length || redemptions.length || subscriptions.some(s => s.welcomeOfferApplied || s.source === "admin_grant")),
      promotions: grants.map(grant => ({
        id: String(grant._id), planId: grant.planId, grantedBy: grant.adminGrantedBy,
        reason: grant.grantReason, startedAt: grant.startedAt, expiresAt: grant.expiresAt,
        status: grant.revokedAt ? "revoked" : grant.supersededAt ? "converted" : grant.expiresAt <= new Date() ? "expired" : "active",
        revokedAt: grant.revokedAt ?? null, revokedBy: grant.revokedBy ?? null, revokeReason: grant.revokeReason ?? null,
      })),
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

  private requirePaymentModels() {
    if (!this.orderModel || !this.txModel) {
      throw new ServiceUnavailableException({
        code: "PAYMENT_UNAVAILABLE",
        message: "Dịch vụ thanh toán hiện chưa sẵn sàng.",
      });
    }
    return { orderModel: this.orderModel, txModel: this.txModel };
  }

  private formatOrderForClient(doc: any, now: Date = new Date()) {
    const expiresAt = new Date(doc.expiresAt);
    const effectiveStatus =
      doc.status === "PENDING" && expiresAt <= now ? "EXPIRED" : String(doc.status);
    const canShowQr =
      effectiveStatus === "PENDING" &&
      doc.provider === "sepay" &&
      Number(doc.finalAmountVnd) > 0 &&
      Boolean(doc.receivingBankName && doc.receivingAccountNumber);

    const qrImageUrl = canShowQr
      ? buildSepayVietQrUrl({
          bankName: doc.receivingBankName,
          accountNumber: doc.receivingAccountNumber,
          amountVnd: Number(doc.finalAmountVnd),
          paymentCode: doc.paymentCode,
          template: "compact",
        })
      : null;

    return {
      id: String(doc._id),
      paymentCode: String(doc.paymentCode),
      planId: doc.planId as PaidPlanId,
      planName: String(doc.planName),
      billingInterval: doc.billingInterval as BillingInterval,
      durationMonths: Number(doc.durationMonths),
      currency: "VND" as const,
      referencePriceVnd: Number(doc.referencePriceVnd ?? doc.originalAmountVnd),
      standardPriceVnd: Number(doc.standardPriceVnd ?? doc.originalAmountVnd),
      originalAmountVnd: Number(doc.originalAmountVnd),
      discountAmountVnd: Number(doc.discountAmountVnd),
      finalAmountVnd: Number(doc.finalAmountVnd),
      welcomeOfferApplied: Boolean(doc.welcomeOfferApplied),
      provider: String(doc.provider),
      environment: String(doc.environment),
      status: effectiveStatus,
      serverNow: now.toISOString(),
      reviewReason: doc.reviewReason ?? null,
      expiresAt: expiresAt.toISOString(),
      paidAt: doc.paidAt ? new Date(doc.paidAt).toISOString() : null,
      cancelledAt: doc.cancelledAt ? new Date(doc.cancelledAt).toISOString() : null,
      createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : now.toISOString(),
      subscriptionId: doc.subscriptionId ?? null,
      bankTransfer:
        Number(doc.finalAmountVnd) > 0
          ? {
              bankName: String(doc.receivingBankName),
              accountNumber: String(doc.receivingAccountNumber),
              accountName: String(doc.receivingAccountName),
              paymentContent: String(doc.paymentCode),
              amountVnd: Number(doc.finalAmountVnd),
              qrImageUrl,
            }
          : null,
    };
  }

  async createPaymentOrder(
    userId: string,
    input: {
      planId: PaidPlanId;
      billingInterval: BillingInterval;
      idempotencyKey?: string;
    },
    now: Date = new Date(),
  ) {
    const { orderModel } = this.requirePaymentModels();
    const sepay = this.getSepayConfig();
    if (!sepay.ready) {
      throw new ServiceUnavailableException({
        code: "SEPAY_NOT_CONFIGURED",
        message: "Dịch vụ thanh toán trực tuyến hiện chưa khả dụng. Vui lòng thử lại sau.",
      });
    }

    const idempotencyKey = input.idempotencyKey?.trim() || null;

    // 1. Check explicit client idempotency key first
    if (idempotencyKey) {
      const existingByKey = await orderModel.findOne({ userId, idempotencyKey }).lean<any>();
      if (existingByKey) {
        if (
          existingByKey.planId !== input.planId ||
          existingByKey.billingInterval !== input.billingInterval ||
          existingByKey.environment !== sepay.environment
        ) {
          throw new ConflictException({
            code: "OPERATION_KEY_CONFLICT",
            message: "Mã yêu cầu tạo đơn đã được dùng cho gói hoặc chu kỳ khác.",
          });
        }
        return {
          order: this.formatOrderForClient(existingByKey, now),
          reused: true,
        };
      }
    }

    const user = await this.usersRepository.findOrCreateFromClerk(userId);
    if (user.status !== "active") {
      throw new ForbiddenException({ code: "ACCOUNT_INACTIVE", message: "Tài khoản hiện không hoạt động." });
    }
    const userRole = user.role as AccountRole;
    if (!PLAN_CATALOG[input.planId].allowedRoles.includes(userRole)) {
      throw new ForbiddenException({ code: "ROLE_PLAN_MISMATCH", message: "Vai trò tài khoản không phù hợp với gói đăng ký." });
    }
    const subscription = await this.getEffectiveSubscription(userId, now);
    if (subscription.status === "active" && subscription.planId !== input.planId) {
      throw new ConflictException({ code: "ACTIVE_SUBSCRIPTION_EXISTS", message: "Tài khoản đang có gói Premium khác còn hiệu lực." });
    }
    const quote = calculatePlanQuote({ ...input, welcomeOfferEligible: false });
    if (quote.finalPriceVnd <= 0) throw new ConflictException({ code: "INVALID_PAYMENT_PRICE" });

    // 3. Auto-expire stale PENDING orders for this user before checking reusable pending order
    await orderModel.updateMany(
      { userId, status: "PENDING", expiresAt: { $lte: now } },
      { $set: { status: "EXPIRED" }, $inc: { revision: 1 } },
    );

    // 4. Reuse active equivalent PENDING order (prevents duplicate orders across double-click, multi-tab, reload)
    const minRemainingMs = 2 * 60_000;
    const reusable = await orderModel
      .findOne({
        userId,
        planId: input.planId,
        billingInterval: input.billingInterval,
        finalAmountVnd: quote.finalPriceVnd,
        welcomeOfferApplied: quote.welcomeOfferApplied,
        environment: sepay.environment,
        status: "PENDING",
        expiresAt: { $gt: new Date(now.getTime() + minRemainingMs) },
      })
      .sort({ createdAt: -1 })
      .lean<any>();

    if (reusable) {
      return {
        order: this.formatOrderForClient(reusable, now),
        reused: true,
      };
    }

    // 5. Per-user pending order creation rate limit (max 10 new orders in rolling 15 minutes)
    const recentWindow = new Date(now.getTime() - 15 * 60_000);
    const recentOrderCount = await orderModel.countDocuments({
      userId,
      createdAt: { $gte: recentWindow },
    });
    if (recentOrderCount >= 10) {
      throw new HttpException(
        {
          code: "PAYMENT_ORDER_RATE_LIMITED",
          message: "Bạn đã khởi tạo quá nhiều đơn thanh toán trong thời gian ngắn. Vui lòng chờ ít phút.",
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // 7. Generate collision-safe CSPRNG payment code and persist immutable pricing snapshot
    const expiresAt = new Date(now.getTime() + sepay.orderExpiryMinutes * 60_000);
    const effectiveKey = idempotencyKey || `ord_${randomUUID()}`;

    for (let attempt = 0; attempt < 6; attempt++) {
      const paymentCode = generatePaymentCode(sepay.paymentPrefix);
      try {
        const created = await orderModel.create({
          userId,
          userRole,
          paymentCode,
          idempotencyKey: effectiveKey,
          planId: quote.planId,
          planName: quote.planName,
          billingInterval: quote.billingInterval,
          durationMonths: quote.durationMonths,
          currency: BILLING_CURRENCY,
          referencePriceVnd: quote.referencePriceVnd,
          standardPriceVnd: quote.standardPriceVnd,
          originalAmountVnd: quote.originalPriceVnd,
          discountAmountVnd: quote.discountAmountVnd,
          finalAmountVnd: quote.finalPriceVnd,
          welcomeOfferApplied: quote.welcomeOfferApplied,
          promotionId: quote.promotionId,
          provider: "sepay",
          environment: sepay.environment,
          receivingBankName: sepay.bankName,
          receivingAccountNumber: sepay.accountNumber,
          receivingAccountName: sepay.accountName,
          status: "PENDING",
          expiresAt,
          revision: 1,
          createdAt: now,
        });
        return {
          order: this.formatOrderForClient(created.toObject ? created.toObject() : created, now),
          reused: false,
        };
      } catch (err: any) {
        if (err?.code === 11000) {
          // Check if collision was on (userId, idempotencyKey) due to concurrent identical requests
          if (idempotencyKey) {
            const raceExisting = await orderModel.findOne({ userId, idempotencyKey }).lean<any>();
            if (raceExisting) {
              if (raceExisting.planId !== input.planId || raceExisting.billingInterval !== input.billingInterval || raceExisting.environment !== sepay.environment) {
                throw new ConflictException({ code: "OPERATION_KEY_CONFLICT" });
              }
              return {
                order: this.formatOrderForClient(raceExisting, now),
                reused: true,
              };
            }
          }
          // Otherwise collision was on paymentCode -> retry loop generates a fresh CSPRNG code
          continue;
        }
        throw err;
      }
    }

    throw new ServiceUnavailableException({
      code: "PAYMENT_CODE_GENERATION_FAILED",
      message: "Không thể khởi tạo mã thanh toán lúc này. Vui lòng thử lại.",
    });
  }

  async getUserPaymentOrder(userId: string, orderId: string, now: Date = new Date()) {
    const { orderModel } = this.requirePaymentModels();
    if (!Types.ObjectId.isValid(orderId)) {
      throw new NotFoundException({ code: "PAYMENT_ORDER_NOT_FOUND", message: "Không tìm thấy đơn thanh toán." });
    }
    let doc = await orderModel.findOne({ _id: new Types.ObjectId(orderId), userId, environment: this.getSepayConfig().environment }).lean<any>();
    // Object-level ownership protection (IDOR/BOLA): non-owners receive identical 404 NOT_FOUND
    if (!doc) {
      throw new NotFoundException({ code: "PAYMENT_ORDER_NOT_FOUND", message: "Không tìm thấy đơn thanh toán." });
    }

    if (doc.status === "PENDING" && new Date(doc.expiresAt) <= now) {
      await orderModel.updateOne(
        { _id: doc._id, status: "PENDING", expiresAt: { $lte: now } },
        { $set: { status: "EXPIRED" }, $inc: { revision: 1 } },
      );
      doc = await orderModel.findById(doc._id).lean<any>();
    }

    return {
      order: this.formatOrderForClient(doc, now),
    };
  }

  async listUserPaymentOrders(
    userId: string,
    query: { page?: number; limit?: number; status?: string },
    now: Date = new Date(),
  ) {
    const { orderModel } = this.requirePaymentModels();
    await orderModel.updateMany(
      { userId, status: "PENDING", expiresAt: { $lte: now } },
      { $set: { status: "EXPIRED" }, $inc: { revision: 1 } },
    );
    const filter: Record<string, any> = { userId, environment: this.getSepayConfig().environment, provider: "sepay" };
    if (query.status) filter.status = query.status;
    const pageSpec = { page: query.page ?? 1, limit: query.limit ?? 20 };
    const { skip, limit } = paginationWindow(pageSpec);
    const [rows, total] = await Promise.all([
      orderModel.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).lean<any[]>(),
      orderModel.countDocuments(filter),
    ]);
    const items = rows.map(r => this.formatOrderForClient(r, now));
    return pageResult(items, total, pageSpec);
  }

  async cancelUserPaymentOrder(userId: string, orderId: string, now: Date = new Date()) {
    const { orderModel } = this.requirePaymentModels();
    if (!Types.ObjectId.isValid(orderId)) {
      throw new NotFoundException({ code: "PAYMENT_ORDER_NOT_FOUND", message: "Không tìm thấy đơn thanh toán." });
    }
    const oid = new Types.ObjectId(orderId);
    const existing = await orderModel.findOne({ _id: oid, userId, environment: this.getSepayConfig().environment }).lean<any>();
    if (!existing) {
      throw new NotFoundException({ code: "PAYMENT_ORDER_NOT_FOUND", message: "Không tìm thấy đơn thanh toán." });
    }
    if (existing.status === "CANCELLED") {
      return { order: this.formatOrderForClient(existing, now) };
    }
    if (existing.status === "PAID" || existing.status === "NEEDS_REVIEW") {
      throw new ConflictException({
        code: "PAYMENT_ORDER_CANNOT_CANCEL",
        message: "Không thể hủy đơn hàng đã thanh toán hoặc đang đối soát.",
      });
    }

    const updated = await orderModel
      .findOneAndUpdate(
        { _id: oid, userId, status: "PENDING" },
        { $set: { status: "CANCELLED", cancelledAt: now }, $inc: { revision: 1 } },
        { returnDocument: "after" },
      )
      .lean<any>();

    const finalDoc = updated ?? (await orderModel.findOne({ _id: oid, userId }).lean<any>());
    return { order: this.formatOrderForClient(finalDoc, now) };
  }

  // ────────────────────────── SEPAY AUTHENTICATED WEBHOOK PROCESSING ──────────────────────────

  async handleSepayWebhook(params: {
    rawBody: Buffer | undefined;
    contentType: string | undefined;
    signatureHeader: string | undefined;
    timestampHeader: string | undefined;
    requestId?: string;
    now?: Date;
  }): Promise<{ success: true; duplicate?: boolean; status: string }> {
    const startedMs = Date.now();
    const now = params.now ?? new Date();
    const sepay = this.getSepayConfig();

    // 1. Fail closed if SePay is disabled or missing configuration
    if (!sepay.ready) {
      throw new ServiceUnavailableException({
        code: "SEPAY_NOT_CONFIGURED",
        message: "SePay webhook receiver is not active.",
      });
    }

    // 2. Enforce strict JSON content-type before reading payload
    const ct = (params.contentType ?? "").toLowerCase();
    if (ct.split(";", 1)[0].trim() !== "application/json") {
      throw new HttpException(
        { code: "UNSUPPORTED_MEDIA_TYPE", message: "Content-Type must be application/json." },
        HttpStatus.UNSUPPORTED_MEDIA_TYPE,
      );
    }

    // 3. Verify HMAC-SHA256 signature & replay window over untouched raw bytes
    const auth = verifySepayWebhookHmac({
      rawBody: params.rawBody,
      signatureHeader: params.signatureHeader,
      timestampHeader: params.timestampHeader,
      secret: sepay.webhookSecret,
      toleranceSeconds: sepay.webhookToleranceSeconds,
      nowMs: now.getTime(),
    });
    if (!auth.ok) {
      if (auth.reason === "PAYLOAD_TOO_LARGE") {
        throw new HttpException(
          { code: "PAYLOAD_TOO_LARGE", message: "Webhook payload exceeds maximum size." },
          HttpStatus.PAYLOAD_TOO_LARGE,
        );
      }
      this.logger.warn(
        JSON.stringify({
          event: "sepay_webhook_auth_failed",
          requestId: params.requestId ?? null,
          reason: auth.reason,
          durationMs: Date.now() - startedMs,
        }),
      );
      throw new HttpException(
        { code: "SEPAY_WEBHOOK_UNAUTHORIZED", message: "Invalid webhook signature or timestamp." },
        HttpStatus.UNAUTHORIZED,
      );
    }

    // 4. Parse & validate JSON payload strictly AFTER HMAC authentication succeeds
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(params.rawBody!.toString("utf8"));
    } catch {
      throw new BadRequestException({ code: "SEPAY_INVALID_JSON", message: "Malformed JSON body." });
    }

    if (isSepayConnectionTestPayload(parsedJson)) {
      this.logger.log(JSON.stringify({ event: "sepay_webhook_connectivity_test", requestId: params.requestId ?? null }));
      return { success: true, status: "CONNECTIVITY_TEST" };
    }

    const validated = validateSepayWebhookPayload(parsedJson);
    if (!validated.ok) {
      this.logger.warn(JSON.stringify({ event: "sepay_webhook_validation_failed", requestId: params.requestId ?? null, field: validated.field }));
      throw new BadRequestException({
        code: "VALIDATION_ERROR",
        fields: { [validated.field]: ["invalidSepayField"] },
      });
    }

    const payload = validated.payload;
    const { orderModel, txModel } = this.requirePaymentModels();
    const providerTxId = String(payload.id);
    const payloadHash = createHash("sha256").update(params.rawBody!).digest("hex");
    const extractedCode = extractPaymentCodeFromPayload(
      sepay.paymentPrefix,
      payload.code,
      payload.content,
      payload.description,
    );
    const contentSnippet = ""; // Bank narratives may contain the sender's PII; keep only the extracted payment code.

    // 5. Execute atomic idempotent state machine inside MongoDB replica-set transaction
    try {
      const outcome = await this.transactions.run(async session => {
        const receivingAccountVerified = payload.accountNumber === sepay.accountNumber || payload.subAccount === sepay.accountNumber;
        const recordTransaction = (fields: {paymentOrderId: string | null; userId: string | null; processingStatus: string; reconciliationReason: string | null}) => txModel.create([{
          provider: "sepay",
          environment: sepay.environment,
          providerTransactionId: providerTxId,
          referenceCode: payload.referenceCode,
          gateway: payload.gateway,
          accountNumberMasked: maskBankAccount(payload.accountNumber),
          receivingAccountHash: receivingAccountVerified ? createHash("sha256").update(sepay.accountNumber).digest("hex") : null,
          subAccountMasked: payload.subAccount ? maskBankAccount(payload.subAccount) : null,
          transferType: payload.transferType,
          amountVnd: payload.transferAmount,
          currency: BILLING_CURRENCY,
          extractedPaymentCode: extractedCode,
          contentSnippet,
          transactionTimestamp: payload.transactionTimestamp,
          payloadHash,
          processedAt: now,
          revision: 1,
          ...fields,
        }], {session});
        const existingTx = await txModel
          .findOne({
            provider: "sepay",
            environment: sepay.environment,
            providerTransactionId: providerTxId,
          })
          .session(session)
          .lean<any>();

        if (existingTx) {
          if (existingTx.processingStatus === "RECEIVED") {
            throw new ServiceUnavailableException({
              code: "SEPAY_TX_IN_PROGRESS",
              message: "Transaction is currently being processed.",
            });
          }
          return {
            duplicate: true,
            status: String(existingTx.processingStatus),
            orderId: existingTx.paymentOrderId ?? null,
          };
        }

        // 5a. Ignore outgoing bank transfers ("out") safely without activating anything
        if (payload.transferType !== "in") {
          await recordTransaction({
            paymentOrderId: null,
            userId: null,
            processingStatus: "IGNORED",
            reconciliationReason: "OUTGOING_TRANSFER",
          });
          return { duplicate: false, status: "IGNORED", orderId: null };
        }

        // 5b. Validate receiving bank account or VA matches configured accountNumber
        const expectedAcc = sepay.accountNumber.trim();
        const accountMatches =
          payload.accountNumber === expectedAcc ||
          (payload.subAccount !== null && payload.subAccount === expectedAcc);

        if (!accountMatches) {
          await recordTransaction({
            paymentOrderId: null,
            userId: null,
            processingStatus: "NEEDS_REVIEW",
            reconciliationReason: "RECEIVING_ACCOUNT_MISMATCH",
          });
          return { duplicate: false, status: "NEEDS_REVIEW", orderId: null };
        }

        // 5c. Match payment order by extracted payment code & isolated environment
        if (!extractedCode) {
          await recordTransaction({
            paymentOrderId: null,
            userId: null,
            processingStatus: "UNMATCHED",
            reconciliationReason: "MISSING_PAYMENT_CODE",
          });
          return { duplicate: false, status: "UNMATCHED", orderId: null };
        }

        const order = await orderModel
          .findOne({ paymentCode: extractedCode, environment: sepay.environment })
          .session(session)
          .lean<any>();

        if (!order) {
          await recordTransaction({
            paymentOrderId: null,
            userId: null,
            processingStatus: "UNMATCHED",
            reconciliationReason: "UNKNOWN_PAYMENT_ORDER",
          });
          return { duplicate: false, status: "UNMATCHED", orderId: null };
        }

        const orderId = String(order._id);

        // 5d. Order state checks: duplicate payment on already-PAID order, cancelled order, or late transfer
        if (order.status === "PAID") {
          await recordTransaction({
            paymentOrderId: orderId,
            userId: order.userId,
            processingStatus: "NEEDS_REVIEW",
            reconciliationReason: "DUPLICATE_PAYMENT_FOR_PAID_ORDER",
          });
          return { duplicate: false, status: "NEEDS_REVIEW", orderId };
        }

        let reviewReason: string | null = null;
        if (order.status === "CANCELLED") {
          reviewReason = "ORDER_CANCELLED_BEFORE_TRANSFER";
        } else if (order.status === "NEEDS_REVIEW") {
          reviewReason = "ORDER_ALREADY_FLAGGED_FOR_REVIEW";
        } else if (order.receivingAccountNumber !== sepay.accountNumber) {
          reviewReason = "ORDER_RECEIVING_ACCOUNT_MISMATCH";
        } else if (payload.transactionTimestamp.getTime() < Math.floor(new Date(order.createdAt).getTime() / 1000) * 1000) {
          reviewReason = "TRANSFER_BEFORE_ORDER_CREATION";
        } else if (payload.transactionTimestamp.getTime() > now.getTime() + sepay.webhookToleranceSeconds * 1000) {
          reviewReason = "TRANSFER_IN_FUTURE";
        } else if (payload.transferAmount < Number(order.finalAmountVnd)) {
          reviewReason = "UNDERPAYMENT";
        } else if (payload.transferAmount > Number(order.finalAmountVnd)) {
          reviewReason = "OVERPAYMENT";
        } else if (payload.transactionTimestamp.getTime() >= new Date(order.expiresAt).getTime()) {
          // Distinguish actual bank transfer time vs webhook arrival time (spec §16)!
          // Only flag EXPIRED if the bank transfer itself occurred AFTER order.expiresAt.
          reviewReason = "TRANSFER_AFTER_ORDER_EXPIRY";
        }

        if (reviewReason) {
          await recordTransaction({
            paymentOrderId: orderId,
            userId: order.userId,
            processingStatus: "NEEDS_REVIEW",
            reconciliationReason: reviewReason,
          });
          await orderModel.updateOne(
            { _id: order._id, status: { $ne: "PAID" } },
            {
              $set: {
                status: "NEEDS_REVIEW",
                reviewReason,
                providerTransactionId: providerTxId,
              },
              $inc: { revision: 1 },
            },
            { session },
          );
          return { duplicate: false, status: "NEEDS_REVIEW", orderId };
        }

        // 5e. Exact amount, valid order window (even if webhook arrived late after auto-expiry!), valid account:
        //     Attempt atomic subscription activation / same-plan renewal inside the same transaction.
        try {
          const activation = await this.activateSubscriptionInSession(
            {
              userId: order.userId,
              planId: order.planId as PaidPlanId,
              billingInterval: order.billingInterval as BillingInterval,
              activationKey: `sepay:${sepay.environment}:${providerTxId}`,
              source: "payment",

              allowSamePlanRenewal: true,
              paymentOrderId: orderId,
              expectedFinalPriceVnd: Number(order.finalAmountVnd),
              now,
            },
            session,
          );

          const subId = String(activation.subscription._id);
          await recordTransaction({
            paymentOrderId: orderId,
            userId: order.userId,
            processingStatus: "PROCESSED",
            reconciliationReason: null,
          });

          const updatedOrder = await orderModel.updateOne(
            { _id: order._id, status: { $in: ["PENDING", "EXPIRED"] } },
            {
              $set: {
                status: "PAID",
                paidAt: now,
                providerTransactionId: providerTxId,
                subscriptionId: subId,
                reviewReason: null,
              },
              $inc: { revision: 1 },
            },
            { session },
          );

          if (updatedOrder.modifiedCount !== 1) {
            throw new ConflictException({
              code: "PAYMENT_ORDER_CONCURRENT_STATE",
              message: "Order state changed concurrently.",
            });
          }

          // Also record in webhookreceipts for unified Ops visibility
          await this.db.collection("webhookreceipts").updateOne(
            { provider: `sepay_${sepay.environment}`, eventId: providerTxId },
            {
              $setOnInsert: {
                provider: `sepay_${sepay.environment}`,
                eventId: providerTxId,
                payloadHash,
                status: "processed",
                createdAt: now,
                updatedAt: now,
              },
            },
            { upsert: true, session },
          );

          return { duplicate: false, status: "PROCESSED", orderId };
        } catch (actErr: any) {
          // Business conflict (e.g. role changed after order creation, welcome offer already consumed on another order,
          // or conflicting active plan): record transaction & flag NEEDS_REVIEW instead of losing money!
          const actCode = actErr?.getResponse?.()?.code;
          if (
            typeof actCode === "string" &&
            [
              "ROLE_PLAN_MISMATCH",
              "ACCOUNT_INACTIVE",
              "ACTIVE_SUBSCRIPTION_EXISTS",
              "WELCOME_OFFER_INELIGIBLE",
              "SUBSCRIPTION_PRICE_MISMATCH",
            ].includes(actCode)
          ) {
            const reason = `ACTIVATION_BLOCKED:${actCode}`;
            await recordTransaction({
            paymentOrderId: orderId,
            userId: order.userId,
            processingStatus: "NEEDS_REVIEW",
            reconciliationReason: reason,
          });
            await orderModel.updateOne(
              { _id: order._id, status: { $ne: "PAID" } },
              {
                $set: {
                  status: "NEEDS_REVIEW",
                  reviewReason: reason,
                  providerTransactionId: providerTxId,
                },
                $inc: { revision: 1 },
              },
              { session },
            );
            return { duplicate: false, status: "NEEDS_REVIEW", orderId };
          }
          throw actErr;
        }
      });

      this.logger.log(
        JSON.stringify({
          event: "sepay_webhook_processed",
          requestId: params.requestId ?? null,
          providerTransactionId: providerTxId,
          orderId: outcome.orderId,
          outcome: outcome.status,
          duplicate: outcome.duplicate,
          durationMs: Date.now() - startedMs,
        }),
      );

      if (outcome.orderId && ["PROCESSED", "RECONCILED"].includes(outcome.status)) await this.notifyPayment(outcome.orderId);
      return {
        success: true,
        ...(outcome.duplicate ? { duplicate: true } : {}),
        status: outcome.status,
      };
    } catch (err: any) {
      // Concurrent identical webhook race caught by unique index on (provider, environment, providerTransactionId)
      if (err?.code === 11000) {
        const committedTx = await txModel
          .findOne({
            provider: "sepay",
            environment: sepay.environment,
            providerTransactionId: providerTxId,
          })
          .lean<any>();
        if (committedTx && committedTx.processingStatus !== "RECEIVED") {
          if (committedTx.paymentOrderId && ["PROCESSED", "RECONCILED"].includes(committedTx.processingStatus)) {
            await this.notifyPayment(committedTx.paymentOrderId);
          }
          return {
            success: true,
            duplicate: true,
            status: String(committedTx.processingStatus),
          };
        }
      }
      this.logger.error(
        JSON.stringify({
          event: "sepay_webhook_error",
          requestId: params.requestId ?? null,
          providerTransactionId: providerTxId,
          errorCategory: err?.name || "DatabaseError",
          durationMs: Date.now() - startedMs,
        }),
      );
      throw err;
    }
  }

  async notifyPayment(orderId: string) {
    if (!this.notifications || !this.orderModel) return;
    try {
      const paid = await this.orderModel.findOne({ _id: orderId, provider: "sepay", status: "PAID", subscriptionId: { $type: "string" } })
        .select({ userId: 1, planName: 1 }).lean<{ userId: string; planName: string }>();
      if (!paid) return;
      await this.notifications.emit({
        eventKey: `billing.payment:${orderId}`, targetUserKey: paid.userId, type: "BILLING", actionUrl: "/profile?tab=payments",
        title: "Thanh toán thành công", message: `Thanh toán cho gói ${paid.planName} đã được xác nhận. Xem chi tiết trong lịch sử thanh toán.`,
        titleEn: "Payment confirmed", messageEn: `Your payment for ${paid.planName} was confirmed. View the details in your payment history.`,
      });
    } catch {
      this.logger.warn("PAYMENT_NOTIFICATION_LOOKUP_FAILED");
    }
  }

  // ────────────────────────── ADMIN PAYMENT MANAGEMENT & RECONCILIATION ──────────────────────────

  async adminGetPaymentsOverview(environment?: "sandbox" | "live") {
    const { orderModel, txModel } = this.requirePaymentModels();
    const now = new Date();
    const envFilter = { environment: environment ?? this.getSepayConfig().environment };

    // Auto-expire stale pending orders before computing counts
    await orderModel.updateMany(
      { ...envFilter, status: "PENDING", expiresAt: { $lte: now } },
      { $set: { status: "EXPIRED" }, $inc: { revision: 1 } },
    );

    const [
      paidOrdersAgg,
      pendingOrders,
      needsReviewOrders,
      activePaidSubs,
      trialAccountsCount,
      txAgg,
    ] = await Promise.all([
      orderModel
        .aggregate([
          { $match: { ...envFilter, status: "PAID", provider: "sepay", finalAmountVnd: { $gt: 0 } } },
          {
            $group: {
              _id: null,
              confirmedPaymentsCount: { $sum: 1 },
              confirmedRevenueVnd: { $sum: "$finalAmountVnd" },
            },
          },
        ])
        .exec(),
      orderModel.countDocuments({ ...envFilter, status: "PENDING", expiresAt: { $gt: now } }),
      orderModel.countDocuments({ ...envFilter, status: "NEEDS_REVIEW" }),
      this.subscriptionModel.countDocuments({ status: "active", expiresAt: { $gt: now }, finalPriceVnd: { $gt: 0 } }),
      this.db.collection("ai_chat_accounts").countDocuments({
        trial: { $gt: 0 },
        $or: [{ plan: { $exists: false } }, { planUntil: { $lte: now } }],
      }),
      txModel
        .aggregate([
          { $match: { ...envFilter, transferType: "in" } },
          {
            $group: {
              _id: "$processingStatus",
              count: { $sum: 1 },
              totalAmountVnd: { $sum: "$amountVnd" },
            },
          },
        ])
        .exec(),
    ]);

    let totalIncomingBankAmountVnd = 0;
    let unmatchedTransactions = 0;
    let needsReviewTransactions = 0;
    for (const row of txAgg) {
      totalIncomingBankAmountVnd += Number(row.totalAmountVnd ?? 0);
      if (row._id === "UNMATCHED") unmatchedTransactions = Number(row.count ?? 0);
      if (row._id === "NEEDS_REVIEW") needsReviewTransactions = Number(row.count ?? 0);
    }

    const sepay = this.getSepayConfig();
    return {
      gatewayReady: sepay.ready,
      activeEnvironment: sepay.environment,
      currency: BILLING_CURRENCY,
      confirmedPaymentsCount: Number(paidOrdersAgg[0]?.confirmedPaymentsCount ?? 0),
      confirmedRevenueVnd: Number(paidOrdersAgg[0]?.confirmedRevenueVnd ?? 0),
      totalIncomingBankAmountVnd,
      activePaidSubscriptions: activePaidSubs,
      trialSubscriptions: trialAccountsCount,
      pendingOrders,
      needsReviewOrders,
      unmatchedTransactions,
      reconciliationRequiredCount: unmatchedTransactions + needsReviewTransactions,
    };
  }

  async adminListPaymentOrders(query: {
    page?: number;
    limit?: number;
    query?: string;
    status?: string;
    planId?: string;
    billingInterval?: string;
    environment?: string;
    from?: string;
    to?: string;
  }) {
    const { orderModel } = this.requirePaymentModels();
    const now = new Date();
    await orderModel.updateMany(
      { status: "PENDING", expiresAt: { $lte: now } },
      { $set: { status: "EXPIRED" }, $inc: { revision: 1 } },
    );

    const filter: Record<string, any> = { environment: query.environment ?? this.getSepayConfig().environment };
    if (query.status) filter.status = query.status;
    if (query.planId) filter.planId = query.planId;
    if (query.billingInterval) filter.billingInterval = query.billingInterval;
    if (query.environment) filter.environment = query.environment;
    if (query.from || query.to) {
      filter.createdAt = {};
      if (query.from) filter.createdAt.$gte = new Date(query.from);
      if (query.to) filter.createdAt.$lte = new Date(query.to);
    }
    if (query.query?.trim()) {
      const q = query.query.trim();
      const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const rx = new RegExp(escaped, "i");
      const conds: Record<string, any>[] = [{ paymentCode: rx }, { userId: rx }];
      if (Types.ObjectId.isValid(q)) conds.push({ _id: new Types.ObjectId(q) });
      filter.$or = conds;
    }

    const pageSpec = { page: query.page ?? 1, limit: query.limit ?? 20 };
    const { skip, limit } = paginationWindow(pageSpec);
    const [rows, total] = await Promise.all([
      orderModel.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).lean<any[]>(),
      orderModel.countDocuments(filter),
    ]);

    const userIds = [...new Set(rows.map(r => String(r.userId)))];
    const users = userIds.length
      ? await this.db
          .collection("users")
          .find({ clerkUserId: { $in: userIds } }, { projection: { clerkUserId: 1, displayName: 1, role: 1 } })
          .toArray()
      : [];
    const userMap = new Map(users.map(u => [String(u.clerkUserId), u]));

    const items = rows.map(r => {
      const u = userMap.get(String(r.userId));
      return {
        id: String(r._id),
        paymentCode: String(r.paymentCode),
        userId: String(r.userId),
        userDisplayName: String(u?.displayName ?? ""),
        userRole: String(u?.role ?? r.userRole),
        planId: String(r.planId),
        planName: String(r.planName),
        billingInterval: String(r.billingInterval),
        originalAmountVnd: Number(r.originalAmountVnd),
        discountAmountVnd: Number(r.discountAmountVnd),
        finalAmountVnd: Number(r.finalAmountVnd),
        welcomeOfferApplied: Boolean(r.welcomeOfferApplied),
        currency: "VND" as const,
        provider: String(r.provider),
        environment: String(r.environment),
        status: String(r.status),
        reviewReason: r.reviewReason ?? null,
        providerTransactionId: r.providerTransactionId ?? null,
        subscriptionId: r.subscriptionId ?? null,
        expiresAt: r.expiresAt ? new Date(r.expiresAt).toISOString() : null,
        paidAt: r.paidAt ? new Date(r.paidAt).toISOString() : null,
        createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : null,
      };
    });

    return pageResult(items, total, pageSpec);
  }

  async adminListPaymentTransactions(query: {
    page?: number;
    limit?: number;
    query?: string;
    processingStatus?: string;
    environment?: string;
    from?: string;
    to?: string;
  }) {
    const { txModel } = this.requirePaymentModels();
    const filter: Record<string, any> = { environment: query.environment ?? this.getSepayConfig().environment };
    if (query.processingStatus) {
      if (query.processingStatus === "REQUIRES_ACTION") {
        filter.processingStatus = { $in: ["UNMATCHED", "NEEDS_REVIEW"] };
      } else {
        filter.processingStatus = query.processingStatus;
      }
    }
    if (query.environment) filter.environment = query.environment;
    if (query.from || query.to) {
      filter.transactionTimestamp = {};
      if (query.from) filter.transactionTimestamp.$gte = new Date(query.from);
      if (query.to) filter.transactionTimestamp.$lte = new Date(query.to);
    }
    if (query.query?.trim()) {
      const escaped = query.query.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const rx = new RegExp(escaped, "i");
      filter.$or = [
        { providerTransactionId: rx },
        { referenceCode: rx },
        { extractedPaymentCode: rx },
        { userId: rx },
        { paymentOrderId: rx },
      ];
    }

    const pageSpec = { page: query.page ?? 1, limit: query.limit ?? 20 };
    const { skip, limit } = paginationWindow(pageSpec);
    const [rows, total] = await Promise.all([
      txModel.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).lean<any[]>(),
      txModel.countDocuments(filter),
    ]);

    const items = rows.map(t => ({
      id: String(t._id),
      provider: String(t.provider),
      environment: String(t.environment),
      providerTransactionId: String(t.providerTransactionId),
      referenceCode: t.referenceCode ?? null,
      gateway: String(t.gateway),
      accountNumberMasked: String(t.accountNumberMasked),
      transferType: String(t.transferType),
      amountVnd: Number(t.amountVnd),
      currency: "VND" as const,
      extractedPaymentCode: t.extractedPaymentCode ?? null,
      contentSnippet: String(t.contentSnippet ?? ""),
      transactionTimestamp: t.transactionTimestamp ? new Date(t.transactionTimestamp).toISOString() : null,
      paymentOrderId: t.paymentOrderId ?? null,
      userId: t.userId ?? null,
      processingStatus: String(t.processingStatus),
      reconciliationReason: t.reconciliationReason ?? null,
      reconciledBy: t.reconciledBy ?? null,
      reconciledAt: t.reconciledAt ? new Date(t.reconciledAt).toISOString() : null,
      reconcileNote: t.reconcileNote ?? null,
      createdAt: t.createdAt ? new Date(t.createdAt).toISOString() : null,
    }));

    return pageResult(items, total, pageSpec);
  }

  /**
   * Manual Admin reconciliation inside an audited transaction (spec §22):
   * - Requires a real recorded bank PaymentTransaction (`UNMATCHED` or `NEEDS_REVIEW`, transferType === "in").
   * - Never fabricates fake bank transactions ("Mark as Paid" without a real bank tx is strictly forbidden!).
   * - Supports `approve_and_activate` (links tx to target order, verifies amount >= order.finalAmountVnd unless
   *   explicitly resolving late/cancelled exact-amount transfer, and activates subscription) or `mark_resolved`
   *   (closes discrepancy after out-of-band refund/support without granting Premium).
   */
  async adminReconcileTransactionInSession(params: {
    transactionId: string;
    paymentOrderId?: string;
    action: "approve_and_activate" | "mark_resolved";
    actorId: string;
    reason: string;
    session: ClientSession;
  }): Promise<{ result: Record<string, unknown>; changes: Record<string, unknown> }> {
    const { orderModel, txModel } = this.requirePaymentModels();
    if (!Types.ObjectId.isValid(params.transactionId)) {
      throw new NotFoundException({ code: "PAYMENT_TX_NOT_FOUND", message: "Transaction not found." });
    }
    const now = new Date();
    const txDoc = await txModel
      .findById(new Types.ObjectId(params.transactionId))
      .session(params.session)
      .lean<any>();
    if (!txDoc) {
      throw new NotFoundException({ code: "PAYMENT_TX_NOT_FOUND", message: "Transaction not found." });
    }
    if (txDoc.environment !== this.getSepayConfig().environment) {
      throw new ConflictException({ code: "PAYMENT_ENVIRONMENT_MISMATCH" });
    }
    if (!["UNMATCHED", "NEEDS_REVIEW"].includes(txDoc.processingStatus)) {
      throw new ConflictException({
        code: "PAYMENT_TX_ALREADY_FINALIZED",
        message: "Giao dịch này đã được xử lý hoặc đối soát trước đó.",
      });
    }
    if (txDoc.transferType !== "in") {
      throw new BadRequestException({
        code: "PAYMENT_TX_NOT_INCOMING",
        message: "Chỉ có thể đối soát giao dịch tiền vào.",
      });
    }

    const previousTxState = {
      processingStatus: txDoc.processingStatus,
      reconciliationReason: txDoc.reconciliationReason,
      paymentOrderId: txDoc.paymentOrderId,
    };

    if (params.action === "mark_resolved") {
      await txModel.updateOne(
        { _id: txDoc._id, revision: txDoc.revision },
        {
          $set: {
            processingStatus: "RECONCILED",
            reconciledBy: params.actorId,
            reconciledAt: now,
            reconcileNote: params.reason.slice(0, 300),
          },
          $inc: { revision: 1 },
        },
        { session: params.session },
      );

      if (txDoc.paymentOrderId && Types.ObjectId.isValid(txDoc.paymentOrderId)) {
        await orderModel.updateOne(
          { _id: new Types.ObjectId(txDoc.paymentOrderId), status: "NEEDS_REVIEW" },
          {
            $set: { status: "CANCELLED", cancelledAt: now, reviewReason: `RESOLVED_NO_ACTIVATION:${params.reason.slice(0, 120)}` },
            $inc: { revision: 1 },
          },
          { session: params.session },
        );
      }

      return {
        result: {
          transactionId: String(txDoc._id),
          action: "mark_resolved",
          processingStatus: "RECONCILED",
          activated: false,
        },
        changes: {
          previousState: previousTxState,
          newState: { processingStatus: "RECONCILED", activated: false },
        },
      };
    }

    // action === "approve_and_activate"
    const targetOrderId = params.paymentOrderId?.trim() || txDoc.paymentOrderId;
    if (!targetOrderId || !Types.ObjectId.isValid(targetOrderId)) {
      throw new BadRequestException({
        code: "PAYMENT_ORDER_REQUIRED",
        message: "Cần chỉ định mã đơn hàng hợp lệ để đối chiếu kích hoạt.",
      });
    }
    const orderDoc = await orderModel
      .findById(new Types.ObjectId(targetOrderId))
      .session(params.session)
      .lean<any>();
    if (!orderDoc) {
      throw new NotFoundException({ code: "PAYMENT_ORDER_NOT_FOUND", message: "Không tìm thấy đơn hàng đối chiếu." });
    }
    if (orderDoc.environment !== txDoc.environment) {
      throw new ConflictException({
        code: "PAYMENT_ENVIRONMENT_MISMATCH",
        message: "Không thể đối chiếu giao dịch khác môi trường (sandbox/live).",
      });
    }
    if (!txDoc.receivingAccountHash || txDoc.receivingAccountHash !== createHash("sha256").update(orderDoc.receivingAccountNumber).digest("hex")) {
      throw new ConflictException({ code: "PAYMENT_RECEIVING_ACCOUNT_MISMATCH", message: "Giao dịch chưa xác minh đúng tài khoản nhận của đơn hàng." });
    }
    if (orderDoc.status === "PAID") {
      throw new ConflictException({
        code: "PAYMENT_ORDER_ALREADY_PAID",
        message: "Đơn hàng này đã được thanh toán và kích hoạt trước đó.",
      });
    }
    // Financial integrity: never allow activating an order when real bank amount is less than order's finalAmountVnd!
    if (Number(txDoc.amountVnd) < Number(orderDoc.finalAmountVnd)) {
      throw new ConflictException({
        code: "PAYMENT_UNDERPAYMENT_CANNOT_ACTIVATE",
        message: "Số tiền giao dịch ngân hàng nhỏ hơn số tiền phải thu của đơn hàng.",
      });
    }

    const previousOrderStatus = orderDoc.status;
    const activation = await this.activateSubscriptionInSession(
      {
        userId: orderDoc.userId,
        planId: orderDoc.planId as PaidPlanId,
        billingInterval: orderDoc.billingInterval as BillingInterval,
        activationKey: `sepay:${txDoc.environment}:${txDoc.providerTransactionId}`,
        source: "payment",

        allowSamePlanRenewal: true,
        paymentOrderId: String(orderDoc._id),
        expectedFinalPriceVnd: Number(orderDoc.finalAmountVnd),
        now,
      },
      params.session,
    );

    const subId = String(activation.subscription._id);
    await orderModel.updateOne(
      { _id: orderDoc._id, status: { $ne: "PAID" } },
      {
        $set: {
          status: "PAID",
          paidAt: now,
          providerTransactionId: txDoc.providerTransactionId,
          subscriptionId: subId,
          reviewReason: `RECONCILED_BY_ADMIN:${params.actorId}`,
        },
        $inc: { revision: 1 },
      },
      { session: params.session },
    );

    await txModel.updateOne(
      { _id: txDoc._id, revision: txDoc.revision },
      {
        $set: {
          paymentOrderId: String(orderDoc._id),
          userId: orderDoc.userId,
          processingStatus: "RECONCILED",
          reconciledBy: params.actorId,
          reconciledAt: now,
          reconcileNote: params.reason.slice(0, 300),
        },
        $inc: { revision: 1 },
      },
      { session: params.session },
    );

    return {
      result: {
        transactionId: String(txDoc._id),
        paymentOrderId: String(orderDoc._id),
        subscriptionId: subId,
        action: "approve_and_activate",
        processingStatus: "RECONCILED",
        activated: true,
      },
      changes: {
        previousState: { ...previousTxState, orderStatus: previousOrderStatus },
        newState: {
          processingStatus: "RECONCILED",
          paymentOrderId: String(orderDoc._id),
          orderStatus: "PAID",
          subscriptionId: subId,
        },
      },
    };
  }
}
