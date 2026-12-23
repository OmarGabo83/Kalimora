/* Oxford Words service worker — offline app shell, safe updates.
   Bump CACHE_VERSION whenever shell files change. */
const CACHE_VERSION = "oxford-words-v3";
const ASSET_VERSION = "20261223-3";
const APP_SHELL = [
  "./",
  "./index.html",
  "./styles.css?v=" + ASSET_VERSION,
  "./app.js?v=" + ASSET_VERSION,
  "./data.js?v=" + ASSET_VERSION,
  "./pwa.js?v=" + ASSET_VERSION,
  "./firebase-config.js?v=" + ASSET_VERSION,
  "./auth.js?v=" + ASSET_VERSION,
  "./manifest.webmanifest?v=" + ASSET_VERSION,
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then((cache) => cache.addAll(APP_SHELL.map((u) => new Request(u, { cache: "reload" }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key !== CACHE_VERSION).map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Page navigations: network-first so updates arrive immediately,
  // falling back to the cached shell when offline.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_VERSION).then((cache) => cache.put("./index.html", copy));
          return response;
        })
        .catch(() => caches.match("./index.html"))
    );
    return;
  }

  // Firebase config: network-first, so activating sign-in takes effect
  // on the next visit after the config is pushed (cached copy offline).
  if (url.pathname.endsWith("/firebase-config.js")) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy));
          return response;
        })
        .catch(() => caches.match(request))
    );
    return;
  }

  // Code assets (CSS/JS): network-first bypassing the HTTP cache, so a
  // new index.html can never be paired with a stale stylesheet/script
  // (that mismatch rendered the dark theme light). Cached copy is the
  // offline fallback only.
  if (/\.(css|js)$/.test(url.pathname)) {
    event.respondWith(
      fetch(request, { cache: "reload" })
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request, { ignoreSearch: true }))
    );
    return;
  }

  // Remaining assets (data/icons): stale-while-revalidate.
  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
