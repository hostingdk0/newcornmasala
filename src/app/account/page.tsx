import { redirect } from "next/navigation";
import Link from "next/link";
import { getCustomerSession } from "@/lib/session";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function AccountPage() {
  const session = await getCustomerSession();
  if (!session) redirect("/account/login?next=/account");
  const purchases = await prisma.purchaseEntitlement.count({
    where: { customerId: session.sub },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">My Account</h1>
        <p className="mt-1 text-sm text-[#A1A1AA]">Signed in as {session.username}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Link href="/account/purchases" className="rounded-xl bg-[#1C1C20] p-5">
          <p className="text-sm text-[#A1A1AA]">Purchased videos</p>
          <p className="mt-1 text-2xl font-bold">{purchases}</p>
        </Link>
        <Link href="/account/password" className="rounded-xl bg-[#1C1C20] p-5">
          <p className="text-sm text-[#A1A1AA]">Security</p>
          <p className="mt-1 text-lg font-semibold">Change password</p>
        </Link>
      </div>
    </div>
  );
}
