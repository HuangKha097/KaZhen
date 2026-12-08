import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import mongoose from "mongoose";
import { assertFixtureDatabase } from "../dist/database/database-config.js";
import { TransactionService } from "../dist/database/transaction.service.js";
import { UserSchema } from "../dist/users/schemas/user.schema.js";
import { UsersRepository } from "../dist/users/users.repository.js";
import { LearningClassSchema } from "../dist/classes/schemas/class.schema.js";
import { ClassMembershipSchema } from "../dist/classes/schemas/membership.schema.js";
import { ClassesRepository } from "../dist/classes/classes.repository.js";
import { MembershipsRepository } from "../dist/classes/memberships.repository.js";
import { ClassesService } from "../dist/classes/classes.service.js";
import {
  BILLING_MODELS,
  BillingIndexesService,
} from "../dist/billing/billing.schemas.js";
import { BillingService } from "../dist/billing/billing.service.js";
import { WELCOME_OFFER_PROMOTION_ID } from "../dist/billing/plan-catalog.js";
import { hashPhoneE164 } from "../dist/billing/verification.utils.js";

test("Billing, Anti-Abuse, Subscription Transactions, and Classroom Limits (Atlas isolated DB)", { timeout: 120_000 }, async t => {
  if (process.env.NODE_ENV === "production") throw new Error("Refusing fixture suite in production.");
  const envFile = new URL("../.env", import.meta.url);
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  if (process.env.NODE_ENV === "production") throw new Error("Refusing production environment.");
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI required for live DB validation.");

  const dbName = `kazhen_test_bill_${Date.now().toString(36)}_${randomBytes(3).toString("hex")}`;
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
    const ClassModel = connection.model("LearningClass", LearningClassSchema);
    const MembershipModel = connection.model("ClassMembership", ClassMembershipSchema);
    for (const { name, schema } of BILLING_MODELS) {
      connection.model(name, schema);
    }

    await UserModel.createCollection();
    await UserModel.createIndexes();
    await ClassModel.createCollection();
    await ClassModel.createIndexes();
    await MembershipModel.createCollection();
    await MembershipModel.createIndexes();

    const billingIndexes = new BillingIndexesService(connection);
    await billingIndexes.ensure();
    assert.equal(await billingIndexes.verify(), true);

    const transactions = new TransactionService(connection);
    const usersRepo = new UsersRepository(UserModel);
    const classesRepo = new ClassesRepository(ClassModel);
    const membershipsRepo = new MembershipsRepository(MembershipModel);
    const billingService = new BillingService(
      connection,
      connection.model("Subscription"),
      connection.model("UserPhoneBinding"),
      connection.model("PromotionRedemption"),
      connection.model("PhoneRateLimit"),
      usersRepo,
      transactions,
    );
    const classesService = new ClassesService(
      classesRepo,
      membershipsRepo,
      usersRepo,
      transactions,
      billingService,
    );

    const clerkDirectory = new Map();
    billingService.setAccountLookupForTesting(async userId => {
      const entry = clerkDirectory.get(userId);
      if (!entry) throw new Error(`Missing Clerk mock for ${userId}`);
      return entry;
    });

    const seedUser = async (id, role, displayName, clerk) => {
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

    // 1. Verification, Phone Lock, Uniqueness, Concurrent Race, and OTP Anti-Spam
    await t.test("Phone verification, uniqueness, lock, mismatch, and OTP rate limits", async () => {
      await seedUser("student_v1", "student", "Nguyễn Minh Khôi", {
        phone: "+84912345678",
        phoneVerified: true,
        verifiedPhones: [{ id: "idn_1", phoneNumber: "+84912345678" }],
      });
      await seedUser("student_v2", "student", "Trần Thảo Vy", {
        phone: "+84912345678",
        phoneVerified: true,
        verifiedPhones: [{ id: "idn_2", phoneNumber: "+84912345678" }],
      });
      await seedUser("student_unverified", "student", "Lê Hoàng Nam", {
        phone: "+84988888888",
        phoneVerified: false,
        verifiedPhones: [],
      });

      // Unverified user is NOT eligible for Welcome Offer
      const unverifiedSummary = await billingService.getBillingSummary("student_unverified");
      assert.equal(unverifiedSummary.welcomeOffer.eligible, false);
      assert.ok(unverifiedSummary.welcomeOffer.reasons.includes("PHONE_NOT_VERIFIED"));

      // Unverified Clerk phone cannot bind (cannot bypass via direct API call)
      await assert.rejects(
        () => billingService.bindVerifiedPhone("student_unverified", "0988888888"),
        err => err.getStatus() === 400 && err.getResponse().code === "PHONE_NOT_VERIFIED",
      );

      // OTP send rate-limit cooldown (60s) & 5-failure 30-min lockout
      const firstSend = await billingService.requestPhoneOtpCheck("student_unverified", "0988888888", "203.0.113.10");
      assert.equal(firstSend.normalizedPhoneE164, "+84988888888");
      await assert.rejects(
        () => billingService.requestPhoneOtpCheck("student_unverified", "0988888888", "203.0.113.10"),
        err => err.getStatus() === 429 && err.getResponse().code === "OTP_COOLDOWN",
      );
      for (let i = 0; i < 3; i++) {
        await billingService.recordPhoneOtpFailure("student_unverified", "0988888888", "203.0.113.10");
      }
      await assert.rejects(
        () => billingService.recordPhoneOtpFailure("student_unverified", "0988888888", "203.0.113.10"),
        err => err.getStatus() === 429 && err.getResponse().code === "OTP_RATE_LIMITED",
      );

      // Concurrent binding race: student_v1 and student_v2 try to bind same phone in different formats
      const race = await Promise.allSettled([
        billingService.bindVerifiedPhone("student_v1", "0912345678"),
        billingService.bindVerifiedPhone("student_v2", "84912345678"),
      ]);
      const fulfilled = race.filter(r => r.status === "fulfilled");
      const rejected = race.filter(r => r.status === "rejected");
      assert.equal(fulfilled.length, 1);
      assert.equal(rejected.length, 1);
      assert.equal(rejected[0].reason.getStatus(), 409);
      assert.equal(rejected[0].reason.getResponse().code, "PHONE_CANNOT_LINK");

      const winnerId = race[0].status === "fulfilled" ? "student_v1" : "student_v2";
      // Winner cannot bind a second phone (Phone Lock)
      clerkDirectory.set(winnerId, {
        ...clerkDirectory.get(winnerId),
        verifiedPhones: [
          { id: "idn_w1", phoneNumber: "+84912345678" },
          { id: "idn_w2", phoneNumber: "+84900000001" },
        ],
      });
      await assert.rejects(
        () => billingService.bindVerifiedPhone(winnerId, "0900000001"),
        err => err.getStatus() === 409 && err.getResponse().code === "PHONE_LOCKED",
      );

      // Having an extra phone or swapping phone in Clerk triggers mismatch & denies Welcome Offer
      const mismatchSummary = await billingService.getBillingSummary(winnerId);
      assert.equal(mismatchSummary.verification.phoneMismatch, true);
      assert.equal(mismatchSummary.welcomeOffer.eligible, false);
      assert.ok(mismatchSummary.welcomeOffer.reasons.includes("PHONE_MISMATCH"));

      // Restore single matching Clerk phone -> eligible, and NO redemption created by quoting/binding!
      clerkDirectory.set(winnerId, {
        ...clerkDirectory.get(winnerId),
        verifiedPhones: [{ id: "idn_w1", phoneNumber: "+84912345678" }],
      });
      const cleanQuote = await billingService.quotePlan(winnerId, "student_plus", "MONTHLY");
      assert.equal(cleanQuote.quote.finalPriceVnd, 13_350);
      assert.equal(await connection.model("PromotionRedemption").countDocuments({}), 0);
    });

    // 2. Atomic Subscription Activation, Idempotency, Double Redemption, Account Deletion & Admin Phone Change
    await t.test("Subscription activation idempotency, account deletion persistence, and admin phone change", async () => {
      await seedUser("student_promo", "student", "Phạm Gia Huy", {
        phone: "+84977777777",
        phoneVerified: true,
        verifiedPhones: [{ id: "idn_p1", phoneNumber: "+84977777777" }],
      });
      await billingService.bindVerifiedPhone("student_promo", "0977777777");

      // Concurrent idempotent activation with same activationKey
      const now = new Date("2026-04-01T00:00:00.000Z");
      const [a1, a2] = await Promise.all([
        billingService.activateSubscriptionInternal({
          userId: "student_promo",
          planId: "student_plus",
          billingInterval: "YEARLY",
          activationKey: "act_promo_yearly_1",
          source: "test",
          applyWelcomeOffer: true,
          now,
        }),
        billingService.activateSubscriptionInternal({
          userId: "student_promo",
          planId: "student_plus",
          billingInterval: "YEARLY",
          activationKey: "act_promo_yearly_1",
          source: "test",
          applyWelcomeOffer: true,
          now,
        }),
      ]);
      assert.equal(a1.subscription.finalPriceVnd, 801_000);
      assert.equal(a2.subscription.finalPriceVnd, 801_000);
      assert.equal(await connection.model("Subscription").countDocuments({ userId: "student_promo" }), 1);
      assert.equal(await connection.model("PromotionRedemption").countDocuments({ userId: "student_promo" }), 1);

      // Active subscription cannot be shortened/overwritten with a new activationKey
      await assert.rejects(
        () =>
          billingService.activateSubscriptionInternal({
            userId: "student_promo",
            planId: "student_plus",
            billingInterval: "MONTHLY",
            activationKey: "act_promo_overwrite",
            source: "test",
            applyWelcomeOffer: false,
            now,
          }),
        err => err.getStatus() === 409 && err.getResponse().code === "ACTIVE_SUBSCRIPTION_EXISTS",
      );

      // Admin releases & rebinds a new phone -> Welcome Offer history is NEVER reset!
      clerkDirectory.set("student_promo", {
        ...clerkDirectory.get("student_promo"),
        phone: "+84966666666",
        phoneVerified: true,
        verifiedPhones: [{ id: "idn_p2", phoneNumber: "+84966666666" }],
      });
      await transactions.run(session =>
        billingService.adminManageUserPhoneInSession({
          userId: "student_promo",
          actorId: "admin_1",
          action: "rebind",
          newPhoneNumber: "0966666666",
          reason: "User lost SIM and verified new phone via support",
          session,
        }),
      );
      const afterAdminRebind = await billingService.evaluateAccountAndEligibility(
        "student_promo",
        "student_plus",
        new Date("2027-05-01T00:00:00.000Z"),
      );
      assert.equal(afterAdminRebind.welcomeOffer.eligible, false);
      assert.equal(afterAdminRebind.welcomeOffer.alreadyUsed, true);

      // Changing role to teacher does NOT reset Welcome Offer
      await usersRepo.setRole("student_promo", "teacher");
      const afterRoleChange = await billingService.evaluateAccountAndEligibility(
        "student_promo",
        "teacher_pro",
        new Date("2027-05-01T00:00:00.000Z"),
      );
      assert.equal(afterRoleChange.welcomeOffer.eligible, false);
      assert.equal(afterRoleChange.welcomeOffer.alreadyUsed, true);

      // User deletes account -> active binding released, promotion_redemptions PRESERVED!
      await transactions.run(async session => {
        await usersRepo.deleteFromWebhook("student_promo", session, Date.now());
        await billingService.releasePhoneBindingOnAccountDeletion("student_promo", session);
      });
      assert.equal(
        await connection.model("PromotionRedemption").countDocuments({
          promotionId: WELCOME_OFFER_PROMOTION_ID,
          phoneHash: hashPhoneE164("+84977777777"),
        }),
        1,
      );

      // New account registers using the deleted account's old phone (+84977777777) -> Welcome Offer DENIED!
      await seedUser("student_reborn", "student", "Phạm Gia Huy", {
        phone: "+84977777777",
        phoneVerified: true,
        verifiedPhones: [{ id: "idn_reborn", phoneNumber: "+84977777777" }],
      });
      await billingService.bindVerifiedPhone("student_reborn", "0977777777");
      const rebornSummary = await billingService.getBillingSummary("student_reborn");
      assert.equal(rebornSummary.welcomeOffer.eligible, false);
      assert.equal(rebornSummary.welcomeOffer.usedByPhone, true);
      assert.equal(rebornSummary.quotes.student_plus.MONTHLY.finalPriceVnd, 89_000);
      assert.equal(rebornSummary.quotes.student_plus.YEARLY.finalPriceVnd, 890_000);
    });

    // 3. Teacher Free Classroom Limits (5 classes / 10 students), Concurrency, and Expiration Preservation
    await t.test("Teacher Free 5-class & 10-student limits, race conditions, and Teacher Pro downgrade", async () => {
      await seedUser("teacher_free", "teacher", "Cô Lan Anh", {});
      await seedUser("teacher_pro_user", "teacher", "Thầy Quốc Bảo", {
        phone: "+84955555555",
        phoneVerified: true,
        verifiedPhones: [{ id: "idn_tp", phoneNumber: "+84955555555" }],
      });

      // Create 3 classes sequentially, then race 5 concurrent creations -> total MUST be capped at 5!
      for (let i = 1; i <= 3; i++) {
        await classesService.createClass("teacher_free", { name: `Lớp Free ${i}` });
      }
      const createRace = await Promise.allSettled(
        Array.from({ length: 5 }, (_, i) =>
          classesService.createClass("teacher_free", { name: `Lớp Race ${i}` }),
        ),
      );
      assert.equal(createRace.filter(r => r.status === "fulfilled").length, 2);
      assert.equal(
        createRace.filter(
          r => r.status === "rejected" && r.reason?.getResponse?.().code === "CLASS_LIMIT_REACHED",
        ).length,
        3,
      );
      assert.equal(await ClassModel.countDocuments({ teacherId: "teacher_free" }), 5);

      // 6th class explicitly rejected
      await assert.rejects(
        () => classesService.createClass("teacher_free", { name: "Lớp thứ 6" }),
        err => err.getStatus() === 403 && err.getResponse().code === "CLASS_LIMIT_REACHED",
      );

      // Archiving a class does NOT allow creating a 6th class
      const freeClasses = await ClassModel.find({ teacherId: "teacher_free" }).lean();
      await classesRepo.updateStatus(String(freeClasses[0]._id), "archived");
      await assert.rejects(
        () => classesService.createClass("teacher_free", { name: "Lớp sau khi archive" }),
        err => err.getStatus() === 403 && err.getResponse().code === "CLASS_LIMIT_REACHED",
      );

      // Deleting a class frees quota so teacher can create 1 more
      await ClassModel.deleteOne({ _id: freeClasses[0]._id });
      const replacement = await classesService.createClass("teacher_free", { name: "Lớp thay thế" });
      assert.equal(replacement.status, "active");

      // Student capacity limit (10 students per class + concurrent approval race)
      const activeClass = freeClasses[1];
      const classId = String(activeClass._id);
      const classCode = activeClass.code;

      // 13 students request to join while class has < 10 approved students
      for (let i = 1; i <= 13; i++) {
        const sid = `stu_cap_${i}`;
        await seedUser(sid, "student", `Học viên ${i}`, {});
        await classesService.joinClass(sid, classCode);
      }

      // Approve first 8 students
      for (let i = 1; i <= 8; i++) {
        await classesService.decideMembership("teacher_free", classId, `stu_cap_${i}`, "approved");
      }

      // Race approving students 9..13 concurrently -> ONLY 2 succeed (reaching 10/10), 3 rejected!
      const approveRace = await Promise.allSettled(
        [9, 10, 11, 12, 13].map(i =>
          classesService.decideMembership("teacher_free", classId, `stu_cap_${i}`, "approved"),
        ),
      );
      assert.equal(approveRace.filter(r => r.status === "fulfilled").length, 2);
      assert.equal(
        approveRace.filter(
          r => r.status === "rejected" && r.reason?.getResponse?.().code === "CLASS_CAPACITY_REACHED",
        ).length,
        3,
      );
      assert.equal(await MembershipModel.countDocuments({ classId, status: "approved" }), 10);

      // New 14th student trying to join full class is blocked
      await seedUser("stu_cap_14", "student", "Học viên 14", {});
      await assert.rejects(
        () => classesService.joinClass("stu_cap_14", classCode),
        err => err.getStatus() === 403 && err.getResponse().code === "CLASS_CAPACITY_REACHED",
      );

      // One student leaves -> frees 1 slot -> 14th student can join and be approved!
      await classesService.leaveClass("stu_cap_1", classId);
      await classesService.joinClass("stu_cap_14", classCode);
      const approved14 = await classesService.decideMembership("teacher_free", classId, "stu_cap_14", "approved");
      assert.equal(approved14.status, "approved");

      // Teacher Pro creates 7 classes & 12 students -> expires -> ALL preserved, but new additions blocked!
      await billingService.activateSubscriptionInternal({
        userId: "teacher_pro_user",
        planId: "teacher_pro",
        billingInterval: "MONTHLY",
        activationKey: "act_teacher_pro_1",
        source: "test",
        applyWelcomeOffer: false,
        now: new Date(),
      });
      let proClass;
      for (let i = 1; i <= 7; i++) {
        proClass = await classesService.createClass("teacher_pro_user", { name: `Lớp Pro ${i}` });
      }
      for (let i = 1; i <= 12; i++) {
        const sid = `stu_pro_${i}`;
        await seedUser(sid, "student", `Học viên Pro ${i}`, {});
        await classesService.joinClass(sid, proClass.code);
        await classesService.decideMembership("teacher_pro_user", proClass.id, sid, "approved");
      }
      assert.equal(await ClassModel.countDocuments({ teacherId: "teacher_pro_user" }), 7);
      assert.equal(await MembershipModel.countDocuments({ classId: proClass.id, status: "approved" }), 12);

      // Expire Teacher Pro subscription
      const past = new Date(Date.now() - 60_000);
      await connection.model("Subscription").updateMany({ userId: "teacher_pro_user" }, { $set: { expiresAt: past } });
      await connection.db.collection("ai_chat_accounts").updateOne({ _id: "teacher_pro_user" }, { $set: { planUntil: past } });

      // Existing 7 classes & 12 students are 100% preserved
      assert.equal(await ClassModel.countDocuments({ teacherId: "teacher_pro_user" }), 7);
      assert.equal(await MembershipModel.countDocuments({ classId: proClass.id, status: "approved" }), 12);

      // Creating an 8th class or admitting a 13th student is now blocked
      await assert.rejects(
        () => classesService.createClass("teacher_pro_user", { name: "Lớp thứ 8 sau hết hạn" }),
        err => err.getStatus() === 403 && err.getResponse().code === "CLASS_LIMIT_REACHED",
      );
      await seedUser("stu_pro_13", "student", "Học viên Pro 13", {});
      await assert.rejects(
        () => classesService.joinClass("stu_pro_13", proClass.code),
        err => err.getStatus() === 403 && err.getResponse().code === "CLASS_CAPACITY_REACHED",
      );
    });
  } finally {
    if (owned && connection.name === dbName && /^kazhen_test_bill_[a-z0-9]+_[a-f0-9]{6}$/.test(dbName)) {
      await connection.dropDatabase();
      assert.deepEqual(await connection.db.listCollections().toArray(), []);
    }
    await connection.close();
  }
});
