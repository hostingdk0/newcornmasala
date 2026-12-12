import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { Toaster } from "sonner";
import "./globals.css";
import { getSettings } from "@/lib/settings";
import { appUrl } from "@/lib/utils";
import { BRAND_ICON_VERSION as v } from "@/lib/brand-icons";
import { PublicPwaCleanup } from "@/components/site/public-pwa-cleanup";

export const dynamic = "force-dynamic";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

export const viewport: Viewport = {
  themeColor: "#09090b",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
};

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSettings();
  return {
    metadataBase: new URL(appUrl()),
    applicationName: settings.websiteName,
    title: {
      default: settings.websiteName,
      template: `%s · ${settings.websiteName}`,
    },
    description: "Premium pay-per-video on MasalaCorn.",
    robots: settings.indexingEnabled
      ? { index: true, follow: true }
      : { index: false, follow: false },
    icons: {
      icon: [
        { url: `/favicon.ico?v=${v}`, sizes: "48x48" },
        { url: `/icons/favicon-16x16.png?v=${v}`, sizes: "16x16", type: "image/png" },
        { url: `/icons/favicon-32x32.png?v=${v}`, sizes: "32x32", type: "image/png" },
        { url: `/icons/favicon-48x48.png?v=${v}`, sizes: "48x48", type: "image/png" },
        { url: `/icons/android-chrome-192x192.png?v=${v}`, sizes: "192x192", type: "image/png" },
        { url: `/icons/android-chrome-512x512.png?v=${v}`, sizes: "512x512", type: "image/png" },
      ],
      apple: [{ url: `/apple-touch-icon.png?v=${v}`, sizes: "180x180", type: "image/png" }],
      shortcut: `/favicon.ico?v=${v}`,
    },
  };
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} h-full dark`}>
      <body className="min-h-full flex flex-col bg-background text-foreground antialiased">
        {children}
        <PublicPwaCleanup />
        <Toaster theme="dark" position="top-center" style={{ zIndex: 9000 }} />
      </body>
    </html>
  );
}
