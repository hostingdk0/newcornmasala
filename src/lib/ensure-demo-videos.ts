import fs from "node:fs/promises";
import path from "node:path";
import { isDatabaseEnabled, prisma } from "@/lib/db";
import { DEMO_VIDEOS } from "@/lib/demo-catalog";
import { allocatePublicId, bindPublicId } from "@/lib/short-id";
import { storage } from "@/lib/storage";
import { rupeesToPaise } from "@/lib/utils";

type DemoSpec = (typeof DEMO_VIDEOS)[number];

let running: Promise<void> | null = null;

function catalogDir() {
  return [
    path.join(process.cwd(), "content", "demo-videos"),
    path.join(process.cwd(), "..", "content", "demo-videos"),
  ];
}

async function demoFolder(folder: string) {
  for (const root of catalogDir()) {
    const dir = path.join(root, folder);
    try {
      await fs.access(path.join(dir, "original.mp4"));
      await fs.access(path.join(dir, "preview.mp4"));
      await fs.access(path.join(dir, "thumbnail.jpg"));
      return dir;
    } catch {
      // try next root
    }
  }
  return null;
}

async function putLocalFile(
  filePath: string,
  key: string,
  bucket: "private" | "public",
  mimeType: string,
) {
  const body = await fs.readFile(filePath);
  await storage().putObject({ key, bucket, body, mimeType });
  return body.length;
}

async function publishOne(spec: DemoSpec) {
  const dir = await demoFolder(spec.folder);
  if (!dir) {
    console.warn(`[demo] missing packaged files for ${spec.title}`);
    return;
  }

  const category = await prisma.category.upsert({
    where: { slug: "demo" },
    update: { name: "Demo" },
    create: { slug: "demo", name: "Demo" },
  });

  const description = [
    "DEMO CONTENT — for website testing only. Not a commercial title.",
    `Stock footage: ${spec.sourceTitle} by ${spec.creator}.`,
    `Source: ${spec.pageUrl}`,
    `Licence: ${spec.licence}`,
    `Orientation: ${spec.orientation}.`,
  ].join(" ");

  let video = await prisma.video.findFirst({
    where: { title: spec.title },
    include: { assets: true },
  });

  let publicId = video?.publicId ?? spec.preferredPublicId;
  if (!video) {
    try {
      publicId = await allocatePublicId(spec.preferredPublicId);
    } catch {
      publicId = await allocatePublicId();
    }
  }

  const originalKey = `videos/${publicId}/original.mp4`;
  const previewKey = `videos/${publicId}/preview.mp4`;
  const thumbKey = `videos/${publicId}/thumbnail.jpg`;

  const originalSize = await putLocalFile(
    path.join(dir, "original.mp4"),
    originalKey,
    "private",
    "video/mp4",
  );
  const previewSize = await putLocalFile(
    path.join(dir, "preview.mp4"),
    previewKey,
    "public",
    "video/mp4",
  );
  const thumbSize = await putLocalFile(
    path.join(dir, "thumbnail.jpg"),
    thumbKey,
    "public",
    "image/jpeg",
  );

  const assetPayload = [
    {
      kind: "ORIGINAL" as const,
      storageKey: originalKey,
      bucket: "private",
      mimeType: "video/mp4",
      sizeBytes: originalSize,
    },
    {
      kind: "PREVIEW" as const,
      storageKey: previewKey,
      bucket: "public",
      mimeType: "video/mp4",
      sizeBytes: previewSize,
      durationSec: spec.previewDurationSec,
    },
    {
      kind: "THUMBNAIL" as const,
      storageKey: thumbKey,
      bucket: "public",
      mimeType: "image/jpeg",
      sizeBytes: thumbSize,
    },
  ];

  if (!video) {
    video = await prisma.video.create({
      data: {
        publicId,
        title: spec.title,
        description,
        pricePaise: rupeesToPaise(spec.priceRupees),
        previewStartSec: 0,
        previewDurationSec: spec.previewDurationSec,
        durationSec: spec.durationSec,
        allowDownload: true,
        showOnHomepage: true,
        featured: false,
        showRelated: true,
        status: "PUBLISHED",
        publishedAt: new Date(),
        rightsConfirmed: true,
        processingStatus: "READY",
        processingProgress: 100,
        categoryId: category.id,
      },
      include: { assets: true },
    });
    await bindPublicId(publicId, video.id);
  } else {
    await prisma.video.update({
      where: { id: video.id },
      data: {
        description,
        pricePaise: rupeesToPaise(spec.priceRupees),
        previewDurationSec: spec.previewDurationSec,
        durationSec: spec.durationSec,
        showOnHomepage: true,
        status: "PUBLISHED",
        publishedAt: video.publishedAt || new Date(),
        rightsConfirmed: true,
        processingStatus: "READY",
        processingProgress: 100,
        processingError: null,
        categoryId: category.id,
      },
    });
  }

  for (const asset of assetPayload) {
    const existing = await prisma.videoAsset.findFirst({
      where: { videoId: video.id, kind: asset.kind },
    });
    if (existing) {
      await prisma.videoAsset.update({
        where: { id: existing.id },
        data: {
          storageKey: asset.storageKey,
          bucket: asset.bucket,
          mimeType: asset.mimeType,
          sizeBytes: asset.sizeBytes,
          durationSec: asset.durationSec,
        },
      });
    } else {
      await prisma.videoAsset.create({
        data: { videoId: video.id, ...asset },
      });
    }
  }
}

async function linkRelated() {
  const videos = await prisma.video.findMany({
    where: { title: { in: DEMO_VIDEOS.map((item) => item.title) } },
    select: { id: true },
  });
  for (const from of videos) {
    for (const to of videos) {
      if (from.id === to.id) continue;
      await prisma.videoRelation.upsert({
        where: { fromId_toId: { fromId: from.id, toId: to.id } },
        update: {},
        create: { fromId: from.id, toId: to.id },
      });
    }
  }
}

async function run() {
  if (!isDatabaseEnabled()) return;
  for (const spec of DEMO_VIDEOS) {
    await publishOne(spec);
  }
  await linkRelated();
}

export function ensureDemoVideos() {
  if (!running) {
    running = run().catch((error) => {
      running = null;
      console.error("[demo] failed to publish packaged demo videos", error);
    });
  }
  return running;
}
