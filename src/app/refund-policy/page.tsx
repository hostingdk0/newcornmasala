import type { Metadata } from "next";
import { LegalPage } from "@/components/site/legal-page";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Refund policy" };

export default async function RefundPage() {
  const settings = await getSettings();
  return <LegalPage title="Refund policy" body={settings.refundPolicy} />;
}
