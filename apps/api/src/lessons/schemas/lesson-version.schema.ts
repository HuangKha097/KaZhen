import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Schema as MongooseSchema, type HydratedDocument } from "mongoose";
import { LESSON_STATUSES, LESSON_SCOPES, type LessonStatus, type LessonScope } from "./lesson.schema.js";

export type LessonVersionDocument = HydratedDocument<LessonVersion>;

@Schema({ _id: false, strict: "throw" })
export class LessonContent {
  @Prop({ default: "" })
  text?: string;

  @Prop({ default: "" })
  pinyin?: string;

  @Prop({ default: "" })
  translation?: string;

  @Prop({ type: String, default: null })
  audioAssetId?: string | null;
}
export const LessonContentSchema = SchemaFactory.createForClass(LessonContent);

@Schema({ timestamps: true, collection: "lessonversions", strict: "throw", autoIndex: false })
export class LessonVersion {
  @Prop({ required: true, type: MongooseSchema.Types.ObjectId, ref: "Lesson" })
  lessonId!: string;

  @Prop({ required: true, min: 1 })
  version!: number;

  @Prop({ required: true, enum: LESSON_STATUSES, default: "draft" })
  status!: LessonStatus;

  @Prop({ required: true, trim: true, maxlength: 200 })
  title!: string;

  @Prop({ default: "", maxlength: 1000 })
  description!: string;

  @Prop({ required: true, enum: LESSON_SCOPES, default: "public" })
  visibility!: LessonScope;

  @Prop({ type: [String], default: [] })
  allowedClassIds!: string[];

  @Prop({ type: LessonContentSchema, default: () => ({}) })
  content!: LessonContent;

  @Prop({ type: Date, default: null })
  publishedAt?: Date | null;
}

export const LessonVersionSchema = SchemaFactory.createForClass(LessonVersion);
LessonVersionSchema.index({ lessonId: 1, version: 1 }, { unique: true });
LessonVersionSchema.index({ status: 1, lessonId: 1 });
LessonVersionSchema.index({ "content.audioAssetId": 1, status: 1 });
