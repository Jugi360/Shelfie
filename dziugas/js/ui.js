// Shared UI pieces: escaping, icons, covers, sheets, toasts, drag-to-reorder.
import { state, authorsOf, inMine } from './store.js';
import { photoURL, photoURLSync } from './db.js';
import { tintForTitle, fallbackPastel } from './tint.js';
import { haptic } from './feel.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const plural = (n, one, many) => n + ' ' + (n === 1 ? one : (many || one + 's'));

const P = (d, extra = '') => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${extra}>${d}</svg>`;
export const icon = {
  home: P('<path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z"/>'),
  books: P('<path d="M5 4h4v16H5zM11 4h4v16h-4zM17 5l3 .8-3.6 14.4-3-.8"/>'),
  scan: P('<path d="M4 7V5a1 1 0 0 1 1-1h2M17 4h2a1 1 0 0 1 1 1v2M20 17v2a1 1 0 0 1-1 1h-2M7 20H5a1 1 0 0 1-1-1v-2M8 8v8M11 8v8M14 8v8M17 8v8"/>'),
  note: P('<path d="M4 20l4-1 11-11-3-3L5 16z"/><path d="M14 6l3 3"/>'),
  you: P('<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>'),
  back: P('<path d="M15 5l-7 7 7 7"/>'),
  close: P('<path d="M6 6l12 12M18 6L6 18"/>'),
  check: P('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  plus: P('<path d="M12 5v14M5 12h14"/>'),
  search: P('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>'),
  camera: P('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>'),
  heart: P('<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>'),
  heartFill: P('<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" fill="currentColor"/>'),
  star: P('<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>'),
  undo: P('<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>'),
  grip: P('<path d="M9 6h.01M9 12h.01M9 18h.01M15 6h.01M15 12h.01M15 18h.01"/>', 'stroke-width="3"'),
  dice: P('<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M9 9h.01M15 15h.01M15 9h.01M9 15h.01M12 12h.01"/>', 'stroke-width="2.2"'),
  pin: P('<path d="M12 21s-6-5.3-6-10a6 6 0 0 1 12 0c0 4.7-6 10-6 10z"/><circle cx="12" cy="11" r="2.2"/>'),
  grid: P('<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>'),
  chart: P('<path d="M5 20V10M12 20V4M19 20v-7"/>'),
  gift: P('<rect x="4" y="9" width="16" height="11" rx="2"/><path d="M12 9v11M4 13h16M12 9c-2-4-6-4-6-1.5S12 9 12 9zM12 9c2-4 6-4 6-1.5S12 9 12 9z"/>'),
  flame: P('<path d="M12 21c4 0 6-2.7 6-6 0-4-3-6-4-9-1 2-2 3-3 3 0-2-1-4-2-5 0 4-3 6-3 11 0 3.3 2 6 6 6z"/>'),
  more: P('<path d="M6 12h.01M12 12h.01M18 12h.01"/>', 'stroke-width="3"'),
  trash: P('<path d="M5 7h14M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>'),
  edit: P('<path d="M4 20h4L19 9l-4-4L4 16z"/>'),
  share: P('<path d="M12 15V3M8 7l4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>'),
  sparkle: P('<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>'),
  sort: P('<rect x="6" y="3" width="12" height="17" rx="2"/><path d="M3 7v11M21 7v11"/>'),
  torch: P('<path d="M9 2h6l-1 6h-4zM10 8h4v13h-4z"/>'),
  keyboard: P('<rect x="2" y="6" width="20" height="13" rx="3"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 15h10"/>'),
  layers: P('<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>'),
  book: P('<path d="M5 4h10a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h10"/>'),
  settings: P('<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14 3h-4l-.5 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6A7 7 0 0 0 5 12a7 7 0 0 0 .1 1.2l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2L10 21h4l.5-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z"/>'),
};

// ---------- covers ----------
export function bookTint(b) { return (b && b.tint) || tintForTitle(b ? b.title : ''); }

// Inside a series every title starts the same, so show the part that differs:
// "Harry Potter and the Goblet of Fire" → "Goblet of Fire", "Catching Fire (Hunger Games, Book Two)" → "Catching Fire"
export function shortTitle(b, c) {
  const full = String(b.title || '');
  const bare = full.replace(/\s*\([^)]*\)\s*$/, '').trim() || full;
  const name = c && c.kind === 'series' ? String(c.name || '').trim() : '';
  if (!name || bare.length <= name.length || !bare.toLowerCase().startsWith(name.toLowerCase()) || /[\p{L}\p{N}]/u.test(bare[name.length])) return bare;
  const rest = bare.slice(name.length).replace(/^[\s:;,.\-–—]+/, '').replace(/^(and|&)\s+/i, '').replace(/^(the|a|an)\s+/i, '').trim();
  return rest ? rest[0].toUpperCase() + rest.slice(1) : bare;
}

export function coverHTML(b, opts = {}) {
  const t = bookTint(b);
  const c = b && b.collectionId ? state.collections[b.collectionId] : null;
  const cls = 'cover' + (opts.cls ? ' ' + opts.cls : '');
  const vt = opts.vt ? ` style="view-transition-name:${opts.vt}"` : '';
  const photo = b && (b.ownCoverId || b.coverId);
  const useTile = c && c.uniform && !opts.real;
  if (useTile) {
    return `<div class="${cls} cover-tile" data-cover="${esc(b.id)}" style="--tile:${esc(c.color)}"${vt ? '' : ''}>
      <span class="tile-no">No.&nbsp;${esc(b.collectionNo ?? '?')}</span>
      <span class="tile-title">${esc(b.title)}</span>
      <span class="tile-coll">${esc(c.name)}</span></div>`;
  }
  if (photo || (b && b.coverUrl)) {
    const sync = photo ? photoURLSync(photo) : null;
    const src = sync || (!photo ? b.coverUrl : '');
    return `<div class="${cls}" data-cover="${esc(b.id)}" style="--cover-bg:${esc(t.soft)}">
      <img alt="" draggable="false" ${sync ? 'class="in"' : 'loading="lazy"'} decoding="async" ${photo ? `data-photo="${esc(photo)}"` : ''} ${src ? `src="${esc(src)}"` : ''} onload="this.classList.add('in')" onerror="this.closest('.cover').classList.add('broken')">
      <span class="cover-fallback" style="background:${esc(fallbackPastel(b.title))}"><b>${esc(b.title)}</b><i>${esc(authorsOf(b))}</i></span></div>`;
  }
  return `<div class="${cls} cover-blank" data-cover="${b ? esc(b.id) : ''}" style="background:${esc(fallbackPastel(b ? b.title : ''))}"><b>${esc(b ? b.title : '')}</b><i>${esc(b ? authorsOf(b) : '')}</i></div>`;
}

// Fill in images stored in IndexedDB after a render.
export async function hydratePhotos(root = document) {
  for (const img of $$('img[data-photo]', root)) {
    if (img.getAttribute('src')) continue;
    const url = await photoURL(img.dataset.photo);
    if (url) img.src = url; else img.closest('.cover')?.classList.add('broken');
  }
}

export function stars(n, opts = {}) {
  let s = `<span class="stars${opts.big ? ' big' : ''}" ${opts.act ? 'role="radiogroup" aria-label="Rating"' : 'aria-label="' + n + ' stars"'}>`;
  for (let i = 1; i <= 5; i++) {
    const on = n >= i ? 'on' : n >= i - 0.5 ? 'half' : '';
    s += opts.act ? `<button type="button" class="star ${on}" data-act="${opts.act}" data-val="${i}" aria-label="${i} star${i > 1 ? 's' : ''}">★</button>` : `<span class="star ${on}">★</span>`;
  }
  return s + '</span>';
}

export function progressRing(pct, size = 64, stroke = 7, label = '') {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, off = c * (1 - Math.min(1, Math.max(0, pct)));
  return `<span class="ring" style="width:${size}px;height:${size}px"><svg viewBox="0 0 ${size} ${size}" aria-hidden="true">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--pink-soft)" stroke-width="${stroke}"/>
    <circle class="ring-val" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--accent)" stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${off}" style="--c:${c}" transform="rotate(-90 ${size / 2} ${size / 2})"/></svg><span class="ring-label">${label}</span></span>`;
}

// ---------- toast ----------
let toastEl = null, toastTimer = 0;
const plainly = (t) => (inMine() ? String(t).replace(/\s*(?:💕|💗|💖|❤️|♥)/gu, '') : t); // fewer hearts on his side
export function toast(msg, opts = {}) {
  if (!toastEl) { toastEl = document.createElement('div'); toastEl.className = 'toast'; toastEl.setAttribute('role', 'status'); document.body.appendChild(toastEl); }
  toastEl.innerHTML = `<span>${esc(plainly(msg))}</span>${opts.action ? `<button type="button">${esc(opts.action)}</button>` : ''}`;
  if (opts.action) toastEl.querySelector('button').onclick = () => { opts.onAction && opts.onAction(); hide(); };
  toastEl.classList.remove('show'); void toastEl.offsetWidth; toastEl.classList.add('show');
  clearTimeout(toastTimer);
  const hide = () => toastEl.classList.remove('show');
  toastTimer = setTimeout(hide, opts.ms || 2600);
}

// ---------- sheets ----------
const sheetStack = [];
export function openSheet(html, opts = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap' + (opts.cls ? ' ' + opts.cls : '');
  wrap.innerHTML = `<div class="sheet-backdrop"></div><section class="sheet${opts.tall ? ' tall' : ''}" role="dialog" aria-modal="true" aria-label="${esc(opts.label || 'Panel')}"><div class="sheet-grab" aria-hidden="true"></div><div class="sheet-body">${html}</div></section>`;
  document.body.appendChild(wrap);
  document.body.classList.add('sheet-open');
  const sheet = wrap.querySelector('.sheet');
  const api = {
    el: sheet, wrap, body: wrap.querySelector('.sheet-body'),
    close(result) {
      if (api.closed) return; api.closed = true;
      sheet.style.pointerEvents = 'none'; // the closing panel swallows stray double taps instead of passing them through
      wrap.classList.remove('open'); wrap.classList.add('closing');
      sheet.style.transform = '';
      const i = sheetStack.indexOf(api); if (i >= 0) sheetStack.splice(i, 1);
      if (!sheetStack.length) document.body.classList.remove('sheet-open');
      setTimeout(() => wrap.remove(), 380);
      opts.onClose && opts.onClose(result);
    },
  };
  sheetStack.push(api);
  requestAnimationFrame(() => requestAnimationFrame(() => wrap.classList.add('open')));
  wrap.querySelector('.sheet-backdrop').addEventListener('click', () => api.close());
  // drag down to dismiss
  let startY = null, dy = 0, startT = 0;
  const grabZone = (e) => e.target.closest('.sheet-grab') || (api.body.scrollTop <= 0 && !e.target.closest('input,textarea,select,.no-drag,[data-drag]'));
  sheet.addEventListener('pointerdown', (e) => { if (!grabZone(e)) return; startY = e.clientY; dy = 0; startT = Date.now(); });
  sheet.addEventListener('pointermove', (e) => {
    if (startY == null) return;
    dy = Math.max(0, e.clientY - startY);
    if (dy > 6) { sheet.style.transition = 'none'; sheet.style.transform = `translateY(${dy}px)`; }
  });
  const end = () => {
    if (startY == null) return;
    sheet.style.transition = '';
    const v = dy / Math.max(1, Date.now() - startT);
    if (dy > 120 || (dy > 40 && v > 0.6)) api.close(); else sheet.style.transform = '';
    startY = null;
  };
  sheet.addEventListener('pointerup', end); sheet.addEventListener('pointercancel', end);
  haptic('light');
  return api;
}
export function closeTopSheet() { const s = sheetStack[sheetStack.length - 1]; if (s) { s.close(); return true; } return false; }
export function closeAllSheets() { [...sheetStack].forEach((s) => s.close()); }

export function confirmSheet({ title, text, yes = 'Yes', no = 'Cancel', danger = false }) {
  return new Promise((resolve) => {
    const s = openSheet(`<h2 class="sheet-title">${esc(title)}</h2>${text ? `<p class="muted">${esc(text)}</p>` : ''}
      <div class="row gap mt"><button type="button" class="btn ghost grow" data-no>${esc(no)}</button><button type="button" class="btn grow ${danger ? 'danger' : ''}" data-yes>${esc(yes)}</button></div>`, { onClose: (r) => resolve(!!r), label: title });
    s.body.querySelector('[data-no]').onclick = () => s.close(false);
    s.body.querySelector('[data-yes]').onclick = () => { haptic(danger ? 'warn' : 'tap'); s.close(true); };
  });
}

export function promptSheet({ title, value = '', placeholder = '', yes = 'Save', type = 'text', label }) {
  return new Promise((resolve) => {
    const s = openSheet(`<h2 class="sheet-title">${esc(title)}</h2><form class="stack mt" data-form>
      <label class="field"><span>${esc(label || title)}</span><input name="v" type="${type}" ${type === 'number' ? 'inputmode="numeric"' : ''} value="${esc(value)}" placeholder="${esc(placeholder)}" autocomplete="off"></label>
      <button class="btn" type="submit">${esc(yes)}</button></form>`, { onClose: (r) => resolve(r ?? null), label: title });
    const f = s.body.querySelector('[data-form]');
    const inp = f.querySelector('input');
    setTimeout(() => inp.focus(), 320);
    f.onsubmit = (e) => { e.preventDefault(); s.close(inp.value.trim()); };
  });
}

// ---------- drag to reorder (long-press on touch, grab handle anywhere) ----------
export function makeSortable(list, { item = '[data-sort-id]', onDone }) {
  if (list._sortable) { list._sortable.onDone = onDone; return; }
  const self = list._sortable = { onDone };
  let dragEl = null, startY = 0, timer = 0, placeholderIdx = 0, items = [], h = 0, pointerId = null, started = false;
  const begin = (el, y) => {
    dragEl = el; started = true;
    items = [...list.querySelectorAll(item)];
    const r = el.getBoundingClientRect(); h = r.height + parseFloat(getComputedStyle(list).rowGap || getComputedStyle(list).gap || 0);
    placeholderIdx = items.indexOf(el);
    el.classList.add('dragging');
    list.classList.add('sorting');
    startY = y;
    haptic('medium');
  };
  list.addEventListener('pointerdown', (e) => {
    const el = e.target.closest(item);
    if (!el || e.button > 0) return;
    const handle = e.target.closest('[data-drag]');
    pointerId = e.pointerId; startY = e.clientY; started = false;
    if (handle) { e.preventDefault(); begin(el, e.clientY); list.setPointerCapture?.(e.pointerId); return; }
    timer = setTimeout(() => { begin(el, startY); try { list.setPointerCapture(pointerId); } catch (x) {} }, 420);
  });
  list.addEventListener('pointermove', (e) => {
    if (!started) { if (Math.abs(e.clientY - startY) > 8) clearTimeout(timer); return; }
    e.preventDefault();
    const dy = e.clientY - startY;
    dragEl.style.transform = `translateY(${dy}px) scale(1.03)`;
    const from = items.indexOf(dragEl);
    let to = Math.max(0, Math.min(items.length - 1, from + Math.round(dy / h)));
    if (to !== placeholderIdx) { placeholderIdx = to; haptic('select'); }
    items.forEach((el, i) => {
      if (el === dragEl) return;
      let shift = 0;
      if (from < to && i > from && i <= to) shift = -h;
      if (from > to && i < from && i >= to) shift = h;
      el.style.transform = shift ? `translateY(${shift}px)` : '';
    });
  }, { passive: false });
  const end = () => {
    clearTimeout(timer);
    if (!started) return;
    started = false;
    const from = items.indexOf(dragEl);
    const ids = items.map((x) => x.dataset.sortId);
    const [m] = ids.splice(from, 1); ids.splice(placeholderIdx, 0, m);
    items.forEach((el) => { el.style.transform = ''; });
    dragEl.classList.remove('dragging'); list.classList.remove('sorting');
    dragEl = null;
    // a drag must not also count as a tap on the book
    const swallow = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
    list.addEventListener('click', swallow, { capture: true, once: true });
    setTimeout(() => list.removeEventListener('click', swallow, { capture: true }), 400);
    if (from !== placeholderIdx) { haptic('tap'); self.onDone && self.onDone(ids); }
  };
  list.addEventListener('pointerup', end); list.addEventListener('pointercancel', end);
  list.addEventListener('contextmenu', (e) => { if (e.target.closest(item)) e.preventDefault(); });
}

export function timeAgo(t) {
  if (!t) return 'not started';
  const d = Math.floor((Date.now() - t) / 86400000);
  if (d <= 0) return 'today';
  if (d === 1) return 'yesterday';
  if (d < 7) return d + ' days ago';
  if (d < 14) return 'last week';
  if (d < 60) return Math.floor(d / 7) + ' weeks ago';
  return Math.floor(d / 30) + ' months ago';
}
export function fmtDate(t) { return t ? new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : ''; }
export function greeting() { const h = new Date().getHours(); return h < 5 ? 'Up late' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; }

// Resize a photo before storing it, so the phone doesn't fill up.
export async function shrinkImage(fileOrBlob, max = 1600, quality = 0.85) {
  const bmp = await createImageBitmap(fileOrBlob, { imageOrientation: 'from-image' }).catch(() => createImageBitmap(fileOrBlob));
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  c.getContext('2d').drawImage(bmp, 0, 0, w, h);
  if (bmp.close) bmp.close();
  return await new Promise((res) => c.toBlob(res, 'image/jpeg', quality));
}

export function pickPhoto({ capture = true } = {}) {
  return new Promise((resolve) => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'image/*';
    if (capture) inp.setAttribute('capture', 'environment');
    inp.style.display = 'none';
    document.body.appendChild(inp);
    inp.onchange = () => { resolve(inp.files && inp.files[0] ? inp.files[0] : null); inp.remove(); };
    window.addEventListener('focus', () => setTimeout(() => { if (document.body.contains(inp) && !inp.files.length) { inp.remove(); resolve(null); } }, 1200), { once: true });
    inp.click();
  });
}
