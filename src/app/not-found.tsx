import Link from "next/link";
import { SiteHeader } from "@/components/site/header";
import { SiteFooter } from "@/components/site/footer";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";

export default function NotFound() {
  return (
    <div className="flex min-h-full flex-col">
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col items-center justify-center px-4 py-20 text-center">
        <p className="text-sm text-primary">Unavailable</p>
        <h1 className="mt-2 text-3xl font-semibold">This link is not available</h1>
        <p className="mt-3 text-muted-foreground">
          The video may be unpublished, removed, or the short link may be incorrect.
        </p>
        <Button asChild className="mt-8">
          <Link href="/">Back to MasalaCorn</Link>
        </Button>
      </main>
      <SiteFooter />
    </div>
  );
}
