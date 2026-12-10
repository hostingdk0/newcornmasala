import type { MetadataRoute } from "next";
import { prisma } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { appUrl } from "@/lib/utils";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const settings = await getSettings();
  if (!settings.indexingEnabled) return [];
  const videos = await prisma.video.findMany({
    where: { status: "PUBLISHED" },
    select: { publicId: true, updatedAt: true },
  });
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
}
