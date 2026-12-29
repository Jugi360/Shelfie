// Tiny IndexedDB wrapper: one key-value store for app state, one for photos (Blobs).
const DB_NAME = 'dz-shelfie'; // his own database, never the one Austeja's app uses
const DB_VERSION = 1;
let dbPromise = null;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      if (!db.objectStoreNames.contains('photos')) db.createObjectStore('photos');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx(store, mode, fn) {
  return open().then((db) => new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    let result;
    Promise.resolve(fn(s)).then((r) => { result = r; });
    t.oncomplete = () => resolve(result && result.result !== undefined ? result.result : result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  }));
}

export const kvGet = (key) => tx('kv', 'readonly', (s) => s.get(key));
export const kvSet = (key, val) => tx('kv', 'readwrite', (s) => { s.put(val, key); });
export const photoGet = (id) => tx('photos', 'readonly', (s) => s.get(id));
export const photoSet = (id, blob) => tx('photos', 'readwrite', (s) => { s.put(blob, id); });
export const photoDel = (id) => tx('photos', 'readwrite', (s) => { s.delete(id); });
export const photoKeys = () => tx('photos', 'readonly', (s) => s.getAllKeys());
export const photoClear = () => tx('photos', 'readwrite', (s) => { s.clear(); });

// Object URLs for photos, cached so images don't flicker on re-render.
const urlCache = new Map();
export async function photoURL(id) {
  if (!id) return null;
  if (urlCache.has(id)) return urlCache.get(id);
  const blob = await photoGet(id);
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  urlCache.set(id, url);
  return url;
}
export function photoURLSync(id) { return urlCache.get(id) || null; }
export function forgetPhotoURL(id) {
  const u = urlCache.get(id);
  if (u) { URL.revokeObjectURL(u); urlCache.delete(id); }
}
