const CACHE_NAME = "synapse-cache-v8";
const OFFLINE_URL = "/offline.html";
const SESSION_CACHE_KEY = "/api/auth/session";

// Only precache true static non-redirecting assets during install so we never
// accidentally cache a redirected /login response under /dashboard.
const PRECACHE_ASSETS = [
  "/offline.html",
  "/manifest.json",
  "/icon.svg",
  "/globe.svg",
  "/pdf.worker.min.mjs",
];

function toCleanResponse(res) {
  if (!res || !res.redirected) return res;
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers: res.headers,
  });
}

async function cacheHtmlAssets(htmlText) {
  try {
    const assetMatches = htmlText.match(
      /\/_next\/static\/(?:chunks|css|media)\/[^"'\\s<>)]+/g
    );
    if (!assetMatches || assetMatches.length === 0) return;

    const uniqueAssets = Array.from(new Set(assetMatches));
    const cache = await caches.open(CACHE_NAME);

    await Promise.allSettled(
      uniqueAssets.map(async (assetUrl) => {
        const existing = await cache.match(assetUrl);
        if (existing) return;
        try {
          const res = await fetch(assetUrl, { credentials: "same-origin" });
          if (res.ok && res.status === 200 && !res.redirected) {
            await cache.put(assetUrl, res);
          }
        } catch {
          // Skip individual asset errors gracefully
        }
      })
    );
  } catch {
    // Ignore asset scan failures
  }
}

function isStaticAssetPath(pathname) {
  return (
    pathname.startsWith("/_next/static/") ||
    /\.(?:js|mjs|css|woff2?|ttf|otf|svg|png|jpe?g|webp|gif|ico|json)$/i.test(
      pathname
    )
  );
}

// Install Event: Safe Pre-caching of static assets only
self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.allSettled(
        PRECACHE_ASSETS.map(async (url) => {
          try {
            const res = await fetch(url);
            if (res.ok && !res.redirected) {
              await cache.put(url, res);
            }
          } catch (e) {
            console.warn("Pre-cache item skipped:", url, e);
          }
        })
      );
    })
  );
});

