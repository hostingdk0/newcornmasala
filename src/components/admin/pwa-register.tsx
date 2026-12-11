"use client";

import { useEffect } from "react";

export function AdminPwaRegister() {
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    if (!window.location.pathname.startsWith("/admin")) return;

    const register = async () => {
      const registration = await navigator.serviceWorker.register("/admin/sw.js", {
        scope: "/admin/",
        updateViaCache: "none",
      });
      registration.update().catch(() => {});
      if (registration.waiting) {
        registration.waiting.postMessage("SKIP_WAITING");
      }
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        // New worker claimed this admin client.
      });
    };

    register().catch(() => {});
  }, []);

  return null;
}
