import { Controller, Get, Header, Query, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { AuthGuard, type HttpRequest } from "../auth/auth.guard.js";
import { RolesGuard } from "../auth/roles.guard.js";
import { Roles } from "../auth/roles.decorator.js";
import { EmptyDto } from "../contract/dto.js";
import { ApiData } from "../contract/openapi.js";
import { HybridStore } from "./hybrid-store.js";
import { hybridAvailableForUser } from "./hybrid-policy.js";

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
    return { enabled: hybridAvailableForUser(req.user!.clerkUserId), ...await this.store.balance(req.user!.clerkUserId) };
  }
}
