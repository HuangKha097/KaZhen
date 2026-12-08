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
  activationKey: { type: String, required: true },
  revision: { type: Number, required: true, default: 1, min: 1 },
});
SubscriptionSchema.index({ activationKey: 1 }, { unique: true });
SubscriptionSchema.index({ userId: 1 }, { unique: true, partialFilterExpression: { status: "active" } });
SubscriptionSchema.index({ userId: 1, expiresAt: -1 });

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

export const BILLING_MODELS = [
  { name: "Subscription", schema: SubscriptionSchema },
  { name: "UserPhoneBinding", schema: UserPhoneBindingSchema },
  { name: "PromotionRedemption", schema: PromotionRedemptionSchema },
  { name: "PhoneRateLimit", schema: PhoneRateLimitSchema },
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
