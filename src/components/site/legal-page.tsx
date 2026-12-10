import { SiteHeader } from "@/components/site/header";
import { SiteFooter } from "@/components/site/footer";

export function LegalPage({ title, body }: { title: string; body: string }) {
  return (
    <div className="flex min-h-full flex-col">
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10">
        <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
        <div className="mt-6 whitespace-pre-wrap text-sm leading-7 text-muted-foreground">{body}</div>
      </main>
      <SiteFooter />
    </div>
  );
}
