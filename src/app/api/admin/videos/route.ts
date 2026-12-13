import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { prisma } from "@/lib/db";
import { requireAdminApi, requireDatabase } from "@/lib/admin-api";
import { videoFormSchema, ALLOWED_IMAGE_TYPES, ALLOWED_VIDEO_TYPES } from "@/lib/validation";
import { allocatePublicId, bindPublicId } from "@/lib/short-id";
import { storage } from "@/lib/storage";
import { getSettings } from "@/lib/settings";
import { startBackgroundProcessing } from "@/lib/video-process";
import { hasFfmpeg } from "@/lib/ffmpeg";
import { writeAudit } from "@/lib/audit";
import { getEnv } from "@/lib/env";
import { rupeesToPaise } from "@/lib/utils";
import { resolveAdminVideoSource, writeIncomingFile } from "@/lib/write-incoming-file";

export const maxDuration = 300;

export async function GET(request: NextRequest) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;
  const dbError = requireDatabase();
  if (dbError) return NextResponse.json({ videos: [] });
  const q = request.nextUrl.searchParams.get("q") || "";
  const status = request.nextUrl.searchParams.get("status") || "";
  const videos = await prisma.video.findMany({
    where: {
      ...(q
        ? {
            OR: [
              { title: { contains: q, mode: "insensitive" } },
              { publicId: Number.isFinite(Number(q)) ? Number(q) : undefined },
            ],
          }
        : {}),
      ...(status ? { status: status as never } : {}),
    },
    include: {
      assets: true,
      category: true,
      _count: { select: { entitlements: true, analytics: true } },
    },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json({ videos });
}

export async function POST(request: NextRequest) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;
  const dbError = requireDatabase();
  if (dbError) return dbError;

  try {
  const form = await request.formData();
  const parsed = videoFormSchema.safeParse({
    title: form.get("title"),
    description: form.get("description") || "",
    categoryId: form.get("categoryId") || null,
    priceRupees: form.get("priceRupees"),
    previewStartSec: form.get("previewStartSec") || 0,
    previewDurationSec: form.get("previewDurationSec"),
    customPublicId: form.get("customPublicId") || null,
    allowDownload: form.get("allowDownload") === "true" || form.get("allowDownload") === "on",
    showOnHomepage: form.get("showOnHomepage") === "true" || form.get("showOnHomepage") === "on",
    featured: form.get("featured") === "true" || form.get("featured") === "on",
    showRelated: form.get("showRelated") === "true" || form.get("showRelated") === "on",
    status: form.get("status") || "DRAFT",
    rightsConfirmed: form.get("rightsConfirmed") === "true" || form.get("rightsConfirmed") === "on",
    generatePreview: form.get("generatePreview") !== "false",
    generateThumbnail: form.get("generateThumbnail") !== "false",
  });
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid form" }, { status: 400 });
  }
  if (parsed.data.status === "PUBLISHED" && !parsed.data.rightsConfirmed) {
    return NextResponse.json(
      { error: "Distribution rights must be confirmed before publishing." },
      { status: 400 },
    );
  }

  const previewFile = form.get("previewFile") as File | null;
  const thumbFile = form.get("thumbnail") as File | null;
  const env = getEnv();
  const source = await resolveAdminVideoSource(form, auth.session!.sub);
  if (!source) {
    return NextResponse.json({ error: "A video file is required." }, { status: 400 });
  }
  if (source.size > env.maxVideoBytes) {
    return NextResponse.json({ error: "Video exceeds the maximum file size." }, { status: 400 });
  }
  if (source.mimeType && !ALLOWED_VIDEO_TYPES.has(source.mimeType) && !source.filename.match(/\.(mp4|webm|mov|mkv)$/i)) {
    return NextResponse.json({ error: "Unsupported video type." }, { status: 400 });
  }
  if (thumbFile && thumbFile.size > 0) {
    if (thumbFile.size > env.maxImageBytes || (thumbFile.type && !ALLOWED_IMAGE_TYPES.has(thumbFile.type))) {
      return NextResponse.json({ error: "Invalid thumbnail image." }, { status: 400 });
    }
  }

  const settings = await getSettings();
  const canTranscode = await hasFfmpeg();
  if (!previewFile && !canTranscode) {
    return NextResponse.json(
      {
        error:
          "A preview could not be generated because FFmpeg is unavailable. Upload a separate preview MP4 or install FFmpeg.",
      },
      { status: 400 },
    );
  }
  const publicId = await allocatePublicId(
    parsed.data.customPublicId ? Number(parsed.data.customPublicId) : null,
  );
  const ext = path.extname(source.filename) || ".mp4";
  const tmpDir = path.join(os.tmpdir(), "masalacorn");
  await fs.mkdir(tmpDir, { recursive: true });
  const sourcePath = source.sourcePath;

  const originalKey = `videos/${publicId}/original${ext}`;
  const originalBuf = await fs.readFile(sourcePath);
  await storage().putObject({
    key: originalKey,
    bucket: "private",
    body: originalBuf,
    mimeType: source.mimeType || "video/mp4",
  });

  let previewSourcePath: string | undefined;
  if (previewFile && previewFile.size > 0) {
    previewSourcePath = path.join(tmpDir, `${publicId}-preview-src${path.extname(previewFile.name) || ".mp4"}`);
    await writeIncomingFile(previewFile, previewSourcePath);
  }

  let thumbnailSourcePath: string | undefined;
  if (thumbFile && thumbFile.size > 0) {
    thumbnailSourcePath = path.join(tmpDir, `${publicId}-thumb${path.extname(thumbFile.name) || ".jpg"}`);
    await writeIncomingFile(thumbFile, thumbnailSourcePath);
  }

  const video = await prisma.video.create({
    data: {
      publicId,
      title: parsed.data.title,
      description: parsed.data.description,
      pricePaise: rupeesToPaise(parsed.data.priceRupees) || settings.defaultPricePaise,
      previewStartSec: parsed.data.previewStartSec,
      previewDurationSec: parsed.data.previewDurationSec || settings.defaultPreviewDuration,
      allowDownload: parsed.data.allowDownload,
      showOnHomepage: parsed.data.showOnHomepage,
      featured: parsed.data.featured,
      status: "DRAFT",
      publishedAt: null,
      rightsConfirmed: parsed.data.rightsConfirmed,
      processingStatus: "PROCESSING",
      processingProgress: 5,
      showRelated: parsed.data.showRelated,
      categoryId: parsed.data.categoryId || null,
      assets: {
        create: {
          kind: "ORIGINAL",
          storageKey: originalKey,
          bucket: "private",
          mimeType: source.mimeType || "video/mp4",
          sizeBytes: source.size,
        },
      },
    },
  });
  await bindPublicId(publicId, video.id);
  await writeAudit({
    adminId: auth.session!.sub,
    action: "VIDEO_CREATE",
    entityType: "Video",
    entityId: video.id,
    metadata: { publicId },
  });

  const thumbnailMode = String(form.get("thumbnailMode") || "");
  startBackgroundProcessing(video.id, {
    sourcePath,
    previewSourcePath,
    thumbnailSourcePath,
    generatePreviewFromOriginal: parsed.data.generatePreview || !previewSourcePath,
    generateThumbnailFromOriginal: thumbnailMode !== "custom" && parsed.data.generateThumbnail && !thumbnailSourcePath,
    generateThumbnailOptions: thumbnailMode !== "custom" && !thumbnailSourcePath,
    thumbnailSourceIsCustom: thumbnailMode === "custom",
    publishWhenReady: parsed.data.status === "PUBLISHED",
  });

  return NextResponse.json({
    id: video.id,
    publicId: video.publicId,
    url: `/${video.publicId}`,
    title: video.title,
    pricePaise: video.pricePaise,
    previewDurationSec: video.previewDurationSec,
    durationSec: video.durationSec,
    status: video.status,
    processingStatus: video.processingStatus,
    processingProgress: video.processingProgress,
  });
  } catch (error) {
    console.error("Video upload failed", error);
    const message = error instanceof Error ? error.message : "Upload failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
