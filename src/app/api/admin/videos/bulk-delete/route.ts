import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import { prisma } from "@/lib/db";
import { requireAdminApi, requireDatabase } from "@/lib/admin-api";
import { writeAudit } from "@/lib/audit";
import { releaseVideoFromPublicId } from "@/lib/short-id";
import { storage } from "@/lib/storage";
import { revalidatePath } from "next/cache";

export async function POST(request: NextRequest) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;
  const dbError = requireDatabase();
  if (dbError) return dbError;
  const body = await request.json().catch(() => ({}));
  if (body.confirm !== "DELETE SELECTED VIDEOS") {
    return NextResponse.json(
      { error: 'Type DELETE SELECTED VIDEOS to confirm bulk deletion.' },
      { status: 400 },
    );
  }
  const ids = Array.isArray(body.ids) ? body.ids.filter((id: unknown) => typeof id === "string") : [];
  if (ids.length === 0) {
    return NextResponse.json({ error: "Select at least one video." }, { status: 400 });
  }

  const videos = await prisma.video.findMany({
    where: { id: { in: ids } },
    include: { assets: true, entitlements: true },
  });
  const backupDir = path.join(process.cwd(), "storage", "backups");
  await fs.mkdir(backupDir, { recursive: true }).catch(() => {});
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  await fs
    .writeFile(
      path.join(backupDir, `bulk-delete-${stamp}.json`),
      JSON.stringify(
        {
          at: new Date().toISOString(),
          videos: videos.map((video) => ({
            id: video.id,
            publicId: video.publicId,
            title: video.title,
            purchaseCount: video.entitlements.length,
          })),
        },
        null,
        2,
      ),
    )
    .catch(() => {});

  let removed = 0;
  for (const video of videos) {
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
    removed += 1;
  }

  await writeAudit({
    adminId: auth.session!.sub,
    action: "VIDEO_BULK_DELETE",
    entityType: "Video",
    metadata: { removed, ids },
  });
  revalidatePath("/");
  revalidatePath("/admin/videos");
  return NextResponse.json({ ok: true, removed });
}
