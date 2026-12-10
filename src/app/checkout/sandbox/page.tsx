import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { formatInrFromPaise } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const dynamic = "force-dynamic";

export default async function SandboxCheckoutPage({
  searchParams,
}: PageProps<"/checkout/sandbox">) {
  if (process.env.NODE_ENV === "production") notFound();
  const params = await searchParams;
  const order = typeof params.order === "string" ? params.order : "";
  const returnUrl = typeof params.return === "string" ? params.return : "/";
  const payment = await prisma.payment.findFirst({
    where: { order: { reference: order } },
    include: { order: { include: { video: true } } },
  });
  if (!payment) notFound();

  return (
    <div className="flex min-h-full items-center justify-center px-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Development sandbox payment</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-amber-400">
            This provider is for local testing only. It is disabled when NODE_ENV=production.
          </p>
          <p className="text-sm text-muted-foreground">
            {payment.order.video.title} · {formatInrFromPaise(payment.amountPaise)}
          </p>
          <form action="/api/payments/sandbox/confirm" method="post" className="space-y-2">
            <input type="hidden" name="order" value={order} />
            <input type="hidden" name="return" value={returnUrl} />
            <Button name="action" value="success" className="w-full">
              Simulate successful payment
            </Button>
            <Button name="action" value="fail" variant="outline" className="w-full">
              Simulate failed payment
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
