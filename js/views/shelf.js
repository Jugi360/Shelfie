// One shelf: the illustrated bookcase, the real photo, "Find this book", scanning the shelf in order.
import { state, shelfPath, book as getBook, updateBook, placeBookOnShelf, removeFromShelf, deleteShelf, commit, savePhoto, authorsOf } from '../store.js';
import { esc, icon, bookTint, openSheet, promptSheet, confirmSheet, toast, makeSortable, coverHTML, hydratePhotos, plural } from '../ui.js';
import { photoURL, photoURLSync, photoDel } from '../db.js';
import { bookPicker } from '../sheets.js';
import { openScanner } from '../scanner.js';
import { haptic, sound } from '../feel.js';
import { back } from '../app.js';
import { hashCode } from '../tint.js';

export const deep = true;
export const tab = 'library';

function ordinal(n) { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }

export function spinesHTML(shelf, findId) {
  const ids = shelf.bookIds || [];
  if (!ids.length) return `<div class="spines" style="align-items:center;justify-content:center"><span class="small" style="color:#9C7A64;padding:40px 0">An empty shelf — scan it to fill it ✨</span></div>`;
  return `<div class="spines ${findId ? 'finding' : ''}" data-spines>${ids.map((id) => {
    const b = getBook(id); if (!b) return '';
    const t = bookTint(b);
    const w = Math.max(16, Math.min(38, 14 + (b.pages || 250) / 28));
    const h = 108 + (hashCode(b.title) % 36);
    return `<button class="spine ${id === findId ? 'found' : ''}" data-act="spine" data-id="${id}" style="width:${w}px;height:${h}px;background:${t.soft}" aria-label="${esc(b.title)}"><span>${esc(b.title)}</span></button>`;
  }).join('')}</div>`;
}

function findFraction(shelf, b) {
  if (b.placeX != null) return b.placeX;
  const ids = shelf.bookIds; const i = ids.indexOf(b.id);
  // estimate by spine widths: thicker books take more room
  const w = (x) => Math.max(16, Math.min(38, 14 + ((getBook(x) || {}).pages || 250) / 28));
  const total = ids.reduce((a, x) => a + w(x), 0) || 1;
  let before = 0; for (let k = 0; k < i; k++) before += w(ids[k]);
  return (before + w(b.id) / 2) / total;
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
    const idx = s.bookIds.indexOf(fb.id);
    const g = findFraction(s, fb);
    const n = photos.length; const pi = n ? Math.min(n - 1, Math.floor(g * n)) : -1; const local = n ? g * n - pi : g;
    ctx.find = { pi, local };
    findBlock = `<div class="card stack" style="gap:12px;background:var(--pink-faint)">
      <div class="row gap"><div style="width:46px;flex-shrink:0">${coverHTML(fb)}</div><div class="grow"><span class="tiny muted">Here it is ✨</span><br><b>${esc(fb.title)}</b><br><span class="small muted">${ordinal(idx + 1)} from the left · ${plural(s.bookIds.length, 'book')} on this shelf</span></div></div>
      ${pi >= 0 ? `<div class="photo-find" data-photofind style="--fx:${(local * 100).toFixed(1)}%"><img alt="Your shelf" data-photo="${esc(photos[pi])}" ${photoURLSync(photos[pi]) ? `src="${photoURLSync(photos[pi])}"` : ''}><span class="spot"></span></div>
        <p class="tiny muted center">Not quite? Tap the right book in the photo and Shelfie will remember.</p>` : '<p class="tiny muted">Tip: take a photo of this shelf and “Find” will zoom right into it.</p>'}
    </div>`;
  }
  return `<div class="top-nav"><button class="icon-btn" data-back="/library?seg=places" aria-label="Back">${icon.back}</button>
      <div class="grow" style="min-width:0"><h1 style="font-size:22px">${esc(s.name)}</h1><span class="tiny muted">${esc([p.room && p.room.name, p.bookcase && p.bookcase.name].filter(Boolean).join(' · '))}</span></div>
      <button class="icon-btn" data-act="opts" aria-label="Shelf options">${icon.more}</button></div>
    <div class="stack">
      ${findBlock}
      <div class="bookcase">${spinesHTML(s, fb ? fb.id : null)}</div>
      <div class="row gap"><button class="btn grow" data-act="scan">${icon.scan}<span>Scan shelf</span></button><button class="btn ghost grow" data-act="add">${icon.plus}<span>Add a book</span></button></div>
      <div class="card stack" style="gap:10px"><div class="row between"><b>Shelf photo${photos.length > 1 ? 's' : ''}</b><button class="link" data-act="photo">${photos.length ? '+ Another angle' : 'Take one'}</button></div>
        ${photos.length ? `<div class="photo-strip">${photos.map((id, i) => `<button data-act="photomenu" data-i="${i}" aria-label="Photo ${i + 1}"><img alt="Shelf photo ${i + 1}" data-photo="${esc(id)}" ${photoURLSync(id) ? `src="${photoURLSync(id)}"` : ''}></button>`).join('')}</div><p class="tiny muted">Long shelf? Take photos left to right — Shelfie lines them up.</p>` : '<p class="small muted">A photo lets “Find this book” zoom into your real shelf and make the book glow.</p>'}</div>
      ${s.bookIds.length ? `<div class="section-head mt-s"><h2>In order</h2><span class="tiny muted">Drag to fix the order</span></div>
      <div class="list" data-order>${s.bookIds.map((id, i) => { const b = getBook(id); return b ? `<div class="qrow" data-sort-id="${id}"><span class="tiny" style="font-weight:700;width:20px;color:var(--accent)">${i + 1}</span>${coverHTML(b)}<button class="grow" data-go="/book/${id}" style="text-align:left;min-width:0"><b class="small" style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(b.title)}</b><span class="tiny muted">${esc(authorsOf(b))}</span></button><button class="icon-btn clear" data-act="remove" data-id="${id}" aria-label="Take off this shelf" style="color:var(--muted-2)">${icon.close}</button><span class="handle" data-drag aria-label="Drag">${icon.grip}</span></div>` : ''; }).join('')}</div>` : ''}
    </div>`;
}

