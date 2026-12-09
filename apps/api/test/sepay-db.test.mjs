import "reflect-metadata";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import mongoose from "mongoose";
import { BILLING_MODELS, BillingIndexesService } from "../dist/billing/billing.schemas.js";
import { AdminOpsService } from "../dist/admin/admin-ops.service.js";
import { BillingService } from "../dist/billing/billing.service.js";
import { computeSepaySignature, resolveSepayConfig } from "../dist/billing/sepay.utils.js";
import { chatEntitlement } from "../dist/chat/chat-store.js";
import { assertFixtureDatabase } from "../dist/database/database-config.js";
import { TransactionService } from "../dist/database/transaction.service.js";
import { NotificationSchema, NotificationRecipientSchema } from "../dist/notifications/notification.schemas.js";
import { NotificationService } from "../dist/notifications/notification.service.js";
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
    assertFixtureDatabase(dbName);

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
      const notificationModel = connection.model("Notification", NotificationSchema);
      const notifications = new NotificationService(connection, notificationModel, connection.model("NotificationRecipient", NotificationRecipientSchema), transactions);
      await notifications.onApplicationBootstrap();
      const usersRepo = new UsersRepository(UserModel);
      const billingService = new BillingService(
        connection,
        connection.model("Subscription"),
        connection.model("UserPhoneBinding"),
        connection.model("PromotionRedemption"),
        usersRepo,
        transactions,
        connection.model("PaymentOrder"),
        connection.model("PaymentTransaction"),
        notifications,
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

      const seedUser = async (id, role, displayName) => UserModel.create({ clerkUserId: id, role, displayName });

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

      await t.test("Authenticated SePay connectivity probe creates no financial, subscription, or credit records", async () => {
        const collections = ["payment_orders","payment_transactions","subscriptions","promotion_redemptions","ai_chat_accounts","notifications","notification_recipients"];
        const before = await Promise.all(collections.map(name=>connection.db.collection(name).countDocuments()));
        const probe = JSON.parse(readFileSync(new URL("./fixtures/sepay-connection-test.json",import.meta.url),"utf8"));
        assert.equal((await sendSignedWebhook(probe)).status,"CONNECTIVITY_TEST");
        assert.equal((await sendSignedWebhook({...probe,transactionDate:"2026-12-09 11:39:43",referenceCode:"TEST1796791183"})).status,"CONNECTIVITY_TEST");
        assert.deepEqual(await Promise.all(collections.map(name=>connection.db.collection(name).countDocuments())),before);
      });

      // 1. Order Creation Deduplication, Role Protection, Phone-free Payment & Concurrent Identical Webhooks
      await t.test("Student Plus order without a phone, deduplication, concurrent identical webhooks & renewal", async () => {
        await seedUser("stu_pay_1", "student", "Nguyễn Hoàng Minh");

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
        assert.equal(o1.order.finalAmountVnd, 89_000, "Standard price without a phone");
        assert.equal(o1.order.welcomeOfferApplied, false);
        assert.ok(o1.order.bankTransfer.qrImageUrl.includes("amount=89000"));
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
          transferAmount: 89_000,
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
        assert.equal(await connection.model("PromotionRedemption").countDocuments({ userId: "stu_pay_1" }), 0);
        assert.equal(await connection.model("PaymentTransaction").countDocuments({ providerTransactionId: "100001" }), 1);
        const billingEvent = { eventKey: `billing.payment:${o1.order.id}` };
        assert.equal(await notificationModel.countDocuments(billingEvent), 1);
        await notifications.maintain();
        const delivered = await notifications.inbox((await usersRepo.findByClerkId("stu_pay_1"))._id, { page: 1, limit: 10 });
        assert.equal(delivered.data.filter(note => note.type === "BILLING").length, 1);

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
        assert.equal(await notificationModel.countDocuments({ type: "BILLING" }), 1);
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
        const wrongAccountTx = await connection.model("PaymentTransaction").findOne({ providerTransactionId: "200005" }).lean();
        await assert.rejects(() => transactions.run(session => billingService.adminReconcileTransactionInSession({
          transactionId: String(wrongAccountTx._id), paymentOrderId: overOrd.order.id,
          action: "approve_and_activate", actorId: "admin_ops_1", reason: "Wrong receiver must never grant a subscription", session,
        })), err => err.getResponse().code === "PAYMENT_RECEIVING_ACCOUNT_MISMATCH");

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
        const audit = { mutate: async ({ work }) => (await transactions.run(work)).result };
        const admin = new AdminOpsService(connection, undefined, undefined, undefined, audit, undefined, undefined, undefined, undefined, undefined, billingService);
        const reconciledOk = await admin.reconcilePaymentTransaction(String(unmatchedTxDoc._id), { actorId: "admin_ops_1" }, {
          paymentOrderId: manualOrd.order.id,
          action: "approve_and_activate",
          reason: "Verified bank FT200006 receipt from student support email",
          operationKey: "fixture-reconciliation",
        });
        assert.equal(reconciledOk.activated, true);
        assert.equal((await billingService.getEffectiveSubscription("stu_edge")).paid, true);
        const notice = { eventKey: `billing.payment:${manualOrd.order.id}`, targetUserKey: "stu_edge" };
        assert.equal(await notificationModel.countDocuments(notice), 1);
        assert.equal((await sendSignedWebhook({
          id: 200006, gateway: "MBBank", transactionDate: "2026-08-01 11:07:00", accountNumber: TEST_BANK_ACC,
          code: null, content: "Le Van Binh chuyen khoan quen ghi ma", transferType: "in", transferAmount: 89_000, referenceCode: "FT200006",
        }, new Date("2026-08-01T04:07:05.000Z"))).duplicate, true);
        assert.equal(await notificationModel.countDocuments(notice), 1);

        // Admin payments overview reports accurate revenue (excluding pending, unmatched, and resolved-without-activation!)
        const adminOverview = await billingService.adminGetPaymentsOverview("sandbox");
        // Three 89,000 VND payments and one annual Teacher Pro payment.
        assert.equal(adminOverview.confirmedPaymentsCount, 4);
        assert.equal(adminOverview.confirmedRevenueVnd, 3 * 89_000 + 1_990_000);
      });
      await t.test("Rollback after subscription write, retry, immutable order price, BOLA, and no credit reset", async () => {
        await seedUser("stu_atomic", "student", "Nguyễn Văn An");
        const now = new Date();
        const created = await billingService.createPaymentOrder("stu_atomic", {planId:"student_plus", billingInterval:"MONTHLY", idempotencyKey:"atomic_order_key"}, now);
        await assert.rejects(() => billingService.getUserPaymentOrder("other_user", created.order.id), err => err.getStatus() === 404);
        await assert.rejects(() => billingService.cancelUserPaymentOrder("other_user", created.order.id), err => err.getStatus() === 404);
        // Emulate a previously issued price snapshot; never accept an amount from the client.
        await connection.model("PaymentOrder").updateOne({_id:created.order.id}, {$set:{originalAmountVnd:88_000,finalAmountVnd:88_000}});
        await connection.db.collection("ai_chat_accounts").insertOne({_id:"stu_atomic", paidUsed:37, trial:4});
        const payload = {id:300001,gateway:"MBBank",transactionDate:now.toISOString(),accountNumber:TEST_BANK_ACC,code:created.order.paymentCode,content:"fixture narrative",transferType:"in",transferAmount:88_000};
        const model = connection.model("Subscription");
        const originalCreate = model.create;
        model.create = async function (...args) { await originalCreate.apply(this,args); throw new Error("Injected database write failure"); };
        try {
          await assert.rejects(() => sendSignedWebhook(payload,now), /Injected database write failure/);
        } finally { model.create = originalCreate; }
        assert.equal(await model.countDocuments({userId:"stu_atomic"}),0);
        assert.equal(await connection.model("PaymentTransaction").countDocuments({providerTransactionId:"300001"}),0);
        assert.equal((await billingService.getUserPaymentOrder("stu_atomic",created.order.id,now)).order.status,"PENDING");
        assert.equal((await sendSignedWebhook(payload,now)).status,"PROCESSED");
        const subscription = await model.findOne({userId:"stu_atomic"}).lean();
        assert.equal(subscription.finalPriceVnd,88_000);
        const credits = await connection.db.collection("ai_chat_accounts").findOne({_id:"stu_atomic"});
        assert.equal(credits.paidUsed,37);
        assert.equal(credits.trial,4);
        const tx = await connection.model("PaymentTransaction").findOne({providerTransactionId:"300001"}).lean();
        assert.equal(tx.contentSnippet, "");
      });

      await t.test("Cancelled/expired/before-creation/future transfers never auto-activate; delayed in-window transfers already covered", async () => {
        await seedUser("stu_windows", "student", "Nguyễn Văn Bình");
        const now = new Date();
        for (const [i,kind] of ["cancelled","expired","before","future","unknown"].entries()) {
          const created = await billingService.createPaymentOrder("stu_windows",{planId:"student_plus",billingInterval:"MONTHLY",idempotencyKey:`window_case_${kind}`},now);
          if (kind === "cancelled") await billingService.cancelUserPaymentOrder("stu_windows",created.order.id,now);
          const transferAt = kind === "expired" ? new Date(created.order.expiresAt) : new Date(now.getTime() + (kind === "before" ? -60_000 : kind === "future" ? 600_000 : 0));
          const res = await sendSignedWebhook({id:310000+i,gateway:"MBBank",transactionDate:transferAt.toISOString(),accountNumber:TEST_BANK_ACC,code:kind === "unknown" ? "KZUNKNOWN8" : created.order.paymentCode,transferType:"in",transferAmount:89_000}, kind === "expired" ? transferAt : now);
          assert.equal(res.status,kind === "unknown" ? "UNMATCHED" : "NEEDS_REVIEW",kind);
        }
        assert.equal(await connection.model("Subscription").countDocuments({userId:"stu_windows"}),0);
      });

      await t.test("SePay purchase during a grant preserves remaining days and cannot be revoked as a promotion", async () => {
        const userId = "stu_offer";
        await seedUser(userId, "student", "Nguyễn Văn Cường");
        const { result: grant } = await transactions.run(session => billingService.grantPromotionInSession({
          userId, planId: "student_plus", durationDays: 7, actorId: "admin_fixture", reason: "Promotion fixture", activationKey: "offer_then_paid",
        }, session));
        assert.equal(await connection.model("PaymentOrder").countDocuments({ userId }), 0);
        const now = new Date();
        const { order } = await billingService.createPaymentOrder(userId, { planId: "student_plus", billingInterval: "MONTHLY" }, now);
        const paid = await sendSignedWebhook({ id: 315001, gateway: "MBBank", transactionDate: now.toISOString(), accountNumber: TEST_BANK_ACC, code: order.paymentCode, transferType: "in", transferAmount: 89000 }, now);
        assert.equal(paid.status, "PROCESSED");
        const effective = await billingService.getEffectiveSubscription(userId);
        assert.equal(effective.paid, true);
        assert.ok(effective.expiresAt > grant.expiresAt);
        await assert.rejects(() => transactions.run(session => billingService.revokePromotionInSession(userId, grant.id, "admin_fixture", "Cannot revoke paid plan", session)), e => e.getStatus() === 404);
        await assert.rejects(() => transactions.run(session => billingService.grantPromotionInSession({
          userId, planId: "student_plus", durationDays: 7, actorId: "admin_fixture", reason: "Paid users are protected", activationKey: "paid_cannot_receive_grant",
        }, session)), e => e.getResponse().code === "ACTIVE_SUBSCRIPTION_EXISTS");
        assert.equal((await billingService.getEffectiveSubscription(userId)).expiresAt.getTime(), effective.expiresAt.getTime());
      });

      await t.test("Sandbox/live isolation for ownership, webhook matching, admin reconciliation and default revenue", async () => {
        await seedUser("stu_isolation", "student", "Nguyễn Văn Dũng");
        const now = new Date();
        const order = await billingService.createPaymentOrder("stu_isolation",{planId:"student_plus",billingInterval:"MONTHLY",idempotencyKey:"isolated_sandbox_key"},now);
        const sandboxConfig = billingService.getSepayConfig();
        billingService.setSepayConfigForTesting(() => ({...sandboxConfig,environment:"live"}));
        try {
          await assert.rejects(() => billingService.getUserPaymentOrder("stu_isolation",order.order.id,now),err=>err.getStatus() === 404);
          await assert.rejects(() => billingService.createPaymentOrder("stu_isolation",{planId:"student_plus",billingInterval:"MONTHLY",idempotencyKey:"isolated_sandbox_key"},now),err=>err.getResponse().code === "OPERATION_KEY_CONFLICT");
          assert.equal((await billingService.listUserPaymentOrders("stu_isolation",{})).data.length,0);
          assert.equal((await sendSignedWebhook({id:320001,gateway:"MBBank",transactionDate:now.toISOString(),accountNumber:TEST_BANK_ACC,code:order.order.paymentCode,transferType:"in",transferAmount:89_000},now)).status,"UNMATCHED");
          const tx = await connection.model("PaymentTransaction").findOne({providerTransactionId:"320001",environment:"live"}).lean();
          await assert.rejects(() => transactions.run(session=>billingService.adminReconcileTransactionInSession({transactionId:String(tx._id),paymentOrderId:order.order.id,action:"approve_and_activate",actorId:"admin_ops_1",reason:"Must not cross environments",session})),err=>err.getResponse().code === "PAYMENT_ENVIRONMENT_MISMATCH");
          assert.equal((await billingService.adminGetPaymentsOverview()).confirmedRevenueVnd,0);
        } finally { billingService.setSepayConfigForTesting(() => sandboxConfig); }
      });

      await t.test("Two historical discounted orders honor snapshot pricing without redeeming twice", async () => {
        await seedUser("stu_offer_paid", "student", "Nguyễn Văn Hùng", {phone:"+84911222555",phoneVerified:true,verifiedPhones:[{id:"phone_paid_offer",phoneNumber:"+84911222555"}]});
        const now = new Date();
        const first = await billingService.createPaymentOrder("stu_offer_paid",{planId:"student_plus",billingInterval:"MONTHLY",idempotencyKey:"offer_payment_first"},now);
        await connection.model("PaymentOrder").updateOne({_id:first.order.id},{$set:{expiresAt:new Date(now.getTime()+90_000)}});
        const second = await billingService.createPaymentOrder("stu_offer_paid",{planId:"student_plus",billingInterval:"MONTHLY",idempotencyKey:"offer_payment_second"},now);
        assert.notEqual(first.order.id,second.order.id);
        await connection.model("PaymentOrder").updateMany({ _id: { $in: [first.order.id, second.order.id] } }, { $set: { finalAmountVnd: 13_350, discountAmountVnd: 75_650, welcomeOfferApplied: true, promotionId: "welcome_offer_v1" } });
        const results = await Promise.all([first,second].map((created,i)=>sendSignedWebhook({id:330001+i,gateway:"MBBank",transactionDate:now.toISOString(),accountNumber:TEST_BANK_ACC,code:created.order.paymentCode,transferType:"in",transferAmount:13_350},now)));
        assert.deepEqual(results.map(r=>r.status).sort(),["NEEDS_REVIEW","PROCESSED"]);
        assert.equal(await connection.model("PromotionRedemption").countDocuments({userId:"stu_offer_paid"}),0);
        const sub = await connection.model("Subscription").findOne({userId:"stu_offer_paid"}).lean();
        assert.equal(sub.renewalHistory.length,0);
        assert.equal(sub.finalPriceVnd, 13_350);
        assert.equal(sub.welcomeOfferApplied, true);
        assert.equal(await connection.model("PaymentTransaction").countDocuments({providerTransactionId:{$in:["330001","330002"]}}),2);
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
