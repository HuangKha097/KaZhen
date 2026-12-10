import { Injectable, OnApplicationBootstrap } from "@nestjs/common";
import { InjectConnection } from "@nestjs/mongoose";
import { Schema, type Connection } from "mongoose";

function strictSchema(collection: string, definition: Record<string, any>, timestamps = true) {
  return new Schema(definition, {
    collection,
    timestamps,
    strict: "throw",
    autoIndex: false,
    versionKey: false,
  });
}

export const SubscriptionSchema = strictSchema("subscriptions", {
  userId: { type: String, required: true },
  planId: { type: String, required: true, enum: ["student_plus", "teacher_pro"] },
  billingInterval: { type: String, required: true, enum: ["MONTHLY", "YEARLY"] },
  status: { type: String, required: true, enum: ["active", "expired", "cancelled"], default: "active" },
  startedAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true },
  currentPeriodStart: { type: Date, required: true },
  currentPeriodEnd: { type: Date, required: true },
  currency: { type: String, required: true, enum: ["VND"], default: "VND" },
  originalPriceVnd: { type: Number, required: true, min: 0 },
  discountAmountVnd: { type: Number, required: true, default: 0, min: 0 },
  finalPriceVnd: { type: Number, required: true, min: 0 },
  welcomeOfferApplied: { type: Boolean, required: true, default: false },
  source: { type: String, required: true, enum: ["admin_grant", "payment", "migration", "test"] },
  adminGrantedBy: { type: String },
  grantReason: { type: String },
  revokedBy: { type: String },
  revokedAt: { type: Date },
  revokeReason: { type: String },
  supersededAt: { type: Date },
  activationKey: { type: String, required: true },
  paymentOrderId: { type: String, default: null },
  entitlementPeriods: { type: [new Schema({
    orderId: { type: String, default: null }, start: { type: Date, required: true }, end: { type: Date, required: true },
    originalStart: { type: Date, required: true }, originalEnd: { type: Date, required: true },
    months: { type: Number, required: true, min: 0 }, purchasedAt: { type: Date, required: true },
    holdId: String, heldAt: Date, refundedAt: Date,
  }, { _id: false, strict: "throw", versionKey: false })], default: undefined },
  renewalHistory: {
    type: [
      new Schema(
        {
          activationKey: { type: String, required: true },
          paymentOrderId: { type: String, default: null },
          billingInterval: { type: String, required: true, enum: ["MONTHLY", "YEARLY"] },
          addedMonths: { type: Number, required: true, min: 1 },
          previousExpiresAt: { type: Date, required: true },
          newExpiresAt: { type: Date, required: true },
          finalPriceVnd: { type: Number, required: true, min: 0 },
          renewedAt: { type: Date, required: true },
        },
        { _id: false, strict: "throw" },
      ),
    ],
    default: [],
  },
  revision: { type: Number, required: true, default: 1, min: 1 },
});
SubscriptionSchema.index({ activationKey: 1 }, { unique: true });
SubscriptionSchema.index({ "renewalHistory.activationKey": 1 }, { unique: true, sparse: true });
SubscriptionSchema.index({ userId: 1 }, { unique: true, partialFilterExpression: { status: "active" } });
SubscriptionSchema.index({ userId: 1, expiresAt: -1 });
SubscriptionSchema.index({ status: 1, expiresAt: 1 });

export const UserPhoneBindingSchema = strictSchema("user_phone_bindings", {
  userId: { type: String, required: true },
  phoneHash: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
  phoneMasked: { type: String, required: true },
  phoneVerifiedAt: { type: Date, required: true },
  verificationProvider: { type: String, required: true, enum: ["clerk"], default: "clerk" },
  verificationProviderId: { type: String, default: null },
  status: { type: String, required: true, enum: ["active", "released", "replaced"], default: "active" },
  releasedAt: { type: Date, default: null },
  releasedReason: { type: String, default: null },
  releasedBy: { type: String, default: null },
  revision: { type: Number, required: true, default: 1, min: 1 },
});
UserPhoneBindingSchema.index({ userId: 1 }, { unique: true, partialFilterExpression: { status: "active" } });
UserPhoneBindingSchema.index({ phoneHash: 1 }, { unique: true, partialFilterExpression: { status: "active" } });
UserPhoneBindingSchema.index({ phoneHash: 1, status: 1 });

