import "reflect-metadata";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { NestFactory } from "@nestjs/core";

// Automatically load local .env if present
if (existsSync(".env")) {
  process.loadEnvFile(".env");
} else if (existsSync(resolve(process.cwd(), "apps/api/.env"))) {
  process.loadEnvFile(resolve(process.cwd(), "apps/api/.env"));
}

import type { NestExpressApplication } from "@nestjs/platform-express";
import { AppModule } from "./app.module.js";
import { configureHttpContract } from "./contract/http-contract.js";

async function bootstrap() {
  const port = Number(process.env.PORT ?? 3001);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be an integer between 1 and 65535");
  }

  const rawOrigins =
    (process.env.AUTHORIZED_PARTIES && process.env.AUTHORIZED_PARTIES.trim()) ||
    (process.env.ALLOWED_ORIGINS && process.env.ALLOWED_ORIGINS.trim()) ||
    (process.env.FRONTEND_ORIGIN && process.env.FRONTEND_ORIGIN.trim()) ||
    "http://localhost:3000";
  const allowedOrigins = rawOrigins
    .split(",")
    .map((o) => o.trim().replace(/\/+$/, ""))
    .filter((o) => o.length > 0);

  // Strictly disallow wildcard origins like *.vercel.app per plan §7.3
  for (const origin of allowedOrigins) {
    if (origin.includes("*")) {
      throw new Error(`Wildcard origin "${origin}" is strictly forbidden. Explicit origins required.`);
    }
  }

  // Enable rawBody for webhook signature verification and configure 30MB limit for audio uploads
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    rawBody: true,
  });

  configureHttpContract(app);
  app.useBodyParser("json", { limit: "30mb" });
  app.useBodyParser("urlencoded", { limit: "30mb", extended: true });

  app.enableShutdownHooks();

  app.enableCors({
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void
    ) => {
      // Allow requests with no origin (e.g. mobile apps, curl, server-to-server, health check probes)
      if (!origin) {
        callback(null, true);
        return;
      }
      const normalizedOrigin = origin.trim().replace(/\/+$/, "");
      if (allowedOrigins.includes(normalizedOrigin)) {
        callback(null, true);
      } else {
        callback(null, false);
      }
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "X-Requested-With",
      "Accept",
      "svix-id",
      "svix-timestamp",
      "svix-signature",
      "webhook-id",
      "webhook-timestamp",
      "webhook-signature",
      "x-sepay-signature",
      "x-sepay-timestamp",
    ],
    credentials: true,
    exposedHeaders: ["X-Request-Id", "Retry-After"],
  });

  await app.listen(port, "0.0.0.0");
  console.log(`Backend API successfully listening on http://0.0.0.0:${port}`);
}

bootstrap().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
