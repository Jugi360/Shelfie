// One shelf: the illustrated bookcase, the real photo, "Find this book", scanning the shelf in order.
import { state, shelfPath, book as getBook, updateBook, placeBookOnShelf, removeFromShelf, deleteShelf, commit, savePhoto, authorsOf, shelfUnits, tidyStacks, makeStack, unstack, setStackOrder, addToStack, standUp } from '../store.js';
import { esc, icon, bookTint, openSheet, promptSheet, confirmSheet, toast, makeSortable, coverHTML, hydratePhotos, plural } from '../ui.js';
import { photoURL, photoURLSync, photoDel } from '../db.js';
import { bookPicker } from '../sheets.js';
import { collectionBooks } from '../store.js';
import { openScanner } from '../scanner.js';
import { haptic, sound } from '../feel.js';
import { back } from '../app.js';
import { hashCode } from '../tint.js';

export const deep = true;
export const tab = 'library';

function ordinal(n) { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }

const spineW = (b) => Math.max(16, Math.min(38, 14 + ((b && b.pages) || 250) / 28));
const PILE_W = 92;
const flatH = (b) => Math.max(15, Math.min(30, 13 + ((b && b.pages) || 250) / 34));

export function spinesHTML(shelf, findId) {
  const ids = shelf.bookIds || [];
  if (!ids.length) return `<div class="spines" style="align-items:center;justify-content:center"><span class="small" style="color:#9C7A64;padding:40px 0">An empty shelf — scan it to fill it ✨</span></div>`;
  if (shelf.loose) return `<div class="spines jumble ${findId ? 'finding' : ''}" data-spines>${ids.map((id) => {
    // a cart tier: books popped in any old way — some standing, some leaning, some lying down
    const b = getBook(id); if (!b) return '';
    const t = bookTint(b); const hsh = hashCode(b.id + b.title);
    const flat = hsh % 3 === 0; const lean = ((hsh >> 3) % 2 ? 1 : -1) * (6 + (hsh % 12));
    return flat
      ? `<button class="spine lying ${id === findId ? 'found' : ''}" data-act="spine" data-id="${id}" style="width:${PILE_W - 10 + (hsh % 14)}px;height:${flatH(b)}px;background:${t.soft}" aria-label="${esc(b.title)}"><span>${esc(b.title)}</span></button>`
      : `<button class="spine ${id === findId ? 'found' : ''}" data-act="spine" data-id="${id}" style="width:${spineW(b)}px;height:${100 + (hsh % 30)}px;background:${t.soft};--lean:${(hsh >> 5) % 3 ? 0 : lean}deg" aria-label="${esc(b.title)}"><span>${esc(b.title)}</span></button>`;
  }).join('')}</div>`;
  return `<div class="spines ${findId ? 'finding' : ''}" data-spines>${shelfUnits(shelf).map((u) => {
    if (u.sid) {
      // a pile: bottom book first in the data, so draw it top-down reversed
      const hasFound = u.ids.includes(findId);
      return `<button class="pile ${hasFound ? 'has-found' : ''}" data-act="pile" data-sid="${u.sid}" aria-label="${u.ids.length === 1 ? 'Book lying on its side' : 'Stack of ' + u.ids.length + ' books'}">${[...u.ids].reverse().map((id) => {
        const b = getBook(id); if (!b) return '';
        const t = bookTint(b);
        const w = PILE_W - 14 + (hashCode(b.title) % 15);
        return `<span class="flat ${id === findId ? 'found' : ''}" style="width:${w}px;height:${flatH(b)}px;background:${t.soft}"><span>${esc(b.title)}</span></span>`;
      }).join('')}</button>`;
    }
    const id = u.ids[0]; const b = getBook(id); if (!b) return '';
    const t = bookTint(b);
    const h = 108 + (hashCode(b.title) % 36);
    return `<button class="spine ${id === findId ? 'found' : ''}" data-act="spine" data-id="${id}" style="width:${spineW(b)}px;height:${h}px;background:${t.soft}" aria-label="${esc(b.title)}"><span>${esc(b.title)}</span></button>`;
  }).join('')}</div>`;
}

