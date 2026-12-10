import { NextRequest, NextResponse } from "next/server";
import { getPaymentProvider } from "@/lib/payments";
import { processVerifiedPayment } from "@/lib/payments/process";

export async function POST(request: NextRequest) {
  try {
    const providerId = request.nextUrl.searchParams.get("provider") || undefined;
    const provider = getPaymentProvider(providerId);
    const verified = await provider.verifyWebhook(request);
    const outcome = await processVerifiedPayment(verified);
    return NextResponse.json({ ok: true, duplicate: outcome.duplicate });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Webhook rejected" },
      { status: 400 },
    );
  }
}
