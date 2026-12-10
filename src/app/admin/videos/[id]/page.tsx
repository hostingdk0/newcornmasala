import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { prisma, withDb } from "@/lib/db";
import { paiseToRupees } from "@/lib/utils";
import { EditVideoForm } from "@/components/admin/edit-video-form";

export const dynamic = "force-dynamic";

export default async function EditVideoPage({
  params,
}: PageProps<"/admin/videos/[id]">) {
  await requireAdmin();
  const { id } = await params;
  const video = await withDb(
    () =>
      prisma.video.findUnique({
        where: { id },
        include: { assets: true, category: true },
      }),
    null,
  );
  if (!video) notFound();
  const categories = await withDb(
    () => prisma.category.findMany({ orderBy: { name: "asc" } }),
    [],
  );
  return (
    <main className="mx-auto max-w-3xl space-y-6 p-4 md:p-8">
      <div>
        <h1 className="text-2xl font-semibold">Edit {video.title}</h1>
        <p className="text-sm text-muted-foreground">
          Public URL /{video.publicId} · processing {video.processingStatus}
          {video.processingStatus === "PROCESSING" ? ` ${video.processingProgress}%` : ""}
        </p>
      </div>
      <EditVideoForm
        video={{
          id: video.id,
          publicId: video.publicId,
          title: video.title,
          description: video.description,
          priceRupees: paiseToRupees(video.pricePaise),
          previewStartSec: video.previewStartSec,
          previewDurationSec: video.previewDurationSec,
          allowDownload: video.allowDownload,
          showOnHomepage: video.showOnHomepage,
          featured: video.featured,
          status: video.status,
          categoryId: video.categoryId,
        }}
        categories={categories}
      />
    </main>
  );
}
