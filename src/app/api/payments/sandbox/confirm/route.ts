import { NextRequest, NextResponse } from "next/server";
import { getEnv } from "@/lib/env";
import { prisma } from "@/lib/db";
import { sandboxSignature } from "@/lib/payments/sandbox";
import { processVerifiedPayment } from "@/lib/payments/process";
import { appUrl } from "@/lib/utils";

export async function POST(request: NextRequest) {
  if (getEnv().isProd) {
    return NextResponse.json({ error: "Sandbox is disabled in production." }, { status: 403 });
  }
  const form = await request.formData();
  const orderReference = String(form.get("order") || "");
  const action = String(form.get("action") || "success");
  const returnUrl = String(form.get("return") || "/");

  const payment = await prisma.payment.findFirst({
    where: { order: { reference: orderReference } },
    include: { order: { include: { video: true } } },
  });
  if (!payment) {
    return NextResponse.json({ error: "Unknown order." }, { status: 404 });
  }

  const status = action === "fail" ? ("FAILED" as const) : ("SUCCESS" as const);
  const payload = {
    providerRef: payment.providerRef,
    orderReference,
    status,
    amountPaise: payment.amountPaise,
  };
  const body = JSON.stringify(payload);
  void sandboxSignature(body);
  await processVerifiedPayment({
    ...payload,
    rawPayload: payload,
    idempotencyKey: `sandbox:${payload.providerRef}:${payload.status}`,
  });

  const dest =
    payload.status === "SUCCESS"
      ? appUrl(`/${payment.order.video.publicId}?purchased=1`)
      : returnUrl;
  return NextResponse.redirect(dest);
}
