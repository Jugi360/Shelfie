// Figure collections (LPS, Sonny Angel): the catalogues, her ticks, and the picture links.
import { state, commit } from './store.js';

export const KINDS = {
  lps: { id: 'lps', title: 'Littlest Pet Shop', short: 'LPS', noun: 'pet', nouns: 'pets', chWord: 'Animal', chWords: 'Animals', groupWord: 'Series', hasNo: true, tint: '#E6DDF7', ink: '#5B3FA0', icon: '../icons/lps.png' },
  sa: { id: 'sa', title: 'Sonny Angel', short: 'Sonny Angels', noun: 'angel', nouns: 'angels', chWord: 'Character', chWords: 'Characters', groupWord: 'Series', hasNo: false, tint: '#FCEBD6', ink: '#8A4B12', icon: '../icons/sa.png' },
};

const cats = {};
const loading = {};
export function catalogue(kind) { return cats[kind] || null; }
export function loadCatalogue(kind) {
  if (cats[kind]) return Promise.resolve(cats[kind]);
  if (loading[kind]) return loading[kind];
  loading[kind] = fetch(`../data/${kind}.json`).then((r) => { if (!r.ok) throw new Error('catalogue'); return r.json(); }).then((c) => {
    c.byId = Object.fromEntries(c.items.map((x, i) => [x.id, Object.assign(x, { i })]));
    c.groupById = Object.fromEntries(c.groups.map((g, i) => [g.id, Object.assign(g, { i })]));
    c.inGroup = {}; c.inCh = {};
    for (const it of c.items) { (c.inGroup[it.g] || (c.inGroup[it.g] = [])).push(it); (c.inCh[it.ch] || (c.inCh[it.ch] = [])).push(it); }
    cats[kind] = c;
    return c;
  });
  loading[kind].catch(() => { delete loading[kind]; });
  return loading[kind];
}

// ---------- her ticks ----------
// On Dziugas's phone (view only) the ticks come from her shared collection instead.
let viewerSource = null;
export function setViewerSource(fn) { viewerSource = fn; }
export const isViewer = () => state.settings.cloudRole === 'viewer';
export function figState(kind) {
  if (isViewer()) { const v = viewerSource && viewerSource(kind); return v || { own: {}, wish: {}, fav: {} }; }
  const f = state.figs || (state.figs = {});
  const k = f[kind] || (f[kind] = { own: {}, wish: {}, fav: {} });
  if (!k.fav) k.fav = {};
  return k;
}
export const loves = (kind, id) => !!figState(kind).fav[id];
export function toggleFav(kind, id) {
  const s = figState(kind);
  if (s.fav[id]) delete s.fav[id]; else s.fav[id] = Date.now();
  commit();
  return !!s.fav[id];
}
// what travels to Dziugas's phone (inside her shared collections)
export function figsForSharing() {
  const out = {};
  for (const k of ['lps', 'sa']) { const s = figState(k); out[k] = { own: s.own, wish: s.wish, fav: s.fav }; }
  return out;
}
export const owns = (kind, id) => !!figState(kind).own[id];
export const wants = (kind, id) => !!figState(kind).wish[id];
export const ownCount = (kind, id) => (figState(kind).own[id] || {}).n || 0;
export function setOwned(kind, id, on, n) {
  const s = figState(kind);
  if (on) { s.own[id] = { at: (s.own[id] && s.own[id].at) || Date.now(), n: Math.max(1, n || (s.own[id] && s.own[id].n) || 1) }; delete s.wish[id]; }
  else { delete s.own[id]; delete s.fav[id]; }
  commit();
}
export function setCount(kind, id, n) {
  const s = figState(kind);
  if (n <= 0) delete s.own[id]; else s.own[id] = { at: (s.own[id] && s.own[id].at) || Date.now(), n };
  commit();
}
export function toggleWish(kind, id) {
  const s = figState(kind);
  if (s.wish[id]) delete s.wish[id]; else s.wish[id] = Date.now();
  commit();
  return !!s.wish[id];
}
// secrets and Robby Angels are bonus finds: they don't count towards finishing a series
export function progress(kind, items) {
  const own = figState(kind).own;
  items = items.filter((x) => !x.rare);
  const have = items.filter((x) => own[x.id]).length;
  return { have, total: items.length, pct: items.length ? have / items.length : 0 };
}
export function recent(kind, n = 8) {
  const c = catalogue(kind); if (!c) return [];
  return Object.entries(figState(kind).own).sort((a, b) => b[1].at - a[1].at).map(([id]) => c.byId[id]).filter(Boolean).slice(0, n);
}