export function mount(ctx) {
  const s = state.shelves[ctx.params[0]]; if (!s) return;
  const list = ctx.el.querySelector('[data-order]');
  if (list) makeSortable(list, { onDone: (ids) => { s.bookIds = ids; for (const id of ids) { const b = getBook(id); if (b) b.placeX = null; } commit(); } });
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
  const found = ctx.el.querySelector('.spine.found');
  if (found && !found._b && (found._b = 1)) setTimeout(() => found.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' }), 300);
}

export const actions = {
  spine: (el) => { import('../app.js').then((m) => m.go('/book/' + el.dataset.id)); },
  scan: (el, e, ctx) => openScanner({ mode: 'shelf', shelfId: ctx.params[0] }),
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
    const sh = openSheet(`<h2 class="sheet-title">${esc(s.name)}</h2><div class="stack mt"><button class="btn ghost" data-a="rename">${icon.edit}<span>Rename shelf</span></button><button class="btn ghost" data-a="clear">Take all books off</button><button class="btn ghost" data-a="del" style="color:#C0394F">${icon.trash}<span>Delete shelf</span></button></div>`, { label: 'Shelf options' });
    sh.body.onclick = async (ev) => {
      const a = ev.target.closest('[data-a]'); if (!a) return; sh.close();
      if (a.dataset.a === 'rename') { const n = await promptSheet({ title: 'Rename shelf', value: s.name }); if (n) { s.name = n; commit(); } }
      if (a.dataset.a === 'clear' && await confirmSheet({ title: 'Take all books off this shelf?', text: 'The books stay in your library.', yes: 'Clear shelf' })) { for (const id of [...s.bookIds]) removeFromShelf(id); }
      if (a.dataset.a === 'del' && await confirmSheet({ title: 'Delete this shelf?', text: 'The books stay in your library.', yes: 'Delete', danger: true })) { deleteShelf(s.id); commit(); back('/library?seg=places'); }
    };
  },
};
