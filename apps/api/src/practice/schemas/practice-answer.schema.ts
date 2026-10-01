import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Schema as MongooseSchema, type HydratedDocument } from "mongoose";

export type PracticeAnswerDocument = HydratedDocument<PracticeAnswer>;

@Schema({ timestamps: true, collection: "practiceanswers", strict: "throw", autoIndex: false })
export class PracticeAnswer {
  @Prop({ required: true, type: MongooseSchema.Types.ObjectId, ref: "PracticeAttempt" })
  attemptId!: string;

  @Prop({ required: true, trim: true })
  unitId!: string;

  @Prop({ required: true, trim: true })
  firstAnswer!: string;

  @Prop({ type: Boolean, default: null })
  isCorrect?: boolean | null;

  @Prop({ required: true, default: () => new Date() })
  acceptedAt!: Date;

  @Prop({ required: true, trim: true, minlength: 1, maxlength: 128 })
  operationKey!: string;

  @Prop({ required: true, trim: true })
  requestFingerprint!: string;
}

export const PracticeAnswerSchema = SchemaFactory.createForClass(PracticeAnswer);
PracticeAnswerSchema.index({ attemptId: 1, unitId: 1 }, { unique: true });
PracticeAnswerSchema.index({ attemptId: 1, operationKey: 1 }, { unique: true });
PracticeAnswerSchema.index({ attemptId: 1 });
