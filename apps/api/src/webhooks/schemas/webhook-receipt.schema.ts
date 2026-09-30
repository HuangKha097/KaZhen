import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { HydratedDocument } from "mongoose";

export type WebhookReceiptDocument = HydratedDocument<WebhookReceipt>;

@Schema({ timestamps: true, collection: "webhookreceipts", strict: "throw", autoIndex: false })
export class WebhookReceipt {
  @Prop({ required: true })
  provider!: string;

  @Prop({ required: true })
  eventId!: string;

  @Prop({ required: true })
  payloadHash!: string;

  @Prop({ required: true, enum: ["received", "processed", "failed"], default: "received" })
  status!: string;
}

export const WebhookReceiptSchema = SchemaFactory.createForClass(WebhookReceipt);
WebhookReceiptSchema.index({ provider: 1, eventId: 1 }, { unique: true });
