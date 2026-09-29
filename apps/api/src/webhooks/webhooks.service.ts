import { Injectable, Logger } from "@nestjs/common";
import { InjectConnection, InjectModel } from "@nestjs/mongoose";
import type { Connection, Model } from "mongoose";
import { createHash } from "node:crypto";
import { UsersService } from "../users/users.service.js";
import {
  WebhookReceipt,
  WebhookReceiptDocument,
} from "./schemas/webhook-receipt.schema.js";

export interface ProcessWebhookResult {
  received: boolean;
  duplicate?: boolean;
  processed?: boolean;
  eventId: string;
  eventType: string;
}

@Injectable()
export class WebhooksService {
  private readonly logger = new Logger(WebhooksService.name);

  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(WebhookReceipt.name)
    private readonly receiptModel: Model<WebhookReceiptDocument>,
    private readonly usersService: UsersService
  ) {}

  async processClerkWebhook(
    event: { type: string; data: any },
    deliveryId: string,
    rawBody: string
  ): Promise<ProcessWebhookResult> {
    const eventType = event.type;
    const payloadHash = createHash("sha256").update(rawBody).digest("hex");

    const session = await this.connection.startSession();
    session.startTransaction();

    try {
      // 1. Check idempotency via webhook receipts
      const existingReceipt = await this.receiptModel
        .findOne({ provider: "clerk", eventId: deliveryId })
        .session(session)
        .exec();

      if (existingReceipt) {
        await session.abortTransaction();
        this.logger.log(
          `Duplicate Clerk webhook delivery detected: ${deliveryId}. Skipping.`
        );
        return {
          received: true,
          duplicate: true,
          eventId: deliveryId,
          eventType,
        };
      }

      // 2. Process identity sync based on event type
      const clerkUserId = event.data?.id;
      if (clerkUserId) {
        if (eventType === "user.created" || eventType === "user.updated") {
          const firstName = event.data.first_name ?? "";
          const lastName = event.data.last_name ?? "";
          const displayName =
            `${firstName} ${lastName}`.trim() ||
            event.data.username ||
            event.data.email_addresses?.[0]?.email_address ||
            "";

          await this.usersService.updateFromWebhook(
            clerkUserId,
            { displayName },
            session
          );
        } else if (eventType === "user.deleted") {
          await this.usersService.deleteFromWebhook(clerkUserId, session);
        }
      }

      // 3. Record webhook receipt in the same transaction
      await this.receiptModel.create(
        [
          {
            provider: "clerk",
            eventId: deliveryId,
            payloadHash,
            status: "processed",
          },
        ],
        { session }
      );

      // 4. Commit transaction atomically
      await session.commitTransaction();
      this.logger.log(
        `Clerk webhook processed successfully: ${eventType} (${deliveryId})`
      );

      return {
        received: true,
        processed: true,
        eventId: deliveryId,
        eventType,
      };
    } catch (err) {
      await session.abortTransaction();
      this.logger.error(
        `Failed to process Clerk webhook ${deliveryId}: ${err instanceof Error ? err.message : String(err)}`
      );
      throw err;
    } finally {
      await session.endSession();
    }
  }
}
