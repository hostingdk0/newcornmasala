import { NextRequest, NextResponse } from "next/server";
import { customAlphabet } from "nanoid";
import { prisma } from "@/lib/db";
import { checkoutSchema } from "@/lib/validation";
import { getPaymentProvider } from "@/lib/payments";
import { cookieOptions, CUSTOMER_COOKIE, signCustomerSession } from "@/lib/session";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { appUrl } from "@/lib/utils";

const nanoid = customAlphabet("ABCDEFGHJKLMNPQRSTUVWXYZ23456789", 10);

export async function POST(request: NextRequest) {
  const limited = rateLimit(`pay:${clientIp(request.headers)}`, 20, 10 * 60 * 1000);
  if (!limited.ok) {
    return NextResponse.json({ error: "Too many payment attempts." }, { status: 429 });
  }

  const parsed = checkoutSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Valid email is required." }, { status: 400 });
  }

  const video = await prisma.video.findFirst({
    where: { publicId: parsed.data.publicId, status: "PUBLISHED", processingStatus: "READY" },
  });
  if (!video) {
    return NextResponse.json({ error: "Video is not available." }, { status: 404 });
  }

  const email = parsed.data.email.trim().toLowerCase();
  const customer = await prisma.customer.upsert({
    where: { email },
    update: {},
    create: { email },
  });

  const existing = await prisma.purchaseEntitlement.findUnique({
    where: { customerId_videoId: { customerId: customer.id, videoId: video.id } },
  });
  if (existing) {
    const token = await signCustomerSession({
      sub: customer.id,
      email: customer.email,
      role: "customer",
    });
    const res = NextResponse.json({
      alreadyOwned: true,
      redirectUrl: appUrl(`/${video.publicId}?purchased=1`),
    });
    res.cookies.set(CUSTOMER_COOKIE, token, cookieOptions(60 * 60 * 24 * 30));
    return res;
  }

  const reference = `MC-${nanoid()}`;
  const order = await prisma.order.create({
    data: {
      reference,
      customerId: customer.id,
      videoId: video.id,
      amountPaise: video.pricePaise,
      status: "PENDING",
    },
  });

  const provider = getPaymentProvider();
  const created = await provider.createPayment({
    orderId: order.id,
    orderReference: order.reference,
    amountPaise: video.pricePaise,
    currency: "INR",
    customerEmail: email,
    videoTitle: video.title,
    publicId: video.publicId,
    returnUrl: appUrl(`/${video.publicId}`),
  });

  await prisma.payment.create({
    data: {
      orderId: order.id,
      provider: created.provider,
      providerRef: created.providerRef,
      status: "PENDING",
      amountPaise: video.pricePaise,
      idempotencyKey: `init:${created.providerRef}`,
    },
  });

  const token = await signCustomerSession({
    sub: customer.id,
    email: customer.email,
    role: "customer",
  });
  const res = NextResponse.json({
    orderReference: order.reference,
    redirectUrl: created.redirectUrl,
  });
  res.cookies.set(CUSTOMER_COOKIE, token, cookieOptions(60 * 60 * 24 * 30));
  return res;
}
