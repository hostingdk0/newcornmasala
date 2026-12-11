"use client";

import { useEffect } from "react";

export function PublicPwaCleanup() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.getRegistrations().then((registrations) => {
      for (const registration of registrations) {
        const scopePath = new URL(registration.scope).pathname;
        if (scopePath === "/admin/" || scopePath === "/admin") continue;
        registration.unregister().catch(() => {});
      }
    });
  }, []);
  return null;
}
