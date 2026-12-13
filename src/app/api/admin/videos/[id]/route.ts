import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { revalidatePath } from "next/cache";
import type { VideoAsset } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireAdminApi, requireDatabase } from "@/lib/admin-api";
import { writeAudit } from "@/lib/audit";
import { releaseVideoFromPublicId } from "@/lib/short-id";
import { rupeesToPaise } from "@/lib/utils";
import { startBackgroundProcessing } from "@/lib/video-process";
import { processingLabel } from "@/lib/processing-label";
import { storage } from "@/lib/storage";
import { assetUrl, isCustomThumbnailKey, selectedThumbnailOptionId, thumbnailOptions } from "@/lib/video-view";
import { ALLOWED_IMAGE_TYPES, ALLOWED_VIDEO_TYPES } from "@/lib/validation";
import { resolveAdminVideoSource, writeIncomingFile } from "@/lib/write-incoming-file";

export const maxDuration = 300;

function serializeVideo(video: {
  id: string;
  publicId: number;
  title: string;
  description: string;
  pricePaise: number;
  durationSec: number;
  previewStartSec: number;
  previewDurationSec: number;
  allowDownload: boolean;
  showOnHomepage: boolean;
  featured: boolean;
  showRelated: boolean;
  status: string;
  processingStatus: string;
  processingProgress: number;
  processingError: string | null;
  categoryId: string | null;
  assets?: VideoAsset[];
}) {
  const assets = video.assets || [];
  return {
    id: video.id,
    publicId: video.publicId,
    title: video.title,
    description: video.description,
    pricePaise: video.pricePaise,
    durationSec: video.durationSec,
    previewStartSec: video.previewStartSec,
    previewDurationSec: video.previewDurationSec,
    allowDownload: video.allowDownload,
    showOnHomepage: video.showOnHomepage,
    featured: video.featured,
    showRelated: video.showRelated,
    status: video.status,
    processingStatus: video.processingStatus,
    processingLabel: processingLabel(video.processingStatus),
    processingProgress: video.processingProgress,
    processingError: video.processingError,
    categoryId: video.categoryId,
    url: `/${video.publicId}`,
    thumbnailUrl: assetUrl(assets, "THUMBNAIL", 86400),
    thumbnailCustom: assets.some((asset) => asset.kind === "THUMBNAIL" && isCustomThumbnailKey(asset.storageKey)),
    previewUrl: assetUrl(assets, "PREVIEW", 3600),
    originalUrl: assetUrl(assets, "ORIGINAL", 300),
    hasPreview: assets.some((asset) => asset.kind === "PREVIEW"),
    hasOriginal: assets.some((asset) => asset.kind === "ORIGINAL"),
    thumbnailOptions: thumbnailOptions(assets),
    selectedOptionId: selectedThumbnailOptionId(assets),
  };
}

function publishBlocker(video: {
  processingStatus: string;
  assets: Array<{ kind: string }>;
}) {
  if (video.processingStatus !== "READY") {
    return "Publishing is blocked until processing finishes successfully.";
  }
  if (!video.assets.some((asset) => asset.kind === "PREVIEW")) {
    return "A playable preview is required before publishing.";
  }
  if (!video.assets.some((asset) => asset.kind === "THUMBNAIL")) {
    return "A thumbnail is required before publishing.";
  }
  return null;
}

function bumpHomepage(publicId: number) {
  try {
    revalidatePath("/");
    revalidatePath(`/${publicId}`);
    revalidatePath("/admin/videos");
  } catch {
    // Ignore missing request store; pages are force-dynamic.
  }
}

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;
  const dbError = requireDatabase();
  if (dbError) return dbError;
  const { id } = await context.params;
  const video = await prisma.video.findUnique({
    where: { id },
    include: { assets: true, category: true },
  });
  if (!video) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ video: serializeVideo(video) });
}

