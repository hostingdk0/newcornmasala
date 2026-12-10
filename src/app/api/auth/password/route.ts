import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/auth";
import { requireCustomerApi, requireDatabase } from "@/lib/admin-api";
import { customerPasswordSchema } from "@/lib/validation";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export async function POST(request: NextRequest) {
  const auth = await requireCustomerApi();
  if (auth.error) return auth.error;
  const dbError = requireDatabase();
  if (dbError) return dbError;

  const limited = rateLimit(`password:${auth.session!.sub}`, 8, 15 * 60 * 1000);
  if (!limited.ok) {
    return NextResponse.json({ error: "Too many password changes. Try later." }, { status: 429 });
  }

  const parsed = customerPasswordSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid password details." },
      { status: 400 },
    );
  }

  const customer = await prisma.customer.findUnique({ where: { id: auth.session!.sub } });
  if (!customer?.passwordHash) {
    return NextResponse.json({ error: "Account not found." }, { status: 404 });
  }
  const ok = await verifyPassword(parsed.data.currentPassword, customer.passwordHash);
  if (!ok) {
    return NextResponse.json({ error: "Current password is incorrect." }, { status: 401 });
  }

  await prisma.customer.update({
    where: { id: customer.id },
    data: { passwordHash: await hashPassword(parsed.data.password) },
  });
  return NextResponse.json({ ok: true });
}
