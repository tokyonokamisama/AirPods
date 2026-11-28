/* SoundArchive service worker — generated at build time (see vite.config.ts).
 *
 * - Precaches every file of the build. After the first visit the app works fully offline.
 * - Only same-origin GET requests are ever handled; nothing is sent anywhere.
 * - Health data never passes through the service worker: files are read with the File API
 *   inside the page / Web Worker, not fetched.
 * - No skipWaiting(): a new version activates once all tabs of the old one are closed, so a
 *   running session never loses its lazily loaded chunks.
 */
const VERSION = __SA_VERSION__;
const PRECACHE = __SA_PRECACHE__;
const CACHE = `soundarchive-${VERSION}`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(PRECACHE.map((p) => new URL(p, self.registration.scope).href))),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('soundarchive-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      if (req.mode === 'navigate') {
        const shell = await cache.match(new URL('./', self.registration.scope).href);
        if (shell) return shell;
      }
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      try {
        return await fetch(req);
      } catch {
        const shell = await cache.match(new URL('./', self.registration.scope).href);
        return shell ?? new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      }
    })(),
  );
});
