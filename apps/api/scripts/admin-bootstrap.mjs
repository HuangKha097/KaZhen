#!/usr/bin/env node
import { createHash, createHmac, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import mongoose from "mongoose";

if (existsSync(".env")) {
  process.loadEnvFile(".env");
} else if (existsSync(resolve(process.cwd(), "apps/api/.env"))) {
  process.loadEnvFile(resolve(process.cwd(), "apps/api/.env"));
}

function canonicalJson(value) {
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (Array.isArray(value)) return `[${value.map(item => canonicalJson(item ?? null)).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const keys = Object.keys(value).filter(k => value[k] !== undefined).sort();
    return `{${keys.map(k => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

function sha256Hex(input) {
  return createHash("sha256").update(input).digest("hex");
}

function hmacVal(raw) {
  const key = process.env.ADMIN_AUDIT_HMAC_KEY?.trim();
  if (!key) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("ADMIN_AUDIT_HMAC_KEY is required in production.");
    }
    return createHmac("sha256", "kazhen-dev-audit-hmac-fallback-key").update(raw ?? "").digest("hex");
  }
  return createHmac("sha256", key).update(raw ?? "").digest("hex");
}

export async function runAdminBootstrap(argv = process.argv.slice(2), env = process.env) {
  const { values } = parseArgs({
    args: argv,
    options: {
      "clerk-user-id": { type: "string" },
      reason: { type: "string" },
      "dry-run": { type: "boolean", default: false },
      "second-approver": { type: "boolean", default: false },
    },
    strict: true,
  });

  const clerkUserId = values["clerk-user-id"]?.trim();
  const reason = values.reason?.trim();
  const dryRun = Boolean(values["dry-run"]);
  const allowSecond = Boolean(values["second-approver"]);

  if (!clerkUserId) {
    throw new Error("Usage: node scripts/admin-bootstrap.mjs --clerk-user-id <id> --reason \"<10..500 chars>\" [--dry-run] [--second-approver]");
  }
  if (!reason || reason.length < 10 || reason.length > 500) {
    throw new Error("--reason is required and must be between 10 and 500 characters.");
  }

  const mongoUri = env.MONGODB_URI;
  if (!mongoUri) throw new Error("MONGODB_URI environment variable is not defined.");
  const dbName = env.MONGODB_DB_NAME || "kazhen_dev";

  const conn = await mongoose.createConnection(mongoUri, { dbName, autoCreate: false, autoIndex: false }).asPromise();
  try {
    const principals = conn.collection("admin_principals");
    const users = conn.collection("users");
    const audits = conn.collection("admin_audit_events");
    const settings = conn.collection("system_settings");

    const activeSupers = await principals.countDocuments({ status: "active", roles: "super_admin" });
    const maxExisting = allowSecond ? 1 : 0;
    if (activeSupers > maxExisting) {
      throw new Error(
        activeSupers === 1 && !allowSecond
          ? "A super_admin already exists. Pass --second-approver to bootstrap the second approver for two-person rule."
          : "Bootstrap disabled: active super_admin principals already meet the two-person threshold. Use Admin Console API.",
      );
    }

    const existingUser = await users.findOne({ clerkUserId });
    if (existingUser && existingUser.status !== "active") {
      throw new Error(`Target user "${clerkUserId}" has non-active status "${existingUser.status}".`);
    }

    const existingPrincipal = await principals.findOne({ _id: clerkUserId });
    if (existingPrincipal?.status === "active" && existingPrincipal.roles?.includes("super_admin")) {
      throw new Error(`Target "${clerkUserId}" is already an active super_admin.`);
    }

    if (dryRun) {
      return {
        dryRun: true,
        clerkUserId,
        activeSuperAdminsBefore: activeSupers,
        action: "admin.bootstrap.super_admin",
      };
    }

    const session = await conn.startSession();
    let committedSeq = 0;
    try {
      await session.withTransaction(
        async () => {
          const recheckSupers = await principals.countDocuments({ status: "active", roles: "super_admin" }, { session });
          if (recheckSupers > maxExisting) {
            throw new Error("Concurrent super_admin bootstrap detected.");
          }

          const now = new Date();
          if (existingPrincipal) {
            const roles = Array.from(new Set([...(existingPrincipal.roles ?? []), "super_admin"]));
            await principals.updateOne(
              { _id: clerkUserId },
              {
                $set: { roles, status: "active", grantedBy: "system:cli", revokedBy: null, updatedAt: now },
                $inc: { revision: 1 },
              },
              { session },
            );
          } else {
            await principals.insertOne(
              {
                _id: clerkUserId,
                roles: ["super_admin"],
                status: "active",
                grantedBy: "system:cli",
                revokedBy: null,
                revision: 1,
                createdAt: now,
                updatedAt: now,
              },
              { session },
            );
          }

          const headRes = await settings.findOneAndUpdate(
            { _id: "audit_chain_head" },
            {
              $setOnInsert: {
                lastSeq: 0,
                lastHash: "0".repeat(64),
                revision: 1,
                createdAt: now,
              },
            },
            { upsert: true, returnDocument: "after", session },
          );
          const headDoc = headRes?.value ?? headRes;
          const latestAudit = await audits.findOne({}, { sort: { seq: -1 }, session });
          const baseSeq = Math.max(headDoc?.lastSeq ?? 0, latestAudit?.seq ?? 0);
          const prevHash =
            latestAudit && latestAudit.seq >= (headDoc?.lastSeq ?? 0)
              ? latestAudit.hash
              : (headDoc?.lastHash ?? "0".repeat(64));

          const seq = baseSeq + 1;
          const requestId = randomUUID();
          const ipHmac = hmacVal("127.0.0.1");
          const uaHmac = hmacVal("system:cli");
          const changes = { role: "super_admin", secondApprover: allowSecond };
          const eventWithoutHash = {
            seq,
            at: now,
            actorId: "system:cli",
            action: "admin.bootstrap.super_admin",
            target: { type: "admin_principal", id: clerkUserId },
            reason,
            stepUpLevel: "CLI",
            requestId,
            sid: "system:cli",
            ipHmac,
            uaHmac,
            changes,
            outcome: "success",
            prevHash,
          };
          const hash = sha256Hex(
            canonicalJson({
              ...eventWithoutHash,
              at: now.toISOString(),
            }),
          );
          await audits.insertOne({ ...eventWithoutHash, hash }, { session });
          await settings.updateOne(
            { _id: "audit_chain_head" },
            { $set: { lastSeq: seq, lastHash: hash, updatedAt: now }, $inc: { revision: 1 } },
            { session },
          );
          committedSeq = seq;
        },
        {
          readPreference: "primary",
          readConcern: { level: "snapshot" },
          writeConcern: { w: "majority" },
        },
      );
    } finally {
      await session.endSession();
    }

    return {
      dryRun: false,
      clerkUserId,
      role: "super_admin",
      auditSeq: committedSeq,
    };
  } finally {
    await conn.close();
  }
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, "/")}` || process.argv[1]?.endsWith("admin-bootstrap.mjs")) {
  runAdminBootstrap()
    .then(res => {
      console.log(JSON.stringify(res, null, 2));
    })
    .catch(err => {
      console.error(`Admin bootstrap failed: ${err instanceof Error ? err.message : String(err)}`);
      process.exit(1);
    });
}
