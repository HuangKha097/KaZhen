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

  protected verifySessionToken(token: string, secretKey: string) {
    return verifyToken(token, { secretKey });
  }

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
      const verified = await this.verifySessionToken(token, secretKey);
      if (verified?.sub) {
        const dbUser = await this.usersRepository.findByClerkId(verified.sub);
        // A deleted identity may still read public lessons as a guest, but
        // must never carry its old userId into class-content authorization.
        if (dbUser?.status === "deleted" || dbUser?.status === "suspended") return true;

        request.user = {
          clerkUserId: verified.sub,
          claims: verified as unknown as Record<string, unknown>,
        };
        if (dbUser) request.dbUser = dbUser;
      }
    } catch {
      // Ignore token error for optional auth; request proceeds as guest
    }

    return true;
  }
}
