import Link from "next/link";
import { getSettings } from "@/lib/settings";

export async function SiteHeader({ compact = false }: { compact?: boolean }) {
  const settings = await getSettings();
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/90 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
        <Link href="/" className="flex min-h-0 items-center gap-2 text-lg font-semibold tracking-tight">
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-primary" />
          {settings.websiteName}
        </Link>
        {!compact && (
          <nav className="flex items-center gap-4 text-sm text-muted-foreground">
            <Link href="/contact" className="hover:text-foreground">
              Support
            </Link>
            <Link href="/report" className="hover:text-foreground">
              Report
            </Link>
          </nav>
        )}
      </div>
    </header>
  );
}
