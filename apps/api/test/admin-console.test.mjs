import "reflect-metadata";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { test } from "node:test";
import { Body, Controller, ForbiddenException, Get, Module, Param, Post, Req, UnauthorizedException, UseGuards } from "@nestjs/common";
import { APP_GUARD, APP_INTERCEPTOR, NestFactory } from "@nestjs/core";
import { getConnectionToken, getModelToken } from "@nestjs/mongoose";
import ExcelJS from "exceljs";
import {
  DEFAULT_ABUSE_RULES,
  decayRiskScore,
  evaluateAbuseRules,
  mergeAbuseRuleConfigs,
} from "../dist/admin/abuse-rules.js";
import {
  AUDIT_EXPORT_MAX_ROWS,
  AUDIT_GENESIS_HASH,
  AdminAuditRepository,
  AdminAuditService,
  computeAuditEventHash,
} from "../dist/admin/admin-audit.service.js";
import { AdminController } from "../dist/admin/admin.controller.js";
import { AdminRefundController, RefundController } from "../dist/billing/refund.controller.js";
import { RefundService } from "../dist/billing/refund.service.js";
import { AdminNotificationsController } from "../dist/admin/admin-notifications.controller.js";
import { AdminHybridController } from "../dist/admin/admin-hybrid.controller.js";
import { HybridStore } from "../dist/pdf-review/hybrid-store.js";
import { NotificationService } from "../dist/notifications/notification.service.js";
import {
  escapeSpreadsheetCell,
  evaluateClerkFva,
  maskEmail,
  parseIpAllowlist,
} from "../dist/admin/admin-crypto.js";
import {
  AdminConsoleSessionGuard,
  AdminIpAllowlistGuard,
  AdminPrincipalGuard,
  AdminRateLimitGuard,
  IP_DENIED_SIGNAL_SINK,
  PermissionGuard,
  StepUpGuard,
} from "../dist/admin/admin.guards.js";
import { AdminIntentsService, computeIntentPayloadHash } from "../dist/admin/admin-intents.service.js";
import { AdminOpsService } from "../dist/admin/admin-ops.service.js";
import { BillingService } from "../dist/billing/billing.service.js";
import { AdminOutboxService } from "../dist/admin/admin-outbox.service.js";
import {
  ADMIN_ROLES,
  ALL_PERMISSIONS,
  Permission,
  ROLE_PERMISSIONS,
  RateLimitPolicy,
} from "../dist/admin/admin-permissions.js";
import {
  ADMIN_AUDIT_TTL_DAYS,
  ADMIN_AUDIT_TTL_SECONDS,
  AdminAuditCheckpointSchema,
  AdminAuditEventSchema,
  resolveAuditTtlDays,
} from "../dist/admin/admin.schemas.js";
import {
  RateLimitGuard,
  SecurityEnforcementInterceptor,
  SecuritySignalService,
} from "../dist/admin/admin-security.service.js";
import { AuthGuard } from "../dist/auth/auth.guard.js";
import { configureHttpContract } from "../dist/contract/http-contract.js";
import { OperationKeyDto } from "../dist/contract/dto.js";
import { TransactionService } from "../dist/database/transaction.service.js";
import { MailService } from "../dist/mail/mail.service.js";
import { XpEventsRepository } from "../dist/progress/xp-events.repository.js";
import { TeacherApplications } from "../dist/teacher-applications/teacher-applications.service.js";
import { MeController } from "../dist/users/me.controller.js";
import { USER_RESTRICTIONS_READER, UsersController } from "../dist/users/users.controller.js";
import { UsersRepository } from "../dist/users/users.repository.js";
import { UsersService } from "../dist/users/users.service.js";
import { ChatStore, chatEntitlement } from "../dist/chat/chat-store.js";

function createInMemoryModel(initialDocs = []) {
  let seqId = 1;
  const store = initialDocs.map(d => ({ ...d }));

  const matches = (doc, filter = {}) => {
    for (const [k, v] of Object.entries(filter)) {
      if (k === "$or") {
        if (!v.some(sub => matches(doc, sub))) return false;
        continue;
      }
      const val = k.includes(".") ? k.split(".").reduce((o, p) => o?.[p], doc) : doc[k];
      if (v && typeof v === "object" && !(v instanceof Date) && !(v instanceof RegExp) && !Array.isArray(v)) {
        if ("$ne" in v && val === v.$ne) return false;
        if ("$in" in v && !v.$in.includes(val)) return false;
        if ("$gt" in v && !(val > v.$gt)) return false;
        if ("$gte" in v && !(val >= v.$gte)) return false;
        if ("$lt" in v && !(val < v.$lt)) return false;
        if ("$lte" in v && !(val <= v.$lte)) return false;
        if ("$exists" in v && Boolean(val !== undefined) !== Boolean(v.$exists)) return false;
        if ("$size" in v && (!Array.isArray(val) || val.length !== v.$size)) return false;
        if ("$regex" in v && !v.$regex.test(String(val ?? ""))) return false;
        if ("$elemMatch" in v && (!Array.isArray(val) || !val.some(el => matches(el, v.$elemMatch)))) return false;
      } else if (v instanceof RegExp) {
        if (!v.test(String(val ?? ""))) return false;
      } else if (Array.isArray(val) && !Array.isArray(v)) {
        if (!val.includes(v)) return false;
      } else if (String(val) !== String(v) && val !== v) {
        return false;
      }
    }
    return true;
  };

  const wrapDoc = raw => ({
    ...raw,
    async save() {
      const idx = store.findIndex(item => String(item._id) === String(this._id));
      const clean = { ...this };
      delete clean.save;
      if (idx >= 0) store[idx] = clean;
      else store.push(clean);
      return this;
    },
  });

  const makeQuery = (list, single = false) => {
    let rows = [...list];
    const q = {
      session() { return q; },
      sort(spec) {
        const entries = Object.entries(spec);
        rows.sort((a, b) => {
          for (const [field, dir] of entries) {
            const av = a[field];
            const bv = b[field];
            if (av < bv) return -1 * dir;
            if (av > bv) return 1 * dir;
          }
          return 0;
        });
        return q;
      },
      skip(n) { rows = rows.slice(n); return q; },
      limit(n) { rows = rows.slice(0, n); return q; },
      lean() {
        const plainOut = () => (single ? (rows[0] ? { ...rows[0] } : null) : rows.map(r => ({ ...r })));
        return {
          cursor() { return Readable.from(rows.map(r => ({ ...r }))); },
          then(res, rej) { return Promise.resolve(plainOut()).then(res, rej); },
          catch(rej) { return Promise.resolve(plainOut()).catch(rej); },
        };
      },
      cursor() { return Readable.from(rows.map(r => ({ ...r }))); },
      then(onFulfilled, onRejected) {
        const out = single ? (rows[0] ? wrapDoc(rows[0]) : null) : rows.map(wrapDoc);
        return Promise.resolve(out).then(onFulfilled, onRejected);
      },
      catch(onRejected) {
        const out = single ? (rows[0] ? wrapDoc(rows[0]) : null) : rows.map(wrapDoc);
        return Promise.resolve(out).catch(onRejected);
      },
    };
    return q;
  };

  return {
    _store: store,
    find(filter = {}) { return makeQuery(store.filter(d => matches(d, filter)), false); },
    findOne(filter = {}) { return makeQuery(store.filter(d => matches(d, filter)), true); },
    findById(id) { return makeQuery(store.filter(d => String(d._id) === String(id)), true); },
    async countDocuments(filter = {}) { return store.filter(d => matches(d, filter)).length; },
    async distinct(field, filter = {}) {
      return [...new Set(store.filter(d => matches(d, filter)).map(d => d[field]).filter(v => v !== undefined))];
    },
    async aggregate() { return []; },
    async create(docs) {
      const arr = Array.isArray(docs) ? docs : [docs];
      const inserted = arr.map(d => {
        const copy = {
          _id: d._id ?? `${seqId++}`.padStart(24, "0"),
          createdAt: d.createdAt ?? new Date(),
          updatedAt: d.updatedAt ?? new Date(),
          ...d,
        };
        store.push(copy);
        return wrapDoc(copy);
      });
      return Array.isArray(docs) ? inserted : inserted[0];
    },
    async updateOne(filter, update) {
      const target = store.find(d => matches(d, filter));
      if (!target) return { matchedCount: 0, modifiedCount: 0 };
      if (update.$set) Object.assign(target, update.$set);
      if (update.$inc) for (const [k, v] of Object.entries(update.$inc)) target[k] = (target[k] ?? 0) + v;
      return { matchedCount: 1, modifiedCount: 1 };
    },
    async updateMany(filter, update) {
      const list = store.filter(d => matches(d, filter));
      for (const target of list) {
        if (update.$set) Object.assign(target, update.$set);
      }
      return { matchedCount: list.length, modifiedCount: list.length };
    },
    findOneAndUpdate(filter, update, opts = {}) {
      let target = store.find(d => matches(d, filter));
      if (!target && opts.upsert) {
        target = { _id: filter._id ?? `${seqId++}`.padStart(24, "0"), ...(update.$setOnInsert ?? {}) };
        if (filter.key) target.key = filter.key;
        if (filter.bucket) target.bucket = filter.bucket;
        store.push(target);
      }
      if (target) {
        if (update.$set) Object.assign(target, update.$set);
        if (update.$inc) for (const [k, v] of Object.entries(update.$inc)) target[k] = (target[k] ?? 0) + v;
      }
      return makeQuery(target ? [target] : [], true);
    },
    async bulkWrite(ops) {
      for (const op of ops) {
        if (op.updateOne) {
          this.findOneAndUpdate(op.updateOne.filter, op.updateOne.update, { upsert: op.updateOne.upsert });
        }
      }
    },
  };
}

