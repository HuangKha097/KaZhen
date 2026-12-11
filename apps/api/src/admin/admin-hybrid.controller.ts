import { BadRequestException, Body, Controller, Get, Header, Param, Post, Query, Req, UseGuards } from "@nestjs/common";
import { createHash } from "node:crypto";
import { Type } from "class-transformer";
import { IsIn, IsInt, IsISO8601, IsOptional, IsString, Max, MaxLength, Min } from "class-validator";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { ApiData } from "../contract/openapi.js";
import { HybridStore, pdfCreditTransactions } from "../pdf-review/hybrid-store.js";
import { hybridEnabled } from "../pdf-review/hybrid-policy.js";
import { chatPlanCatalog } from "../billing/plan-catalog.js";
import { AdminAuditService, extractAdminRequestContext } from "./admin-audit.service.js";
import { AdminMutationDto } from "./admin.dto.js";
import { ADMIN_CONTROLLER_GUARDS } from "./admin.guards.js";
import { AdminAudit, Permission, RateLimitPolicy, RequirePermission, RequireStepUp } from "./admin-permissions.js";

export class HybridLedgerQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1000) page = 1;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 20;
  @IsOptional() @IsString() @MaxLength(200) ownerId?: string;
  @IsOptional() @IsISO8601({ strict: true }) from?: string;
  @IsOptional() @IsISO8601({ strict: true }) to?: string;
}

export class HybridTransactionsQueryDto extends HybridLedgerQueryDto {
  @IsOptional() @IsIn(pdfCreditTransactions) kind?: typeof pdfCreditTransactions[number];
}

export class HybridJobQueryDto extends HybridLedgerQueryDto {
  @IsOptional() @IsIn(["gemini", "qwen", "paddleocr"]) provider?: "gemini" | "qwen" | "paddleocr";
  @IsOptional() @IsIn(["lesson_pdf", "challenge_pdf", "pdf_regenerate", "pdf_edit_question"])
  feature?: "lesson_pdf" | "challenge_pdf" | "pdf_regenerate" | "pdf_edit_question";
  @IsOptional() @IsIn(["free", "student_plus", "teacher_pro"]) plan?: string;
  @IsOptional() @IsIn(["miss", "partial", "knowledge", "result"]) cacheStatus?: "miss" | "partial" | "knowledge" | "result";
  @IsOptional() @IsIn(["reserved", "completed", "released"]) state?: "reserved" | "completed" | "released";
}

class AdjustPdfCreditsDto extends AdminMutationDto {
  @IsInt() @Min(-100_000_000) @Max(100_000_000) delta!: number;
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
  constructor(private readonly hybrid: HybridStore, private readonly audit: AdminAuditService) {}

  @Get("overview")
  @Header("Cache-Control", "no-store")
  @ApiData()
  async overview() {
    return { ...await this.hybrid.adminOverview(), tutorPlanCatalog: chatPlanCatalog(), provider: { enabled: hybridEnabled() && process.env.NODE_ENV !== "production" && process.env.PDF_GEMINI_UNPAID_INTERNAL_APPROVED === "1",
      mode: "internal-trial", model: process.env.PDF_GEMINI_MODEL ?? null, configured: !!process.env.GEMINI_API_KEY,
      productionEnabled: false, health: "not-probed" } };
  }

  @Get("ledger")
  @Header("Cache-Control", "no-store")
  @ApiData()
  ledger(@Query() query: HybridTransactionsQueryDto) { return this.hybrid.adminLedger(query.page, query.limit, query); }

  @Post("accounts/:ownerId/adjustments")
  @RequirePermission(Permission.AI_MANAGE)
  @RequireStepUp("L2")
  @AdminAudit("admin.ai.pdf_credit_adjustment")
  @ApiData()
  adjust(@Param("ownerId") ownerId: string, @Req() req: Record<string, unknown>, @Body() dto: AdjustPdfCreditsDto) {
    if (!dto.delta || !dto.reason.trim()) throw new BadRequestException({ code: "AI_CREDIT_ADJUSTMENT_INVALID" });
    const ctx = extractAdminRequestContext(req, "L2");
    const operationId = createHash("sha256").update(JSON.stringify([ctx.actorId, ownerId, dto.operationKey])).digest("hex");
    return this.audit.mutate({ ctx, operation: "admin.ai.pdf_credit_adjustment", resourceId: ownerId, targetType: "ai_pdf_credit_account",
      reason: dto.reason, operationKey: dto.operationKey, fingerprintPayload: dto,
      work: async session => {
        const result = await this.hybrid.adjust(ownerId, operationId, ctx.actorId, dto.reason, dto.delta, session);
        return { result, changes: result };
      },
    });
  }

  @Get("knowledge")
  @Header("Cache-Control", "no-store")
  @ApiData()
  knowledge(@Query() query: HybridKnowledgeQueryDto) { return this.hybrid.adminKnowledge(query.page, query.limit, query.state); }

  @Get("jobs")
  @Header("Cache-Control", "no-store")
  @ApiData()
  jobs(@Query() query: HybridJobQueryDto) { return this.hybrid.adminJobs(query.page, query.limit, query); }

  @Get("tutor-usage")
  @Header("Cache-Control", "no-store")
  @ApiData()
  tutorUsage(@Query() query: HybridLedgerQueryDto) { return this.hybrid.adminTutorUsage(query.page, query.limit, query); }
}
