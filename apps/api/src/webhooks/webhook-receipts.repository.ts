import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import type { ClientSession, Model } from "mongoose";
import { WebhookReceipt, WebhookReceiptDocument } from "./schemas/webhook-receipt.schema.js";

@Injectable()
export class WebhookReceiptsRepository {
  constructor(@InjectModel(WebhookReceipt.name) private readonly model: Model<WebhookReceiptDocument>) {}
  find(provider: string, eventId: string, session?: ClientSession) {
    return this.model.findOne({ provider, eventId }).session(session ?? null).exec();
  }
  async create(data: Pick<WebhookReceipt, "provider" | "eventId" | "payloadHash" | "status">, session?: ClientSession) {
    return (await this.model.create([data], { session }))[0];
  }
}
