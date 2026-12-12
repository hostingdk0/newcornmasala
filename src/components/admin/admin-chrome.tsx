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

const links = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard },
  { href: "/admin/videos/new", label: "Upload Video", icon: Upload },
  { href: "/admin/videos", label: "All Videos", icon: Video },
  { href: "/admin/categories", label: "Categories", icon: Tags },
  { href: "/admin/transactions", label: "Transactions", icon: CreditCard },
  { href: "/admin/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/admin/settings", label: "Settings", icon: Settings },
];

export function AdminChrome() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [mobile, setMobile] = useState(false);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const sync = () => setMobile(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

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

      {open ? (
        <button
          type="button"
          aria-label="Close menu"
          className="fixed inset-0 z-40 bg-black/70 md:hidden"
          onClick={() => setOpen(false)}
        />
      ) : null}

      <aside
        className={cn(
          "fixed top-0 bottom-0 z-50 flex w-[min(18rem,86vw)] flex-col border-r border-border bg-[#141416] pt-[env(safe-area-inset-top)] shadow-2xl transition-[left] duration-200 md:sticky md:left-0 md:top-0 md:z-0 md:h-dvh md:w-60 md:pt-0 md:shadow-none",
          open ? "left-0" : "-left-full md:left-0",
        )}
        aria-hidden={mobile && !open}
      >
        <div className="hidden h-14 items-center px-3 md:flex">
          <BrandLogo href="/admin" size="admin" imgClassName="max-w-[168px] sm:max-w-[176px]" />
        </div>
        <div className="flex h-14 items-center justify-between px-3 md:hidden">
          <BrandLogo href="/admin" size="admin" imgClassName="max-w-[150px]" />
          <button
            type="button"
            aria-label="Close menu"
            onClick={() => setOpen(false)}
            className="inline-flex h-11 w-11 min-h-0 items-center justify-center"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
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
                onClick={() => setOpen(false)}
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
      </aside>
    </>
  );
}
