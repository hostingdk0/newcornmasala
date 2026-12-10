import type { MetadataRoute } from "next";
import { isDatabaseEnabled, prisma } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { appUrl } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  try {
    const settings = await getSettings();
    if (!settings.indexingEnabled) return [];
    const videos = isDatabaseEnabled()
      ? await prisma.video.findMany({
          where: { status: "PUBLISHED" },
          select: { publicId: true, updatedAt: true },
        })
      : [];
    const staticRoutes = ["", "/privacy", "/terms", "/refund-policy", "/contact", "/report"].map(
      (path) => ({
        url: appUrl(path || "/"),
        lastModified: new Date(),
      }),
    );
    return [
      ...staticRoutes,
      ...videos.map((v) => ({
        url: appUrl(`/${v.publicId}`),
        lastModified: v.updatedAt,
      })),
    ];
  } catch {
    return [];
  }
}
