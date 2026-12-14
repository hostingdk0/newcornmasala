import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import {
  FfmpegError,
  formatFfmpegLog,
  ffmpegVersion,
  fitPreviewSize,
  previewScaleFilter,
  generatePreview,
  generateSuitableThumbnail,
  generateThumbnailOptions,
  hasFfmpeg,
  pickDefaultThumbnail,
  probeVideo,
  removeTemp,
} from "@/lib/ffmpeg";
import { extForImageMime, sniffImageMime } from "@/lib/media-mime";
import { storage } from "@/lib/storage";
import { processingLabel } from "@/lib/processing-label";
import { isCustomThumbnailKey } from "@/lib/video-view";

export { processingLabel };

function safeRevalidatePath(pathname: string) {
  try {
    revalidatePath(pathname);
  } catch {
    // Background processing runs after the request store is gone.
  }
}

function bumpVideoPaths(publicId: number) {
  safeRevalidatePath("/");
  safeRevalidatePath(`/${publicId}`);
  safeRevalidatePath("/admin/videos");
}

async function setStage(
  videoId: string,
  stage: string,
  extra?: { progress?: number; error?: string | null; log?: string; status?: "PROCESSING" | "FAILED" | "READY" },
) {
  await prisma.video.update({
    where: { id: videoId },
    data: {
      processingStage: stage,
      ...(extra?.progress != null ? { processingProgress: extra.progress } : {}),
      ...(extra?.error !== undefined ? { processingError: extra.error } : {}),
      ...(extra?.log !== undefined ? { processingLog: extra.log } : {}),
      ...(extra?.status ? { processingStatus: extra.status } : {}),
    },
  });
}

