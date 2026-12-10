import type { Metadata } from "next";
import { SiteHeader } from "@/components/site/header";
import { SiteFooter } from "@/components/site/footer";
import { isDatabaseEnabled } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { RecoverForm } from "@/components/site/recover-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Contact" };

export default async function ContactPage() {
  const settings = await getSettings();
  return (
    <div className="flex min-h-full flex-col">
      <SiteHeader />
      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-10">
        <h1 className="text-3xl font-semibold">Contact and support</h1>
        <p className="mt-3 text-muted-foreground">
          Email {settings.supportEmail} for billing, access, or content questions.
        </p>
        {isDatabaseEnabled() ? (
          <div className="mt-8 rounded-xl border border-border bg-card p-5">
            <h2 className="font-medium">Restore a purchase</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Use the email from checkout. In development a recovery token is shown on screen because no
              mail provider is configured.
            </p>
            <RecoverForm />
          </div>
        ) : null}
      </main>
      <SiteFooter />
    </div>
  );
}
