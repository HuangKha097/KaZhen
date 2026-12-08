import { createHmac } from "node:crypto";

const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F-\u009F]/;
const URL_LIKE_RE = /(?:https?:\/\/|www\.|\b[a-z0-9-]+\.(?:com|net|org|vn|io|co|xyz|info|biz|edu|gov)\b)/i;
const EMOJI_RE = /\p{Extended_Pictographic}/u;
const ALLOWED_NAME_CHAR_RE = /^[\p{L}\p{M}\s'.-]+$/u;
const LETTERS_ONLY_RE = /\p{L}/gu;
const REPEATED_CHAR_RE = /(.)\1{4,}/u;

const BLOCKED_SPAM_NAMES = new Set([
  "test",
  "testing",
  "admin",
  "administrator",
  "root",
  "null",
  "undefined",
  "none",
  "unknown",
  "user",
  "asdf",
  "asdfgh",
  "qwerty",
  "zxcvbn",
  "abc",
  "abcd",
  "abcde",
  "fake",
  "spam",
]);

export interface FullNameValidationResult {
  readonly valid: boolean;
  readonly normalized: string;
  readonly reason?: string;
}

/**
 * Validates and normalizes a user's full name without imposing Western name structure.
 * Supports Vietnamese diacritics and valid Unicode scripts; rejects URLs, emojis, control chars, and obvious spam.
 */
export function validateFullName(raw: string | null | undefined): FullNameValidationResult {
  if (typeof raw !== "string") {
    return { valid: false, normalized: "", reason: "empty" };
  }
  if (CONTROL_CHARS_RE.test(raw)) {
    return { valid: false, normalized: "", reason: "control_chars" };
  }
  const normalized = raw.normalize("NFC").replace(/\s+/g, " ").trim();
  if (!normalized || normalized.length < 2 || normalized.length > 100) {
    return { valid: false, normalized, reason: "length" };
  }
  if (URL_LIKE_RE.test(normalized) || normalized.includes("@")) {
    return { valid: false, normalized, reason: "url_or_email" };
  }
  if (EMOJI_RE.test(normalized)) {
    return { valid: false, normalized, reason: "emoji" };
  }
  if (!ALLOWED_NAME_CHAR_RE.test(normalized)) {
    return { valid: false, normalized, reason: "invalid_characters" };
  }
  const letters = normalized.match(LETTERS_ONLY_RE) ?? [];
  if (letters.length < 2) {
    return { valid: false, normalized, reason: "too_few_letters" };
  }
  const collapsedLower = normalized.toLowerCase().replace(/[\s'.-]+/g, "");
  if (REPEATED_CHAR_RE.test(collapsedLower) || BLOCKED_SPAM_NAMES.has(collapsedLower)) {
    return { valid: false, normalized, reason: "spam" };
  }
  const uniqueChars = new Set(collapsedLower);
  if (collapsedLower.length >= 4 && uniqueChars.size <= 1) {
    return { valid: false, normalized, reason: "spam" };
  }
  return { valid: true, normalized };
}

/**
 * Normalizes phone numbers into strict E.164 format.
 * Vietnamese formats: 0912345678, 84912345678, +84912345678, 0084912345678 -> +84912345678.
 */
export function normalizePhoneToE164(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || CONTROL_CHARS_RE.test(trimmed)) return null;

  // Strip common visual separators only; reject letters or unexpected punctuation.
  const stripped = trimmed.replace(/[\s().-]+/g, "");
  if (!/^\+?\d+$/.test(stripped)) return null;

  let normalized = stripped;
  if (normalized.startsWith("00")) {
    normalized = `+${normalized.slice(2)}`;
  } else if (normalized.startsWith("0")) {
    // Vietnamese national format (e.g., 0912345678 -> +84912345678)
    const national = normalized.slice(1);
    if (!/^[1-9]\d{8,9}$/.test(national)) return null;
    normalized = `+84${national}`;
  } else if (normalized.startsWith("84") && !normalized.startsWith("+")) {
    const national = normalized.slice(2);
    if (!/^[1-9]\d{8,9}$/.test(national)) return null;
    normalized = `+84${national}`;
  } else if (!normalized.startsWith("+")) {
    return null;
  }

  // Strict E.164 validation: + followed by 8 to 15 digits, first digit 1-9.
  if (!/^\+[1-9]\d{7,14}$/.test(normalized)) return null;

  // Extra check for Vietnam numbers (+84): must not have leading 0 after +84, length 9-10 national digits.
  if (normalized.startsWith("+84")) {
    const vnNational = normalized.slice(3);
    if (!/^[1-9]\d{8,9}$/.test(vnNational)) return null;
  }

  return normalized;
}

function resolvePrimaryPhoneHashSecret(env: NodeJS.ProcessEnv = process.env): string {
  const secret = env.PHONE_HASH_SECRET?.trim();
  if (secret) {
    if (env.NODE_ENV === "production" && secret.length < 32) {
      throw new Error("PHONE_HASH_SECRET must be at least 32 characters in production.");
    }
    return secret;
  }
  if (env.NODE_ENV === "production") {
    throw new Error("PHONE_HASH_SECRET is required in production.");
  }
  return "kazhen-dev-phone-hmac-fallback-secret-do-not-use-in-prod";
}

function hmacPhoneWithSecret(e164: string, secret: string): string {
  return createHmac("sha256", secret).update(e164).digest("hex");
}

/**
 * Computes HMAC-SHA256 hash of a normalized E.164 phone number using backend-only PHONE_HASH_SECRET.
 */
export function hashPhoneE164(e164: string, env: NodeJS.ProcessEnv = process.env): string {
  const normalized = normalizePhoneToE164(e164);
  if (!normalized) {
    throw new Error("Cannot hash invalid E.164 phone number.");
  }
  return hmacPhoneWithSecret(normalized, resolvePrimaryPhoneHashSecret(env));
}

/**
 * Returns the current phone hash plus any hashes computed with rotated-out secrets in
 * PHONE_HASH_PREVIOUS_SECRETS (comma-separated) so uniqueness & redemption checks survive secret rotation.
 */
export function computePhoneHashCandidates(e164: string, env: NodeJS.ProcessEnv = process.env): string[] {
  const normalized = normalizePhoneToE164(e164);
  if (!normalized) {
    throw new Error("Cannot hash invalid E.164 phone number.");
  }
  const primary = hmacPhoneWithSecret(normalized, resolvePrimaryPhoneHashSecret(env));
  const previousRaw = env.PHONE_HASH_PREVIOUS_SECRETS?.trim();
  if (!previousRaw) return [primary];
  const hashes = new Set<string>([primary]);
  for (const secret of previousRaw.split(",").map(s => s.trim()).filter(Boolean)) {
    hashes.add(hmacPhoneWithSecret(normalized, secret));
  }
  return [...hashes];
}

export function maskPhoneE164(e164: string | null | undefined): string {
  if (!e164) return "";
  const normalized = normalizePhoneToE164(e164);
  if (!normalized) return "••••";
  const last3 = normalized.slice(-3);
  if (normalized.startsWith("+84")) {
    return `+84 ••••• ${last3}`;
  }
  const prefix = normalized.slice(0, 3);
  return `${prefix} ••••• ${last3}`;
}
