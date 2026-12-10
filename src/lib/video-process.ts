import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { prisma } from "@/lib/db";
import {
  generatePreview,
  generateThumbnail,
  hasFfmpeg,
  probeDuration,
  removeTemp,
} from "@/lib/ffmpeg";
import { storage } from "@/lib/storage";
import { processingLabel } from "@/lib/processing-label";

export { processingLabel };

export async function processVideoAssets(
  videoId: string,
  options?: {
    sourcePath?: string;
    previewSourcePath?: string;
    thumbnailSourcePath?: string;
    generatePreviewFromOriginal?: boolean;
    generateThumbnailFromOriginal?: boolean;
  },
) {
  const video = await prisma.video.findUnique({
    where: { id: videoId },
    include: { assets: true },
  });
  if (!video) throw new Error("Video not found");

  const existingPreview = video.assets.find((a) => a.kind === "PREVIEW");
  await prisma.video.update({
    where: { id: videoId },
    data: {
      processingStatus: "PROCESSING",
      processingProgress: 10,
      processingError: null,
    },
  });

  try {
    const original = video.assets.find((a) => a.kind === "ORIGINAL");
    let sourcePath = options?.sourcePath;
    let tempOriginal = false;

    if (!sourcePath && original) {
      const obj = await storage().getObjectBuffer({
        key: original.storageKey,
        bucket: original.bucket === "public" ? "public" : "private",
      });
      sourcePath = path.join(
        os.tmpdir(),
        `orig-${videoId}${path.extname(original.storageKey) || ".mp4"}`,
      );
      await fs.promises.writeFile(sourcePath, obj.body);
      tempOriginal = true;
    }
    if (!sourcePath) throw new Error("Original video is missing.");

    const canTranscode = await hasFfmpeg();
    let durationSec = 0;
    try {
      durationSec = await probeDuration(sourcePath);
    } catch (error) {
      if (!canTranscode) {
        throw new Error(
          error instanceof Error
            ? `Could not read video duration: ${error.message}`
            : "Could not read video duration.",
        );
      }
    }
    if (!durationSec) {
      throw new Error("Video duration could not be detected. Re-upload an MP4 or WebM file.");
    }
    await prisma.video.update({
      where: { id: videoId },
      data: { durationSec, processingProgress: 35 },
    });

    const shouldPreview =
      options?.generatePreviewFromOriginal !== false || Boolean(options?.previewSourcePath);
    if (!shouldPreview && !existingPreview) {
      throw new Error("A playable preview file is required before this video can go public.");
    }

    if (shouldPreview) {
      let previewPath = options?.previewSourcePath;
      let previewDuration = video.previewDurationSec;
      if (!previewPath) {
        if (!canTranscode) {
          throw new Error(
            "FFmpeg is not available, so a preview could not be cut from the original. Upload a separate preview MP4.",
          );
        }
        const preview = await generatePreview({
          sourcePath,
          startSec: video.previewStartSec,
          durationSec: video.previewDurationSec,
        });
        previewPath = preview.path;
        previewDuration = preview.durationSec;
      } else {
        try {
          previewDuration = await probeDuration(previewPath);
        } catch {
          previewDuration = video.previewDurationSec;
        }
      }

      const previewBuf = await fs.promises.readFile(previewPath);
      if (previewBuf.length < 32) throw new Error("Generated preview file is empty.");
      const previewKey = `videos/${video.publicId}/preview-${Date.now()}.mp4`;
      await storage().putObject({
        key: previewKey,
        bucket: "public",
        body: previewBuf,
        mimeType: "video/mp4",
      });
      const stale = await prisma.videoAsset.findMany({ where: { videoId, kind: "PREVIEW" } });
      await prisma.videoAsset.create({
        data: {
          videoId,
          kind: "PREVIEW",
          storageKey: previewKey,
          bucket: "public",
          mimeType: "video/mp4",
          sizeBytes: previewBuf.length,
          durationSec: previewDuration,
        },
      });
      for (const asset of stale) {
        await storage()
          .deleteObject({
            key: asset.storageKey,
            bucket: asset.bucket === "public" ? "public" : "private",
          })
          .catch(() => {});
        await prisma.videoAsset.delete({ where: { id: asset.id } });
      }
      if (!options?.previewSourcePath) await removeTemp(previewPath);
      else await removeTemp(options.previewSourcePath);
    }

    await prisma.video.update({
      where: { id: videoId },
      data: { processingProgress: 70 },
    });

    const hasThumb = video.assets.some((a) => a.kind === "THUMBNAIL");
    if (!hasThumb || options?.generateThumbnailFromOriginal || options?.thumbnailSourcePath) {
      const thumbPath =
        options?.thumbnailSourcePath ||
        (canTranscode
          ? await generateThumbnail({
              sourcePath,
              atSec: Math.min(Math.max(video.previewStartSec, 1), Math.max(durationSec - 1, 0)),
            })
          : null);
      if (thumbPath) {
        const thumbBuf = await fs.promises.readFile(thumbPath);
        const thumbKey = `videos/${video.publicId}/thumbnail.jpg`;
        await storage().putObject({
          key: thumbKey,
          bucket: "public",
          body: thumbBuf,
          mimeType: "image/jpeg",
        });
        await prisma.videoAsset.deleteMany({ where: { videoId, kind: "THUMBNAIL" } });
        await prisma.videoAsset.create({
          data: {
            videoId,
            kind: "THUMBNAIL",
            storageKey: thumbKey,
            bucket: "public",
            mimeType: "image/jpeg",
            sizeBytes: thumbBuf.length,
          },
        });
        if (!options?.thumbnailSourcePath) await removeTemp(thumbPath);
      }
    }

    const ready = await prisma.video.findUnique({
      where: { id: videoId },
      include: { assets: true },
    });
    if (!ready?.assets.some((a) => a.kind === "PREVIEW")) {
      throw new Error("Preview file was not stored. The video cannot be published yet.");
    }

    await prisma.video.update({
      where: { id: videoId },
      data: {
        processingStatus: "READY",
        processingProgress: 100,
        processingError: null,
        status: video.status === "DRAFT" ? video.status : video.status,
        publishedAt:
          video.status === "PUBLISHED" ? video.publishedAt || new Date() : video.publishedAt,
      },
    });

    if (tempOriginal && sourcePath) await removeTemp(sourcePath);
  } catch (error) {
    const stillHasPreview = (await prisma.videoAsset.findFirst({
      where: { videoId, kind: "PREVIEW" },
    })) != null;
    await prisma.video.update({
      where: { id: videoId },
      data: {
        processingStatus: stillHasPreview ? "READY" : "FAILED",
        processingError: error instanceof Error ? error.message : "Processing failed",
        processingProgress: stillHasPreview ? 100 : 0,
      },
    });
    throw error;
  }
}

export function startBackgroundProcessing(
  videoId: string,
  options?: Parameters<typeof processVideoAssets>[1],
) {
  setTimeout(() => {
    processVideoAssets(videoId, options).catch((error) => {
      console.error("Video processing failed", videoId, error);
    });
  }, 25);
}

