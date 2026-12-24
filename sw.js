'use strict';

const CACHE = 'darts-v11';
const ASSETS = [
  './',
  'index.html',
  'css/style.css',
  'js/app.js',
  'manifest.json',
  'json/teams.json',
  'img/logo.svg',
  'img/icon-192.png',
  'img/icon-512.png',
  'img/apple-touch-icon.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => {
        const hadPreviousVersion = keys.some((k) => /^darts-v\d+$/.test(k) && k !== CACHE);
        return Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
          .then(() => {
            if (!hadPreviousVersion) return;
            return caches.open(CACHE).then((cache) =>
              cache.put(new URL('__update-notice__', self.registration.scope).href, new Response(CACHE))
            );
          });
      })
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;

  // JSON (ploegenlijst): eerst netwerk, zodat wijzigingen meteen zichtbaar zijn.
  // Alles anders: uit de cache en op de achtergrond verversen.
  const networkFirst = url.pathname.endsWith('.json');

  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(req, { ignoreSearch: true });

    const refresh = fetch(req)
      .then((res) => {
        if (res && res.ok) cache.put(req, res.clone());
        return res;
      })
      .catch(() => null);

    if (networkFirst) {
      const res = await refresh;
      return res || cached || Response.error();
    }

    e.waitUntil(refresh);
    if (cached) return cached;
    const res = await refresh;
    if (res) return res;
    if (req.mode === 'navigate') return (await cache.match('index.html')) || Response.error();
    return Response.error();
  })());
});
