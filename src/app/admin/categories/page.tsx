import { requireAdmin } from "@/lib/auth";
import { prisma, withDb } from "@/lib/db";
import { CategoriesManager } from "@/components/admin/categories-manager";

export const dynamic = "force-dynamic";

export default async function AdminCategoriesPage() {
  await requireAdmin();
  const categories = await withDb(
    () =>
      prisma.category.findMany({
        include: { videos: { select: { id: true } } },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      }),
    [],
  );

  return (
    <main className="mx-auto max-w-3xl space-y-6 overflow-x-hidden p-4 md:p-8">
      <div>
        <h1 className="text-2xl font-semibold">Categories</h1>
        <p className="text-sm text-muted-foreground">
          Manage homepage filters. Assignment on videos is optional. Inactive categories stay hidden
          from the public site.
        </p>
      </div>
      <CategoriesManager
        categories={categories.map((category) => ({
          id: category.id,
          name: category.name,
          slug: category.slug,
          sortOrder: category.sortOrder,
          active: category.active,
          createdAt: category.createdAt.toISOString(),
          videoCount: category.videos.length,
        }))}
      />
    </main>
  );
}
