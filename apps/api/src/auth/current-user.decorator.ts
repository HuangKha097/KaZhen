import { createParamDecorator, ExecutionContext } from "@nestjs/common";
import type { HttpRequest } from "./auth.guard.js";

export const CurrentUser = createParamDecorator(
  (data: "clerkUserId" | "dbUser" | undefined, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest<HttpRequest>();
    if (data === "clerkUserId") {
      return request.user?.clerkUserId;
    }
    if (data === "dbUser") {
      return request.dbUser;
    }
    return request.user;
  }
);
