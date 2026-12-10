import { NextRequest, NextResponse } from "next/server";
import { createCustomerAccount } from "@/lib/customer-auth";
import { customerRegisterSchema } from "@/lib/validation";
import { cookieOptions, CUSTOMER_COOKIE, customerAuthCookie } from "@/lib/session";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export async function POST(request: NextRequest) {
  const ip = clientIp(request.headers);
  const limited = rateLimit(`customer-register:${ip}`, 8, 15 * 60 * 1000);
  if (!limited.ok) {
    return NextResponse.json({ error: "Too many accounts created. Try later." }, { status: 429 });
  }

  const parsed = customerRegisterSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid registration details." },
      { status: 400 },
    );
  }

  try {
    const { customer, recoveryCodes } = await createCustomerAccount(parsed.data);
    const token = await customerAuthCookie(customer);
    const res = NextResponse.json({
      ok: true,
      username: customer.username,
      recoveryCodes,
    });
    res.cookies.set(CUSTOMER_COOKIE, token, cookieOptions(60 * 60 * 24 * 30));
    return res;
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not create account." },
      { status: 400 },
    );
  }
}