test("Phase 0 — Permission model, Audit TTL constants, IP Allowlist CIDR & FVA unit invariants", async t => {
  await t.test("ROLE_PERMISSIONS snapshot: frozen, least-privilege, zero private content break-glass", () => {
    assert.equal(Object.isFrozen(ROLE_PERMISSIONS), true);
    assert.equal(Object.isFrozen(ALL_PERMISSIONS), true);
    assert.deepEqual([...ADMIN_ROLES], [
      "super_admin",
      "ops_admin",
      "teacher_reviewer",
      "content_moderator",
      "support",
      "auditor",
    ]);

    // Ensure NO permission grants reading private submissions, rubrics, chat messages, PDFs, or private media
    for (const perm of ALL_PERMISSIONS) {
      assert.equal(
        /submission|rubric|chat\.messages|chat\.history|pdf|break_glass|private/i.test(perm),
        false,
        `Forbidden break-glass permission detected: ${perm}`,
      );
    }

    // Support and auditor have strictly read/export permissions (zero mutating permissions)
    for (const perm of ROLE_PERMISSIONS.support) {
      assert.match(perm, /\.read$/);
    }
    assert.deepEqual([...ROLE_PERMISSIONS.auditor], ["admin.audit.read", "admin.audit.export"]);
    assert.deepEqual([...ROLE_PERMISSIONS.teacher_reviewer], [
      "admin.teacher_reviews.read",
      "admin.teacher_reviews.decide",
    ]);
  });

  await t.test("Audit TTL is locked to 365 days, cannot be shortened by env, repository has no update/delete", () => {
    assert.equal(ADMIN_AUDIT_TTL_DAYS, 365);
    assert.equal(ADMIN_AUDIT_TTL_SECONDS, 365 * 86_400);
    assert.equal(resolveAuditTtlDays(undefined), 365);
    assert.equal(resolveAuditTtlDays("365"), 365);
    assert.throws(() => resolveAuditTtlDays("30"), /cannot be less than 365/);
    assert.throws(() => resolveAuditTtlDays("0"), /cannot be less than 365/);

    const auditIndexes = AdminAuditEventSchema.indexes();
    const ttlEntry = auditIndexes.find(([key]) => JSON.stringify(key) === '{"at":1}');
    assert.ok(ttlEntry, "TTL index on at must exist");
    assert.equal(ttlEntry[1].expireAfterSeconds, 31_536_000);

    const cpIndexes = AdminAuditCheckpointSchema.indexes();
    assert.equal(cpIndexes.some(([, opts]) => opts.expireAfterSeconds !== undefined), false);

    const repoMethods = Object.getOwnPropertyNames(AdminAuditRepository.prototype);
    assert.equal(repoMethods.some(m => /update|delete|remove|replace/i.test(m)), false);
  });

  await t.test("IP Allowlist parser: IPv4/IPv6 CIDR matching, startup syntax validation, fail-closed on prod", () => {
    assert.throws(() => parseIpAllowlist("not-an-ip"), /Invalid IP/);
    assert.throws(() => parseIpAllowlist("198.51.100.0/33"), /Invalid IPv4 CIDR/);
    assert.throws(() => parseIpAllowlist("2001:db8::/129"), /Invalid IPv6 CIDR/);
    assert.throws(() => parseIpAllowlist("127.0.0.1, "), /empty entry/);

    const empty = parseIpAllowlist("");
    assert.equal(empty.isAllowed("127.0.0.1", "production"), false, "Production must fail closed when empty");
    assert.equal(empty.isAllowed("127.0.0.1", "test"), true);

    const list = parseIpAllowlist("198.51.100.0/24, 2001:db8:abcd::/48, 203.0.113.7");
    assert.equal(list.isAllowed("198.51.100.42", "production"), true);
    assert.equal(list.isAllowed("::ffff:198.51.100.99", "production"), true);
    assert.equal(list.isAllowed("198.51.101.1", "production"), false);
    assert.equal(list.isAllowed("2001:db8:abcd:0001::1", "production"), true);
    assert.equal(list.isAllowed("2001:db8:ffff::1", "production"), false);
    assert.equal(list.isAllowed("203.0.113.7", "production"), true);
  });

  await t.test("Clerk fva evaluation fails closed on missing, wrong types, or missing MFA", () => {
    for (const bad of [undefined, null, "1,2", [], [1], [1, 2, 3], [NaN, 1], [1, -2], ["1", "2"], [1, -1], [1, 721]]) {
      assert.equal(evaluateClerkFva(bad).l1, false);
    }
    const l1Only = evaluateClerkFva([20, 60]);
    assert.deepEqual({ l1: l1Only.l1, l2: l1Only.l2, l3: l1Only.l3 }, { l1: true, l2: false, l3: false });
    const l2Ok = evaluateClerkFva([8, 9]);
    assert.deepEqual({ l1: l2Ok.l1, l2: l2Ok.l2, l3: l2Ok.l3 }, { l1: true, l2: true, l3: false });
    const l3Ok = evaluateClerkFva([2, 4]);
    assert.deepEqual({ l1: l3Ok.l1, l2: l3Ok.l2, l3: l3Ok.l3 }, { l1: true, l2: true, l3: true });
  });

  await t.test("PII masking & Excel formula injection escaping", () => {
    assert.equal(maskEmail("alice.nguyen@example.com"), "a***@e***.com");
    assert.equal(maskEmail(""), null);
    for (const dangerous of ["=CMD|' /C calc'!A0", "+SUM(A1:A2)", "-10+20", "@HYPERLINK(\"http://evil\")", "\t=1+1", "\r=1+1"]) {
      assert.equal(String(escapeSpreadsheetCell(dangerous)).startsWith("'"), true, dangerous);
    }
    assert.equal(escapeSpreadsheetCell("Bình thường"), "Bình thường");
    assert.equal(escapeSpreadsheetCell(42), 42);
  });

  await t.test("AUTH_REQUIRE_AZP=false emits missing-azp signal and passes; AUTH_REQUIRE_AZP=true rejects 401", async () => {
    const seenSignals = [];
    const { setMissingAzpObserver } = await import("../dist/auth/auth.guard.js");
    setMissingAzpObserver((_req, uid) => seenSignals.push(uid));

    class StubAuthGuard extends AuthGuard {
      verifySessionToken(token) {
        if (token === "no_azp_token") return Promise.resolve({ sub: "user_no_azp" });
        return Promise.resolve({ sub: "user_with_azp", azp: "http://localhost:3000" });
      }
    }
    const guard = new StubAuthGuard({ findByClerkId: async () => ({ clerkUserId: "user_no_azp", status: "active" }) });
    const prevSecret = process.env.CLERK_SECRET_KEY;
    const prevReqAzp = process.env.AUTH_REQUIRE_AZP;
    process.env.CLERK_SECRET_KEY = "sk_test_fixture";
    try {
      process.env.AUTH_REQUIRE_AZP = "false";
      const ctx1 = {
        switchToHttp: () => ({
          getRequest: () => ({ headers: { authorization: "Bearer no_azp_token" }, url: "/api/v1/me" }),
        }),
      };
      assert.equal(await guard.canActivate(ctx1), true);
      assert.deepEqual(seenSignals, ["user_no_azp"]);

      process.env.AUTH_REQUIRE_AZP = "true";
      await assert.rejects(() => guard.canActivate(ctx1), err => err instanceof UnauthorizedException);
    } finally {
      setMissingAzpObserver(null);
      if (prevSecret === undefined) delete process.env.CLERK_SECRET_KEY;
      else process.env.CLERK_SECRET_KEY = prevSecret;
      if (prevReqAzp === undefined) delete process.env.AUTH_REQUIRE_AZP;
      else process.env.AUTH_REQUIRE_AZP = prevReqAzp;
    }
  });

  await t.test("Pure abuse rule engine & 24h risk decay", () => {
    const emptySnap = {
      forbiddenFieldCount1h: 0,
      distinctNotFoundTargets10m: 0,
      failedJoinClassCount1h: 0,
      chatRequests1h: 0,
      chatRateLimited1h: 0,
      maxDuplicatePromptHashCount1h: 0,
      mediaGrantIpMismatch1h: 0,
      operationKeyConflicts1h: 0,
      uploadQuotaHits1h: 0,
      distinctIps1h: 1,
      missingAzpCount1h: 10, // Missing azp ALONE must NOT trigger any rule!
      otherAnomalyCount1h: 0,
    };
    assert.deepEqual(evaluateAbuseRules(emptySnap), []);

    const hits = evaluateAbuseRules(
      { ...emptySnap, forbiddenFieldCount1h: 1, distinctNotFoundTargets10m: 22 },
      mergeAbuseRuleConfigs(DEFAULT_ABUSE_RULES),
    );
    assert.deepEqual(hits.map(h => h.ruleId).sort(), ["forbidden_field_probe", "resource_enumeration"]);
    assert.equal(hits.find(h => h.ruleId === "forbidden_field_probe").severity, "high");

    const t0 = new Date("2026-12-08T00:00:00.000Z");
    const t24 = new Date("2026-12-09T00:00:00.000Z");
    assert.equal(decayRiskScore(80, t0, t24, 24), 40);
  });

  await t.test("AI entitlement bonusCredits consumption depletes accurately after trial quota is exhausted", async () => {
    const accountsMap = new Map([["u_bonus", { _id: "u_bonus", trial: 5, trialUsed: 5, bonusCredits: 2, active: "u_bonus:req1", leaseUntil: new Date(Date.now() + 60_000) }]]);
    const jobsMap = new Map([["u_bonus:req1", { _id: "u_bonus:req1", userId: "u_bonus", requestId: "req1", state: "THINKING", reservation: "trial", leaseUntil: new Date(Date.now() + 60_000) }]]);
    const fakeConn = {
      name: "test",
      getClient: () => ({
        db: () => ({
          collection: name => ({
            findOne: async q => (name === "ai_chat_accounts" ? accountsMap.get(q._id) : jobsMap.get(q._id)) ?? null,
            updateOne: async (q, u) => {
              const map = name === "ai_chat_accounts" ? accountsMap : jobsMap;
              const doc = map.get(q._id);
              if (!doc) return { modifiedCount: 0 };
              if (u.$set) Object.assign(doc, u.$set);
              if (u.$inc) for (const [k, v] of Object.entries(u.$inc)) doc[k] = (doc[k] ?? 0) + v;
              if (u.$unset) for (const k of Object.keys(u.$unset)) delete doc[k];
              return { modifiedCount: 1 };
            },
          }),
        }),
      }),
    };
    const store = new ChatStore(fakeConn, { run: fn => fn({}) });
    assert.equal(chatEntitlement(accountsMap.get("u_bonus")).remaining, 2);
    await store.finish({ _id: "u_bonus:req1", userId: "u_bonus" }, { text: "ok", generated: true });
    assert.equal(accountsMap.get("u_bonus").bonusCredits, 1);
    assert.equal(chatEntitlement(accountsMap.get("u_bonus")).remaining, 1);
  });
});

