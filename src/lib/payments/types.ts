export type CreatePaymentInput = {
  orderId: string;
  orderReference: string;
  amountPaise: number;
  currency: string;
  customerEmail?: string;
  customerUsername?: string;
  videoTitle: string;
  publicId: number;
  returnUrl: string;
};

export type CreatePaymentResult = {
  provider: string;
  providerRef: string;
  redirectUrl: string;
};

export type WebhookVerificationResult = {
  providerRef: string;
  orderReference: string;
  status: "SUCCESS" | "FAILED" | "PENDING";
  amountPaise: number;
  rawPayload: unknown;
  idempotencyKey: string;
};

export interface PaymentProvider {
  id: string;
  createPayment(input: CreatePaymentInput): Promise<CreatePaymentResult>;
  verifyWebhook(request: Request): Promise<WebhookVerificationResult>;
}
