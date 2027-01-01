// Offline service worker for Kundli Predict.
// Strategy: cache-first for hashed static assets (immutable), network-first
// with cache fallback for pages, so the app keeps working without internet.
// Only successful, unredirected, same-origin GET responses are ever stored.

// Bump on releases that change caching so old caches are evicted.
const VERSION = "kundli-predict-v3";
const SHELL = `${VERSION}-shell`; // offline page, manifest, icons
const PAGES = `${VERSION}-pages`; // HTML documents and other same-origin files
const DATA = `${VERSION}-data`; // React Server Component payloads
const STATIC = `${VERSION}-static`; // hashed build assets
const REMINDERS = "kundli-predict-reminders"; // kept across releases

/** On a slow or flaky connection, fall back to the cached page after this long */
const NETWORK_TIMEOUT_MS = 4000;
const SHELL_URLS = ["/offline.html", "/manifest.webmanifest", "/icons/icon.svg"];
/** Room for about three builds; the oldest files go first */
const MAX_STATIC = 160;
const MAX_PAGES = 80;

const cacheable = (res) => res.ok && !res.redirected && res.type === "basic";

async function trim(name, max) {
  const cache = await caches.open(name);
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - max)).map((k) => cache.delete(k)));
}

async function store(name, request, response, max) {
  const cache = await caches.open(name);
  await cache.put(request, response);
  await trim(name, max);
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((cache) => cache.addAll(SHELL_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  const current = [SHELL, PAGES, DATA, STATIC, REMINDERS];
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !current.includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

/** Save a build file, or move it to the young end of the queue if present */
async function keepAsset(path) {
  const cache = await caches.open(STATIC);
  let res = await cache.match(path);
  if (!res) {
    res = await fetch(path);
    if (!cacheable(res)) return;
  }
  const copy = res.clone();
  await cache.put(path, res);
  // Stylesheets name the fonts they need
  if (path.endsWith(".css")) {
    const fonts = (await copy.text()).match(/\/_next\/static\/media\/[^"'()\\\s]+/g) || [];
    await Promise.all([...new Set(fonts)].map((f) => keepAsset(f).catch(() => {})));
  }
}

/** Fetch a page and every build file it names, so it opens offline */
async function warm(path) {
  const url = new URL(path, self.location.origin);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  const res = await fetch(url.href, { cache: "no-cache", credentials: "same-origin" });
  if (!cacheable(res) || !(res.headers.get("content-type") || "").includes("text/html")) return;
  const html = await res.clone().text();
  const assets = html.match(/\/_next\/static\/[^"'()<>\\\s]+\.(?:js|css|woff2)/g) || [];
  await Promise.all([...new Set(assets)].map((a) => keepAsset(a).catch(() => {})));
  await store(PAGES, url.href, res, MAX_PAGES);
}

/** Reminders live in a cache entry: a worker has no other simple storage */
const PLAN = "/__reminders";
/** A morning reminder is stale by the evening */
const STALE_MS = 10 * 3600 * 1000;

async function readPlan() {
  const res = await (await caches.open(REMINDERS)).match(PLAN);
  return res ? res.json() : { list: [], shown: [] };
}

async function writePlan(plan) {
  await (await caches.open(REMINDERS)).put(PLAN, new Response(JSON.stringify(plan)));
}

let showing = Promise.resolve();
/** Show the reminder whose time has come, once. Runs one at a time. */
function showDue() {
  showing = showing
    .then(async () => {
      const plan = await readPlan();
      const now = Date.now();
      const due = plan.list.filter((r) => r.at <= now && r.at > now - STALE_MS && !plan.shown.includes(r.id)).pop();
      if (!due) return;
      await writePlan({ list: plan.list, shown: [...plan.shown, due.id].slice(-40) });
      await self.registration.showNotification(due.title, {
        body: due.body,
        icon: "/icons/icon.svg",
        tag: "daily-reminder",
        data: { url: due.url },
      });
    })
    .catch(() => {});
  return showing;
}

self.addEventListener("periodicsync", (event) => {
  if (event.tag === "daily-reminder") event.waitUntil(showDue());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window" }).then(async (open) => {
      const tab = open[0];
      if (!tab) return self.clients.openWindow(url);
      await tab.focus();
      return tab.navigate(url);
    })
  );
});

self.addEventListener("message", (event) => {
  const data = event.data;
  if (data && data.type === "reminders" && Array.isArray(data.list)) {
    event.waitUntil(
      readPlan().then(async (old) => {
        // today's may be due but not yet shown when a new plan starts tomorrow
        const waiting = data.list.length ? old.list.filter((r) => r.at <= Date.now() && r.at > Date.now() - STALE_MS) : [];
        await writePlan({ list: [...waiting, ...data.list], shown: old.shown });
        await showDue();
      })
    );
    return;
  }
  if (data && data.type === "check-reminders") {
    event.waitUntil(showDue());
    return;
  }
  if (!data || data.type !== "warm" || !Array.isArray(data.urls)) return;
  event.waitUntil(
    (async () => {
      // one at a time: this is background work
      for (const path of data.urls) await warm(path).catch(() => {});
      await trim(STATIC, MAX_STATIC);
    })()
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Signing out: forget the saved pages
  if (request.method === "POST" && url.pathname === "/api/auth/signout") {
    event.waitUntil(Promise.all([caches.delete(PAGES), caches.delete(DATA), caches.delete(REMINDERS)]));
    return;
  }
  if (request.method !== "GET") return;
  // Never cache auth or AI endpoints
  if (url.pathname.startsWith("/api/") || url.pathname === "/login") return;

  // Hashed Next.js build assets: cache-first (they never change)
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((res) => {
            if (cacheable(res)) event.waitUntil(store(STATIC, request, res.clone(), MAX_STATIC));
            return res;
          })
      )
    );
    return;
  }

  // Pages, RSC payloads and other files: network-first. If the network is slow
  // and a cached copy exists, serve that; with nothing cached, keep waiting.
  // A page is only ever answered with its own URL's copy: the HTML carries the
  // profile id, so another profile's document would show the wrong chart.
  const isData = request.headers.get("RSC") === "1";
  const name = isData ? DATA : PAGES;
  const network = fetch(request).then((res) => {
    if (cacheable(res) && !request.headers.has("Next-Router-Prefetch")) {
      event.waitUntil(store(name, request, res.clone(), MAX_PAGES));
    }
    return res;
  });
  // keep the worker alive until a slow response has been saved
  event.waitUntil(network.catch(() => {}));

  event.respondWith(
    (async () => {
      let timer;
      const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("timeout")), NETWORK_TIMEOUT_MS);
      });
      try {
        return await Promise.race([network, timeout]);
      } catch {
        const cache = await caches.open(name);
        const cached =
          (await cache.match(request)) ||
          (request.mode === "navigate"
            ? await cache.match(request, { ignoreSearch: true, ignoreVary: true })
            : await caches.match(request, { cacheName: SHELL }));
        if (cached) return cached;
        try {
          return await network;
        } catch {
          if (request.mode === "navigate") {
            const offline = await caches.match("/offline.html");
            if (offline) return offline;
          }
          // A failed RSC fetch makes Next load the page itself instead
          return Response.error();
        }
      } finally {
        clearTimeout(timer);
      }
    })()
  );
});
