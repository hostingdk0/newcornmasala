import { NextRequest, NextResponse } from "next/server";
import { createHash, randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";
import { recoverConfirmSchema, recoverSchema } from "@/lib/validation";
import { cookieOptions, CUSTOMER_COOKIE, customerAuthCookie } from "@/lib/session";
import { getEnv } from "@/lib/env";
import { clientIp, rateLimit } from "@/lib/rate-limit";

function sha(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export async function POST(request: NextRequest) {
  const limited = rateLimit(`recover:${clientIp(request.headers)}`, 8, 15 * 60 * 1000);
  if (!limited.ok) {
    return NextResponse.json({ error: "Too many recovery attempts." }, { status: 429 });
  }
  const body = await request.json().catch(() => null);
  if (body?.token) {
    const parsed = recoverConfirmSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid recovery request." }, { status: 400 });
    }
    const customer = await prisma.customer.findUnique({
      where: { email: parsed.data.email.toLowerCase() },
    });
    if (
      !customer?.recoveryTokenHash ||
      !customer.recoveryTokenExpires ||
      customer.recoveryTokenExpires < new Date()
    ) {
      return NextResponse.json({ error: "Recovery token expired." }, { status: 400 });
    }
    const ok = customer.recoveryTokenHash === sha(parsed.data.token);
    if (!ok) return NextResponse.json({ error: "Invalid token." }, { status: 400 });
    await prisma.customer.update({
      where: { id: customer.id },
      data: { recoveryTokenHash: null, recoveryTokenExpires: null },
    });
    const jwt = await customerAuthCookie({
      id: customer.id,
      username: customer.username,
      email: customer.email,
    });
    const res = NextResponse.json({ ok: true });
    res.cookies.set(CUSTOMER_COOKIE, jwt, cookieOptions(60 * 60 * 24 * 30));
    return res;
  }

  const parsed = recoverSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Valid email required." }, { status: 400 });
  }
  const customer = await prisma.customer.findUnique({
    where: { email: parsed.data.email.toLowerCase() },
  });
  if (!customer) {
    return NextResponse.json({
      ok: true,
      message: "If that email has purchases, a recovery token was issued.",
    });
  }
  const token = randomBytes(24).toString("hex");
  await prisma.customer.update({
    where: { id: customer.id },
    data: {
      recoveryTokenHash: sha(token),
      recoveryTokenExpires: new Date(Date.now() + 30 * 60 * 1000),
    },
  });
  return NextResponse.json({
    ok: true,
    message: "If that email has purchases, a recovery token was issued.",
    ...(getEnv().isProd ? {} : { devToken: token }),
  });
}
