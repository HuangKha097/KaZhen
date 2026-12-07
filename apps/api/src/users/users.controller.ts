import { Controller, ForbiddenException, Get, Header, Req, UseGuards } from "@nestjs/common";
import type { UserDocument } from "./schemas/user.schema.js";
import { AuthGuard, HttpRequest } from "../auth/auth.guard.js";
import { UsersService } from "./users.service.js";
import { ApiBearerAuth } from "@nestjs/swagger";
import { ApiData } from "../contract/openapi.js";
import { canReviewTeachers } from "../auth/teacher-review-permission.js";

@Controller("users")
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get("me")
  @Header("Cache-Control", "no-store")
  @ApiBearerAuth()
  @ApiData()
  @UseGuards(AuthGuard)
  async getProfile(@Req() req: HttpRequest) {
    const user = req.user!;
    const profile = await this.usersService.findOrCreateFromClerk(
      user.clerkUserId
    );

    return profileResponse(profile);
  }
}

export function profileResponse(profile: UserDocument) {
    if (profile.status !== "active") throw new ForbiddenException();
    return {
      status: "ok",
      user: {
        id: profile._id,
        clerkUserId: profile.clerkUserId,
        role: profile.role,
        locale: profile.locale,
        displayName: profile.displayName,
        status: profile.status,
        createdAt: (profile as any).createdAt,
        updatedAt: (profile as any).updatedAt,
        ...(canReviewTeachers(profile.clerkUserId) ? { canReviewTeachers: true } : {}),
      },
    };
}
