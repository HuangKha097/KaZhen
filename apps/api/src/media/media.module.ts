import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { FoundationsModule } from "../database/foundations.module.js";
import { AuthModule } from "../auth/auth.module.js";
import { ClassesModule } from "../classes/classes.module.js";
import { MediaController } from "./media.controller.js";
import { MediaService } from "./media.service.js";
import {
  MediaAsset,
  MediaAssetSchema,
} from "./schemas/media-asset.schema.js";
import {
  MediaGrant,
  MediaGrantSchema,
} from "./schemas/media-grant.schema.js";

@Module({
  imports: [
    FoundationsModule,
    AuthModule,
    ClassesModule,
    MongooseModule.forFeature([
      { name: MediaAsset.name, schema: MediaAssetSchema },
      { name: MediaGrant.name, schema: MediaGrantSchema },
    ]),
  ],
  controllers: [MediaController],
  providers: [MediaService],
  exports: [MediaService],
})
export class MediaModule {}
