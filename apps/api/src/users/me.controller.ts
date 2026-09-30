import { Body, Controller, Get, Header, Patch, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth } from "@nestjs/swagger";
import { AuthGuard, HttpRequest } from "../auth/auth.guard.js";
import { ApiData } from "../contract/openapi.js";
import { UsersService } from "./users.service.js";
import { UpdateProfileDto } from "./profile.dto.js";
import { profileResponse } from "./users.controller.js";

@Controller("me")
@ApiBearerAuth()
@UseGuards(AuthGuard)
export class MeController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @Header("Cache-Control", "no-store")
  @ApiData()
  async get(@Req() request: HttpRequest) {
    return profileResponse(await this.users.findOrCreateFromClerk(request.user!.clerkUserId));
  }

  @Patch()
  @Header("Cache-Control", "no-store")
  @ApiData()
  async patch(@Req() request: HttpRequest, @Body() body: UpdateProfileDto) {
    return profileResponse(await this.users.updateProfile(request.user!.clerkUserId, body));
  }
}
