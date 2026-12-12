import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAdminApi, requireDatabase } from "@/lib/admin-api";
import { writeAudit } from "@/lib/audit";
import { slugify } from "@/lib/utils";
import { revalidatePath } from "next/cache";

async function uniqueSlug(name: string, excludeId: string) {
  const base = slugify(name);
  let slug = base;
  let n = 2;
  while (true) {
    const existing = await prisma.category.findUnique({ where: { slug } });
    if (!existing || existing.id === excludeId) return slug;
    slug = `${base}-${n++}`;
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;
  const dbError = requireDatabase();
  if (dbError) return dbError;
  const { id } = await context.params;
  const category = await prisma.category.findUnique({ where: { id } });
  if (!category) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const body = await request.json().catch(() => ({}));
  const data: Record<string, unknown> = {};
  if (typeof body.name === "string" && body.name.trim()) {
    data.name = body.name.trim();
    data.slug = await uniqueSlug(body.name.trim(), id);
  }
  if (body.sortOrder != null) data.sortOrder = Number(body.sortOrder);
  if (body.active != null) data.active = Boolean(body.active);
  const updated = await prisma.category.update({ where: { id }, data });
  await writeAudit({
    adminId: auth.session!.sub,
    action: "CATEGORY_UPDATE",
    entityType: "Category",
    entityId: id,
  });
  revalidatePath("/");
  return NextResponse.json({ category: updated });
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;
  const dbError = requireDatabase();
  if (dbError) return dbError;
  const { id } = await context.params;
  const category = await prisma.category.findUnique({ where: { id } });
  if (!category) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await prisma.video.updateMany({ where: { categoryId: id }, data: { categoryId: null } });
  await prisma.category.delete({ where: { id } });
  await writeAudit({
    adminId: auth.session!.sub,
    action: "CATEGORY_DELETE",
    entityType: "Category",
    entityId: id,
    metadata: { name: category.name },
  });
  revalidatePath("/");
  return NextResponse.json({ ok: true });
}
