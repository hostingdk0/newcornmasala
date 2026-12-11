import { requireAdmin } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { SettingsForm } from "@/components/admin/settings-form";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  await requireAdmin();
  const settings = await getSettings();
  return (
    <main className="mx-auto max-w-3xl space-y-6 overflow-x-hidden p-4 md:p-8">
      <h1 className="text-2xl font-semibold">Website settings</h1>
      <SettingsForm settings={settings} />
    </main>
  );
}
