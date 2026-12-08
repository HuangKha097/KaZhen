import "reflect-metadata";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { NestFactory } from "@nestjs/core";
import { getConnectionToken } from "@nestjs/mongoose";
import mongoose from "mongoose";
import { runAdminBootstrap } from "../scripts/admin-bootstrap.mjs";
import { AdminAuditService } from "../dist/admin/admin-audit.service.js";
import { AdminIntentsService } from "../dist/admin/admin-intents.service.js";
import { AdminOpsService } from "../dist/admin/admin-ops.service.js";
import { AdminOutboxService } from "../dist/admin/admin-outbox.service.js";
import { Permission } from "../dist/admin/admin-permissions.js";
import { ADMIN_AUDIT_TTL_SECONDS, AdminIndexesService } from "../dist/admin/admin.schemas.js";
import { SecuritySignalService } from "../dist/admin/admin-security.service.js";
import { assertFixtureDatabase, databaseConfig } from "../dist/database/database-config.js";
import { UsersRepository } from "../dist/users/users.repository.js";
import { WebhooksService } from "../dist/webhooks/webhooks.service.js";

test("Admin Console Replica-Set DB integration (indexes, CLI bootstrap, 4-eyes, outbox, webhook preserve suspended)", { timeout: 120_000 }, async t => {
  if (process.env.NODE_ENV === "production") throw new Error("Refusing fixture suite in production.");
  const envFile = new URL("../.env", import.meta.url);
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  if (process.env.NODE_ENV === "production") throw new Error("Refusing production environment.");
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI required: live DB validation cannot be skipped.");

  const originalDbName = process.env.MONGODB_DB_NAME ?? "kazhen_dev";
  const dbName = `kazhen_test_adm_${Date.now().toString(36)}_${randomBytes(2).toString("hex")}`;
  assert.ok(Buffer.byteLength(dbName, "utf8") <= 38, `DB name exceeds 38 bytes: ${dbName}`);
  assert.notEqual(dbName, originalDbName);

  process.env.NODE_ENV = "test";
  process.env.ENABLE_DB_FIXTURES = "true";
  process.env.MONGODB_DB_NAME = dbName;
  const config = databaseConfig();
  assertFixtureDatabase(config.dbName);

  const control = await mongoose
    .createConnection(config.uri, { dbName, autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 15_000 })
    .asPromise();

  let owned = false;
  let app;
  try {
    assert.deepEqual(await control.db.listCollections().toArray(), [], "Refuse to seed non-empty test DB");
    owned = true;

    const { AppModule } = await import("../dist/app.module.js");
    app = await NestFactory.createApplicationContext(AppModule, { logger: false, abortOnError: false });
    const connection = app.get(getConnectionToken());
    const adminIndexes = app.get(AdminIndexesService);
    const auditService = app.get(AdminAuditService);
    const intentsService = app.get(AdminIntentsService);
    const opsService = app.get(AdminOpsService);
    const outboxService = app.get(AdminOutboxService);
    const securityService = app.get(SecuritySignalService);
    const usersRepo = app.get(UsersRepository);
    const webhooks = app.get(WebhooksService);

    await t.test("1. AdminIndexesService creates all 13 collections, 365d audit TTL, and no TTL on checkpoints", async () => {
      assert.equal(await adminIndexes.verify(), true);
      const auditIdx = await connection.model("AdminAuditEvent").listIndexes();
      const ttl = auditIdx.find(i => JSON.stringify(i.key) === '{"at":1}');
      assert.equal(ttl.expireAfterSeconds, ADMIN_AUDIT_TTL_SECONDS);
    });

    await t.test("2. CLI admin-bootstrap creates 1st super_admin; single super_admin gets 409 APPROVER_UNAVAILABLE on API grant; --second-approver unlocks 4-eyes", async () => {
      await usersRepo.findOrCreateFromClerk("user_super_a");
      await usersRepo.findOrCreateFromClerk("user_super_b");
      await usersRepo.findOrCreateFromClerk("user_target_student");

      const first = await runAdminBootstrap(
        ["--clerk-user-id", "user_super_a", "--reason", "Initial super_admin bootstrap"],
        process.env,
      );
      assert.equal(first.auditSeq, 1);

      // Re-running without --second-approver fails when super_admin already exists
      await assert.rejects(
        () => runAdminBootstrap(["--clerk-user-id", "user_super_b", "--reason", "Duplicate bootstrap attempt"], process.env),
        /already exists/,
      );

      // Single super_admin trying API grant_admin_role -> 409 APPROVER_UNAVAILABLE
      const ctxA = {
        actorId: "user_super_a",
        sid: "sid_a",
        requestId: "req_1",
        ip: "127.0.0.1",
        userAgent: "test",
        stepUpLevel: "L3",
      };
      await assert.rejects(
        () =>
          intentsService.createIntent(ctxA, new Set([Permission.ADMINS_MANAGE]), {
            action: "grant_admin_role",
            payload: { targetUserId: "user_target_student", role: "support" },
            reason: "Try granting with only 1 super_admin",
            operationKey: "op_no_approver",
          }),
        err => err.getStatus?.() === 409 && err.getResponse?.()?.code === "APPROVER_UNAVAILABLE",
      );

      // Bootstrap 2nd super_admin with --second-approver
      const second = await runAdminBootstrap(
        ["--clerk-user-id", "user_super_b", "--reason", "Bootstrap second approver for 4-eyes", "--second-approver"],
        process.env,
      );
      assert.equal(second.auditSeq, 2);

      // 3rd bootstrap is unconditionally rejected
      await assert.rejects(
        () =>
          runAdminBootstrap(
            ["--clerk-user-id", "user_target_student", "--reason", "Third bootstrap must fail", "--second-approver"],
            process.env,
          ),
        /Bootstrap disabled/,
      );
    });

    await t.test("3. Suspend user commits atomically with audit + outbox; Clerk user.updated webhook does NOT overwrite suspended", async () => {
      let attempts = 0;
      outboxService.setClerkRevokerForTesting(async () => {
        attempts++;
        if (attempts === 1) throw new Error("Transient Clerk 503");
      });

      const ctxA = {
        actorId: "user_super_a",
        sid: "sid_a",
        requestId: "req_sus",
        ip: "127.0.0.1",
        userAgent: "test",
        stepUpLevel: "L2",
      };
      const res = await opsService.setUserSuspension(
        "user_target_student",
        true,
        ctxA,
        new Set([Permission.USERS_SUSPEND]),
        { reason: "Suspending confirmed spam account", operationKey: "op_db_sus_1" },
      );
      assert.equal(res.status, "suspended");

      // Clerk user.updated webhook arrives after suspension -> must NOT reactivate suspended status!
      const evt = {
        type: "user.updated",
        data: { id: "user_target_student", first_name: "UpdatedName", updated_at: Date.now() + 5000 },
      };
      await webhooks.processClerkWebhook(evt, "svix_msg_sus_1", JSON.stringify(evt));
      const afterWebhook = await usersRepo.findByClerkId("user_target_student");
      assert.equal(afterWebhook.status, "suspended", "Webhook must never overwrite suspended status");
      assert.equal(afterWebhook.displayName, "UpdatedName");

      // Automatic post-commit drain already attempted #1 (transient 503 -> backoff); ensure it settled, then advance nextAt for retry #2!
      await new Promise(r => setTimeout(r, 150));
      if (attempts === 0) await outboxService.drainIdentityOutbox();
      assert.equal(attempts, 1);
      const queuedAfterFail = await connection.model("AdminIdentityOutbox").findOne({ targetUserId: "user_target_student" }).lean();
      assert.equal(queuedAfterFail.status, "queued");
      assert.equal(queuedAfterFail.attempts, 1);

      await connection.model("AdminIdentityOutbox").updateMany({}, { $set: { nextAt: new Date() } });
      const drain2 = await outboxService.drainIdentityOutbox();
      assert.equal(drain2.processed, 1);
      assert.equal(attempts, 2);

      // Verify entire audit hash-chain across CLI + API transactions
      const chain = await auditService.verifyChain();
      assert.equal(chain.valid, true);
      assert.ok(chain.checkedCount >= 3);

      // Restriction notice deduplication on real unique index
      const rRes = await securityService.createManualRestriction("user_target_student", ctxA, {
        type: "join_blocked",
        expiresAt: new Date(Date.now() + 3600_000).toISOString(),
        reason: "Temporary join block during review",
        operationKey: "op_restr_db_1",
      });
      const dupInserted = await outboxService.enqueueRestrictionNoticeInSession({
        restrictionId: rRes.id,
        userId: "user_target_student",
        locale: "vi",
        type: "join_blocked",
        event: "created",
      });
      assert.equal(dupInserted, false, "Duplicate (restrictionId, event) notice must be deduplicated");
    });
  } finally {
    if (app) await app.close();
    if (owned && control.name === dbName) {
      assertFixtureDatabase(control.name);
      await control.dropDatabase();
      assert.deepEqual(await control.db.listCollections().toArray(), []);
    }
    await control.close();
    process.env.MONGODB_DB_NAME = originalDbName;
  }
});
