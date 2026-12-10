import { NextResponse } from "next/server";
import { cookieOptions, CUSTOMER_COOKIE } from "@/lib/session";

export async function POST() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(CUSTOMER_COOKIE, "", { ...cookieOptions(0), maxAge: 0 });
  return res;
}
