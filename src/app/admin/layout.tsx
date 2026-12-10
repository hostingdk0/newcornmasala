import { Suspense } from "react";
import { AdminSidebar } from "@/components/admin/sidebar";
import { isDatabaseEnabled } from "@/lib/db";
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
      <div className="min-w-0 flex-1">
        {session && !isDatabaseEnabled() ? (
          <p className="border-b border-border bg-card px-4 py-2 text-sm text-muted-foreground">
            Admin is available. Videos, payments, and analytics stay empty until a database is connected.
          </p>
        ) : null}
        {children}
      </div>
    </div>
  );
}
