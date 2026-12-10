import { redirect } from "next/navigation";
import Link from "next/link";
import { getCustomerSession } from "@/lib/session";
import { prisma } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { assetUrl } from "@/lib/video-view";

export const dynamic = "force-dynamic";

export default async function PurchasesPage() {
  const session = await getCustomerSession();
  if (!session) redirect("/account/login?next=/account/purchases");
  const settings = await getSettings();
  const entitlements = await prisma.purchaseEntitlement.findMany({
    where: { customerId: session.sub },
    include: { video: { include: { assets: true } } },
    orderBy: { createdAt: "desc" },
  });

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">My Purchased Videos</h1>
      {entitlements.length === 0 ? (
        <p className="text-sm text-[#A1A1AA]">You have not purchased any videos yet.</p>
      ) : (
        <ul className="space-y-4">
          {entitlements.map((row) => {
            const thumb = assetUrl(row.video.assets, "THUMBNAIL", 86400);
            const canDownload = row.video.allowDownload && settings.downloadsEnabled;
            return (
              <li
                key={row.id}
                className="flex flex-col gap-4 rounded-xl bg-[#1C1C20] p-4 sm:flex-row sm:items-center"
              >
                <div className="aspect-video w-full overflow-hidden rounded-lg bg-[#09090B] sm:h-24 sm:w-40 sm:flex-none sm:aspect-auto">
                  {thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={thumb} alt="" className="h-full w-full object-cover" />
                  ) : null}
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="truncate font-semibold">{row.video.title}</h2>
                  <p className="mt-1 text-sm text-[#A1A1AA]">
                    Purchased {new Date(row.createdAt).toLocaleDateString("en-IN")}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Link
                      href={`/${row.video.publicId}`}
                      className="inline-flex h-10 items-center rounded-lg bg-[#FF7A00] px-4 text-sm font-bold text-white"
                    >
                      Watch Video
                    </Link>
                    {canDownload ? (
                      <a
                        href={`/api/videos/${row.video.publicId}/download`}
                        className="inline-flex h-10 items-center rounded-lg border border-[#2C2C30] px-4 text-sm text-[#F4F4F5]"
                      >
                        Download
                      </a>
                    ) : null}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
