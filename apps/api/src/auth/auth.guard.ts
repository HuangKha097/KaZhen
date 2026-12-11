import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { verifyToken } from "@clerk/backend";
import type { UserDocument } from "../users/schemas/user.schema.js";
import { UsersRepository } from "../users/users.repository.js";

export interface AuthenticatedUser {
  clerkUserId: string;
  claims: Record<string, unknown>;
}

export interface HttpRequest {
  headers: Record<string, string | string[] | undefined>;
  user?: AuthenticatedUser;
  requestId?: string;
  dbUser?: UserDocument;
  ip?: string;
  url?: string;
  originalUrl?: string;
}

let missingAzpObserver: ((req: HttpRequest, clerkUserId: string) => void) | null = null;
export function setMissingAzpObserver(observer: ((req: HttpRequest, clerkUserId: string) => void) | null) {
  missingAzpObserver = observer;
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly usersRepository: UsersRepository) {}

  protected verifySessionToken(token: string, secretKey: string) {
    return verifyToken(token, { secretKey });
  }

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
      const verified = await this.verifySessionToken(token, secretKey);

      if (!verified.sub) {
        throw new UnauthorizedException("Invalid token: subject missing");
      }

      // Check authorizedParties if azp claim is present in the token (or require it when AUTH_REQUIRE_AZP=true)
      const requireAzp = process.env.AUTH_REQUIRE_AZP === "true";
      if (!verified.azp) {
        if (requireAzp) {
          throw new UnauthorizedException("Invalid token: authorized party (azp) missing");
        }
        try {
          missingAzpObserver?.(request, verified.sub);
        } catch {
          // Signal observer must never disrupt valid authentication
        }
      } else {
        const rawParties =
          (process.env.AUTHORIZED_PARTIES && process.env.AUTHORIZED_PARTIES.trim()) ||
          (process.env.ALLOWED_ORIGINS && process.env.ALLOWED_ORIGINS.trim()) ||
          (process.env.FRONTEND_ORIGIN && process.env.FRONTEND_ORIGIN.trim()) ||
          "http://localhost:3000";
        const allowedParties = rawParties
          .split(",")
          .map((o) => o.trim().replace(/\/+$/, ""))
          .filter((o) => o.length > 0);

        // Disallow wildcard patterns in authorized parties per plan §7.3
        for (const party of allowedParties) {
          if (party.includes("*")) {
            throw new UnauthorizedException("Wildcard authorized parties not permitted");
          }
        }

        const normalizedAzp = (typeof verified.azp === "string" ? verified.azp : "").trim().replace(/\/+$/, "");
        if (allowedParties.length > 0 && !allowedParties.includes(normalizedAzp)) {
          throw new UnauthorizedException(
            `Authorized party ${verified.azp} not allowed`
          );
        }
      }

      request.user = {
        clerkUserId: verified.sub,
        claims: verified as unknown as Record<string, unknown>,
      };
    } catch (err: unknown) {
      if (err instanceof UnauthorizedException) {
        throw err;
      }
      const message =
        err instanceof Error ? err.message : "Invalid or expired token";
      throw new UnauthorizedException(`Authentication failed: ${message}`);
    }

    // A valid, previously issued Clerk token must not outlive a local deletion.
    // Missing profiles remain valid so the first request can bootstrap one.
    const dbUser = await this.usersRepository.findByClerkId(request.user!.clerkUserId);
    const url = String(request.originalUrl ?? request.url ?? "");
    const isAdminRoute = /^\/(?:api\/v1\/)?admin(?:\/|\?|$)/.test(url);
    if (dbUser?.status === "deleted") {
      if (!isAdminRoute) throw new ForbiddenException("Account is deleted or inactive");
    } else if (dbUser?.status === "suspended") {
      if (!isAdminRoute) {
        throw new ForbiddenException({
          code: "ACCOUNT_SUSPENDED",
          message: "Account is temporarily suspended.",
        });
      }
    }
    if (dbUser) request.dbUser = dbUser;
    return true;
  }
}
