// Shelfie service worker: makes the app open instantly and work offline.
// Bump VERSION whenever you publish changes so phones pick up the new files.
const VERSION = 'shelfie-v1.0.0';
const SHELL = [
  './',
  './css/app.css',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/maskable-512.png',
  './index.html',
  './js/app.js',
  './js/backup.js',
  './js/covers.js',
  './js/db.js',
  './js/feel.js',
  './js/lookup.js',
  './js/love-notes.js',
  './js/recap.js',
  './js/sample.js',
  './js/scanner.js',
  './js/sheets-edit.js',
  './js/sheets.js',
  './js/store.js',
  './js/tint.js',
  './js/ui.js',
  './js/views/book.js',
  './js/views/collection.js',
  './js/views/home.js',
  './js/views/library.js',
  './js/views/love.js',
  './js/views/notes.js',
  './js/views/places.js',
  './js/views/shelf.js',
  './js/views/swipe.js',
  './js/views/welcome.js',
  './js/views/you.js',
  './manifest.webmanifest',
  './vendor/zxing.min.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== 'shelfie-fonts').map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // fonts: cache first
  if (url.host === 'fonts.googleapis.com' || url.host === 'fonts.gstatic.com') {
    e.respondWith(caches.open('shelfie-fonts').then(async (c) => {
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok || res.type === 'opaque') c.put(req, res.clone());
      return res;
    }));
    return;
  }
  if (url.origin !== location.origin) return; // book look-ups and covers go straight to the network
  // the app itself: network first (so updates arrive), fall back to the saved copy when offline
  e.respondWith(
    fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || caches.match('./index.html')))
  );
});
