import fs from "node:fs";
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

export async function processVideoAssets(videoId: string, options?: {
  sourcePath?: string;
  previewSourcePath?: string;
  thumbnailSourcePath?: string;
  generatePreviewFromOriginal?: boolean;
  generateThumbnailFromOriginal?: boolean;
}) {
  const video = await prisma.video.findUnique({
    where: { id: videoId },
    include: { assets: true },
  });
  if (!video) throw new Error("Video not found");

  await prisma.video.update({
    where: { id: videoId },
    data: { processingStatus: "PROCESSING", processingProgress: 10, processingError: null },
  });

  try {
    const original = video.assets.find((a) => a.kind === "ORIGINAL");
    let sourcePath = options?.sourcePath;
    let tempOriginal = false;
    const canTranscode = await hasFfmpeg();

    if (!canTranscode) {
      if (options?.thumbnailSourcePath) {
        const thumbBuf = await fs.promises.readFile(options.thumbnailSourcePath);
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
        await removeTemp(options.thumbnailSourcePath);
      }
      if (options?.previewSourcePath) {
        const previewBuf = await fs.promises.readFile(options.previewSourcePath);
        const previewKey = `videos/${video.publicId}/preview.mp4`;
        await storage().putObject({
          key: previewKey,
          bucket: "public",
          body: previewBuf,
          mimeType: "video/mp4",
        });
        await prisma.videoAsset.deleteMany({ where: { videoId, kind: "PREVIEW" } });
        await prisma.videoAsset.create({
          data: {
            videoId,
            kind: "PREVIEW",
            storageKey: previewKey,
            bucket: "public",
            mimeType: "video/mp4",
            sizeBytes: previewBuf.length,
          },
        });
        await removeTemp(options.previewSourcePath);
      }
      await prisma.video.update({
        where: { id: videoId },
        data: {
          processingStatus: "READY",
          processingProgress: 100,
          processingError: null,
        },
      });
      return;
    }

    if (!sourcePath && original) {
      const obj = await storage().getObjectBuffer({
        key: original.storageKey,
        bucket: "private",
      });
      sourcePath = path.join(
        process.cwd(),
        "storage",
        "tmp",
        `orig-${videoId}${path.extname(original.storageKey) || ".mp4"}`,
      );
      await fs.promises.mkdir(path.dirname(sourcePath), { recursive: true });
      await fs.promises.writeFile(sourcePath, obj.body);
      tempOriginal = true;
    }
    if (!sourcePath) throw new Error("Original video is missing.");

    let durationSec = video.durationSec;
    try {
      durationSec = await probeDuration(sourcePath);
    } catch (error) {
      console.warn("ffprobe unavailable; publishing without duration", error);
    }
    await prisma.video.update({
      where: { id: videoId },
      data: { durationSec, processingProgress: 35 },
    });

    const shouldPreview =
      options?.generatePreviewFromOriginal !== false || Boolean(options?.previewSourcePath);
    if (shouldPreview) {
      try {
        const previewInput = options?.previewSourcePath || sourcePath;
        let previewPath = options?.previewSourcePath;
        let previewDuration = video.previewDurationSec;
        if (!options?.previewSourcePath) {
          const preview = await generatePreview({
            sourcePath: previewInput,
            startSec: video.previewStartSec,
            durationSec: video.previewDurationSec,
          });
          previewPath = preview.path;
          previewDuration = preview.durationSec;
        }
        if (previewPath) {
          const previewBuf = await fs.promises.readFile(previewPath);
          const previewKey = `videos/${video.publicId}/preview.mp4`;
          await storage().putObject({
            key: previewKey,
            bucket: "public",
            body: previewBuf,
            mimeType: "video/mp4",
          });
          await prisma.videoAsset.deleteMany({
            where: { videoId, kind: "PREVIEW" },
          });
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
          if (!options?.previewSourcePath) await removeTemp(previewPath);
        }
      } catch (error) {
        console.warn("Preview generation skipped (ffmpeg missing or failed)", error);
      }
      if (options?.previewSourcePath) await removeTemp(options.previewSourcePath);
    }

    await prisma.video.update({
      where: { id: videoId },
      data: { processingProgress: 70 },
    });

    const hasThumb = video.assets.some((a) => a.kind === "THUMBNAIL");
    if (!hasThumb || options?.generateThumbnailFromOriginal || options?.thumbnailSourcePath) {
      try {
        const thumbPath =
          options?.thumbnailSourcePath ||
          (await generateThumbnail({
            sourcePath,
            atSec: Math.min(Math.max(video.previewStartSec, 1), Math.max(durationSec - 1, 0)),
          }));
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
      } catch (error) {
        console.warn("Thumbnail generation skipped (ffmpeg missing or failed)", error);
      }
    }

    await prisma.video.update({
      where: { id: videoId },
      data: {
        processingStatus: "READY",
        processingProgress: 100,
        processingError: null,
      },
    });

    if (tempOriginal && sourcePath) await removeTemp(sourcePath);
  } catch (error) {
    await prisma.video.update({
      where: { id: videoId },
      data: {
        processingStatus: "FAILED",
        processingError: error instanceof Error ? error.message : "Processing failed",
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
