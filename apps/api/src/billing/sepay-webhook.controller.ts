import { Controller, Headers, Post, Req, Res } from "@nestjs/common";
import { ApiExcludeController } from "@nestjs/swagger";
import { RateLimitPolicy } from "../admin/admin-permissions.js";
import { BillingService } from "./billing.service.js";

export interface SepayWebhookRequest {
  rawBody?: Buffer;
  requestId?: string;
}

export interface SepayWebhookResponse {
  setHeader(name: string, value: string): void;
  status(code: number): { json(body: unknown): void };
}

function readHeader(
  headers: Record<string, string | string[] | undefined>,
  name: string,
): string | undefined {
  const val = headers[name] ?? headers[name.toLowerCase()];
  if (val === undefined) return undefined;
  return Array.isArray(val) ? val[0] : val;
}

@ApiExcludeController()
@RateLimitPolicy("skip")
@Controller("webhooks")
export class SepayWebhookController {
  constructor(private readonly billing: BillingService) {}

  @Post("sepay")
  async handleSepayWebhook(
    @Req() req: SepayWebhookRequest,
    @Headers() headers: Record<string, string | string[] | undefined>,
    @Res() res: SepayWebhookResponse,
  ) {
    const result = await this.billing.handleSepayWebhook({
      rawBody: req.rawBody,
      contentType: readHeader(headers, "content-type"),
      signatureHeader: readHeader(headers, "x-sepay-signature"),
      timestampHeader: readHeader(headers, "x-sepay-timestamp"),
      requestId: req.requestId,
    });

    res.setHeader("Cache-Control", "no-store");
    res.status(201).json({
      success: true,
      data: result,
    });
  }
}
