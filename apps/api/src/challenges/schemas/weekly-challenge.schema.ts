import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Schema as MongooseSchema, type HydratedDocument } from "mongoose";

export type WeeklyChallengeDocument = HydratedDocument<WeeklyChallenge>;

export const CHALLENGE_STATUSES = ["draft", "published", "closed"] as const;
export type ChallengeStatus = typeof CHALLENGE_STATUSES[number];

@Schema({ _id: false, strict: "throw" })
export class ChallengeQuestion {
  @Prop({ required: true })
  questionId!: string;

  @Prop({ required: true, trim: true, maxlength: 500 })
  prompt!: string;

  @Prop({ type: String, default: null })
  audioAssetId?: string | null;

  @Prop({ type: [String], required: true })
  options!: string[];

  @Prop({ required: true, type: Number })
  correctIndex!: number;

  @Prop({ required: true, trim: true, maxlength: 2000 })
  explanation!: string;
}
export const ChallengeQuestionSchema = SchemaFactory.createForClass(ChallengeQuestion);

@Schema({
  timestamps: true,
  collection: "weeklychallenges",
  strict: "throw",
  autoIndex: false,
})
export class WeeklyChallenge {
  @Prop({ required: true, type: MongooseSchema.Types.ObjectId, ref: "LearningClass" })
  classId!: string;

  @Prop({ required: true, type: Number, min: 1, max: 53 })
  weekNumber!: number;

  @Prop({ required: true, type: Number })
  year!: number;

  @Prop({ required: true, trim: true, minlength: 1, maxlength: 100 })
  title!: string;

  @Prop({ required: true, enum: CHALLENGE_STATUSES, default: "draft" })
  status!: ChallengeStatus;

  @Prop({ required: true, type: Date })
  startAt!: Date;

  @Prop({ required: true, type: Date })
  deadline!: Date;

  @Prop({ type: [ChallengeQuestionSchema], default: [] })
  questions!: ChallengeQuestion[];

  @Prop({ required: true, type: Number, default: 1 })
  version!: number;

  @Prop({ required: true, type: Boolean, default: false })
  isLocked!: boolean;

  @Prop({ type: Date, default: null })
  firstAttemptAt?: Date | null;

  @Prop({ required: true, type: String })
  createdBy!: string;
}

export const WeeklyChallengeSchema = SchemaFactory.createForClass(WeeklyChallenge);

// Compound Unique Index: Ensure 1 challenge per class per Vietnam calendar week (BR-07)
WeeklyChallengeSchema.index({ classId: 1, weekNumber: 1, year: 1 }, { unique: true });

// Query Index: Lookup by class, status and schedule
WeeklyChallengeSchema.index({ classId: 1, status: 1, startAt: 1, deadline: 1 });
