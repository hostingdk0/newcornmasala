import type { Metadata } from "next";
import { LegalPage } from "@/components/site/legal-page";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Terms and conditions" };

export default async function TermsPage() {
  const settings = await getSettings();
  return <LegalPage title="Terms and conditions" body={settings.terms} />;
}
