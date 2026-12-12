import { requireAdmin } from "@/lib/auth";
import { prisma, withDb } from "@/lib/db";
import { formatInrFromPaise } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const dynamic = "force-dynamic";

export default async function TransactionsPage({
  searchParams,
}: PageProps<"/admin/transactions">) {
  await requireAdmin();
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q : "";
  const status = typeof params.status === "string" ? params.status : "";
  const page = Math.max(1, Number(params.page || 1));
  const take = 20;
  const where = {
    ...(status ? { status: status as never } : {}),
    ...(q
      ? {
          OR: [
            { order: { reference: { contains: q, mode: "insensitive" as const } } },
            { providerRef: { contains: q, mode: "insensitive" as const } },
            { order: { video: { title: { contains: q, mode: "insensitive" as const } } } },
          ],
        }
      : {}),
  };
  const [rows, total] = await Promise.all([
    withDb(
      () =>
        prisma.payment.findMany({
          where,
          include: { order: { include: { video: true, customer: true } } },
          orderBy: { createdAt: "desc" },
          skip: (page - 1) * take,
          take,
        }),
      [],
    ),
    withDb(() => prisma.payment.count({ where }), 0),
  ]);
  const pages = Math.max(1, Math.ceil(total / take));

  return (
    <main className="space-y-6 overflow-x-hidden p-4 md:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Transactions</h1>
        <Button asChild variant="secondary">
          <a href={`/api/admin/transactions.csv?q=${encodeURIComponent(q)}&status=${encodeURIComponent(status)}`}>
            Export CSV
          </a>
        </Button>
      </div>
      <form className="flex flex-wrap gap-2">
        <Input name="q" defaultValue={q} placeholder="Order, transaction, title" className="max-w-sm" />
        <select name="status" defaultValue={status} className="h-11 rounded-lg border border-input bg-[#0c0c0e] px-3 text-base md:text-sm">
          <option value="">All</option>
          <option value="PENDING">Pending</option>
          <option value="SUCCESS">Successful</option>
          <option value="FAILED">Failed</option>
          <option value="REFUNDED">Refunded</option>
        </select>
        <Button type="submit" variant="secondary">Filter</Button>
      </form>
      <div className="space-y-3 md:hidden">
        {rows.map((p) => (
          <article key={p.id} className="rounded-xl border border-border bg-card p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate font-medium">{p.order.video.title}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">/{p.order.video.publicId} · {p.order.reference}</p>
              </div>
              <Badge variant={p.status === "SUCCESS" ? "success" : p.status === "FAILED" ? "destructive" : "warning"}>
                {p.status}
              </Badge>
            </div>
            <p className="mt-2 text-sm">{formatInrFromPaise(p.amountPaise)} · {p.provider}</p>
            <p className="mt-1 text-xs text-muted-foreground">{p.createdAt.toLocaleString("en-IN")}</p>
          </article>
        ))}
      </div>
      <div className="hidden overflow-x-auto md:block">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Order ID</TableHead>
            <TableHead>Transaction ID</TableHead>
            <TableHead>Video ID</TableHead>
            <TableHead>Title</TableHead>
            <TableHead>Amount</TableHead>
            <TableHead>Provider</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Date</TableHead>
            <TableHead>Refund</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((p) => (
            <TableRow key={p.id}>
              <TableCell>{p.order.reference}</TableCell>
              <TableCell className="max-w-[140px] truncate">{p.providerRef}</TableCell>
              <TableCell>{p.order.video.publicId}</TableCell>
              <TableCell>{p.order.video.title}</TableCell>
              <TableCell>{formatInrFromPaise(p.amountPaise)}</TableCell>
              <TableCell>{p.provider}</TableCell>
              <TableCell>
                <Badge variant={p.status === "SUCCESS" ? "success" : p.status === "FAILED" ? "destructive" : "warning"}>
                  {p.status}
                </Badge>
              </TableCell>
              <TableCell>{p.createdAt.toLocaleString("en-IN")}</TableCell>
              <TableCell>{p.refundedAt ? "Refunded" : "—"}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      </div>
      <div className="flex gap-2">
        {page > 1 ? <Button asChild variant="outline"><a href={`?page=${page - 1}&q=${q}&status=${status}`}>Previous</a></Button> : null}
        <span className="py-2 text-sm text-muted-foreground">Page {page} of {pages}</span>
        {page < pages ? <Button asChild variant="outline"><a href={`?page=${page + 1}&q=${q}&status=${status}`}>Next</a></Button> : null}
      </div>
    </main>
  );
}
