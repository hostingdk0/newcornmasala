"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Tags,
  Upload,
  Video,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { BrandLogo } from "@/components/site/wordmark";
import { InstallAdminAppButton } from "@/components/admin/install-admin-app";
import { useBodyScrollLock, useModalLayer } from "@/components/ui/body-scroll-lock";
import { Portal } from "@/components/ui/portal";

const links = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard },
  { href: "/admin/videos/new", label: "Upload Video", icon: Upload },
  { href: "/admin/videos", label: "All Videos", icon: Video },
  { href: "/admin/categories", label: "Categories", icon: Tags },
  { href: "/admin/transactions", label: "Transactions", icon: CreditCard },
  { href: "/admin/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/admin/settings", label: "Settings", icon: Settings },
];

function AdminNavBody({
  pathname,
  showMobileHeader,
  onClose,
}: {
  pathname: string;
  showMobileHeader: boolean;
  onClose: () => void;
}) {
  return (
    <>
      {showMobileHeader ? (
        <div className="flex h-14 items-center justify-between px-3">
          <BrandLogo href="/admin" size="admin" imgClassName="max-w-[150px]" />
          <button
            type="button"
            aria-label="Close menu"
            onClick={onClose}
            className="inline-flex h-11 w-11 min-h-0 items-center justify-center"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      ) : (
        <div className="flex h-14 items-center px-3">
          <BrandLogo href="/admin" size="admin" imgClassName="max-w-[168px] sm:max-w-[176px]" />
        </div>
      )}
      <nav className="flex flex-1 flex-col gap-1 overflow-y-auto p-2">
        {links.map((link) => {
          const active =
            link.href === "/admin"
              ? pathname === "/admin" || pathname === "/admin/"
              : pathname.startsWith(link.href);
          const Icon = link.icon;
          return (
            <Link
              key={link.href}
              href={link.href}
              onClick={onClose}
              className={cn(
                "flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm text-muted-foreground hover:bg-secondary hover:text-foreground",
                active && "bg-secondary text-foreground",
              )}
            >
              <Icon className="h-4 w-4" />
              {link.label}
            </Link>
          );
        })}
        <InstallAdminAppButton />
      </nav>
      <form action="/api/admin/logout" method="post" className="p-2">
        <button className="flex h-11 w-full items-center gap-2 rounded-lg px-3 text-sm text-muted-foreground hover:bg-secondary hover:text-foreground">
          <LogOut className="h-4 w-4" />
          Logout
        </button>
      </form>
    </>
  );
}

export function AdminChrome() {
  const pathname = usePathname() || "";
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useBodyScrollLock(open);
  useModalLayer(open);

  return (
    <>
      <header className="sticky top-0 z-40 flex h-[calc(3.5rem+env(safe-area-inset-top))] items-center justify-between gap-3 border-b border-border bg-[#09090B] px-3 pt-[env(safe-area-inset-top)] md:hidden">
        <BrandLogo href="/admin" size="admin" imgClassName="max-w-[150px]" />
        <button
          type="button"
          aria-label={open ? "Close menu" : "Open menu"}
          onClick={() => setOpen((value) => !value)}
          className="inline-flex h-11 w-11 min-h-0 items-center justify-center rounded-lg text-white"
        >
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </header>

      <aside className="sticky top-0 z-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-border bg-[#141416] md:flex">
        <AdminNavBody pathname={pathname} showMobileHeader={false} onClose={() => setOpen(false)} />
      </aside>

      <Portal>
        {open ? (
          <div
            data-modal-root=""
            className="fixed inset-0 z-[10000] md:hidden"
            style={{ isolation: "isolate", zIndex: 10000, transform: "translateZ(0)" }}
          >
            <button
              type="button"
              aria-label="Close menu"
              className="absolute inset-0 bg-black/70"
              onClick={() => setOpen(false)}
            />
            <aside
              className="absolute top-0 bottom-0 left-0 flex w-[min(18rem,86vw)] flex-col border-r border-border bg-[#141416] pt-[env(safe-area-inset-top)] shadow-2xl"
              role="dialog"
              aria-modal="true"
            >
              <AdminNavBody pathname={pathname} showMobileHeader onClose={() => setOpen(false)} />
            </aside>
          </div>
        ) : null}
      </Portal>
    </>
  );
}
