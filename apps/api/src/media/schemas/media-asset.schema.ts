import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { HydratedDocument } from "mongoose";

export type MediaAssetDocument = HydratedDocument<MediaAsset>;

@Schema({ timestamps: true })
export class MediaAsset {
  @Prop({ required: true, unique: true, index: true })
  assetId!: string;

  @Prop({ required: true })
  publicId!: string;

  @Prop({ index: true })
  classId?: string;

  @Prop({ required: true, index: true })
  ownerId!: string;

  @Prop({ required: true, enum: ["mp3", "wav", "m4a"] })
  format!: string;

  @Prop({ required: true })
  duration!: number; // Duration in seconds

  @Prop({ required: true })
  bytes!: number; // Size in bytes

  @Prop({ required: true, enum: ["public", "class"], default: "class" })
  scope!: string;

  @Prop({ required: true, enum: ["ready", "pending", "failed"], default: "ready" })
  status!: string;

  @Prop({ required: true })
  authenticatedMp3PublicId!: string;

  @Prop({ index: true })
  lessonVersionId?: string;
}

export const MediaAssetSchema = SchemaFactory.createForClass(MediaAsset);
MediaAssetSchema.index({ classId: 1, scope: 1 });
MediaAssetSchema.index({ ownerId: 1, status: 1 });
