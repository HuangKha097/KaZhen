import "reflect-metadata";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { test } from "node:test";
import mongoose from "mongoose";
import { assertFixtureDatabase } from "../dist/database/database-config.js";
import { TransactionService } from "../dist/database/transaction.service.js";
import { NotificationSchema, NotificationRecipientSchema } from "../dist/notifications/notification.schemas.js";
import { NotificationService, notificationActionUrl } from "../dist/notifications/notification.service.js";
import { TeacherApplications } from "../dist/teacher-applications/teacher-applications.service.js";
import { UsersService } from "../dist/users/users.service.js";
import { UsersRepository } from "../dist/users/users.repository.js";
import { UserSchema } from "../dist/users/schemas/user.schema.js";

test("Notification links stay within KaZhen and block redirect parameters", () => {
  assert.equal(notificationActionUrl("/profile?tab=payments"), "/profile?tab=payments");
  assert.equal(notificationActionUrl(), null);
  for (const value of ["//example.invalid", "/%2fexample.invalid", "javascript:alert(1)", "/classes/../admin", "/profile?redirect_url=login", "/\\example.invalid"]) {
    assert.throws(() => notificationActionUrl(value), error => error.getStatus() === 400);
  }
});

test("Notification delivery and inbox on an isolated MongoDB replica set", { timeout: 100000 }, async t => {
  const envFile = new URL("../.env", import.meta.url);
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  const dbName = `kazhen_test_note_${randomBytes(6).toString("hex")}`;
  assertFixtureDatabase(dbName);
  const connection = await mongoose.createConnection(process.env.MONGODB_URI, { dbName, autoIndex: false, autoCreate: false }).asPromise();
  let owned = false;
  try {
    assert.equal(connection.name, dbName);
    assert.deepEqual(await connection.db.listCollections().toArray(), []);
    owned = true;
    const notes = connection.model("Notification", NotificationSchema);
    const receipts = connection.model("NotificationRecipient", NotificationRecipientSchema);
    const transactions = new TransactionService(connection);
    const service = new NotificationService(connection, notes, receipts, transactions);
    await service.onApplicationBootstrap();
    const [student, teacher, other] = Array.from({ length: 3 }, () => new mongoose.Types.ObjectId());
    await connection.db.collection("users").insertMany([
      { _id: student, clerkUserId: "fixture_student", role: "student", status: "active" },
      { _id: teacher, clerkUserId: "fixture_teacher", role: "teacher", status: "active" },
      { _id: other, clerkUserId: "fixture_other", role: "student", status: "suspended" },
    ]);
    const draft = (fields = {}) => notes.create({ title: "Thông báo thử", message: "Text only <script>sample</script>", source: "ADMIN", type: "GENERAL", audience: "ALL", priority: "NORMAL", status: "DRAFT", createdBy: "fixture_admin", ...fields });
    const publish = (note, timestamp = new Date()) => transactions.run(async session => {
      const delivery = await service.distribute(note, session, timestamp);
      await notes.updateOne({ _id: note._id }, { $set: { publishedAt: delivery.publishedAt, expiresAt: delivery.expiresAt, status: "PUBLISHED", recipientCount: delivery.count } }, { session });
      return delivery;
    });

    await t.test("Drafts, ownership, unread operations, pagination, revoked and expired records", async () => {
      const unread = { page: 1, limit: 10, filter: "unread" };
      assert.equal((await service.inbox(student, unread)).meta.total, 0);
      const first = await draft({ audience: "STUDENTS" });
      assert.equal((await service.unreadCount(student)).count, 0);
      assert.equal((await publish(first)).count, 1);
      await assert.rejects(() => service.markRead(teacher, String(first._id)), error => error.getStatus() === 404);
      const second = await draft();
      assert.equal((await publish(second)).count, 2);
      const page = await service.inbox(student, { page: 2, limit: 1 });
      assert.equal(page.meta.total, 2);
      assert.equal(page.data.length, 1);
      assert.equal(page.data[0].message, first.message);
      assert.equal(Object.hasOwn(page.data[0], "createdBy"), false);
      assert.equal((await service.markRead(student, String(first._id))).count, 1);
      assert.equal((await service.markAllRead(student)).count, 0);
      assert.equal((await service.unreadCount(teacher)).count, 1);
      assert.equal((await service.inbox(student, unread)).data.length, 0);
      await notes.updateOne({ _id: second._id }, { $set: { status: "REVOKED", revokedAt: new Date() } });
      assert.equal((await service.unreadCount(teacher)).count, 0);
      const expired = await draft();
      await publish(expired, new Date(Date.now() - 8 * 86400000));
      assert.equal((await service.inbox(teacher, { page: 1, limit: 10 })).meta.total, 0);
      assert.equal((await service.unreadCount(other)).count, 0);
      await assert.rejects(() => publish(first), error => error.code === 11000);
      assert.equal(await receipts.countDocuments({ notificationId: first._id }), 1);
    });

    await t.test("Admin publish snapshots audiences, counts reads and enforces draft lifecycle", async () => {
      const input = { title: "Gửi theo gói", message: "Xem thông tin trong hồ sơ", type: "PROMOTION", priority: "IMPORTANT", audience: "STUDENT_PLUS", actionUrl: "/profile" };
      assert.equal((await service.preview(input)).count, 0);
      await connection.db.collection("subscriptions").insertOne({ userId: "fixture_student", status: "active", planId: "student_plus", adminGrantedBy: "fixture_admin", expiresAt: new Date(Date.now() + 86400000) });
      assert.equal((await service.preview(input)).count, 1);
      assert.equal((await service.preview({ audience: "TEACHER_FREE" })).count, 1);
      assert.equal((await service.preview({ audience: "TEACHER_PRO" })).count, 0);
      assert.equal((await service.preview({ audience: "TEACHERS" })).count, 1);
      assert.equal((await service.preview({ audience: "STUDENTS" })).count, 1);
      assert.equal((await service.preview({ audience: "SPECIFIC_USERS", userIds: [String(student), String(student), String(other)] })).count, 1);
      const note = await transactions.run(session => service.createDraft(input, "fixture_admin", session));
      await service.updateDraft(note.id, note.revision, { ...input, title: "Ưu đãi Plus" });
      const publishNote = () => transactions.run(session => service.publishDraft(note.id, note.revision + 1, session));
      const results = await Promise.allSettled([publishNote(), publishNote()]);
      assert.equal(results.filter(result => result.status === "fulfilled").length, 1);
      assert.equal(await receipts.countDocuments({ notificationId: note.id }), 1);
      await connection.db.collection("subscriptions").deleteMany({ userId: "fixture_student" });
      assert.equal((await service.unreadCount(student)).count, 1);
      assert.equal((await service.unreadCount(teacher)).count, 0);
      await service.markRead(student, note.id);
      assert.equal((await service.adminDetail(note.id)).readCount, 1);
      const stats = await service.adminStats();
      assert.ok(stats.delivered >= stats.read && stats.readRate > 0);
      await assert.rejects(() => service.updateDraft(note.id, 3, input), error => error.getStatus() === 409);
      await transactions.run(session => service.revoke(note.id, 3, "fixture_admin", "Test reason only", session));
      assert.equal((await service.adminDetail(note.id)).status, "REVOKED");
      assert.equal((await service.adminList({ status: "REVOKED", type: "PROMOTION", query: "Ưu đãi", page: 1, limit: 20 })).meta.total, 1);
      const noAudience = await transactions.run(session => service.createDraft(input, "fixture_admin", session));
      await assert.rejects(() => transactions.run(session => service.publishDraft(noAudience.id, 1, session)), error => error.getResponse().code === "NO_NOTIFICATION_RECIPIENTS");
      await transactions.run(session => service.deleteDraft(noAudience.id, 1, session));
      await assert.rejects(() => service.adminDetail(noAudience.id), error => error.getStatus() === 404);
    });

    await t.test("Scheduled exam results reach approved submitters once and retry transaction failures", async () => {
      const now = new Date();
      const start = new Date(+now + 30000);
      const deadline = new Date(+now + 60000);
      const [classId, challengeId, pending, nonSubmitter] = Array.from({ length: 4 }, () => new mongoose.Types.ObjectId());
      await connection.db.collection("classes").insertOne({ _id: classId, status: "active" });
      await connection.db.collection("users").insertMany([
        { _id: pending, clerkUserId: "fixture_pending", role: "student", status: "active" },
        { _id: nonSubmitter, clerkUserId: "fixture_non_submitter", role: "student", status: "active" },
      ]);
      await connection.db.collection("classmemberships").insertMany([
        { classId: String(classId), userId: "fixture_student", status: "approved" },
        { classId: String(classId), userId: "fixture_pending", status: "pending" },
        { classId: String(classId), userId: "fixture_non_submitter", status: "approved" },
      ]);
      await connection.db.collection("weeklychallenges").insertOne({ _id: challengeId, classId, status: "published", startAt: start, deadline });
      await connection.db.collection("challengeattempts").insertMany([
        { challengeId, userId: "fixture_student", status: "submitted" },
        { challengeId, userId: "fixture_pending", status: "submitted" },
        { challengeId, userId: "fixture_non_submitter", status: "in_progress" },
      ]);
      const event = { title: "Kết quả mới", message: "Xem kết quả", type: "LEARNING", classId: String(classId),
        eventRef: { kind: "CHALLENGE_RESULT", id: String(challengeId) }, eventKey: "fixture:result", nextAttemptAt: now };
      await Promise.all([service.emit(event), service.emit(event)]);
      assert.equal(await notes.countDocuments({ eventKey: event.eventKey }), 1);
      await service.maintain(start);
      const note = await notes.findOne({ eventKey: event.eventKey });
      assert.equal(note.status, "QUEUED");
      assert.equal(+note.nextAttemptAt, +deadline);
      const distribute = service.distribute.bind(service);
      service.distribute = async (...args) => {
        await distribute(...args);
        throw new Error("Fixture failure after inserting receipts");
      };
      try {
        await service.maintain(deadline);
      } finally {
        service.distribute = distribute;
      }
      assert.equal(await receipts.countDocuments({ notificationId: note.id }), 0);
      const queued = await notes.findById(note.id);
      assert.equal(queued.attempts, 1);
      assert.equal(queued.lastError, "DELIVERY_FAILED");
      await service.maintain(queued.nextAttemptAt);
      await service.emit(event);
      const delivered = await receipts.find({ notificationId: note.id }).lean();
      assert.deepEqual(delivered.map(row => String(row.userId)), [String(student)]);
      assert.equal((await notes.findById(note.id)).status, "PUBLISHED");
    });

    await t.test("Expired offers and plans notify once and skip replaced or revoked entitlements", async () => {
      const now = new Date();
      const expiry = new Date(+now - 60000);
      const subscriptions = connection.db.collection("subscriptions");
      const result = await subscriptions.insertMany([
        { userId: "fixture_student", planId: "student_plus", source: "admin_grant", status: "expired", expiresAt: expiry },
        { userId: "fixture_teacher", planId: "teacher_pro", source: "payment", status: "active", expiresAt: expiry },
        { userId: "fixture_non_submitter", planId: "student_plus", source: "payment", status: "expired", expiresAt: expiry },
        { userId: "fixture_non_submitter", planId: "student_plus", source: "payment", status: "active", expiresAt: new Date(+now + 86400000) },
        { userId: "fixture_pending", planId: "student_plus", source: "admin_grant", status: "cancelled", expiresAt: expiry, revokedAt: expiry },
      ]);
      await service.maintain(now);
      await service.maintain(now);
      const stored = await notes.find({ "eventRef.kind": "SUBSCRIPTION_EXPIRY", status: "PUBLISHED" }).lean();
      assert.deepEqual(stored.map(note => [note.eventRef.id, note.type]).sort(), [
        [String(result.insertedIds[0]), "PROMOTION"], [String(result.insertedIds[1]), "BILLING"],
      ].sort());
      assert.equal(await notes.countDocuments({ "eventRef.id": String(result.insertedIds[4]) }), 0);
    });

    await t.test("Committed teacher approval and rejection notify only the applicant", async () => {
      const applicant = "fixture_non_submitter";
      const rejected = "fixture_pending";
      const reviewer = "fixture_reviewer";
      await connection.db.collection("admin_principals").insertOne({ _id: reviewer, status: "active", roles: ["super_admin"] });
      await connection.db.collection("teacher_applications").insertMany([
        { _id: applicant, status: "PENDING", revision: 1 },
        { _id: rejected, status: "PENDING", revision: 1 },
      ]);
      const userModel = connection.model("User", UserSchema);
      const users = new UsersService(new UsersRepository(userModel));
      const applications = new TeacherApplications(connection, users, transactions, undefined, service);
      const review = (user, revision, action) => applications.review(reviewer, user, revision, { action, note: "Fixture private review note" });
      await assert.rejects(() => review(applicant, 2, "APPROVED"), error => error.getStatus() === 409);
      assert.equal(await notes.countDocuments({ type: "ACCOUNT" }), 0);
      await review(applicant, 1, "APPROVED");
      await review(rejected, 1, "REJECTED");
      assert.equal((await userModel.findOne({ clerkUserId: applicant })).role, "teacher");
      await service.maintain();
      const delivered = await notes.find({ type: "ACCOUNT", status: "PUBLISHED" }).lean();
      assert.equal(delivered.length, 2);
      for (const note of delivered) {
        assert.equal(note.message.includes("Fixture private review note"), false);
        const [receipt] = await receipts.find({ notificationId: note._id }).lean();
        assert.equal(String(receipt.userId), String((await userModel.findOne({ clerkUserId: note.targetUserKey }))._id));
        assert.equal(note.recipientCount, 1);
        assert.equal(note.actionUrl, note.targetUserKey === applicant ? "/teacher" : "/profile?tab=teacher-application");
      }
    });
  } finally {
    if (owned && connection.name === dbName) {
      await connection.dropDatabase();
      assert.deepEqual(await connection.db.listCollections().toArray(), []);
    }
    await connection.close();
  }
});
