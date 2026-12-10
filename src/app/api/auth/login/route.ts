import { NextRequest, NextResponse } from "next/server";
import { authenticateCustomer } from "@/lib/customer-auth";
import { customerLoginSchema } from "@/lib/validation";
import { cookieOptions, CUSTOMER_COOKIE, customerAuthCookie } from "@/lib/session";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export async function POST(request: NextRequest) {
  const ip = clientIp(request.headers);
  const body = await request.json().catch(() => null);
  const parsed = customerLoginSchema.safeParse(body);
  const usernameKey = parsed.success ? parsed.data.username.toLowerCase() : "unknown";

  const ipLimit = rateLimit(`customer-login:${ip}`, 20, 15 * 60 * 1000);
  const userLimit = rateLimit(`customer-login-user:${usernameKey}`, 8, 15 * 60 * 1000);
  if (!ipLimit.ok || !userLimit.ok) {
    return NextResponse.json({ error: "Too many login attempts. Try later." }, { status: 429 });
  }

  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid username or password." }, { status: 400 });
  }

  const customer = await authenticateCustomer(parsed.data.username, parsed.data.password);
  if (!customer) {
    return NextResponse.json({ error: "Invalid username or password." }, { status: 401 });
  }

  const token = await customerAuthCookie(customer);
  const res = NextResponse.json({ ok: true, username: customer.username });
  res.cookies.set(CUSTOMER_COOKIE, token, cookieOptions(60 * 60 * 24 * 30));
  return res;
}