// Activate Event: Claim clients & purge old caches
self.addEventListener("activate", (event) => {
  event.waitUntil(
    Promise.all([
      self.clients.claim(),
      caches.keys().then((cacheNames) =>
        Promise.all(
          cacheNames.map((cache) => {
            if (cache !== CACHE_NAME) {
              return caches.delete(cache);
            }
          })
        )
      ),
    ])
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);

  // Ignore cross-origin requests and dev HMR sockets
  if (url.origin !== self.location.origin) return;
  if (
    url.pathname.startsWith("/_next/webpack-hmr") ||
    url.pathname.startsWith("/_next/hmr")
  ) {
    return;
  }

  // Non-GET: clear cached session on sign-out, otherwise let browser handle
  if (event.request.method !== "GET") {
    if (url.pathname.includes("/api/auth/signout")) {
      event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => cache.delete(SESSION_CACHE_KEY))
      );
    }
    return;
  }

  // 1. Real NextAuth session endpoint (network-first + cached real user)
  if (url.pathname.includes("/api/auth/session")) {
    event.respondWith(
      fetch(event.request)
        .then(async (networkResponse) => {
          if (networkResponse && networkResponse.ok) {
            const responseClone = networkResponse.clone();
            try {
              const data = await responseClone.json();
              const cache = await caches.open(CACHE_NAME);
              if (data && data.user) {
                await cache.put(
                  SESSION_CACHE_KEY,
                  new Response(JSON.stringify(data), {
                    status: 200,
                    headers: { "Content-Type": "application/json" },
                  })
                );
              } else {
                await cache.delete(SESSION_CACHE_KEY);
              }
            } catch {
              // Ignore non-JSON or cache write failures
            }
          }
          return networkResponse;
        })
        .catch(async () => {
          const cached = await caches.match(SESSION_CACHE_KEY);
          if (cached) {
            try {
              const data = await cached.json();
              if (data && data.user) {
                return new Response(
                  JSON.stringify({
                    ...data,
                    expires: new Date(Date.now() + 86400000).toISOString(),
                  }),
                  { status: 200, headers: { "Content-Type": "application/json" } }
                );
              }
            } catch {
              // Fall through to null session
            }
          }
          return new Response(JSON.stringify(null), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        })
    );
    return;
  }

  // 2. Other /api/* routes (including /api/uploads/[id]): network-first, cache 200 GETs
  if (url.pathname.startsWith("/api/")) {
    event.respondWith(
      fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200 && !networkResponse.redirected) {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return networkResponse;
        })
        .catch(async () => {
          const cached = await caches.match(event.request);
          if (cached) return cached;
          return new Response(
            JSON.stringify({ error: "Offline mode active", offline: true }),
            { status: 503, headers: { "Content-Type": "application/json" } }
          );
        })
    );
    return;
  }

  // 3. Static JS/CSS/font/image assets: Cache-First (never return offline.html for assets)
  if (isStaticAssetPath(url.pathname)) {
    event.respondWith(
      caches.match(url.pathname).then((cached) => {
        if (cached) return cached;
        return fetch(event.request)
          .then((networkResponse) => {
            if (
              networkResponse &&
              networkResponse.status === 200 &&
              !networkResponse.redirected &&
              (networkResponse.type === "basic" || networkResponse.type === "cors")
            ) {
              const clone = networkResponse.clone();
              caches
                .open(CACHE_NAME)
                .then((cache) => cache.put(url.pathname, clone));
            }
            return networkResponse;
          })
          .catch(() => new Response("", { status: 503 }));
      })
    );
    return;
  }

  // 4. Next.js App Router RSC requests: NEVER return HTML for an RSC payload
  const isRscRequest =
    event.request.headers.get("RSC") === "1" || url.searchParams.has("_rsc");
  if (isRscRequest) {
    const rscCacheKey = `${url.pathname}__rsc`;
    event.respondWith(
      fetch(event.request)
        .then((networkResponse) => {
          const contentType = networkResponse.headers.get("content-type") || "";
          if (
            networkResponse &&
            networkResponse.status === 200 &&
            !networkResponse.redirected &&
            contentType.includes("text/x-component")
          ) {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(rscCacheKey, clone));
          }
          return networkResponse;
        })
        .catch(async () => {
          const cached = await caches.match(rscCacheKey);
          if (cached) return cached;
          return Response.error();
        })
    );
    return;
  }

  // 5. HTML Page Navigations: network-first, cache only valid non-redirected HTML + sub-assets
  const acceptsHtml = (event.request.headers.get("accept") || "").includes(
    "text/html"
  );
  if (event.request.mode === "navigate" || acceptsHtml) {
    event.respondWith(
      fetch(event.request)
        .then((networkResponse) => {
          const contentType = networkResponse.headers.get("content-type") || "";
          if (
            networkResponse &&
            networkResponse.status === 200 &&
            !networkResponse.redirected &&
            contentType.includes("text/html")
          ) {
            const cacheClone = networkResponse.clone();
            const assetClone = networkResponse.clone();
            event.waitUntil(
              Promise.all([
                caches
                  .open(CACHE_NAME)
                  .then((cache) => cache.put(url.pathname, cacheClone)),
                assetClone.text().then((html) => cacheHtmlAssets(html)),
              ])
            );
          }
          return networkResponse;
        })
        .catch(async () => {
          // Root "/" server-redirects to "/dashboard"
          if (url.pathname === "/") {
            const cachedDashboard = await caches.match("/dashboard");
            if (cachedDashboard) return toCleanResponse(cachedDashboard);
          }

          const cachedPage = await caches.match(url.pathname);
          if (cachedPage) return toCleanResponse(cachedPage);

          const offlinePage = await caches.match(OFFLINE_URL);
          if (offlinePage) return offlinePage;

          return new Response("Offline mode active.", {
            status: 503,
            headers: { "Content-Type": "text/plain" },
          });
        })
    );
    return;
  }

  // 6. Default same-origin GET fallback
  event.respondWith(
    fetch(event.request).catch(async () => {
      const cached = await caches.match(event.request);
      if (cached) return cached;
      return new Response("", { status: 503 });
    })
  );
});
