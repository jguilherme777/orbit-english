/* Service worker versionado: app shell offline, cache-first para arquivos locais. */

const VERSION = 'orbit-v6.1.0';
const SHELL = `${VERSION}-shell`;
const RUNTIME = `${VERSION}-runtime`;

const CORE = [
  './',
  'index.html',
  'style.css',
  'fonts.css',
  'manifest.webmanifest',
  'logo.svg',
  'js/main.js',
  'js/util.js',
  'js/loop.js',
  'js/state.js',
  'js/i18n.js',
  'js/ui.js',
  'js/theme.js',
  'js/scroll.js',
  'js/srs.js',
  'js/cards.js',
  'js/cards-data.js',
  'js/progress.js',
  'js/plan.js',
  'js/pomodoro.js',
  'js/practice.js',
  'js/translator.js',
  'js/library.js',
  'js/settings.js',
  'js/orbit3d.js',
  'vendor/three.module.js',
  'vendor/lenis.mjs',
  'i18n/pt-BR.json',
  'i18n/en.json',
  'i18n/es.json',
  'i18n/uk.json',
  'i18n/fr.json',
  'i18n/de.json',
  'data/phrasal-verbs.json',
  'data/idioms.json',
  'data/us-uk.json',
  'fonts/manrope-cyrillic-ext.woff2',
  'fonts/manrope-cyrillic.woff2',
  'fonts/manrope-latin-ext.woff2',
  'fonts/manrope-latin.woff2',
  'fonts/unbounded-cyrillic-ext.woff2',
  'fonts/unbounded-cyrillic.woff2',
  'fonts/unbounded-latin-ext.woff2',
  'fonts/unbounded-latin.woff2',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL);
    await Promise.allSettled(CORE.map((url) => cache.add(new Request(url, { cache: 'reload' }))));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key !== SHELL && key !== RUNTIME).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
  if (event.data === 'CLEAR_CACHE') {
    event.waitUntil(caches.keys().then((keys) => Promise.all(keys.map((key) => caches.delete(key)))));
  }
});

async function networkFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch {
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    if (request.mode === 'navigate') {
      return (await caches.match('index.html', { ignoreSearch: true })) || Response.error();
    }
    throw new Error('offline');
  }
}

async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request, { ignoreSearch: true });
  const network = fetch(request).then((response) => {
    if (response.ok) cache.put(request, response.clone());
    return response;
  }).catch(() => null);
  return cached || (await network) || Response.error();
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request, SHELL));
    return;
  }

  const isStatic = /\.(?:css|js|mjs|json|woff2|png|svg|webmanifest|jpg|jpeg|webp|ico)$/i.test(url.pathname)
    || url.pathname.endsWith('/');
  if (isStatic) {
    event.respondWith(staleWhileRevalidate(request, SHELL));
  }
});
