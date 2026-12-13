import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import {
  generatePreview,
  generateSuitableThumbnail,
  hasFfmpeg,
  probeVideo,
  removeTemp,
} from "@/lib/ffmpeg";
import { storage } from "@/lib/storage";
import { processingLabel } from "@/lib/processing-label";

export { processingLabel };

function safeRevalidatePath(pathname: string) {
  try {
    revalidatePath(pathname);
  } catch {
    // Background processing runs after the request store is gone.
  }
}

async function storePublicFile(key: string, filePath: string, mimeType: string) {
  const body = await fs.promises.readFile(filePath);
  if (body.length < 32) throw new Error(`Generated file is empty: ${key}`);
  await storage().putObject({ key, bucket: "public", body, mimeType });
  const ok = await storage().exists({ key, bucket: "public" });
  if (!ok) throw new Error(`Stored file is not readable: ${key}`);
  return body.length;
}

function isValidImageBuffer(body: Buffer) {
  if (body.length < 32) return false;
  const jpeg = body[0] === 0xff && body[1] === 0xd8;
  const png = body[0] === 0x89 && body[1] === 0x50 && body[2] === 0x4e && body[3] === 0x47;
  const webp = body.toString("ascii", 0, 4) === "RIFF" && body.toString("ascii", 8, 12) === "WEBP";
  return jpeg || png || webp;
}

async function assertReadableImage(key: string, bucket: "public" | "private") {
  const exists = await storage().exists({ key, bucket });
  if (!exists) throw new Error(`Thumbnail is missing from storage: ${key}`);
  const stored = await storage().getObjectBuffer({ key, bucket });
  if (!isValidImageBuffer(stored.body)) {
    throw new Error("Thumbnail was stored but is not a readable image.");
  }
  return stored.sizeBytes;
}

function imageMimeFor(filePath: string) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".webp") return "image/webp";
  return "image/jpeg";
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
    thumbnailSourceIsCustom?: boolean;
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
      Boolean(options?.previewSourcePath) ||
      options?.generatePreviewFromOriginal === true ||
      (!existingPreview && options?.generatePreviewFromOriginal !== false);
    if (!shouldPreview && !existingPreview) {
      throw new Error("A playable preview file is required before this video can go public.");
    }

    let previewPath: string | undefined;
    if (shouldPreview) {
      previewPath = options?.previewSourcePath;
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
    }

    await prisma.video.update({
      where: { id: videoId },
      data: { processingProgress: 55 },
    });

    const customThumb = options?.thumbnailSourcePath;
    const existingThumb = video.assets.find((a) => a.kind === "THUMBNAIL");
    const wantAutoThumb = !customThumb && options?.generateThumbnailFromOriginal !== false;
    let selectedKey: string | null = null;
    let selectedSize = 0;
    let selectedMime = "image/jpeg";
    if (existingThumb && !wantAutoThumb && !customThumb) {
      try {
        selectedSize = await assertReadableImage(
          existingThumb.storageKey,
          existingThumb.bucket === "public" ? "public" : "private",
        );
        selectedKey = existingThumb.storageKey;
        selectedMime = existingThumb.mimeType;
      } catch {
        selectedKey = null;
      }
    }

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

    if (customThumb) {
      const ext = path.extname(customThumb).toLowerCase() || ".jpg";
      selectedMime = imageMimeFor(customThumb);
      const tag = options?.thumbnailSourceIsCustom ? "thumbnail-custom" : "thumbnail";
      selectedKey = `videos/${video.publicId}/${tag}-${Date.now()}${ext}`;
      selectedSize = await storePublicFile(selectedKey, customThumb, selectedMime);
      await removeTemp(customThumb);
    } else if (wantAutoThumb || !selectedKey) {
      if (!canTranscode) {
        throw new Error(
          "FFmpeg is not available, so a thumbnail could not be generated. Upload a custom thumbnail.",
        );
      }
      let thumbSource = previewPath;
      let thumbStart = 0;
      let thumbSpan = video.previewDurationSec;
      let cleanupThumbSource = false;
      if (!thumbSource) {
        const latestPreview = await prisma.videoAsset.findFirst({
          where: { videoId, kind: "PREVIEW" },
          orderBy: { createdAt: "desc" },
        });
        if (latestPreview) {
          const obj = await storage().getObjectBuffer({
            key: latestPreview.storageKey,
            bucket: latestPreview.bucket === "public" ? "public" : "private",
          });
          thumbSource = path.join(os.tmpdir(), `prev-thumb-${videoId}.mp4`);
          await fs.promises.writeFile(thumbSource, obj.body);
          cleanupThumbSource = true;
          thumbSpan = latestPreview.durationSec || video.previewDurationSec;
          thumbStart = 0;
        } else {
          thumbSource = sourcePath;
          thumbStart = video.previewStartSec;
          thumbSpan = video.previewDurationSec || Math.min(5, meta.durationSec || 5);
        }
      }
      if (!thumbSource) {
        throw new Error("A video file is required to generate a thumbnail.");
      }
      const generated = await generateSuitableThumbnail({
        sourcePath: thumbSource,
        startSec: thumbStart,
        durationSec: thumbSpan,
      });
      selectedKey = `videos/${video.publicId}/thumbnail-${Date.now()}.jpg`;
      selectedMime = "image/jpeg";
      selectedSize = await storePublicFile(selectedKey, generated.path, selectedMime);
      await removeTemp(generated.path);
      if (cleanupThumbSource) await removeTemp(thumbSource);
    }

    if (previewPath) await removeTemp(previewPath);

    if (!selectedKey) {
      throw new Error("A thumbnail could not be generated. Upload a JPEG thumbnail and retry.");
    }

    await assertReadableImage(selectedKey, "public");

    const staleThumb = await prisma.videoAsset.findMany({ where: { videoId, kind: "THUMBNAIL" } });
    const alreadyRow = staleThumb.find((asset) => asset.storageKey === selectedKey);
    if (!alreadyRow) {
      await prisma.videoAsset.create({
        data: {
          videoId,
          kind: "THUMBNAIL",
          storageKey: selectedKey,
          bucket: "public",
          mimeType: selectedMime,
          sizeBytes: selectedSize,
        },
      });
    }
    for (const asset of staleThumb) {
      if (asset.storageKey !== selectedKey) {
        await storage()
          .deleteObject({
            key: asset.storageKey,
            bucket: asset.bucket === "public" ? "public" : "private",
          })
          .catch(() => {});
      }
      if (asset.storageKey !== selectedKey) {
        await prisma.videoAsset.delete({ where: { id: asset.id } }).catch(() => {});
      }
    }

    const ready = await prisma.video.findUnique({
      where: { id: videoId },
      include: { assets: true },
    });
    if (!ready?.assets.some((a) => a.kind === "PREVIEW")) {
      throw new Error("Preview file was not stored. The video cannot be published yet.");
    }
    const readyThumb = ready.assets.find((a) => a.kind === "THUMBNAIL");
    if (!readyThumb) {
      throw new Error("Thumbnail was not stored. The video cannot be published yet.");
    }
    await assertReadableImage(
      readyThumb.storageKey,
      readyThumb.bucket === "public" ? "public" : "private",
    );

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
    safeRevalidatePath("/");
    safeRevalidatePath(`/${video.publicId}`);
    safeRevalidatePath("/admin/videos");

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

