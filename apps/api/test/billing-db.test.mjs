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
import { UsersService } from "../dist/users/users.service.js";

test("Billing, Optional Profile Phone, Admin Promotions, and Classroom Limits (Atlas isolated DB)", { timeout: 120_000 }, async t => {
  if (process.env.NODE_ENV === "production") throw new Error("Refusing fixture suite in production.");
  const envFile = new URL("../.env", import.meta.url);
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  if (process.env.NODE_ENV === "production") throw new Error("Refusing production environment.");
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI required for live DB validation.");

  const dbName = `kazhen_test_bill_${Date.now().toString(36)}_${randomBytes(3).toString("hex")}`;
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

    const users = new UsersService(usersRepo);
    const seedUser = async (id, role, displayName) => UserModel.create({ clerkUserId: id, role, displayName });
    const grant = (userId, activationKey, options = {}) => transactions.run(session => billingService.grantPromotionInSession({
      userId, planId: "student_plus", durationDays: 30, actorId: "admin_fixture", reason: "Fixture promotion reason", activationKey, ...options,
    }, session));

    await t.test("Optional profile phone is stored as contact only and free accounts get standard prices", async () => {
      const id = "student_profile";
      const created = await usersRepo.findOrCreateFromClerk(id);
      assert.equal(created.phoneNumber, null);
      assert.equal((await billingService.getEffectiveSubscription(id)).planId, "free");
      await users.updateProfile(id, { phoneNumber: "0912345678" });
      assert.equal((await usersRepo.findByClerkId(id)).phoneNumber, "+84912345678");
      assert.equal((await billingService.quotePlan(id, "student_plus", "MONTHLY")).quote.finalPriceVnd, 89000);
      await users.updateProfile(id, { phoneNumber: null });
      assert.equal((await usersRepo.findByClerkId(id)).phoneNumber, null);
      assert.equal(await connection.model("UserPhoneBinding").countDocuments({ userId: id }), 0);
      assert.equal(await connection.model("Subscription").countDocuments({ userId: id }), 0);
    });

    await t.test("Admin grants match roles, cannot overlap, preserve history and revoke without resetting usage", async () => {
      const id = "student_promo";
      await seedUser(id, "student", "Nguyễn Văn An");
      await assert.rejects(() => grant(id, "wrong_role", { planId: "teacher_pro" }), e => e.getResponse().code === "ROLE_PLAN_MISMATCH");
      await connection.db.collection("ai_chat_accounts").insertOne({ _id: id, paidUsed: 8 });
      const race = await Promise.allSettled([grant(id, "grant_first"), grant(id, "grant_second")]);
      assert.equal(race.filter(r => r.status === "fulfilled").length, 1);
      const { result } = race.find(r => r.status === "fulfilled").value;
      assert.equal(result.expiresAt - result.startedAt, 30 * 86400000);
      const entitlement = await billingService.getEffectiveSubscription(id);
      assert.equal(entitlement.adminPromotion, true);
      assert.equal(entitlement.paid, false);
      assert.equal(entitlement.planId, "student_plus");
      assert.equal((await billingService.getEffectiveSubscription(id, result.expiresAt)).planId, "free");
      assert.equal(await connection.model("PaymentOrder").countDocuments({ userId: id }), 0);
      assert.equal(await connection.model("PaymentTransaction").countDocuments(), 0);
      await assert.rejects(() => transactions.run(session => billingService.revokePromotionInSession("another_user", result.id, "admin_fixture", "Fixture revoke reason", session)), e => e.getStatus() === 404);
      await transactions.run(session => billingService.revokePromotionInSession(id, result.id, "admin_fixture", "Fixture revoke reason", session));
      assert.equal((await billingService.getEffectiveSubscription(id)).planId, "free");
      assert.equal((await connection.db.collection("ai_chat_accounts").findOne({ _id: id })).paidUsed, 8);
      await assert.rejects(() => grant(id, "grant_repeat"), e => e.getResponse().code === "PROMOTION_REPEAT_CONFIRMATION_REQUIRED");
      await grant(id, "grant_repeat", { confirmRepeat: true, durationDays: 7 });
      const history = await billingService.adminGetUserBilling(id);
      assert.deepEqual(history.promotions.map(p => p.status), ["active", "revoked"]);
      assert.equal(history.promotions[1].revokedBy, "admin_fixture");

      const teacher = "teacher_promo";
      await seedUser(teacher, "teacher", "Nguyễn Văn Bình");
      await grant(teacher, "teacher_grant", { planId: "teacher_pro" });
      assert.equal((await billingService.getClassroomLimitsForTeacher(teacher)).planId, "teacher_pro");
      assert.equal((await usersRepo.findByClerkId(teacher)).role, "teacher");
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
