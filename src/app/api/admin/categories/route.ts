import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAdminApi, requireDatabase } from "@/lib/admin-api";
import { writeAudit } from "@/lib/audit";
import { slugify } from "@/lib/utils";
import { revalidatePath } from "next/cache";

async function uniqueSlug(name: string, excludeId?: string) {
  const base = slugify(name);
  let slug = base;
  let n = 2;
  while (true) {
    const existing = await prisma.category.findUnique({ where: { slug } });
    if (!existing || existing.id === excludeId) return slug;
    slug = `${base}-${n++}`;
  }
}

export async function GET() {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;
  const dbError = requireDatabase();
  if (dbError) return dbError;
  const categories = await prisma.category.findMany({
    include: { videos: { select: { id: true } } },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
  return NextResponse.json({
    categories: categories.map((category) => ({
      id: category.id,
      name: category.name,
      slug: category.slug,
      sortOrder: category.sortOrder,
      active: category.active,
      createdAt: category.createdAt,
      videoCount: category.videos.length,
    })),
  });
}

export async function POST(request: NextRequest) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;
  const dbError = requireDatabase();
  if (dbError) return dbError;
  const body = await request.json().catch(() => ({}));
  const name = String(body.name || "").trim();
  if (!name) return NextResponse.json({ error: "Category name is required." }, { status: 400 });
  const maxOrder = await prisma.category.findFirst({
    orderBy: { sortOrder: "desc" },
    select: { sortOrder: true },
  });
  const category = await prisma.category.create({
    data: {
      name,
      slug: await uniqueSlug(name),
      sortOrder: Number.isFinite(Number(body.sortOrder))
        ? Number(body.sortOrder)
        : (maxOrder?.sortOrder ?? 0) + 1,
      active: body.active !== false,
    },
  });
  await writeAudit({
    adminId: auth.session!.sub,
    action: "CATEGORY_CREATE",
    entityType: "Category",
    entityId: category.id,
    metadata: { name: category.name },
  });
  revalidatePath("/");
  return NextResponse.json({ category });
}
