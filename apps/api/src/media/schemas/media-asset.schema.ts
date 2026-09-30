import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { HydratedDocument } from "mongoose";

export type MediaAssetDocument = HydratedDocument<MediaAsset>;

@Schema({ timestamps: true, collection: "mediaassets", strict: "throw", autoIndex: false })
export class MediaAsset {
  @Prop({ required: true, unique: true })
  assetId!: string;

  @Prop({ required: true, unique: true })
  publicId!: string;

  @Prop({ type: String, default: null })
  classId?: string | null;

  @Prop({ required: true })
  ownerId!: string;

  @Prop({ type: String, default: null })
  format?: string | null;

  @Prop({ type: Number, default: null })
  duration?: number | null;

  @Prop({ type: Number, default: null })
  bytes?: number | null;

  @Prop({ required: true, enum: ["public", "class"] })
  scope!: "public" | "class";

  @Prop({ required: true, enum: ["ready", "pending", "failed", "deleting"], default: "pending" })
  status!: "ready" | "pending" | "failed" | "deleting";

  @Prop({ required: true })
  issuedAt!: Date;

  @Prop({ required: true })
  uploadExpiresAt!: Date;
}

export const MediaAssetSchema = SchemaFactory.createForClass(MediaAsset);
MediaAssetSchema.index({ ownerId: 1, status: 1 });
MediaAssetSchema.index({ status: 1, createdAt: 1 });
