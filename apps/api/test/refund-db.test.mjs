import "reflect-metadata";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { test } from "node:test";
import mongoose from "mongoose";
import { NestFactory } from "@nestjs/core";
import { BILLING_MODELS, BillingIndexesService } from "../dist/billing/billing.schemas.js";
import { ADMIN_MODELS, AdminIndexesService } from "../dist/admin/admin.schemas.js";
import { AdminAuditService, AdminAuditRepository } from "../dist/admin/admin-audit.service.js";
import { BillingService } from "../dist/billing/billing.service.js";
import { RefundService } from "../dist/billing/refund.service.js";
import { computeSepaySignature, resolveSepayConfig } from "../dist/billing/sepay.utils.js";
import { ChatStore, chatEntitlement } from "../dist/chat/chat-store.js";
import { assertFixtureDatabase } from "../dist/database/database-config.js";
import { TransactionService } from "../dist/database/transaction.service.js";
import { NotificationSchema, NotificationRecipientSchema } from "../dist/notifications/notification.schemas.js";
import { NotificationService } from "../dist/notifications/notification.service.js";
import { UserSchema } from "../dist/users/schemas/user.schema.js";
import { UsersRepository } from "../dist/users/users.repository.js";
import { LearningClassSchema } from "../dist/classes/schemas/class.schema.js";
import { ClassMembershipSchema } from "../dist/classes/schemas/membership.schema.js";
import { LessonSchema } from "../dist/lessons/schemas/lesson.schema.js";
import { classroomLimitsForPlan } from "../dist/billing/plan-catalog.js";
import { HybridStore } from "../dist/pdf-review/hybrid-store.js";
import { AdminHybridController } from "../dist/admin/admin-hybrid.controller.js";
import { AdminOpsService } from "../dist/admin/admin-ops.service.js";

