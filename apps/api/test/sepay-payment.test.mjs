import "reflect-metadata";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Module, UnauthorizedException } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AuthGuard } from "../dist/auth/auth.guard.js";
import { BillingController } from "../dist/billing/billing.controller.js";
import { BillingService } from "../dist/billing/billing.service.js";
import { SepayWebhookController } from "../dist/billing/sepay-webhook.controller.js";
import {
  buildSepayVietQrUrl,
  computeSepaySignature,
  extractPaymentCodeFromPayload,
  generatePaymentCode,
  isSepayConnectionTestPayload,
  maskBankAccount,
  parseSepayTransactionDate,
  resolveSepayConfig,
  validateSepayWebhookPayload,
  verifySepayWebhookHmac,
} from "../dist/billing/sepay.utils.js";
import { configureHttpContract } from "../dist/contract/http-contract.js";
import { UsersRepository } from "../dist/users/users.repository.js";

const deliveryProbe = JSON.parse(readFileSync(new URL("./fixtures/sepay-connection-test.json", import.meta.url), "utf8"));

test("SePay delivery probe recognition is distinct from strict financial transaction validation", () => {
  assert.equal(isSepayConnectionTestPayload(deliveryProbe), true);
  assert.equal(isSepayConnectionTestPayload({...deliveryProbe,transactionDate:"2026-12-09 11:39:43",referenceCode:"TEST1796791183"}), true);
  assert.equal(validateSepayWebhookPayload(deliveryProbe).ok, false);
  for (const changed of [{id:1},{id:"0"},{gateway:"MBBank"},{accountNumber:"0123456789"},{code:"KZ12345678"},{content:"real payment"},{description:"real payment"},{transferAmount:-1},{accumulated:"10000"},{transactionDate:"bad"},{referenceCode:"FT123"},{transferType:"out"}]) {
    assert.equal(isSepayConnectionTestPayload({...deliveryProbe,...changed}),false,JSON.stringify(changed));
  }
});

test("HTTP SePay delivery probes require valid HMAC/raw body/timestamp and never reach persistence", async t => {
  const secret = "connection_probe_fixture_secret_32bytes";
  let dbCalls = 0;
  const billing = new BillingService({name:"probe_fixture",getClient:()=>({db:()=>({collection:()=>{dbCalls++;throw new Error("Financial DB access from probe");}})})});
  billing.setSepayConfigForTesting(() => resolveSepayConfig({NODE_ENV:"test",SEPAY_ENABLED:"true",SEPAY_ENVIRONMENT:"sandbox",SEPAY_BANK_NAME:"MB",SEPAY_ACCOUNT_NUMBER:"0123456789",SEPAY_ACCOUNT_NAME:"TEST",SEPAY_WEBHOOK_SECRET:secret}));
  class DeliveryProbeModule {}
  Module({controllers:[SepayWebhookController],providers:[{provide:BillingService,useValue:billing}]})(DeliveryProbeModule);
  const app = await NestFactory.create(DeliveryProbeModule,{logger:false,rawBody:true});
  configureHttpContract(app);
  app.useBodyParser("json",{limit:"1mb"});
  await app.listen(0,"127.0.0.1");
  t.after(()=>app.close());
  const base = await app.getUrl();
  const timestamp = String(Math.floor(Date.now()/1000));
  const raw = JSON.stringify(deliveryProbe);
  const signature = computeSepaySignature(secret,timestamp,raw);
  const post = (path,body=raw,sig=signature,ts=timestamp) => fetch(base+path,{method:"POST",headers:{"content-type":"application/json","x-sepay-signature":sig,"x-sepay-timestamp":ts},body});
  for (const path of ["/api/webhooks/sepay","/api/v1/webhooks/sepay"]) {
    const response = await post(path);
    assert.equal(response.status,201);
    const json = await response.json();
    assert.equal(json.success,true);
    assert.equal(json.data.status,"CONNECTIVITY_TEST");
    assert.equal((await post(path,raw,"sha256="+"0".repeat(64))).status,401);
    assert.equal((await post(path,raw+" ")).status,401);
    assert.equal((await post(path,raw,signature,"")).status,401);
    const old = String(Number(timestamp)-901);
    assert.equal((await post(path,raw,computeSepaySignature(secret,old,raw),old)).status,401);
    for (const changed of [{id:0,code:"SEPAYTEST"},{...deliveryProbe,accountNumber:"0123456789"},{...deliveryProbe,id:1}]) {
      const body = JSON.stringify(changed);
      const response = await post(path,body,computeSepaySignature(secret,timestamp,body));
      assert.equal(response.status,400,"Unknown/financial-like payload must not pass as a connection test");
      assert.equal((await response.json()).error.code,"VALIDATION_ERROR");
    }
  }
  assert.equal(dbCalls,0);
});

