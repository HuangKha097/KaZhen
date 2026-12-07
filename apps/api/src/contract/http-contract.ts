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

@Catch()
export class ContractExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const res = http.getResponse();
    if (res.headersSent) { res.end(); return; }
    const status = exception instanceof HttpException ? exception.getStatus()
      : (exception as { type?: string })?.type === "entity.parse.failed" ? 400
      : (exception as { type?: string })?.type === "entity.too.large" ? 413 : 500;
    const detail = exception instanceof HttpException ? exception.getResponse() : undefined;
    const structured = typeof detail === "object" && detail !== null ? detail as { code?: string; message?: string; fields?: Record<string, string[]>; currentRevision?: number } : undefined;
    let [code, message] = errors[status] ?? ["HTTP_ERROR", "Request failed."];
    let fields: Record<string, string[]> | undefined;
    if (status === 400 && structured?.code === "VALIDATION_ERROR") {
      code = "VALIDATION_ERROR"; fields = structured.fields;
    }
    if (status === 400 && structured?.code === "MEDIA_DURATION_TOO_LONG") {
      code = structured.code;
      message = "Audio exceeds the five-minute limit.";
    }
    if (structured?.code && (structured.code.startsWith("OPEN_") || structured.code.startsWith("PDF_REVIEW_") ||
        structured.code.startsWith("LESSON_REVIEW_") || structured.code.startsWith("ACTIVITY_") ||
        structured.code.startsWith("CHAT_") || structured.code.startsWith("TEACHER_APPLICATION_"))) {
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
    if (status === 409 && structured?.code === "OPERATION_KEY_CONFLICT") code = "OPERATION_KEY_CONFLICT";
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
    const requestId = http.getRequest().requestId ?? randomUUID();
    res.setHeader("X-Request-Id", requestId);
    res.status(status).json({ error: { code, message, ...(fields ? { fields } : {}), ...(structured?.currentRevision !== undefined ? { currentRevision: structured.currentRevision } : {}), retryable: [429, 502, 503, 504].includes(status) }, requestId });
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
  app.use((_req: { requestId?: string }, res: { setHeader(name: string, value: string): void }, next: () => void) => {
    _req.requestId = randomUUID();
    res.setHeader("X-Request-Id", _req.requestId);
    next();
  });
  app.setGlobalPrefix("api/v1");
  app.useGlobalPipes(contractValidationPipe());
  app.useGlobalFilters(new ContractExceptionFilter());
  app.useGlobalInterceptors(new ContractResponseInterceptor());
}
