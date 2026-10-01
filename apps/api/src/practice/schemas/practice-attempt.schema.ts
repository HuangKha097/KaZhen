import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Schema as MongooseSchema, type HydratedDocument } from "mongoose";

export type PracticeAttemptDocument = HydratedDocument<PracticeAttempt>;

export const ATTEMPT_STATUSES = ["in_progress", "completed", "abandoned"] as const;
export type AttemptStatus = typeof ATTEMPT_STATUSES[number];

@Schema({ timestamps: true, collection: "practiceattempts", strict: "throw", autoIndex: false })
export class PracticeAttempt {
  @Prop({ required: true, trim: true })
  userId!: string;

  @Prop({ required: true, type: MongooseSchema.Types.ObjectId, ref: "Activity" })
  activityId!: string;

  @Prop({ required: true, type: MongooseSchema.Types.ObjectId, ref: "Lesson" })
  lessonId!: string;

  @Prop({ required: true, type: MongooseSchema.Types.ObjectId, ref: "LessonVersion" })
  lessonVersionId!: string;

  @Prop({ required: true, min: 1 })
  version!: number;

  @Prop({ required: true, trim: true, minlength: 1, maxlength: 128 })
  creationKey!: string;

  @Prop({ required: true, trim: true })
  requestFingerprint!: string;

  @Prop({ required: true, enum: ATTEMPT_STATUSES, default: "in_progress" })
  status!: AttemptStatus;

  @Prop({ type: Number, default: null })
  score?: number | null;

  @Prop({ type: Date, default: null })
  completedAt?: Date | null;

  @Prop({ type: String, default: null, trim: true })
  completionOperationKey?: string | null;

  @Prop({ type: String, default: null, trim: true })
  completionFingerprint?: string | null;
}

export const PracticeAttemptSchema = SchemaFactory.createForClass(PracticeAttempt);
PracticeAttemptSchema.index({ userId: 1, creationKey: 1 }, { unique: true });
PracticeAttemptSchema.index({ userId: 1, createdAt: -1, _id: -1 });
PracticeAttemptSchema.index({ activityId: 1, userId: 1 });
PracticeAttemptSchema.index(
  { userId: 1, completionOperationKey: 1 },
  { unique: true, partialFilterExpression: { completionOperationKey: { $type: "string" } } }
);