test("HTTP Guard Chain, Intents 4-Eyes, Audit Chain & Excel Streaming, Trust Proxy & Phase 5 Rate Limit", async t => {
  const usersStore = new Map([
    ["admin_super_1", { _id: "u1", clerkUserId: "admin_super_1", role: "teacher", locale: "vi", displayName: "Super 1", status: "active", revision: 1 }],
    ["admin_super_2", { _id: "u2", clerkUserId: "admin_super_2", role: "teacher", locale: "vi", displayName: "Super 2", status: "active", revision: 1 }],
    ["admin_support", { _id: "u3", clerkUserId: "admin_support", role: "student", locale: "vi", displayName: "Support", status: "active", revision: 1 }],
    ["admin_revoked", { _id: "u4", clerkUserId: "admin_revoked", role: "student", locale: "vi", displayName: "Revoked", status: "active", revision: 1 }],
    ["user_student", { _id: "u5", clerkUserId: "user_student", role: "student", locale: "vi", displayName: "Student A", status: "active", revision: 1 }],
    ["user_target", { _id: "u6", clerkUserId: "user_target", role: "student", locale: "en", displayName: "=EvilFormula", status: "active", revision: 1 }],
  ]);

  const principalModel = createInMemoryModel([
    { _id: "admin_super_1", roles: ["super_admin"], status: "active", grantedBy: "system:cli", revision: 1 },
    { _id: "admin_super_2", roles: ["super_admin"], status: "active", grantedBy: "system:cli", revision: 1 },
    { _id: "admin_support", roles: ["support"], status: "active", grantedBy: "admin_super_1", revision: 1 },
    { _id: "admin_revoked", roles: ["ops_admin"], status: "revoked", grantedBy: "admin_super_1", revision: 2 },
  ]);
  const sessionModel = createInMemoryModel();
  const intentModel = createInMemoryModel();
  const auditModel = createInMemoryModel();
  const checkpointModel = createInMemoryModel();
  const receiptModel = createInMemoryModel();
  const identityOutboxModel = createInMemoryModel();
  const adminMailModel = createInMemoryModel();
  const settingModel = createInMemoryModel();
  const signalModel = createInMemoryModel();
  const counterModel = createInMemoryModel();
  const caseModel = createInMemoryModel();
  const restrictionModel = createInMemoryModel();

  const rawCollections = {
    users: {
      find: () => ({
        toArray: async () => [...usersStore.values()],
        sort: () => ({
          skip: () => ({
            limit: () => ({ toArray: async () => [...usersStore.values()] }),
          }),
        }),
      }),
      countDocuments: async () => usersStore.size,
      findOne: async q => usersStore.get(q.clerkUserId) ?? null,
      updateOne: async (q, u) => {
        const doc = usersStore.get(q.clerkUserId);
        if (doc && u.$set) Object.assign(doc, u.$set);
      },
      findOneAndUpdate: async (q, u) => {
        const doc = usersStore.get(q.clerkUserId);
        if (!doc) return null;
        if (q.$or && !q.$or.some(cond => cond.revision === doc.revision)) return null;
        if (u.$set) Object.assign(doc, u.$set);
        return doc;
      },
      aggregate: () => ({ toArray: async () => [{ _id: "active", count: usersStore.size }] }),
    },
    teacher_applications: {
      find: () => ({ toArray: async () => [{ _id: "user_target", profile: { email: "target.secret@school.edu.vn" } }] }),
      findOne: async q => (q._id === "user_target" ? { _id: "user_target", status: "PENDING", profile: { email: "target.secret@school.edu.vn" } } : null),
    },
    teacher_application_mail: {
      find: () => ({ sort: () => ({ limit: () => ({ toArray: async () => [] }) }) }),
      countDocuments: async () => 0,
    },
    classes: {
      find: () => ({ sort: () => ({ skip: () => ({ limit: () => ({ toArray: async () => [{ _id: "507f1f77bcf86cd799439011", name: "HSK 1", code: "HSK101", status: "active", teacherId: "admin_super_1" }] }) }) }) }),
      countDocuments: async () => 1,
      findOne: async () => ({ _id: "507f1f77bcf86cd799439011", name: "HSK 1", code: "HSK101", status: "active", teacherId: "admin_super_1" }),
      aggregate: () => ({ toArray: async () => [{ _id: "active", count: 1 }] }),
    },
    classmemberships: { countDocuments: async () => 0, aggregate: () => ({ toArray: async () => [] }) },
    lessons: {
      find: () => ({ sort: () => ({ skip: () => ({ limit: () => ({ toArray: async () => [{ _id: "507f1f77bcf86cd799439012", title: "Bài 1", slug: "bai-1", scope: "public", status: "published", teacherId: "admin_super_1", currentVersion: 1, publishedVersion: 1 }] }) }) }) }),
      countDocuments: async () => 1,
      aggregate: () => ({ toArray: async () => [] }),
    },
    weeklychallenges: { countDocuments: async () => 0 },
    openActivities: { countDocuments: async () => 0, aggregate: () => ({ toArray: async () => [] }) },
    openSubmissionAssets: {
      find: () => ({ sort: () => ({ skip: () => ({ limit: () => ({ toArray: async () => [{ _id: "507f1f77bcf86cd799439013", status: "ready", providerIdentity: { publicId: "MUST_NEVER_LEAK", cloudName: "secret_cloud" }, metadata: { kind: "audio", format: "mp3", bytes: 1024 }, orphanedAt: new Date(Date.now() - 48 * 3600_000), refs: [], backupHolds: [], deletionFence: null }] }) }) }) }),
      countDocuments: async () => 1,
      aggregate: () => ({ toArray: async () => [] }),
    },
    mediaassets: { aggregate: () => ({ toArray: async () => [] }) },
    openMediaIntents: { aggregate: () => ({ toArray: async () => [] }) },
    ai_chat_accounts: {
      findOne: async () => null,
      updateOne: async () => ({}),
    },
    ai_chat_requests: { countDocuments: async () => 0 },
    admin_mail_outbox: { countDocuments: async () => 0 },
    webhookreceipts: { countDocuments: async () => 0 },
    dailyActivities: { aggregate: () => ({ toArray: async () => [] }) },
    practiceattempts: { countDocuments: async () => 0 },
    challengeattempts: { countDocuments: async () => 0 },
    openSubmissions: { countDocuments: async () => 0 },
  };

  const fakeConnection = {
    name: "kazhen_test_mem",
    getClient: () => ({ db: () => ({ collection: name => rawCollections[name] ?? { countDocuments: async () => 0, aggregate: () => ({ toArray: async () => [] }) } }) }),
  };

  class ProbePublicController {
    joinClass(body) { return { joined: true, body }; }
    probeError(id) {
      throw new ForbiddenException({ code: "OPEN_RESOURCE_NOT_FOUND", message: `Missing ${id}` });
    }
  }
  Controller("")(ProbePublicController);
  let desc = Object.getOwnPropertyDescriptor(ProbePublicController.prototype, "joinClass");
  Post("classes/join")(ProbePublicController.prototype, "joinClass", desc);
  UseGuards(AuthGuard)(ProbePublicController.prototype, "joinClass", desc);
  RateLimitPolicy("join_class")(ProbePublicController.prototype, "joinClass", desc);
  Body()(ProbePublicController.prototype, "joinClass", 0);
  Reflect.defineMetadata("design:paramtypes", [OperationKeyDto], ProbePublicController.prototype, "joinClass");

  desc = Object.getOwnPropertyDescriptor(ProbePublicController.prototype, "probeError");
  Get("open-submissions/:id")(ProbePublicController.prototype, "probeError", desc);
  UseGuards(AuthGuard)(ProbePublicController.prototype, "probeError", desc);
  Param("id")(ProbePublicController.prototype, "probeError", 0);
  Reflect.defineMetadata("design:paramtypes", [String], ProbePublicController.prototype, "probeError");

  const originalCanActivate = AuthGuard.prototype.canActivate;
  // Token format: userId|f2Age|sid
  AuthGuard.prototype.canActivate = async function (context) {
    const req = context.switchToHttp().getRequest();
    const auth = req.headers.authorization;
    if (!auth || !auth.startsWith("Bearer ")) throw new UnauthorizedException();
    const [userId, f2Raw, sid = "sess_1"] = auth.slice(7).split("|");
    const f2 = f2Raw === "missing" ? undefined : Number(f2Raw);
    req.user = {
      clerkUserId: userId,
      claims: {
        sub: userId,
        sid,
        ...(f2 !== undefined ? { fva: [1, f2] } : {}),
      },
    };
    const dbUser = usersStore.get(userId);
    const url = String(req.originalUrl ?? req.url ?? "");
    const isAdminRoute = /^\/(?:api\/v1\/)?admin(?:\/|\?|$)/.test(url);
    if (dbUser?.status === "suspended" && !isAdminRoute) {
      throw new ForbiddenException({ code: "ACCOUNT_SUSPENDED", message: "Account is temporarily suspended." });
    }
    if (dbUser) req.dbUser = dbUser;
    return true;
  };
  t.after(() => { AuthGuard.prototype.canActivate = originalCanActivate; });

  class AdminTestModule {}
  const grantCalls = [];
  const systemNotifications = new Map();
  const publishCalls = [];
  const testPromotionId = "507f1f77bcf86cd799439012";
  Module({
    controllers: [AdminController, AdminNotificationsController, AdminHybridController, AdminRefundController, RefundController, MeController, UsersController, ProbePublicController],
    providers: [
      { provide: HybridStore, useValue: {
        async adminOverview() { return { states: [], providerCost: null }; },
        async adminLedger(page, limit) { return { items: [], page, limit, total: 0 }; },
        async adminKnowledge(page, limit) { return { items: [], page, limit, total: 0 }; },
        async adminJobs(page, limit) { return { items: [], page, limit, total: 0 }; },
      } },
      { provide: RefundService, useValue: {
        async eligibility(userId, orderId) { return { eligible: userId === "user_student", orderId }; },
        async create(userId, orderId, dto) { return { userId, orderId, reason: dto.reason }; },
        async overview() { return { total: 0, refundedAmountVnd: 0 }; },
        async list() { return { data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 0 } }; },
        async detail(id) { return { id, status: "PENDING" }; },
        async review(id, dto) { return { id, status: dto.action === "APPROVE" ? "APPROVED" : "REJECTED" }; },
      } },
      { provide: getConnectionToken(), useValue: fakeConnection },
      { provide: getModelToken("AdminPrincipal"), useValue: principalModel },
      { provide: getModelToken("AdminConsoleSession"), useValue: sessionModel },
      { provide: getModelToken("AdminActionIntent"), useValue: intentModel },
      { provide: getModelToken("AdminAuditEvent"), useValue: auditModel },
      { provide: getModelToken("AdminAuditCheckpoint"), useValue: checkpointModel },
      { provide: getModelToken("AdminOperationReceipt"), useValue: receiptModel },
      { provide: getModelToken("AdminIdentityOutbox"), useValue: identityOutboxModel },
      { provide: getModelToken("AdminMailOutbox"), useValue: adminMailModel },
      { provide: getModelToken("SystemSetting"), useValue: settingModel },
      { provide: getModelToken("SecuritySignal"), useValue: signalModel },
      { provide: getModelToken("SecurityCounter"), useValue: counterModel },
      { provide: getModelToken("AbuseCase"), useValue: caseModel },
      { provide: getModelToken("UserRestriction"), useValue: restrictionModel },
      { provide: TransactionService, useValue: { run: fn => fn({}) } },
      { provide: NotificationService, useValue: {
        async emit(event) { systemNotifications.set(event.eventKey, event); },
        async maintain() {},
        async publishDraft(id, revision) { publishCalls.push({ id, revision }); return { id, recipientCount: 2 }; },
      } },
      { provide: BillingService, useValue: {
        async grantPromotionInSession(input, session) {
          assert.ok(session);
          grantCalls.push(input);
          return { result: { id: testPromotionId, planId: input.planId }, targetId: testPromotionId };
        },
        async revokePromotionInSession(userId, promotionId, actorId, _reason, session) {
          assert.ok(session);
          assert.equal(userId, "user_student");
          assert.equal(actorId, "admin_super_1");
          return { result: { id: promotionId, planId: "student_plus", status: "revoked" }, targetId: promotionId };
        },
      } },
      {
        provide: UsersRepository,
        useValue: {
          findByClerkId: async id => usersStore.get(id) ?? null,
          findOrCreateFromClerk: async id => usersStore.get(id),
        },
      },
      UsersService,
      { provide: MailService, useValue: { sendMail: async () => ({ success: true, messageId: "msg_1" }) } },
      { provide: XpEventsRepository, useValue: { getUserTotalXp: async () => 120 } },
      { provide: TeacherApplications, useValue: { kickMailQueue() {}, list: async () => ({ items: [], next: null }) } },
      AdminAuditRepository,
      AdminAuditService,
      AdminIntentsService,
      AdminOutboxService,
      AdminOpsService,
      SecuritySignalService,
      AdminIpAllowlistGuard,
      AdminPrincipalGuard,
      AdminConsoleSessionGuard,
      PermissionGuard,
      StepUpGuard,
      AdminRateLimitGuard,
      RateLimitGuard,
      SecurityEnforcementInterceptor,
      { provide: IP_DENIED_SIGNAL_SINK, useExisting: SecuritySignalService },
      { provide: USER_RESTRICTIONS_READER, useExisting: SecuritySignalService },
      { provide: APP_GUARD, useExisting: RateLimitGuard },
      { provide: APP_INTERCEPTOR, useExisting: SecurityEnforcementInterceptor },
    ],
  })(AdminTestModule);

  process.env.ADMIN_TRUST_PROXY_HOPS = "1";
  const app = await NestFactory.create(AdminTestModule, { logger: false });
  configureHttpContract(app);
  await app.listen(0, "127.0.0.1");
  t.after(() => {
    delete process.env.ADMIN_TRUST_PROXY_HOPS;
    delete process.env.ADMIN_IP_ALLOWLIST;
    return app.close();
  });

  const base = await app.getUrl();
  const opsService = app.get(AdminOpsService);
  const outboxService = app.get(AdminOutboxService);
  const auditService = app.get(AdminAuditService);
  const securityService = app.get(SecuritySignalService);
  const rateLimitGuard = app.get(RateLimitGuard);
  const adminRateGuard = app.get(AdminRateLimitGuard);

  const revokedClerkUsers = [];
  outboxService.setClerkRevokerForTesting(async uid => { revokedClerkUsers.push(uid); });
  outboxService.setEmailResolverForTesting(async uid => `${uid}@example.com`);
  opsService.setPiiLookupForTesting(async () => ({
    email: "target.secret@school.edu.vn",
    emailVerified: true,
    fullName: "Target User",
  }));

  async function api(path, { token, method = "GET", body, xff } = {}) {
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (xff) headers["X-Forwarded-For"] = xff;
    const res = await fetch(`${base}/api/v1${path}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const ct = res.headers.get("content-type") ?? "";
    if (ct.includes("spreadsheetml")) {
      return { status: res.status, headers: res.headers, buffer: Buffer.from(await res.arrayBuffer()) };
    }
    return { status: res.status, headers: res.headers, json: await res.json() };
  }

  await t.test("1. Stealth 404 for non-admin, revoked admin, missing MFA, missing fva, and spoofed X-Forwarded-For", async () => {
    // Non-admin student -> 404 NOT_FOUND + no-store
    const nonAdmin = await api("/admin/me", { token: "user_student|1|s1" });
    assert.equal(nonAdmin.status, 404);
    assert.equal(nonAdmin.headers.get("cache-control"), "no-store");
    for (const path of ["/admin/payments/overview", "/admin/payments/orders", "/admin/payments/transactions", "/admin/payments/refunds", "/admin/payments/refunds/overview", "/admin/payments/refunds/507f1f77bcf86cd799439011"]) {
      assert.equal((await api(path, {token:"user_student|1|s1"})).status,404);
    }
    assert.equal((await api("/admin/payments/transactions/507f1f77bcf86cd799439011/reconcile", {
      token:"user_student|1|s1", method:"POST", body:{action:"mark_resolved",reason:"Unauthorized payment mutation",operationKey:"payment_unauthorized"},
    })).status,404);
    for (const token of ["user_student|1|s1", "user_teacher|1|s1"]) {
      const path = "/admin/users/user_student/promotions";
      const body = { planId: "student_plus", durationDays: 30, reason: "Unauthorized promotion", operationKey: "promotion_unauthorized" };
      assert.equal((await api(path, { token, method: "POST", body })).status, 404);
      assert.equal((await api(`${path}/507f1f77bcf86cd799439011/revoke`, { token, method: "POST", body })).status, 404);
    }

    // Revoked admin -> 404
    assert.equal((await api("/admin/me", { token: "admin_revoked|1|s2" })).status, 404);

    // Missing MFA (fva[1] = -1) -> 404
    assert.equal((await api("/admin/me", { token: "admin_super_1|-1|s3" })).status, 404);

    // Missing fva claim -> 404 (fail closed)
    assert.equal((await api("/admin/me", { token: "admin_super_1|missing|s4" })).status, 404);

    // IP Allowlist + Trust Proxy (1 hop): XFF="198.51.100.10, 203.0.113.99" -> real 1-hop IP is 203.0.113.99 (blocked!)
    process.env.ADMIN_IP_ALLOWLIST = "198.51.100.0/24";
    const spoofed = await api("/admin/me", {
      token: "admin_super_1|2|s5",
      xff: "198.51.100.10, 203.0.113.99",
    });
    assert.equal(spoofed.status, 404, "Attacker-prepended X-Forwarded-For must not bypass trust proxy");

    // Legitimate proxy hop XFF="203.0.113.99, 198.51.100.10" -> 1-hop IP is 198.51.100.10 (allowed!)
    const allowedHop = await api("/admin/me", {
      token: "admin_super_1|2|s5",
      xff: "203.0.113.99, 198.51.100.10",
    });
    assert.equal(allowedHop.status, 200);
    assert.equal(allowedHop.json.data.adminId, "admin_super_1");
    delete process.env.ADMIN_IP_ALLOWLIST;
  });

  await t.test("Hybrid Admin read APIs enforce guard chain, bounded DTOs and secret-free responses", async () => {
    for (const token of ["user_student|1|s1", "user_teacher|1|s1", "admin_super_1|-1|s3"]) {
      assert.equal((await api("/admin/ai/hybrid/overview", { token })).status, 404);
    }
    const token = "admin_super_1|1|hybrid_read";
    const overview = await api("/admin/ai/hybrid/overview", { token });
    assert.equal(overview.status, 200);
    assert.equal(overview.json.data.provider.productionEnabled, false);
    assert.equal(overview.json.data.providerCost, null);
    assert.equal((await api("/admin/ai/hybrid/ledger?limit=101", { token })).status, 400);
    assert.equal((await api("/admin/ai/hybrid/ledger?prompt=forged", { token })).status, 400);
    assert.equal((await api("/admin/ai/hybrid/ledger?page=1&limit=10", { token })).status, 200);
    assert.equal((await api("/admin/ai/hybrid/knowledge?state=ready", { token })).status, 200);
    assert.equal((await api("/admin/ai/hybrid/jobs?limit=10", { token })).status, 200);
    assert.equal((await api("/admin/ai/hybrid/ledger?kind=unknown", { token })).status, 400);
    const path = "/admin/ai/hybrid/accounts/user_teacher/adjustments";
    const body = { delta: 1000, operationKey: "pdf_credits", reason: "Adjustment approved by support" };
    assert.equal((await api(path, { token: "user_student|1|credit_user", method: "POST", body })).status, 404);
    assert.equal((await api(path, { token: "admin_support|1|credit_support", method: "POST", body })).status, 403);
    assert.equal((await api(path, { token: "admin_super_2|25|credit_mfa", method: "POST", body })).json.error.code, "STEP_UP_REQUIRED");
    assert.equal((await api(path, { token: "admin_super_2|1|credit_dto", method: "POST", body: { ...body, actorId: "forged" } })).status, 400);
  });

  await t.test("Refund routes enforce admin MFA/permissions and strict financial DTOs", async () => {
    const id = "507f1f77bcf86cd799439011";
    const body = { action: "APPROVE", operationKey: "refund_review", expectedRevision: 1, reviewToken: "a".repeat(64), reason: "Đã xem đầy đủ thông tin đối soát" };
    const path = `/admin/payments/refunds/${id}/review`;
    assert.equal((await api(path, { token: "user_student|1|refund_user", method: "POST", body })).status, 404);
    assert.equal((await api(path, { token: "admin_super_1|25|refund_l2", method: "POST", body })).status, 403);
    assert.equal((await api(path, { token: "admin_super_1|1|refund_ok", method: "POST", body: { ...body, amountVnd: 1 } })).status, 400);
    assert.equal((await api(path, { token: "admin_super_1|1|refund_ok", method: "POST", body: { ...body, reason: "" } })).status, 400);
    const accepted = await api(path, { token: "admin_super_1|1|refund_ok", method: "POST", body });
    assert.equal(accepted.status, 201); assert.equal(accepted.json.data.status, "APPROVED");
    const userPath = `/billing/orders/${id}/refunds`;
    const request = { operationKey: "refund_user_request", reason: "TECHNICAL", consent: true };
    assert.equal((await api(userPath, { token: "user_student|1|refund_user", method: "POST", body: { ...request, amountVnd: 1 } })).status, 400);
    assert.equal((await api(userPath, { token: "user_student|1|refund_user", method: "POST", body: { ...request, consent: false } })).status, 400);
    assert.equal((await api(userPath, { token: "user_student|1|refund_user", method: "POST", body: request })).status, 201);
  });

  await t.test("2. StepUpGuard L2/L3 returns 403 STEP_UP_REQUIRED with Clerk SDK ReverificationConfig; PermissionGuard audits denied", async () => {
    // L2 endpoint with f2Age = 25 min (> 10m)
    const l2 = await api("/admin/users/user_target/suspend", {
      token: "admin_super_1|25|s_step",
      method: "POST",
      body: { reason: "Suspending account for policy violation", operationKey: "op_step_l2" },
    });
    assert.equal(l2.status, 403);
    assert.equal(l2.json.error.code, "STEP_UP_REQUIRED");
    assert.equal(l2.json.error.retryable, false);
    assert.deepEqual(l2.json.error.reverification, { level: "second_factor", afterMinutes: 10 });
    const paymentStepUp = await api("/admin/payments/transactions/507f1f77bcf86cd799439011/reconcile", {
      token:"admin_super_1|25|s_step", method:"POST", body:{action:"mark_resolved",reason:"Requires recent MFA verification",operationKey:"payment_step_up"},
    });
    assert.equal(paymentStepUp.status,403);
    assert.equal(paymentStepUp.json.error.code,"STEP_UP_REQUIRED");
    const promotionStepUp = await api("/admin/users/user_student/promotions", {
      token: "admin_super_1|25|s_step", method: "POST",
      body: { planId: "student_plus", reason: "Requires recent MFA verification", operationKey: "promotion_step_up" },
    });
    assert.equal(promotionStepUp.status, 403);
    assert.equal(promotionStepUp.json.error.code, "STEP_UP_REQUIRED");

    // L3 endpoint with f2Age = 8 min (> 5m)
    const l3 = await api("/admin/action-intents", {
      token: "admin_super_1|8|s_step",
      method: "POST",
      body: {
        action: "update_system_settings",
        payload: { maintenanceMode: true, expectedRevision: 0 },
        reason: "Scheduled database maintenance window",
        operationKey: "op_step_l3",
      },
    });
    assert.equal(l3.status, 403);
    assert.equal(l3.json.error.code, "STEP_UP_REQUIRED");
    assert.deepEqual(l3.json.error.reverification, { level: "multi_factor", afterMinutes: 5 });

    // Support lacks admin.users.suspend -> 403 ADMIN_FORBIDDEN + denied audit event
    const denied = await api("/admin/users/user_target/suspend", {
      token: "admin_support|2|s_sup",
      method: "POST",
      body: { reason: "Support trying unauthorized suspend", operationKey: "op_sup_deny" },
    });
    assert.equal(denied.status, 403);
    assert.equal(denied.json.error.code, "ADMIN_FORBIDDEN");
    assert.equal(auditModel._store.some(e => e.actorId === "admin_support" && e.outcome === "denied"), true);
  });

  await t.test("Promotion endpoints validate DTOs and audit one mutation on replay", async promotionTest => {
    promotionTest.after(() => {
      rateLimitGuard.resetForTesting();
      adminRateGuard.resetForTesting();
    });
    const path = "/admin/users/user_student/promotions";
    const token = "admin_super_1|2|s_promo";
    const body = { planId: "student_plus", reason: "Test audited promotion grant", operationKey: "grant_promo_test" };
    assert.equal((await api(path, { token, method: "POST", body: { ...body, durationDays: 0 } })).status, 400);
    assert.equal((await api(path, { token, method: "POST", body: { ...body, actorId: "user_student" } })).status, 400);
    assert.equal(systemNotifications.has(`promotion.grant:${testPromotionId}`), false);
    assert.equal((await api("/admin/ai/accounts/user_student/entitlement-adjustments", {
      token, method: "POST", body: { delta: 0, plan: "teacher_pro", reason: body.reason, operationKey: "legacy_plan_grant" },
    })).status, 400);
    const grant = await api(path, { token, method: "POST", body });
    assert.equal(grant.status, 201);
    assert.equal(systemNotifications.get(`promotion.grant:${testPromotionId}`)?.targetUserKey, "user_student");
    assert.equal((await api(path, { token, method: "POST", body })).json.data.id, testPromotionId);
    assert.equal(grantCalls.length, 1);
    assert.equal(grantCalls[0].durationDays, 30);
    assert.equal(grantCalls[0].actorId, "admin_super_1");
    assert.equal((await api(path, { token, method: "POST", body: { ...body, durationDays: 7 } })).status, 409);
    const revoked = await api(`${path}/${testPromotionId}/revoke`, { token, method: "POST", body: { reason: "Test audited promotion revoke", operationKey: "revoke_promo_test" } });
    assert.equal(revoked.status, 201);
    assert.equal(systemNotifications.get(`promotion.revoke:${testPromotionId}`)?.message.includes("Test audited"), false);
    for (const action of ["admin.users.promotion.grant", "admin.users.promotion.revoke"]) {
      assert.equal(auditModel._store.filter(event => event.action === action && event.outcome === "success").length, 1);
    }
  });

  await t.test("Notification publishing enforces Admin authorization, DTO validation, step-up and operation replay", async () => {
    const path = `/admin/notifications/${testPromotionId}/publish`;
    const body = { expectedRevision: 1, reason: "Publish notification fixture", operationKey: "notification_publish_fixture" };
    const send = (token, payload = body) => api(path, { token, method: "POST", body: payload });
    assert.equal((await send("user_student|2|s1")).status, 404);
    assert.equal((await send("user_teacher|2|s1")).status, 404);
    const stale = await send("admin_super_1|25|s_note");
    assert.equal(stale.status, 403);
    assert.equal(stale.json.error.code, "STEP_UP_REQUIRED");
    assert.equal((await send("admin_super_1|2|s_note", { ...body, recipientCount: 999 })).status, 400);
    assert.equal(publishCalls.length, 0);
    assert.equal((await send("admin_super_1|2|s_note")).json.data.recipientCount, 2);
    assert.equal((await send("admin_super_1|2|s_note")).status, 201);
    assert.deepEqual(publishCalls, [{ id: testPromotionId, revision: 1 }]);
    adminRateGuard.resetForTesting();
  });

  await t.test("3. Phase 1: PII masked in user list, self-target blocked, OCC 409, suspend blocks /me + revokes Clerk via outbox", async () => {
    const list = await api("/admin/users", { token: "admin_support|2|s_sup" });
    assert.equal(list.status, 200);
    const rawListJson = JSON.stringify(list.json);
    assert.equal(rawListJson.includes("target.secret@school.edu.vn"), false, "Raw email must never leak in list");
    const targetRow = list.json.data.find(u => u.clerkUserId === "user_target");
    assert.equal(targetRow.emailMasked, "t***@s***.vn");

    // Self-target forbidden
    const selfSuspend = await api("/admin/users/admin_super_1/suspend", {
      token: "admin_super_1|2|s_s1",
      method: "POST",
      body: { reason: "Trying to suspend myself accidentally", operationKey: "op_self_1" },
    });
    assert.equal(selfSuspend.status, 403);
    assert.equal(selfSuspend.json.error.code, "ADMIN_SELF_TARGET_FORBIDDEN");

    // Suspend user_target + idempotent replay + conflict on different reason
    const sus1 = await api("/admin/users/user_target/suspend", {
      token: "admin_super_1|2|s_s1",
      method: "POST",
      body: { reason: "Confirmed spam abuse on classroom join", operationKey: "op_sus_target_1" },
    });
    assert.equal(sus1.status, 201);
    assert.equal(sus1.json.data.status, "suspended");

    const replay = await api("/admin/users/user_target/suspend", {
      token: "admin_super_1|2|s_s1",
      method: "POST",
      body: { reason: "Confirmed spam abuse on classroom join", operationKey: "op_sus_target_1" },
    });
    assert.deepEqual(replay.json.data, sus1.json.data);

    const conflict = await api("/admin/users/user_target/suspend", {
      token: "admin_super_1|2|s_s1",
      method: "POST",
      body: { reason: "Different reason with reused operationKey", operationKey: "op_sus_target_1" },
    });
    assert.equal(conflict.status, 409);
    assert.equal(conflict.json.error.code, "OPERATION_KEY_CONFLICT");

    // Suspended user calling /me receives 403 ACCOUNT_SUSPENDED
    const blockedMe = await api("/me", { token: "user_target|2|s_u" });
    assert.equal(blockedMe.status, 403);
    assert.equal(blockedMe.json.error.code, "ACCOUNT_SUSPENDED");

    await outboxService.drainIdentityOutbox();
    assert.equal(revokedClerkUsers.includes("user_target"), true);

    // OCC conflict on role change (revision is now 2, passing expectedRevision: 1 -> 409)
    const occFail = await api("/admin/users/user_target/role", {
      token: "admin_super_1|2|s_s1",
      method: "PATCH",
      body: { role: "teacher", expectedRevision: 1, reason: "Promote user to teacher role", operationKey: "op_role_occ" },
    });
    assert.equal(occFail.status, 409);
    assert.equal(occFail.json.error.code, "REVISION_CONFLICT");
    assert.equal(occFail.json.error.currentRevision, 2);

    // Unsuspend user_target for subsequent tests
    await api("/admin/users/user_target/unsuspend", {
      token: "admin_super_1|2|s_s1",
      method: "POST",
      body: { reason: "Appeal accepted and account restored", operationKey: "op_unsus_target_1" },
    });
  });

  await t.test("4. Phase 2: Strict field whitelist on classes, public lessons, and media orphans (zero private leaks)", async () => {
    const classesRes = await api("/admin/classes", { token: "admin_support|2|s_sup" });
    assert.equal(classesRes.status, 200);
    assert.deepEqual(Object.keys(classesRes.json.data[0]).sort(), [
      "code",
      "createdAt",
      "id",
      "lessonCount",
      "memberCounts",
      "name",
      "openActivityCount",
      "status",
      "teacherDisplayName",
      "teacherId",
      "updatedAt",
    ]);

    const orphansRes = await api("/admin/media/orphans", { token: "admin_super_1|2|s_s1" });
    assert.equal(orphansRes.status, 200);
    const orphanStr = JSON.stringify(orphansRes.json);
    assert.equal(orphanStr.includes("MUST_NEVER_LEAK"), false, "Cloudinary publicId must never leak");
    assert.equal(orphanStr.includes("secret_cloud"), false, "Cloudinary cloudName must never leak");
  });

  await t.test("5. Phase 0 & 4: Action Intents security (4-eyes grant_admin_role, self-approve, wrong actor/sid/hash, single-use)", async () => {
    adminRateGuard.resetForTesting();
    // Create grant_admin_role intent -> requiredApprovals = 1, status = pending
    const createGrant = await api("/admin/action-intents", {
      token: "admin_super_1|2|s_s1",
      method: "POST",
      body: {
        action: "grant_admin_role",
        payload: { targetUserId: "user_student", role: "auditor" },
        reason: "Appointing external compliance auditor",
        operationKey: "op_intent_grant_1",
      },
    });
    assert.equal(createGrant.status, 201);
    const grantIntent = createGrant.json.data;
    assert.equal(grantIntent.requiredApprovals, 1);
    assert.equal(grantIntent.status, "pending");

    // Cannot confirm before second-admin approval
    const prematureConfirm = await api(`/admin/action-intents/${grantIntent.id}/confirm`, {
      token: "admin_super_1|2|s_s1",
      method: "POST",
      body: { payloadHash: grantIntent.payloadHash, reason: "Premature confirm attempt", operationKey: "op_premature" },
    });
    assert.equal(prematureConfirm.status, 409);
    assert.equal(prematureConfirm.json.error.code, "ADMIN_INTENT_APPROVAL_REQUIRED");

    // Self-approval rejected with 403
    const selfApprove = await api(`/admin/action-intents/${grantIntent.id}/approve`, {
      token: "admin_super_1|2|s_s1",
      method: "POST",
      body: { reason: "Trying to approve my own grant intent", operationKey: "op_self_app" },
    });
    assert.equal(selfApprove.status, 403);
    assert.equal(selfApprove.json.error.code, "ADMIN_SELF_APPROVAL_FORBIDDEN");

    // Second super_admin approves -> status becomes approved
    const approved = await api(`/admin/action-intents/${grantIntent.id}/approve`, {
      token: "admin_super_2|2|s_s2",
      method: "POST",
      body: { reason: "Verified auditor onboarding authorization", operationKey: "op_approve_2" },
    });
    assert.equal(approved.status, 201);
    assert.equal(approved.json.data.status, "approved");

    // Wrong actor cannot confirm
    const wrongActor = await api(`/admin/action-intents/${grantIntent.id}/confirm`, {
      token: "admin_super_2|2|s_s2",
      method: "POST",
      body: { payloadHash: grantIntent.payloadHash, reason: "Wrong actor trying to confirm", operationKey: "op_wrong_actor" },
    });
    assert.equal(wrongActor.status, 403);

    // Wrong session sid cannot confirm
    const wrongSid = await api(`/admin/action-intents/${grantIntent.id}/confirm`, {
      token: "admin_super_1|2|different_sid",
      method: "POST",
      body: { payloadHash: grantIntent.payloadHash, reason: "Confirming from different session", operationKey: "op_wrong_sid" },
    });
    assert.equal(wrongSid.status, 403);

    // Wrong payloadHash rejected with 409
    const badHash = await api(`/admin/action-intents/${grantIntent.id}/confirm`, {
      token: "admin_super_1|2|s_s1",
      method: "POST",
      body: { payloadHash: "f".repeat(64), reason: "Confirming with mismatched hash", operationKey: "op_bad_hash" },
    });
    assert.equal(badHash.status, 409);

    // Valid confirm executes grant_admin_role
    const confirmed = await api(`/admin/action-intents/${grantIntent.id}/confirm`, {
      token: "admin_super_1|2|s_s1",
      method: "POST",
      body: { payloadHash: grantIntent.payloadHash, reason: "Finalizing auditor role grant", operationKey: "op_confirm_ok" },
    });
    assert.equal(confirmed.status, 201);
    assert.deepEqual(confirmed.json.data.execution.roles, ["auditor"]);

    // Second confirm attempt with new operationKey -> 409 ADMIN_INTENT_ALREADY_USED
    const secondConfirm = await api(`/admin/action-intents/${grantIntent.id}/confirm`, {
      token: "admin_super_1|2|s_s1",
      method: "POST",
      body: { payloadHash: grantIntent.payloadHash, reason: "Second confirm replay attempt", operationKey: "op_confirm_2" },
    });
    assert.equal(secondConfirm.status, 409);
    assert.equal(secondConfirm.json.error.code, "ADMIN_INTENT_ALREADY_USED");
  });

  await t.test("6. Phase 0 & 4: Audit hash-chain tamper detection & streaming Excel (.xlsx) export with formula protection", async () => {
    adminRateGuard.resetForTesting();
    // Verify intact audit chain via API
    const verifyOk = await api("/admin/audit-events/verify", { token: "admin_super_1|2|s_s1" });
    assert.equal(verifyOk.status, 200);
    assert.equal(verifyOk.json.data.valid, true);
    assert.ok(verifyOk.json.data.checkedCount >= 5);

    // Inject a formula-prefixed reason event to verify Excel neutralization
    await auditService.recordDenied(
      {
        actorId: "admin_support",
        sid: "s_sup",
        requestId: "req-formula-test",
        ip: "127.0.0.1",
        userAgent: "node-test",
        stepUpLevel: "L1",
      },
      "=CMD|' /C calc'!A0",
      { type: "user", id: "+target" },
      "@SUM(1,2) dangerous reason",
    );

    // Create export_audit_events L3 intent & stream .xlsx
    const from = new Date(Date.now() - 86_400_000).toISOString();
    const to = new Date(Date.now() + 86_400_000).toISOString();
    const expIntentRes = await api("/admin/action-intents", {
      token: "admin_super_1|2|s_s1",
      method: "POST",
      body: {
        action: "export_audit_events",
        payload: { from, to },
        reason: "Annual compliance archive export",
        operationKey: "op_exp_intent_1",
      },
    });
    assert.equal(expIntentRes.status, 201);

    const xlsxRes = await api("/admin/audit-events/exports", {
      token: "admin_super_1|2|s_s1",
      method: "POST",
      body: {
        intentId: expIntentRes.json.data.id,
        payloadHash: expIntentRes.json.data.payloadHash,
        from,
        to,
        reason: "Annual compliance archive export",
        operationKey: "op_exp_run_1",
      },
    });
    assert.equal(xlsxRes.status, 200);
    assert.equal(xlsxRes.headers.get("cache-control"), "no-store");
    assert.match(xlsxRes.headers.get("content-disposition"), /attachment; filename="kazhen-audit-/);

    const ExcelMod = ExcelJS.default ?? ExcelJS;
    const wb = new ExcelMod.Workbook();
    await wb.xlsx.load(xlsxRes.buffer);
    const auditSheet = wb.getWorksheet("Audit");
    const cpSheet = wb.getWorksheet("Checkpoints");
    const metaSheet = wb.getWorksheet("Meta");
    assert.ok(auditSheet && cpSheet && metaSheet);

    const headers = auditSheet.getRow(1).values.slice(1);
    assert.deepEqual(headers, [
      "seq",
      "at",
      "actorId",
      "action",
      "targetType",
      "targetId",
      "reason",
      "stepUpLevel",
      "outcome",
      "requestId",
      "prevHash",
      "hash",
    ]);
    assert.equal(headers.includes("ipHmac"), false);
    assert.equal(headers.includes("uaHmac"), false);

    let sawEscapedFormula = false;
    auditSheet.eachRow((row, rowNum) => {
      if (rowNum === 1) return;
      const actionVal = String(row.getCell(4).value ?? "");
      const targetIdVal = String(row.getCell(6).value ?? "");
      const reasonVal = String(row.getCell(7).value ?? "");
      if (actionVal.includes("CMD")) {
        assert.equal(actionVal.startsWith("'="), true);
        assert.equal(targetIdVal.startsWith("'+"), true);
        assert.equal(reasonVal.startsWith("'@"), true);
        sawEscapedFormula = true;
      }
    });
    assert.equal(sawEscapedFormula, true);

    // Also verify streaming .xlsx directly via POST /admin/action-intents/:id/confirm (no double-send headers error)
    const expIntentRes2 = await api("/admin/action-intents", {
      token: "admin_super_1|2|s_s1",
      method: "POST",
      body: {
        action: "export_audit_events",
        payload: { from, to },
        reason: "Confirm-route streaming export verification",
        operationKey: "op_exp_intent_confirm_route",
      },
    });
    assert.equal(expIntentRes2.status, 201);
    const confirmXlsx = await api(`/admin/action-intents/${expIntentRes2.json.data.id}/confirm`, {
      token: "admin_super_1|2|s_s1",
      method: "POST",
      body: {
        payloadHash: expIntentRes2.json.data.payloadHash,
        reason: "Confirm-route streaming export verification",
        operationKey: "op_exp_confirm_stream_1",
      },
    });
    assert.equal(confirmXlsx.status, 200);
    const wb2 = new ExcelMod.Workbook();
    await wb2.xlsx.load(confirmXlsx.buffer);
    assert.ok(wb2.getWorksheet("Audit") && wb2.getWorksheet("Meta"));

    // Tamper with middle audit event -> verifyChain detects tampering!
    const middle = auditModel._store[1];
    const origReason = middle.reason;
    middle.reason = "tampered without updating hash";
    const tamperedCheck = await auditService.verifyChain();
    assert.equal(tamperedCheck.valid, false);
    assert.equal(tamperedCheck.brokenAtSeq, middle.seq);
    middle.reason = origReason;

    // Simulate deleting an event in the middle -> verifyChain detects SEQUENCE_GAP_DETECTED!
    const removed = auditModel._store.splice(2, 1)[0];
    const gapCheck = await auditService.verifyChain();
    assert.equal(gapCheck.valid, false);
    assert.equal(gapCheck.reason, "SEQUENCE_GAP_DETECTED");
    auditModel._store.splice(2, 0, removed);

    // Export exceeding 200,000 rows ceiling -> 413 EXPORT_TOO_LARGE
    const origCount = auditModel.countDocuments.bind(auditModel);
    auditModel.countDocuments = async () => AUDIT_EXPORT_MAX_ROWS + 1;
    try {
      const largeIntent = await api("/admin/action-intents", {
        token: "admin_super_1|2|s_s1",
        method: "POST",
        body: {
          action: "export_audit_events",
          payload: { from, to },
          reason: "Oversized export probe test",
          operationKey: "op_exp_large_1",
        },
      });
      const tooLarge = await api("/admin/audit-events/exports", {
        token: "admin_super_1|2|s_s1",
        method: "POST",
        body: {
          intentId: largeIntent.json.data.id,
          payloadHash: largeIntent.json.data.payloadHash,
          from,
          to,
          reason: "Oversized export probe test",
          operationKey: "op_exp_large_run_1",
        },
      });
      assert.equal(tooLarge.status, 413);
      assert.equal(tooLarge.json.error.code, "EXPORT_TOO_LARGE");
    } finally {
      auditModel.countDocuments = origCount;
    }
  });

  await t.test("7. Phase 5: Global rate limit 429 + Retry-After, forbidden fields, enumeration -> case + auto-restriction (never suspended), /me view & false_positive", async () => {
    rateLimitGuard.resetForTesting();
    adminRateGuard.resetForTesting();
    securityService.resetInMemoryStateForTesting();

    // Forbidden field tampering (role in body) -> 400 VALIDATION_ERROR + high severity signal
    const tamperRes = await api("/classes/join", {
      token: "user_target|2|su1",
      method: "POST",
      body: { operationKey: "op_1", role: "teacher" },
    });
    assert.equal(tamperRes.status, 400);
    await new Promise(r => setTimeout(r, 20));
    assert.equal(
      signalModel._store.some(s => s.userId === "user_target" && s.type === "forbidden_field_tamper" && s.severity === "high"),
      true,
    );

    // Enumeration across 20 distinct IDs
    for (let i = 0; i < 21; i++) {
      const hex = i.toString(16).padStart(24, "0");
      await api(`/open-submissions/${hex}`, { token: "user_target|2|su1" });
    }
    await new Promise(r => setTimeout(r, 20));

    // Duplicate prompt hash signal — verify raw secret text NEVER appears anywhere in DB!
    const secretPrompt = "MY_SUPER_PRIVATE_CHINESE_ESSAY_SECRET_99182";
    const promptHash = computeIntentPayloadHash("media_cleanup", { h: secretPrompt }); // 64-hex sha256
    for (let i = 0; i < 11; i++) {
      securityService.recordChatPromptHash("user_target", "198.51.100.8", promptHash, secretPrompt.length);
    }
    await new Promise(r => setTimeout(r, 20));
    assert.equal(JSON.stringify(signalModel._store).includes(secretPrompt), false);
    assert.equal(JSON.stringify(counterModel._store).includes(secretPrompt), false);

    // Evaluate rules -> opens abuse_case + applies temporary restriction (NEVER sets users.status = suspended!)
    const evalRes = await securityService.evaluateSecurityRules();
    assert.ok(evalRes.casesOpenedOrUpdated >= 1);
    assert.equal(usersStore.get("user_target").status, "active", "Automated system must NEVER suspend user");

    const activeCase = caseModel._store.find(c => c.userId === "user_target");
    assert.ok(activeCase);
    assert.equal(activeCase.status, "open");
    assert.ok(restrictionModel._store.some(r => r.userId === "user_target" && r.source === "system" && r.expiresAt instanceof Date));

    // Restriction notification email queued without rule names or thresholds
    assert.ok(adminMailModel._store.length >= 1);
    for (const mail of adminMailModel._store) {
      assert.equal(/forbidden_field_probe|resource_enumeration|scoreDelta/i.test(mail.text), false);
    }

    // GET /me exposes ONLY { type, expiresAt } on restrictions
    const meRes = await api("/me", { token: "user_target|2|su1" });
    assert.equal(meRes.status, 200);
    assert.ok(Array.isArray(meRes.json.data.restrictions) && meRes.json.data.restrictions.length >= 1);
    for (const r of meRes.json.data.restrictions) {
      assert.deepEqual(Object.keys(r).sort(), ["expiresAt", "type"]);
    }

    // Admin marks case as false_positive -> lowers riskScore and revokes system restrictions
    const fpRes = await api(`/admin/security/cases/${activeCase._id}/false-positive`, {
      token: "admin_super_1|2|s_s1",
      method: "POST",
      body: {
        expectedRevision: activeCase.revision,
        reason: "Verified classroom QA testing activity",
        operationKey: "op_fp_case_1",
      },
    });
    assert.equal(fpRes.status, 201);
    assert.equal(fpRes.json.data.status, "false_positive");
    assert.equal(fpRes.json.data.riskScore, 0);

    const meAfterFp = await api("/me", { token: "user_target|2|su1" });
    assert.deepEqual(meAfterFp.json.data.restrictions, []);

    // Active join_blocked blocks /classes/join with 403 ACCOUNT_RESTRICTED + localized restriction payload; once expiresAt passes, it automatically unblocks!
    const shortRestr = await restrictionModel.create({
      userId: "user_target",
      type: "join_blocked",
      source: "system",
      status: "active",
      expiresAt: new Date(Date.now() + 60_000),
      revision: 1,
    });
    const blockedJoin = await api("/classes/join", {
      token: "user_target|2|su1",
      method: "POST",
      body: { operationKey: "op_join_blocked_1" },
    });
    assert.equal(blockedJoin.status, 403);
    assert.equal(blockedJoin.json.error.code, "ACCOUNT_RESTRICTED");
    assert.equal(blockedJoin.json.error.restriction.type, "join_blocked");

    // Advance restriction expiresAt to the past -> automatically stops blocking without manual cleanup
    await restrictionModel.updateOne({ _id: shortRestr._id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    const unblockedJoin = await api("/classes/join", {
      token: "user_target|2|su1",
      method: "POST",
      body: { operationKey: "op_join_unblocked_1" },
    });
    assert.equal(unblockedJoin.status, 201);

    // Global rate limit on join_class policy (set limit=2) -> 3rd request returns 429 + Retry-After, spoofed XFF cannot bypass!
    process.env.RATE_LIMIT_JOIN_CLASS_PER_MIN = "2";
    try {
      rateLimitGuard.resetForTesting();
      assert.equal(
        (await api("/classes/join", { token: "user_student|2|st1", method: "POST", body: { operationKey: "k1" }, xff: "1.1.1.1, 203.0.113.5" })).status,
        201,
      );
      assert.equal(
        (await api("/classes/join", { token: "user_student|2|st1", method: "POST", body: { operationKey: "k2" }, xff: "2.2.2.2, 203.0.113.5" })).status,
        201,
      );
      const rlHit = await api("/classes/join", {
        token: "user_student|2|st1",
        method: "POST",
        body: { operationKey: "k3" },
        xff: "9.9.9.9, 203.0.113.5",
      });
      assert.equal(rlHit.status, 429);
      assert.equal(rlHit.json.error.code, "RATE_LIMITED");
      assert.ok(Number(rlHit.headers.get("retry-after")) >= 1);
    } finally {
      delete process.env.RATE_LIMIT_JOIN_CLASS_PER_MIN;
    }
  });
});