export const PromotionRedemptionSchema = strictSchema(
  "promotion_redemptions",
  {
    promotionId: { type: String, required: true },
    userId: { type: String, required: true },
    phoneHash: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
    planId: { type: String, required: true, enum: ["student_plus", "teacher_pro"] },
    billingInterval: { type: String, required: true, enum: ["MONTHLY", "YEARLY"] },
    currency: { type: String, required: true, enum: ["VND"], default: "VND" },
    originalPriceVnd: { type: Number, required: true, min: 0 },
    discountAmountVnd: { type: Number, required: true, min: 0 },
    finalPriceVnd: { type: Number, required: true, min: 0 },
    status: { type: String, required: true, enum: ["redeemed", "revoked"], default: "redeemed" },
    activationKey: { type: String, required: true },
    redeemedAt: { type: Date, required: true },
    retentionUntil: { type: Date, required: true },
  },
  true,
);
PromotionRedemptionSchema.index({ promotionId: 1, userId: 1 }, { unique: true });
PromotionRedemptionSchema.index({ promotionId: 1, phoneHash: 1 }, { unique: true });
PromotionRedemptionSchema.index({ activationKey: 1 }, { unique: true });
PromotionRedemptionSchema.index({ retentionUntil: 1 }, { expireAfterSeconds: 0 });

export const PhoneRateLimitSchema = strictSchema(
  "phone_verification_limits",
  {
    key: { type: String, required: true },
    scope: { type: String, required: true, enum: ["user", "phone", "ip"] },
    sendCount24h: { type: Number, required: true, default: 0, min: 0 },
    windowStartedAt: { type: Date, required: true },
    lastSentAt: { type: Date, default: null },
    failedAttempts: { type: Number, required: true, default: 0, min: 0 },
    lockedUntil: { type: Date, default: null },
    expiresAt: { type: Date, required: true },
  },
  false,
);
PhoneRateLimitSchema.index({ key: 1 }, { unique: true });
PhoneRateLimitSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const PAYMENT_ORDER_STATUSES = [
  "PENDING",
  "PAID",
  "EXPIRED",
  "CANCELLED",
  "NEEDS_REVIEW",
] as const;
export type PaymentOrderStatus = typeof PAYMENT_ORDER_STATUSES[number];

export const PAYMENT_TX_STATUSES = [
  "RECEIVED",
  "PROCESSED",
  "NEEDS_REVIEW",
  "UNMATCHED",
  "IGNORED",
  "RECONCILED",
] as const;
export type PaymentTransactionStatus = typeof PAYMENT_TX_STATUSES[number];

export const PaymentOrderSchema = strictSchema("payment_orders", {
  userId: { type: String, required: true },
  userRole: { type: String, required: true, enum: ["student", "teacher"] },
  paymentCode: { type: String, required: true },
  idempotencyKey: { type: String, required: true },
  planId: { type: String, required: true, enum: ["student_plus", "teacher_pro"] },
  planName: { type: String, required: true },
  billingInterval: { type: String, required: true, enum: ["MONTHLY", "YEARLY"] },
  durationMonths: { type: Number, required: true, enum: [1, 12] },
  currency: { type: String, required: true, enum: ["VND"], default: "VND" },
  referencePriceVnd: { type: Number, required: true, min: 0 },
  standardPriceVnd: { type: Number, required: true, min: 0 },
  originalAmountVnd: { type: Number, required: true, min: 0 },
  discountAmountVnd: { type: Number, required: true, min: 0 },
  finalAmountVnd: { type: Number, required: true, min: 0 },
  welcomeOfferApplied: { type: Boolean, required: true, default: false },
  promotionId: { type: String, default: null },
  provider: { type: String, required: true, enum: ["sepay", "internal_trial"], default: "sepay" },
  environment: { type: String, required: true, enum: ["sandbox", "live"] },
  receivingBankName: { type: String, required: true },
  receivingAccountNumber: { type: String, required: true },
  receivingAccountName: { type: String, required: true },
  status: { type: String, required: true, enum: [...PAYMENT_ORDER_STATUSES], default: "PENDING" },
  reviewReason: { type: String, default: null },
  expiresAt: { type: Date, required: true },
  paidAt: { type: Date, default: null },
  cancelledAt: { type: Date, default: null },
  providerTransactionId: { type: String, default: null },
  subscriptionId: { type: String, default: null },
  revision: { type: Number, required: true, default: 1, min: 1 },
});
// NO TTL index on payment_orders — financial order history is never auto-deleted!
PaymentOrderSchema.index({ paymentCode: 1 }, { unique: true });
PaymentOrderSchema.index({ userId: 1, idempotencyKey: 1 }, { unique: true });
PaymentOrderSchema.index({ userId: 1, createdAt: -1, _id: -1 });
PaymentOrderSchema.index({ userId: 1, status: 1, expiresAt: -1 });
PaymentOrderSchema.index({ status: 1, createdAt: -1, _id: -1 });

