import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { VideoPageHeader } from "@/components/video/video-page-header";
import { VideoPageFooter } from "@/components/video/video-page-footer";
import { VideoPageClient } from "@/components/video/video-page-client";
import { RelatedVideos } from "@/components/video/related-videos";
import { parsePublicId } from "@/lib/short-id";
import { getPublishedVideo, hasEntitlement } from "@/lib/access";
import { getSettings } from "@/lib/settings";
import { assetUrl, toCard } from "@/lib/video-view";
import { getCustomerSession, getOrCreateVisitorId } from "@/lib/session";
import { trackEvent } from "@/lib/analytics";
import { appUrl } from "@/lib/utils";
import { prisma } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { ensureDemoVideos } from "@/lib/ensure-demo-videos";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: PageProps<"/[publicId]">): Promise<Metadata> {
  const { publicId: raw } = await params;
  const publicId = parsePublicId(raw);
  if (!publicId) return { title: "Unavailable" };
  await ensureDemoVideos();
  const video = await getPublishedVideo(publicId);
  if (!video) return { title: "Unavailable", robots: { index: false, follow: false } };
  const thumb = assetUrl(video.assets, "THUMBNAIL", 86400);
  const url = appUrl(`/${video.publicId}`);
  return {
    title: video.title,
    description: video.description || `Watch ${video.title} on MasalaCorn`,
    alternates: { canonical: url },
    openGraph: {
      title: video.title,
      description: video.description,
      url,
      type: "video.other",
      images: thumb ? [{ url: appUrl(thumb) }] : undefined,
    },
    twitter: {
      card: "summary_large_image",
      title: video.title,
      images: thumb ? [appUrl(thumb)] : undefined,
    },
  };
}

function qualityLabelFor(durationSec: number) {
  return durationSec > 0 ? "HD Video" : null;
}

export default async function VideoPublicPage({
  params,
  searchParams,
}: PageProps<"/[publicId]">) {
  const { publicId: raw } = await params;
  const publicId = parsePublicId(raw);
  if (!publicId) notFound();
  await ensureDemoVideos();
  const video = await getPublishedVideo(publicId);
  if (!video) notFound();
  const hasPreview = video.assets.some((asset) => asset.kind === "PREVIEW");
  if (!hasPreview && video.processingStatus === "FAILED") notFound();

  const settings = await getSettings();
  const customer = await getCustomerSession();
  const unlocked = await hasEntitlement(video.id);
  const visitorId = await getOrCreateVisitorId();
  await trackEvent({
    videoId: video.id,
    event: "page_view",
    visitorId,
    path: `/${publicId}`,
  });

  const query = await searchParams;
  const purchased = query.purchased === "1";
  const env = getEnv();
  const secureCheckout =
    Boolean(env.paymentProvider) && !(env.isProd && env.paymentProvider === "sandbox");

  let related: Array<{
    publicId: number;
    title: string;
    durationSec: number;
    pricePaise: number;
    thumbnailUrl: string | null;
    qualityLabel: string | null;
  }> = [];

  if (settings.showRelatedVideos && video.showRelated) {
    const assigned = video.relatedFrom
      .map((rel) => rel.to)
      .filter((v) => v.status === "PUBLISHED" && v.processingStatus === "READY");
    const extras =
      assigned.length >= 8
        ? []
        : await prisma.video.findMany({
            where: {
              status: "PUBLISHED",
              processingStatus: "READY",
              id: { notIn: [video.id, ...assigned.map((v) => v.id)] },
            },
            include: { assets: true, category: true },
            orderBy: { publishedAt: "desc" },
            take: 24,
          });
    related = [...assigned, ...extras].slice(0, 24).map((item) => ({
      ...toCard(item),
      thumbnailUrl: toCard(item).thumbnailUrl ?? null,
      qualityLabel: qualityLabelFor(item.durationSec),
    }));
  }

  const qualityLabel = qualityLabelFor(video.durationSec);

  return (
    <div className="flex min-h-full flex-col overflow-x-hidden bg-[#09090B] text-[#F4F4F5]">
      <VideoPageHeader websiteName={settings.websiteName} loggedIn={Boolean(customer)} />
      <main className="w-full flex-1">
        <div className="mx-auto w-full max-w-[760px] px-4 pt-2 pb-2">
          <VideoPageClient
            publicId={video.publicId}
            title={video.title}
            durationSec={video.durationSec}
            previewStartSec={video.previewStartSec}
            previewDurationSec={video.previewDurationSec}
            pricePaise={video.pricePaise}
            previewUrl={assetUrl(video.assets, "PREVIEW", 3600)}
            fullUrl={unlocked ? assetUrl(video.assets, "ORIGINAL", 120) : null}
            posterUrl={assetUrl(video.assets, "THUMBNAIL", 86400)}
            unlocked={unlocked}
            allowDownload={video.allowDownload && settings.downloadsEnabled}
            downloadUrl={
              unlocked && video.allowDownload && settings.downloadsEnabled
                ? `/api/videos/${video.publicId}/download`
                : null
            }
            pageUrl={appUrl(`/${video.publicId}`)}
            qualityLabel={qualityLabel}
            secureCheckout={secureCheckout}
            purchased={purchased}
            loggedIn={Boolean(customer)}
            processing={
              video.processingStatus === "PROCESSING" ||
              video.processingStatus === "PENDING" ||
              video.processingStatus === "UPLOADING"
            }
          />
        </div>
        {settings.showRelatedVideos && related.length > 0 ? (
          <div className="mx-auto w-full max-w-[1100px] px-4 pb-2">
            <RelatedVideos videos={related} />
          </div>
        ) : null}
      </main>
      <VideoPageFooter />
    </div>
  );
}
