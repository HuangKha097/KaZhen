import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { HydratedDocument } from "mongoose";

export type UserDocument = HydratedDocument<User>;

@Schema({ timestamps: true, collection: "users", strict: "throw", autoIndex: false })
export class User {
  @Prop({ required: true, unique: true, index: true })
  clerkUserId!: string;

  @Prop({ required: true, enum: ["student", "teacher"], default: "student" })
  role!: string;

  @Prop({ default: "vi", enum: ["vi", "en"] })
  locale!: string;

  @Prop({ default: "" })
  displayName!: string;

  @Prop({ type: String, default: null })
  phoneNumber?: string | null;

  @Prop({ default: "active", enum: ["active", "suspended", "deleted"] })
  status!: string;

  @Prop({ default: 1, min: 1 })
  revision!: number;

  @Prop({ default: 0 })
  lastEventTimestamp!: number;

  // Serializes concurrent class creation transactions for Teacher Free quota enforcement.
  @Prop({ type: Number, default: 0 })
  classQuotaFence?: number;
}

export const UserSchema = SchemaFactory.createForClass(User);
