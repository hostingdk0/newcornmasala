import { requireAdmin } from "@/lib/auth";
import { prisma, withDb } from "@/lib/db";
import { VideoTable } from "@/components/admin/video-table";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { assetUrl } from "@/lib/video-view";

export const dynamic = "force-dynamic";

export default async function AdminVideosPage({
  searchParams,
}: PageProps<"/admin/videos">) {
  await requireAdmin();
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q : "";
  const status = typeof params.status === "string" ? params.status : "";
  const videos = await withDb(
    () => prisma.video.findMany({
    where: {
      ...(q
        ? {
            OR: [
              { title: { contains: q, mode: "insensitive" } },
              ...(Number.isFinite(Number(q)) ? [{ publicId: Number(q) }] : []),
            ],
          }
        : {}),
      ...(status ? { status: status as never } : {}),
    },
    include: {
      assets: true,
      entitlements: true,
      analytics: true,
      orders: { include: { payment: true } },
    },
    orderBy: { createdAt: "desc" },
    }),
    [],
  );

  return (
    <main className="space-y-6 overflow-x-hidden p-4 md:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">All videos</h1>
        <Button asChild>
          <Link href="/admin/videos/new">Upload Video</Link>
        </Button>
      </div>
      <form className="flex flex-wrap gap-2">
        <Input name="q" defaultValue={q} placeholder="Search title or ID" className="max-w-xs" />
        <select
          name="status"
          defaultValue={status}
          className="h-11 rounded-lg border border-input bg-[#0c0c0e] px-3 text-base md:text-sm"
        >
          <option value="">All statuses</option>
          <option value="PUBLISHED">Published</option>
          <option value="DRAFT">Draft</option>
          <option value="UNPUBLISHED">Unpublished</option>
          <option value="ARCHIVED">Archived</option>
        </select>
        <Button type="submit" variant="secondary">
          Filter
        </Button>
      </form>
      <VideoTable
        videos={videos.map((v) => ({
          id: v.id,
          publicId: v.publicId,
          title: v.title,
          pricePaise: v.pricePaise,
          previewDurationSec: v.previewDurationSec,
          status: v.status,
          processingStatus: v.processingStatus,
          processingStage: v.processingStage,
          processingProgress: v.processingProgress,
          createdAt: v.createdAt.toISOString(),
          thumbnailUrl: assetUrl(v.assets, "THUMBNAIL", 86400),
          views: v.analytics.filter((a) => a.event === "page_view").length,
          purchases: v.entitlements.length,
          revenuePaise: v.orders
            .filter((o) => o.payment?.status === "SUCCESS")
            .reduce((sum, o) => sum + o.amountPaise, 0),
        }))}
      />
    </main>
  );
}