type ProcessOptions = Parameters<typeof processVideoAssets>[1];
const pendingProcess = new Map<string, ProcessOptions[]>();
const runningProcess = new Set<string>();

function isPreviewOnly(options?: ProcessOptions) {
  return Boolean(
    options &&
      !options.sourcePath &&
      !options.previewSourcePath &&
      !options.thumbnailSourcePath &&
      options.generatePreviewFromOriginal,
  );
}

function enqueueProcessing(videoId: string, options?: ProcessOptions) {
  const queue = pendingProcess.get(videoId) || [];
  const last = queue[queue.length - 1];
  if (last && isPreviewOnly(last) && isPreviewOnly(options)) {
    queue[queue.length - 1] = options;
  } else {
    queue.push(options);
  }
  pendingProcess.set(videoId, queue);
}

async function pumpProcessing(videoId: string) {
  if (runningProcess.has(videoId)) return;
  runningProcess.add(videoId);
  try {
    while (true) {
      const queue = pendingProcess.get(videoId);
      if (!queue?.length) {
        pendingProcess.delete(videoId);
        break;
      }
      const options = queue.shift();
      try {
        await processVideoAssets(videoId, options);
      } catch (error) {
        console.error("Video processing failed", videoId, error);
      }
    }
  } finally {
    runningProcess.delete(videoId);
    if (pendingProcess.get(videoId)?.length) void pumpProcessing(videoId);
  }
}

export function startBackgroundProcessing(videoId: string, options?: ProcessOptions) {
  enqueueProcessing(videoId, options);
  setTimeout(() => {
    void pumpProcessing(videoId);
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
        generateThumbnailOptions: false,
        generateThumbnailFromOriginal: true,
      }).catch((error) => {
        console.error("Thumbnail repair failed", video.id, error);
      });
    }, queued * 1500);
  }
  return { queued };
}
