import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { ROLES_KEY } from "./roles.decorator.js";
import type { HttpRequest } from "./auth.guard.js";
import { UsersRepository } from "../users/users.repository.js";

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly usersRepository: UsersRepository
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredRoles = this.reflector.getAllAndOverride<string[]>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()]
    );

    // If no roles specified, permit access
    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<HttpRequest>();
    if (!request.user || !request.user.clerkUserId) {
      throw new UnauthorizedException("Authentication is required");
    }

    let dbUser = request.dbUser;
    if (!dbUser) {
      const user = await this.usersRepository.findByClerkId(request.user.clerkUserId);
      if (!user) {
        throw new ForbiddenException("User profile not found in application database");
      }
      dbUser = user;
      request.dbUser = dbUser;
    }

    if (dbUser.status === "suspended") {
      throw new ForbiddenException({ code: "ACCOUNT_SUSPENDED", message: "Account is temporarily suspended." });
    }
    if (dbUser.status && dbUser.status !== "active") {
      throw new ForbiddenException("Account is deleted or inactive");
    }

    // Role MUST be validated from database record, never client token or request body
    if (!requiredRoles.includes(dbUser.role)) {
      throw new ForbiddenException(
        `Insufficient permissions: required role [${requiredRoles.join(", ")}], but account has role [${dbUser.role}]`
      );
    }

    return true;
  }
}
