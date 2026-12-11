import { requireAdmin } from "@/lib/auth";
import { prisma, withDb } from "@/lib/db";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AnalyticsCharts } from "@/components/admin/analytics-charts";

export const dynamic = "force-dynamic";

export default async function AnalyticsPage() {
  await requireAdmin();
  const since = new Date(Date.now() - 14 * 86400000);
  const [views, purchases] = await Promise.all([
    withDb(
      () =>
        prisma.videoAnalytics.findMany({
          where: { event: "page_view", createdAt: { gte: since } },
          select: { createdAt: true },
        }),
      [],
    ),
    withDb(
      () =>
        prisma.purchaseEntitlement.findMany({
          where: { createdAt: { gte: since } },
          select: { createdAt: true },
        }),
      [],
    ),
  ]);

  const days = Array.from({ length: 14 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (13 - i));
    const key = d.toISOString().slice(0, 10);
    return {
      day: key.slice(5),
      views: views.filter((v) => v.createdAt.toISOString().slice(0, 10) === key).length,
      purchases: purchases.filter((p) => p.createdAt.toISOString().slice(0, 10) === key).length,
    };
  });

  return (
    <main className="space-y-6 overflow-x-hidden p-4 md:p-8">
      <h1 className="text-2xl font-semibold">Analytics</h1>
      <Card>
        <CardHeader>
          <CardTitle>Last 14 days</CardTitle>
        </CardHeader>
        <CardContent>
          <AnalyticsCharts data={days} />
        </CardContent>
      </Card>
    </main>
  );
}
