import { Body, Controller, Get, Header, Inject, Optional, Patch, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth } from "@nestjs/swagger";
import { AuthGuard, HttpRequest } from "../auth/auth.guard.js";
import { ApiData } from "../contract/openapi.js";
import { UsersService } from "./users.service.js";
import { UpdateProfileDto } from "./profile.dto.js";
import {
  ADMIN_ACCESS_READER,
  USER_RESTRICTIONS_READER,
  profileResponse,
  type AdminAccessReader,
  type UserRestrictionsReader,
} from "./users.controller.js";

@Controller("me")
@ApiBearerAuth()
@UseGuards(AuthGuard)
export class MeController {
  constructor(
    private readonly users: UsersService,
    @Optional() @Inject(USER_RESTRICTIONS_READER) private readonly restrictionsReader?: UserRestrictionsReader,
    @Optional() @Inject(ADMIN_ACCESS_READER) private readonly adminAccessReader?: AdminAccessReader,
  ) {}

  @Get()
  @Header("Cache-Control", "no-store")
  @ApiData()
  async get(@Req() request: HttpRequest) {
    const userId = request.user!.clerkUserId;
    const [profile, restrictions, isAdmin] = await Promise.all([
      this.users.findOrCreateFromClerk(userId),
      this.restrictionsReader ? this.restrictionsReader.listPublicActiveRestrictions(userId) : Promise.resolve(undefined),
      this.adminAccessReader ? this.adminAccessReader.isActiveAdmin(userId) : Promise.resolve(false),
    ]);
    return profileResponse(profile, restrictions, isAdmin);
  }

  @Patch()
  @Header("Cache-Control", "no-store")
  @ApiData()
  async patch(@Req() request: HttpRequest, @Body() body: UpdateProfileDto) {
    const userId = request.user!.clerkUserId;
    const [profile, restrictions, isAdmin] = await Promise.all([
      this.users.updateProfile(userId, body),
      this.restrictionsReader ? this.restrictionsReader.listPublicActiveRestrictions(userId) : Promise.resolve(undefined),
      this.adminAccessReader ? this.adminAccessReader.isActiveAdmin(userId) : Promise.resolve(false),
    ]);
    return profileResponse(profile, restrictions, isAdmin);
  }
}
