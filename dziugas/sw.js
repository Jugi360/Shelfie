// Dziugas's Shelfie: opens instantly and works offline. Completely separate from the service worker in the folder above.
// Bump VERSION whenever something in this folder changes. Every saved copy here starts with "dz-", and only those are ever cleaned up.
const VERSION = 'dz-shelfie-v1.0.0';
const SHELL = [
  './', './index.html', './manifest.webmanifest', './icons/his-32.png', './icons/his-180.png', './icons/his-192.png',
  './css/app.css',
  './css/figs.css',
  './css/mine.css',
  './fonts/inter-latin-wght-normal.woff2',
  './fonts/inter-tight-latin-wght-normal.woff2',
  './js/app.js',
  './js/backup.js',
  './js/cloud-ui.js',
  './js/cloud.js',
  './js/covers.js',
  './js/db.js',
  './js/feel.js',
  './js/figs-data.js',
  './js/figscan.js',
  './js/gift-books.js',
  './js/lookup.js',
  './js/love-notes.js',
  './js/match.js',
  './js/recap.js',
  './js/scanner.js',
  './js/series.js',
  './js/sheets-edit.js',
  './js/sheets.js',
  './js/space.js',
  './js/stats-sheets.js',
  './js/store.js',
  './js/tint.js',
  './js/torch.js',
  './js/ui.js',
  './js/views/book.js',
  './js/views/figs.js',
  './js/views/love.js',
  './js/views/mine.js',
  './js/views/notes.js',
  './js/views/partner.js',
  './vendor/supabase.min.js',
  './vendor/zxing.min.js',
];
const KEEP = ['dz-figs', 'dz-fonts'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('dz-') && k !== VERSION && !KEEP.includes(k)).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
const cacheFirst = (name, req) => caches.open(name).then(async (c) => {
  const hit = await c.match(req); if (hit) return hit;
  const res = await fetch(req); if (res.ok || res.type === 'opaque') c.put(req, res.clone()).catch(() => {});
  return res;
});
self.addEventListener('fetch', (e) => {
  const req = e.request; if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.host === 'fonts.googleapis.com' || url.host === 'fonts.gstatic.com') { e.respondWith(cacheFirst('dz-fonts', req)); return; }
  if (url.origin !== location.origin) return;
  if (!url.href.startsWith(self.registration.scope)) { if (/\/figs\/|\/icons\//.test(url.pathname)) e.respondWith(cacheFirst('dz-figs', req)); return; } // pictures of her figures
  e.respondWith(caches.open(VERSION).then(async (c) => {
    const hit = await c.match(req, { ignoreSearch: req.mode === 'navigate' }); if (hit) return hit;
    try { const res = await fetch(req); if (res.ok) c.put(req, res.clone()).catch(() => {}); return res; }
    catch (err) { return (await c.match(req, { ignoreSearch: true })) || c.match('./index.html'); }
  }));
});

self.addEventListener('push', (e) => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (err) { d = { title: 'Shelfie', body: '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Shelfie', { body: d.body || '', icon: './icons/his-192.png', badge: './icons/his-192.png', tag: d.tag || 'shelfie', renotify: true, data: { url: d.url || './' } }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || './', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) if (c.url.startsWith(self.registration.scope)) { c.postMessage({ type: 'open', url }); return c.focus(); }
    return self.clients.openWindow(url);
  }));
});