// ---------- covers facing out ----------
// A face-out shelf is a row of spots. A spot is either a pile of books standing one behind the other
// (the front one faces you) or a whole set standing spine-out, like her Penguin Little Black Classics.
// shelf.slots = [{ id, kind: 'books', ids: [front, behind, …] } | { id, kind: 'set', cid }]
export function syncSlots(s) {
  if (!s.face) return false;
  const before = JSON.stringify(s.slots || []);
  const want = new Set(s.bookIds || []);
  const seen = new Set();
  let slots = (s.slots || []).map((x) => x.kind === 'set' ? (state.collections[x.cid] ? x : null) : Object.assign({}, x, { ids: x.ids.filter((id) => want.has(id) && !seen.has(id) && seen.add(id) && getBook(id)) })).filter((x) => x && (x.kind === 'set' || x.ids.length));
  for (const id of s.bookIds || []) if (!seen.has(id) && getBook(id)) { slots.push({ id: 'sl' + Math.random().toString(36).slice(2, 9), kind: 'books', ids: [id] }); seen.add(id); }
  s.slots = slots;
  s.bookIds = slots.flatMap((x) => (x.kind === 'books' ? x.ids : []));
  return JSON.stringify(slots) !== before;
}
function slotsChanged(s) { s.bookIds = s.slots.flatMap((x) => (x.kind === 'books' ? x.ids : [])); for (const id of s.bookIds) { const b = getBook(id); if (b) { b.shelfId = s.id; b.placeX = null; } } commit(); }

