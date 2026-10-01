import { Module } from "@nestjs/common";
import { FoundationsModule } from "../database/foundations.module.js";
import { MailController } from "./mail.controller.js";
import { MailService } from "./mail.service.js";

@Module({
  imports: [FoundationsModule],
  controllers: [MailController],
  providers: [MailService],
  exports: [MailService],
})
export class MailModule {}
