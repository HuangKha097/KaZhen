import { applyDecorators } from "@nestjs/common";
import type { INestApplication, Type } from "@nestjs/common";
import { ApiResponse, DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import type { ApiResponseOptions } from "@nestjs/swagger";
type SchemaObject = Exclude<Extract<ApiResponseOptions, { schema?: unknown }>["schema"], undefined>;
import { ObjectIdDto, OperationKeyDto, PaginationDto, UtcTimestampDto } from "./dto.js";

export function ApiData(status = 200, data: SchemaObject = { type: "object", additionalProperties: true }) {
  return applyDecorators(ApiResponse({ status, schema: {
    type: "object", required: ["data"], properties: { data },
  } }));
}

export function createOpenApiDocument(app: INestApplication, include?: Type[]) {
  const document = SwaggerModule.createDocument(app, new DocumentBuilder()
    .setTitle("Kazhen API — P1-01")
    .setDescription("Current scaffold/spike routes only. No lesson/practice feature is implemented. Internal artifact; no public Swagger route.")
    .setVersion("1.0.0")
    .addBearerAuth()
    .build(), { include, extraModels: [PaginationDto, OperationKeyDto, ObjectIdDto, UtcTimestampDto] });
  document.components ??= {};
  document.components.schemas ??= {};
  document.components.schemas.ApiError = {
    type: "object", required: ["error", "requestId"], properties: {
      requestId: { type: "string", format: "uuid" },
      error: { type: "object", required: ["code", "message", "retryable"], properties: {
        code: { type: "string" }, message: { type: "string" }, retryable: { type: "boolean" },
        fields: { type: "object", additionalProperties: { type: "array", items: { type: "string" } } },
      } },
    },
  };
  document.components.schemas.PageMeta = { type: "object", required: ["page", "limit", "total", "totalPages"], properties: {
    page: { type: "integer", minimum: 1 }, limit: { type: "integer", minimum: 1, maximum: 100 },
    total: { type: "integer", minimum: 0 }, totalPages: { type: "integer", minimum: 0 },
  } };
  for (const path of Object.values(document.paths)) {
    for (const method of ["get", "post", "patch", "put", "delete", "head"] as const) {
      const operation = path?.[method];
      if (!operation) continue;
      for (const status of [400, 401, 403, 404, 409, 413, 416, 429, 500, 502, 503, 504]) {
        operation.responses[status] ??= { description: "Standard API error", content: { "application/json": { schema: { $ref: "#/components/schemas/ApiError" } } } };
      }
      for (const response of Object.values(operation.responses)) {
        if (response && !("$ref" in response)) response.headers = { ...response.headers, "X-Request-Id": { schema: { type: "string", format: "uuid" }, description: "Server-generated correlation ID" } };
      }
    }
  }
  return document;
}

export function createV3OpenApiDocument(app: INestApplication, v3Modules: Type[]) {
  const document = createOpenApiDocument(app, v3Modules);
  for (const path of Object.values(document.paths)) {
    for (const method of ["get", "post", "patch", "put", "delete", "head"] as const) {
      const operation = path?.[method];
      if (!operation) continue;
      operation.responses[415] ??= { description: "Unsupported media type", content: { "application/json": { schema: { $ref: "#/components/schemas/ApiError" } } } };
    }
  }
  return document;
}
