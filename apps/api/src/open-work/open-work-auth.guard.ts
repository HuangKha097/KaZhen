import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { AuthGuard, type HttpRequest } from "../auth/auth.guard.js";
import { UsersRepository } from "../users/users.repository.js";

@Injectable()
export class OpenWorkAuthGuard extends AuthGuard implements CanActivate {
  constructor(usersRepository: UsersRepository) {
    super(usersRepository);
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<HttpRequest & { url?: string }>();
    const path = request.url || "";

    // For stream endpoint: allow requests that carry a grantTicket query parameter
    // so the media gateway can validate the time-bound opaque playback grant.
    if (path.includes("/open-submission-assets/") && path.includes("/stream")) {
      const authHeader = request.headers.authorization;
      if (!authHeader || typeof authHeader !== "string" || !authHeader.startsWith("Bearer ")) {
        const url = new URL(path, "http://localhost");
        const grantTicket = url.searchParams.get("grantTicket");
        if (grantTicket) {
          return true;
        }
        // No auth header and no grant ticket -> standard 401 unauthenticated
        throw new UnauthorizedException("Token missing or malformed");
      }
    }

    return super.canActivate(context);
  }
}
