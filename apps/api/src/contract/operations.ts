import { createHash } from "node:crypto";
import { ConflictException } from "@nestjs/common";

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

function canonical(value: Json): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value !== null && typeof value === "object") {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

/** Call after DTO validation; actor/scope must come from the backend, not the body. */
export function operationFingerprint(actorId: string, operation: string, resourceId: string, payload: Json): string {
  return createHash("sha256").update(canonical({ actorId, operation, resourceId, payload })).digest("hex");
}

/** Persistence and atomic reservation belong to the owning feature transaction. */
export function replayOperation<T>(stored: { fingerprint: string; result: T }, fingerprint: string): T {
  if (stored.fingerprint !== fingerprint) {
    throw new ConflictException({ code: "OPERATION_KEY_CONFLICT", message: "Operation key was already used with a different payload." });
  }
  return stored.result;
}
