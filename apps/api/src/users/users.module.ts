import { Module } from "@nestjs/common";
import { FoundationsModule } from "../database/foundations.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { UsersController } from "./users.controller.js";
import { UsersService } from "./users.service.js";
import { MeController } from "./me.controller.js";

@Module({
  imports: [
    FoundationsModule,
    AuthModule,
  ],
  controllers: [UsersController, MeController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