test("SePay configuration fails closed when disabled, missing keys, or sandbox in production", () => {
  const empty = resolveSepayConfig({ NODE_ENV: "development" });
  assert.equal(empty.configured, false);
  assert.equal(empty.ready, false);
  assert.ok(empty.missingKeys.includes("SEPAY_WEBHOOK_SECRET"));

  // Auto-enables in local dev when all 5 required keys are present and SEPAY_ENABLED is unset
  const devAuto = resolveSepayConfig({
    NODE_ENV: "development",
    SEPAY_BANK_NAME: "MB",
    SEPAY_ACCOUNT_NUMBER: "0123456789",
    SEPAY_ACCOUNT_NAME: "NGUYEN VAN TEST",
    SEPAY_PAYMENT_PREFIX: "KZ",
    SEPAY_WEBHOOK_SECRET: "sandbox_hmac_secret_at_least_16_chars",
  });
  assert.equal(devAuto.configured, true);
  assert.equal(devAuto.enabled, true);
  assert.equal(devAuto.ready, true);
  assert.equal(devAuto.environment, "sandbox");

  // Explicit SEPAY_ENABLED=false overrides and keeps ready=false
  const devDisabled = resolveSepayConfig({
    NODE_ENV: "development",
    SEPAY_ENABLED: "false",
    SEPAY_BANK_NAME: "MB",
    SEPAY_ACCOUNT_NUMBER: "0123456789",
    SEPAY_ACCOUNT_NAME: "NGUYEN VAN TEST",
    SEPAY_PAYMENT_PREFIX: "KZ",
    SEPAY_WEBHOOK_SECRET: "sandbox_hmac_secret_at_least_16_chars",
  });
  assert.equal(devDisabled.ready, false);

  // Production fails closed unless SEPAY_ENABLED=true AND environment is live
  const prodSandboxAttempt = resolveSepayConfig({
    NODE_ENV: "production",
    SEPAY_ENABLED: "true",
    SEPAY_ENVIRONMENT: "sandbox",
    SEPAY_BANK_NAME: "MB",
    SEPAY_ACCOUNT_NUMBER: "0123456789",
    SEPAY_ACCOUNT_NAME: "NGUYEN VAN LIVE",
    SEPAY_PAYMENT_PREFIX: "KZ",
    SEPAY_WEBHOOK_SECRET: "live_hmac_secret_at_least_16_characters",
  });
  assert.equal(prodSandboxAttempt.ready, false, "Sandbox mode must never activate in production");

  const prodLive = resolveSepayConfig({
    NODE_ENV: "production",
    SEPAY_ENABLED: "true",
    SEPAY_ENVIRONMENT: "live",
    SEPAY_BANK_NAME: "MB",
    SEPAY_ACCOUNT_NUMBER: "0123456789",
    SEPAY_ACCOUNT_NAME: "NGUYEN VAN LIVE",
    SEPAY_PAYMENT_PREFIX: "KZ",
    SEPAY_WEBHOOK_SECRET: "live_hmac_secret_at_least_16_characters",
  });
  assert.equal(prodLive.ready, true);
  assert.equal(prodLive.environment, "live");
  for (const environment of [undefined, "liv", "sandbox"]) {
    assert.equal(resolveSepayConfig({
      NODE_ENV: "production", SEPAY_ENABLED: "true", SEPAY_ENVIRONMENT: environment,
      SEPAY_BANK_NAME: "MB", SEPAY_ACCOUNT_NUMBER: "0123456789", SEPAY_ACCOUNT_NAME: "TEST",
      SEPAY_WEBHOOK_SECRET: "configuration_only_fixture_secret",
    }).ready, false);
  }
});

