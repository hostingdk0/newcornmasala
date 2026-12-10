import { requireAdmin } from "@/lib/auth";
import { prisma, withDb } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { paiseToRupees } from "@/lib/utils";
import { UploadForm } from "@/components/admin/upload-form";

export const dynamic = "force-dynamic";

export default async function NewVideoPage() {
  await requireAdmin();
  const [categories, settings] = await Promise.all([
    withDb(() => prisma.category.findMany({ orderBy: { name: "asc" } }), []),
    getSettings(),
  ]);
  return (
    <main className="mx-auto max-w-4xl space-y-6 p-4 md:p-8">
      <div>
        <h1 className="text-2xl font-semibold">Upload video</h1>
        <p className="text-sm text-muted-foreground">
          Original files stay in private storage. FFmpeg generates an independent preview.
        </p>
      </div>
      <UploadForm
        categories={categories}
        defaultPrice={paiseToRupees(settings.defaultPricePaise)}
        defaultPreview={settings.defaultPreviewDuration}
      />
    </main>
  );
}
