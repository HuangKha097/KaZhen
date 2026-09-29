import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import {
  ClassMembership,
  ClassMembershipSchema,
} from "../classes/schemas/membership.schema.js";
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
    MongooseModule.forFeature([
      { name: MediaAsset.name, schema: MediaAssetSchema },
      { name: MediaGrant.name, schema: MediaGrantSchema },
      { name: ClassMembership.name, schema: ClassMembershipSchema },
    ]),
  ],
  controllers: [MediaController],
  providers: [MediaService],
  exports: [MediaService],
})
export class MediaModule {}
