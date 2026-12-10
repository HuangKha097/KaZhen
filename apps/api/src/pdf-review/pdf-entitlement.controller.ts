import { Controller, Get, Header, Query, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { AuthGuard, type HttpRequest } from "../auth/auth.guard.js";
import { RolesGuard } from "../auth/roles.guard.js";
import { Roles } from "../auth/roles.decorator.js";
import { EmptyDto, PaginationDto } from "../contract/dto.js";
import { ApiData } from "../contract/openapi.js";
import { HybridStore } from "./hybrid-store.js";

@ApiTags("PDF AI Credits")
@ApiBearerAuth()
@Controller("pdf-review")
@UseGuards(AuthGuard, RolesGuard)
@Roles("teacher")
export class PdfEntitlementController {
  constructor(private readonly store: HybridStore) {}

  @Get("entitlement")
  @Header("Cache-Control", "no-store")
  @ApiData()
  async entitlement(@Req() req: HttpRequest, @Query() _query: EmptyDto) {
    return this.store.entitlement(req.user!.clerkUserId);
  }

  @Get("credit-history")
  @Header("Cache-Control", "no-store")
  @ApiData()
  history(@Req() req: HttpRequest, @Query() query: PaginationDto) {
    return this.store.creditHistory(req.user!.clerkUserId, query.page, query.limit);
  }
}
