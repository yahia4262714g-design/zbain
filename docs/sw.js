// Caches the app files only. User data lives in IndexedDB and is never touched here.
const PREFIX = 'al-omala-';
const CACHE = `${PREFIX}1e849be8c3`;
const FILES = ["./","assets/index--41WhEGr.js","assets/index-BJCBQZZu.css","assets/readex-pro-arabic-wght-normal-LoHbcz4b.woff2","assets/readex-pro-extra-wght-normal-CSxYLRuo.woff2","assets/readex-pro-latin-ext-wght-normal-B4OR4vMT.woff2","assets/readex-pro-latin-wght-normal-_T8xJVRT.woff2","assets/readex-pro-vietnamese-wght-normal-DWE7D-XN.woff2","icons/apple-touch-icon.png","icons/icon-192.png","icons/icon-512.png","icons/icon.svg","manifest.webmanifest","theme.js"];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' })))),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith(PREFIX) && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

// The page asks for this when the user accepts an update.
self.addEventListener('message', (event) => {
  if (event.data === 'update') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin) return;
  const key = request.mode === 'navigate' ? './' : request;
  event.respondWith(caches.open(CACHE).then(async (cache) => (await cache.match(key)) ?? fetch(request)));
});
