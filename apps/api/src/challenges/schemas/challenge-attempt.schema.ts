import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Schema as MongooseSchema, type HydratedDocument } from "mongoose";

export type ChallengeAttemptDocument = HydratedDocument<ChallengeAttempt>;

export const ATTEMPT_STATUSES = ["in_progress", "submitted", "expired"] as const;
export type AttemptStatus = typeof ATTEMPT_STATUSES[number];

@Schema({ _id: false, strict: "throw" })
export class AttemptAnswer {
  @Prop({ required: true })
  questionId!: string;

  @Prop({ required: true, type: Number })
  selectedIndex!: number;

  @Prop({ required: true, type: Date, default: Date.now })
  updatedAt!: Date;
}
export const AttemptAnswerSchema = SchemaFactory.createForClass(AttemptAnswer);

@Schema({
  timestamps: true,
  collection: "challengeattempts",
  strict: "throw",
  autoIndex: false,
})
export class ChallengeAttempt {
  @Prop({ required: true, type: MongooseSchema.Types.ObjectId, ref: "WeeklyChallenge" })
  challengeId!: string;

  @Prop({ required: true, type: MongooseSchema.Types.ObjectId, ref: "LearningClass" })
  classId!: string;

  @Prop({ required: true, type: String })
  userId!: string;

  @Prop({ required: true, enum: ATTEMPT_STATUSES, default: "in_progress" })
  status!: AttemptStatus;

  @Prop({ required: true, type: Date })
  startedAt!: Date;

  @Prop({ type: Date, default: null })
  submittedAt?: Date | null;

  @Prop({ type: Number, default: null })
  durationSeconds?: number | null;

  @Prop({ type: [AttemptAnswerSchema], default: [] })
  answers!: AttemptAnswer[];

  @Prop({ required: true, type: Number, default: 1 })
  revision!: number;

  @Prop({ type: Number, default: null })
  score?: number | null;

  @Prop({ type: Number, default: null })
  correctCount?: number | null;

  @Prop({ type: Number, default: null })
  totalQuestions?: number | null;

  @Prop({ type: String, default: null })
  operationKey?: string | null;

  @Prop({ type: String, default: null })
  clientFingerprint?: string | null;
}

export const ChallengeAttemptSchema = SchemaFactory.createForClass(ChallengeAttempt);

// Compound Unique Index: 1 attempt per student per challenge (BR-07)
ChallengeAttemptSchema.index({ challengeId: 1, userId: 1 }, { unique: true });

// Leaderboard Index: After deadline ranking
ChallengeAttemptSchema.index({ challengeId: 1, status: 1, score: -1, durationSeconds: 1 });

// History Index: Lookup by class, user, status
ChallengeAttemptSchema.index({ classId: 1, userId: 1, status: 1 });
