import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { type HydratedDocument } from "mongoose";

export type DailyActivityDocument = HydratedDocument<DailyActivity>;

@Schema({
  collection: "dailyActivities",
  timestamps: false,
})
export class DailyActivity {
  @Prop({ required: true, index: true })
  userId!: string;

  /**
   * Calendar date string in Asia/Ho_Chi_Minh timezone: YYYY-MM-DD.
   * BR-03: "Ngày theo Asia/Ho_Chi_Minh, đổi lúc 00:00"
   */
  @Prop({ required: true, match: /^\d{4}-\d{2}-\d{2}$/ })
  localDate!: string;

  @Prop({ required: true, default: Date.now })
  firstCompletedAt!: Date;
}

export const DailyActivitySchema = SchemaFactory.createForClass(DailyActivity);

// Unique compound index: (userId, localDate) - BR-03: multiple activities on same day do not duplicate
DailyActivitySchema.index({ userId: 1, localDate: 1 }, { unique: true });
