import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { type HydratedDocument } from "mongoose";

export type StreakProtectionDocument = HydratedDocument<StreakProtection>;

@Schema({
  collection: "streakProtections",
  timestamps: false,
})
export class StreakProtection {
  @Prop({ required: true, index: true })
  userId!: string;

  /**
   * Calendar week Monday date in Asia/Ho_Chi_Minh: YYYY-MM-DD.
   * BR-03: "tuần từ thứ Hai đến Chủ nhật... một ngày bảo vệ/tuần"
   */
  @Prop({ required: true, match: /^\d{4}-\d{2}-\d{2}$/ })
  weekStartLocalDate!: string;

  /**
   * Specific missed calendar date protected in Asia/Ho_Chi_Minh: YYYY-MM-DD.
   */
  @Prop({ required: true, match: /^\d{4}-\d{2}-\d{2}$/ })
  protectedDate!: string;

  @Prop({ required: true, default: Date.now })
  createdAt!: Date;
}

export const StreakProtectionSchema = SchemaFactory.createForClass(StreakProtection);

// Unique compound index: (userId, weekStartLocalDate) - enforces 1 protection per week at the database level
StreakProtectionSchema.index({ userId: 1, weekStartLocalDate: 1 }, { unique: true });
