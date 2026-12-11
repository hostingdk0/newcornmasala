import Link from "next/link";

export const dynamic = "force-dynamic";

export default function AdminOfflinePage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-6 py-16 text-center">
      <p className="text-sm font-medium text-[#FF7A00]">Offline</p>
      <h1 className="mt-2 text-2xl font-semibold text-white">No internet connection</h1>
      <p className="mt-2 max-w-sm text-sm text-[#A1A1AA]">
        MasalaCorn Admin needs a network connection to load videos, payments and settings.
      </p>
      <Link
        href="/admin/"
        className="mt-6 inline-flex h-11 items-center justify-center rounded-lg bg-[#FF7A00] px-5 text-sm font-semibold text-white"
      >
        Try again
      </Link>
    </main>
  );
}
