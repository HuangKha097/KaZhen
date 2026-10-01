import { Injectable, Logger } from "@nestjs/common";
import { TransactionService } from "../database/transaction.service.js";
import { WebhookReceiptsRepository } from "../webhooks/webhook-receipts.repository.js";
import { createHash } from "node:crypto";

export interface SendMailOptions {
  to: string;
  subject: string;
  html: string;
  text?: string;
  idempotencyKey?: string;
}

export interface SendMailResult {
  success: boolean;
  messageId?: string;
  statusCode?: number;
  error?: string;
  retries?: number;
  fallbackReason?: string;
}

export interface ClerkEmailEvent {
  type: string;
  data: {
    id?: string;
    to_email_address?: string;
    email_address?: string;
    subject?: string;
    body?: string;
    slug?: string;
    data?: {
      code?: string;
      otp?: string;
    };
  };
}

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  constructor(
    private readonly transactions: TransactionService,
    private readonly receipts: WebhookReceiptsRepository
  ) {}

  getApiKey(): string {
    return process.env.RESEND_API_KEY || "";
  }

  getFromAddress(): string {
    return process.env.RESEND_FROM_EMAIL || "KaZhen Verification <onboarding@resend.dev>";
  }

  isCustomDeliveryEnabled(): boolean {
    return process.env.ENABLE_RESEND_CUSTOM_DELIVERY === "true";
  }

  /**
   * Dispatches email via Resend REST API with exponential backoff retry and idempotency.
   */
  async sendMail(options: SendMailOptions): Promise<SendMailResult> {
    const apiKey = this.getApiKey();
    if (!apiKey) {
      return { success: false, error: "RESEND_API_KEY not configured" };
    }

    const payload = {
      from: this.getFromAddress(),
      to: options.to,
      subject: options.subject,
      html: options.html,
      text: options.text || options.subject,
    };

    const headers: Record<string, string> = {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    };

    if (options.idempotencyKey) {
      headers["Idempotency-Key"] = options.idempotencyKey;
    }

    const maxRetries = 3;
    let attempt = 0;
    let lastError: string | undefined;

    while (attempt < maxRetries) {
      attempt++;
      try {
        const response = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers,
          body: JSON.stringify(payload),
        });

        const status = response.status;
        const data = (await response.json()) as any;

        if (response.ok) {
          this.logger.log(`Email dispatched successfully to ${options.to} (ID: ${data.id})`);
          return { success: true, messageId: data.id, statusCode: status, retries: attempt - 1 };
        }

        // Handle Resend testing domain restriction (403 validation_error) gracefully
        if (status === 403 && data.name === "validation_error") {
          this.logger.warn(`Resend restricted testing domain limitation: ${data.message}`);
          return {
            success: false,
            statusCode: 403,
            error: data.message,
            fallbackReason: "UNVERIFIED_CUSTOM_DOMAIN",
          };
        }

        // Retry on 429 (rate limit) or 5xx (server error)
        if (status === 429 || status >= 500) {
          lastError = `HTTP ${status}: ${data.message || JSON.stringify(data)}`;
          if (attempt < maxRetries) {
            const delay = Math.pow(2, attempt) * 200; // 400ms, 800ms
            this.logger.warn(`Transient error sending email, retrying in ${delay}ms... (Attempt ${attempt})`);
            await new Promise((res) => setTimeout(res, delay));
            continue;
          }
        }

        return { success: false, statusCode: status, error: data.message || JSON.stringify(data), retries: attempt - 1 };
      } catch (err: any) {
        lastError = err?.message || String(err);
        if (attempt < maxRetries) {
          const delay = Math.pow(2, attempt) * 200;
          await new Promise((res) => setTimeout(res, delay));
          continue;
        }
      }
    }

    return { success: false, error: lastError || "Failed after retries", retries: maxRetries };
  }

  /**
   * Processes Clerk custom email delivery webhook event.
   * Ensures idempotency via transactional receipt and prevents dual sending.
   */
  async processClerkEmailEvent(
    event: ClerkEmailEvent,
    deliveryId: string,
    rawBody: string
  ): Promise<{
    received: boolean;
    duplicate?: boolean;
    delegatedToClerk?: boolean;
    dispatched?: boolean;
    result?: SendMailResult;
  }> {
    const payloadHash = createHash("sha256").update(rawBody).digest("hex");

    // Check dual-delivery prevention (Không gửi kép Clerk + Resend)
    if (!this.isCustomDeliveryEnabled()) {
      this.logger.log(
        `Clerk custom delivery disabled (ENABLE_RESEND_CUSTOM_DELIVERY!=true). Preserving 'Delivered by Clerk' to prevent duplicate emails.`
      );
      return {
        received: true,
        delegatedToClerk: true,
      };
    }

    return await this.transactions.run(async (session) => {
      // 1. Idempotency check
      const existing = await this.receipts.find("clerk-email", deliveryId, session);
      if (existing) {
        this.logger.log(`Duplicate Clerk email delivery event detected: ${deliveryId}. Skipping.`);
        return { received: true, duplicate: true };
      }

      // 2. Parse recipient & format email
      const toEmail = event.data.to_email_address || event.data.email_address || "";
      const subject = event.data.subject || "Xác minh tài khoản KaZhen";
      const code = event.data.data?.code || event.data.data?.otp;
      const html =
        event.data.body ||
        `<h2>Xác minh tài khoản KaZhen</h2><p>Mã của bạn là: <strong>${code || "---"}</strong></p>`;

      // 3. Dispatch email with idempotency key
      const sendResult = await this.sendMail({
        to: toEmail,
        subject,
        html,
        idempotencyKey: deliveryId,
      });

      // 4. Save receipt in MongoDB
      await this.receipts.create(
        {
          provider: "clerk-email",
          eventId: deliveryId,
          payloadHash,
          status: sendResult.success ? "processed" : "failed",
        },
        session
      );

      return {
        received: true,
        dispatched: sendResult.success,
        result: sendResult,
      };
    });
  }
}
