import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { HydratedDocument } from "mongoose";

export type ClassMembershipDocument = HydratedDocument<ClassMembership>;

export const MEMBERSHIP_STATUSES = ["pending", "approved", "rejected", "left", "revoked"];

@Schema({ _id: false, strict: "throw" })
export class MembershipHistory {
  @Prop({ required: true, enum: MEMBERSHIP_STATUSES })
  status!: string;

  @Prop({ required: true })
  changedAt!: Date;

  @Prop({ required: true })
  changedBy!: string;
}
const MembershipHistorySchema = SchemaFactory.createForClass(MembershipHistory);

// Preserve the physical collection and string IDs used in P0; no implicit migration.
@Schema({ timestamps: true, collection: "classmemberships", strict: "throw", autoIndex: false })
export class ClassMembership {
  @Prop({ required: true, index: true })
  classId!: string;

  @Prop({ required: true, index: true })
  userId!: string;

  @Prop({
    required: true,
    enum: MEMBERSHIP_STATUSES,
    default: "pending",
  })
  status!: string;

  @Prop({ type: [MembershipHistorySchema], default: [] })
  statusHistory!: MembershipHistory[];

  // A submit transaction writes this field to serialize with status changes.
  @Prop({ type: Number, default: 0 })
  submitFence!: number;
}

export const ClassMembershipSchema = SchemaFactory.createForClass(ClassMembership);
ClassMembershipSchema.index({ classId: 1, userId: 1 }, { unique: true });
ClassMembershipSchema.index({ classId: 1, status: 1 });
