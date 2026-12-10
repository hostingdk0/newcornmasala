import type { Metadata } from "next";
import { SiteHeader } from "@/components/site/header";
import { SiteFooter } from "@/components/site/footer";
import { ReportForm } from "@/components/site/report-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Report content" };

export default function ReportPage() {
  return (
    <div className="flex min-h-full flex-col">
      <SiteHeader />
      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-10">
        <h1 className="text-3xl font-semibold">Report content</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Use this form for copyright, privacy, or removal requests.
        </p>
        <ReportForm />
      </main>
      <SiteFooter />
    </div>
  );
}
