import { NextRequest, NextResponse } from "next/server";
import { isDatabaseEnabled, prisma } from "@/lib/db";
import { createUpiCheckoutQr } from "@/lib/payments/upi";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { checkoutSchema } from "@/lib/validation";

export async function GET(request: NextRequest) {
  const limited = rateLimit(`upi-checkout:${clientIp(request.headers)}`, 40, 10 * 60 * 1000);
  if (!limited.ok) {
    return NextResponse.json({ error: "Too many checkout requests." }, { status: 429 });
  }

  const parsed = checkoutSchema.safeParse({
    publicId: request.nextUrl.searchParams.get("publicId"),
  });
  if (!parsed.success) {
    return NextResponse.json({ error: "Video is required." }, { status: 400 });
  }

  if (!isDatabaseEnabled()) {
    return NextResponse.json({ error: "Checkout is temporarily unavailable." }, { status: 503 });
  }

  const video = await prisma.video.findFirst({
    where: { publicId: parsed.data.publicId, status: "PUBLISHED" },
    select: { publicId: true, title: true, pricePaise: true, status: true },
  });
  if (!video) {
    return NextResponse.json({ error: "Video is not available." }, { status: 404 });
  }

  const checkout = await createUpiCheckoutQr({
    publicId: video.publicId,
    title: video.title,
    amountPaise: video.pricePaise,
  });

  return NextResponse.json({
    ...checkout,
    status: "PENDING" as const,
  });
}
