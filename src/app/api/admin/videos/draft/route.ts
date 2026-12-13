import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAdminApi, requireDatabase } from "@/lib/admin-api";
import { allocatePublicId, bindPublicId } from "@/lib/short-id";
import { getSettings } from "@/lib/settings";
import { writeAudit } from "@/lib/audit";
import { defaultViralTitle } from "@/lib/viral-title";

export async function POST() {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;
  const dbError = requireDatabase();
  if (dbError) return dbError;

  const settings = await getSettings();
  const publicId = await allocatePublicId();
  const title = defaultViralTitle(publicId);
  const video = await prisma.video.create({
    data: {
      publicId,
      title,
      description: "",
      pricePaise: settings.defaultPricePaise,
      previewStartSec: 0,
      previewDurationSec: settings.defaultPreviewDuration,
      status: "DRAFT",
      publishedAt: null,
      processingStatus: "PENDING",
      processingProgress: 0,
    },
  });
  await bindPublicId(publicId, video.id);
  await writeAudit({
    adminId: auth.session!.sub,
    action: "VIDEO_CREATE",
    entityType: "Video",
    entityId: video.id,
    metadata: { publicId, draft: true },
  });

  return NextResponse.json({
    id: video.id,
    publicId: video.publicId,
    title: video.title,
    url: `/${video.publicId}`,
    previewDurationSec: video.previewDurationSec,
    pricePaise: video.pricePaise,
  });
}
