import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { createClerkClient } from "../apps/api/node_modules/@clerk/backend/dist/index.mjs";
import mongoose from "../apps/api/node_modules/mongoose/index.js";
import { assertFixtureDatabase } from "../apps/api/dist/database/database-config.js";

// Import Webhook signer from standardwebhooks
const standardwebhooksPath = path.resolve(
  "node_modules/.pnpm/standardwebhooks@1.1.1/node_modules/standardwebhooks/dist/index.js"
);
const { Webhook } = await import(`file://${standardwebhooksPath.replace(/\\/g, "/")}`);

// Helper to load env
function loadEnv() {
  if (fs.existsSync("apps/api/.env")) {
    const content = fs.readFileSync("apps/api/.env", "utf-8");
    for (const line of content.split("\n")) {
      const match = line.match(/^([^#=]+)=(.*)$/);
      if (match) {
        const key = match[1].trim();
        const value = match[2].trim().replace(/^["']|["']$/g, "");
        process.env[key] = value;
      }
    }
  }
}

loadEnv();
assertFixtureDatabase(process.env.MONGODB_DB_NAME ?? "");

const PORT = 3001;
const BASE_URL = `http://localhost:${PORT}/api/v1`;

const results = [];

function recordResult(scenario, status, details) {
  results.push({ scenario, status, details });
  console.log(`[${status}] ${scenario} - ${details}`);
}

async function waitForServer(retries = 30, delayMs = 500) {
  for (let i = 0; i < retries; i++) {
    try {
      const res = await fetch(`http://localhost:${PORT}/api/v1/health`);
      if (res.ok) {
        const body = await res.json();
        if (body.status === "ok") return true;
      }
    } catch {
      // server not ready yet
    }
    await new Promise((r) => setTimeout(r, delayMs));
  }
  return false;
}

async function runProbe() {
  console.log("=== P0-04 Spike: Clerk, Webhook & MongoDB Atlas Transaction Probe ===");

  // 1. Start API Server
  console.log("\nStarting NestJS API server on port 3001...");
  const serverProcess = spawn(
    process.execPath,
    ["apps/api/dist/main.js"],
    {
      env: { ...process.env, PORT: "3001" },
      stdio: "pipe",
    }
  );

  serverProcess.stdout.on("data", (d) => {
    // console.log(`[API STDOUT] ${d.toString().trim()}`);
  });
  serverProcess.stderr.on("data", (d) => {
    console.error(`[API STDERR] ${d.toString().trim()}`);
  });

  const ready = await waitForServer();
  if (!ready) {
    serverProcess.kill();
    throw new Error("NestJS server failed to start within timeout");
  }
  console.log("NestJS API server is live on port 3001!");

  const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
  await mongoose.connect(process.env.MONGODB_URI, {
    dbName: process.env.MONGODB_DB_NAME || "kazhen_dev",
  });
  const db = mongoose.connection.db;

  try {
    // -------------------------------------------------------------
    // SCENARIO 1: Real Clerk Auth Cycle (Valid Token -> Reads Profile)
    // -------------------------------------------------------------
    console.log("\n--- Scenario 1: Real Clerk Auth & Profile Reading ---");
    const testEmail = `probe_spike_${Date.now()}@example.com`;
    console.log(`Creating test user in Clerk: ${testEmail}...`);
    const clerkUser = await clerk.users.createUser({
      emailAddress: [testEmail],
      skipPasswordRequirement: true,
      firstName: "Spike",
      lastName: "Tester",
    });
    console.log(`Clerk user created: ${clerkUser.id}`);

    const session = await clerk.sessions.createSession({ userId: clerkUser.id });
    const tokenObj = await clerk.sessions.getToken(session.id);
    const validToken = tokenObj.jwt;

    const resMe = await fetch(`${BASE_URL}/users/me`, {
      headers: { Authorization: `Bearer ${validToken}` },
    });
    const profileData = await resMe.json();

    if (
      resMe.status === 200 &&
      profileData.status === "ok" &&
      profileData.user.clerkUserId === clerkUser.id &&
      profileData.user.role === "student"
    ) {
      recordResult(
        "Clerk Auth - Valid Token",
        "PASS",
        `HTTP 200, user clerkUserId matched (${clerkUser.id}), role=student`
      );
    } else {
      recordResult(
        "Clerk Auth - Valid Token",
        "FAIL",
        `Status ${resMe.status}, response: ${JSON.stringify(profileData)}`
      );
    }

    // -------------------------------------------------------------
    // SCENARIO 2: Auth Negative Tests (Missing, Invalid, Expired, Origin)
    // -------------------------------------------------------------
    console.log("\n--- Scenario 2: Token Negative Tests ---");

    // 2a. Missing token
    const resMissing = await fetch(`${BASE_URL}/users/me`);
    if (resMissing.status === 401) {
      recordResult("Token Missing", "PASS", "HTTP 401 Unauthorized returned");
    } else {
      recordResult("Token Missing", "FAIL", `Expected 401, got ${resMissing.status}`);
    }

    // 2b. Malformed / Invalid signature token
    const resInvalid = await fetch(`${BASE_URL}/users/me`, {
      headers: { Authorization: "Bearer malformed.invalid.token.signature" },
    });
    if (resInvalid.status === 401) {
      recordResult("Token Invalid", "PASS", "HTTP 401 Unauthorized returned");
    } else {
      recordResult("Token Invalid", "FAIL", `Expected 401, got ${resInvalid.status}`);
    }

    // 2c. Prepare 30-second token for expiry test (Clerk minimum session token expiry is 30s)
    console.log("Generating 30-second Clerk token for expiry test...");
    const expTokenObj = await clerk.sessions.getToken(session.id, undefined, 30);
    const expTokenPayload = JSON.parse(
      Buffer.from(expTokenObj.jwt.split(".")[1], "base64url").toString()
    );

    // 2d. Invalid Origin via CORS
    const resCors = await fetch(`${BASE_URL}/users/me`, {
      method: "GET",
      headers: {
        Origin: "http://malicious-attacker-domain.xyz",
        Authorization: `Bearer ${validToken}`,
      },
    });
    const allowOriginHeader = resCors.headers.get("access-control-allow-origin");
    if (!allowOriginHeader || allowOriginHeader !== "http://malicious-attacker-domain.xyz") {
      recordResult(
        "Invalid Origin",
        "PASS",
        "CORS rejected invalid origin (no access-control-allow-origin header)"
      );
    } else {
      recordResult("Invalid Origin", "FAIL", `Allowed invalid origin: ${allowOriginHeader}`);
    }

    // -------------------------------------------------------------
    // SCENARIO 3: Webhook Verification & Idempotency
    // -------------------------------------------------------------
    console.log("\n--- Scenario 3: Webhook Verification & Idempotency ---");
    const webhookSecret = process.env.CLERK_WEBHOOK_SIGNING_SECRET;
    const wh = new Webhook(webhookSecret);

    const testWebhookUserId = `user_wh_${Date.now()}`;
    const webhookPayloadObj = {
      type: "user.created",
      data: {
        id: testWebhookUserId,
        first_name: "Webhook",
        last_name: "CreatedUser",
        email_addresses: [{ email_address: `${testWebhookUserId}@example.com` }],
      },
    };
    const webhookPayloadStr = JSON.stringify(webhookPayloadObj);
    const deliveryId = `msg_wh_${Date.now()}`;
    const now = new Date();

    // 3a. Invalid signature webhook
    const resWhInvalid = await fetch(`${BASE_URL}/webhooks/clerk`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "svix-id": deliveryId,
        "svix-timestamp": Math.floor(now.getTime() / 1000).toString(),
        "svix-signature": "v1,fake_invalid_signature_hex_value",
      },
      body: webhookPayloadStr,
    });
    const whInvalidUser = await db.collection("users").findOne({ clerkUserId: testWebhookUserId });
    const whInvalidReceipt = await db.collection("webhookreceipts").findOne({ eventId: deliveryId });

    if (resWhInvalid.status === 400 && !whInvalidUser && !whInvalidReceipt) {
      recordResult(
        "Webhook Invalid Signature",
        "PASS",
        "HTTP 400 rejected, zero data written to users and webhookreceipts"
      );
    } else {
      recordResult(
        "Webhook Invalid Signature",
        "FAIL",
        `Expected 400 & no DB write; got ${resWhInvalid.status}, userFound: ${!!whInvalidUser}, receiptFound: ${!!whInvalidReceipt}`
      );
    }

    // 3b. Valid signature webhook
    const validSignature = wh.sign(deliveryId, now, webhookPayloadStr);
    const resWhValid = await fetch(`${BASE_URL}/webhooks/clerk`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "svix-id": deliveryId,
        "svix-timestamp": Math.floor(now.getTime() / 1000).toString(),
        "svix-signature": validSignature,
      },
      body: webhookPayloadStr,
    });
    const whValidBody = await resWhValid.json();
    const whValidUser = await db.collection("users").findOne({ clerkUserId: testWebhookUserId });
    const whValidReceipt = await db.collection("webhookreceipts").findOne({ eventId: deliveryId });

    if (
      resWhValid.status === 201 &&
      whValidBody.received === true &&
      whValidBody.processed === true &&
      whValidUser &&
      whValidReceipt
    ) {
      recordResult(
        "Webhook Valid Signature",
        "PASS",
        `HTTP 201, processed=true, user (${whValidUser.displayName}) & receipt recorded`
      );
    } else {
      recordResult(
        "Webhook Valid Signature",
        "FAIL",
        `Status ${resWhValid.status}, body: ${JSON.stringify(whValidBody)}`
      );
    }

    // 3c. Duplicate delivery of the SAME webhook (idempotency)
    const resWhDup = await fetch(`${BASE_URL}/webhooks/clerk`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "svix-id": deliveryId,
        "svix-timestamp": Math.floor(now.getTime() / 1000).toString(),
        "svix-signature": validSignature,
      },
      body: webhookPayloadStr,
    });
    const whDupBody = await resWhDup.json();
    const receiptCount = await db
      .collection("webhookreceipts")
      .countDocuments({ provider: "clerk", eventId: deliveryId });

    if (
      resWhDup.status === 201 &&
      whDupBody.received === true &&
      whDupBody.duplicate === true &&
      receiptCount === 1
    ) {
      recordResult(
        "Webhook Duplicate Delivery",
        "PASS",
        "HTTP 201, duplicate=true, receipt count remains exactly 1"
      );
    } else {
      recordResult(
        "Webhook Duplicate Delivery",
        "FAIL",
        `Status ${resWhDup.status}, duplicate: ${whDupBody.duplicate}, receiptCount: ${receiptCount}`
      );
    }

    // Clean up webhook test documents
    await db.collection("users").deleteOne({ clerkUserId: testWebhookUserId });
    await db.collection("webhookreceipts").deleteOne({ provider: "clerk", eventId: deliveryId });

    // -------------------------------------------------------------
    // SCENARIO 4: MongoDB Atlas Transaction Rollback
    // -------------------------------------------------------------
    console.log("\n--- Scenario 4: MongoDB Atlas Transaction Rollback ---");
    const resRollback = await fetch(`${BASE_URL}/spike/test-rollback`, {
      method: "POST",
    });
    const rollbackData = await resRollback.json();

    if (
      rollbackData.success === true &&
      rollbackData.rollbackVerified === true &&
      rollbackData.userFound === false &&
      rollbackData.receiptFound === false
    ) {
      recordResult(
        "Transaction Rollback",
        "PASS",
        "Aborted transaction leaves 0 partial data in MongoDB Atlas"
      );
    } else {
      recordResult(
        "Transaction Rollback",
        "FAIL",
        `Rollback test failed: ${JSON.stringify(rollbackData)}`
      );
    }

    // -------------------------------------------------------------
    // SCENARIO 5: MongoDB Atlas Transaction Commit
    // -------------------------------------------------------------
    console.log("\n--- Scenario 5: MongoDB Atlas Transaction Commit ---");
    const resCommit = await fetch(`${BASE_URL}/spike/test-commit`, {
      method: "POST",
    });
    const commitData = await resCommit.json();

    if (
      commitData.success === true &&
      commitData.commitVerified === true &&
      commitData.userFound === true &&
      commitData.receiptFound === true
    ) {
      recordResult(
        "Transaction Commit",
        "PASS",
        "Committed transaction atomically writes all documents in MongoDB Atlas"
      );
    } else {
      recordResult(
        "Transaction Commit",
        "FAIL",
        `Commit test failed: ${JSON.stringify(commitData)}`
      );
    }

    // -------------------------------------------------------------
    // SCENARIO 6: Concurrency & Unique Index Race Condition Protection
    // -------------------------------------------------------------
    console.log("\n--- Scenario 6: Concurrency & Unique Index Protection ---");
    const resConcurrency = await fetch(`${BASE_URL}/spike/test-concurrency`, {
      method: "POST",
    });
    const concurrencyData = await resConcurrency.json();

    if (
      concurrencyData.success === true &&
      concurrencyData.uniqueIndexBlockedRace === true &&
      concurrencyData.fulfilledCount === 1 &&
      concurrencyData.rejectedCount === 4
    ) {
      recordResult(
        "Unique Index Concurrency",
        "PASS",
        "5 concurrent requests: exactly 1 fulfilled, 4 rejected by MongoDB unique index (E11000)"
      );
    } else {
      recordResult(
        "Unique Index Concurrency",
        "FAIL",
        `Concurrency test failed: ${JSON.stringify(concurrencyData)}`
      );
    }
    // -------------------------------------------------------------
    // SCENARIO 2c: Expired Token Verification
    // -------------------------------------------------------------
    console.log("\n--- Scenario 2c: Expired Token Verification ---");
    const waitMs = (expTokenPayload.exp + 6) * 1000 - Date.now();
    if (waitMs > 0) {
      console.log(
        `Waiting ${Math.ceil(waitMs / 1000)}s for Clerk token to exceed clock skew tolerance...`
      );
      await new Promise((r) => setTimeout(r, waitMs));
    }
    const resExpired = await fetch(`${BASE_URL}/users/me`, {
      headers: { Authorization: `Bearer ${expTokenObj.jwt}` },
    });
    if (resExpired.status === 401) {
      recordResult(
        "Token Expired",
        "PASS",
        "HTTP 401 Unauthorized returned for expired Clerk token"
      );
    } else {
      recordResult(
        "Token Expired",
        "FAIL",
        `Expected 401, got ${resExpired.status}`
      );
    }

    // Clean up Clerk test user and DB user
    await clerk.users.deleteUser(clerkUser.id);
    await db.collection("users").deleteOne({ clerkUserId: clerkUser.id });

  } finally {
    // 7. Cleanup & Shutdown
    console.log("\nShutting down server and disconnecting from DB...");
    await mongoose.disconnect();
    serverProcess.kill("SIGTERM");
    await new Promise((r) => setTimeout(r, 1000));
  }

  // Print Summary Table
  console.log("\n========================================================");
  console.log("                  P0-04 PROBE SUMMARY                  ");
  console.log("========================================================");
  let allPass = true;
  for (const r of results) {
    const symbol = r.status === "PASS" ? "✓" : "✗";
    console.log(`${symbol} [${r.status}] ${r.scenario.padEnd(28)} : ${r.details}`);
    if (r.status !== "PASS") allPass = false;
  }
  console.log("========================================================");
  console.log(`TOTAL SCENARIOS: ${results.length} | PASS: ${results.filter(r => r.status === "PASS").length} | FAIL: ${results.filter(r => r.status === "FAIL").length}`);
  console.log(`FINAL RESULT: ${allPass ? "ALL TESTS PASSED (100%)" : "SOME TESTS FAILED"}`);
  console.log("========================================================\n");

  if (!allPass) {
    process.exit(1);
  }
}

runProbe().catch((err) => {
  console.error("Probe execution error:", err);
  process.exit(1);
});