test("Refund replica-set transactions, holds, settlement, replay, audit and notifications", { timeout: 180000 }, async t => {
  if (process.env.NODE_ENV === "production") throw new Error("No production fixtures");
  const envFile = new URL("../.env", import.meta.url);
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  if (process.env.NODE_ENV === "production") throw new Error("No production fixtures");
  const dbName = `kazhen_test_rfd_${randomBytes(7).toString("hex")}`;
  assertFixtureDatabase(dbName);
  assert.ok(Buffer.byteLength(dbName) <= 38);
  assert.notEqual(dbName, process.env.MONGODB_DB_NAME);
  const c = await mongoose.createConnection(process.env.MONGODB_URI, { dbName, autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 15000 }).asPromise();
  let owned = false;
  let app;
  const originalDb = process.env.MONGODB_DB_NAME;
  try {
    assert.deepEqual(await c.db.listCollections().toArray(), []); owned = true;
    for (const { name, schema } of [...BILLING_MODELS, ...ADMIN_MODELS]) c.model(name, schema);
    const users = c.model("User", UserSchema);
    await users.createCollection(); await users.createIndexes();
    await new BillingIndexesService(c).ensure(); await new AdminIndexesService(c).ensure();
    const txs = new TransactionService(c);
    const notes = new NotificationService(c, c.model("Notification", NotificationSchema), c.model("NotificationRecipient", NotificationRecipientSchema), txs);
    await notes.onApplicationBootstrap();
    const audit = new AdminAuditService(new AdminAuditRepository(c.model("AdminAuditEvent")), c.model("AdminAuditCheckpoint"), c.model("AdminOperationReceipt"), c.model("SystemSetting"), txs);
    const billing = new BillingService(c, c.model("Subscription"), c.model("UserPhoneBinding"), c.model("PromotionRedemption"), new UsersRepository(users), txs, c.model("PaymentOrder"), c.model("PaymentTransaction"), notes);
    const refunds = new RefundService(c, c.model("RefundRequest"), c.model("Subscription"), billing, txs, audit, notes);
    const store = new ChatStore(c, txs); await store.onModuleInit();
    const secret = "isolated_refund_test_hmac_secret_not_live";
    billing.setSepayConfigForTesting(() => resolveSepayConfig({ NODE_ENV: "test", SEPAY_ENABLED: "true", SEPAY_ENVIRONMENT: "sandbox",
      SEPAY_BANK_NAME: "MB", SEPAY_ACCOUNT_NUMBER: "0998877665", SEPAY_ACCOUNT_NAME: "TEST REFUND", SEPAY_PAYMENT_PREFIX: "KZ", SEPAY_WEBHOOK_SECRET: secret }));
    const ctx = actorId => ({ actorId, sid: "fixture", requestId: randomBytes(5).toString("hex"), ip: "127.0.0.1", userAgent: "test", stepUpLevel: "L2" });
    await users.create([{ clerkUserId: "refund_user", displayName: "Nguyễn Hoàng Minh" }, { clerkUserId: "refund_admin", displayName: "Quản trị viên" }]);
    await c.model("AdminPrincipal").create({ _id: "refund_admin", roles: ["ops_admin"], grantedBy: "fixture" });
    let seq = 700000;
    const webhook = async (code, amount, transferType = "in") => {
      const now = new Date(); const providerId = ++seq;
      const payload = { id: providerId, gateway: "MBBank", transactionDate: now.toISOString(), accountNumber: "0998877665",
        code, content: code ?? "", transferType, transferAmount: amount, referenceCode: `FT${providerId}` };
      const rawBody = Buffer.from(JSON.stringify(payload)); const timestampHeader = String(Math.floor(+now / 1000));
      const result = await billing.handleSepayWebhook({ rawBody, contentType: "application/json", timestampHeader,
        signatureHeader: computeSepaySignature(secret, timestampHeader, rawBody), now });
      return { result, providerId, rawBody, timestampHeader };
    };
    const buy = async interval => {
      const { order } = await billing.createPaymentOrder("refund_user", { planId: "student_plus", billingInterval: interval, idempotencyKey: randomBytes(8).toString("hex") });
      const payment = await webhook(order.paymentCode, order.finalAmountVnd);
      assert.equal(payment.result.status, "PROCESSED");
      return { ...order, payment };
    };
    const request = (order, key) => refunds.create("refund_user", order.id, { operationKey: key, reason: "TECHNICAL", consent: true }, ctx("refund_user"));
    const decide = async (r, action, extra = {}) => {
      const d = await refunds.detail(r.id);
      return refunds.review(r.id, { operationKey: randomBytes(8).toString("hex"), action, reason: "Đã kiểm tra chứng từ và phạm vi giao dịch", expectedRevision: d.revision, reviewToken: d.live.reviewToken, ...extra }, ctx("refund_admin"));
    };
    const first = await buy("MONTHLY"); const renewal = await buy("YEARLY"); const third = await buy("MONTHLY");
    await c.db.collection("ai_chat_accounts").updateOne({ _id: "refund_user" }, { $set: { paidPeriod: new Date().toISOString().slice(0,7), paidUsed: 37, bonusCredits: 4, trial: 5, trialUsed: 2 } });
    let held;
    await t.test("ownership, unpaid, concurrent duplicate, exact payment amount and durable notifications", async () => {
      await assert.rejects(() => refunds.create("other_user", first.id, { operationKey: "idor", reason: "TECHNICAL" }, ctx("other_user")), e => e.getStatus() === 404);
      const pending = await billing.createPaymentOrder("refund_user", { planId: "student_plus", billingInterval: "MONTHLY" });
      await assert.rejects(() => request(pending.order, "unpaid"), e => e.getResponse().code === "REFUND_PAYMENT_INELIGIBLE");
      await billing.cancelUserPaymentOrder("refund_user", pending.order.id);
      const outcomes = await Promise.allSettled([request(renewal, "dup1"), request(renewal, "dup2")]);
      assert.equal(outcomes.filter(r => r.status === "fulfilled").length, 1);
      held = outcomes.find(r => r.status === "fulfilled").value;
      assert.equal(held.amountVnd, renewal.finalAmountVnd);
      assert.equal(await c.model("RefundRequest").countDocuments({ orderId: renewal.id }), 1);
      assert.equal(await c.model("Notification").countDocuments({ eventKey: { $regex: `^refund:${held.id}:` } }), 2);
      await notes.maintain();
      const adminInbox = await notes.inbox((await users.findOne({clerkUserId:"refund_admin"}))._id,{page:1,limit:20});
      assert.ok(adminInbox.data.some(n=>n.title === "Yêu cầu hoàn tiền mới"));
      const userInbox = await notes.inbox((await users.findOne({clerkUserId:"refund_user"}))._id,{page:1,limit:20});
      assert.ok(userInbox.data.some(n=>n.title === "Đã tiếp nhận yêu cầu hoàn tiền"));
      const row = await c.model("RefundRequest").findById(held.id).lean();
      assert.equal((await request(renewal, row.operationKey)).id, held.id);
      assert.equal(await c.model("AdminAuditEvent").countDocuments({ action: "billing.refund.request" }), 1);
    });
    await t.test("future hold preserves current credit and original expiry", async () => {
      const a = await store.account("refund_user"); const e = chatEntitlement(a);
      assert.equal(e.paid, true); assert.equal(e.remaining, 67); assert.equal(a.paidUsed, 37);
      const d = await refunds.detail(held.id);
      assert.equal(d.live.credit.transactionPaidUsed, null);
      assert.equal(d.live.completeness.transactionUsage, "INSUFFICIENT_DATA");
      assert.equal(d.initialSnapshot.subscription.expiresAt.toISOString(), (await c.model("Subscription").findById(d.subscriptionId)).expiresAt.toISOString());
    });
    await t.test("two admins cannot approve/reject concurrently; approve keeps hold and refunded total zero", async () => {
      const d = await refunds.detail(held.id);
      const result = await Promise.allSettled(["APPROVE", "REJECT"].map(action => refunds.review(held.id, { operationKey: `race_${action}`, action,
        reason: "Đối soát đồng thời bởi quản trị viên", expectedRevision: d.revision, reviewToken: d.live.reviewToken }, ctx("refund_admin"))));
      assert.equal(result.filter(r => r.status === "fulfilled").length, 1);
      const current = await refunds.detail(held.id);
      if (current.status === "REJECTED") { held = await request(renewal, "after_reject"); await decide(held, "APPROVE"); }
      assert.equal((await refunds.detail(held.id)).status, "APPROVED");
      assert.equal((await refunds.overview()).refundedAmountVnd, 0);
      assert.ok((await store.account("refund_user")).paidWindows.find(p => p.orderId === renewal.id).holdId);
    });
    await t.test("settlement requires verified exact outgoing transaction; retries cannot refund twice", async () => {
      await assert.rejects(() => decide(held, "SETTLE"), e => e.getResponse().code === "REFUND_SETTLEMENT_REQUIRED");
      const outgoing = await webhook(null, renewal.finalAmountVnd, "out");
      const out = await c.model("PaymentTransaction").findOne({ providerTransactionId: String(outgoing.providerId) }).lean();
      const before = await refunds.detail(held.id);
      const dto = { operationKey: "settle_retry", action: "SETTLE", reason: "Đã chuyển và kiểm tra giao dịch ngân hàng", expectedRevision: before.revision,
        reviewToken: before.live.reviewToken, settlementTransactionId: String(out._id), settlementVerified: true };
      const result = await refunds.review(held.id, dto, ctx("refund_admin"));
      assert.equal(result.status, "REFUNDED");
      assert.equal((await refunds.review(held.id, dto, ctx("refund_admin"))).status, "REFUNDED");
      assert.equal((await refunds.overview()).refundedAmountVnd, renewal.finalAmountVnd);
      await assert.rejects(() => request(renewal, "after_settlement"));
      const a = await store.account("refund_user");
      assert.equal(a.paidUsed, 37); assert.equal(a.bonusCredits, 4);
      assert.equal(a.paidWindows.find(p => p.orderId === first.id).refundedAt, undefined);
      assert.equal(a.paidWindows.find(p => p.orderId === third.id).refundedAt, undefined);
      assert.equal(a.paidWindows.find(p => p.orderId === renewal.id).holdId, undefined);
      assert.equal(chatEntitlement(a).paid, true);
      const replay = await billing.handleSepayWebhook({ rawBody: renewal.payment.rawBody, contentType: "application/json", timestampHeader: renewal.payment.timestampHeader,
        signatureHeader: computeSepaySignature(secret, renewal.payment.timestampHeader, renewal.payment.rawBody) });
      assert.equal(replay.duplicate, true);
      assert.equal((await store.account("refund_user")).paidUsed, 37);
    });
    await t.test("active hold lets reserved work finish once, blocks new paid use, rejection keeps counters", async () => {
      await store.grant("refund_user");
      const { job } = await store.prepare("refund_user", { requestId: "before_hold", message: "test", context: { page: "home" } });
      assert.equal(await store.reserve(job, {}), true);
      const active = await request(first, "active_hold");
      assert.equal(chatEntitlement(await store.account("refund_user")).paid, false);
      await store.finish(job, { text: "fixture", generated: true });
      await store.finish(job, { text: "fixture", generated: true });
      assert.equal((await store.account("refund_user")).paidUsed, 38);
      await decide(active, "REJECT");
      assert.equal((await store.account("refund_user")).paidUsed, 38);
      assert.equal(chatEntitlement(await store.account("refund_user")).paid, true);
    });
    await t.test("review rejects stale usage, preserves initial snapshot and financial indexes", async () => {
      const r = await request(third, "stale_usage"); const d = await refunds.detail(r.id);
      await c.db.collection("ai_chat_accounts").updateOne({ _id: "refund_user" }, { $inc: { bonusCredits: 1 } });
      await assert.rejects(() => refunds.review(r.id, { operationKey: "stale", action: "APPROVE", reason: "Đã đối soát dữ liệu trước khi duyệt", expectedRevision: d.revision,
        reviewToken: d.live.reviewToken }, ctx("refund_admin")), e => e.getResponse().code === "REFUND_USAGE_CHANGED");
      const fresh = await refunds.detail(r.id); assert.deepEqual(fresh.initialSnapshot, d.initialSnapshot);
      await decide(r, "REJECT");
      const indexes = await c.model("RefundRequest").listIndexes();
      assert.ok(indexes.some(i => i.unique && i.key.settlementTransactionId));
      assert.equal(indexes.some(i => i.expireAfterSeconds !== undefined), false);
      assert.ok(await c.model("AdminAuditEvent").countDocuments({ action: "admin.refund.review" }));
    });
    await t.test("notification enqueue failure rolls back request, hold and audit together", async () => {
      const before = await store.account("refund_user");
      const count = await c.model("RefundRequest").countDocuments();
      const auditCount = await c.model("AdminAuditEvent").countDocuments();
      const original = notes.enqueueInSession;
      notes.enqueueInSession = async () => { throw new Error("Injected durable enqueue failure"); };
      try { await assert.rejects(() => request(first, "rollback_refund"), /Injected durable enqueue failure/); }
      finally { notes.enqueueInSession = original; }
      assert.equal(await c.model("RefundRequest").countDocuments(), count);
      assert.deepEqual((await store.account("refund_user")).paidWindows, before.paidWindows);
      assert.equal(await c.model("AdminAuditEvent").countDocuments(), auditCount);
    });
    await t.test("concurrent renewal and multiple holds preserve paid counters, independent credit and other holds", async () => {
      const [r, fourth] = await Promise.all([request(first, "multiple_first"), buy("MONTHLY")]);
      const other = await request(third, "multiple_third");
      const a = await store.account("refund_user");
      assert.equal(a.paidUsed,38);
      assert.ok(a.paidWindows.find(p => p.orderId === fourth.id));
      assert.equal(a.paidWindows.filter(p => p.holdId).length,2);
      const { job } = await store.prepare("refund_user", { requestId: "independent_during_hold", message: "test", context: { page: "home" } });
      assert.equal(await store.reserve(job,{}),true);
      await store.finish(job, { text: "fixture", generated: true });
      assert.equal((await store.account("refund_user")).paidUsed,38);
      assert.equal((await store.account("refund_user")).trialUsed,3);
      await decide(r,"APPROVE"); await decide(other,"APPROVE");
      const outgoing = await webhook(null,first.finalAmountVnd,"out");
      const out = await c.model("PaymentTransaction").findOne({ providerTransactionId: String(outgoing.providerId) }).lean();
      const evidence = { settlementTransactionId: String(out._id), settlementVerified: true };
      await decide(r,"SETTLE",evidence);
      assert.ok((await store.account("refund_user")).paidWindows.find(p => p.orderId === third.id).holdId);
      await assert.rejects(() => decide(other,"SETTLE",evidence), e => e.getResponse().code === "REFUND_SETTLEMENT_ALREADY_USED");
      assert.equal((await refunds.detail(other.id)).status,"APPROVED");
      const nextOut = await webhook(null,third.finalAmountVnd,"out");
      const nextTx = await c.model("PaymentTransaction").findOne({ providerTransactionId: String(nextOut.providerId) }).lean();
      await decide(other,"SETTLE", { settlementTransactionId: String(nextTx._id), settlementVerified: true });
      const final = await store.account("refund_user");
      assert.equal(final.paidUsed,38); assert.equal(final.trialUsed,3); assert.equal(final.bonusCredits,5);
      assert.equal(final.paidWindows.find(p => p.orderId === fourth.id).refundedAt,undefined);
      assert.equal(chatEntitlement(final).paid,true);
    });
    await t.test("discounted payment refunds the received amount and preserves the listed pricing snapshot", async () => {
      await users.create({ clerkUserId: "discount_user", displayName: "Trần Minh An" });
      const { order } = await billing.createPaymentOrder("discount_user", { planId:"student_plus", billingInterval:"MONTHLY" });
      const actual = Math.floor(order.finalAmountVnd / 2);
      // Existing historical pricing snapshot fixture; production catalog is never modified.
      await c.model("PaymentOrder").updateOne({ _id:order.id }, { $set: { finalAmountVnd:actual, discountAmountVnd:order.originalAmountVnd-actual } });
      await webhook(order.paymentCode,actual);
      const r = await refunds.create("discount_user",order.id,{ operationKey:"discount", reason:"WRONG_PLAN", consent:true },ctx("discount_user"));
      assert.equal(r.amountVnd,actual);
      const s = await c.model("Subscription").findOne({ userId:"discount_user" }).lean();
      assert.equal(s.finalPriceVnd,actual);
      assert.equal((await refunds.detail(r.id)).initialSnapshot.payment.originalAmountVnd,order.originalAmountVnd);
      await decide(r,"REJECT");
    });
    await t.test("Teacher Pro account totals, PDF hold and audited Credit adjustment survive settlement", async t => {
      await users.create({ clerkUserId:"teacher_refund", role:"teacher", displayName:"Lê Minh Hà" });
      const classes = c.model("RefundFixtureClass",LearningClassSchema);
      const memberships = c.model("RefundFixtureMembership",ClassMembershipSchema);
      const lessons = c.model("RefundFixtureLesson",LessonSchema);
      await classes.createCollection(); await memberships.createCollection(); await lessons.createCollection();
      const free = classroomLimitsForPlan("free");
      const classCount = free.maxClasses + 1;
      const memberCount = free.maxStudentsPerClass + 1;
      const cls = await classes.create(Array.from({length:classCount},(_,i)=>({ teacherId:"teacher_refund",code:`RFND${i}`,name:`Lớp ${i+1}`,status:"active" })));
      await memberships.create(Array.from({length:memberCount},(_,i)=>({ classId:String(cls[0]._id),userId:`member_${i}`,status:"approved" })));
      await lessons.create({ teacherId:"teacher_refund",title:"Bài học",slug:"refund-fixture-lesson",scope:"public" });
      const {order} = await billing.createPaymentOrder("teacher_refund",{planId:"teacher_pro",billingInterval:"MONTHLY"});
      await webhook(order.paymentCode,order.finalAmountVnd);
      const previousLimit = process.env.PDF_CREDITS_PRO_MILLI;
      process.env.PDF_CREDITS_PRO_MILLI = "10000";
      const pdf = new HybridStore(c, txs); await pdf.onModuleInit();
      t.after(() => {
        pdf.onModuleDestroy();
        if (previousLimit === undefined) delete process.env.PDF_CREDITS_PRO_MILLI;
        else process.env.PDF_CREDITS_PRO_MILLI = previousLimit;
      });
      const admin = new AdminHybridController(pdf, audit);
      const adminRequest = { user: { clerkUserId: "refund_admin", claims: { sid: "refund_fixture" } }, ip: "127.0.0.1" };
      const adjustment = { operationKey: "teacher_pdf_adjustment", reason: "Đối soát Credit PDF trong kỳ", delta: 1000 };
      const [firstGrant, replayGrant] = await Promise.all([admin.adjust("teacher_refund", adminRequest, adjustment), admin.adjust("teacher_refund", adminRequest, adjustment)]);
      assert.deepEqual(firstGrant, replayGrant);
      assert.equal(firstGrant.after, 11000);
      assert.equal(await pdf.ledger.countDocuments({ ownerId: "teacher_refund", kind: "ADJUST" }), 1);
      assert.equal(await c.model("AdminAuditEvent").countDocuments({ action: "admin.ai.pdf_credit_adjustment" }), 1);
      const job = await pdf.reserve("teacher_refund", "paid_pdf_before_hold", "fixture", 3000, []);
      assert.equal(job.entitlementOrderId, order.id);
      const firstRequest = await refunds.create("teacher_refund",order.id,{operationKey:"teacher_refund",reason:"TECHNICAL",consent:true},ctx("teacher_refund"));
      assert.equal((await pdf.balance("teacher_refund")).frozenAmount, 8000);
      await decide(firstRequest, "REJECT");
      assert.equal((await pdf.balance("teacher_refund")).available, 8000);
      assert.equal((await pdf.balance("teacher_refund")).reserved, 3000);
      const r = await refunds.create("teacher_refund",order.id,{operationKey:"teacher_refund_second",reason:"TECHNICAL",consent:true},ctx("teacher_refund"));
      const d = await refunds.detail(r.id);
      assert.equal(d.live.premium.activeClasses,classCount);
      assert.equal(d.live.premium.studentCount,memberCount);
      assert.equal(d.live.premium.lessons,1);
      assert.equal(d.live.premium.classesAboveFree,1);
      assert.equal(d.live.premium.classesOverStudentLimit,1);
      assert.equal(chatEntitlement(await store.account("teacher_refund")).plan.id,"teacher_pro");
      assert.equal(d.live.credit.pendingPdf, 1);
      assert.equal((await pdf.balance("teacher_refund")).frozenAmount, 8000);
      await assert.rejects(pdf.reserve("teacher_refund", "blocked_pdf", "fixture", 100, []), e => e.getResponse().code === "PDF_REVIEW_REFUND_HOLD");
      await decide(r,"APPROVE");
      const out = await webhook(null,order.finalAmountVnd,"out");
      const tx = await c.model("PaymentTransaction").findOne({providerTransactionId:String(out.providerId)}).lean();
      await assert.rejects(decide(r,"SETTLE",{settlementTransactionId:String(tx._id),settlementVerified:true}), e => e.getResponse().code === "REFUND_AI_IN_FLIGHT");
      await pdf.settle(job._id, 500, job.usage, job.billableUsage, { done: true });
      await decide(r,"SETTLE",{settlementTransactionId:String(tx._id),settlementVerified:true});
      assert.equal((await billing.getEffectiveSubscription("teacher_refund")).planId,"free");
      assert.equal((await pdf.accounts.findById(job.accountId).lean()).used, 500);
      assert.equal(await classes.countDocuments({teacherId:"teacher_refund"}),classCount);
      assert.equal(await memberships.countDocuments(),memberCount);
      assert.equal(await lessons.countDocuments({teacherId:"teacher_refund"}),1);
    });
    await t.test("actual AppModule resolves Billing RefundService and Admin guard dependencies", async () => {
      process.env.MONGODB_DB_NAME = dbName;
      const { AppModule } = await import("../dist/app.module.js");
      app = await NestFactory.createApplicationContext(AppModule, { logger: false, abortOnError: false });
      assert.ok(app.get(RefundService));
    });
    await t.test("Tutor bonus withdrawal preserves the active turn and audits replay exactly once", async () => {
      const owner = "refund_bonus_fixture";
      const ops = app.get(AdminOpsService);
      await c.db.collection("ai_chat_accounts").insertOne({ _id: owner, trial: 5, trialUsed: 5, bonusCredits: 2 });
      const { job } = await store.prepare(owner, { requestId: "before_bonus_withdrawal", message: "test", context: { page: "home" } });
      assert.equal(await store.reserve(job, {}), true);
      const actor = ctx("refund_admin");
      const dto = { delta: -2, operationKey: "bonus_reserved_block", reason: "Đối soát lượt bổ sung đã được cấp" };
      await assert.rejects(ops.adjustAiEntitlement(owner, actor, dto), e => e.getResponse().code === "AI_CREDIT_ADJUSTMENT_INSUFFICIENT");
      const allowed = { ...dto, delta: -1, operationKey: "bonus_reserved_safe" };
      const result = await ops.adjustAiEntitlement(owner, actor, allowed);
      assert.deepEqual(await ops.adjustAiEntitlement(owner, actor, allowed), result);
      await store.finish(job, { text: "fixture", generated: true });
      const account = await store.account(owner);
      assert.equal(account.bonusCredits, 0);
      assert.equal(account.adjustments.length, 1);
      assert.equal(account.adjustments[0].before, 2);
      assert.equal(account.adjustments[0].after, 1);
    });
  } finally {
    if (app) await app.close();
    if (owned) { assertFixtureDatabase(c.name); await c.dropDatabase(); }
    await c.close();
    if (originalDb === undefined) delete process.env.MONGODB_DB_NAME;
    else process.env.MONGODB_DB_NAME = originalDb;
  }
});
