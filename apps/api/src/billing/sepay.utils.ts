import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export type SepayEnvironment = "sandbox" | "live";

export interface SepayConfig {
  readonly enabled: boolean;
  readonly configured: boolean;
  readonly ready: boolean;
  readonly environment: SepayEnvironment;
  readonly bankName: string;
  readonly accountNumber: string;
  readonly accountName: string;
  readonly paymentPrefix: string;
  readonly webhookSecret: string;
  readonly orderExpiryMinutes: number;
  readonly webhookToleranceSeconds: number;
  readonly missingKeys: readonly string[];
}

export interface SepayWebhookPayload {
  readonly id: number;
  readonly gateway: string;
  readonly transactionDate: string;
  readonly transactionTimestamp: Date;
  readonly accountNumber: string;
  readonly subAccount: string | null;
  readonly code: string | null;
  readonly content: string;
  readonly description: string;
  readonly transferType: "in" | "out";
  readonly transferAmount: number;
  readonly referenceCode: string | null;
}

const PAYMENT_SUFFIX_ALPHABET = "0123456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const DEFAULT_SUFFIX_LENGTH = 8;

function readPositiveInt(raw: string | undefined, fallback: number, min: number, max: number): number {
  if (!raw || !raw.trim()) return fallback;
  const n = Number(raw.trim());
  return Number.isSafeInteger(n) && n >= min && n <= max ? n : fallback;
}

/**
 * Resolves SePay server-side configuration with fail-closed behavior.
 * If SEPAY_ENABLED is omitted in non-production, auto-enables when all 5 required credentials are present.
 * In production, SEPAY_ENABLED must be explicitly "true" and SEPAY_ENVIRONMENT must be "live".
 */
export function resolveSepayConfig(env: NodeJS.ProcessEnv = process.env): SepayConfig {
  const isProd = env.NODE_ENV === "production";
  const rawEnv = env.SEPAY_ENVIRONMENT?.trim().toLowerCase();
  const environment: SepayEnvironment =
    rawEnv === "live" || rawEnv === "production"
      ? "live"
      : rawEnv === "sandbox" || rawEnv === "test"
        ? "sandbox"
        : isProd
          ? "live"
          : "sandbox";

  const bankName = (env.SEPAY_BANK_NAME ?? "").trim();
  const accountNumber = (env.SEPAY_ACCOUNT_NUMBER ?? "").trim();
  const accountName = (env.SEPAY_ACCOUNT_NAME ?? "").trim();
  const rawPrefix = (env.SEPAY_PAYMENT_PREFIX ?? "KZ").trim().toUpperCase();
  const paymentPrefix = /^[A-Z0-9]{1,10}$/.test(rawPrefix) ? rawPrefix : "";
  const webhookSecret = (env.SEPAY_WEBHOOK_SECRET ?? "").trim();

  const missingKeys: string[] = [];
  if (!bankName) missingKeys.push("SEPAY_BANK_NAME");
  if (!accountNumber || !/^[A-Za-z0-9_-]{3,34}$/.test(accountNumber)) missingKeys.push("SEPAY_ACCOUNT_NUMBER");
  if (!accountName) missingKeys.push("SEPAY_ACCOUNT_NAME");
  if (!paymentPrefix) missingKeys.push("SEPAY_PAYMENT_PREFIX");
  if (!webhookSecret || webhookSecret.length < 16) missingKeys.push("SEPAY_WEBHOOK_SECRET");
  if ((rawEnv && !["live", "production", "sandbox", "test"].includes(rawEnv)) || (isProd && !["live", "production"].includes(rawEnv ?? ""))) {
    missingKeys.push("SEPAY_ENVIRONMENT");
  }

  const configured = missingKeys.length === 0;
  const rawEnabled = env.SEPAY_ENABLED?.trim().toLowerCase();
  const enabled =
    rawEnabled === "true" || rawEnabled === "1"
      ? true
      : rawEnabled === "false" || rawEnabled === "0"
        ? false
        : !isProd && configured;

  // Fail closed in production if someone misconfigures sandbox mode on a production deployment.
  const envSafe = !(isProd && environment !== "live");
  const ready = Boolean(enabled && configured && envSafe);

  return Object.freeze({
    enabled,
    configured,
    ready,
    environment,
    bankName,
    accountNumber,
    accountName,
    paymentPrefix: paymentPrefix || "KZ",
    webhookSecret,
    orderExpiryMinutes: readPositiveInt(env.SEPAY_ORDER_EXPIRY_MINUTES, 15, 5, 120),
    webhookToleranceSeconds: readPositiveInt(env.SEPAY_WEBHOOK_TOLERANCE_SECONDS, 300, 30, 900),
    missingKeys: Object.freeze(missingKeys),
  });
}

