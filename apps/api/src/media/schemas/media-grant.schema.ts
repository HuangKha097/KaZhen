import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { HydratedDocument } from "mongoose";

export type MediaGrantDocument = HydratedDocument<MediaGrant>;

@Schema({ timestamps: true, collection: "mediagrants", autoIndex: false })
export class MediaGrant {
  @Prop({ required: true, unique: true, index: true })
  grantTicket!: string;

  @Prop({ required: true, index: true })
  assetId!: string;

  @Prop({ required: true, index: true })
  userId!: string;

  @Prop({ required: true })
  expiresAt!: Date;
}

export const MediaGrantSchema = SchemaFactory.createForClass(MediaGrant);
MediaGrantSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