test("CSPRNG payment code generation, extraction, and Dynamic VietQR URL encoding", () => {
  const seen = new Set();
  for (let i = 0; i < 200; i++) {
    const code = generatePaymentCode("kz", 8);
    assert.match(code, /^KZ[0-9A-HJ-NP-Z]{8}$/);
    seen.add(code);
  }
  assert.equal(seen.size, 200, "200 CSPRNG codes must not collide");
  assert.throws(() => generatePaymentCode("BAD-PREFIX!", 8));

  // Extraction from code field or fallback transfer content
  assert.equal(extractPaymentCodeFromPayload("KZ", "KZ8A92BC71", ""), "KZ8A92BC71");
  assert.equal(
    extractPaymentCodeFromPayload("KZ", null, "MBVCB.12345.KZ8A92BC71 chuyen tien hoc"),
    "KZ8A92BC71",
  );
  assert.equal(extractPaymentCodeFromPayload("KZ", null, "chuyen tien khong co ma"), null);

  // Dynamic VietQR URL contains strictly bank, acc (preserving leading zero), integer VND, des, template
  const qr = buildSepayVietQrUrl({
    bankName: "MB",
    accountNumber: "0012345678",
    amountVnd: 89_000,
    paymentCode: "KZ8A92BC71",
  });
  const parsed = new URL(qr);
  assert.equal(parsed.origin + parsed.pathname, "https://vietqr.app/img");
  assert.equal(parsed.searchParams.get("acc"), "0012345678");
  assert.equal(parsed.searchParams.get("bank"), "MB");
  assert.equal(parsed.searchParams.get("amount"), "89000");
  assert.equal(parsed.searchParams.get("des"), "KZ8A92BC71");
  assert.equal(parsed.searchParams.get("template"), "compact");
  assert.throws(() =>
    buildSepayVietQrUrl({ bankName: "MB", accountNumber: "001", amountVnd: 89.5, paymentCode: "KZ8A92BC71" }),
  );
  assert.throws(() =>
    buildSepayVietQrUrl({ bankName: "MB", accountNumber: "001", amountVnd: 0, paymentCode: "KZ8A92BC71" }),
  );

  assert.equal(maskBankAccount("0123456789"), "01••••6789");
});

