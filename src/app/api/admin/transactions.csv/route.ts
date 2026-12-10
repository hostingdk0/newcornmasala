import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAdminApi, requireDatabase } from "@/lib/admin-api";

export async function GET(request: NextRequest) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;
  const dbError = requireDatabase();
  if (dbError) return dbError;
  const q = request.nextUrl.searchParams.get("q") || "";
  const status = request.nextUrl.searchParams.get("status") || "";
  const rows = await prisma.payment.findMany({
    where: {
      ...(status ? { status: status as never } : {}),
      ...(q
        ? {
            OR: [
              { order: { reference: { contains: q, mode: "insensitive" } } },
              { providerRef: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    include: { order: { include: { video: true } } },
    orderBy: { createdAt: "desc" },
    take: 5000,
  });
  const header = [
    "order_id",
    "transaction_id",
    "video_id",
    "title",
    "amount_paise",
    "provider",
    "status",
    "purchase_date",
    "refund_status",
  ];
  const lines = [
    header.join(","),
    ...rows.map((p) =>
      [
        p.order.reference,
        p.providerRef,
        p.order.video.publicId,
        JSON.stringify(p.order.video.title),
        p.amountPaise,
        p.provider,
        p.status,
        p.createdAt.toISOString(),
        p.refundedAt ? "refunded" : "",
      ].join(","),
    ),
  ];
  return new NextResponse(lines.join("\n"), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": "attachment; filename=transactions.csv",
    },
  });
}
