import { Global, Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { AuthModule } from "../auth/auth.module.js";
import { FoundationsModule } from "../database/foundations.module.js";
import { NotificationController } from "./notification.controller.js";
import { NotificationRecipientSchema, NotificationSchema } from "./notification.schemas.js";
import { NotificationService } from "./notification.service.js";

@Global()
@Module({
  imports: [AuthModule, FoundationsModule, MongooseModule.forFeature([
    { name: "Notification", schema: NotificationSchema },
    { name: "NotificationRecipient", schema: NotificationRecipientSchema },
  ])],
  controllers: [NotificationController],
  providers: [NotificationService],
  exports: [NotificationService],
})
export class NotificationModule {}
