import { isDatabaseEnabled, prisma } from "@/lib/db";
import { getCustomerSession } from "@/lib/session";

export async function hasEntitlement(videoId: string): Promise<boolean> {
  if (!isDatabaseEnabled()) return false;
  const customer = await getCustomerSession();
  if (!customer) return false;
  try {
    const row = await prisma.purchaseEntitlement.findUnique({
      where: {
        customerId_videoId: {
          customerId: customer.sub,
          videoId,
        },
      },
    });
    return Boolean(row);
  } catch {
    return false;
  }
}

export async function getPublishedVideo(publicId: number) {
  if (!isDatabaseEnabled()) return null;
  try {
    return await prisma.video.findFirst({
      where: { publicId, status: "PUBLISHED", processingStatus: "READY" },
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
  } catch {
    return null;
  }
}