// ---------- pictures ----------
// Every figure picture lives inside Shelfie itself (figs/lps/…, figs/sa/…), so once it has been saved on the phone
// it shows instantly, even offline. The original web address is only a fallback if a saved picture is ever missing.
export const localImg = (kind, it) => `../figs/${kind}/${it.id}.webp`;
export function imgURL(kind, it, px = 300) {
  if (it.url) return kind === 'lps' ? it.url.replace('{S}', String(Math.round(px * 1.25))) : it.url + (it.url.includes('?') ? '&' : '?') + 'width=' + Math.round(px * 1.4);
  if (kind === 'lps') return 'https://blogger.googleusercontent.com/img/b/' + it.img.replace('{S}', String(Math.round(px * 1.25)));
  return 'https://www.sonnyangel.com/renewal/wp-content/uploads/' + encodeURI(it.img);
}
export function imgFallback(kind, it) { return imgURL(kind, it, 400); }
export function figImg(kind, it, px = 300, cls = '') {
  const fb = imgFallback(kind, it);
  return `<img class="fig-img ${it.rare ? 'photo' : ''} ${cls}" alt="" decoding="async" draggable="false" src="${localImg(kind, it)}" onerror="if(!this.dataset.fb){this.dataset.fb=1;this.src='${fb}'}else{this.classList.add('broken')}">`;
}
export const RARE = { secret: 'Secret', robby: 'Robby' };

// ---------- keep every picture on the phone ----------
// Downloads all the figure pictures once (about 11 MB) into the phone's storage. After that, nothing waits on the internet.
export const PIC_CACHE = 'dz-figs';
let saving = null;
const picListeners = new Set();
export const picState = { done: 0, total: 0, running: false, ok: localStorage.getItem('dz-shelfie-pics') === 'all' };
export function onPics(fn) { picListeners.add(fn); return () => picListeners.delete(fn); }
const emitPics = () => picListeners.forEach((f) => { try { f(picState); } catch (e) {} });
export function saveAllPictures() {
  if (saving) return saving;
  if (!('caches' in window)) return Promise.resolve(false);
  saving = (async () => {
    picState.running = true; emitPics();
    try {
      const [l, s] = await Promise.all([loadCatalogue('lps'), loadCatalogue('sa')]);
      const urls = [...l.items.map((it) => localImg('lps', it)), ...s.items.map((it) => localImg('sa', it))].map((u) => new URL(u, location.href).href);
      const cache = await caches.open(PIC_CACHE);
      const have = new Set((await cache.keys()).map((r) => r.url));
      const todo = urls.filter((u) => !have.has(u));
      picState.total = urls.length; picState.done = urls.length - todo.length; emitPics();
      let i = 0, failed = 0;
      const worker = async () => {
        while (i < todo.length) {
          const u = todo[i++];
          try { const r = await fetch(u, { cache: 'no-cache' }); if (r.ok) await cache.put(u, r); else failed++; } catch (e) { failed++; }
          picState.done++; if (picState.done % 20 === 0) emitPics();
        }
      };
      await Promise.all(Array.from({ length: 6 }, worker));
      picState.ok = !failed;
      if (!failed) localStorage.setItem('dz-shelfie-pics', 'all');
      return !failed;
    } finally { picState.running = false; saving = null; emitPics(); }
  })();
  return saving;
}
// quietly start it after the app opens (skipped when the phone asks to save data)
export function autoSavePictures() {
  if (picState.ok) return;
  const c = navigator.connection;
  if (c && (c.saveData || /2g/.test(c.effectiveType || ''))) return;
  setTimeout(() => saveAllPictures().catch(() => {}), 3000);
}

// find by number: "225", "#225", "g7 225", "ln-3"
export function findByNumber(kind, q) {
  const c = catalogue(kind); if (!c) return null;
  const t = String(q || '').toUpperCase().replace(/G7/g, '').replace(/[#\s]/g, '').replace(/^-/, '');
  if (!t) return null;
  return c.items.find((x) => x.no && x.no.replace('#', '').toUpperCase() === t) || null;
}
export function search(kind, q) {
  const c = catalogue(kind); if (!c) return [];
  const t = String(q || '').trim().toLowerCase();
  if (!t) return [];
  const num = findByNumber(kind, t);
  const words = t.split(/\s+/);
  const hits = c.items.filter((x) => {
    const g = c.groupById[x.g];
    const hay = (x.name + ' ' + x.ch + ' ' + (x.no || '') + ' ' + (g ? g.name : '') + ' ' + (x.lines || []).join(' ')).toLowerCase();
    return words.every((w) => hay.includes(w));
  });
  if (num) return [num, ...hits.filter((x) => x !== num)];
  return hits;
}

// the characters / animals, biggest families first; one-offs at the end
export function characters(kind) {
  const c = catalogue(kind); if (!c) return [];
  return Object.entries(c.inCh).map(([name, items]) => ({ name, items })).sort((a, b) => (b.items.length > 1) - (a.items.length > 1) || a.name.localeCompare(b.name));
}
