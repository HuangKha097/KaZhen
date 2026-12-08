import { createHash, createHmac } from "node:crypto";
import { BlockList, isIP } from "node:net";

export function canonicalJson(value: unknown): string {
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (Array.isArray(value)) return `[${value.map(item => canonicalJson(item ?? null)).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record).filter(key => record[key] !== undefined).sort();
    return `{${keys.map(key => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(",")}}`;
  }
  if (typeof value === "number" && !Number.isFinite(value)) throw new Error("Non-finite number in canonical JSON");
  return JSON.stringify(value ?? null);
}

export function sha256Hex(input: string): string {
  return createHash("sha256").update(input).digest("hex");
}

export function hmacAuditValue(raw: string | undefined | null, env: NodeJS.ProcessEnv = process.env): string {
  const key = env.ADMIN_AUDIT_HMAC_KEY?.trim();
  if (!key) {
    if (env.NODE_ENV === "production") {
      throw new Error("ADMIN_AUDIT_HMAC_KEY is required in production.");
    }
    return createHmac("sha256", "kazhen-dev-audit-hmac-fallback-key").update(raw ?? "").digest("hex");
  }
  return createHmac("sha256", key).update(raw ?? "").digest("hex");
}

export function maskEmail(email: string | undefined | null): string | null {
  if (!email || typeof email !== "string") return null;
  const trimmed = email.trim();
  const atIndex = trimmed.indexOf("@");
  if (atIndex <= 0 || atIndex === trimmed.length - 1) return "***";
  const local = trimmed.slice(0, atIndex);
  const domainFull = trimmed.slice(atIndex + 1);
  const lastDot = domainFull.lastIndexOf(".");
  const domainName = lastDot > 0 ? domainFull.slice(0, lastDot) : domainFull;
  const tld = lastDot > 0 ? domainFull.slice(lastDot) : "";
  return `${local[0]}***@${domainName[0] ?? "*"}***${tld}`;
}

const FORBIDDEN_AUDIT_KEYS = new Set([
  "email",
  "rawemail",
  "phone",
  "phonenumber",
  "password",
  "token",
  "secret",
  "cloudinaryurl",
  "secure_url",
  "url",
  "rubric",
  "prompt",
  "reply",
  "message",
  "text",
  "bytes",
]);

export function sanitizeAuditChanges(input: unknown, depth = 0): unknown {
  if (depth > 5) return "[truncated]";
  if (input === null || input === undefined) return input ?? null;
  if (input instanceof Date) return input.toISOString();
  if (Array.isArray(input)) return input.slice(0, 50).map(item => sanitizeAuditChanges(item, depth + 1));
  if (typeof input === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(input as Record<string, unknown>)) {
      if (val === undefined) continue;
      if (FORBIDDEN_AUDIT_KEYS.has(key.toLowerCase())) continue;
      out[key] = sanitizeAuditChanges(val, depth + 1);
    }
    return out;
  }
  if (typeof input === "string") return input.length > 500 ? `${input.slice(0, 500)}…` : input;
  return input;
}

export function escapeSpreadsheetCell(value: unknown): string | number | boolean | null {
  if (value === null || value === undefined) return "";
  if (typeof value === "number" || typeof value === "boolean") return value;
  const str = value instanceof Date ? value.toISOString() : String(value);
  return /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
}

export function vietnamDayString(date: Date = new Date()): string {
  const vnTime = new Date(date.getTime() + 7 * 3600_000);
  return vnTime.toISOString().slice(0, 10);
}

export function vietnamDayBoundsUtc(day: string): { start: Date; end: Date } {
  const start = new Date(`${day}T00:00:00.000+07:00`);
  const end = new Date(start.getTime() + 86_400_000 - 1);
  return { start, end };
}

export function vietnamIsoDisplay(date: Date): string {
  const vn = new Date(date.getTime() + 7 * 3600_000).toISOString().replace("T", " ").slice(0, 19);
  return `${date.toISOString()} (${vn} +07:00)`;
}

export function normalizeClientIp(rawIp: string | undefined | null): string {
  if (!rawIp || typeof rawIp !== "string") return "";
  const trimmed = rawIp.trim();
  if (trimmed.toLowerCase().startsWith("::ffff:")) {
    const v4 = trimmed.slice(7);
    if (isIP(v4) === 4) return v4;
  }
  return trimmed;
}

export interface CompiledIpAllowlist {
  readonly empty: boolean;
  isAllowed(rawIp: string | undefined | null, nodeEnv?: string): boolean;
}

export function parseIpAllowlist(rawAllowlist: string | undefined): CompiledIpAllowlist {
  const trimmed = (rawAllowlist ?? "").trim();
  const blockList = new BlockList();
  if (!trimmed) {
    return {
      empty: true,
      isAllowed(_rawIp: string | undefined | null, nodeEnv = process.env.NODE_ENV) {
        if (nodeEnv === "production") return false;
        return true;
      },
    };
  }

  const parts = trimmed.split(",").map(item => item.trim());
  if (parts.some(part => part.length === 0)) {
    throw new Error("Invalid ADMIN_IP_ALLOWLIST: empty entry in comma-separated list.");
  }

  for (const entry of parts) {
    if (entry.includes("/")) {
      const segments = entry.split("/");
      if (segments.length !== 2 || !/^\d+$/.test(segments[1])) {
        throw new Error(`Invalid ADMIN_IP_ALLOWLIST CIDR entry: "${entry}"`);
      }
      const addr = normalizeClientIp(segments[0]);
      const prefix = Number(segments[1]);
      const version = isIP(addr);
      if (version === 4) {
        if (prefix < 0 || prefix > 32) throw new Error(`Invalid IPv4 CIDR prefix in "${entry}"`);
        blockList.addSubnet(addr, prefix, "ipv4");
      } else if (version === 6) {
        if (prefix < 0 || prefix > 128) throw new Error(`Invalid IPv6 CIDR prefix in "${entry}"`);
        blockList.addSubnet(addr, prefix, "ipv6");
      } else {
        throw new Error(`Invalid IP address in ADMIN_IP_ALLOWLIST: "${entry}"`);
      }
    } else {
      const addr = normalizeClientIp(entry);
      const version = isIP(addr);
      if (version === 4) blockList.addAddress(addr, "ipv4");
      else if (version === 6) blockList.addAddress(addr, "ipv6");
      else throw new Error(`Invalid IP address in ADMIN_IP_ALLOWLIST: "${entry}"`);
    }
  }

  return {
    empty: false,
    isAllowed(rawIp: string | undefined | null): boolean {
      const addr = normalizeClientIp(rawIp);
      const version = isIP(addr);
      if (version === 4) return blockList.check(addr, "ipv4");
      if (version === 6) return blockList.check(addr, "ipv6");
      return false;
    },
  };
}

export type EvaluatedFva = {
  valid: boolean;
  f1Age: number;
  f2Age: number;
  hasMfa: boolean;
  l1: boolean;
  l2: boolean;
  l3: boolean;
};

export function evaluateClerkFva(fvaClaim: unknown): EvaluatedFva {
  const invalid: EvaluatedFva = { valid: false, f1Age: -1, f2Age: -1, hasMfa: false, l1: false, l2: false, l3: false };
  if (!Array.isArray(fvaClaim) || fvaClaim.length !== 2) return invalid;
  const [f1, f2] = fvaClaim;
  const validAge = (x: unknown): x is number =>
    typeof x === "number" && Number.isFinite(x) && (x === -1 || x >= 0);
  if (!validAge(f1) || !validAge(f2)) return invalid;
  const hasMfa = f2 !== -1;
  return {
    valid: true,
    f1Age: f1,
    f2Age: f2,
    hasMfa,
    l1: hasMfa && f2 <= 720,
    l2: hasMfa && f2 <= 10,
    l3: hasMfa && f2 <= 5,
  };
}