function errorLog(error: unknown) {
  if (error instanceof FfmpegError) return formatFfmpegLog(error.logs);
  if (error instanceof Error) return error.stack || error.message;
  return String(error);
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
  return Boolean(sniffImageMime(body));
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

async function deleteAssetRows(
  assets: Array<{ id: string; storageKey: string; bucket: string }>,
  protectKeys: Set<string>,
) {
  for (const asset of assets) {
    if (!protectKeys.has(asset.storageKey)) {
      await storage()
        .deleteObject({
          key: asset.storageKey,
          bucket: asset.bucket === "public" ? "public" : "private",
        })
        .catch(() => {});
    }
    await prisma.videoAsset.delete({ where: { id: asset.id } }).catch(() => {});
  }
}

async function replaceThumbnailRow(
  videoId: string,
  data: {
    storageKey: string;
    bucket: string;
    mimeType: string;
    sizeBytes: number;
    atSec?: number | null;
  },
) {
  const stale = await prisma.videoAsset.findMany({ where: { videoId, kind: "THUMBNAIL" } });
  const already = stale.find((asset) => asset.storageKey === data.storageKey);
  if (!already) {
    await prisma.videoAsset.create({
      data: {
        videoId,
        kind: "THUMBNAIL",
        storageKey: data.storageKey,
        bucket: data.bucket,
        mimeType: data.mimeType,
        sizeBytes: data.sizeBytes,
        atSec: data.atSec ?? null,
      },
    });
  }
  await deleteAssetRows(
    stale.filter((asset) => asset.storageKey !== data.storageKey),
    new Set([data.storageKey]),
  );
}

async function copyPublicImage(fromKey: string, toKey: string, mimeType: string) {
  const stored = await storage().getObjectBuffer({ key: fromKey, bucket: "public" });
  const sniffed = sniffImageMime(stored.body);
  if (!sniffed) throw new Error("Thumbnail was stored but is not a readable image.");
  await storage().putObject({
    key: toKey,
    bucket: "public",
    body: stored.body,
    mimeType: sniffed || mimeType,
  });
  return stored.sizeBytes;
}

async function materializeSelectedThumbnail(
  videoId: string,
  publicId: number,
  source: {
    storageKey: string;
    bucket: string;
    mimeType: string;
    sizeBytes: number;
    atSec?: number | null;
  },
) {
  const key = `videos/${publicId}/thumbnail-${Date.now()}${extForImageMime(source.mimeType)}`;
  const size = await copyPublicImage(source.storageKey, key, source.mimeType);
  await assertReadableImage(key, "public");
  await replaceThumbnailRow(videoId, {
    storageKey: key,
    bucket: "public",
    mimeType: source.mimeType,
    sizeBytes: size,
    atSec: source.atSec ?? null,
  });
  return key;
}

async function storeGeneratedOptions(
  videoId: string,
  publicId: number,
  generated: { path: string; atSec: number }[],
) {
  const created: Array<{
    storageKey: string;
    mimeType: string;
    sizeBytes: number;
    atSec: number;
    path: string;
  }> = [];
  for (const item of generated) {
    const key = `videos/${publicId}/thumbnail-option-${Date.now()}-${Math.round(item.atSec * 1000)}.jpg`;
    const size = await storePublicFile(key, item.path, "image/jpeg");
    await assertReadableImage(key, "public");
    await prisma.videoAsset.create({
      data: {
        videoId,
        kind: "THUMBNAIL_OPTION",
        storageKey: key,
        bucket: "public",
        mimeType: "image/jpeg",
        sizeBytes: size,
        atSec: Math.round(item.atSec * 1000),
      },
    });
    created.push({
      storageKey: key,
      mimeType: "image/jpeg",
      sizeBytes: size,
      atSec: item.atSec,
      path: item.path,
    });
    await removeTemp(item.path);
  }
  return created;
}

async function resolveThumbSource(input: {
  videoId: string;
  previewPath?: string;
  sourcePath: string;
  previewStartSec: number;
  previewDurationSec: number;
}) {
  if (input.previewPath) {
    return {
      path: input.previewPath,
      startSec: 0,
      durationSec: input.previewDurationSec,
      cleanup: false,
    };
  }
  const latestPreview = await prisma.videoAsset.findFirst({
    where: { videoId: input.videoId, kind: "PREVIEW" },
    orderBy: { createdAt: "desc" },
  });
  if (latestPreview) {
    const obj = await storage().getObjectBuffer({
      key: latestPreview.storageKey,
      bucket: latestPreview.bucket === "public" ? "public" : "private",
    });
    const tempPath = path.join(os.tmpdir(), `prev-thumb-${input.videoId}-${Date.now()}.mp4`);
    await fs.promises.writeFile(tempPath, obj.body);
    return {
      path: tempPath,
      startSec: 0,
      durationSec: latestPreview.durationSec || input.previewDurationSec,
      cleanup: true,
    };
  }
  return {
    path: input.sourcePath,
    startSec: input.previewStartSec,
    durationSec: input.previewDurationSec,
    cleanup: false,
  };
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
  const existingThumb = video.assets.find((a) => a.kind === "THUMBNAIL");
  const existingIsCustom = Boolean(existingThumb && isCustomThumbnailKey(existingThumb.storageKey));
  await setStage(videoId, "probe", {
    status: "PROCESSING",
    progress: 10,
    error: null,
    log: "",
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
      return {
        durationSec: 0,
        width: 0,
        height: 0,
        displayWidth: 0,
        displayHeight: 0,
        hasAudio: false,
        videoCodec: "",
        audioCodec: null,
        pixFmt: "",
        fps: 0,
        rotation: 0,
      };
    });
    if (!meta.durationSec) {
      throw new Error("Video duration could not be detected. Re-upload an MP4 or WebM file.");
    }
    const fitted = fitPreviewSize(meta.displayWidth || meta.width || 2, meta.displayHeight || meta.height || 2);
    const version = canTranscode ? await ffmpegVersion() : "unavailable";
    await prisma.video.update({
      where: { id: videoId },
      data: {
        durationSec: Math.round(meta.durationSec),
        width: meta.displayWidth || meta.width,
        height: meta.displayHeight || meta.height,
        processingProgress: 30,
        processingStage: "preview",
        processingLog: [
          version,
          `input coded ${meta.width}x${meta.height} display ${meta.displayWidth}x${meta.displayHeight}`,
          `codec=${meta.videoCodec || "unknown"} pix=${meta.pixFmt || "unknown"} fps=${Number(meta.fps || 0).toFixed(3)} rotate=${meta.rotation} audio=${meta.audioCodec || (meta.hasAudio ? "yes" : "none")}`,
          `planned preview ${fitted.width}x${fitted.height}`,
          `vf ${previewScaleFilter(fitted.width, fitted.height)}`,
          "encoder libx264 pix_fmt=yuv420p aac-if-audio faststart threads=1",
        ].join("\n"),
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
    let previewError: unknown = null;
    if (shouldPreview) {
      try {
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
      } catch (error) {
        previewError = error;
        await setStage(videoId, "preview", {
          log: errorLog(error),
          error: error instanceof Error ? error.message : "Preview generation failed",
        });
      }
    }

    await setStage(videoId, "thumbnails", { progress: 55 });

    const latestVideo = await prisma.video.findUnique({
      where: { id: videoId },
      include: { assets: true },
    });
    const latestThumb =
      latestVideo?.assets.find((asset) => asset.kind === "THUMBNAIL") || existingThumb;
    const latestIsCustom = Boolean(
      latestThumb && isCustomThumbnailKey(latestThumb.storageKey),
    );
    const customThumb = options?.thumbnailSourcePath;
    const keepCustom = Boolean((existingIsCustom || latestIsCustom) && !customThumb);
    let preservedAutoThumb = false;
    if (!customThumb && !keepCustom && latestThumb) {
      try {
        await assertReadableImage(
          latestThumb.storageKey,
          latestThumb.bucket === "public" ? "public" : "private",
        );
        preservedAutoThumb = true;
      } catch {
        preservedAutoThumb = false;
      }
    }
    const wantOptions =
      !customThumb &&
      !keepCustom &&
      options?.generateThumbnailOptions !== false &&
      (shouldPreview ||
        options?.generateThumbnailOptions === true ||
        !video.assets.some((asset) => asset.kind === "THUMBNAIL_OPTION"));
    const wantAutoThumb =
      !customThumb &&
      !keepCustom &&
      options?.generateThumbnailFromOriginal !== false &&
      (wantOptions || !existingThumb);

    let selectedKey: string | null = null;
    let selectedSize = 0;
    let selectedMime = "image/jpeg";
    let selectedAtSec: number | null = null;

    if (customThumb) {
      const body = await fs.promises.readFile(customThumb);
      const sniffed = sniffImageMime(body);
      if (!sniffed) throw new Error("Custom thumbnail is not a readable JPG, PNG, or WebP image.");
      selectedMime = sniffed;
      const ext = extForImageMime(sniffed);
      const tag = options?.thumbnailSourceIsCustom ? "thumbnail-custom" : "thumbnail";
      selectedKey = `videos/${video.publicId}/${tag}-${Date.now()}${ext}`;
      selectedSize = await storePublicFile(selectedKey, customThumb, selectedMime);
      await assertReadableImage(selectedKey, "public");
      await removeTemp(customThumb);
    } else if (keepCustom && latestThumb) {
      selectedSize = await assertReadableImage(
        latestThumb.storageKey,
        latestThumb.bucket === "public" ? "public" : "private",
      );
      selectedKey = latestThumb.storageKey;
      selectedMime = latestThumb.mimeType;
      selectedAtSec = latestThumb.atSec;
    } else if (wantOptions || wantAutoThumb) {
      if (!canTranscode) {
        throw new Error(
          "FFmpeg is not available, so a thumbnail could not be generated. Upload a custom thumbnail.",
        );
      }
      const thumbSource = await resolveThumbSource({
        videoId,
        previewPath,
        sourcePath,
        previewStartSec: video.previewStartSec,
        previewDurationSec: video.previewDurationSec,
      });
      const staleOptions = await prisma.videoAsset.findMany({
        where: { videoId, kind: "THUMBNAIL_OPTION" },
      });
      const generated = await generateThumbnailOptions({
        sourcePath: thumbSource.path,
        startSec: thumbSource.startSec,
        durationSec: thumbSource.durationSec,
        count: 6,
      });
      if (generated.length === 0) {
        const fallback = await generateSuitableThumbnail({
          sourcePath: thumbSource.path,
          startSec: thumbSource.startSec,
          durationSec: thumbSource.durationSec,
        });
        generated.push(fallback);
      }
      const preserveAtSec =
        options?.selectThumbnailAtSec != null
          ? options.selectThumbnailAtSec
          : preservedAutoThumb && latestThumb?.atSec != null
            ? latestThumb.atSec / 1000
            : null;
      const preferred =
        preserveAtSec != null
          ? generated.reduce(
              (best, item) =>
                Math.abs(item.atSec - preserveAtSec) < Math.abs(best.atSec - preserveAtSec) ? item : best,
              generated[0],
            )
          : pickDefaultThumbnail(generated);
      await deleteAssetRows(staleOptions, new Set(preservedAutoThumb && latestThumb ? [latestThumb.storageKey] : []));
      const storedOptions = await storeGeneratedOptions(videoId, video.publicId, generated);
      if (preservedAutoThumb && latestThumb && options?.selectThumbnailAtSec == null) {
        selectedKey = latestThumb.storageKey;
        selectedMime = latestThumb.mimeType;
        selectedSize = latestThumb.sizeBytes;
        selectedAtSec = latestThumb.atSec;
      } else {
        const selectedOption =
          storedOptions.find((item) => item.atSec === preferred.atSec) || storedOptions[0];
        selectedKey = `videos/${video.publicId}/thumbnail-${Date.now()}.jpg`;
        selectedMime = "image/jpeg";
        selectedSize = await copyPublicImage(selectedOption.storageKey, selectedKey, selectedMime);
        selectedAtSec = Math.round(selectedOption.atSec * 1000);
      }
      await assertReadableImage(selectedKey, "public");
      if (thumbSource.cleanup) await removeTemp(thumbSource.path);
    } else if (existingThumb) {
      try {
        selectedSize = await assertReadableImage(
          existingThumb.storageKey,
          existingThumb.bucket === "public" ? "public" : "private",
        );
        selectedKey = existingThumb.storageKey;
        selectedMime = existingThumb.mimeType;
        selectedAtSec = existingThumb.atSec;
      } catch {
        selectedKey = null;
      }
    }

    if (previewPath) await removeTemp(previewPath);

    if (!selectedKey) {
      throw new Error("A thumbnail could not be generated. Upload a JPEG thumbnail and retry.");
    }

    await assertReadableImage(selectedKey, "public");
    await replaceThumbnailRow(videoId, {
      storageKey: selectedKey,
      bucket: "public",
      mimeType: selectedMime,
      sizeBytes: selectedSize,
      atSec: selectedAtSec,
    });

    const ready = await prisma.video.findUnique({
      where: { id: videoId },
      include: { assets: true },
    });
    if (previewError) {
      await setStage(videoId, "preview", {
        status: "FAILED",
        error: previewError instanceof Error ? previewError.message : "Preview generation failed",
        log: errorLog(previewError),
      });
      throw previewError;
    }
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

    await setStage(videoId, "verify", { progress: 90 });
    const publish = options?.publishWhenReady || video.status === "PUBLISHED";

    await prisma.video.update({
      where: { id: videoId },
      data: {
        processingStatus: "READY",
        processingProgress: 100,
        processingError: null,
        processingStage: "ready",
        processingLog: "",
        status: publish ? "PUBLISHED" : video.status,
        publishedAt: publish
          ? video.status === "PUBLISHED"
            ? video.publishedAt
            : new Date()
          : video.publishedAt,
      },
    });
    bumpVideoPaths(video.publicId);

    if (tempOriginal && sourcePath) await removeTemp(sourcePath);
  } catch (error) {
    const current = await prisma.video.findUnique({ where: { id: videoId } });
    await prisma.video.update({
      where: { id: videoId },
      data: {
        processingStatus: "FAILED",
        processingError: error instanceof Error ? error.message : "Processing failed",
        processingLog: errorLog(error),
        processingStage: current?.processingStage || "failed",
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

export async function storeCustomThumbnail(input: {
  videoId: string;
  sourcePath: string;
  mimeType?: string;
}) {
  const video = await prisma.video.findUnique({
    where: { id: input.videoId },
    include: { assets: true },
  });
  if (!video) throw new Error("Video not found");
  const body = await fs.promises.readFile(input.sourcePath);
  const sniffed = sniffImageMime(body);
  if (!sniffed) throw new Error("Custom thumbnail is not a readable JPG, PNG, or WebP image.");
  const key = `videos/${video.publicId}/thumbnail-custom-${Date.now()}${extForImageMime(sniffed)}`;
  const size = await storePublicFile(key, input.sourcePath, sniffed);
  await assertReadableImage(key, "public");
  await replaceThumbnailRow(input.videoId, {
    storageKey: key,
    bucket: "public",
    mimeType: sniffed,
    sizeBytes: size,
  });
  await removeTemp(input.sourcePath);
  bumpVideoPaths(video.publicId);
  return key;
}

export async function generateMoreThumbnailOptions(videoId: string, count = 4) {
  const video = await prisma.video.findUnique({
    where: { id: videoId },
    include: { assets: true },
  });
  if (!video) throw new Error("Video not found");
  const original = video.assets.find((asset) => asset.kind === "ORIGINAL");
  if (!original) throw new Error("Original video is missing.");
  const existing = video.assets.filter((asset) => asset.kind === "THUMBNAIL_OPTION");
  const obj = await storage().getObjectBuffer({
    key: original.storageKey,
    bucket: original.bucket === "public" ? "public" : "private",
  });
  const sourcePath = path.join(os.tmpdir(), `more-thumbs-${videoId}.mp4`);
  await fs.promises.writeFile(sourcePath, obj.body);
  try {
    const thumbSource = await resolveThumbSource({
      videoId,
      sourcePath,
      previewStartSec: video.previewStartSec,
      previewDurationSec: video.previewDurationSec,
    });
    const generated = await generateThumbnailOptions({
      sourcePath: thumbSource.path,
      startSec: thumbSource.startSec,
      durationSec: thumbSource.durationSec,
      count,
      excludeAtSec: existing.map((asset) => (asset.atSec || 0) / 1000),
    });
    if (generated.length === 0) {
      throw new Error("No additional distinct thumbnail frames could be generated.");
    }
    await storeGeneratedOptions(videoId, video.publicId, generated);
    if (thumbSource.cleanup) await removeTemp(thumbSource.path);
  } finally {
    await removeTemp(sourcePath);
  }
  bumpVideoPaths(video.publicId);
}

export async function selectThumbnailOption(videoId: string, optionId: string) {
  const option = await prisma.videoAsset.findFirst({
    where: { id: optionId, videoId, kind: "THUMBNAIL_OPTION" },
  });
  if (!option) throw new Error("Thumbnail option not found.");
  const video = await prisma.video.findUnique({ where: { id: videoId } });
  if (!video) throw new Error("Video not found");
  await materializeSelectedThumbnail(videoId, video.publicId, {
    storageKey: option.storageKey,
    bucket: option.bucket,
    mimeType: option.mimeType,
    sizeBytes: option.sizeBytes,
    atSec: option.atSec,
  });
  bumpVideoPaths(video.publicId);
}

export async function restoreAutomaticThumbnail(videoId: string) {
  const video = await prisma.video.findUnique({
    where: { id: videoId },
    include: { assets: true },
  });
  if (!video) throw new Error("Video not found");
  const options = video.assets.filter((asset) => asset.kind === "THUMBNAIL_OPTION");
  if (options.length > 0) {
    const preferred = [...options].sort((a, b) => b.sizeBytes - a.sizeBytes)[0];
    await selectThumbnailOption(videoId, preferred.id);
    return;
  }
  startBackgroundProcessing(videoId, {
    generatePreviewFromOriginal: !video.assets.some((asset) => asset.kind === "PREVIEW"),
    generateThumbnailFromOriginal: true,
    generateThumbnailOptions: true,
  });
}

async function previewMissingAudio(videoId: string, originalHasAudio: boolean) {
  if (!originalHasAudio) return false;
  const preview = await prisma.videoAsset.findFirst({
    where: { videoId, kind: "PREVIEW" },
    orderBy: { createdAt: "desc" },
  });
  if (!preview) return true;
  try {
    const obj = await storage().getObjectBuffer({
      key: preview.storageKey,
      bucket: preview.bucket === "public" ? "public" : "private",
    });
    const temp = path.join(os.tmpdir(), `probe-preview-${videoId}.mp4`);
    await fs.promises.writeFile(temp, obj.body);
    const probed = await probeVideo(temp);
    await removeTemp(temp);
    return !probed.hasAudio;
  } catch {
    return true;
  }
}

async function thumbnailNeedsRepair(videoId: string) {
  const thumb = await prisma.videoAsset.findFirst({
    where: { videoId, kind: "THUMBNAIL" },
    orderBy: { createdAt: "desc" },
  });
  if (!thumb) return true;
  try {
    await assertReadableImage(thumb.storageKey, thumb.bucket === "public" ? "public" : "private");
    return false;
  } catch {
    return true;
  }
}

export async function repairVideoMedia() {
  const videos = await prisma.video.findMany({ include: { assets: true } });
  let queued = 0;
  for (const video of videos) {
    const hasOriginal = video.assets.some((asset) => asset.kind === "ORIGINAL");
    if (!hasOriginal) continue;
    if (video.processingStatus === "PROCESSING" || video.processingStatus === "UPLOADING") continue;
    const hasPreview = video.assets.some((asset) => asset.kind === "PREVIEW");
    const hasOptions = video.assets.some((asset) => asset.kind === "THUMBNAIL_OPTION");
    const original = video.assets.find((asset) => asset.kind === "ORIGINAL")!;
    let originalHasAudio = false;
    try {
      const obj = await storage().getObjectBuffer({
        key: original.storageKey,
        bucket: original.bucket === "public" ? "public" : "private",
      });
      const temp = path.join(os.tmpdir(), `probe-orig-${video.id}.mp4`);
      await fs.promises.writeFile(temp, obj.body);
      originalHasAudio = (await probeVideo(temp)).hasAudio;
      await removeTemp(temp);
    } catch {
      originalHasAudio = false;
    }
    const needAudio = await previewMissingAudio(video.id, originalHasAudio);
    const needThumb = await thumbnailNeedsRepair(video.id);
    const customOk =
      !needThumb &&
      video.assets.some((asset) => asset.kind === "THUMBNAIL" && isCustomThumbnailKey(asset.storageKey));
    if (hasPreview && !needAudio && !needThumb && (hasOptions || customOk)) continue;
    queued += 1;
    setTimeout(() => {
      processVideoAssets(video.id, {
        generatePreviewFromOriginal: !hasPreview || needAudio,
        generateThumbnailOptions: !customOk,
        generateThumbnailFromOriginal: needThumb || !customOk,
      }).catch((error) => {
        console.error("Media repair failed", video.id, error);
      });
    }, queued * 1500);
  }
  return { queued };
}

export async function repairMissingThumbnails() {
  return repairVideoMedia();
}
