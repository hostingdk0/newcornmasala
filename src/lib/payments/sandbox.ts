import { createHmac, timingSafeEqual } from "node:crypto";
import { getEnv } from "@/lib/env";
import { appUrl } from "@/lib/utils";
import type {
  CreatePaymentInput,
  PaymentProvider,
  WebhookVerificationResult,
} from "@/lib/payments/types";

function sign(body: string) {
  return createHmac("sha256", getEnv().paymentWebhookSecret).update(body).digest("hex");
}

export const sandboxProvider: PaymentProvider = {
  id: "sandbox",

  async createPayment(input) {
    if (getEnv().isProd) {
      throw new Error("Sandbox payment provider is disabled in production.");
    }
    const providerRef = `sandbox_${input.orderReference}`;
    const redirectUrl = `${appUrl("/checkout/sandbox")}?order=${encodeURIComponent(input.orderReference)}&ref=${encodeURIComponent(providerRef)}&return=${encodeURIComponent(input.returnUrl)}`;
    return { provider: "sandbox", providerRef, redirectUrl };
  },

  async verifyWebhook(request) {
    if (getEnv().isProd) {
      throw new Error("Sandbox webhooks are disabled in production.");
    }
    const raw = await request.text();
    const header = request.headers.get("x-masalacorn-signature") || "";
    const expected = sign(raw);
    const a = Buffer.from(header);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new Error("Invalid sandbox webhook signature.");
    }
    const payload = JSON.parse(raw) as {
      providerRef: string;
      orderReference: string;
      status: "SUCCESS" | "FAILED" | "PENDING";
      amountPaise: number;
    };
    return {
      ...payload,
      rawPayload: payload,
      idempotencyKey: `sandbox:${payload.providerRef}:${payload.status}`,
    } satisfies WebhookVerificationResult;
  },
};

export function sandboxSignature(body: string) {
  return sign(body);
}
