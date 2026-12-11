"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Settings,
  Upload,
  Video,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { BrandLogo } from "@/components/site/wordmark";

const links = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard },
  { href: "/admin/videos/new", label: "Upload Video", icon: Upload },
  { href: "/admin/videos", label: "All Videos", icon: Video },
  { href: "/admin/transactions", label: "Transactions", icon: CreditCard },
  { href: "/admin/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/admin/settings", label: "Settings", icon: Settings },
];

export function AdminSidebar() {
  const pathname = usePathname();
  return (
    <aside className="flex w-full flex-col border-b border-border bg-card md:h-screen md:w-60 md:border-r md:border-b-0">
      <div className="flex h-14 items-center px-3">
        <BrandLogo href="/admin" size="admin" imgClassName="max-w-[168px] sm:max-w-[176px]" />
      </div>
      <nav className="flex gap-1 overflow-x-auto p-2 md:flex-1 md:flex-col">
        {links.map((link) => {
          const active =
            link.href === "/admin"
              ? pathname === "/admin"
              : pathname.startsWith(link.href);
          const Icon = link.icon;
          return (
            <Link
              key={link.href}
              href={link.href}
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
      </nav>
      <form action="/api/admin/logout" method="post" className="p-2">
        <button className="flex h-11 w-full items-center gap-2 rounded-lg px-3 text-sm text-muted-foreground hover:bg-secondary hover:text-foreground">
          <LogOut className="h-4 w-4" />
          Logout
        </button>
      </form>
    </aside>
  );
}
