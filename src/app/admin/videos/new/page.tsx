import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { prisma, withDb } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { appUrl, paiseToRupees } from "@/lib/utils";
import { peekNextPublicId } from "@/lib/short-id";
import { getEnv } from "@/lib/env";
import { VideoStudioForm } from "@/components/admin/video-studio-form";

export const dynamic = "force-dynamic";

export default async function NewVideoPage() {
  await requireAdmin();
  const env = getEnv();
  const [categories, settings, nextPublicId] = await Promise.all([
    withDb(
      () =>
        prisma.category.findMany({
          orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        }),
      [],
    ),
    getSettings(),
    withDb(() => peekNextPublicId(), 1000),
  ]);
  return (
    <main className="mx-auto max-w-5xl space-y-5 overflow-x-hidden p-4 pb-8 md:p-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Upload Video</h1>
          <p className="text-sm text-muted-foreground">Upload and configure your video.</p>
        </div>
        <Link
          href="/admin/videos/new"
          className="inline-flex h-9 min-h-0 items-center rounded-lg border border-[#2C2C30] px-3 text-xs text-[#A1A1AA]"
        >
          New video
        </Link>
      </div>
      <VideoStudioForm
        mode="create"
        categories={categories}
        defaultPrice={paiseToRupees(settings.defaultPricePaise)}
        defaultPreview={settings.defaultPreviewDuration}
        nextPublicId={nextPublicId}
        siteOrigin={appUrl()}
        maxVideoBytes={env.maxVideoBytes}
        maxImageBytes={env.maxImageBytes}
      />
    </main>
  );
}
