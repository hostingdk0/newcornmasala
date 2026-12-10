import type { Metadata } from "next";
import { SiteHeader } from "@/components/site/header";
import { SiteFooter } from "@/components/site/footer";
import { isDatabaseEnabled } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import Link from "next/link";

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
              Log in with your username to access purchases on any device. If you lost your password, use a
              one-time recovery code.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link
                href="/account/login"
                className="inline-flex h-11 items-center rounded-lg bg-[#FF7A00] px-4 text-sm font-bold text-white"
              >
                Login
              </Link>
              <Link
                href="/account/recover"
                className="inline-flex h-11 items-center rounded-lg border border-border px-4 text-sm"
              >
                Use recovery code
              </Link>
            </div>
          </div>
        ) : null}
      </main>
      <SiteFooter />
    </div>
  );
}
