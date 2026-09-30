import { Module } from "@nestjs/common";
import { FoundationsModule } from "../database/foundations.module.js";
import { AuthGuard } from "./auth.guard.js";
import { RolesGuard } from "./roles.guard.js";
import { OwnershipGuard } from "./ownership.guard.js";
import { OptionalAuthGuard } from "./optional-auth.guard.js";

@Module({
  imports: [FoundationsModule],
  providers: [AuthGuard, RolesGuard, OwnershipGuard, OptionalAuthGuard],
  exports: [AuthGuard, RolesGuard, OwnershipGuard, OptionalAuthGuard],
})
export class AuthModule {}
