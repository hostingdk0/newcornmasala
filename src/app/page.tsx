import { SiteHeader } from "@/components/site/header";
import { SiteFooter } from "@/components/site/footer";
import { VideoCard } from "@/components/site/video-card";
import { isDatabaseEnabled, prisma } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { toCard } from "@/lib/video-view";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { BrandLogo } from "@/components/site/wordmark";
import { ensureDemoVideos } from "@/lib/ensure-demo-videos";

export const dynamic = "force-dynamic";

function Landing({ name }: { name: string }) {
  return (
    <div className="flex min-h-full flex-col">
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center px-4 py-24 text-center">
        <p className="text-sm uppercase tracking-[0.2em] text-primary">Pay per video</p>
        <h1 className="mt-4 flex justify-center">
          <BrandLogo href={null} size="hero" imgClassName="max-w-[280px] sm:max-w-[340px] h-14 sm:h-16" />
          <span className="sr-only">{name}</span>
        </h1>
        <p className="mt-4 text-muted-foreground">
          Watch a short preview. Unlock the full video when you want it.
        </p>
      </main>
      <SiteFooter />
    </div>
  );
}

export default async function HomePage({
  searchParams,
}: PageProps<"/">) {
  const settings = await getSettings();
  if (settings.maintenanceMode) {
    return (
      <div className="flex min-h-full flex-col">
        <SiteHeader />
        <main className="mx-auto flex max-w-lg flex-1 flex-col justify-center px-4 py-24 text-center">
          <h1 className="flex justify-center">
            <BrandLogo href={null} size="hero" imgClassName="max-w-[260px]" />
            <span className="sr-only">{settings.websiteName}</span>
          </h1>
          <p className="mt-3 text-muted-foreground">
            The site is temporarily under maintenance. Individual video links remain available to
            purchasers when they reopen.
          </p>
        </main>
        <SiteFooter />
      </div>
    );
  }

  if (!isDatabaseEnabled() || settings.homepageMode === "landing") {
    return <Landing name={settings.websiteName} />;
  }

  await ensureDemoVideos();

  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim() : "";
  const category = typeof params.category === "string" ? params.category : "";

  try {
    const categories = await prisma.category.findMany({ orderBy: { name: "asc" } });

    const where = {
      status: "PUBLISHED" as const,
      showOnHomepage: true,
      processingStatus: "READY" as const,
      ...(q
        ? {
            OR: [
              { title: { contains: q, mode: "insensitive" as const } },
              { description: { contains: q, mode: "insensitive" as const } },
            ],
          }
        : {}),
      ...(category ? { category: { slug: category } } : {}),
    };

    const [featured, videos] = await Promise.all([
      prisma.video.findFirst({
        where: { ...where, featured: true },
        include: { assets: true, category: true },
        orderBy: { publishedAt: "desc" },
      }),
      prisma.video.findMany({
        where,
        include: { assets: true, category: true },
        orderBy: { publishedAt: "desc" },
        take: 24,
      }),
    ]);

    return (
      <div className="flex min-h-full flex-col">
        <SiteHeader />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1>
                <BrandLogo href={null} size="hero" imgClassName="max-w-[240px] sm:max-w-[280px]" />
                <span className="sr-only">{settings.websiteName}</span>
              </h1>
              <p className="mt-1 text-muted-foreground">Watch a preview. Pay only for the videos you unlock.</p>
            </div>
            <form className="flex w-full gap-2 sm:max-w-sm">
              <div className="relative flex-1">
                <Search className="absolute top-3.5 left-3 h-4 w-4 text-muted-foreground" />
                <Input name="q" defaultValue={q} placeholder="Search videos" className="pl-9" />
              </div>
            </form>
          </div>

          <div className="mt-6 flex flex-wrap gap-2">
            <a
              href="/"
              className={`rounded-full border px-3 py-2 text-sm ${!category ? "border-primary text-primary" : "border-border text-muted-foreground"}`}
            >
              All
            </a>
            {categories.map((c) => (
              <a
                key={c.id}
                href={`/?category=${c.slug}`}
                className={`rounded-full border px-3 py-2 text-sm ${category === c.slug ? "border-primary text-primary" : "border-border text-muted-foreground"}`}
              >
                {c.name}
              </a>
            ))}
          </div>

          {featured && (
            <section className="mt-8">
              <p className="mb-3 text-sm text-muted-foreground">Featured</p>
              <a href={`/${featured.publicId}`} className="grid overflow-hidden rounded-2xl border border-border bg-card md:grid-cols-2">
                <div className="aspect-video bg-secondary">
                  {toCard(featured).thumbnailUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={toCard(featured).thumbnailUrl!}
                      alt={featured.title}
                      className="h-full w-full object-cover"
                    />
                  ) : null}
                </div>
                <div className="flex flex-col justify-center p-6">
                  <h2 className="text-2xl font-semibold">{featured.title}</h2>
                  <p className="mt-2 line-clamp-3 text-muted-foreground">{featured.description}</p>
                </div>
              </a>
            </section>
          )}

          <section className="mt-10">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {videos.map((video) => (
                <VideoCard key={video.id} video={toCard(video)} />
              ))}
            </div>
            {videos.length === 0 && (
              <p className="py-16 text-center text-muted-foreground">No published videos yet.</p>
            )}
          </section>
        </main>
        <SiteFooter />
      </div>
    );
  } catch {
    return <Landing name={settings.websiteName} />;
  }
}
