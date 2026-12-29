// The service worker: keeps the app itself on the device, so it opens without a
// connection. Tracks downloaded for offline use are not here: the page keeps them in
// IndexedDB and plays them from there (see features/offline).
//
// - Pages (index.html): from the network when it answers in time, so a new build is
//   picked up on the next launch; the copy kept last time otherwise.
// - The build's files (/assets/, named by their content): from the device once kept.
// - Other files of the app, and the fonts and icons from their CDNs: from the device,
//   refreshed in the background.
// - Artwork of downloaded tracks: put here by the page when it downloads them, and
//   served from here (online too: it saves loading it again).
// - The API is left alone.

const APP_CACHE = "zm-app-v1";
const ARTWORK_CACHE = "zm-artwork";
const CDN_HOSTS = [
  "fonts.googleapis.com",
  "fonts.gstatic.com",
  "cdn-uicons.flaticon.com",
];
/** how long a page waits for the network before opening the kept copy */
const NAVIGATION_TIMEOUT_MS = 4000;

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches
      .open(APP_CACHE)
      .then((cache) => cache.add("/"))
      .catch(() => {})
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (name != APP_CACHE && name != ARTWORK_CACHE) await caches.delete(name);
      await self.clients.claim();
    })()
  );
});

const isCdn = (url) => CDN_HOSTS.includes(url.hostname);

/** a CDN's file is asked for with CORS (they all allow it): kept whole, not opaque */
const cdnRequest = (url) => new Request(url, { mode: "cors", credentials: "omit" });

const keepable = (response) =>
  response && (response.ok || response.type == "opaque");

const fromNetwork = async (request, cacheKey) => {
  const response = await fetch(request);
  if (keepable(response)) {
    const cache = await caches.open(APP_CACHE);
    await cache.put(cacheKey, response.clone());
  }
  return response;
};

const navigation = async (request) => {
  const network = fromNetwork(request, "/");
  network.catch(() => {}); // a late failure, after the kept copy was used
  const timeout = new Promise((_, reject) =>
    setTimeout(() => reject(new Error("timeout")), NAVIGATION_TIMEOUT_MS)
  );
  try {
    return await Promise.race([network, timeout]);
  } catch {
    const kept = await caches.match("/", { cacheName: APP_CACHE });
    // nothing kept yet: wait for the network after all
    return kept || network;
  }
};

const cacheFirst = async (request, cacheKey) => {
  const kept = await caches.match(cacheKey, { cacheName: APP_CACHE });
  return kept || fromNetwork(request, cacheKey);
};

const staleWhileRevalidate = async (event, request, cacheKey) => {
  const kept = await caches.match(cacheKey, {
    cacheName: APP_CACHE,
    ignoreVary: true,
  });
  const network = fromNetwork(request, cacheKey);
  if (kept) {
    event.waitUntil(network.catch(() => {}));
    return kept;
  }
  return network;
};

const artwork = async (request) => {
  const kept = await caches.match(request.url, {
    cacheName: ARTWORK_CACHE,
    ignoreVary: true,
  });
  return kept || fetch(request);
};

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method != "GET") return;
  const url = new URL(request.url);

  if (url.origin == self.location.origin) {
    if (url.pathname.startsWith("/api/") || url.pathname == "/sw.js") return;
    if (request.mode == "navigate") return event.respondWith(navigation(request));
    if (url.pathname.startsWith("/assets/"))
      return event.respondWith(cacheFirst(request, url.href));
    return event.respondWith(staleWhileRevalidate(event, request, url.href));
  }

  if (isCdn(url))
    return event.respondWith(
      staleWhileRevalidate(event, cdnRequest(url.href), url.href)
    );

  if (request.destination == "image") event.respondWith(artwork(request));
});

// The page sends the files it loaded before this worker was in charge of it (the
// first visit): they are kept now, so the app opens offline from the start. The
// build's files it does not list are an older build's, and go.
self.addEventListener("message", (event) => {
  if (event.data?.type != "keep") return;
  const urls = event.data.urls || [];
  event.waitUntil(
    (async () => {
      const cache = await caches.open(APP_CACHE);
      for (const href of urls) {
        const url = new URL(href);
        if (await cache.match(href, { ignoreVary: true })) continue;
        try {
          const response = await fetch(isCdn(url) ? cdnRequest(href) : href);
          if (keepable(response)) await cache.put(href, response);
        } catch {
          // not reachable now: kept the next time it loads
        }
      }
      for (const request of await cache.keys()) {
        const url = new URL(request.url);
        if (url.pathname.startsWith("/assets/") && !urls.includes(request.url))
          await cache.delete(request);
      }
    })()
  );
});
