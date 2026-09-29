import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { verifyToken } from "@clerk/backend";

export interface AuthenticatedUser {
  clerkUserId: string;
  claims: Record<string, unknown>;
}

export interface HttpRequest {
  headers: Record<string, string | string[] | undefined>;
  user?: AuthenticatedUser;
}

@Injectable()
export class AuthGuard implements CanActivate {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<HttpRequest>();
    const authHeader = request.headers.authorization;

    if (!authHeader || typeof authHeader !== "string" || !authHeader.startsWith("Bearer ")) {
      throw new UnauthorizedException("Token missing or malformed");
    }

    const token = authHeader.substring(7).trim();
    if (!token) {
      throw new UnauthorizedException("Token empty");
    }

    const secretKey = process.env.CLERK_SECRET_KEY;
    if (!secretKey) {
      throw new UnauthorizedException("Clerk secret key not configured");
    }

    try {
      const verified = await verifyToken(token, {
        secretKey,
      });

      if (!verified.sub) {
        throw new UnauthorizedException("Invalid token: subject missing");
      }

      // Check authorizedParties if azp claim is present in the token
      if (verified.azp) {
        const rawOrigins =
          process.env.ALLOWED_ORIGINS ??
          process.env.FRONTEND_ORIGIN ??
          "http://localhost:3000";
        const allowedParties = rawOrigins
          .split(",")
          .map((o) => o.trim())
          .filter((o) => o.length > 0);

        if (allowedParties.length > 0 && !allowedParties.includes(verified.azp)) {
          throw new UnauthorizedException(
            `Authorized party ${verified.azp} not allowed`
          );
        }
      }

      request.user = {
        clerkUserId: verified.sub,
        claims: verified as unknown as Record<string, unknown>,
      };

      return true;
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Invalid or expired token";
      throw new UnauthorizedException(`Authentication failed: ${message}`);
    }
  }
}
