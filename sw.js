// Shelfie service worker: makes the app open instantly and work offline.
// Bump VERSION whenever you publish changes so phones pick up the new files.
const VERSION = 'shelfie-v1.9.7';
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
  './js/cloud-docs.js',
  './js/cloud-ui.js',
  './js/cloud.js',
  './js/covers.js',
  './js/db.js',
  './js/feel.js',
  './js/lookup.js',
  './js/love-notes.js',
  './js/recap.js',
  './js/sample.js',
  './js/scanner.js',
  './js/series.js',
  './js/sheets-edit.js',
  './js/sheets.js',
  './js/stats-sheets.js',
  './js/gift-books.js',
  './js/store.js',
  './js/tint.js',
  './js/ui.js',
  './js/views/book.js',
  './js/views/collection.js',
  './js/views/home.js',
  './js/views/library.js',
  './js/views/love.js',
  './js/views/notes.js',
  './js/views/partner.js', './js/views/wishlist.js', './js/views/help.js', './js/help-data.js',
  './js/views/places.js',
  './js/views/shelf.js',
  './js/views/swipe.js',
  './js/views/welcome.js',
  './js/views/you.js',
  './js/views/figs.js', './js/views/intro.js', './js/figs-data.js', './js/figscan.js', './js/match.js', './js/space.js', './js/fig-worker.js', './js/torch.js',
  './css/figs.css', './icons/lps.png', './icons/sa.png', './data/lps.json', './data/sa.json',
  './manifest.webmanifest',
  './vendor/supabase.min.js',
  './vendor/zxing.min.js',
];

// caches that survive app updates: fonts, the figure finder (about 9 MB, downloaded once) and figure pictures
const KEEP = ['shelfie-fonts', 'shelfie-finder', 'shelfie-figlocal'];
const FIG_HOSTS = ['blogger.googleusercontent.com', 'wsrv.nl', 'www.sonnyangel.com'];
function cacheFirst(e, name, req) {
  e.respondWith(caches.open(name).then(async (c) => {
    const hit = await c.match(req);
    if (hit) return hit;
    const res = await fetch(req);
    if (res.ok || res.type === 'opaque') c.put(req, res.clone()).catch(() => {});
    return res;
  }));
}

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION && !KEEP.includes(k)).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // help videos: let Safari stream them straight from the network (it needs byte ranges)
  if (url.pathname.includes('/media/') || req.headers.has('range')) return;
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
  if (FIG_HOSTS.includes(url.host)) { cacheFirst(e, 'shelfie-figimg', req); return; }
  if (url.origin !== location.origin) return; // book look-ups and covers go straight to the network
  // the figure finder (model + fingerprints) is kept across updates; the fingerprint address carries a version
  if (/\/vendor\/(mobilenet\/|tf\.min\.js)/.test(url.pathname) || /\/data\/.+\.idx$/.test(url.pathname)) { cacheFirst(e, 'shelfie-finder', req); return; }
  // figure pictures that ship with the app: saved on the phone once, then shown instantly
  if (url.pathname.includes('/figs/')) { cacheFirst(e, 'shelfie-figlocal', req); return; }
  // the app itself: straight from this version's saved copy (instant, works offline). A new version saves its own
  // fresh copy when sw.js changes, so updates still arrive. Anything not saved yet comes from the network.
  e.respondWith(
    caches.open(VERSION).then(async (c) => {
      const hit = await c.match(req, { ignoreSearch: req.mode === 'navigate' });
      if (hit) return hit;
      try {
        const res = await fetch(req);
        if (res.ok) c.put(req, res.clone()).catch(() => {});
        return res;
      } catch (err) {
        return (await caches.match(req, { ignoreSearch: true })) || caches.match('./index.html');
      }
    })
  );
});

// ---------- phone notifications ----------
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { title: 'Shelfie', body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Shelfie', {
    body: d.body || '', icon: './icons/icon-192.png', badge: './icons/icon-192.png', tag: d.tag || 'shelfie', renotify: true,
    data: { url: d.url || './' },
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || './', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) {
      if (c.url.startsWith(self.registration.scope)) { c.postMessage({ type: 'open', url }); return c.focus(); }
    }
    return self.clients.openWindow(url);
  }));
});
