import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAdminApi, requireDatabase } from "@/lib/admin-api";
import { writeAudit } from "@/lib/audit";
import { releaseVideoFromPublicId } from "@/lib/short-id";
import { rupeesToPaise } from "@/lib/utils";
import { startBackgroundProcessing } from "@/lib/video-process";
import { storage } from "@/lib/storage";
import fs from "node:fs/promises";
import path from "node:path";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;
  const dbError = requireDatabase();
  if (dbError) return dbError;
  const { id } = await context.params;
  const video = await prisma.video.findUnique({ where: { id } });
  if (!video) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const contentType = request.headers.get("content-type") || "";
  if (contentType.includes("multipart/form-data")) {
    const form = await request.formData();
    const action = String(form.get("action") || "update");
    if (action === "replace-video") {
      const file = form.get("video") as File | null;
      if (!file) return NextResponse.json({ error: "Video required" }, { status: 400 });
      const tmp = path.join(process.cwd(), "storage", "tmp", `${video.publicId}-replace.mp4`);
      await fs.mkdir(path.dirname(tmp), { recursive: true });
      await fs.writeFile(tmp, Buffer.from(await file.arrayBuffer()));
      const key = `videos/${video.publicId}/original.mp4`;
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
          mimeType: "video/mp4",
          sizeBytes: file.size,
        },
      });
      startBackgroundProcessing(id, { sourcePath: tmp });
      return NextResponse.json({ ok: true });
    }
    if (action === "replace-thumbnail") {
      const file = form.get("thumbnail") as File | null;
      if (!file) return NextResponse.json({ error: "Image required" }, { status: 400 });
      const key = `videos/${video.publicId}/thumbnail.jpg`;
      const body = Buffer.from(await file.arrayBuffer());
      await storage().putObject({ key, bucket: "public", body, mimeType: file.type || "image/jpeg" });
      await prisma.videoAsset.deleteMany({ where: { videoId: id, kind: "THUMBNAIL" } });
      await prisma.videoAsset.create({
        data: {
          videoId: id,
          kind: "THUMBNAIL",
          storageKey: key,
          bucket: "public",
          mimeType: file.type || "image/jpeg",
          sizeBytes: body.length,
        },
      });
      return NextResponse.json({ ok: true });
    }
  }

  const body = await request.json().catch(() => ({}));
  const data: Record<string, unknown> = {};
  if (body.title) data.title = body.title;
  if (body.description != null) data.description = body.description;
  if (body.priceRupees != null) data.pricePaise = rupeesToPaise(Number(body.priceRupees));
  if (body.previewStartSec != null) data.previewStartSec = Number(body.previewStartSec);
  if (body.previewDurationSec != null) data.previewDurationSec = Number(body.previewDurationSec);
  if (body.allowDownload != null) data.allowDownload = Boolean(body.allowDownload);
  if (body.showOnHomepage != null) data.showOnHomepage = Boolean(body.showOnHomepage);
  if (body.featured != null) data.featured = Boolean(body.featured);
  if (body.status) {
    data.status = body.status;
    if (body.status === "PUBLISHED") data.publishedAt = new Date();
  }
  const updated = await prisma.video.update({ where: { id }, data });
  if (body.regeneratePreview) {
    startBackgroundProcessing(id, { generatePreviewFromOriginal: true });
  }
  await writeAudit({
    adminId: auth.session!.sub,
    action: "VIDEO_UPDATE",
    entityType: "Video",
    entityId: id,
  });
  return NextResponse.json({ video: updated });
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
  await writeAudit({
    adminId: auth.session!.sub,
    action: "VIDEO_DELETE",
    entityType: "Video",
    entityId: id,
    metadata: { publicId: video.publicId, reused: false },
  });
  return NextResponse.json({ ok: true });
}