export function facesHTML(shelf, findId) {
  syncSlots(shelf);
  const slots = shelf.slots || [];
  if (!slots.length) return `<div class="spines faces" style="align-items:center;justify-content:center"><span class="small" style="color:#9C7A64;padding:40px 0;text-align:center">Covers facing out ✨<br>Add a book or a set below</span></div>`;
  return `<div class="spines faces ${findId ? 'finding' : ''}" data-faces>${slots.map((sl, si) => {
    if (sl.kind === 'set') {
      const c = state.collections[sl.cid]; const bs = collectionBooks(sl.cid); const n = Math.max(bs.length, Math.min(c.total || 0, 40)) || 6;
      const dark = isDark(c.color);
      return `<button class="fslot set" data-act="slot" data-slot="${sl.id}" style="--sc:${esc(c.color)};--n:${Math.min(n, 24)}" aria-label="${esc(c.name)} set"><span class="set-spines">${Array.from({ length: Math.min(n, 24) }, (_, k) => `<i style="--k:${k}" class="${k < bs.length ? 'has' : ''}"></i>`).join('')}</span><span class="set-label ${dark ? 'light' : ''}">${esc(c.name)}</span></button>`;
    }
    const front = getBook(sl.ids[0]);
    const behind = sl.ids.slice(1).map(getBook).filter(Boolean);
    const has = findId && sl.ids.includes(findId);
    return `<button class="fslot ${has ? 'has-found' : ''}" data-act="slot" data-slot="${sl.id}" style="--behind:${behind.length};--i:${si}" aria-label="${esc(front.title)}${behind.length ? ', with ' + plural(behind.length, 'book') + ' behind' : ''}">
      ${behind.slice().reverse().map((b, k) => `<span class="fs-cover back ${b.id === findId ? 'found' : ''}" style="--k:${behind.length - k}">${coverHTML(b)}</span>`).join('')}
      <span class="fs-cover front ${front.id === findId ? 'found' : ''}">${coverHTML(front)}</span>
      ${behind.length ? `<span class="fs-count">+${behind.length}</span>` : ''}</button>`;
  }).join('')}</div>`;
}
function isDark(hex) { const m = String(hex || '').match(/^#?([0-9a-f]{6})$/i); if (!m) return false; const v = parseInt(m[1], 16); return ((v >> 16) * 0.3 + ((v >> 8) & 255) * 0.59 + (v & 255) * 0.11) < 110; }

function findFraction(shelf, b) {
  if (b.placeX != null) return b.placeX;
  // estimate by widths: thicker books take more room, a pile takes a book's length
  const units = shelfUnits(shelf);
  const w = (u) => (u.sid ? PILE_W : spineW(getBook(u.ids[0])));
  const total = units.reduce((a, u) => a + w(u), 0) || 1;
  let before = 0;
  for (const u of units) { if (u.ids.includes(b.id)) return (before + w(u) / 2) / total; before += w(u); }
  return 0.5;
}

export function faceWhere(s, id) { return whereText(s, id); }
function whereText(s, id) {
  if (s.face) {
    syncSlots(s);
    const si = (s.slots || []).findIndex((x) => x.kind === 'books' && x.ids.includes(id)); const sl = s.slots[si];
    if (!sl) return 'On this shelf';
    const k = sl.ids.indexOf(id);
    return `${ordinal(si + 1)} spot from the left — ${k === 0 ? 'at the front, facing you' : k === 1 ? 'just behind the front book' : ordinal(k) + ' book behind the front one'}`;
  }
  if (s.loose) { const c = state.cases[s.caseId]; return `Somewhere on the ${s.name.toLowerCase()}${c ? ' of the ' + c.name : ''}`; }
  const units = shelfUnits(s); const ui = units.findIndex((u) => u.ids.includes(id)); const u = units[ui];
  if (!u || !u.sid) return ordinal(ui + 1) + ' from the left';
  if (u.ids.length === 1) return `Lying on its side, ${ordinal(ui + 1)} from the left`;
  const top = u.ids.length - u.ids.indexOf(id);
  return `In the stack, ${ordinal(ui + 1)} from the left — ${top === 1 ? 'on top' : ordinal(top) + ' from the top'}`;
}

export function render(ctx) {
  const p = shelfPath(ctx.params[0]);
  if (!p) return `<div class="top-nav"><button class="icon-btn" data-back aria-label="Back">${icon.back}</button></div><div class="empty"><h3>Shelf not found</h3></div>`;
  const s = p.shelf;
  const findId = ctx.query.find;
  const fb = findId && getBook(findId);
  const photos = s.photoIds || [];
  let findBlock = '';
  if (fb && s.bookIds.includes(fb.id)) {
    const g = findFraction(s, fb);
    const n = photos.length; const pi = n ? Math.min(n - 1, Math.floor(g * n)) : -1; const local = n ? g * n - pi : g;
    ctx.find = { pi, local };
    findBlock = `<div class="card stack" style="gap:12px;background:var(--pink-faint)">
      <div class="row gap"><div style="width:46px;flex-shrink:0">${coverHTML(fb)}</div><div class="grow"><span class="tiny muted">Here it is ✨</span><br><b>${esc(fb.title)}</b><br><span class="small muted">${whereText(s, fb.id)} · ${plural(s.bookIds.length, 'book')} on this shelf</span></div></div>
      ${pi >= 0 ? `<div class="photo-find" data-photofind style="--fx:${(local * 100).toFixed(1)}%"><img alt="Your shelf" data-photo="${esc(photos[pi])}" ${photoURLSync(photos[pi]) ? `src="${photoURLSync(photos[pi])}"` : ''}><span class="spot"></span></div>
        <p class="tiny muted center">Not quite? Tap the right book in the photo and Shelfie will remember.</p>` : '<p class="tiny muted">Tip: take a photo of this shelf and “Find” will zoom right into it.</p>'}
    </div>`;
  }
  return `<div class="top-nav"><button class="icon-btn" data-back="/library?seg=places" aria-label="Back">${icon.back}</button>
      <div class="grow" style="min-width:0"><h1 style="font-size:22px">${esc(s.name)}</h1><span class="tiny muted">${esc([p.room && p.room.name, p.bookcase && p.bookcase.name].filter(Boolean).join(' · '))}</span></div>
      <button class="icon-btn" data-act="opts" aria-label="Shelf options">${icon.more}</button></div>
    <div class="stack">
      ${findBlock}
      <div class="bookcase ${s.face ? 'face-case' : ''}">${s.face ? facesHTML(s, fb ? fb.id : null) : spinesHTML(s, fb ? fb.id : null)}</div>
      ${s.face && (s.slots || []).some((x) => x.kind === 'books' && x.ids.length > 1) ? '<p class="tiny muted center" style="margin-top:-4px">Tap the shelf to peek at the books standing behind ✨</p>' : ''}
      <div class="row gap"><button class="btn grow" data-act="scan">${icon.scan}<span>Scan shelf</span></button><button class="btn ghost grow" data-act="add">${icon.plus}<span>Add a book</span></button></div>
      ${s.face ? `<button class="btn soft block" data-act="addset">📚 <span>Add a set (spines out)</span></button>` : s.bookIds.length >= 1 && !s.loose ? `<button class="btn soft block" data-act="stack">📚 <span>Books lying flat? Lay them down</span></button>` : ''}
      <div class="card stack" style="gap:10px"><div class="row between"><b>Shelf photo${photos.length > 1 ? 's' : ''}</b><button class="link" data-act="photo">${photos.length ? '+ Another angle' : 'Take one'}</button></div>
        ${photos.length ? `<div class="photo-strip">${photos.map((id, i) => `<button data-act="photomenu" data-i="${i}" aria-label="Photo ${i + 1}"><img alt="Shelf photo ${i + 1}" data-photo="${esc(id)}" ${photoURLSync(id) ? `src="${photoURLSync(id)}"` : ''}></button>`).join('')}</div><p class="tiny muted">Long shelf? Take photos left to right — Shelfie lines them up.</p>` : '<p class="small muted">A photo lets “Find this book” zoom into your real shelf and make the book glow.</p>'}</div>
      ${s.face ? ((s.slots || []).length ? `<div class="section-head mt-s"><h2>Left to right</h2><span class="tiny muted">Drag to move a spot</span></div>
      <div class="list" data-slots>${slotRows(s)}</div>` : '') : s.bookIds.length ? `<div class="section-head mt-s"><h2>${s.loose ? 'On this tier' : 'In order'}</h2><span class="tiny muted">${s.loose ? 'No order needed — just which tier' : 'Drag to fix the order'}</span></div>
      <div class="list" data-order>${orderRows(s)}</div>` : ''}
    </div>`;
}

function orderRows(s) {
  const st = s.stacks || {};
  let n = 0;
  return shelfUnits(s).map((u) => {
    n++;
    // inside a pile, list top book first — the way she'd see it
    const ids = u.sid ? [...u.ids].reverse() : u.ids;
    return ids.map((id, k) => { const b = getBook(id); const i = n - 1; const stacked = !!st[id]; return b ? `<div class="qrow ${stacked ? 'in-stack' : ''} ${stacked && k === 0 ? 'stack-top' : ''} ${stacked && k === ids.length - 1 ? 'stack-bottom' : ''}" data-sort-id="${id}"><span class="tiny" style="font-weight:700;width:20px;color:var(--accent)">${s.loose ? '' : stacked ? (k === 0 ? i + 1 : '') : i + 1}</span>${coverHTML(b)}<button class="grow" data-go="/book/${id}" style="text-align:left;min-width:0"><b class="small" style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(b.title)}</b><span class="tiny muted">${esc(authorsOf(b))}</span></button><button class="icon-btn clear" data-act="remove" data-id="${id}" aria-label="Take off this shelf" style="color:var(--muted-2)">${icon.close}</button>${stacked ? `<span class="flat-tag" aria-label="Lying flat">${ids.length === 1 ? 'on its side' : k === 0 ? 'top' : k === ids.length - 1 ? 'bottom' : 'flat'}</span>` : ''}<span class="handle" data-drag aria-label="Drag">${icon.grip}</span></div>` : ''; }).join('');
  }).join('');
}

function slotRows(s) {
  return (s.slots || []).map((sl, i) => {
    if (sl.kind === 'set') { const c = state.collections[sl.cid]; const n = collectionBooks(sl.cid).length; return `<div class="qrow" data-sort-id="${sl.id}"><span class="tiny" style="font-weight:700;width:20px;color:var(--accent)">${i + 1}</span><span class="cover" style="width:38px;background:${esc(c.color)}"></span><button class="grow" data-act="slot" data-slot="${sl.id}" style="text-align:left;min-width:0"><b class="small" style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(c.name)}</b><span class="tiny muted">A set, spines out · ${plural(n, 'book')}</span></button><span class="handle" data-drag aria-label="Drag">${icon.grip}</span></div>`; }
    const b = getBook(sl.ids[0]);
    return `<div class="qrow" data-sort-id="${sl.id}"><span class="tiny" style="font-weight:700;width:20px;color:var(--accent)">${i + 1}</span>${coverHTML(b)}<button class="grow" data-act="slot" data-slot="${sl.id}" style="text-align:left;min-width:0"><b class="small" style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(b.title)}</b><span class="tiny muted">${sl.ids.length > 1 ? `Facing out · ${plural(sl.ids.length - 1, 'book')} behind` : 'Facing out'}</span></button><span class="handle" data-drag aria-label="Drag">${icon.grip}</span></div>`;
  }).join('');
}

function unitsOfList(ids, st) {
  const out = [];
  for (const id of ids) { const sid = st[id]; const l = out[out.length - 1]; if (sid && l && l.sid === sid) l.ids.push(id); else out.push({ sid: sid || null, ids: [id] }); }
  return out;
}

export function mount(ctx) {
  const s = state.shelves[ctx.params[0]]; if (!s) return;
  const list = ctx.el.querySelector('[data-order]');
  if (list && !list._sortable) makeSortable(list, { onDone: (ids) => {
    // the list shows piles top-first; the shelf stores them bottom-first
    const st = s.stacks || {}; const out = [];
    for (const u of unitsOfList(ids, st)) out.push(...(u.sid ? [...u.ids].reverse() : u.ids));
    s.bookIds = out; for (const id of out) { const b = getBook(id); if (b) b.placeX = null; }
    tidyStacks(s); commit();
  } });
  const sl = ctx.el.querySelector('[data-slots]');
  if (sl && !sl._sortable) makeSortable(sl, { onDone: (ids) => { const by = Object.fromEntries((s.slots || []).map((x) => [x.id, x])); s.slots = ids.map((id) => by[id]).filter(Boolean); slotsChanged(s); } });
  const fc = ctx.el.querySelector('[data-faces]');
  if (fc && !fc._b) {
    fc._b = 1;
    // tap the empty part of the shelf: the books behind pop up for a peek
    fc.addEventListener('click', (e) => { if (e.target.closest('[data-slot]')) return; peek(fc); });
    if (ctx.query.find) setTimeout(() => peek(fc, true), 500);
  }
  if (s.face && syncSlots(s)) commit({ silent: true });
  const pf = ctx.el.querySelector('[data-photofind]');
  if (pf && !pf._b) {
    pf._b = 1;
    const img = pf.querySelector('img');
    const go = () => { setTimeout(() => { pf.classList.add('zoom'); haptic('success'); sound('soft'); }, 350); };
    if (img.complete && img.naturalWidth) go(); else img.addEventListener('load', go, { once: true });
    photoURL(img.dataset.photo).then((u) => { if (u && !img.src) img.src = u; });
    pf.addEventListener('click', (e) => {
      const r = pf.getBoundingClientRect();
      // undo the zoom to work out where she tapped on the real photo
      const fx = parseFloat(pf.style.getPropertyValue('--fx')) / 100;
      const zoomed = pf.classList.contains('zoom');
      let x = (e.clientX - r.left) / r.width;
      if (zoomed) x = fx + (x - fx) / 1.9;
      x = Math.max(0, Math.min(1, x));
      const n = (s.photoIds || []).length; const pi = ctx.find ? ctx.find.pi : 0;
      const g = n ? (pi + x) / n : x;
      updateBook(ctx.query.find, { placeX: g }, { silent: true });
      pf.style.setProperty('--fx', (x * 100).toFixed(1) + '%');
      haptic('success'); toast('Got it — I\'ll remember that spot 📍');
    });
  }
  const found = ctx.el.querySelector('.spine.found, .pile.has-found');
  if (found && !found._b && (found._b = 1)) setTimeout(() => found.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' }), 300);
}

function peek(fc, on) {
  const now = on != null ? on : !fc.classList.contains('peek');
  fc.classList.toggle('peek', now);
  if (now) { haptic('tap'); sound('soft'); clearTimeout(fc._t); fc._t = setTimeout(() => fc.classList.remove('peek'), 5200); }
}

export const actions = {
  slot: (el, e, ctx) => { const fc = el.closest('[data-faces]'); if (fc) peek(fc, true); slotSheet(ctx.params[0], el.dataset.slot); },
  addset: (el, e, ctx) => setPicker(ctx.params[0]),
  spine: (el) => { import('../app.js').then((m) => m.go('/book/' + el.dataset.id)); },
  scan: (el, e, ctx) => openScanner({ mode: 'shelf', shelfId: ctx.params[0] }),
  stack: (el, e, ctx) => stackPicker(ctx.params[0]),
  pile: (el, e, ctx) => pileSheet(ctx.params[0], el.dataset.sid),
  add: (el, e, ctx) => bookPicker({ title: 'Put which book on this shelf?', filter: (b) => b.shelfId !== ctx.params[0] && b.status !== 'wishlist', onPick: (id) => { placeBookOnShelf(id, ctx.params[0]); haptic('success'); } }),
  remove: (el) => { removeFromShelf(el.dataset.id); toast('Taken off this shelf'); },
  photo: (el, e, ctx) => openScanner({ mode: 'photo', onPhoto: async (blob) => { const id = await savePhoto(blob); const s = state.shelves[ctx.params[0]]; s.photoIds = (s.photoIds || []).concat(id); commit(); toast('Shelf photo saved 📸'); } }),
  photomenu: (el, e, ctx) => {
    const s = state.shelves[ctx.params[0]]; const i = Number(el.dataset.i);
    const sh = openSheet(`<h2 class="sheet-title">Photo ${i + 1}</h2><div class="stack mt"><button class="btn" data-a="retake">${icon.camera}<span>Retake</span></button>${i > 0 ? `<button class="btn ghost" data-a="left">Move left</button>` : ''}<button class="btn ghost" data-a="del" style="color:#C0394F">${icon.trash}<span>Delete photo</span></button></div>`, { label: 'Photo options' });
    sh.body.onclick = (ev) => {
      const a = ev.target.closest('[data-a]'); if (!a) return; sh.close();
      if (a.dataset.a === 'del') { const [id] = s.photoIds.splice(i, 1); photoDel(id).catch(() => {}); commit(); }
      if (a.dataset.a === 'left') { const [id] = s.photoIds.splice(i, 1); s.photoIds.splice(i - 1, 0, id); commit(); }
      if (a.dataset.a === 'retake') openScanner({ mode: 'photo', onPhoto: async (blob) => { const id = await savePhoto(blob); const old = s.photoIds[i]; s.photoIds[i] = id; photoDel(old).catch(() => {}); commit(); } });
    };
  },
  opts: (el, e, ctx) => {
    const s = state.shelves[ctx.params[0]];
    const sh = openSheet(`<h2 class="sheet-title">${esc(s.name)}</h2><div class="stack mt"><button class="btn ghost" data-a="rename">${icon.edit}<span>Rename shelf</span></button><button class="btn ghost" data-a="face">${s.face ? '📕 Spines out instead' : '🖼️ Covers facing out'}</button>${s.face ? '' : `<button class="btn ghost" data-a="loose">${s.loose ? '📏 Books are in order here' : '🛒 Books go in any old way here'}</button>`}<button class="btn ghost" data-a="clear">Take all books off</button><button class="btn ghost" data-a="del" style="color:#C0394F">${icon.trash}<span>Delete shelf</span></button></div>`, { label: 'Shelf options' });
    sh.body.onclick = async (ev) => {
      const a = ev.target.closest('[data-a]'); if (!a) return; sh.close();
      if (a.dataset.a === 'face') { setFace(s, !s.face); toast(s.face ? 'Covers facing out now 🖼️' : 'Spines out again 📕'); }
      if (a.dataset.a === 'loose') { s.loose = !s.loose; commit(); toast(s.loose ? 'No order needed on this one 🛒' : 'Order matters here now 📏'); }
      if (a.dataset.a === 'rename') { const n = await promptSheet({ title: 'Rename shelf', value: s.name }); if (n) { s.name = n; commit(); } }
      if (a.dataset.a === 'clear' && await confirmSheet({ title: 'Take all books off this shelf?', text: 'The books stay in your library.', yes: 'Clear shelf' })) { for (const id of [...s.bookIds]) removeFromShelf(id); }
      if (a.dataset.a === 'del' && await confirmSheet({ title: 'Delete this shelf?', text: 'The books stay in your library.', yes: 'Delete', danger: true })) { deleteShelf(s.id); commit(); back('/library?seg=places'); }
    };
  },
};

// Pick the books lying flat, tapping from the top of the pile down.
function stackPicker(shelfId, { sid = null } = {}) {
  const s = state.shelves[shelfId];
  const st = s.stacks || {};
  const pool = s.bookIds.filter((id) => !st[id]).map(getBook).filter(Boolean);
  const picked = [];
  const sh = openSheet(`<h2 class="sheet-title">Lying flat 📚</h2>
    <p class="muted small">Tap the books lying down together, <b>starting with the one on top</b>. Just one book on its side? Pick only that one.</p>
    <div class="pick-list mt" data-list>${pool.map((b) => `<button class="pick-row" data-id="${b.id}">${coverHTML(b)}<span class="grow"><span class="pt">${esc(b.title)}</span><br><span class="pa">${esc(authorsOf(b))}</span></span><span class="pick-no" data-no></span></button>`).join('') || '<p class="small muted center">Every book on this shelf is already in a stack.</p>'}</div>
    <button class="btn block mt" data-go-stack disabled>Pick a book</button>`, { label: 'Make a stack', tall: pool.length > 5 });
  hydratePhotos(sh.body);
  const btn = sh.body.querySelector('[data-go-stack]');
  const draw = () => {
    for (const r of sh.body.querySelectorAll('[data-id]')) { const i = picked.indexOf(r.dataset.id); r.classList.toggle('on', i >= 0); r.querySelector('[data-no]').textContent = i >= 0 ? (i === 0 ? 'top' : i + 1) : ''; }
    btn.disabled = !picked.length;
    btn.textContent = !picked.length ? 'Pick a book' : picked.length === 1 ? 'Lay it on its side' : `Stack these ${picked.length} books`;
  };
  sh.body.querySelector('[data-list]').addEventListener('click', (e) => {
    const r = e.target.closest('[data-id]'); if (!r) return;
    const i = picked.indexOf(r.dataset.id);
    if (i >= 0) picked.splice(i, 1); else picked.push(r.dataset.id);
    haptic('tap'); draw();
  });
  btn.onclick = () => { if (!picked.length) return; sh.close(); makeStack(shelfId, picked); haptic('success'); sound('pop'); toast(picked.length === 1 ? 'Laid on its side 📕' : `Stacked ${picked.length} books 📚`); };
}

function pileSheet(shelfId, sid) {
  const s = state.shelves[shelfId];
  const ids = () => s.bookIds.filter((id) => (s.stacks || {})[id] === sid).reverse(); // top first
  const sh = openSheet(`<h2 class="sheet-title">Stack of ${ids().length}</h2><p class="muted small">Top of the pile first — drag to fix the order.</p>
    <div class="list mt" data-pile></div>
    <button class="btn soft block mt" data-a="add">${icon.plus}<span>Put a book on top</span></button>
    <button class="btn ghost block mt-s" data-a="up">Stand ${ids().length === 1 ? 'it' : 'them all'} up</button>`, { label: 'Stack' });
  const box = sh.body.querySelector('[data-pile]');
  const draw = () => {
    const l = ids();
    if (!l.length) { sh.close(); return; }
    sh.body.querySelector('.sheet-title').textContent = l.length === 1 ? 'Lying on its side' : 'Stack of ' + l.length;
    box.innerHTML = l.map((id, k) => { const b = getBook(id); return `<div class="qrow" data-sort-id="${id}">${coverHTML(b)}<button class="grow" data-open="${id}" style="text-align:left;min-width:0"><b class="small" style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(b.title)}</b><span class="tiny muted">${k === 0 ? 'On top' : k === l.length - 1 ? 'At the bottom' : ordinal(k + 1) + ' from the top'}</span></button><button class="chip white" data-stand="${id}" style="padding:6px 10px;font-size:12px">Stand up</button><span class="handle" data-drag aria-label="Drag">${icon.grip}</span></div>`; }).join('');
    hydratePhotos(box);
  };
  draw();
  makeSortable(box, { onDone: (order) => { setStackOrder(shelfId, sid, order); haptic('tap'); draw(); } });
  sh.body.addEventListener('click', async (e) => {
    const o = e.target.closest('[data-open]'); if (o) { sh.close(); import('../app.js').then((m) => m.go('/book/' + o.dataset.open)); return; }
    const st = e.target.closest('[data-stand]'); if (st) { standUp(shelfId, st.dataset.stand); haptic('tap'); draw(); return; }
    const a = e.target.closest('[data-a]'); if (!a) return;
    if (a.dataset.a === 'up') { sh.close(); unstack(shelfId, sid); toast('All standing up again'); }
    if (a.dataset.a === 'add') { sh.close(); bookPicker({ title: 'Which book goes on top?', filter: (b) => b.status !== 'wishlist' && !(s.stacks || {})[b.id], onPick: (id) => { addToStack(shelfId, sid, id); haptic('success'); toast('On top of the pile 📚'); } }); }
  });
}

export function setFace(s, on) {
  if (on) { s.face = true; s.loose = false; if (s.stacks) s.stacks = {}; s.slots = s.slots || []; syncSlots(s); }
  else { s.face = false; delete s.slots; }
  commit();
}

// One spot on a face-out shelf: the front book and the ones behind it, or a set.
function slotSheet(shelfId, slotId) {
  const s = state.shelves[shelfId];
  const slot = () => (s.slots || []).find((x) => x.id === slotId);
  const sl = slot(); if (!sl) return;
  if (sl.kind === 'set') {
    const c = state.collections[sl.cid];
    const bs = collectionBooks(sl.cid);
    const sh = openSheet(`<h2 class="sheet-title">${esc(c.name)}</h2><p class="small muted">A set standing spine-out in the ${ordinal(s.slots.indexOf(sl) + 1)} spot · ${plural(bs.length, 'book')} of ${c.total || '?'}</p>
      <div class="stack mt"><button class="btn" data-a="open">${icon.books}<span>Open the collection</span></button>
      <div class="row gap"><button class="btn ghost grow" data-a="left">← Move left</button><button class="btn ghost grow" data-a="right">Move right →</button></div>
      <button class="btn ghost" data-a="del" style="color:#C0394F">${icon.trash}<span>Take the set off this shelf</span></button></div>`, { label: c.name });
    sh.body.onclick = (e) => {
      const a = e.target.closest('[data-a]'); if (!a) return;
      const i = s.slots.indexOf(slot());
      if (a.dataset.a === 'open') { sh.close(); import('../app.js').then((m) => m.go('/collection/' + sl.cid)); }
      if (a.dataset.a === 'left' && i > 0) { s.slots.splice(i - 1, 0, s.slots.splice(i, 1)[0]); slotsChanged(s); haptic('tap'); }
      if (a.dataset.a === 'right' && i < s.slots.length - 1) { s.slots.splice(i + 1, 0, s.slots.splice(i, 1)[0]); slotsChanged(s); haptic('tap'); }
      if (a.dataset.a === 'del') { s.slots.splice(i, 1); slotsChanged(s); sh.close(); toast('Set taken off the shelf'); }
    };
    return;
  }
  const sh = openSheet(`<h2 class="sheet-title">This spot</h2><p class="small muted">The top one faces you; the rest stand behind it. Drag to change the order.</p>
    <div class="list mt" data-pile></div>
    <button class="btn soft block mt" data-a="add">${icon.plus}<span>Put a book behind</span></button>
    <div class="row gap mt-s"><button class="btn ghost grow small" data-a="left">← Move spot left</button><button class="btn ghost grow small" data-a="right">Move spot right →</button></div>`, { label: 'Spot' });
  const box = sh.body.querySelector('[data-pile]');
  const draw = () => {
    const x = slot(); if (!x || !x.ids.length) { sh.close(); return; }
    box.innerHTML = x.ids.map((id, k) => { const b = getBook(id); return `<div class="qrow" data-sort-id="${id}">${coverHTML(b)}<button class="grow" data-open="${id}" style="text-align:left;min-width:0"><b class="small" style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(b.title)}</b><span class="tiny muted">${k === 0 ? 'At the front, facing you' : k === 1 ? 'Just behind' : ordinal(k) + ' behind'}</span></button>${x.ids.length > 1 ? `<button class="chip white" data-own="${id}" style="padding:6px 10px;font-size:12px">Own spot</button>` : ''}<button class="icon-btn clear" data-off="${id}" aria-label="Take off this shelf" style="color:var(--muted-2)">${icon.close}</button><span class="handle" data-drag aria-label="Drag">${icon.grip}</span></div>`; }).join('');
    hydratePhotos(box);
  };
  draw();
  makeSortable(box, { onDone: (order) => { const x = slot(); if (x) { x.ids = order; slotsChanged(s); haptic('tap'); draw(); } } });
  sh.body.addEventListener('click', (e) => {
    const o = e.target.closest('[data-open]'); if (o) { sh.close(); import('../app.js').then((m) => m.go('/book/' + o.dataset.open)); return; }
    const own = e.target.closest('[data-own]');
    if (own) { const x = slot(); const i = s.slots.indexOf(x); x.ids = x.ids.filter((id) => id !== own.dataset.own); s.slots.splice(i + 1, 0, { id: 'sl' + Math.random().toString(36).slice(2, 9), kind: 'books', ids: [own.dataset.own] }); slotsChanged(s); haptic('tap'); draw(); return; }
    const off = e.target.closest('[data-off]'); if (off) { removeFromShelf(off.dataset.off); syncSlots(s); commit(); draw(); return; }
    const a = e.target.closest('[data-a]'); if (!a) return;
    const i = s.slots.indexOf(slot());
    if (a.dataset.a === 'left' && i > 0) { s.slots.splice(i - 1, 0, s.slots.splice(i, 1)[0]); slotsChanged(s); haptic('tap'); toast('Moved left'); }
    if (a.dataset.a === 'right' && i < s.slots.length - 1) { s.slots.splice(i + 1, 0, s.slots.splice(i, 1)[0]); slotsChanged(s); haptic('tap'); toast('Moved right'); }
    if (a.dataset.a === 'add') {
      sh.close();
      bookPicker({ title: 'Which book stands behind?', filter: (b) => b.status !== 'wishlist' && !(slot() || { ids: [] }).ids.includes(b.id), onPick: (id) => {
        // take it off wherever it was first
        for (const o of Object.values(state.shelves)) if (o.id !== s.id && (o.bookIds || []).includes(id)) { o.bookIds = o.bookIds.filter((x) => x !== id); if (o.stacks) delete o.stacks[id]; if (o.face) syncSlots(o); }
        for (const x of s.slots) if (x.kind === 'books') x.ids = x.ids.filter((y) => y !== id);
        const x = slot(); if (x) x.ids.push(id);
        s.slots = s.slots.filter((y) => y.kind === 'set' || y.ids.length);
        slotsChanged(s); haptic('success'); sound('pop'); toast('Standing behind ✨');
        slotSheet(shelfId, slotId);
      } });
    }
  });
}

// Put a whole set (a collection) on the shelf, spines out.
function setPicker(shelfId) {
  const s = state.shelves[shelfId];
  const used = new Set((s.slots || []).filter((x) => x.kind === 'set').map((x) => x.cid));
  const colls = Object.values(state.collections).filter((c) => !used.has(c.id)).sort((a, b) => a.createdAt - b.createdAt);
  const sh = openSheet(`<h2 class="sheet-title">Add a set</h2><p class="small muted">A box set or series standing spine-out between the covers — like the Penguin Little Black Classics.</p>
    <div class="pick-list mt">${colls.map((c) => `<button class="pick-row" data-c="${c.id}"><span class="cover" style="width:36px;background:${esc(c.color)}"></span><span class="grow"><span class="pt">${esc(c.name)}</span><br><span class="pa">${plural(collectionBooks(c.id).length, 'book')}</span></span></button>`).join('') || '<p class="small muted center">No collections yet — make one in Library → Collections.</p>'}</div>
    <button class="btn soft block mt" data-new>${icon.plus}<span>New collection</span></button>`, { label: 'Add a set' });
  const add = (cid) => { syncSlots(s); s.slots.push({ id: 'sl' + Math.random().toString(36).slice(2, 9), kind: 'set', cid }); slotsChanged(s); haptic('success'); sound('pop'); toast('Set added 📚'); };
  sh.body.addEventListener('click', (e) => { const r = e.target.closest('[data-c]'); if (r) { sh.close(); add(r.dataset.c); } });
  sh.body.querySelector('[data-new]').onclick = () => { sh.close(); import('../sheets.js').then((m) => m.newCollectionSheet({ onDone: (c) => add(c.id) })); };
}
