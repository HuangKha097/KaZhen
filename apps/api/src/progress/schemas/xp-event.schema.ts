import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Schema as MongooseSchema, type HydratedDocument } from "mongoose";

export type XpEventDocument = HydratedDocument<XpEvent>;

export const XP_EVENT_TYPES = ["practice_completion", "challenge_completion"] as const;
export type XpEventType = typeof XP_EVENT_TYPES[number];

@Schema({
  collection: "xpEvents",
  timestamps: false,
})
export class XpEvent {
  @Prop({ required: true, index: true })
  userId!: string;

  @Prop({ required: true, type: MongooseSchema.Types.ObjectId, index: true })
  attemptId!: string;

  /**
   * Event type discriminator.
   * V1 default: "practice_completion"
   */
  @Prop({ required: true, enum: XP_EVENT_TYPES, default: "practice_completion" })
  eventType!: XpEventType;

  /**
   * BR-02: "Mỗi lượt luyện hoàn thành nhận 10 XP"
   */
  @Prop({ required: true, default: 10 })
  amount!: number;

  @Prop({ required: true, default: Date.now })
  createdAt!: Date;
}

export const XpEventSchema = SchemaFactory.createForClass(XpEvent);

// Unique compound index: (userId, attemptId, eventType)
// plan.md: "unique (userId, attemptId, eventType); mỗi lượt hoàn thành thật nhận 10 XP, không giới hạn lượt mới."
// Enforces that a single attempt cannot receive multiple XP rewards of the same event type.
XpEventSchema.index({ userId: 1, attemptId: 1, eventType: 1 }, { unique: true });
XpEventSchema.index({ userId: 1, createdAt: -1 });
