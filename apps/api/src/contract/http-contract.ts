import { randomUUID } from "node:crypto";
import { ArgumentsHost, BadRequestException, CallHandler, Catch, ExceptionFilter, ExecutionContext, HttpException, Injectable, NestInterceptor, ValidationPipe } from "@nestjs/common";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { map } from "rxjs";
import type { ValidationError } from "class-validator";
import { PageResult } from "./pagination.js";
import { EmptyDto } from "./dto.js";
import type { ArgumentMetadata } from "@nestjs/common";

const errors: Record<number, [string, string]> = {
  400: ["BAD_REQUEST", "Invalid request."],
  401: ["UNAUTHENTICATED", "Authentication is required."],
  403: ["FORBIDDEN", "Access denied."],
  404: ["NOT_FOUND", "Resource not found."],
  409: ["CONFLICT", "Request conflicts with current state."],
  413: ["PAYLOAD_TOO_LARGE", "Request payload is too large."],
  415: ["OPEN_MEDIA_TYPE_UNSUPPORTED", "Unsupported media type."],
  416: ["RANGE_NOT_SATISFIABLE", "Requested range is not available."],
  429: ["RATE_LIMITED", "Too many requests. Retry later."],
  500: ["INTERNAL_ERROR", "An internal error occurred."],
  502: ["UPSTREAM_ERROR", "An upstream service failed. Retry later."],
  503: ["SERVICE_UNAVAILABLE", "Service is unavailable. Retry later."],
  504: ["UPSTREAM_TIMEOUT", "An upstream service timed out. Retry later."],
};

function fieldsFrom(errors: ValidationError[], prefix = ""): Record<string, string[]> {
  const fields: Record<string, string[]> = Object.create(null);
  for (const error of errors) {
    const path = prefix ? `${prefix}.${error.property}` : error.property;
    // Return constraint identifiers, never submitted values or validator messages containing them.
    if (error.constraints) fields[path] = Object.keys(error.constraints);
    Object.assign(fields, fieldsFrom(error.children ?? [], path));
  }
  return fields;
}

class ContractValidationPipe extends ValidationPipe {
  override async transform(value: unknown, metadata: ArgumentMetadata) {
    if (metadata.metatype === EmptyDto) {
      if (value === undefined || (value !== null && typeof value === "object" && !Array.isArray(value) && Object.keys(value).length === 0)) return {};
      throw new BadRequestException({ code: "VALIDATION_ERROR", fields: { body: ["mustBeEmpty"] } });
    }
    return super.transform(value, metadata);
  }
}

export function contractValidationPipe() {
  return new ContractValidationPipe({
    transform: true, whitelist: true, forbidNonWhitelisted: true, forbidUnknownValues: true,
    transformOptions: { enableImplicitConversion: false },
    validationError: { target: false, value: false },
    exceptionFactory: errors => new BadRequestException({ code: "VALIDATION_ERROR", fields: fieldsFrom(errors) }),
  });
}

type ReverificationHint = { level: "first_factor" | "second_factor" | "multi_factor"; afterMinutes: number };
type RestrictionHint = { type: string; expiresAt: string | Date | null };
export type ContractErrorSignal = {
  req: Record<string, unknown>;
  status: number;
  code: string;
  fields?: Record<string, string[]>;
};
let errorObserver: ((event: ContractErrorSignal) => void) | null = null;
export function setContractErrorObserver(observer: ((event: ContractErrorSignal) => void) | null) {
  errorObserver = observer;
}

export function configureTrustProxy(app: { set?: (key: string, val: unknown) => void; getHttpAdapter?: () => { getInstance?: () => { set?: (key: string, val: unknown) => void } } }, env: NodeJS.ProcessEnv = process.env) {
  const raw = env.ADMIN_TRUST_PROXY_HOPS ?? env.TRUST_PROXY_HOPS;
  let hops: number;
  if (raw === undefined || raw.trim() === "") {
    hops = env.NODE_ENV === "production" || env.RENDER === "true" ? 1 : 0;
  } else {
    if (!/^\d+$/.test(raw.trim())) throw new Error("ADMIN_TRUST_PROXY_HOPS must be an integer between 0 and 10.");
    hops = Number(raw.trim());
    if (!Number.isSafeInteger(hops) || hops < 0 || hops > 10) throw new Error("ADMIN_TRUST_PROXY_HOPS must be an integer between 0 and 10.");
  }
  const instance = app.getHttpAdapter?.()?.getInstance?.();
  const setter =
    typeof app.set === "function"
      ? app.set.bind(app)
      : typeof instance?.set === "function"
        ? instance.set.bind(instance)
        : undefined;
  if (setter) setter("trust proxy", hops === 0 ? false : hops);
  return hops;
}

const CUSTOM_CODES = new Set([
  "STEP_UP_REQUIRED",
  "ACCOUNT_SUSPENDED",
  "ACCOUNT_RESTRICTED",
  "APPROVER_UNAVAILABLE",
  "REVISION_CONFLICT",
  "EXPORT_TOO_LARGE",
  "RATE_LIMITED",
  "OPERATION_KEY_CONFLICT",
]);

