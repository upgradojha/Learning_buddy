const version = "phraseway-1";
self.addEventListener("install", (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(version);
      const index = await fetch("/");
      const html = await index.clone().text();
      await cache.put("/", index);
      await cache.addAll([
        "/logo.svg",
        "/manifest.webmanifest",
        ...Array.from(html.matchAll(/"(\/assets\/[^"]+)"/g), (m) => m[1]),
      ]);
    })(),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(self.clients.claim()),
);
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (
    url.origin !== location.origin ||
    event.request.method !== "GET" ||
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/media/")
  )
    return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(version);
      try {
        const r = await fetch(event.request);
        if (r.ok && !r.redirected) await cache.put(event.request, r.clone());
        return r;
      } catch {
        return (await cache.match(event.request)) || Response.error();
      }
    })(),
  );
});
