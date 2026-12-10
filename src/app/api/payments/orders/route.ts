import { NextRequest, NextResponse } from "next/server";
import { customAlphabet } from "nanoid";
import { prisma } from "@/lib/db";
import { checkoutSchema } from "@/lib/validation";
import { getPaymentProvider } from "@/lib/payments";
import { requireCustomerApi } from "@/lib/admin-api";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { appUrl } from "@/lib/utils";

const nanoid = customAlphabet("ABCDEFGHJKLMNPQRSTUVWXYZ23456789", 10);

export async function POST(request: NextRequest) {
  const limited = rateLimit(`pay:${clientIp(request.headers)}`, 20, 10 * 60 * 1000);
  if (!limited.ok) {
    return NextResponse.json({ error: "Too many payment attempts." }, { status: 429 });
  }

  const auth = await requireCustomerApi();
  if (auth.error) return auth.error;

  const parsed = checkoutSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Video is required." }, { status: 400 });
  }

  const customer = await prisma.customer.findUnique({ where: { id: auth.session!.sub } });
  if (!customer) {
    return NextResponse.json({ error: "Login required." }, { status: 401 });
  }

  const video = await prisma.video.findFirst({
    where: { publicId: parsed.data.publicId, status: "PUBLISHED" },
    include: { assets: true },
  });
  if (!video || !video.assets.some((asset) => asset.kind === "PREVIEW")) {
    return NextResponse.json({ error: "Video is not available." }, { status: 404 });
  }

  const existing = await prisma.purchaseEntitlement.findUnique({
    where: { customerId_videoId: { customerId: customer.id, videoId: video.id } },
  });
  if (existing) {
    return NextResponse.json({
      alreadyOwned: true,
      redirectUrl: appUrl(`/${video.publicId}?purchased=1`),
    });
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
    customerEmail: customer.email || undefined,
    customerUsername: customer.username,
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

  return NextResponse.json({
    orderReference: order.reference,
    redirectUrl: created.redirectUrl,
  });
}
