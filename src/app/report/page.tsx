import type { Metadata } from "next";
import { SiteHeader } from "@/components/site/header";
import { SiteFooter } from "@/components/site/footer";
import { ReportForm } from "@/components/site/report-form";
import { isDatabaseEnabled } from "@/lib/db";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Report content" };

export default async function ReportPage() {
  const settings = await getSettings();
  const canStoreReports = isDatabaseEnabled();
  return (
    <div className="flex min-h-full flex-col">
      <SiteHeader />
      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-10">
        <h1 className="text-3xl font-semibold">Report content</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Use this form for copyright, privacy, or removal requests.
        </p>
        {canStoreReports ? (
          <ReportForm />
        ) : (
          <p className="mt-8 rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground">
            Email {settings.supportEmail} with the video link and your request.
          </p>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
