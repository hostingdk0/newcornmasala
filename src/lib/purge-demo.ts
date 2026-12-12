import fs from "node:fs/promises";
import path from "node:path";
import { prisma } from "@/lib/db";
import { DEMO_VIDEOS } from "@/lib/demo-catalog";
import { storage } from "@/lib/storage";
import { releaseVideoFromPublicId } from "@/lib/short-id";

const DEMO_CATEGORY_SLUGS = ["demo", "kitchen", "street-food", "travel"];
const DEMO_TITLES = new Set([
  ...DEMO_VIDEOS.map((item) => item.title),
  "Street Food After Dark",
  "Masala Kitchen Secrets",
  "Monsoon Market Walk",
]);

function isDemoVideo(video: {
  title: string;
  description: string;
  publicId: number;
}) {
  const demoIds = new Set<number>(DEMO_VIDEOS.map((item) => item.preferredPublicId));
  if (demoIds.has(video.publicId)) return true;
  if (DEMO_TITLES.has(video.title)) return true;
  if (/^Demo Video\s+\d+/i.test(video.title)) return true;
  if (video.description.includes("DEMO CONTENT")) return true;
  if (video.description.includes("Sample development video")) return true;
  return false;
}

async function purgeDemoCategories() {
  const already = await prisma.auditLog.findFirst({ where: { action: "DEMO_CATEGORY_PURGE" } }).catch(() => null);
  if (already) return;
  for (const slug of DEMO_CATEGORY_SLUGS) {
    const category = await prisma.category.findUnique({ where: { slug } }).catch(() => null);
    if (!category) continue;
    await prisma.video.updateMany({
      where: { categoryId: category.id },
      data: { categoryId: null },
    });
    await prisma.category.delete({ where: { id: category.id } }).catch(() => {});
  }
  await prisma.auditLog.create({
    data: {
      action: "DEMO_CATEGORY_PURGE",
      entityType: "Category",
      metadata: { slugs: DEMO_CATEGORY_SLUGS },
    },
  });
}

export async function purgeDemoContent() {
  await purgeDemoCategories().catch(() => {});
  const already = await prisma.auditLog.findFirst({ where: { action: "DEMO_PURGE" } }).catch(() => null);
  if (already) return { removedVideos: 0, skipped: true };

  const videos = await prisma.video.findMany({
    include: { assets: true, category: true },
  });
  const demoVideos = videos.filter((video) => isDemoVideo(video));
  const backupDir = path.join(process.cwd(), "storage", "backups");
  await fs.mkdir(backupDir, { recursive: true }).catch(() => {});
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  await fs
    .writeFile(
      path.join(backupDir, `demo-purge-${stamp}.json`),
      JSON.stringify(
        {
          at: new Date().toISOString(),
          videos: demoVideos.map((video) => ({
            id: video.id,
            publicId: video.publicId,
            title: video.title,
            assets: video.assets,
          })),
          categories: DEMO_CATEGORY_SLUGS,
        },
        null,
        2,
      ),
    )
    .catch(() => {});

  for (const video of demoVideos) {
    for (const asset of video.assets) {
      await storage()
        .deleteObject({
          key: asset.storageKey,
          bucket: asset.bucket === "public" ? "public" : "private",
        })
        .catch(() => {});
    }
    await prisma.video.delete({ where: { id: video.id } }).catch(() => {});
    await releaseVideoFromPublicId(video.publicId).catch(() => {});
  }

  await prisma.auditLog.create({
    data: {
      action: "DEMO_PURGE",
      entityType: "Video",
      metadata: { removedVideos: demoVideos.length },
    },
  });

  return { removedVideos: demoVideos.length, skipped: false };
}
