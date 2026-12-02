import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import type { HydratedDocument } from "mongoose";

export type LessonDocument = HydratedDocument<Lesson>;

export const LESSON_STATUSES = ["draft", "published", "archived"] as const;
export type LessonStatus = typeof LESSON_STATUSES[number];

export const LESSON_SCOPES = ["public", "class"] as const;
export type LessonScope = typeof LESSON_SCOPES[number];

@Schema({ timestamps: true, collection: "lessons", strict: "throw", autoIndex: false })
export class Lesson {
  @Prop({ required: true })
  teacherId!: string;

  @Prop({ required: true, trim: true, maxlength: 200 })
  title!: string;

  @Prop({ required: true, trim: true, lowercase: true, maxlength: 200 })
  slug!: string;

  @Prop({ default: "", maxlength: 1000 })
  description!: string;

  @Prop({ required: true, enum: LESSON_SCOPES, default: "public" })
  scope!: LessonScope;

  @Prop({ type: String, default: null })
  classId?: string | null;

  @Prop({ required: true, enum: LESSON_STATUSES, default: "draft" })
  status!: LessonStatus;

  @Prop({ required: true, default: 1, min: 1 })
  currentVersion!: number;

  @Prop({ type: Number, default: null })
  publishedVersion?: number | null;

  @Prop({ type: Date, default: null })
  opensAt?: Date | null;

  @Prop({ type: Date, default: null })
  closesAt?: Date | null;

  @Prop({ type: Number, min: 0, max: 100, default: null })
  passScore?: number | null;
}

export function acceptsNewPractice(lesson: Pick<Lesson, "opensAt" | "closesAt">, now = Date.now()) {
  return (!lesson.opensAt || +lesson.opensAt <= now) && (!lesson.closesAt || +lesson.closesAt > now);
}

export const LessonSchema = SchemaFactory.createForClass(Lesson);
LessonSchema.index({ teacherId: 1, status: 1 });
LessonSchema.index({ scope: 1, classId: 1, status: 1 });
