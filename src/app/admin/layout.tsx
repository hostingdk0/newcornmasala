import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Suspense } from "react";
import { AdminChrome } from "@/components/admin/admin-chrome";
import { AdminPwaRegister } from "@/components/admin/pwa-register";
import { isDatabaseEnabled } from "@/lib/db";
import { getAdminSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  applicationName: "MasalaCorn Admin",
  appleWebApp: {
    capable: true,
    title: "MC Admin",
    statusBarStyle: "black-translucent",
  },
  other: {
    "apple-mobile-web-app-capable": "yes",
  },
  manifest: "/admin/manifest.webmanifest",
  icons: {
    apple: [{ url: "/admin/icons/apple-touch-icon.png", sizes: "180x180" }],
    icon: [
      { url: "/admin/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/admin/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  },
};

export const viewport: Viewport = {
  themeColor: "#09090B",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense>
      <AdminShell>{children}</AdminShell>
    </Suspense>
  );
}

async function AdminShell({ children }: { children: ReactNode }) {
  const session = await getAdminSession();
  return (
    <div className="admin-app flex min-h-dvh flex-col overflow-x-hidden bg-background md:flex-row">
      <AdminPwaRegister />
      {session ? <AdminChrome /> : null}
      <div className="min-w-0 flex-1 overflow-x-hidden pb-[env(safe-area-inset-bottom)]">
        {session && !isDatabaseEnabled() ? (
          <p className="border-b border-border bg-card px-4 py-2 text-sm text-muted-foreground">
            Admin is available. Connect Supabase (or Postgres) to upload and publish videos.
          </p>
        ) : null}
        {children}
      </div>
    </div>
  );
}
