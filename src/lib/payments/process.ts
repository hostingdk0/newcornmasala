import { PaymentStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import type { WebhookVerificationResult } from "@/lib/payments/types";

export async function processVerifiedPayment(result: WebhookVerificationResult) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.payment.findUnique({
      where: { idempotencyKey: result.idempotencyKey },
    });
    if (existing) {
      return { duplicate: true as const, payment: existing };
    }

    const payment = await tx.payment.findUnique({
      where: { providerRef: result.providerRef },
      include: { order: true },
    });
    if (!payment) {
      throw new Error("Unknown payment reference.");
    }

    if (payment.amountPaise !== result.amountPaise) {
      throw new Error("Payment amount does not match the order.");
    }

    if (payment.order.reference !== result.orderReference) {
      throw new Error("Order reference mismatch.");
    }

    if (payment.status === PaymentStatus.SUCCESS && result.status === "SUCCESS") {
      return { duplicate: true as const, payment };
    }

    const statusMap: Record<string, PaymentStatus> = {
      SUCCESS: PaymentStatus.SUCCESS,
      FAILED: PaymentStatus.FAILED,
      PENDING: PaymentStatus.PENDING,
    };
    const nextStatus = statusMap[result.status];

    const updated = await tx.payment.update({
      where: { id: payment.id },
      data: {
        status: nextStatus,
        rawPayload: result.rawPayload as Prisma.InputJsonValue,
        processedAt: result.status === "PENDING" ? null : new Date(),
        idempotencyKey: result.idempotencyKey,
      },
      include: { order: true },
    });

    if (result.status === "SUCCESS") {
      await tx.order.update({
        where: { id: payment.orderId },
        data: { status: "PAID" },
      });
      await tx.purchaseEntitlement.upsert({
        where: {
          customerId_videoId: {
            customerId: payment.order.customerId,
            videoId: payment.order.videoId,
          },
        },
        create: {
          customerId: payment.order.customerId,
          videoId: payment.order.videoId,
          orderId: payment.orderId,
        },
        update: {},
      });
    } else if (result.status === "FAILED") {
      await tx.order.update({
        where: { id: payment.orderId },
        data: { status: "FAILED" },
      });
    }

    return { duplicate: false as const, payment: updated };
  }).then(async (outcome) => {
    if (!outcome.duplicate && result.status === "SUCCESS") {
      await writeAudit({
        action: "PAYMENT_WEBHOOK",
        entityType: "Payment",
        entityId: outcome.payment.id,
        metadata: { providerRef: result.providerRef, status: result.status },
      });
    }
    return outcome;
  });
}
