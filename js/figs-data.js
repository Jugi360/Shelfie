// Figure collections (LPS, Sonny Angel): the catalogues, her ticks, and the picture links.
import { state, commit } from './store.js';

export const KINDS = {
  lps: { id: 'lps', title: 'Littlest Pet Shop', short: 'LPS', noun: 'pet', nouns: 'pets', chWord: 'Animal', chWords: 'Animals', groupWord: 'Series', hasNo: true, tint: '#E6DDF7', ink: '#5B3FA0', icon: './icons/lps.png' },
  sa: { id: 'sa', title: 'Sonny Angel', short: 'Sonny Angels', noun: 'angel', nouns: 'angels', chWord: 'Character', chWords: 'Characters', groupWord: 'Series', hasNo: false, tint: '#FCEBD6', ink: '#8A4B12', icon: './icons/sa.png' },
};

const cats = {};
const loading = {};
export function catalogue(kind) { return cats[kind] || null; }
export function loadCatalogue(kind) {
  if (cats[kind]) return Promise.resolve(cats[kind]);
  if (loading[kind]) return loading[kind];
  loading[kind] = fetch(`./data/${kind}.json`).then((r) => { if (!r.ok) throw new Error('catalogue'); return r.json(); }).then((c) => {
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
export function progress(kind, items) {
  const own = figState(kind).own;
  const have = items.filter((x) => own[x.id]).length;
  return { have, total: items.length, pct: items.length ? have / items.length : 0 };
}
export function recent(kind, n = 8) {
  const c = catalogue(kind); if (!c) return [];
  return Object.entries(figState(kind).own).sort((a, b) => b[1].at - a[1].at).map(([id]) => c.byId[id]).filter(Boolean).slice(0, n);
}

// ---------- pictures ----------
// LPS pictures come from the LPS Merch database (Google's image server can resize them).
// Sonny Angel pictures come from the official Sonny Angel site, resized by a free image service; if that
// service is ever down, the picture falls back to the original file.
export function imgURL(kind, it, px = 300) {
  if (kind === 'lps') return 'https://blogger.googleusercontent.com/img/b/' + it.img.replace('{S}', String(Math.round(px * 1.25)));
  return `https://wsrv.nl/?url=www.sonnyangel.com/renewal/wp-content/uploads/${encodeURI(it.img)}&h=${Math.round(px * 1.4)}&output=webp&q=82`;
}
export function imgFallback(kind, it) {
  return kind === 'lps' ? '' : 'https://www.sonnyangel.com/renewal/wp-content/uploads/' + encodeURI(it.img);
}
export function figImg(kind, it, px = 300, cls = '') {
  const fb = imgFallback(kind, it);
  return `<img class="fig-img ${cls}" alt="" loading="lazy" decoding="async" draggable="false" src="${imgURL(kind, it, px)}" onload="this.classList.add('in')" ${fb ? `onerror="if(!this.dataset.fb){this.dataset.fb=1;this.src='${fb}'}else{this.classList.add('broken')}"` : `onerror="this.classList.add('broken')"`}>`;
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