/**
 * Generates an unpredictable, CSPRNG-backed payment code matching SePay's prefix + alphanumeric suffix rules.
 * Uses rejection sampling (256 - (256 % 34) = 238) so character distribution has zero modulo bias.
 * Never embeds PII, email, Clerk userId, or predictable timestamps.
 */
export function generatePaymentCode(prefix = "KZ", suffixLength = DEFAULT_SUFFIX_LENGTH): string {
  const cleanPrefix = prefix.trim().toUpperCase();
  if (!/^[A-Z0-9]{1,10}$/.test(cleanPrefix)) {
    throw new Error("Invalid SEPAY_PAYMENT_PREFIX: must be 1..10 uppercase alphanumeric characters.");
  }
  if (!Number.isSafeInteger(suffixLength) || suffixLength < 6 || suffixLength > 10) {
    throw new Error("Payment code suffixLength must be between 6 and 10.");
  }
  const alphabetLen = PAYMENT_SUFFIX_ALPHABET.length; // 34
  const maxUnbiased = 256 - (256 % alphabetLen); // 238
  let suffix = "";
  while (suffix.length < suffixLength) {
    const buf = randomBytes(suffixLength * 2);
    for (let i = 0; i < buf.length && suffix.length < suffixLength; i++) {
      const byte = buf[i]!;
      if (byte < maxUnbiased) {
        suffix += PAYMENT_SUFFIX_ALPHABET[byte % alphabetLen];
      }
    }
  }
  return `${cleanPrefix}${suffix}`;
}

/**
 * Builds the official SePay Dynamic VietQR image URL (https://vietqr.app/img).
 * Sends strictly bank, account, integer VND amount, and paymentCode — zero PII.
 */
export function buildSepayVietQrUrl(params: {
  bankName: string;
  accountNumber: string;
  amountVnd: number;
  paymentCode: string;
  template?: "compact" | "qronly";
}): string {
  const bank = params.bankName.trim();
  const acc = params.accountNumber.trim();
  const code = params.paymentCode.trim().toUpperCase();
  if (!bank || !acc || !code) {
    throw new Error("Missing bank, accountNumber, or paymentCode for VietQR URL.");
  }
  if (!Number.isSafeInteger(params.amountVnd) || params.amountVnd <= 0) {
    throw new Error("VietQR amountVnd must be a positive integer.");
  }
  const url = new URL("https://vietqr.app/img");
  url.searchParams.set("acc", acc);
  url.searchParams.set("bank", bank);
  url.searchParams.set("amount", String(params.amountVnd));
  url.searchParams.set("des", code);
  url.searchParams.set("template", params.template ?? "compact");
  return url.toString();
}

export interface HmacVerificationResult {
  readonly ok: boolean;
  readonly reason?:
    | "SEPAY_NOT_CONFIGURED"
    | "MISSING_RAW_BODY"
    | "PAYLOAD_TOO_LARGE"
    | "MISSING_SIGNATURE"
    | "INVALID_SIGNATURE_FORMAT"
    | "MISSING_TIMESTAMP"
    | "INVALID_TIMESTAMP"
    | "TIMESTAMP_OUT_OF_RANGE"
    | "SIGNATURE_MISMATCH";
}

const MAX_WEBHOOK_RAW_BYTES = 64 * 1024; // 64 KiB strict ceiling for bank webhook JSON

/**
 * Computes SePay HMAC-SHA256 signature (`sha256=<hex>`) over `<timestamp>.<rawBodyBytes>`.
 */
export function computeSepaySignature(secret: string, timestampSec: number | string, rawBody: Buffer | string): string {
  const hmac = createHmac("sha256", secret);
  hmac.update(`${timestampSec}.`, "utf8");
  if (Buffer.isBuffer(rawBody)) {
    hmac.update(rawBody);
  } else {
    hmac.update(rawBody, "utf8");
  }
  return `sha256=${hmac.digest("hex")}`;
}

/**
 * Verifies SePay webhook authenticity using exact raw request bytes, Unix timestamp replay window,
 * and constant-time Buffer comparison. Never re-serializes parsed JSON.
 */
