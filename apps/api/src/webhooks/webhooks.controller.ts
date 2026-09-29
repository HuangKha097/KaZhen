import {
  BadRequestException,
  Controller,
  Headers,
  Post,
  Req,
} from "@nestjs/common";
import { verifyWebhook } from "@clerk/backend/webhooks";
import { WebhooksService } from "./webhooks.service.js";

export interface WebhookHttpRequest {
  rawBody?: Buffer;
  body?: any;
}

@Controller("webhooks")
export class WebhooksController {
  constructor(private readonly webhooksService: WebhooksService) {}

  @Post("clerk")
  async handleClerkWebhook(
    @Req() req: WebhookHttpRequest,
    @Headers() headers: Record<string, string | string[] | undefined>
  ) {
    const signingSecret = process.env.CLERK_WEBHOOK_SIGNING_SECRET;
    if (!signingSecret) {
      throw new BadRequestException("Webhook signing secret not configured");
    }

    const rawBodyBuffer = req.rawBody;
    const rawBodyStr = Buffer.isBuffer(rawBodyBuffer)
      ? rawBodyBuffer.toString("utf-8")
      : typeof req.body === "string"
      ? req.body
      : JSON.stringify(req.body);

    const requestAdapter = {
      headers: {
        get: (name: string): string | null => {
          const direct = headers[name] ?? headers[name.toLowerCase()];
          if (direct === undefined) return null;
          return Array.isArray(direct) ? direct[0] : direct;
        },
      },
      text: async () => rawBodyStr,
    };

    let event: any;
    try {
      event = await verifyWebhook(requestAdapter as any, { signingSecret });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Verification error";
      throw new BadRequestException(`Webhook verification failed: ${msg}`);
    }

    const deliveryId =
      requestAdapter.headers.get("svix-id") ||
      requestAdapter.headers.get("webhook-id") ||
      event.data?.id ||
      `evt_${Date.now()}`;

    return this.webhooksService.processClerkWebhook(
      event,
      deliveryId,
      rawBodyStr
    );
  }
}
