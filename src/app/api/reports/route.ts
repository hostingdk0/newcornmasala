import { NextRequest, NextResponse } from "next/server";
import { isDatabaseEnabled, prisma } from "@/lib/db";
import { reportSchema } from "@/lib/validation";
import { writeAudit } from "@/lib/audit";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export async function POST(request: NextRequest) {
  if (!isDatabaseEnabled()) {
    return NextResponse.json(
      { error: "Reports are unavailable. Email support instead." },
      { status: 503 },
    );
  }
  const limited = rateLimit(`report:${clientIp(request.headers)}`, 8, 15 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many reports." }, { status: 429 });
  const parsed = reportSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Please complete the report form." }, { status: 400 });
  }
  const report = await prisma.contentReport.create({
    data: {
      publicId: parsed.data.publicId || null,
      email: parsed.data.email.toLowerCase(),
      reason: parsed.data.reason,
      details: parsed.data.details,
    },
  });
  await writeAudit({
    action: "REPORT_CREATE",
    entityType: "ContentReport",
    entityId: report.id,
  });
  return NextResponse.json({ ok: true });
}
