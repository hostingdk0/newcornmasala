"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Menu, X } from "lucide-react";
import { Wordmark } from "@/components/site/wordmark";
import { toast } from "sonner";

type Props = {
  websiteName: string;
  loggedIn: boolean;
  compact?: boolean;
};

export function SiteMenu({ websiteName, loggedIn, compact }: Props) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    toast.success("Logged out");
    window.location.href = "/";
  }

  const links = [
    { href: "/", label: "Home" },
    ...(loggedIn
      ? [
          { href: "/account", label: "My Account" },
          { href: "/account/purchases", label: "My Purchased Videos" },
          { href: "/account/password", label: "Change Password" },
        ]
      : [
          { href: "/account/login", label: "Login" },
          { href: "/account/login?tab=register", label: "Create Account" },
        ]),
    { href: "/contact", label: "Support" },
    { href: "/privacy", label: "Privacy" },
    { href: "/terms", label: "Terms" },
    { href: "/report", label: "Report" },
  ];

  return (
    <header className={`sticky top-0 z-40 bg-[#09090B] ${compact ? "" : "border-b border-[#2C2C30] bg-[#09090B]/90 backdrop-blur"}`}>
      <div
        className={`mx-auto flex h-12 items-center justify-between px-4 ${compact ? "max-w-[760px]" : "max-w-6xl h-14"}`}
      >
        <Wordmark name={websiteName} compact={compact} />
        <button
          type="button"
          aria-label={open ? "Close menu" : "Open menu"}
          onClick={() => setOpen((v) => !v)}
          className="inline-flex h-9 w-9 min-h-0 items-center justify-center text-[#F4F4F5]"
        >
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>
      {open ? (
        <nav className="border-t border-[#2C2C30] bg-[#09090B]">
          <div className={`mx-auto flex flex-col px-4 py-2 ${compact ? "max-w-[760px]" : "max-w-6xl"}`}>
            {links.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setOpen(false)}
                className="flex min-h-11 items-center text-sm text-[#F4F4F5]"
              >
                {link.label}
              </Link>
            ))}
            {loggedIn ? (
              <button
                type="button"
                onClick={logout}
                className="flex min-h-11 items-center text-left text-sm text-[#F4F4F5]"
              >
                Logout
              </button>
            ) : null}
          </div>
        </nav>
      ) : null}
    </header>
  );
}
