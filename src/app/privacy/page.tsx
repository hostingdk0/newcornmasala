import type { Metadata } from "next";
import { LegalPage } from "@/components/site/legal-page";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Privacy policy" };

export default async function PrivacyPage() {
  const settings = await getSettings();
  return <LegalPage title="Privacy policy" body={settings.privacyPolicy} />;
}
