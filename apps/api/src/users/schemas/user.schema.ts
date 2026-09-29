import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { HydratedDocument } from "mongoose";

export type UserDocument = HydratedDocument<User>;

@Schema({ timestamps: true })
export class User {
  @Prop({ required: true, unique: true, index: true })
  clerkUserId!: string;

  @Prop({ required: true, enum: ["student", "teacher"], default: "student" })
  role!: string;

  @Prop({ default: "vi" })
  locale!: string;

  @Prop({ default: "" })
  displayName!: string;

  @Prop({ default: "active", enum: ["active", "deleted"] })
  status!: string;
}

export const UserSchema = SchemaFactory.createForClass(User);
