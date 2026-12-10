import { Body, Controller, Get, Header, Param, Post, Query, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { AuthGuard, type HttpRequest } from "../auth/auth.guard.js";
import { extractAdminRequestContext } from "../admin/admin-audit.service.js";
import { ADMIN_CONTROLLER_GUARDS, type AdminHttpRequest } from "../admin/admin.guards.js";
import { Permission, RateLimitPolicy, RequirePermission, RequireStepUp } from "../admin/admin-permissions.js";
import { ApiData } from "../contract/openapi.js";
import { CreateRefundDto, RefundQueryDto, ReviewRefundDto } from "./refund.dto.js";
import { RefundService } from "./refund.service.js";

@ApiTags("Refunds") @ApiBearerAuth()
@Controller("billing/orders/:orderId/refunds")
@UseGuards(AuthGuard)
export class RefundController {
  constructor(private readonly refunds: RefundService) {}
  @Get() @Header("Cache-Control", "no-store") @ApiData()
  eligibility(@Req() req: HttpRequest, @Param("orderId") orderId: string) {
    return this.refunds.eligibility(req.user!.clerkUserId, orderId);
  }
  @Post() @Header("Cache-Control", "no-store") @ApiData(201)
  create(@Req() req: HttpRequest, @Param("orderId") orderId: string, @Body() dto: CreateRefundDto) {
    return this.refunds.create(req.user!.clerkUserId, orderId, dto, extractAdminRequestContext(req));
  }
}

@ApiTags("Admin Refunds") @ApiBearerAuth()
@Controller("admin/payments/refunds")
@RateLimitPolicy("skip") @UseGuards(...ADMIN_CONTROLLER_GUARDS)
export class AdminRefundController {
  constructor(private readonly refunds: RefundService) {}
  @Get("overview") @RequirePermission(Permission.OPS_READ) @Header("Cache-Control", "no-store") @ApiData()
  overview() { return this.refunds.overview(); }
  @Get() @RequirePermission(Permission.OPS_READ) @Header("Cache-Control", "no-store") @ApiData()
  list(@Query() query: RefundQueryDto) { return this.refunds.list(query); }
  @Get(":id") @RequirePermission(Permission.OPS_READ) @Header("Cache-Control", "no-store") @ApiData()
  detail(@Param("id") id: string) { return this.refunds.detail(id); }
  @Post(":id/review") @RequirePermission(Permission.OPS_MANAGE) @RequireStepUp("L2")
  @Header("Cache-Control", "no-store") @ApiData()
  review(@Req() req: AdminHttpRequest, @Param("id") id: string, @Body() dto: ReviewRefundDto) {
    return this.refunds.review(id, dto, extractAdminRequestContext(req, "L2"));
  }
}
