import type { MetadataRoute } from "next";
import { BRAND_ICON_VERSION as v } from "@/lib/brand-icons";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "MasalaCorn",
    short_name: "MasalaCorn",
    description: "Premium pay-per-video on MasalaCorn.",
    start_url: "/",
    display: "standalone",
    background_color: "#09090b",
    theme_color: "#09090b",
    icons: [
      {
        src: `/icons/favicon-16x16.png?v=${v}`,
        sizes: "16x16",
        type: "image/png",
      },
      {
        src: `/icons/favicon-32x32.png?v=${v}`,
        sizes: "32x32",
        type: "image/png",
      },
      {
        src: `/icons/favicon-48x48.png?v=${v}`,
        sizes: "48x48",
        type: "image/png",
      },
      {
        src: `/icons/android-chrome-192x192.png?v=${v}`,
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: `/icons/android-chrome-512x512.png?v=${v}`,
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: `/apple-touch-icon.png?v=${v}`,
        sizes: "180x180",
        type: "image/png",
      },
    ],
  };
}
