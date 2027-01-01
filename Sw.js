// Muslim Companion Service Worker (Offline-First, Lightweight)
const CACHE_NAME = 'muslim-companion-v3';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './news.json',
  './logo.png'
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(
        APP_SHELL.map((url) =>
          fetch(url, { cache: 'no-cache' })
            .then((res) => (res && res.ok ? cache.put(url, res) : null))
            .catch(() => null)
        )
      )
    )
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Bypass admin panel & GitHub API so they always fetch the latest version
  if (
    url.pathname.endsWith('/admin.html') ||
    url.pathname === '/admin.html' ||
    url.hostname.includes('api.github.com') ||
    url.hostname.includes('raw.githubusercontent.com')
  ) {
    return;
  }

  // Skip audio & dynamic JSON APIs (handled by IndexedDB / network)
  if (
    url.hostname.includes('equran.id') ||
    url.hostname.includes('aladhan.com') ||
    url.hostname.includes('nominatim.openstreetmap.org') ||
    url.hostname.includes('api.open-meteo.com') ||
    url.hostname.includes('islamcan.com') ||
    url.hostname.includes('islamic.network')
  ) {
    return;
  }

  // news.json: Network-first so updates from admin.html show immediately, with offline cache fallback
  const isSameOrigin = url.origin === self.location.origin;
  if (isSameOrigin && url.pathname.endsWith('/news.json')) {
    event.respondWith(
      fetch(req, { cache: 'no-cache' })
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req).then((r) => r || caches.match('./news.json')))
    );
    return;
  }

  // HTML navigation: Network-first with offline cache fallback
  if (req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html')) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put('./index.html', copy));
          }
          return res;
        })
        .catch(() => caches.match('./index.html').then((r) => r || caches.match('./')))
    );
    return;
  }

  // Same-origin static files (manifest.json, logo.png) & CDN assets (Tailwind/Fonts): Stale-while-revalidate
  const isStaticCdn =
    url.hostname.includes('fonts.googleapis.com') ||
    url.hostname.includes('fonts.gstatic.com') ||
    url.hostname.includes('cdn.jsdelivr.net');

  if (isSameOrigin || isStaticCdn) {
    event.respondWith(
      caches.match(req).then((cached) => {
        const networkFetch = fetch(req)
          .then((res) => {
            if (res && (res.ok || res.type === 'opaque')) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((c) => c.put(req, copy));
            }
            return res;
          })
          .catch(() => cached);
        return cached || networkFetch;
      })
    );
  }
});