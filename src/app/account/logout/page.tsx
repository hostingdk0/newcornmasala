"use client";

import { useEffect } from "react";

export default function LogoutPage() {
  useEffect(() => {
    fetch("/api/auth/logout", { method: "POST" }).finally(() => {
      window.location.href = "/";
    });
  }, []);
  return <p className="text-sm text-[#A1A1AA]">Signing out…</p>;
}
