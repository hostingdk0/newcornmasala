import { NextRequest, NextResponse } from "next/server";
import { consumeRecoveryCode } from "@/lib/customer-auth";
import { customerRecoverSchema } from "@/lib/validation";
import { cookieOptions, CUSTOMER_COOKIE, customerAuthCookie } from "@/lib/session";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export async function POST(request: NextRequest) {
  const limited = rateLimit(`customer-recover:${clientIp(request.headers)}`, 8, 15 * 60 * 1000);
  if (!limited.ok) {
    return NextResponse.json({ error: "Too many recovery attempts." }, { status: 429 });
  }

  const parsed = customerRecoverSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Username and recovery code are required." }, { status: 400 });
  }

  const customer = await consumeRecoveryCode(parsed.data.username, parsed.data.code);
  if (!customer) {
    return NextResponse.json({ error: "Invalid username or recovery code." }, { status: 401 });
  }

  const token = await customerAuthCookie(customer);
  const res = NextResponse.json({ ok: true, username: customer.username });
  res.cookies.set(CUSTOMER_COOKIE, token, cookieOptions(60 * 60 * 24 * 30));
  return res;
}
