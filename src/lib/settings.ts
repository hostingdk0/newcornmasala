import type { WebsiteSettings } from "@prisma/client";
import { isDatabaseEnabled, prisma } from "@/lib/db";
import { DEFAULT_POLICIES } from "@/lib/legal-defaults";

export function defaultWebsiteSettings(): WebsiteSettings {
  return {
    id: "default",
    websiteName: "MasalaCorn",
    logoPath: null,
    faviconPath: null,
    accentColor: "#FF7A00",
    defaultPricePaise: 900,
    defaultPreviewDuration: 5,
    supportEmail: "support@masalacorn.com",
    homepageMode: "catalogue",
    showRelatedVideos: true,
    downloadsEnabled: true,
    maintenanceMode: false,
    legalNotice: "",
    privacyPolicy: DEFAULT_POLICIES.privacyPolicy,
    terms: DEFAULT_POLICIES.terms,
    refundPolicy: DEFAULT_POLICIES.refundPolicy,
    indexingEnabled: true,
    ageRestrictionEnabled: true,
    ageRestrictionLabel: "18+",
    paymentProvider: "sandbox",
    updatedAt: new Date(0),
  };
}

export async function getSettings() {
  if (!isDatabaseEnabled()) {
    return defaultWebsiteSettings();
  }
  try {
    const existing = await prisma.websiteSettings.findUnique({
      where: { id: "default" },
    });
    if (existing) return existing;
    return await prisma.websiteSettings.create({
      data: {
        id: "default",
        ...DEFAULT_POLICIES,
      },
    });
  } catch {
    // Build machines (Hostinger) have no reachable Postgres. Use defaults so
    // prerender of special routes like /_global-error does not crash.
    return defaultWebsiteSettings();
  }
}

export { DEFAULT_POLICIES } from "@/lib/legal-defaults";
