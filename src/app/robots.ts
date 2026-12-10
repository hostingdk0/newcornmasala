import type { MetadataRoute } from "next";
import { getSettings } from "@/lib/settings";
import { appUrl } from "@/lib/utils";

export default async function robots(): Promise<MetadataRoute.Robots> {
  const settings = await getSettings();
  if (!settings.indexingEnabled) {
    return { rules: { userAgent: "*", disallow: "/" } };
  }
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin", "/api/", "/checkout"],
    },
    sitemap: `${appUrl("/sitemap.xml")}`,
  };
}
