import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { HttpRequest } from "./auth.guard.js";
import { UsersRepository } from "../users/users.repository.js";

export const OWNERSHIP_KEY = "ownership";

export interface OwnershipOptions {
  param?: string;
  allowTeacher?: boolean;
}

export const CheckOwnership = (options?: OwnershipOptions | string) => {
  const opts = typeof options === "string" ? { param: options } : options ?? {};
  return SetMetadata(OWNERSHIP_KEY, opts);
};

@Injectable()
export class OwnershipGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly usersRepository: UsersRepository
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const options = this.reflector.getAllAndOverride<OwnershipOptions>(
      OWNERSHIP_KEY,
      [context.getHandler(), context.getClass()]
    );

    if (!options) {
      return true;
    }

    const request = context.switchToHttp().getRequest<HttpRequest & {
      params?: Record<string, string>;
      query?: Record<string, string>;
      body?: Record<string, unknown>;
    }>();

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

    // Impersonation prevention: client cannot submit a different userId or clerkUserId in body to act on behalf of another user
    if (request.body && typeof request.body === "object") {
      if (
        request.body.userId &&
        request.body.userId !== dbUser._id.toString() &&
        request.body.userId !== request.user.clerkUserId
      ) {
        throw new ForbiddenException("Cannot perform action on behalf of another user");
      }
      if (
        request.body.clerkUserId &&
        request.body.clerkUserId !== request.user.clerkUserId
      ) {
        throw new ForbiddenException("Cannot perform action on behalf of another user");
      }
    }

    // If teacher override is permitted and user is a teacher
    if (options.allowTeacher && dbUser.role === "teacher") {
      return true;
    }

    const paramName = options.param || "userId";
    const targetId =
      request.params?.[paramName] ||
      request.query?.[paramName] ||
      (request.body && typeof request.body === "object" ? (request.body[paramName] as string | undefined) : undefined);

    if (targetId) {
      const isOwner =
        targetId === request.user.clerkUserId ||
        targetId === dbUser._id.toString();

      if (!isOwner) {
        throw new ForbiddenException("Access denied: You do not own this resource");
      }
    }

    return true;
  }
}