@Catch()
export class ContractExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const req = http.getRequest();
    const res = http.getResponse();
    if (res.headersSent) { res.end(); return; }
    const url = String(req?.originalUrl ?? req?.url ?? "");
    if (/^\/(?:api\/v1\/)?admin(?:\/|\?|$)/.test(url)) res.setHeader("Cache-Control", "no-store");
    const status = exception instanceof HttpException ? exception.getStatus()
      : (exception as { type?: string })?.type === "entity.parse.failed" ? 400
      : (exception as { type?: string })?.type === "entity.too.large" ? 413 : 500;
    const detail = exception instanceof HttpException ? exception.getResponse() : undefined;
    const structured = typeof detail === "object" && detail !== null
      ? detail as { code?: string; message?: string; fields?: Record<string, string[]>; currentRevision?: number; reverification?: ReverificationHint; restriction?: RestrictionHint }
      : undefined;
    let [code, message] = errors[status] ?? ["HTTP_ERROR", "Request failed."];
    let fields: Record<string, string[]> | undefined;
    if (status === 400 && structured?.code === "VALIDATION_ERROR") {
      code = "VALIDATION_ERROR"; fields = structured.fields;
    }
    if (status === 400 && structured?.code === "MEDIA_DURATION_TOO_LONG") {
      code = structured.code;
      message = "Audio exceeds the five-minute limit.";
    }
    if (structured?.code && (
      structured.code.startsWith("OPEN_") || structured.code.startsWith("PDF_REVIEW_") ||
      structured.code.startsWith("LESSON_REVIEW_") || structured.code.startsWith("ACTIVITY_") ||
      structured.code.startsWith("CHAT_") || structured.code.startsWith("TEACHER_APPLICATION_") ||
      structured.code.startsWith("ADMIN_") || structured.code.startsWith("BILLING_") ||
      structured.code.startsWith("PAYMENT_") || structured.code.startsWith("SEPAY_") ||
      structured.code.startsWith("ROLE_PLAN_") || structured.code.startsWith("WELCOME_OFFER_") ||
      structured.code.startsWith("PHONE_") || structured.code.startsWith("OTP_") ||
      structured.code.startsWith("ACTIVE_SUBSCRIPTION_") || structured.code.startsWith("SUBSCRIPTION_") ||
      structured.code === "INVALID_FULL_NAME" || structured.code === "INVALID_PHONE_NUMBER" ||
      structured.code === "ACCOUNT_INACTIVE" || CUSTOM_CODES.has(structured.code)
    )) {
      code = structured.code;
      if (typeof structured.message === "string") message = structured.message;
      if (structured.fields) fields = structured.fields;
    }
    if (status === 400 && structured?.code && (structured.code.startsWith("CHALLENGE_") || structured.code === "DUPLICATE_QUESTION_ID")) {
      code = structured.code;
      if (typeof structured.message === "string") message = structured.message;
    }
    if (status === 404 && structured?.code && (structured.code.startsWith("CHALLENGE_") || structured.code.startsWith("CLASS_"))) {
      code = structured.code;
      if (typeof structured.message === "string") message = structured.message;
    }
    if (status === 409 && structured?.code && structured.code.startsWith("CHALLENGE_")) {
      code = structured.code;
      if (typeof structured.message === "string") message = structured.message;
    }
    if (status === 403 && structured?.code && (structured.code.startsWith("CHALLENGE_") || structured.code === "FORBIDDEN_CLASS_ACCESS" || structured.code === "TEACHER_CANNOT_ATTEMPT" || structured.code === "FORBIDDEN")) {
      code = structured.code;
      if (typeof structured.message === "string") message = structured.message;
    }
    if (status === 401 && structured?.code === "GRANT_EXPIRED") {
      code = "GRANT_EXPIRED"; message = "Playback grant expired. Request a new grant.";
    }
    if (errorObserver) {
      try { errorObserver({ req, status, code, fields }); } catch { /* signal observer must never break error responses */ }
    }
    const requestId = req?.requestId ?? randomUUID();
    res.setHeader("X-Request-Id", requestId);
    res.status(status).json({
      error: {
        code,
        message,
        ...(fields ? { fields } : {}),
        ...(structured?.currentRevision !== undefined ? { currentRevision: structured.currentRevision } : {}),
        ...(structured?.reverification ? { reverification: structured.reverification } : {}),
        ...(structured?.restriction ? { restriction: structured.restriction } : {}),
        retryable: [429, 502, 503, 504].includes(status),
      },
      requestId,
    });
  }
}

@Injectable()
export class ContractResponseInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler) {
    return next.handle().pipe(map(data => {
      const response = context.switchToHttp().getResponse();
      if (response.headersSent || response.statusCode === 204) return data;
      return data instanceof PageResult ? { data: data.data, meta: data.meta } : { data };
    }));
  }
}

/** Register before body parsers so malformed JSON also gets a requestId. */
export function configureHttpContract(app: NestExpressApplication) {
  configureTrustProxy(app);
  app.use((req: { method?: string; requestId?: string; originalUrl?: string; url?: string }, res: { setHeader(name: string, value: string): void }, next: () => void) => {
    // Transparent internal route alias so SePay webhooks configured as POST /api/webhooks/sepay
    // resolve directly to the NestJS /api/v1/webhooks/sepay controller while preserving rawBody bytes.
    if (req.method === "POST" && typeof req.url === "string" && /^\/api\/webhooks\/sepay(?:\?|$)/.test(req.url)) {
      req.url = req.url.replace(/^\/api\/webhooks\/sepay/, "/api/v1/webhooks/sepay");
    }
    req.requestId = randomUUID();
    res.setHeader("X-Request-Id", req.requestId);
    const url = String(req.originalUrl ?? req.url ?? "");
    if (/^\/(?:api\/v1\/)?admin(?:\/|\?|$)/.test(url)) res.setHeader("Cache-Control", "no-store");
    next();
  });
  app.setGlobalPrefix("api/v1");
  app.useGlobalPipes(contractValidationPipe());
  app.useGlobalFilters(new ContractExceptionFilter());
  app.useGlobalInterceptors(new ContractResponseInterceptor());
}
