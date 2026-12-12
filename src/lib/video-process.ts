import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import {
  generatePreview,
  generateThumbnail,
  generateThumbnailOptions,
  hasFfmpeg,
  pickDefaultThumbnail,
  probeVideo,
  removeTemp,
} from "@/lib/ffmpeg";
import { storage } from "@/lib/storage";
import { processingLabel } from "@/lib/processing-label";

export { processingLabel };

async function storePublicFile(key: string, filePath: string, mimeType: string) {
  const body = await fs.promises.readFile(filePath);
  if (body.length < 32) throw new Error(`Generated file is empty: ${key}`);
  await storage().putObject({ key, bucket: "public", body, mimeType });
  const ok = await storage().exists({ key, bucket: "public" });
  if (!ok) throw new Error(`Stored file is not readable: ${key}`);
  return body.length;
}

export async function processVideoAssets(
  videoId: string,
  options?: {
    sourcePath?: string;
    previewSourcePath?: string;
    thumbnailSourcePath?: string;
    generatePreviewFromOriginal?: boolean;
    generateThumbnailFromOriginal?: boolean;
    generateThumbnailOptions?: boolean;
    publishWhenReady?: boolean;
    selectThumbnailAtSec?: number;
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
    const meta = await probeVideo(sourcePath).catch((error) => {
      if (!canTranscode) {
        throw new Error(
          error instanceof Error
            ? `Could not read video duration: ${error.message}`
            : "Could not read video duration.",
        );
      }
      return { durationSec: 0, width: 0, height: 0 };
    });
    if (!meta.durationSec) {
      throw new Error("Video duration could not be detected. Re-upload an MP4 or WebM file.");
    }
    await prisma.video.update({
      where: { id: videoId },
      data: {
        durationSec: meta.durationSec,
        width: meta.width,
        height: meta.height,
        processingProgress: 30,
      },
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
      } else if (canTranscode) {
        const remuxed = await generatePreview({
          sourcePath: previewPath,
          startSec: 0,
          durationSec: video.previewDurationSec,
        });
        await removeTemp(previewPath);
        previewPath = remuxed.path;
        previewDuration = remuxed.durationSec;
      } else {
        try {
          previewDuration = (await probeVideo(previewPath)).durationSec || video.previewDurationSec;
        } catch {
          previewDuration = video.previewDurationSec;
        }
      }

      const previewKey = `videos/${video.publicId}/preview-${Date.now()}.mp4`;
      const previewSize = await storePublicFile(previewKey, previewPath, "video/mp4");
      const stale = await prisma.videoAsset.findMany({ where: { videoId, kind: "PREVIEW" } });
      await prisma.videoAsset.create({
        data: {
          videoId,
          kind: "PREVIEW",
          storageKey: previewKey,
          bucket: "public",
          mimeType: "video/mp4",
          sizeBytes: previewSize,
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
      await removeTemp(previewPath);
    }

    await prisma.video.update({
      where: { id: videoId },
      data: { processingProgress: 55 },
    });

    const wantOptions = options?.generateThumbnailOptions !== false;
    const customThumb = options?.thumbnailSourcePath;
    let selectedKey: string | null = null;
    let selectedSize = 0;

    if (wantOptions && canTranscode) {
      const optionsOut = await generateThumbnailOptions({
        sourcePath,
        startSec: video.previewStartSec,
        durationSec: video.previewDurationSec,
        count: 6,
      });
      const staleOptions = await prisma.videoAsset.findMany({
        where: { videoId, kind: "THUMBNAIL_OPTION" },
      });
      for (const asset of staleOptions) {
        await storage()
          .deleteObject({
            key: asset.storageKey,
            bucket: asset.bucket === "public" ? "public" : "private",
          })
          .catch(() => {});
        await prisma.videoAsset.delete({ where: { id: asset.id } }).catch(() => {});
      }
      const defaultPick = pickDefaultThumbnail(optionsOut);
      for (const option of optionsOut) {
        const key = `videos/${video.publicId}/thumb-${Math.round(option.atSec * 10)}-${Date.now()}.jpg`;
        const size = await storePublicFile(key, option.path, "image/jpeg");
        await prisma.videoAsset.create({
          data: {
            videoId,
            kind: "THUMBNAIL_OPTION",
            storageKey: key,
            bucket: "public",
            mimeType: "image/jpeg",
            sizeBytes: size,
            atSec: Math.round(option.atSec),
            durationSec: Math.round(option.atSec),
          },
        });
        if (option.path === defaultPick.path) {
          selectedKey = key;
          selectedSize = size;
        }
        await removeTemp(option.path);
      }
    }

    if (customThumb) {
      const key = `videos/${video.publicId}/thumbnail-custom-${Date.now()}.jpg`;
      selectedSize = await storePublicFile(key, customThumb, "image/jpeg");
      selectedKey = key;
      await prisma.videoAsset.create({
        data: {
          videoId,
          kind: "THUMBNAIL_OPTION",
          storageKey: key,
          bucket: "public",
          mimeType: "image/jpeg",
          sizeBytes: selectedSize,
          atSec: 0,
        },
      });
    } else if (!selectedKey && canTranscode) {
      const thumbPath = await generateThumbnail({
        sourcePath,
        atSec: Math.min(Math.max(video.previewStartSec, 1), Math.max(meta.durationSec - 1, 0)),
      });
      selectedKey = `videos/${video.publicId}/thumbnail.jpg`;
      selectedSize = await storePublicFile(selectedKey, thumbPath, "image/jpeg");
      await removeTemp(thumbPath);
    }

    if (!selectedKey) {
      throw new Error("A thumbnail could not be generated. Upload a JPEG thumbnail and retry.");
    }

    const staleThumb = await prisma.videoAsset.findMany({ where: { videoId, kind: "THUMBNAIL" } });
    await prisma.videoAsset.create({
      data: {
        videoId,
        kind: "THUMBNAIL",
        storageKey: selectedKey,
        bucket: "public",
        mimeType: "image/jpeg",
        sizeBytes: selectedSize,
      },
    });
    for (const asset of staleThumb) {
      if (asset.storageKey !== selectedKey) {
        await storage()
          .deleteObject({
            key: asset.storageKey,
            bucket: asset.bucket === "public" ? "public" : "private",
          })
          .catch(() => {});
      }
      await prisma.videoAsset.delete({ where: { id: asset.id } }).catch(() => {});
    }

    const ready = await prisma.video.findUnique({
      where: { id: videoId },
      include: { assets: true },
    });
    if (!ready?.assets.some((a) => a.kind === "PREVIEW")) {
      throw new Error("Preview file was not stored. The video cannot be published yet.");
    }
    if (!ready.assets.some((a) => a.kind === "THUMBNAIL")) {
      throw new Error("Thumbnail was not stored. The video cannot be published yet.");
    }

    const publish =
      options?.publishWhenReady ||
      video.status === "PUBLISHED";

    await prisma.video.update({
      where: { id: videoId },
      data: {
        processingStatus: "READY",
        processingProgress: 100,
        processingError: null,
        status: publish ? "PUBLISHED" : video.status,
        publishedAt: publish
          ? video.status === "PUBLISHED"
            ? video.publishedAt
            : new Date()
          : video.publishedAt,
      },
    });
    revalidatePath("/");
    revalidatePath(`/${video.publicId}`);
    revalidatePath("/admin/videos");

    if (tempOriginal && sourcePath) await removeTemp(sourcePath);
  } catch (error) {
    await prisma.video.update({
      where: { id: videoId },
      data: {
        processingStatus: "FAILED",
        processingError: error instanceof Error ? error.message : "Processing failed",
        processingProgress: 0,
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

export async function repairMissingThumbnails() {
  const videos = await prisma.video.findMany({ include: { assets: true } });
  let queued = 0;
  for (const video of videos) {
    const hasThumb = video.assets.some((asset) => asset.kind === "THUMBNAIL");
    const hasPreview = video.assets.some((asset) => asset.kind === "PREVIEW");
    const hasOriginal = video.assets.some((asset) => asset.kind === "ORIGINAL");
    if (!hasOriginal) continue;
    if (hasThumb && hasPreview) continue;
    if (video.processingStatus === "PROCESSING" || video.processingStatus === "UPLOADING") continue;
    queued += 1;
    setTimeout(() => {
      processVideoAssets(video.id, {
        generatePreviewFromOriginal: !hasPreview,
        generateThumbnailOptions: true,
        generateThumbnailFromOriginal: true,
      }).catch((error) => {
        console.error("Thumbnail repair failed", video.id, error);
      });
    }, queued * 1500);
  }
  return { queued };
}
