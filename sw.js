// Keeps a copy of the app (never your photos or notes) so it opens without internet.
// Change this number whenever any app file changes.
const CACHE = 'dear-days-1';
const FILES = ['./', 'index.html', 'app.css', 'manifest.webmanifest',
  ...['app', 'util', 'store', 'photos', 'render', 'editor', 'views', 'slideshow', 'bookfile', 'pdf', 'keep', 'scenes'].map(n => `js/${n}.js`),
  ...['averia-regular', 'averia-italic', 'averia-bold', 'mynerve'].map(n => `fonts/${n}.woff2`),
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('dear-days-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message', e => { if (e.data === 'now') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async c =>
    await c.match(e.request, { ignoreSearch: true }) || (e.request.mode === 'navigate' && await c.match('index.html')) || fetch(e.request)));
});
