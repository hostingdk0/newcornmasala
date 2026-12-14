import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { prisma, withDb } from "@/lib/db";
import { appUrl, paiseToRupees } from "@/lib/utils";
import { VideoStudioForm } from "@/components/admin/video-studio-form";
import { processingLabel } from "@/lib/processing-label";
import { assetUrl, isCustomThumbnailKey, selectedThumbnailOptionId, thumbnailOptions } from "@/lib/video-view";
import { getSettings } from "@/lib/settings";
import { getEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

function basename(key: string) {
  return key.split("/").pop() || key;
}

export default async function EditVideoPage({
  params,
}: PageProps<"/admin/videos/[id]">) {
  await requireAdmin();
  const { id } = await params;
  const env = getEnv();
  const video = await withDb(
    () =>
      prisma.video.findUnique({
        where: { id },
        include: { assets: true, category: true },
      }),
    null,
  );
  if (!video) notFound();
  const [categories, settings] = await Promise.all([
    withDb(
      () =>
        prisma.category.findMany({
          orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        }),
      [],
    ),
    getSettings(),
  ]);
  const original = video.assets.find((asset) => asset.kind === "ORIGINAL");
  const preview = video.assets.find((asset) => asset.kind === "PREVIEW");
  const thumb = video.assets.find((asset) => asset.kind === "THUMBNAIL");

  return (
    <main className="mx-auto max-w-5xl space-y-5 overflow-x-hidden p-4 pb-8 md:p-8">
      <div>
        <h1 className="text-2xl font-semibold">Edit Video</h1>
        <p className="text-sm text-muted-foreground">
          Public URL /{video.publicId} · {processingLabel(video.processingStatus, video.processingStage)}
          {video.processingStatus === "PROCESSING" ? ` ${video.processingProgress}%` : ""}
        </p>
      </div>
      <VideoStudioForm
        mode="edit"
        categories={categories}
        defaultPrice={paiseToRupees(settings.defaultPricePaise)}
        defaultPreview={settings.defaultPreviewDuration}
        nextPublicId={video.publicId}
        siteOrigin={appUrl()}
        maxVideoBytes={env.maxVideoBytes}
        maxImageBytes={env.maxImageBytes}
        existing={{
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
          showRelated: video.showRelated,
          status: video.status,
          categoryId: video.categoryId,
          processingStatus: video.processingStatus,
          processingLabel: processingLabel(video.processingStatus, video.processingStage),
          processingProgress: video.processingProgress,
          processingError: video.processingError,
          processingStage: video.processingStage,
          processingLog: video.processingLog,
          durationSec: video.durationSec,
          thumbnailUrl: assetUrl(video.assets, "THUMBNAIL", 86400),
          thumbnailCustom: Boolean(thumb && isCustomThumbnailKey(thumb.storageKey)),
          thumbnailOptions: thumbnailOptions(video.assets),
          selectedOptionId: selectedThumbnailOptionId(video.assets),
          previewUrl: assetUrl(video.assets, "PREVIEW", 3600),
          hasPreview: Boolean(preview),
          hasOriginal: Boolean(original),
          originalUrl: assetUrl(video.assets, "ORIGINAL", 300),
          originalName: original ? basename(original.storageKey) : null,
          originalSize: original?.sizeBytes ?? null,
          previewName: preview ? basename(preview.storageKey) : null,
          thumbnailName: thumb ? basename(thumb.storageKey) : null,
        }}
      />
    </main>
  );
}
