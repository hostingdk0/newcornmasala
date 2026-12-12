import { requireAdmin } from "@/lib/auth";
import { dashboardStats } from "@/lib/analytics";
import { formatInrFromPaise } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { prisma, withDb } from "@/lib/db";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage({
  searchParams,
}: PageProps<"/admin">) {
  await requireAdmin();
  const params = await searchParams;
  const range = typeof params.range === "string" ? params.range : "30d";
  const from =
    range === "7d"
      ? new Date(Date.now() - 7 * 86400000)
      : range === "all"
        ? undefined
        : new Date(Date.now() - 30 * 86400000);
  const stats = await dashboardStats(from, new Date());
  const failedVideos = await withDb(
    () =>
      prisma.video.findMany({
        where: { processingStatus: "FAILED" },
        orderBy: { updatedAt: "desc" },
        take: 8,
        select: { id: true, publicId: true, title: true, processingError: true },
      }),
    [],
  );

  const cards = [
    ["Total videos", stats.totalVideos],
    ["Published", stats.publishedVideos],
    ["Visitors", stats.totalVisitors],
    ["Preview plays", stats.previewPlays],
    ["Purchases", stats.successfulPurchases],
    ["Gross revenue", formatInrFromPaise(stats.grossRevenuePaise)],
    ["Conversion", `${stats.conversionRate}%`],
    ["Pending payments", stats.pendingPayments],
  ] as const;

  return (
    <main className="space-y-8 overflow-x-hidden p-4 md:p-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Dashboard</h1>
          <p className="text-sm text-muted-foreground">Performance across MasalaCorn.</p>
        </div>
        <div className="flex gap-2">
          {["7d", "30d", "all"].map((item) => (
            <a
              key={item}
              href={`/admin?range=${item}`}
              className={`rounded-lg border px-3 py-2 text-sm ${range === item ? "border-primary text-primary" : "border-border text-muted-foreground"}`}
            >
              {item}
            </a>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map(([label, value]) => (
          <Card key={label}>
            <CardHeader>
              <CardTitle className="text-sm font-medium text-muted-foreground">{label}</CardTitle>
            </CardHeader>
            <CardContent className="text-xl font-semibold sm:text-2xl">{value}</CardContent>
          </Card>
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Recent transactions</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {stats.recentTransactions.map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-3 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-medium">{p.order.video.title}</p>
                  <p className="truncate text-muted-foreground">{p.order.reference}</p>
                </div>
                <Badge variant={p.status === "SUCCESS" ? "success" : "warning"}>{p.status}</Badge>
              </div>
            ))}
            {stats.recentTransactions.length === 0 && (
              <p className="text-sm text-muted-foreground">No transactions yet.</p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Top videos</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {stats.topVideos.map((row) => (
              <div key={row.video?.id} className="flex justify-between gap-3 text-sm">
                <span className="min-w-0 truncate">{row.video?.title}</span>
                <span className="text-muted-foreground">{row.purchases} purchases</span>
              </div>
            ))}
            {stats.topVideos.length === 0 && (
              <p className="text-sm text-muted-foreground">No purchases yet.</p>
            )}
          </CardContent>
        </Card>
      </div>
      {failedVideos.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Processing failures</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {failedVideos.map((video) => (
              <div key={video.id} className="rounded-lg border border-border p-3">
                <div className="flex items-center justify-between gap-3">
                  <p className="min-w-0 truncate font-medium">
                    /{video.publicId} · {video.title}
                  </p>
                  <Link href={`/admin/videos/${video.id}`} className="shrink-0 text-sm text-primary">
                    Retry
                  </Link>
                </div>
                <p className="mt-1 text-sm text-red-400">{video.processingError || "Processing failed"}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}
    </main>
  );
}