test("SePay HMAC-SHA256 verification: raw bytes, whitespace sensitivity, Unicode, timestamp replay & length safety", () => {
  const secret = "test_sepay_webhook_secret_key_32chars!";
  const nowMs = 1_765_000_000_000;
  const ts = String(Math.floor(nowMs / 1000));

  // Exact raw JSON with custom whitespace and Vietnamese Unicode diacritics
  const rawJson = '{\n  "id": 92704,\n  "content": "Nguyễn Văn An chuyển KZ8A92BC71",\n  "transferAmount": 89000\n}';
  const rawBuf = Buffer.from(rawJson, "utf8");
  const validSig = computeSepaySignature(secret, ts, rawBuf);

  // 1. Valid signature passes
  assert.deepEqual(
    verifySepayWebhookHmac({
      rawBody: rawBuf,
      signatureHeader: validSig,
      timestampHeader: ts,
      secret,
      nowMs,
    }),
    { ok: true },
  );

  // 2. Re-stringified JSON with different whitespace MUST fail against signature computed on original raw bytes!
  const normalizedBuf = Buffer.from(JSON.stringify(JSON.parse(rawJson)), "utf8");
  assert.equal(
    verifySepayWebhookHmac({
      rawBody: normalizedBuf,
      signatureHeader: validSig,
      timestampHeader: ts,
      secret,
      nowMs,
    }).reason,
    "SIGNATURE_MISMATCH",
  );

  // 3. Modified raw body (amount changed 89000 -> 199000) fails
  const tamperedBuf = Buffer.from(rawJson.replace("89000", "199000"), "utf8");
  assert.equal(
    verifySepayWebhookHmac({
      rawBody: tamperedBuf,
      signatureHeader: validSig,
      timestampHeader: ts,
      secret,
      nowMs,
    }).reason,
    "SIGNATURE_MISMATCH",
  );

  // 4. Wrong secret key fails
  assert.equal(
    verifySepayWebhookHmac({
      rawBody: rawBuf,
      signatureHeader: validSig,
      timestampHeader: ts,
      secret: "wrong_secret_key_that_is_at_least_16_chars",
      nowMs,
    }).reason,
    "SIGNATURE_MISMATCH",
  );

  // 5. Missing signature, invalid format, truncated length (must never throw timingSafeEqual RangeError!)
  for (const badSig of ["", "invalid", "sha256=1234", "sha256=" + "z".repeat(64), validSig.slice(0, -2)]) {
    const res = verifySepayWebhookHmac({
      rawBody: rawBuf,
      signatureHeader: badSig,
      timestampHeader: ts,
      secret,
      nowMs,
    });
    assert.equal(res.ok, false, badSig);
  }

  // 6. Missing, invalid, expired (>300s old), and far-future (>300s ahead) timestamps rejected
  assert.equal(
    verifySepayWebhookHmac({ rawBody: rawBuf, signatureHeader: validSig, timestampHeader: "", secret, nowMs }).reason,
    "MISSING_TIMESTAMP",
  );
  assert.equal(
    verifySepayWebhookHmac({ rawBody: rawBuf, signatureHeader: validSig, timestampHeader: "not-a-num", secret, nowMs }).reason,
    "INVALID_TIMESTAMP",
  );
  const oldTs = String(Number(ts) - 301);
  const oldSig = computeSepaySignature(secret, oldTs, rawBuf);
  assert.equal(
    verifySepayWebhookHmac({ rawBody: rawBuf, signatureHeader: oldSig, timestampHeader: oldTs, secret, nowMs }).reason,
    "TIMESTAMP_OUT_OF_RANGE",
  );
  const futureTs = String(Number(ts) + 301);
  const futureSig = computeSepaySignature(secret, futureTs, rawBuf);
  assert.equal(
    verifySepayWebhookHmac({ rawBody: rawBuf, signatureHeader: futureSig, timestampHeader: futureTs, secret, nowMs }).reason,
    "TIMESTAMP_OUT_OF_RANGE",
  );

  // 7. Oversized body (> 64 KiB) rejected before HMAC hashing
  const hugeBuf = Buffer.alloc(65 * 1024, 0x61);
  assert.equal(
    verifySepayWebhookHmac({ rawBody: hugeBuf, signatureHeader: validSig, timestampHeader: ts, secret, nowMs }).reason,
    "PAYLOAD_TOO_LARGE",
  );
});

test("SePay transaction date parser & strict payload schema validation", () => {
  const dt = parseSepayTransactionDate("2026-07-02 11:08:33");
  assert.ok(dt instanceof Date);
  assert.equal(dt.toISOString(), "2026-07-02T04:08:33.000Z"); // UTC+7 -> UTC
  assert.equal(parseSepayTransactionDate("2026-02-30 10:00:00"), null);
  assert.equal(parseSepayTransactionDate("2026-07-02 24:00:00"), null);

  const valid = validateSepayWebhookPayload({
    id: 92704,
    gateway: "MBBank",
    transactionDate: "2026-07-02 11:08:33",
    accountNumber: "0123456789",
    subAccount: "",
    code: null,
    content: "KZ8A92BC71 chuyen tien",
    transferType: "in",
    transferAmount: 89000,
    referenceCode: "FT2618312345",
  });
  assert.equal(valid.ok, true);

  for (const invalid of [
    null,
    [],
    { id: -1 },
    { id: 1, gateway: "", transactionDate: "2026-07-02 11:08:33", accountNumber: "1", transferType: "in", transferAmount: 100 },
    { id: 1, gateway: "MB", transactionDate: "bad", accountNumber: "1", transferType: "in", transferAmount: 100 },
    { id: 1, gateway: "MB", transactionDate: "2026-07-02 11:08:33", accountNumber: "1", transferType: "refund", transferAmount: 100 },
    { id: 1, gateway: "MB", transactionDate: "2026-07-02 11:08:33", accountNumber: "1", transferType: "in", transferAmount: 89.5 },
    { id: 1, gateway: "MB", transactionDate: "2026-07-02 11:08:33", accountNumber: "1", transferType: "in", transferAmount: 0 },
  ]) {
    assert.equal(validateSepayWebhookPayload(invalid).ok, false);
  }
});