export const PaymentTransactionSchema = strictSchema("payment_transactions", {
  provider: { type: String, required: true, enum: ["sepay"], default: "sepay" },
  environment: { type: String, required: true, enum: ["sandbox", "live"] },
  providerTransactionId: { type: String, required: true },
  referenceCode: { type: String, default: null },
  gateway: { type: String, required: true },
  accountNumberMasked: { type: String, required: true },
  receivingAccountHash: { type: String, default: null, match: /^[a-f0-9]{64}$/ },
  subAccountMasked: { type: String, default: null },
  transferType: { type: String, required: true, enum: ["in", "out"] },
  amountVnd: { type: Number, required: true, min: 1 },
  currency: { type: String, required: true, enum: ["VND"], default: "VND" },
  extractedPaymentCode: { type: String, default: null },
  contentSnippet: { type: String, default: "" },
  transactionTimestamp: { type: Date, required: true },
  paymentOrderId: { type: String, default: null },
  userId: { type: String, default: null },
  processingStatus: { type: String, required: true, enum: [...PAYMENT_TX_STATUSES] },
  reconciliationReason: { type: String, default: null },
  reconciledBy: { type: String, default: null },
  reconciledAt: { type: Date, default: null },
  reconcileNote: { type: String, default: null },
  payloadHash: { type: String, required: true },
  processedAt: { type: Date, required: true },
  revision: { type: Number, required: true, default: 1, min: 1 },
});
// NO TTL index on payment_transactions — bank audit & reconciliation records are permanent!
PaymentTransactionSchema.index({ provider: 1, environment: 1, providerTransactionId: 1 }, { unique: true });
PaymentTransactionSchema.index({ paymentOrderId: 1, createdAt: -1 });
PaymentTransactionSchema.index({ processingStatus: 1, createdAt: -1, _id: -1 });
PaymentTransactionSchema.index({ extractedPaymentCode: 1, createdAt: -1 });

export const RefundRequestSchema = strictSchema("refund_requests", {
  userId: { type: String, required: true, immutable: true },
  orderId: { type: String, required: true, immutable: true },
  transactionId: { type: String, required: true, immutable: true },
  subscriptionId: { type: String, required: true, immutable: true },
  environment: { type: String, required: true, enum: ["sandbox", "live"], immutable: true },
  amountVnd: { type: Number, required: true, min: 1, immutable: true },
  planId: { type: String, required: true, immutable: true },
  billingInterval: { type: String, required: true, immutable: true },
  reason: { type: String, required: true }, description: String,
  operationKey: { type: String, required: true },
  status: { type: String, required: true, enum: ["PENDING", "APPROVED", "REJECTED", "REFUNDED"] },
  active: { type: Boolean, required: true },
  initialSnapshot: { type: Schema.Types.Mixed, required: true, immutable: true },
  reviewedSnapshot: Schema.Types.Mixed,
  revision: { type: Number, required: true, default: 1 },
  reviewedBy: String, reviewedAt: Date, adminNote: String,
  settlementTransactionId: String, refundedAt: Date,
  timeline: { type: [new Schema({ at: Date, actorId: String, status: String, note: String }, { _id: false, strict: "throw", versionKey: false })], default: [] },
});
RefundRequestSchema.index({ orderId: 1 }, { unique: true, partialFilterExpression: { active: true } });
RefundRequestSchema.index({ transactionId: 1, active: 1 });
RefundRequestSchema.index({ userId: 1, operationKey: 1 }, { unique: true });
RefundRequestSchema.index({ userId: 1, createdAt: -1 });
RefundRequestSchema.index({ environment: 1, status: 1, createdAt: -1 });
RefundRequestSchema.index({ settlementTransactionId: 1 }, { unique: true, partialFilterExpression: { settlementTransactionId: { $type: "string" } } });

export const BILLING_MODELS = [
  { name: "RefundRequest", schema: RefundRequestSchema },
  { name: "Subscription", schema: SubscriptionSchema },
  { name: "UserPhoneBinding", schema: UserPhoneBindingSchema },
  { name: "PromotionRedemption", schema: PromotionRedemptionSchema },
  { name: "PhoneRateLimit", schema: PhoneRateLimitSchema },
  { name: "PaymentOrder", schema: PaymentOrderSchema },
  { name: "PaymentTransaction", schema: PaymentTransactionSchema },
] as const;

@Injectable()
export class BillingIndexesService implements OnApplicationBootstrap {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  async onApplicationBootstrap() {
    await this.ensure();
  }

  async ensure() {
    for (const { name } of BILLING_MODELS) {
      const model = this.connection.model(name);
      await model.createCollection();
      // Additive only — never drop/rebuild existing indexes.
      await model.createIndexes();
    }
    return this.verify();
  }

  async verify() {
    for (const { name } of BILLING_MODELS) {
      const model = this.connection.model(name);
      const actual = await model.listIndexes();
      for (const [key, options] of model.schema.indexes()) {
        const match = actual.find(idx => JSON.stringify(idx.key) === JSON.stringify(key));
        if (!match || Boolean(match.unique) !== Boolean(options.unique)) {
          throw new Error(`Billing index missing or incompatible: ${model.collection.name} ${JSON.stringify(key)}`);
        }
      }
    }
    return true;
  }
}
