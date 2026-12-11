/* MasalaCorn Admin service worker — scoped to /admin/ only. */
const VERSION = "mc-admin-v1";
const STATIC_CACHE = `mc-admin-static-${VERSION}`;
const OFFLINE_URL = "/admin/offline";

const PRECACHE = [
  OFFLINE_URL,
  "/admin/manifest.webmanifest",
  "/admin/icons/icon-192.png",
  "/admin/icons/icon-512.png",
  "/admin/icons/icon-192-maskable.png",
  "/admin/icons/icon-512-maskable.png",
  "/admin/icons/apple-touch-icon.png",
  "/brand/masalacorn-logo.png",
  "/brand/masalacorn-mark.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("mc-admin-") && key !== STATIC_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

function isUnsafe(request, url) {
  if (request.method !== "GET") return true;
  if (url.pathname.startsWith("/api/")) return true;
  if (url.searchParams.has("sig") || url.searchParams.has("token") || url.searchParams.has("exp")) {
    return true;
  }
  if (url.pathname.includes("/media") || url.pathname.includes("/download")) return true;
  const dest = request.destination;
  if (dest === "video" || dest === "audio") return true;
  return false;
}

function isSafeStatic(url) {
  if (!url.pathname.startsWith("/admin/") && !url.pathname.startsWith("/brand/")) return false;
  return /\.(png|svg|ico|webmanifest|woff2?|css)$/i.test(url.pathname) || url.pathname.startsWith("/admin/icons/");
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith("/admin/") && !url.pathname.startsWith("/brand/")) return;
  if (isUnsafe(request, url)) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () => {
        const cached = await caches.match(OFFLINE_URL);
        return cached || new Response("Admin is offline.", { status: 503, headers: { "Content-Type": "text/plain" } });
      }),
    );
    return;
  }

  if (!isSafeStatic(url)) return;

  event.respondWith(
    caches.open(STATIC_CACHE).then(async (cache) => {
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok) cache.put(request, response.clone());
      return response;
    }),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
});
