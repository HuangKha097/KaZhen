import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import type { HydratedDocument } from "mongoose";

export type LearningClassDocument = HydratedDocument<LearningClass>;

@Schema({ timestamps: true, collection: "classes", strict: "throw", autoIndex: false })
export class LearningClass {
  @Prop({ required: true })
  teacherId!: string;

  @Prop({ required: true, unique: true })
  code!: string;

  @Prop({ required: true })
  name!: string;

  // Lifecycle enum/default belongs to P2-01, not a new product rule in P1-02.
  @Prop({ required: true })
  status!: string;

  // Serializes concurrent membership capacity checks inside transactions.
  @Prop({ type: Number, default: 0 })
  memberFence?: number;
}

export const LearningClassSchema = SchemaFactory.createForClass(LearningClass);
