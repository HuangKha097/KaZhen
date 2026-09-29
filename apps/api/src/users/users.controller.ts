import { Controller, Get, Req, UseGuards } from "@nestjs/common";
import { AuthGuard, HttpRequest } from "../auth/auth.guard.js";
import { UsersService } from "./users.service.js";

@Controller("users")
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get("me")
  @UseGuards(AuthGuard)
  async getProfile(@Req() req: HttpRequest) {
    const user = req.user!;
    const profile = await this.usersService.findOrCreateFromClerk(
      user.clerkUserId
    );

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
      },
    };
  }
}
