import "reflect-metadata";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { test } from "node:test";
import mongoose from "mongoose";
import { BILLING_MODELS, BillingIndexesService } from "../dist/billing/billing.schemas.js";
import { BillingService } from "../dist/billing/billing.service.js";
import { computeSepaySignature, resolveSepayConfig } from "../dist/billing/sepay.utils.js";
import { chatEntitlement } from "../dist/chat/chat-store.js";
import { assertFixtureDatabase } from "../dist/database/database-config.js";
import { TransactionService } from "../dist/database/transaction.service.js";
import { UserSchema } from "../dist/users/schemas/user.schema.js";
import { UsersRepository } from "../dist/users/users.repository.js";

test(
  "SePay Payment Orders, Webhook Concurrency, State Machine, Renewal, and Admin Reconciliation (Atlas isolated DB)",
  { timeout: 120_000 },
  async t => {
    if (process.env.NODE_ENV === "production") throw new Error("Refusing fixture suite in production.");
    const envFile = new URL("../.env", import.meta.url);
    if (existsSync(envFile)) process.loadEnvFile(envFile);
    if (process.env.NODE_ENV === "production") throw new Error("Refusing production environment.");
    if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI required for live DB validation.");

    const dbName = `kazhen_test_spay_${Date.now().toString(36)}_${randomBytes(3).toString("hex")}`;
    assert.ok(dbName.length <= 38, `DB name too long: ${dbName}`);
    assert.notEqual(dbName, process.env.MONGODB_DB_NAME);
    assertFixtureDatabase(dbName, { NODE_ENV: "test", ENABLE_DB_FIXTURES: "true" });

    const connection = await mongoose
      .createConnection(process.env.MONGODB_URI, {
        dbName,
        autoCreate: false,
        autoIndex: false,
        serverSelectionTimeoutMS: 15_000,
      })
      .asPromise();

    let owned = false;
    try {
      assert.equal(connection.name, dbName);
      assert.deepEqual(await connection.db.listCollections().toArray(), []);
      owned = true;

      const UserModel = connection.model("User", UserSchema);
      for (const { name, schema } of BILLING_MODELS) {
        connection.model(name, schema);
      }
      await UserModel.createCollection();
      await UserModel.createIndexes();

      const billingIndexes = new BillingIndexesService(connection);
      await billingIndexes.ensure();
      assert.equal(await billingIndexes.verify(), true);

      // Verify ZERO TTL indexes exist on payment_orders and payment_transactions (spec §10)
      const orderIdxs = await connection.model("PaymentOrder").listIndexes();
      const txIdxs = await connection.model("PaymentTransaction").listIndexes();
      assert.equal(orderIdxs.some(idx => idx.expireAfterSeconds !== undefined), false);
      assert.equal(txIdxs.some(idx => idx.expireAfterSeconds !== undefined), false);

      const transactions = new TransactionService(connection);
      const usersRepo = new UsersRepository(UserModel);
      const billingService = new BillingService(
        connection,
        connection.model("Subscription"),
        connection.model("UserPhoneBinding"),
        connection.model("PromotionRedemption"),
        connection.model("PhoneRateLimit"),
        usersRepo,
        transactions,
        connection.model("PaymentOrder"),
        connection.model("PaymentTransaction"),
      );

      const TEST_WEBHOOK_SECRET = "sepay_isolated_fixture_hmac_secret_32b!";
      const TEST_BANK_ACC = "0998877665";
      billingService.setSepayConfigForTesting(() =>
        resolveSepayConfig({
          NODE_ENV: "test",
          SEPAY_ENABLED: "true",
          SEPAY_ENVIRONMENT: "sandbox",
          SEPAY_BANK_NAME: "MB",
          SEPAY_ACCOUNT_NUMBER: TEST_BANK_ACC,
          SEPAY_ACCOUNT_NAME: "KAZHEN TEST ACCOUNT",
          SEPAY_PAYMENT_PREFIX: "KZ",
          SEPAY_WEBHOOK_SECRET: TEST_WEBHOOK_SECRET,
          SEPAY_ORDER_EXPIRY_MINUTES: "15",
          SEPAY_WEBHOOK_TOLERANCE_SECONDS: "300",
        }),
      );

      const clerkDirectory = new Map();
      billingService.setAccountLookupForTesting(async userId => {
        const entry = clerkDirectory.get(userId);
        if (!entry) throw new Error(`Missing Clerk mock for ${userId}`);
        return entry;
      });

      const seedUser = async (id, role, displayName, clerk = {}) => {
        await UserModel.create({
          clerkUserId: id,
          role,
          displayName,
          locale: "vi",
          status: "active",
        });
        clerkDirectory.set(id, {
          fullName: displayName,
          email: `${id}@example.test`,
          emailVerified: true,
          phone: "",
          phoneVerified: false,
          verifiedPhones: [],
          active: true,
          ...clerk,
        });
      };

      const sendSignedWebhook = async (payloadObj, now = new Date()) => {
        const rawStr = JSON.stringify(payloadObj);
        const rawBody = Buffer.from(rawStr, "utf8");
        const ts = String(Math.floor(now.getTime() / 1000));
        const sig = computeSepaySignature(TEST_WEBHOOK_SECRET, ts, rawBody);
        return billingService.handleSepayWebhook({
          rawBody,
          contentType: "application/json",
          signatureHeader: sig,
          timestampHeader: ts,
          now,
        });
      };

      // 1. Order Creation Deduplication, Role Protection, Welcome Offer Payment & Concurrent Identical Webhooks
      await t.test("Student Plus Welcome Offer order, deduplication, concurrent identical webhooks & renewal", async () => {
        await seedUser("stu_pay_1", "student", "Nguyễn Hoàng Minh", {
          phone: "+84911222333",
          phoneVerified: true,
          verifiedPhones: [{ id: "idn_s1", phoneNumber: "+84911222333" }],
        });
        await billingService.bindVerifiedPhone("stu_pay_1", "0911222333");

        // Student CANNOT buy Teacher Pro (403 ROLE_PLAN_MISMATCH)
        await assert.rejects(
          () => billingService.createPaymentOrder("stu_pay_1", { planId: "teacher_pro", billingInterval: "MONTHLY" }),
          err => err.getStatus() === 403 && err.getResponse().code === "ROLE_PLAN_MISMATCH",
        );

        const t0 = new Date("2026-07-02T04:00:00.000Z"); // 11:00:00 VN time

        // Double-click / multi-tab order creation reuses the exact same PENDING order!
        const [o1, o2] = await Promise.all([
          billingService.createPaymentOrder(
            "stu_pay_1",
            { planId: "student_plus", billingInterval: "MONTHLY", idempotencyKey: "idem_stu_1" },
            t0,
          ),
          billingService.createPaymentOrder(
            "stu_pay_1",
            { planId: "student_plus", billingInterval: "MONTHLY", idempotencyKey: "idem_stu_1" },
            t0,
          ),
        ]);
        assert.equal(o1.order.id, o2.order.id);
        assert.equal(o1.order.finalAmountVnd, 13_350, "Welcome Offer -85% applied server-side");
        assert.equal(o1.order.welcomeOfferApplied, true);
        assert.ok(o1.order.bankTransfer.qrImageUrl.includes("amount=13350"));
        assert.ok(o1.order.bankTransfer.qrImageUrl.includes(`des=${o1.order.paymentCode}`));

        // Second call WITHOUT idempotencyKey while order is active also reuses existing equivalent PENDING order
        const o3 = await billingService.createPaymentOrder(
          "stu_pay_1",
          { planId: "student_plus", billingInterval: "MONTHLY" },
          t0,
        );
        assert.equal(o3.order.id, o1.order.id);
        assert.equal(o3.reused, true);

        // Concurrent identical webhooks from SePay (same id = 100001) -> ONLY 1 subscription, 1 redemption, 1 tx!
        const webhookPayload = {
          id: 100001,
          gateway: "MBBank",
          transactionDate: "2026-07-02 11:05:00", // +5m after t0 (within 15m window)
          accountNumber: TEST_BANK_ACC,
          subAccount: null,
          code: o1.order.paymentCode,
          content: `${o1.order.paymentCode} thanh toan`,
          transferType: "in",
          transferAmount: 13_350,
          referenceCode: "FT100001",
        };
        const [w1, w2, w3] = await Promise.all([
          sendSignedWebhook(webhookPayload, new Date("2026-07-02T04:05:02.000Z")),
          sendSignedWebhook(webhookPayload, new Date("2026-07-02T04:05:02.000Z")),
          sendSignedWebhook(webhookPayload, new Date("2026-07-02T04:05:02.000Z")),
        ]);
        assert.equal(w1.success, true);
        assert.equal(w2.success, true);
        assert.equal(w3.success, true);

        const orderAfter = await billingService.getUserPaymentOrder("stu_pay_1", o1.order.id, new Date("2026-07-02T04:05:05.000Z"));
        assert.equal(orderAfter.order.status, "PAID");
        assert.equal(await connection.model("Subscription").countDocuments({ userId: "stu_pay_1" }), 1);
        assert.equal(await connection.model("PromotionRedemption").countDocuments({ userId: "stu_pay_1" }), 1);
        assert.equal(await connection.model("PaymentTransaction").countDocuments({ providerTransactionId: "100001" }), 1);

        // AI Tutor entitlement is immediately active without resetting or multiplying credits
        const aiDoc = await connection.db.collection("ai_chat_accounts").findOne({ _id: "stu_pay_1" });
        const ent = chatEntitlement(aiDoc, new Date("2026-07-02T04:06:00.000Z"));
        assert.equal(ent.paid, true);
        assert.equal(ent.plan.id, "student_plus");
        assert.equal(ent.remaining, 100);

        // Second DIFFERENT bank transaction arriving for the same ALREADY-PAID order -> NEEDS_REVIEW (no double extension!)
        const dupOrderTx = await sendSignedWebhook(
          {
            ...webhookPayload,
            id: 100002,
            referenceCode: "FT100002",
          },
          new Date("2026-07-02T04:06:00.000Z"),
        );
        assert.equal(dupOrderTx.status, "NEEDS_REVIEW");
        const subBeforeRenewal = await connection.model("Subscription").findOne({ userId: "stu_pay_1" }).lean();
        assert.equal(subBeforeRenewal.expiresAt.toISOString(), "2026-08-02T04:05:02.000Z");

        // Manual Renewal while active: new order gets standard price (89,000 VND, no double Welcome Offer!) and extends from current expiresAt!
        const renewOrder = await billingService.createPaymentOrder(
          "stu_pay_1",
          { planId: "student_plus", billingInterval: "MONTHLY" },
          new Date("2026-07-20T04:00:00.000Z"),
        );
        assert.equal(renewOrder.order.finalAmountVnd, 89_000);
        assert.equal(renewOrder.order.welcomeOfferApplied, false);

        const renewWebhook = await sendSignedWebhook(
          {
            id: 100003,
            gateway: "MBBank",
            transactionDate: "2026-07-20 11:02:00",
            accountNumber: TEST_BANK_ACC,
            subAccount: null,
            code: renewOrder.order.paymentCode,
            content: `${renewOrder.order.paymentCode} gia han`,
            transferType: "in",
            transferAmount: 89_000,
            referenceCode: "FT100003",
          },
          new Date("2026-07-20T04:02:05.000Z"),
        );
        assert.equal(renewWebhook.status, "PROCESSED");

        const subAfterRenewal = await connection.model("Subscription").findOne({ userId: "stu_pay_1" }).lean();
        // Extended +1 calendar month from 2026-08-02 -> 2026-09-02 (zero days lost!)
        assert.equal(subAfterRenewal.expiresAt.toISOString(), "2026-09-02T04:05:02.000Z");
        assert.equal(subAfterRenewal.renewalHistory.length, 1);
      });

      // 2. Teacher Pro Yearly Payment, Delayed Webhook on Valid Transfer, Underpayment, Overpayment, Wrong Account, Outgoing, Cancelled & Reconciliation
      await t.test("Teacher Pro Yearly, delayed webhook vs late transfer, discrepancies & Admin reconciliation", async () => {
        await seedUser("tea_pay_1", "teacher", "Cô Trần Thu Hà");

        // Delayed webhook policy (spec §16): User transfers AT 11:10 (within 11:00..11:15 window),
        // order auto-expires at 11:16, SePay webhook arrives delayed at 11:20 -> MUST SUCCEED & ACTIVATE!
        const tOrder = new Date("2026-08-01T04:00:00.000Z"); // 11:00 VN
        const teaYearly = await billingService.createPaymentOrder(
          "tea_pay_1",
          { planId: "teacher_pro", billingInterval: "YEARLY" },
          tOrder,
        );
        assert.equal(teaYearly.order.finalAmountVnd, 1_990_000);

        // Trigger read after expiry (11:16 VN) so order status in DB becomes EXPIRED
        const afterExpiryRead = await billingService.getUserPaymentOrder(
          "tea_pay_1",
          teaYearly.order.id,
          new Date("2026-08-01T04:16:00.000Z"),
        );
        assert.equal(afterExpiryRead.order.status, "EXPIRED");

        // Delayed webhook arrives at 11:20 VN, but transactionDate was 11:10 VN (before 11:15 expiry!)
        const delayedRes = await sendSignedWebhook(
          {
            id: 200001,
            gateway: "MBBank",
            transactionDate: "2026-08-01 11:10:00",
            accountNumber: TEST_BANK_ACC,
            subAccount: null,
            code: teaYearly.order.paymentCode,
            content: teaYearly.order.paymentCode,
            transferType: "in",
            transferAmount: 1_990_000,
            referenceCode: "FT200001",
          },
          new Date("2026-08-01T04:20:00.000Z"),
        );
        assert.equal(delayedRes.status, "PROCESSED", "Valid in-window transfer with delayed webhook must activate");
        const teaSub = await billingService.getEffectiveSubscription("tea_pay_1", new Date("2026-08-01T04:21:00.000Z"));
        assert.equal(teaSub.paid, true);
        assert.equal(teaSub.planId, "teacher_pro");
        assert.deepEqual(teaSub.classroomLimits, { maxClasses: null, maxStudentsPerClass: null });

        // Abnormal bank events: underpayment, overpayment, wrong account, outgoing, missing code, cancelled order, late transfer
        await seedUser("stu_edge", "student", "Lê Văn Bình");

        // Underpayment -> NEEDS_REVIEW, NOT PAID
        const underOrd = await billingService.createPaymentOrder(
          "stu_edge",
          { planId: "student_plus", billingInterval: "MONTHLY", idempotencyKey: "edge_under" },
          tOrder,
        );
        const underRes = await sendSignedWebhook(
          {
            id: 200002,
            gateway: "MBBank",
            transactionDate: "2026-08-01 11:03:00",
            accountNumber: TEST_BANK_ACC,
            subAccount: null,
            code: underOrd.order.paymentCode,
            content: underOrd.order.paymentCode,
            transferType: "in",
            transferAmount: 50_000, // < 89,000
            referenceCode: "FT200002",
          },
          new Date("2026-08-01T04:03:05.000Z"),
        );
        assert.equal(underRes.status, "NEEDS_REVIEW");
        assert.equal((await billingService.getEffectiveSubscription("stu_edge", new Date("2026-08-01T04:04:00.000Z"))).paid, false);

        // Overpayment -> NEEDS_REVIEW, NOT PAID automatically
        const overOrd = await billingService.createPaymentOrder(
          "stu_edge",
          { planId: "student_plus", billingInterval: "MONTHLY", idempotencyKey: "edge_over" },
          tOrder,
        );
        const overRes = await sendSignedWebhook(
          {
            id: 200003,
            gateway: "MBBank",
            transactionDate: "2026-08-01 11:04:00",
            accountNumber: TEST_BANK_ACC,
            subAccount: null,
            code: overOrd.order.paymentCode,
            content: overOrd.order.paymentCode,
            transferType: "in",
            transferAmount: 100_000, // > 89,000
            referenceCode: "FT200003",
          },
          new Date("2026-08-01T04:04:05.000Z"),
        );
        assert.equal(overRes.status, "NEEDS_REVIEW");

        // Outgoing bank transaction -> IGNORED
        const outRes = await sendSignedWebhook(
          {
            id: 200004,
            gateway: "MBBank",
            transactionDate: "2026-08-01 11:05:00",
            accountNumber: TEST_BANK_ACC,
            subAccount: null,
            code: null,
            content: "Rut tien",
            transferType: "out",
            transferAmount: 89_000,
            referenceCode: "FT200004",
          },
          new Date("2026-08-01T04:05:05.000Z"),
        );
        assert.equal(outRes.status, "IGNORED");

        // Wrong receiving bank account -> NEEDS_REVIEW
        const wrongAccRes = await sendSignedWebhook(
          {
            id: 200005,
            gateway: "MBBank",
            transactionDate: "2026-08-01 11:06:00",
            accountNumber: "9999999999",
            subAccount: null,
            code: overOrd.order.paymentCode,
            content: overOrd.order.paymentCode,
            transferType: "in",
            transferAmount: 89_000,
            referenceCode: "FT200005",
          },
          new Date("2026-08-01T04:06:05.000Z"),
        );
        assert.equal(wrongAccRes.status, "NEEDS_REVIEW");

        // Missing payment code (user forgot transfer content) -> UNMATCHED, then Admin manually reconciles against real order!
        const manualOrd = await billingService.createPaymentOrder(
          "stu_edge",
          { planId: "student_plus", billingInterval: "MONTHLY", idempotencyKey: "edge_manual" },
          tOrder,
        );
        const unmatchedRes = await sendSignedWebhook(
          {
            id: 200006,
            gateway: "MBBank",
            transactionDate: "2026-08-01 11:07:00",
            accountNumber: TEST_BANK_ACC,
            subAccount: null,
            code: null,
            content: "Le Van Binh chuyen khoan quen ghi ma",
            transferType: "in",
            transferAmount: 89_000,
            referenceCode: "FT200006",
          },
          new Date("2026-08-01T04:07:05.000Z"),
        );
        assert.equal(unmatchedRes.status, "UNMATCHED");

        const underTxDoc = await connection.model("PaymentTransaction").findOne({ providerTransactionId: "200002" }).lean();
        const unmatchedTxDoc = await connection.model("PaymentTransaction").findOne({ providerTransactionId: "200006" }).lean();

        // Admin CANNOT activate an underpaid transaction even via manual reconciliation!
        await assert.rejects(
          () =>
            transactions.run(session =>
              billingService.adminReconcileTransactionInSession({
                transactionId: String(underTxDoc._id),
                paymentOrderId: underOrd.order.id,
                action: "approve_and_activate",
                actorId: "admin_ops_1",
                reason: "Attempt to activate underpaid order",
                session,
              }),
            ),
          err => err.getStatus() === 409 && err.getResponse().code === "PAYMENT_UNDERPAYMENT_CANNOT_ACTIVATE",
        );

        // Admin CAN mark underpaid transaction resolved without activating Premium
        const resolvedNoPlan = await transactions.run(session =>
          billingService.adminReconcileTransactionInSession({
            transactionId: String(underTxDoc._id),
            action: "mark_resolved",
            actorId: "admin_ops_1",
            reason: "Refunded underpayment to student bank account",
            session,
          }),
        );
        assert.equal(resolvedNoPlan.result.activated, false);

        // Admin reconciles the 89,000 VND UNMATCHED transaction with manualOrd -> activates Student Plus atomically!
        const reconciledOk = await transactions.run(session =>
          billingService.adminReconcileTransactionInSession({
            transactionId: String(unmatchedTxDoc._id),
            paymentOrderId: manualOrd.order.id,
            action: "approve_and_activate",
            actorId: "admin_ops_1",
            reason: "Verified bank FT200006 receipt from student support email",
            session,
          }),
        );
        assert.equal(reconciledOk.result.activated, true);
        assert.equal((await billingService.getEffectiveSubscription("stu_edge")).paid, true);

        // Admin payments overview reports accurate revenue (excluding pending, unmatched, and resolved-without-activation!)
        const adminOverview = await billingService.adminGetPaymentsOverview("sandbox");
        // Confirmed paid orders: stu_pay_1 (13,350 + 89,000) + tea_pay_1 (1,990,000) + stu_edge (89,000) = 2,181,350 VND
        assert.equal(adminOverview.confirmedPaymentsCount, 4);
        assert.equal(adminOverview.confirmedRevenueVnd, 2_181_350);
      });
    } finally {
      if (owned && connection.name === dbName && /^kazhen_test_spay_[a-z0-9]+_[a-f0-9]{6}$/.test(dbName)) {
        await connection.dropDatabase();
        assert.deepEqual(await connection.db.listCollections().toArray(), []);
      }
      await connection.close();
    }
  },
);
