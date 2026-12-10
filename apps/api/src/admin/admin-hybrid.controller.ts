import { Controller, Get, Header, Query, UseGuards } from "@nestjs/common";
import { Type } from "class-transformer";
import { IsIn, IsInt, IsISO8601, IsOptional, IsString, Max, MaxLength, Min } from "class-validator";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { ApiData } from "../contract/openapi.js";
import { HybridStore } from "../pdf-review/hybrid-store.js";
import { hybridEnabled } from "../pdf-review/hybrid-policy.js";
import { ADMIN_CONTROLLER_GUARDS } from "./admin.guards.js";
import { Permission, RateLimitPolicy, RequirePermission } from "./admin-permissions.js";

export class HybridLedgerQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1000) page = 1;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 20;
  @IsOptional() @IsString() @MaxLength(200) ownerId?: string;
  @IsOptional() @IsISO8601() from?: string;
  @IsOptional() @IsISO8601() to?: string;
}

export class HybridKnowledgeQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1000) page = 1;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 20;
  @IsOptional() @IsIn(["ready", "processing", "error"]) state?: "ready" | "processing" | "error";
}

@ApiTags("Admin Hybrid AI")
@ApiBearerAuth()
@Controller("admin/ai/hybrid")
@RateLimitPolicy("skip")
@UseGuards(...ADMIN_CONTROLLER_GUARDS)
@RequirePermission(Permission.AI_READ)
export class AdminHybridController {
  constructor(private readonly hybrid: HybridStore) {}

  @Get("overview")
  @Header("Cache-Control", "no-store")
  @ApiData()
  async overview() {
    return { ...await this.hybrid.adminOverview(), provider: { enabled: hybridEnabled() && process.env.NODE_ENV !== "production",
      mode: "internal-trial", model: process.env.PDF_GEMINI_MODEL ?? null, configured: !!process.env.GEMINI_API_KEY,
      productionEnabled: false, health: "not-probed" } };
  }

  @Get("ledger")
  @Header("Cache-Control", "no-store")
  @ApiData()
  ledger(@Query() query: HybridLedgerQueryDto) { return this.hybrid.adminLedger(query.page, query.limit, query); }

  @Get("knowledge")
  @Header("Cache-Control", "no-store")
  @ApiData()
  knowledge(@Query() query: HybridKnowledgeQueryDto) { return this.hybrid.adminKnowledge(query.page, query.limit, query.state); }

  @Get("jobs")
  @Header("Cache-Control", "no-store")
  @ApiData()
  jobs(@Query() query: HybridLedgerQueryDto) { return this.hybrid.adminJobs(query.page, query.limit, query); }
}
