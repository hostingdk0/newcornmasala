import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { Toaster } from "sonner";
import "./globals.css";
import { getSettings } from "@/lib/settings";
import { appUrl } from "@/lib/utils";

export const dynamic = "force-dynamic";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSettings();
  return {
    metadataBase: new URL(appUrl()),
    title: {
      default: settings.websiteName,
      template: `%s · ${settings.websiteName}`,
    },
    description: "Premium pay-per-video on MasalaCorn.",
    robots: settings.indexingEnabled
      ? { index: true, follow: true }
      : { index: false, follow: false },
    icons: settings.faviconPath ? { icon: settings.faviconPath } : undefined,
  };
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} h-full dark`}>
      <body className="min-h-full flex flex-col bg-background text-foreground antialiased">
        {children}
        <Toaster theme="dark" position="top-center" />
      </body>
    </html>
  );
}
