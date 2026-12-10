import { SiteHeader } from "@/components/site/header";
import { SiteFooter } from "@/components/site/footer";

export const dynamic = "force-dynamic";

export default function AccountLayout({ children }: LayoutProps<"/account">) {
  return (
    <div className="flex min-h-full flex-col bg-[#09090B] text-[#F4F4F5]">
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">{children}</main>
      <SiteFooter />
    </div>
  );
}