test("HTTP Contract: /api/webhooks/sepay alias, rawBody HMAC, and /api/v1/billing/orders authorization & anti-tampering", async t => {
  const originalGuard = AuthGuard.prototype.canActivate;
  AuthGuard.prototype.canActivate = function (context) {
    const req = context.switchToHttp().getRequest();
    const id = req.headers.authorization?.replace(/^Bearer\s+/i, "");
    if (!id) throw new UnauthorizedException();
    req.user = { clerkUserId: id, claims: {} };
    return true;
  };
  t.after(() => {
    AuthGuard.prototype.canActivate = originalGuard;
  });

  const secret = "http_contract_sepay_secret_key_123456";
  let lastWebhookProcessed = null;

  const mockBilling = {
    createPaymentOrder: async (userId, input) => ({
      order: {
        id: "507f1f77bcf86cd799439011",
        paymentCode: "KZ12345678",
        userId,
        planId: input.planId,
        billingInterval: input.billingInterval,
        finalAmountVnd: 89_000,
        status: "PENDING",
      },
      reused: false,
    }),
    listUserPaymentOrders: async () => ({ data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 0 } }),
    getUserPaymentOrder: async (userId, orderId) => {
      if (userId !== "owner_student") {
        const { NotFoundException } = await import("@nestjs/common");
        throw new NotFoundException({ code: "PAYMENT_ORDER_NOT_FOUND", message: "Not found" });
      }
      return { order: { id: orderId, status: "PENDING" } };
    },
    cancelUserPaymentOrder: async (_userId, orderId) => ({ order: { id: orderId, status: "CANCELLED" } }),
    handleSepayWebhook: async params => {
      // Delegate to real HMAC & payload validation so HTTP rawBody preservation is proven end-to-end!
      if (!params.contentType?.toLowerCase().includes("application/json")) {
        const { HttpException, HttpStatus } = await import("@nestjs/common");
        throw new HttpException({ code: "UNSUPPORTED_MEDIA_TYPE", message: "Unsupported" }, HttpStatus.UNSUPPORTED_MEDIA_TYPE);
      }
      const auth = verifySepayWebhookHmac({
        rawBody: params.rawBody,
        signatureHeader: params.signatureHeader,
        timestampHeader: params.timestampHeader,
        secret,
        toleranceSeconds: 300,
      });
      if (!auth.ok) {
        const { HttpException, HttpStatus } = await import("@nestjs/common");
        throw new HttpException({ code: "SEPAY_WEBHOOK_UNAUTHORIZED", message: "Unauthorized" }, HttpStatus.UNAUTHORIZED);
      }
      const parsed = JSON.parse(params.rawBody.toString("utf8"));
      const check = validateSepayWebhookPayload(parsed);
      if (!check.ok) {
        const { BadRequestException } = await import("@nestjs/common");
        throw new BadRequestException({ code: "VALIDATION_ERROR", fields: { [check.field]: ["invalid"] } });
      }
      lastWebhookProcessed = { rawString: params.rawBody.toString("utf8"), id: check.payload.id };
      return { success: true, status: "PROCESSED" };
    },
  };

  class SepayHttpTestModule {}
  Module({
    controllers: [BillingController, SepayWebhookController],
    providers: [
      { provide: BillingService, useValue: mockBilling },
      { provide: UsersRepository, useValue: { findByClerkId: async () => null } },
    ],
  })(SepayHttpTestModule);

  const app = await NestFactory.create(SepayHttpTestModule, { logger: false, rawBody: true });
  configureHttpContract(app);
  app.useBodyParser("json", { limit: "1mb" });
  await app.listen(0, "127.0.0.1");
  t.after(() => app.close());
  const base = await app.getUrl();

  // 1. Both POST /api/webhooks/sepay (Ngrok configured URL!) and POST /api/v1/webhooks/sepay work without Clerk token
  for (const webhookPath of ["/api/webhooks/sepay", "/api/v1/webhooks/sepay"]) {
    const rawPayload = '{  "id": 55101, "gateway": "MBBank", "transactionDate": "2026-07-02 12:00:00", "accountNumber": "0123456789", "subAccount": null, "code": "KZ12345678", "content": "Chuyển tiền học KZ12345678", "transferType": "in", "transferAmount": 89000, "referenceCode": "FT1"  }';
    const ts = String(Math.floor(Date.now() / 1000));
    const sig = computeSepaySignature(secret, ts, rawPayload);

    const okRes = await fetch(`${base}${webhookPath}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "X-SePay-Signature": sig,
        "X-SePay-Timestamp": ts,
      },
      body: rawPayload,
    });
    assert.equal(okRes.status, 201, webhookPath);
    const okJson = await okRes.json();
    assert.equal(okJson.success, true, webhookPath);
    assert.equal(lastWebhookProcessed.rawString, rawPayload, "Exact raw whitespace & Unicode bytes preserved");

    // Unsigned or tampered webhook rejected with 401 and does NOT leak expected signature
    const badRes = await fetch(`${base}${webhookPath}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-SePay-Signature": "sha256=" + "0".repeat(64),
        "X-SePay-Timestamp": ts,
      },
      body: rawPayload,
    });
    assert.equal(badRes.status, 401);
    const badText = await badRes.text();
    assert.equal(badText.includes(secret), false);
    assert.equal(badText.includes(sig), false);

    // Unsupported Content-Type rejected with 415
    const textRes = await fetch(`${base}${webhookPath}`, {
      method: "POST",
      headers: {
        "Content-Type": "text/plain",
        "X-SePay-Signature": sig,
        "X-SePay-Timestamp": ts,
      },
      body: rawPayload,
    });
    assert.equal(textRes.status, 415);
  }

  // 2. Unauthenticated client cannot create or read payment orders
  const unauthCreate = await fetch(`${base}/api/v1/billing/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ planId: "student_plus", billingInterval: "MONTHLY" }),
  });
  assert.equal(unauthCreate.status, 401);

  // 3. Client attempting to inject amount, userId, role, discount, or paymentStatus into POST /billing/orders is rejected 400!
  for (const maliciousBody of [
    { planId: "student_plus", billingInterval: "MONTHLY", amount: 1000 },
    { planId: "student_plus", billingInterval: "MONTHLY", finalAmountVnd: 0 },
    { planId: "student_plus", billingInterval: "MONTHLY", userId: "victim_user" },
    { planId: "student_plus", billingInterval: "MONTHLY", role: "teacher" },
    { planId: "student_plus", billingInterval: "MONTHLY", status: "PAID" },
    { planId: "student_plus" }, // missing billingInterval & billingCycle
  ]) {
    const res = await fetch(`${base}/api/v1/billing/orders`, {
      method: "POST",
      headers: {
        Authorization: "Bearer owner_student",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(maliciousBody),
    });
    assert.equal(res.status, 400, JSON.stringify(maliciousBody));
  }

  // 4. Both billingInterval and billingCycle alias accepted cleanly
  for (const validBody of [
    { planId: "student_plus", billingInterval: "MONTHLY", idempotencyKey: "idem_key_12345" },
    { planId: "student_plus", billingCycle: "YEARLY" },
  ]) {
    const res = await fetch(`${base}/api/v1/billing/orders`, {
      method: "POST",
      headers: {
        Authorization: "Bearer owner_student",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(validBody),
    });
    assert.equal(res.status, 201);
  }

  // 5. IDOR / BOLA protection: another user reading owner_student's order gets 404
  const idorRes = await fetch(`${base}/api/v1/billing/orders/507f1f77bcf86cd799439011`, {
    headers: { Authorization: "Bearer attacker_student" },
  });
  assert.equal(idorRes.status, 404);
});
