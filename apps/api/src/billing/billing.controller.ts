import { Body, Controller, Get, Header, Patch, Post, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { AuthGuard, type HttpRequest } from "../auth/auth.guard.js";
import { ApiData } from "../contract/openapi.js";
import { BillingQuoteDto, PhoneNumberInputDto, UpdateFullNameDto } from "./billing.dto.js";
import { BillingService } from "./billing.service.js";

function extractClientIp(req: HttpRequest): string {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim()) {
    return forwarded.split(",")[0].trim();
  }
  return req.ip || (req as unknown as { socket?: { remoteAddress?: string } }).socket?.remoteAddress || "";
}

@ApiTags("Billing")
@Controller("billing")
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  @Get("plans")
  @Header("Cache-Control", "no-store")
  @ApiData()
  getPlans() {
    return this.billing.getPublicPlanCatalog();
  }

  @Get("summary")
  @ApiBearerAuth()
  @UseGuards(AuthGuard)
  @Header("Cache-Control", "no-store")
  @ApiData()
  getSummary(@Req() req: HttpRequest) {
    return this.billing.getBillingSummary(req.user!.clerkUserId);
  }

  @Post("quote")
  @ApiBearerAuth()
  @UseGuards(AuthGuard)
  @Header("Cache-Control", "no-store")
  @ApiData()
  quote(@Req() req: HttpRequest, @Body() dto: BillingQuoteDto) {
    return this.billing.quotePlan(req.user!.clerkUserId, dto.planId, dto.billingInterval);
  }

  @Patch("profile/name")
  @ApiBearerAuth()
  @UseGuards(AuthGuard)
  @Header("Cache-Control", "no-store")
  @ApiData()
  updateFullName(@Req() req: HttpRequest, @Body() dto: UpdateFullNameDto) {
    return this.billing.updateValidatedFullName(req.user!.clerkUserId, dto.fullName);
  }

  @Post("phone/otp-check")
  @ApiBearerAuth()
  @UseGuards(AuthGuard)
  @Header("Cache-Control", "no-store")
  @ApiData()
  otpCheck(@Req() req: HttpRequest, @Body() dto: PhoneNumberInputDto) {
    return this.billing.requestPhoneOtpCheck(
      req.user!.clerkUserId,
      dto.phoneNumber,
      extractClientIp(req),
    );
  }

  @Post("phone/otp-failure")
  @ApiBearerAuth()
  @UseGuards(AuthGuard)
  @Header("Cache-Control", "no-store")
  @ApiData()
  otpFailure(@Req() req: HttpRequest, @Body() dto: PhoneNumberInputDto) {
    return this.billing.recordPhoneOtpFailure(
      req.user!.clerkUserId,
      dto.phoneNumber,
      extractClientIp(req),
    );
  }

  @Post("phone/bind")
  @ApiBearerAuth()
  @UseGuards(AuthGuard)
  @Header("Cache-Control", "no-store")
  @ApiData()
  bindPhone(@Req() req: HttpRequest, @Body() dto: PhoneNumberInputDto) {
    return this.billing.bindVerifiedPhone(
      req.user!.clerkUserId,
      dto.phoneNumber,
      extractClientIp(req),
    );
  }
}
