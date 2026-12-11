import fs from "node:fs/promises";
import path from "node:path";
import { prisma } from "../src/lib/db";
import { allocatePublicId, bindPublicId } from "../src/lib/short-id";
import { storage } from "../src/lib/storage";
import { processVideoAssets } from "../src/lib/video-process";
import { rupeesToPaise } from "../src/lib/utils";
import sources from "./demo-video-sources.json";

type DemoSource = (typeof sources)[number];

const DOWNLOAD_DIR = path.join(process.cwd(), "storage", "tmp", "demo-downloads");

async function downloadIfNeeded(file: string, url: string) {
  const dest = path.join(DOWNLOAD_DIR, file);
  try {
    const stat = await fs.stat(dest);
    if (stat.size > 100_000) return dest;
  } catch {
    // missing
  }
  await fs.mkdir(DOWNLOAD_DIR, { recursive: true });
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download failed ${res.status} ${url}`);
  await fs.writeFile(dest, Buffer.from(await res.arrayBuffer()));
  return dest;
}

async function ingestOne(source: DemoSource) {
  const existing = await prisma.video.findFirst({ where: { title: source.title } });
  if (existing) {
    console.log(`Skip existing ${source.title} -> /${existing.publicId}`);
    return existing;
  }

  const localPath = await downloadIfNeeded(source.localFile, source.fileUrl);
  const buf = await fs.readFile(localPath);
  const publicId = await allocatePublicId();
  const originalKey = `videos/${publicId}/original.mp4`;
  await storage().putObject({
    key: originalKey,
    bucket: "private",
    body: buf,
    mimeType: "video/mp4",
  });

  const category = await prisma.category.upsert({
    where: { slug: "demo" },
    update: { name: "Demo" },
    create: { slug: "demo", name: "Demo" },
  });

  const description = [
    "DEMO CONTENT — for website testing only. Not a commercial title.",
    `Stock footage: ${source.sourceTitle} by ${source.creator}.`,
    `Source: ${source.pageUrl}`,
    `Licence: ${source.licence}`,
    `Orientation: ${source.orientation}.`,
  ].join(" ");

  const video = await prisma.video.create({
    data: {
      publicId,
      title: source.title,
      description,
      pricePaise: rupeesToPaise(source.priceRupees),
      previewStartSec: 0,
      previewDurationSec: source.previewDurationSec,
      allowDownload: true,
      showOnHomepage: true,
      featured: false,
      showRelated: true,
      status: "PUBLISHED",
      publishedAt: new Date(),
      rightsConfirmed: true,
      processingStatus: "PROCESSING",
      processingProgress: 5,
      categoryId: category.id,
      assets: {
        create: {
          kind: "ORIGINAL",
          storageKey: originalKey,
          bucket: "private",
          mimeType: "video/mp4",
          sizeBytes: buf.length,
        },
      },
    },
  });
  await bindPublicId(publicId, video.id);

  await processVideoAssets(video.id, {
    sourcePath: localPath,
    generatePreviewFromOriginal: true,
    generateThumbnailFromOriginal: true,
  });

  const ready = await prisma.video.findUnique({
    where: { id: video.id },
    include: { assets: true },
  });
  if (!ready || ready.processingStatus !== "READY") {
    throw new Error(`${source.title} did not finish processing: ${ready?.processingError}`);
  }
  if (!ready.assets.some((asset) => asset.kind === "PREVIEW")) {
    throw new Error(`${source.title} is missing a preview file.`);
  }
  if (!ready.assets.some((asset) => asset.kind === "THUMBNAIL")) {
    throw new Error(`${source.title} is missing a thumbnail.`);
  }
  console.log(
    `Published ${source.title} -> /${ready.publicId} (${ready.durationSec}s, preview ${ready.previewDurationSec}s, ₹${source.priceRupees})`,
  );
  return ready;
}

async function linkRelated(ids: string[]) {
  for (const fromId of ids) {
    for (const toId of ids) {
      if (fromId === toId) continue;
      await prisma.videoRelation.upsert({
        where: { fromId_toId: { fromId, toId } },
        update: {},
        create: { fromId, toId },
      });
    }
  }
}

async function main() {
  const created = [];
  for (const source of sources) {
    created.push(await ingestOne(source));
  }
  await linkRelated(created.map((video) => video.id));
  console.log("\nShort links:");
  for (const video of created) {
    console.log(`  ${video.title}: /${video.publicId}`);
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
