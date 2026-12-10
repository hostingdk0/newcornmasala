import { Suspense } from "react";
import { AdminSidebar } from "@/components/admin/sidebar";
import { getAdminSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <Suspense>
      <AdminShell>{children}</AdminShell>
    </Suspense>
  );
}

async function AdminShell({ children }: { children: React.ReactNode }) {
  const session = await getAdminSession();
  return (
    <div className="flex min-h-full flex-col bg-background md:flex-row">
      {session ? <AdminSidebar /> : null}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
