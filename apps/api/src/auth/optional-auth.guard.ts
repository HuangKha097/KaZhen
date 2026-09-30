import {
  CanActivate,
  ExecutionContext,
  Injectable,
} from "@nestjs/common";
import { verifyToken } from "@clerk/backend";
import type { HttpRequest } from "./auth.guard.js";
import { UsersRepository } from "../users/users.repository.js";

@Injectable()
export class OptionalAuthGuard implements CanActivate {
  constructor(private readonly usersRepository: UsersRepository) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<HttpRequest>();
    const authHeader = request.headers.authorization;

    if (!authHeader || typeof authHeader !== "string" || !authHeader.startsWith("Bearer ")) {
      return true;
    }

    const token = authHeader.substring(7).trim();
    if (!token) return true;

    const secretKey = process.env.CLERK_SECRET_KEY;
    if (!secretKey) return true;

    try {
      const verified = await verifyToken(token, { secretKey });
      if (verified?.sub) {
        request.user = {
          clerkUserId: verified.sub,
          claims: verified as unknown as Record<string, unknown>,
        };

        const dbUser = await this.usersRepository.findByClerkId(verified.sub);
        if (dbUser && dbUser.status !== "deleted") {
          request.dbUser = dbUser;
        }
      }
    } catch {
      // Ignore token error for optional auth; request proceeds as guest
    }

    return true;
  }
}
