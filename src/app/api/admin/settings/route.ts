import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAdminApi, requireDatabase } from "@/lib/admin-api";
import { settingsSchema } from "@/lib/validation";
import { writeAudit } from "@/lib/audit";

export async function POST(request: NextRequest) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;
  const dbError = requireDatabase();
  if (dbError) return dbError;
  const parsed = settingsSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid settings" }, { status: 400 });
  }
  const settings = await prisma.websiteSettings.upsert({
    where: { id: "default" },
    update: parsed.data,
    create: { id: "default", ...parsed.data },
  });
  await writeAudit({
    adminId: auth.session!.sub,
    action: "SETTINGS_UPDATE",
    entityType: "WebsiteSettings",
    entityId: "default",
  });
  return NextResponse.json({ settings });
}
