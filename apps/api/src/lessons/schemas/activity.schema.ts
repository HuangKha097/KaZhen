import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Schema as MongooseSchema, type HydratedDocument } from "mongoose";
import { PDF_REVIEW_MAX_BYTES, PDF_REVIEW_MAX_READING_CHARS } from "../../pdf-review/pdf-review-document.js";
import type { PdfSource } from "../../pdf-review/pdf-review-sources.js";

export type ActivityDocument = HydratedDocument<Activity>;

export const ACTIVITY_TYPES = ["quiz", "matching", "sentence_order", "dictation", "flashcard"] as const;
export type ActivityType = typeof ACTIVITY_TYPES[number];

@Schema({ _id: false, strict: "throw" })
export class ActivityUnit {
  @Prop({ type: String, maxlength: 300 })
  knowledgeId?: string;

  @Prop({ required: true })
  id!: string;

  @Prop({ required: true, trim: true })
  prompt!: string;

  @Prop({ default: "" })
  pinyin?: string;

  @Prop({ default: "" })
  translation?: string;

  @Prop({ type: String, default: null })
  audioAssetId?: string | null;

  @Prop({ type: String })
  pdfImageId?: string;

  @Prop({ type: [String], default: [] })
  options?: string[];

  @Prop({ required: true, trim: true })
  correctAnswer!: string;

  @Prop({ default: "" })
  explanation?: string;

  @Prop({ type: Boolean, default: false })
  requiresAudio?: boolean;
}
export const ActivityUnitSchema = SchemaFactory.createForClass(ActivityUnit);

const pdfSourceSchema = new MongooseSchema({
  publicId: { type: String, required: true }, name: { type: String, required: true },
  storage: { type: String, enum: ["gridfs"] }, bytes: { type: Number, min: 1, max: PDF_REVIEW_MAX_BYTES },
  sha256: { type: String, match: /^[a-f0-9]{64}$/u },
}, { _id: false, strict: "throw" });

@Schema({ timestamps: true, collection: "activities", strict: "throw", autoIndex: false })
export class Activity {
  @Prop({ required: true, type: MongooseSchema.Types.ObjectId, ref: "LessonVersion" })
  lessonVersionId!: string;

  @Prop({ required: true, enum: ACTIVITY_TYPES })
  type!: ActivityType;

  @Prop({ type: String, maxlength: PDF_REVIEW_MAX_READING_CHARS })
  readingText?: string;

  @Prop({ type: [pdfSourceSchema], default: undefined })
  pdfSources?: PdfSource[];

  @Prop({ required: true, trim: true, maxlength: 200 })
  title!: string;

  @Prop({ default: "", maxlength: 1000 })
  instructions!: string;

  @Prop({ required: true, default: 0 })
  order!: number;

  @Prop({ type: [ActivityUnitSchema], default: [] })
  units!: ActivityUnit[];
}

export const ActivitySchema = SchemaFactory.createForClass(Activity);
ActivitySchema.index({ lessonVersionId: 1 });
ActivitySchema.index({ "units.knowledgeId": 1 });
