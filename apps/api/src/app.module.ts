import { Controller, Get, Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { AuthModule } from "./auth/auth.module.js";
import { MediaModule } from "./media/media.module.js";
import { SpikeModule } from "./spike/spike.module.js";
import { UsersModule } from "./users/users.module.js";
import { WebhooksModule } from "./webhooks/webhooks.module.js";

@Controller("health")
class HealthController {
  @Get()
  health() {
    return { status: "ok", service: "api" };
  }
}

@Module({
  imports: [
    MongooseModule.forRoot(
      process.env.MONGODB_URI ?? "mongodb://localhost:27017/kazhen_dev",
      {
        dbName: process.env.MONGODB_DB_NAME || "kazhen_dev",
      }
    ),
    AuthModule,
    UsersModule,
    WebhooksModule,
    MediaModule,
    SpikeModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
