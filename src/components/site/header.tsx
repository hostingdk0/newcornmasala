import { getSettings } from "@/lib/settings";
import { getCustomerSession } from "@/lib/session";
import { SiteMenu } from "@/components/site/site-menu";

export async function SiteHeader({ compact = false }: { compact?: boolean }) {
  const settings = await getSettings();
  const customer = await getCustomerSession();
  return (
    <SiteMenu websiteName={settings.websiteName} loggedIn={Boolean(customer)} compact={compact} />
  );
}
