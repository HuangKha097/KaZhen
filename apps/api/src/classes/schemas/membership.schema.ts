import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { HydratedDocument } from "mongoose";

export type ClassMembershipDocument = HydratedDocument<ClassMembership>;

@Schema({ timestamps: true })
export class ClassMembership {
  @Prop({ required: true, index: true })
  classId!: string;

  @Prop({ required: true, index: true })
  userId!: string;

  @Prop({
    required: true,
    enum: ["pending", "approved", "revoked"],
    default: "pending",
  })
  status!: string;
}

export const ClassMembershipSchema = SchemaFactory.createForClass(ClassMembership);
ClassMembershipSchema.index({ classId: 1, userId: 1 }, { unique: true });