export function verifySepayWebhookHmac(params: {
  rawBody: Buffer | undefined;
  signatureHeader: string | undefined;
  timestampHeader: string | undefined;
  secret: string;
  toleranceSeconds?: number;
  nowMs?: number;
}): HmacVerificationResult {
  const secret = params.secret.trim();
  if (!secret || secret.length < 16) {
    return { ok: false, reason: "SEPAY_NOT_CONFIGURED" };
  }
  if (!Buffer.isBuffer(params.rawBody) || params.rawBody.length === 0) {
    return { ok: false, reason: "MISSING_RAW_BODY" };
  }
  if (params.rawBody.length > MAX_WEBHOOK_RAW_BYTES) {
    return { ok: false, reason: "PAYLOAD_TOO_LARGE" };
  }

  const tsRaw = params.timestampHeader?.trim() ?? "";
  if (!tsRaw) {
    return { ok: false, reason: "MISSING_TIMESTAMP" };
  }
  if (!/^\d{9,12}$/.test(tsRaw)) {
    return { ok: false, reason: "INVALID_TIMESTAMP" };
  }
  const timestampSec = Number(tsRaw);
  if (!Number.isSafeInteger(timestampSec) || timestampSec <= 0) {
    return { ok: false, reason: "INVALID_TIMESTAMP" };
  }

  const sigRaw = params.signatureHeader?.trim() ?? "";
  if (!sigRaw) {
    return { ok: false, reason: "MISSING_SIGNATURE" };
  }
  const sigMatch = /^sha256=([a-fA-F0-9]{64})$/.exec(sigRaw);
  if (!sigMatch) {
    return { ok: false, reason: "INVALID_SIGNATURE_FORMAT" };
  }

  const tolerance = params.toleranceSeconds ?? 300;
  const nowSec = Math.floor((params.nowMs ?? Date.now()) / 1000);
  if (Math.abs(nowSec - timestampSec) > tolerance) {
    return { ok: false, reason: "TIMESTAMP_OUT_OF_RANGE" };
  }

  const expectedHex = computeSepaySignature(secret, tsRaw, params.rawBody).slice("sha256=".length);
  const providedBuf = Buffer.from(sigMatch[1]!.toLowerCase(), "hex");
  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (providedBuf.length !== 32 || expectedBuf.length !== 32 || !timingSafeEqual(providedBuf, expectedBuf)) {
    return { ok: false, reason: "SIGNATURE_MISMATCH" };
  }

  return { ok: true };
}

/**
 * Parses SePay `transactionDate` ("YYYY-MM-DD HH:mm:ss" in Vietnam Time UTC+7, or ISO-8601).
 */
export function parseSepayTransactionDate(raw: string): Date | null {
  const trimmed = raw.trim();
  const vnMatch = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/.exec(trimmed);
  if (vnMatch) {
    const [, y, m, d, hh, mm, ss] = vnMatch;
    const iso = `${y}-${m}-${d}T${hh}:${mm}:${ss}+07:00`;
    const dt = new Date(iso);
    if (!Number.isNaN(dt.getTime())) {
      // Verify calendar validity (e.g. reject 2026-02-30)
      const vnCheck = new Date(dt.getTime() + 7 * 3600_000);
      if (
        vnCheck.getUTCFullYear() === Number(y) &&
        vnCheck.getUTCMonth() + 1 === Number(m) &&
        vnCheck.getUTCDate() === Number(d) &&
        vnCheck.getUTCHours() === Number(hh) &&
        vnCheck.getUTCMinutes() === Number(mm) &&
        vnCheck.getUTCSeconds() === Number(ss)
      ) {
        return dt;
      }
    }
    return null;
  }
  if (/Z$|[+-]\d{2}:\d{2}$/.test(trimmed)) {
    const dt = new Date(trimmed);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }
  return null;
}

/**
 * Extracts a payment code matching `<PREFIX><6..10 ALPHANUMERIC>` from SePay's `code` field or fallback `content`/`description`.
 */
export function extractPaymentCodeFromPayload(
  prefix: string,
  codeField: string | null | undefined,
  contentField: string | null | undefined,
  descriptionField?: string | null | undefined,
): string | null {
  const cleanPrefix = prefix.trim().toUpperCase();
  if (!/^[A-Z0-9]{1,10}$/.test(cleanPrefix)) return null;
  const exactRe = new RegExp(`^${cleanPrefix}[A-Z0-9]{6,10}$`);
  if (typeof codeField === "string") {
    const upperCode = codeField.trim().toUpperCase();
    if (exactRe.test(upperCode)) return upperCode;
  }

  const scanRe = new RegExp(`(?:^|[^A-Z0-9])(${cleanPrefix}[A-Z0-9]{6,10})(?=$|[^A-Z0-9])`, "i");
  for (const text of [contentField, descriptionField]) {
    if (typeof text === "string" && text.trim()) {
      const m = scanRe.exec(text.toUpperCase());
      if (m?.[1]) return m[1].toUpperCase();
    }
  }
  return null;
}

/**
 * Recognizes the Dashboard delivery probe observed in SePay's "Gửi thử" request.
 * Call only after HMAC verification. Unknown probe shapes fall through to strict transaction validation.
 */
