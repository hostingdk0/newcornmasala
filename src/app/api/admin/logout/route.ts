import { NextResponse } from "next/server";
import { ADMIN_COOKIE, cookieOptions, getAdminSession } from "@/lib/session";
import { writeAudit } from "@/lib/audit";

export async function POST() {
  const session = await getAdminSession();
  if (session) {
    await writeAudit({ adminId: session.sub, action: "LOGOUT", entityType: "AdminUser", entityId: session.sub });
  }
  const res = NextResponse.redirect(new URL("/admin/login", process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"));
  res.cookies.set(ADMIN_COOKIE, "", { ...cookieOptions(0), maxAge: 0 });
  return res;
}