async function writeTemp(file: File, suffix: string) {
  const ext = path.extname(file.name) || suffix;
  const tmp = path.join(os.tmpdir(), "masalacorn", `${Date.now()}-${Math.random().toString(16).slice(2)}${ext}`);
  await writeIncomingFile(file, tmp);
  return tmp;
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
  const video = await prisma.video.findUnique({
    where: { id },
    include: { assets: true },
  });
  if (!video) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const contentType = request.headers.get("content-type") || "";
  if (contentType.includes("multipart/form-data")) {
    const form = await request.formData();
    const action = String(form.get("action") || "update");
    if (action === "retry-processing") {
      startBackgroundProcessing(id, { generatePreviewFromOriginal: true, generateThumbnailFromOriginal: true, generateThumbnailOptions: false });
      return NextResponse.json({ ok: true, processingStatus: "PROCESSING" });
    }
    if (action === "replace-video" || action === "replace-thumbnail") {
      const file = form.get(action === "replace-video" ? "video" : "thumbnail") as File | null;
      if (!file) return NextResponse.json({ error: "File required" }, { status: 400 });
      if (action === "replace-video") {
        const tmp = await writeTemp(file, ".mp4");
        const key = `videos/${video.publicId}/original-${Date.now()}${path.extname(file.name) || ".mp4"}`;
        await storage().putObject({
          key,
          bucket: "private",
          body: await fs.readFile(tmp),
          mimeType: file.type || "video/mp4",
        });
        await prisma.videoAsset.deleteMany({ where: { videoId: id, kind: "ORIGINAL" } });
        await prisma.videoAsset.create({
          data: {
            videoId: id,
            kind: "ORIGINAL",
            storageKey: key,
            bucket: "private",
            mimeType: file.type || "video/mp4",
            sizeBytes: file.size,
          },
        });
        startBackgroundProcessing(id, { sourcePath: tmp, generatePreviewFromOriginal: true });
        return NextResponse.json({ ok: true });
      }
      const key = `videos/${video.publicId}/thumbnail-custom-${Date.now()}.jpg`;
      const body = Buffer.from(await file.arrayBuffer());
      await storage().putObject({ key, bucket: "public", body, mimeType: file.type || "image/jpeg" });
      const stored = await storage().getObjectBuffer({ key, bucket: "public" });
      if (stored.sizeBytes < 32) {
        return NextResponse.json({ error: "Thumbnail was not stored." }, { status: 500 });
      }
      await prisma.videoAsset.deleteMany({ where: { videoId: id, kind: "THUMBNAIL" } });
      await prisma.videoAsset.create({
        data: {
          videoId: id,
          kind: "THUMBNAIL",
          storageKey: key,
          bucket: "public",
          mimeType: file.type || "image/jpeg",
          sizeBytes: stored.sizeBytes,
        },
      });
      bumpHomepage(video.publicId);
      return NextResponse.json({ ok: true });
    }

    const data: Record<string, unknown> = {};
    const title = form.get("title");
    const description = form.get("description");
    const priceRupees = form.get("priceRupees");
    const previewStartSec = form.get("previewStartSec");
    const previewDurationSec = form.get("previewDurationSec");
    const categoryId = form.get("categoryId");
    const status = form.get("status");
    if (typeof title === "string" && title.trim()) data.title = title.trim();
    if (typeof description === "string") data.description = description;
    if (priceRupees != null && String(priceRupees) !== "") {
      data.pricePaise = rupeesToPaise(Number(priceRupees));
    }
    if (previewStartSec != null && String(previewStartSec) !== "") {
      data.previewStartSec = Number(previewStartSec);
    }
    if (previewDurationSec != null && String(previewDurationSec) !== "") {
      data.previewDurationSec = Number(previewDurationSec);
    }
    const durationSec = form.get("durationSec");
    const width = form.get("width");
    const height = form.get("height");
    if (durationSec != null && String(durationSec) !== "") data.durationSec = Math.round(Number(durationSec));
    if (width != null && String(width) !== "") data.width = Math.round(Number(width));
    if (height != null && String(height) !== "") data.height = Math.round(Number(height));
    if (form.has("allowDownload")) data.allowDownload = form.get("allowDownload") === "true" || form.get("allowDownload") === "on";
    if (form.has("showOnHomepage")) data.showOnHomepage = form.get("showOnHomepage") === "true" || form.get("showOnHomepage") === "on";
    if (form.has("featured")) data.featured = form.get("featured") === "true" || form.get("featured") === "on";
    if (form.has("showRelated")) data.showRelated = form.get("showRelated") === "true" || form.get("showRelated") === "on";
    if (typeof categoryId === "string") data.categoryId = categoryId || null;
    if (typeof status === "string" && status) {
      if (status === "PUBLISHED") {
        const blocker = publishBlocker({
          processingStatus: video.processingStatus,
          assets: video.assets,
        });
        if (blocker) return NextResponse.json({ error: blocker }, { status: 400 });
        data.status = status;
        if (video.status !== "PUBLISHED") data.publishedAt = new Date();
      } else {
        data.status = status;
      }
    }

    const previewFile = form.get("previewFile") as File | null;
    const thumbFile = form.get("thumbnail") as File | null;
    const thumbnailMode = String(form.get("thumbnailMode") || (form.get("generateThumbnail") === "false" ? "custom" : "auto"));
    let sourcePath: string | undefined;
    let previewSourcePath: string | undefined;
    let thumbnailSourcePath: string | undefined;
    let replaceOriginal = false;

    const incoming = await resolveAdminVideoSource(form, auth.session!.sub);
    if (incoming) {
      if (incoming.mimeType && !ALLOWED_VIDEO_TYPES.has(incoming.mimeType) && !incoming.filename.match(/\.(mp4|webm|mov|mkv)$/i)) {
        return NextResponse.json({ error: "Unsupported video type." }, { status: 400 });
      }
      sourcePath = incoming.sourcePath;
      const key = `videos/${video.publicId}/original-${Date.now()}${path.extname(incoming.filename) || ".mp4"}`;
      await storage().putObject({
        key,
        bucket: "private",
        body: await fs.readFile(sourcePath),
        mimeType: incoming.mimeType || "video/mp4",
      });
      await prisma.videoAsset.deleteMany({ where: { videoId: id, kind: "ORIGINAL" } });
      await prisma.videoAsset.create({
        data: {
          videoId: id,
          kind: "ORIGINAL",
          storageKey: key,
          bucket: "private",
          mimeType: incoming.mimeType || "video/mp4",
          sizeBytes: incoming.size,
        },
      });
      replaceOriginal = true;
    }

    if (previewFile && previewFile.size > 0) {
      previewSourcePath = await writeTemp(previewFile, ".mp4");
    }

    if (thumbFile && thumbFile.size > 0) {
      if (thumbFile.type && !ALLOWED_IMAGE_TYPES.has(thumbFile.type)) {
        return NextResponse.json({ error: "Invalid thumbnail image." }, { status: 400 });
      }
      thumbnailSourcePath = await writeTemp(thumbFile, ".jpg");
    }

    const previewChanged =
      (data.previewStartSec != null && Number(data.previewStartSec) !== video.previewStartSec) ||
      (data.previewDurationSec != null && Number(data.previewDurationSec) !== video.previewDurationSec);

    const updated = await prisma.video.update({
      where: { id },
      data,
      include: { assets: true },
    });

    const hasThumb = video.assets.some((asset) => asset.kind === "THUMBNAIL");
    const hadCustom = video.assets.some(
      (asset) => asset.kind === "THUMBNAIL" && isCustomThumbnailKey(asset.storageKey),
    );
    const wantAutoThumb = thumbnailMode === "auto" && !thumbnailSourcePath;
    const regenerateAutoThumb =
      wantAutoThumb && (previewChanged || !hasThumb || (hadCustom && !thumbnailSourcePath));
    const hasOriginal = replaceOriginal || video.assets.some((asset) => asset.kind === "ORIGINAL");
    if (thumbnailSourcePath && !hasOriginal) {
      const bodyBuf = await fs.readFile(thumbnailSourcePath);
      const ext = path.extname(thumbnailSourcePath) || ".jpg";
      const key = `videos/${video.publicId}/thumbnail${thumbnailMode === "custom" ? "-custom" : ""}-${Date.now()}${ext}`;
      await storage().putObject({
        key,
        bucket: "public",
        body: bodyBuf,
        mimeType: thumbFile?.type || "image/jpeg",
      });
      await prisma.videoAsset.deleteMany({ where: { videoId: id, kind: "THUMBNAIL" } });
      await prisma.videoAsset.create({
        data: {
          videoId: id,
          kind: "THUMBNAIL",
          storageKey: key,
          bucket: "public",
          mimeType: thumbFile?.type || "image/jpeg",
          sizeBytes: bodyBuf.length,
        },
      });
    }
    const shouldProcess =
      hasOriginal &&
      (replaceOriginal ||
        Boolean(previewSourcePath) ||
        previewChanged ||
        Boolean(thumbnailSourcePath) ||
        regenerateAutoThumb);
    if (shouldProcess) {
      startBackgroundProcessing(id, {
        sourcePath,
        previewSourcePath,
        thumbnailSourcePath,
        generatePreviewFromOriginal: Boolean(previewSourcePath) ? false : replaceOriginal || previewChanged,
        generateThumbnailFromOriginal: Boolean(thumbnailSourcePath) ? false : regenerateAutoThumb,
        generateThumbnailOptions: false,
        thumbnailSourceIsCustom: thumbnailMode === "custom",
      });
    }

    await writeAudit({
      adminId: auth.session!.sub,
      action: "VIDEO_UPDATE",
      entityType: "Video",
      entityId: id,
      metadata: { publicId: video.publicId },
    });
    bumpHomepage(video.publicId);
    const fresh = await prisma.video.findUnique({ where: { id }, include: { assets: true } });
    return NextResponse.json({ video: serializeVideo(fresh || updated), publicId: video.publicId });
  }

  const body = await request.json().catch(() => ({}));
  if (body.action === "process-preview") {
    if (!video.assets.some((asset) => asset.kind === "ORIGINAL")) {
      return NextResponse.json({ error: "Upload the original video first." }, { status: 400 });
    }
    const previewStartSec =
      body.previewStartSec != null ? Number(body.previewStartSec) : video.previewStartSec;
    const previewDurationSec =
      body.previewDurationSec != null ? Number(body.previewDurationSec) : video.previewDurationSec;
    await prisma.video.update({
      where: { id },
      data: { previewStartSec, previewDurationSec },
    });
    const customThumb = video.assets.some(
      (asset) => asset.kind === "THUMBNAIL" && isCustomThumbnailKey(asset.storageKey),
    );
    startBackgroundProcessing(id, {
      generatePreviewFromOriginal: true,
      generateThumbnailFromOriginal: body.generateThumbnail !== false && !customThumb,
      generateThumbnailOptions: false,
    });
    return NextResponse.json({ ok: true, processingStatus: "PROCESSING" });
  }
  if (body.action === "retry-processing") {
    startBackgroundProcessing(id, { generatePreviewFromOriginal: true, generateThumbnailFromOriginal: true, generateThumbnailOptions: false });
    return NextResponse.json({ ok: true, processingStatus: "PROCESSING" });
  }
  if (body.action === "regenerate-thumbnails") {
    startBackgroundProcessing(id, {
      generatePreviewFromOriginal: !video.assets.some((asset) => asset.kind === "PREVIEW"),
      generateThumbnailOptions: false,
      generateThumbnailFromOriginal: true,
    });
    return NextResponse.json({ ok: true, processingStatus: "PROCESSING" });
  }
  if (body.action === "select-thumbnail") {
    const option = await prisma.videoAsset.findFirst({
      where: { id: String(body.assetId || ""), videoId: id, kind: "THUMBNAIL_OPTION" },
    });
    if (!option) return NextResponse.json({ error: "Thumbnail option not found." }, { status: 400 });
    await prisma.videoAsset.deleteMany({ where: { videoId: id, kind: "THUMBNAIL" } });
    await prisma.videoAsset.create({
      data: {
        videoId: id,
        kind: "THUMBNAIL",
        storageKey: option.storageKey,
        bucket: option.bucket,
        mimeType: option.mimeType,
        sizeBytes: option.sizeBytes,
      },
    });
    bumpHomepage(video.publicId);
    const updatedSelection = await prisma.video.findUnique({
      where: { id },
      include: { assets: true },
    });
    return NextResponse.json({ video: serializeVideo(updatedSelection!) });
  }

  const data: Record<string, unknown> = {};
  if (body.title) data.title = body.title;
  if (body.description != null) data.description = body.description;
  if (body.priceRupees != null) data.pricePaise = rupeesToPaise(Number(body.priceRupees));
  if (body.previewStartSec != null) data.previewStartSec = Number(body.previewStartSec);
  if (body.previewDurationSec != null) data.previewDurationSec = Number(body.previewDurationSec);
  if (body.allowDownload != null) data.allowDownload = Boolean(body.allowDownload);
  if (body.showOnHomepage != null) data.showOnHomepage = Boolean(body.showOnHomepage);
  if (body.featured != null) data.featured = Boolean(body.featured);
  if (body.showRelated != null) data.showRelated = Boolean(body.showRelated);
  if (body.categoryId !== undefined) data.categoryId = body.categoryId || null;
  if (body.status) {
    if (body.status === "PUBLISHED") {
      const blocker = publishBlocker(video);
      if (blocker) return NextResponse.json({ error: blocker }, { status: 400 });
      if (!body.rightsConfirmed && !video.rightsConfirmed) {
        return NextResponse.json(
          { error: "Distribution rights must be confirmed before publishing." },
          { status: 400 },
        );
      }
      data.status = body.status;
      data.rightsConfirmed = true;
      if (video.status !== "PUBLISHED") data.publishedAt = new Date();
    } else {
      data.status = body.status;
    }
  }
  const updated = await prisma.video.update({ where: { id }, data, include: { assets: true } });
  if (body.regeneratePreview) {
    startBackgroundProcessing(id, { generatePreviewFromOriginal: true });
  }
  await writeAudit({
    adminId: auth.session!.sub,
    action: "VIDEO_UPDATE",
    entityType: "Video",
    entityId: id,
  });
  bumpHomepage(video.publicId);
  return NextResponse.json({ video: serializeVideo(updated) });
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
  const video = await prisma.video.findUnique({ where: { id } });
  if (!video) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await prisma.video.delete({ where: { id } });
  await releaseVideoFromPublicId(video.publicId);
  bumpHomepage(video.publicId);
  await writeAudit({
    adminId: auth.session!.sub,
    action: "VIDEO_DELETE",
    entityType: "Video",
    entityId: id,
    metadata: { publicId: video.publicId, reused: false },
  });
  return NextResponse.json({ ok: true });
}