export function isSepayConnectionTestPayload(raw: unknown): boolean {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
  const obj = raw as Record<string, unknown>;
  return obj.id === 0 && obj.gateway === "SePay" &&
    typeof obj.accountNumber === "string" && /^0{3,34}$/.test(obj.accountNumber) &&
    obj.code === "SEPAYTEST" && obj.content === "SEPAY TEST WEBHOOK" &&
    obj.description === "SePay test webhook delivery" && obj.transferType === "in" &&
    (obj.subAccount === null || obj.subAccount === undefined || obj.subAccount === "") &&
    typeof obj.transferAmount === "number" && Number.isSafeInteger(obj.transferAmount) && obj.transferAmount > 0 &&
    typeof obj.accumulated === "number" && Number.isSafeInteger(obj.accumulated) && obj.accumulated >= 0 &&
    (obj.transactionDate === undefined || (typeof obj.transactionDate === "string" && parseSepayTransactionDate(obj.transactionDate) !== null)) &&
    (obj.referenceCode === undefined || obj.referenceCode === null || (typeof obj.referenceCode === "string" && /^TEST[0-9]*$/.test(obj.referenceCode)));
}

/**
 * Strictly validates the parsed JSON body from SePay after HMAC verification succeeds.
 */
export function validateSepayWebhookPayload(rawJson: unknown):
  | { ok: true; payload: SepayWebhookPayload }
  | { ok: false; field: string } {
  if (!rawJson || typeof rawJson !== "object" || Array.isArray(rawJson)) {
    return { ok: false, field: "body" };
  }
  const obj = rawJson as Record<string, unknown>;

  const rawId = obj.id;
  const id = typeof rawId === "number" ? rawId : typeof rawId === "string" && /^\d+$/.test(rawId.trim()) ? Number(rawId.trim()) : NaN;
  if (!Number.isSafeInteger(id) || id <= 0) {
    return { ok: false, field: "id" };
  }

  if (typeof obj.gateway !== "string" || !obj.gateway.trim() || obj.gateway.length > 120) {
    return { ok: false, field: "gateway" };
  }

  if (typeof obj.transactionDate !== "string" || !obj.transactionDate.trim()) {
    return { ok: false, field: "transactionDate" };
  }
  const transactionTimestamp = parseSepayTransactionDate(obj.transactionDate);
  if (!transactionTimestamp) {
    return { ok: false, field: "transactionDate" };
  }

  if (typeof obj.accountNumber !== "string" || !obj.accountNumber.trim() || obj.accountNumber.length > 64) {
    return { ok: false, field: "accountNumber" };
  }

  const subAccount =
    obj.subAccount === null || obj.subAccount === undefined || obj.subAccount === ""
      ? null
      : typeof obj.subAccount === "string" && obj.subAccount.length <= 64
        ? obj.subAccount.trim() || null
        : undefined;
  if (subAccount === undefined) {
    return { ok: false, field: "subAccount" };
  }

  const code =
    obj.code === null || obj.code === undefined || obj.code === ""
      ? null
      : typeof obj.code === "string" && obj.code.length <= 64
        ? obj.code.trim() || null
        : undefined;
  if (code === undefined) {
    return { ok: false, field: "code" };
  }

  const content =
    obj.content === null || obj.content === undefined
      ? ""
      : typeof obj.content === "string" && obj.content.length <= 1000
        ? obj.content.trim()
        : undefined;
  if (content === undefined) {
    return { ok: false, field: "content" };
  }

  const description =
    obj.description === null || obj.description === undefined
      ? ""
      : typeof obj.description === "string" && obj.description.length <= 2000
        ? obj.description.trim()
        : undefined;
  if (description === undefined) {
    return { ok: false, field: "description" };
  }

  if (obj.transferType !== "in" && obj.transferType !== "out") {
    return { ok: false, field: "transferType" };
  }

  const transferAmount = obj.transferAmount;
  if (typeof transferAmount !== "number" || !Number.isSafeInteger(transferAmount) || transferAmount <= 0) {
    return { ok: false, field: "transferAmount" };
  }

  const referenceCode =
    obj.referenceCode === null || obj.referenceCode === undefined || obj.referenceCode === ""
      ? null
      : typeof obj.referenceCode === "string" && obj.referenceCode.length <= 128
        ? obj.referenceCode.trim() || null
        : undefined;
  if (referenceCode === undefined) {
    return { ok: false, field: "referenceCode" };
  }

  return {
    ok: true,
    payload: {
      id,
      gateway: obj.gateway.trim(),
      transactionDate: obj.transactionDate.trim(),
      transactionTimestamp,
      accountNumber: obj.accountNumber.trim(),
      subAccount,
      code,
      content,
      description,
      transferType: obj.transferType,
      transferAmount,
      referenceCode,
    },
  };
}

export function maskBankAccount(acc: string | null | undefined): string {
  if (!acc) return "••••";
  const trimmed = acc.trim();
  if (trimmed.length <= 4) return "••••";
  return `${trimmed.slice(0, 2)}••••${trimmed.slice(-4)}`;
}
