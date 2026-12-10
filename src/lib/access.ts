import { prisma } from "@/lib/db";
import { getCustomerSession } from "@/lib/session";

export async function hasEntitlement(videoId: string): Promise<boolean> {
  const customer = await getCustomerSession();
  if (!customer) return false;
  const row = await prisma.purchaseEntitlement.findUnique({
    where: {
      customerId_videoId: {
        customerId: customer.sub,
        videoId,
      },
    },
  });
  return Boolean(row);
}

export async function getPublishedVideo(publicId: number) {
  return prisma.video.findFirst({
    where: { publicId, status: "PUBLISHED" },
    include: {
      assets: true,
      category: true,
      relatedFrom: {
        include: {
          to: { include: { assets: true } },
        },
      },
    },
  });
}
