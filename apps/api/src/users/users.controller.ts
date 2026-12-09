import { Controller, ForbiddenException, Get, Header, Inject, Optional, Req, UseGuards } from "@nestjs/common";
import type { UserDocument } from "./schemas/user.schema.js";
import { AuthGuard, HttpRequest } from "../auth/auth.guard.js";
import { UsersService } from "./users.service.js";
import { ApiBearerAuth } from "@nestjs/swagger";
import { ApiData } from "../contract/openapi.js";
import { canReviewTeachers } from "../auth/teacher-review-permission.js";

export const USER_RESTRICTIONS_READER = "USER_RESTRICTIONS_READER";
export interface UserRestrictionsReader {
  listPublicActiveRestrictions(userId: string): Promise<{ type: string; expiresAt: string | null }[]>;
}

export const ADMIN_ACCESS_READER = "ADMIN_ACCESS_READER";
export interface AdminAccessReader {
  isActiveAdmin(userId: string): Promise<boolean>;
}

@Controller("users")
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    @Optional() @Inject(USER_RESTRICTIONS_READER) private readonly restrictionsReader?: UserRestrictionsReader,
    @Optional() @Inject(ADMIN_ACCESS_READER) private readonly adminAccessReader?: AdminAccessReader,
  ) {}

  @Get("me")
  @Header("Cache-Control", "no-store")
  @ApiBearerAuth()
  @ApiData()
  @UseGuards(AuthGuard)
  async getProfile(@Req() req: HttpRequest) {
    const user = req.user!;
    const [profile, restrictions, isAdmin] = await Promise.all([
      this.usersService.findOrCreateFromClerk(user.clerkUserId),
      this.restrictionsReader ? this.restrictionsReader.listPublicActiveRestrictions(user.clerkUserId) : Promise.resolve(undefined),
      this.adminAccessReader ? this.adminAccessReader.isActiveAdmin(user.clerkUserId) : Promise.resolve(false),
    ]);

    return profileResponse(profile, restrictions, isAdmin);
  }
}

export function profileResponse(
  profile: UserDocument,
  restrictions?: { type: string; expiresAt: string | null }[],
  hasAdminAccess?: boolean,
) {
  if (profile.status === "suspended") {
    throw new ForbiddenException({ code: "ACCOUNT_SUSPENDED", message: "Account is temporarily suspended." });
  }
  if (profile.status && profile.status !== "active") throw new ForbiddenException();
  return {
    status: "ok",
    user: {
      id: profile._id,
      clerkUserId: profile.clerkUserId,
      role: profile.role,
      locale: profile.locale,
      displayName: profile.displayName,
      phoneNumber: profile.phoneNumber ?? null,
      status: profile.status,
      createdAt: (profile as any).createdAt,
      updatedAt: (profile as any).updatedAt,
      ...(canReviewTeachers(profile.clerkUserId) ? { canReviewTeachers: true } : {}),
      ...(hasAdminAccess ? { hasAdminAccess: true } : {}),
    },
    ...(restrictions !== undefined ? { restrictions } : {}),
  };
}
