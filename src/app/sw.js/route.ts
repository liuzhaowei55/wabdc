import pkg from "../../../package.json";

// Service Worker 缓存版本随 package.json 版本号自动更新，每次发布升版本时会自动清理旧缓存。
const VERSION = `oxford-${pkg.version}`;

const sw = `/* local-first 离线壳：导航 network-first 回退缓存；静态资源 cache-first；API 不缓存 */
const VERSION = ${JSON.stringify(VERSION)};
const SHELL = [
  "/",
  "/list",
  "/stats",
  "/today",
  "/calendar",
  "/learn",
  "/auth",
  "/data/oxford-vocab-index.json",
  "/data/vocab/a1.json",
  "/data/vocab/a2.json",
  "/data/vocab/b1.json",
  "/data/vocab/b2.json",
  "/data/vocab/c1.json",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-512-maskable.png",
  "/apple-touch-icon.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches
      .open(VERSION)
      .then((c) => c.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api")) return; // 同步/认证永远走网络

  // 页面导航：network-first，离线回退缓存
  if (e.request.mode === "navigate") {
    e.respondWith(
      fetch(e.request)
        .then((res) => {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(e.request, copy));
          return res;
        })
        .catch(() => caches.match(e.request).then((hit) => hit || caches.match("/")))
    );
    return;
  }

  // 词库 JSON：stale-while-revalidate（更新词库后下次生效）
  if (url.pathname.startsWith("/data/")) {
    e.respondWith(
      caches.match(e.request).then((hit) => {
        const refresh = fetch(e.request)
          .then((res) => {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put(e.request, copy));
            return res;
          })
          .catch(() => hit);
        return hit || refresh;
      })
    );
    return;
  }

  // 其余静态资源（_next/static、图标等）：cache-first
  e.respondWith(
    caches.match(e.request).then(
      (hit) =>
        hit ||
        fetch(e.request).then((res) => {
          if (
            res.ok &&
            (url.pathname.startsWith("/_next/static") || url.pathname.startsWith("/icons"))
          ) {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put(e.request, copy));
          }
          return res;
        })
    )
  );
});
`;

export function GET() {
  return new Response(sw, {
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "no-cache, no-store, must-revalidate",
    },
  });
}
