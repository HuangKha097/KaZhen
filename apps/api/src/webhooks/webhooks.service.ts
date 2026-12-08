import { Injectable, Logger, Optional, ServiceUnavailableException } from "@nestjs/common";
import { TransactionService } from "../database/transaction.service.js";
import { WebhookReceiptsRepository } from "./webhook-receipts.repository.js";
import { createHash } from "node:crypto";
import { UsersService } from "../users/users.service.js";
import { BillingService } from "../billing/billing.service.js";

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
    private readonly transactions: TransactionService,
    private readonly receipts: WebhookReceiptsRepository,
    private readonly usersService: UsersService,
    @Optional() private readonly billingService?: BillingService,
  ) {}

  async processClerkWebhook(
    event: { type: string; data: any },
    deliveryId: string,
    rawBody: string,
    deliveryTimestamp?: number
  ): Promise<ProcessWebhookResult> {
    const eventType = event.type;
    const payloadHash = createHash("sha256").update(rawBody).digest("hex");

    try {
      const result = await this.transactions.run(async (session) => {
        // 1. Check idempotency via webhook receipts
        const existingReceipt = await this.receipts.find("clerk", deliveryId, session);

        if (existingReceipt) {
          if (existingReceipt.status !== "processed") {
            throw new ServiceUnavailableException("Webhook delivery has not completed processing");
          }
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
        const eventTimestamp =
          event.data?.updated_at ??
          event.data?.created_at ??
          deliveryTimestamp ??
          Date.now();

        if (clerkUserId) {
          if (eventType === "user.created" || eventType === "user.updated") {
            const firstName = event.data.first_name ?? "";
            const lastName = event.data.last_name ?? "";
            const displayName =
              `${firstName} ${lastName}`.trim() ||
              event.data.username ||
              "";

            await this.usersService.updateFromWebhook(
              clerkUserId,
              { displayName },
              session,
              eventTimestamp
            );
          } else if (eventType === "user.deleted") {
            await this.usersService.deleteFromWebhook(
              clerkUserId,
              session,
              eventTimestamp
            );
            // Release active phone binding on account deletion while keeping promotion_redemptions intact.
            if (this.billingService) {
              await this.billingService.releasePhoneBindingOnAccountDeletion(clerkUserId, session);
            }
          }
        }

        // 3. Record webhook receipt in the same transaction
        await this.receipts.create(
          {
            provider: "clerk",
            eventId: deliveryId,
            payloadHash,
            status: "processed",
          },
          session
        );

        return {
          received: true,
          processed: true,
          eventId: deliveryId,
          eventType,
        };
      });
      this.logger.log(`Clerk webhook transaction committed: ${eventType} (${deliveryId})`);
      return result;
    } catch (err: any) {
      // E11000 may also come from users.clerkUserId. Only acknowledge a delivery
      // once its receipt is durably present; otherwise Clerk must retry it.
      if (err?.code === 11000) {
        const receipt = await this.receipts.find("clerk", deliveryId);
        if (receipt?.status === "processed") {
          this.logger.log(
            `Duplicate Clerk webhook delivery caught via unique index race condition: ${deliveryId}`
          );
          return {
            received: true,
            duplicate: true,
            eventId: deliveryId,
            eventType,
          };
        }
      }
      this.logger.error(
        `Failed to process Clerk webhook ${deliveryId}: ${err instanceof Error ? err.message : String(err)}`
      );
      throw err;
    }
  }
}
