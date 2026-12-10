import "dotenv/config";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { DEFAULT_POLICIES } from "../src/lib/legal-defaults";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

function run(bin: string, args: string[]) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(bin, args, { windowsHide: true });
    let stderr = "";
    child.stderr.on("data", (d) => {
      stderr += d.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${bin} ${args.join(" ")} failed: ${stderr.slice(-400)}`));
    });
  });
}

async function makeSampleMp4(file: string, seconds: number, hue: number) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await run("ffmpeg", [
    "-y",
    "-f",
    "lavfi",
    "-i",
    `color=c=0x1c1c20:s=1280x720:d=${seconds}:r=24,format=yuv420p,hue=h=${hue}`,
    "-f",
    "lavfi",
    "-i",
    `sine=frequency=${200 + hue}:duration=${seconds}`,
    "-vf",
    `drawtext=text='MasalaCorn sample':fontcolor=white:fontsize=42:x=(w-text_w)/2:y=(h-text_h)/2`,
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-shortest",
    "-movflags",
    "+faststart",
    file,
  ]).catch(async () => {
    await run("ffmpeg", [
      "-y",
      "-f",
      "lavfi",
      "-i",
      `testsrc=duration=${seconds}:size=1280x720:rate=24`,
      "-f",
      "lavfi",
      "-i",
      `sine=frequency=440:duration=${seconds}`,
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-shortest",
      "-movflags",
      "+faststart",
      file,
    ]);
  });
}

async function makePreview(source: string, dest: string, duration: number) {
  await run("ffmpeg", [
    "-y",
    "-i",
    source,
    "-t",
    String(duration),
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "23",
    "-c:a",
    "aac",
    "-movflags",
    "+faststart",
    dest,
  ]);
}

async function makeThumb(source: string, dest: string) {
  await run("ffmpeg", [
    "-y",
    "-ss",
    "1",
    "-i",
    source,
    "-frames:v",
    "1",
    "-q:v",
    "3",
    dest,
  ]);
}

async function storePublic(key: string, file: string, mime: string) {
  const dest = path.join(process.cwd(), "storage", "public", key);
  await fs.mkdir(path.dirname(dest), { recursive: true });
  await fs.copyFile(file, dest);
  const stat = await fs.stat(dest);
  return { key, size: stat.size, mime };
}

async function storePrivate(key: string, file: string, mime: string) {
  const dest = path.join(process.cwd(), "storage", "private", key);
  await fs.mkdir(path.dirname(dest), { recursive: true });
  await fs.copyFile(file, dest);
  const stat = await fs.stat(dest);
  return { key, size: stat.size, mime };
}

async function main() {
  const username = (process.env.ADMIN_USERNAME || "admin").trim().toLowerCase();
  const email = `${username}@masalacorn.com`;
  const password = process.env.ADMIN_PASSWORD || "Root@Admin@1234";
  const passwordHash = await bcrypt.hash(password, 12);

  await prisma.adminUser.upsert({
    where: { email },
    update: { passwordHash, name: process.env.ADMIN_NAME || "MasalaCorn Admin" },
    create: {
      email,
      name: process.env.ADMIN_NAME || "MasalaCorn Admin",
      passwordHash,
    },
  });

  await prisma.websiteSettings.upsert({
    where: { id: "default" },
    update: {},
    create: { id: "default", ...DEFAULT_POLICIES },
  });

  const food = await prisma.category.upsert({
    where: { slug: "street-food" },
    update: {},
    create: { slug: "street-food", name: "Street Food" },
  });
  const kitchen = await prisma.category.upsert({
    where: { slug: "kitchen" },
    update: {},
    create: { slug: "kitchen", name: "Kitchen" },
  });
  const travel = await prisma.category.upsert({
    where: { slug: "travel" },
    update: {},
    create: { slug: "travel", name: "Travel" },
  });

  const samples = [
    {
      publicId: 1000,
      title: "Street Food After Dark",
      description:
        "A short fictional walk through a night market. Sample development video — not a commercial title.",
      pricePaise: 900,
      duration: 12,
      preview: 5,
      categoryId: food.id,
      featured: true,
      hue: 20,
    },
    {
      publicId: 1001,
      title: "Masala Kitchen Secrets",
      description:
        "Fictional kitchen demonstration used for local development and preview-lock testing.",
      pricePaise: 1900,
      duration: 18,
      preview: 5,
      categoryId: kitchen.id,
      featured: false,
      hue: 40,
    },
    {
      publicId: 1123,
      title: "Monsoon Market Walk",
      description:
        "A sample travel clip with a custom numeric short link. Generated locally for MasalaCorn.",
      pricePaise: 900,
      duration: 10,
      preview: 5,
      categoryId: travel.id,
      featured: false,
      hue: 200,
    },
  ];

  const tmp = path.join(process.cwd(), "storage", "tmp");
  await fs.mkdir(tmp, { recursive: true });

  for (const sample of samples) {
    const originalFile = path.join(tmp, `${sample.publicId}.mp4`);
    const previewFile = path.join(tmp, `${sample.publicId}-preview.mp4`);
    const thumbFile = path.join(tmp, `${sample.publicId}.jpg`);
    await makeSampleMp4(originalFile, sample.duration, sample.hue);
    await makePreview(originalFile, previewFile, sample.preview);
    await makeThumb(originalFile, thumbFile);

    const original = await storePrivate(
      `videos/${sample.publicId}/original.mp4`,
      originalFile,
      "video/mp4",
    );
    const preview = await storePublic(
      `videos/${sample.publicId}/preview.mp4`,
      previewFile,
      "video/mp4",
    );
    const thumb = await storePublic(
      `videos/${sample.publicId}/thumbnail.jpg`,
      thumbFile,
      "image/jpeg",
    );

    await prisma.shortIdLedger.upsert({
      where: { publicId: sample.publicId },
      update: {},
      create: { publicId: sample.publicId },
    });

    const video = await prisma.video.upsert({
      where: { publicId: sample.publicId },
      update: {
        title: sample.title,
        description: sample.description,
        pricePaise: sample.pricePaise,
        previewDurationSec: sample.preview,
        durationSec: sample.duration,
        status: "PUBLISHED",
        processingStatus: "READY",
        processingProgress: 100,
        featured: sample.featured,
        showOnHomepage: true,
        allowDownload: true,
        rightsConfirmed: true,
        publishedAt: new Date(),
        categoryId: sample.categoryId,
      },
      create: {
        publicId: sample.publicId,
        title: sample.title,
        description: sample.description,
        pricePaise: sample.pricePaise,
        previewDurationSec: sample.preview,
        durationSec: sample.duration,
        status: "PUBLISHED",
        processingStatus: "READY",
        processingProgress: 100,
        featured: sample.featured,
        showOnHomepage: true,
        allowDownload: true,
        rightsConfirmed: true,
        publishedAt: new Date(),
        categoryId: sample.categoryId,
      },
    });

    await prisma.shortIdLedger.update({
      where: { publicId: sample.publicId },
      data: { videoId: video.id },
    });

    await prisma.videoAsset.deleteMany({ where: { videoId: video.id } });
    await prisma.videoAsset.createMany({
      data: [
        {
          videoId: video.id,
          kind: "ORIGINAL",
          storageKey: original.key,
          bucket: "private",
          mimeType: original.mime,
          sizeBytes: original.size,
          durationSec: sample.duration,
        },
        {
          videoId: video.id,
          kind: "PREVIEW",
          storageKey: preview.key,
          bucket: "public",
          mimeType: preview.mime,
          sizeBytes: preview.size,
          durationSec: sample.preview,
        },
        {
          videoId: video.id,
          kind: "THUMBNAIL",
          storageKey: thumb.key,
          bucket: "public",
          mimeType: thumb.mime,
          sizeBytes: thumb.size,
        },
      ],
    });
  }

  await prisma.appSequence.upsert({
    where: { name: "video_public_id" },
    update: { value: 1124 },
    create: { name: "video_public_id", value: 1124 },
  });

  const customer = await prisma.customer.upsert({
    where: { email: "demo.buyer@masalacorn.com" },
    update: {},
    create: {
      email: "demo.buyer@masalacorn.com",
      username: "demo_buyer",
      passwordHash: await bcrypt.hash("DemoBuyer123", 12),
    },
  });
  const video1000 = await prisma.video.findUniqueOrThrow({ where: { publicId: 1000 } });
  const existingOrder = await prisma.order.findFirst({
    where: { reference: "MC-DEMO-1000" },
  });
  if (!existingOrder) {
    const order = await prisma.order.create({
      data: {
        reference: "MC-DEMO-1000",
        customerId: customer.id,
        videoId: video1000.id,
        amountPaise: 900,
        status: "PAID",
      },
    });
    await prisma.payment.create({
      data: {
        orderId: order.id,
        provider: "sandbox",
        providerRef: "sandbox_MC-DEMO-1000",
        status: "SUCCESS",
        amountPaise: 900,
        processedAt: new Date(),
        idempotencyKey: "seed:sandbox_MC-DEMO-1000:SUCCESS",
      },
    });
    await prisma.purchaseEntitlement.create({
      data: {
        customerId: customer.id,
        videoId: video1000.id,
        orderId: order.id,
      },
    });
  }

  const v1001 = await prisma.video.findUniqueOrThrow({ where: { publicId: 1001 } });
  await prisma.videoRelation.deleteMany({ where: { fromId: video1000.id } });
  await prisma.videoRelation.create({
    data: { fromId: video1000.id, toId: v1001.id },
  });

  console.log("Seed complete.");
  console.log(`Admin login: ${email}`);
  console.log("Sample videos: /1000 /1001 /1123");
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
