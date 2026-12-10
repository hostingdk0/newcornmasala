import { prisma } from "@/lib/db";

export async function trackEvent(input: {
  videoId?: string;
  event: string;
  visitorId: string;
  path?: string;
}) {
  const tasks = [];
  if (input.videoId) {
    tasks.push(
      prisma.videoAnalytics.create({
        data: {
          videoId: input.videoId,
          event: input.event,
          visitorId: input.visitorId,
        },
      }),
    );
  }
  tasks.push(
    prisma.visitorEvent.create({
      data: {
        visitorId: input.visitorId,
        path: input.path || "/",
      },
    }),
  );
  await Promise.all(tasks);
}

export async function dashboardStats(from?: Date, to?: Date) {
  const createdAt = from || to ? { gte: from, lte: to } : undefined;

  const [
    totalVideos,
    publishedVideos,
    visitors,
    previewPlays,
    purchases,
    revenue,
    pendingPayments,
    recentTransactions,
    topVideos,
  ] = await Promise.all([
    prisma.video.count(),
    prisma.video.count({ where: { status: "PUBLISHED" } }),
    prisma.visitorEvent.groupBy({
      by: ["visitorId"],
      where: createdAt ? { createdAt } : undefined,
    }),
    prisma.videoAnalytics.count({
      where: { event: "preview_play", ...(createdAt ? { createdAt } : {}) },
    }),
    prisma.purchaseEntitlement.count({
      where: createdAt ? { createdAt } : undefined,
    }),
    prisma.payment.aggregate({
      _sum: { amountPaise: true },
      where: { status: "SUCCESS", ...(createdAt ? { processedAt: createdAt } : {}) },
    }),
    prisma.payment.count({ where: { status: "PENDING" } }),
    prisma.payment.findMany({
      take: 8,
      orderBy: { createdAt: "desc" },
      include: {
        order: {
          include: { video: true, customer: true },
        },
      },
    }),
    prisma.purchaseEntitlement.groupBy({
      by: ["videoId"],
      _count: { videoId: true },
      orderBy: { _count: { videoId: "desc" } },
      take: 5,
    }),
  ]);

  const topIds = topVideos.map((v) => v.videoId);
  const topRows = topIds.length
    ? await prisma.video.findMany({ where: { id: { in: topIds } } })
    : [];
  const topMap = new Map(topRows.map((v) => [v.id, v]));

  const conversionRate =
    previewPlays > 0 ? Math.round((purchases / previewPlays) * 1000) / 10 : 0;

  return {
    totalVideos,
    publishedVideos,
    totalVisitors: visitors.length,
    previewPlays,
    successfulPurchases: purchases,
    grossRevenuePaise: revenue._sum.amountPaise || 0,
    conversionRate,
    pendingPayments,
    recentTransactions,
    topVideos: topVideos.map((row) => ({
      video: topMap.get(row.videoId),
      purchases: row._count.videoId,
    })),
  };
}
