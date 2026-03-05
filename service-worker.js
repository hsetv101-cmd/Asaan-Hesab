/* ════════════════════════════════════════════════
   آسان حساب — Service Worker
   Cache-First Strategy · Offline-First PWA
   ════════════════════════════════════════════════ */

'use strict';

const CACHE_NAME    = 'asaan-hisaab-v1.0.0';
const FONT_CACHE    = 'asaan-fonts-v1';

/* Static assets to pre-cache on install */
const STATIC_ASSETS = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './manifest.json',
  './icon.svg',
];

/* Google Fonts URLs to cache */
const FONT_URLS = [
  'https://fonts.googleapis.com/css2?family=Noto+Nastaliq+Urdu:wght@400;600;700&display=swap',
];

/* ────────────────────────────────
   INSTALL — Pre-cache static files
   ──────────────────────────────── */
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);

      /* Cache static assets (ignore individual failures) */
      await Promise.allSettled(
        STATIC_ASSETS.map(url => cache.add(url).catch(() => {}))
      );

      /* Cache fonts */
      const fontCache = await caches.open(FONT_CACHE);
      await Promise.allSettled(
        FONT_URLS.map(url => fontCache.add(url).catch(() => {}))
      );

      /* Immediately activate without waiting */
      await self.skipWaiting();
      console.log('[SW] Installed & pre-cached');
    })()
  );
});

/* ────────────────────────────────
   ACTIVATE — Clean up old caches
   ──────────────────────────────── */
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const cacheNames = await caches.keys();
      const toDelete   = cacheNames.filter(
        name => name !== CACHE_NAME && name !== FONT_CACHE
      );
      await Promise.all(toDelete.map(name => caches.delete(name)));
      await self.clients.claim();
      console.log('[SW] Activated. Old caches cleared:', toDelete);
    })()
  );
});

/* ────────────────────────────────
   FETCH — Serve requests
   Strategy:
     • App shell (HTML/CSS/JS/SVG) → Cache-First
     • Google Fonts                → Stale-While-Revalidate
     • Everything else             → Network-First (offline fallback)
   ──────────────────────────────── */
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  /* Only handle GET requests */
  if (request.method !== 'GET') return;

  /* ── Google Fonts: stale-while-revalidate ── */
  if (
    url.hostname === 'fonts.googleapis.com' ||
    url.hostname === 'fonts.gstatic.com'
  ) {
    event.respondWith(staleWhileRevalidate(request, FONT_CACHE));
    return;
  }

  /* ── App shell & static assets: cache-first ── */
  const isStatic =
    url.pathname.endsWith('.html') ||
    url.pathname.endsWith('.css')  ||
    url.pathname.endsWith('.js')   ||
    url.pathname.endsWith('.svg')  ||
    url.pathname.endsWith('.png')  ||
    url.pathname.endsWith('.ico')  ||
    url.pathname.endsWith('.json') ||
    url.pathname === '/' || url.pathname === '';

  if (isStatic && url.origin === self.location.origin) {
    event.respondWith(cacheFirst(request, CACHE_NAME));
    return;
  }

  /* ── Everything else: network-first ── */
  event.respondWith(networkFirst(request, CACHE_NAME));
});

/* ────────────────────────────────
   Strategy: Cache-First
   ──────────────────────────────── */
async function cacheFirst(request, cacheName) {
  const cache    = await caches.open(cacheName);
  const cached   = await cache.match(request);
  if (cached) return cached;

  try {
    const response = await fetch(request);
    if (response.ok) {
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    /* Offline — return generic fallback for navigation */
    if (request.mode === 'navigate') {
      const fallback = await cache.match('./index.html');
      if (fallback) return fallback;
    }
    return new Response('آف لائن — براہ کرم انٹرنیٹ چیک کریں', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' }
    });
  }
}

/* ────────────────────────────────
   Strategy: Network-First
   ──────────────────────────────── */
async function networkFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    if (response.ok) {
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    const cached = await cache.match(request);
    if (cached) return cached;

    return new Response('آف لائن', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' }
    });
  }
}

/* ────────────────────────────────
   Strategy: Stale-While-Revalidate
   ──────────────────────────────── */
async function staleWhileRevalidate(request, cacheName) {
  const cache  = await caches.open(cacheName);
  const cached = await cache.match(request);

  /* Revalidate in background */
  const fetchPromise = fetch(request)
    .then(response => {
      if (response.ok) cache.put(request, response.clone());
      return response;
    })
    .catch(() => null);

  return cached || await fetchPromise || new Response('', { status: 503 });
}

/* ────────────────────────────────
   MESSAGE — Force update from client
   ──────────────────────────────── */
self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') {
    self.skipWaiting();
  }

  if (event.data === 'CLEAR_CACHE') {
    caches.keys().then(keys => Promise.all(keys.map(k => caches.delete(k))));
  }
});

console.log('[SW] آسان حساب Service Worker loaded ✓');
