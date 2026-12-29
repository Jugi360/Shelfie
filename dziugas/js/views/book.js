import { inMine, tagList, state, book as getBook, authorsOf, STATUSES, setStatus, toggleTag, notesFor, bookPlace, updateBook, upNext, collectionProgress, placeBookOnShelf, isRead } from '../store.js';
import { esc, icon, coverHTML, bookTint, stars, fmtDate, timeAgo, toast, pickPhoto, shrinkImage, hydratePhotos, reduceMotion } from '../ui.js';
import { updatePageSheet, finishFlow, statusSheet, rateSheet, noteComposer, snapNote, collectionPicker, placePicker } from '../sheets.js';
import { setOwnCover } from '../covers.js';
import { haptic, sound } from '../feel.js';
import { go, flipFrom } from '../app.js';
import { noteHTML } from './notes.js';
import { sessionsHTML, unlog } from './mine.js';
const faceWhere = () => '';

export const deep = true;
export const noTabs = true;

export function render(ctx) {
  const b = getBook(ctx.params[0]);
  if (!b) return `<div class="top-nav"><button class="icon-btn" data-back aria-label="Back">${icon.back}</button></div><div class="empty"><h3>This book isn't here any more</h3><button class="btn" data-go="/library">Back to library</button></div>`;
  const t = bookTint(b);
  const pct = b.pages ? Math.min(100, Math.round((b.page || 0) / b.pages * 100)) : 0;
  const notes = notesFor(b.id);
  const place = bookPlace(b.id);
  const coll = b.collectionId && state.collections[b.collectionId];
  const queuePos = b.status === 'want' ? upNext().findIndex((x) => x.id === b.id) + 1 : 0;
  let primary = '';
  if (b.status === 'reading') primary = `<div class="card prog-card">
      <div class="row between"><b>${b.pages ? `Page ${b.page || 0} of ${b.pages}` : 'Reading'}</b><span class="muted small">${pct}%</span></div>
      <div class="bar" style="background:var(--pink-soft);height:10px"><i style="width:${pct}%"></i></div>
      <span class="tiny muted">Last read ${timeAgo(b.lastReadAt || b.startedAt || b.addedAt)}${b.pages && b.page ? ` · ${b.pages - b.page} pages left` : ''}</span>
      <div class="row gap"><button class="btn ghost grow" data-act="finish">🎉 Finished</button><button class="btn grow" data-act="page">${inMine() ? 'Log reading' : 'Update page'}</button></div></div>`;
  else if (b.status === 'wishlist') primary = `<button class="btn block" data-act="got">🎁 I got it!</button>`;
  else if (b.status === 'read') primary = `<div class="row gap"><button class="btn ghost grow" data-act="rate">${b.rating ? 'Edit review' : '⭐ Rate it'}</button><button class="btn grow" data-act="again">↻ Read again</button></div>`;
  else primary = `<div class="row gap">${b.status !== 'want' ? `<button class="btn ghost grow" data-act="want">⭐ Want to read</button>` : `<span class="chip lilac" style="min-height:50px;border-radius:25px;padding:0 18px">Up next · #${queuePos}</span>`}<button class="btn grow" data-act="start">📖 Start reading</button></div>`;

  const det = [
    ['Pages', b.pages || '—'], ['Published', [b.publisher, b.year].filter(Boolean).join(', ') || '—'], b.isbn ? ['ISBN', (b.barcodes || [])[0] || b.isbn] : null,
    ['Added', fmtDate(b.addedAt)], b.startedAt ? ['Started', fmtDate(b.startedAt)] : null, (b.finishDates || []).length ? ['Finished', (b.finishDates || []).map(fmtDate).join(', ')] : null,
    b.readCount > 1 ? ['Times read', b.readCount] : null,
  ].filter(Boolean);

  return `<div class="book-hero" style="--hero:${esc(t.bg)}">
      <div class="top-nav"><button class="icon-btn" data-back="/library" aria-label="Back">${icon.back}</button><span class="grow"></span>
        <button class="icon-btn" data-act="fav" aria-label="Favourite" style="color:var(--accent)">${(b.tags || []).includes('fav') ? icon.heartFill : icon.heart}</button>
        <button class="icon-btn" data-act="more" aria-label="Move or remove">${icon.more}</button></div>
      <div data-hero-cover>${coverHTML(b, { real: true })}</div>
      <h1>${esc(b.title)}</h1>
      ${b.subtitle ? `<p class="small" style="margin-top:-8px;color:var(--ink-2)">${esc(b.subtitle)}</p>` : ''}
      <p class="by">${esc(authorsOf(b))}</p>
      <div class="row gap wrap" style="justify-content:center">
        <button class="status-pill" data-act="more">${esc(STATUSES[b.status].label)} ▾</button>
        ${isRead(b) && b.status !== 'read' ? '<span class="status-pill" style="color:var(--mint-ink)">✓ Read before</span>' : ''}
        ${coll ? `<button class="status-pill" data-go="/collection/${coll.id}" style="color:var(--lilac-ink)">${esc(coll.name)}${b.collectionNo ? ' · No. ' + b.collectionNo : ''}</button>` : ''}
      </div>
      ${b.rating ? `<div>${stars(b.rating)}</div>` : ''}
    </div>
    <div class="stagger">
    <div class="mt">${primary}</div>

    <section class="section"><div class="section-head"><h2>Mark it as</h2></div>
      <div class="chips wrap tag-chips">${tagList().map((tg) => `<button class="chip white ${(b.tags || []).includes(tg.id) ? 'on' : ''}" data-act="tag" data-t="${tg.id}" aria-pressed="${(b.tags || []).includes(tg.id)}">${tg.label}</button>`).join('')}</div></section>

    ${b.status === 'read' || b.rating || b.review ? `<section class="section"><div class="section-head"><h2>Your review</h2><button class="link" data-act="rate">Edit</button></div>
      <div class="card stack" style="gap:8px">${stars(b.rating || 0)}${b.review ? `<p class="small" style="white-space:pre-wrap">${esc(b.review)}</p>` : '<p class="small muted">No words yet — tap Edit to add a few.</p>'}</div></section>` : ''}

    <section class="section"><div class="section-head"><h2>Notes</h2>${notes.length > 3 ? `<button class="link" data-go="/notes?book=${b.id}" data-anim="push">See all ${notes.length}</button>` : ''}</div>
      <div class="row gap"><button class="btn grow" data-act="snap">${icon.camera}<span>Snap a page</span></button><button class="btn ghost grow" data-act="write">${icon.note}<span>Write</span></button></div>
      <div class="list mt">${notes.slice(0, 3).map((n) => noteHTML(n, false)).join('')}</div></section>

    ${inMine() ? sessionsHTML(b) : `<section class="section"><div class="section-head"><h2>Where it lives</h2></div>
      ${place ? `<button class="where pressable" data-go="/shelf/${place.shelf.id}?find=${b.id}"><span class="pin">${icon.pin}</span><span class="grow"><b class="small">${esc([place.room && place.room.name, place.bookcase && place.bookcase.name].filter(Boolean).join(' · '))}</b><br><span class="small muted">${esc(place.shelf.name)} · ${place.shelf.face ? esc(faceWhere(place.shelf, b.id)) : place.shelf.loose ? 'somewhere on here' : place.stack ? (place.stack.size === 1 ? `lying on its side, ${ordinal(place.index + 1)} from left` : `in the stack ${ordinal(place.index + 1)} from left · ${place.stack.fromTop === 1 ? 'on top' : ordinal(place.stack.fromTop) + ' from the top'}`) : ordinal(place.index + 1) + ' from left'}</span></span><span class="chip pink">Find it</span></button>
        <button class="link" data-act="place">Move to another shelf</button>`
      : `<button class="where pressable" data-act="place"><span class="pin">${icon.pin}</span><span class="grow"><b class="small">Not on a shelf yet</b><br><span class="small muted">Tell Shelfie where it lives at home</span></span><span class="chip white">Choose</span></button>`}
    </section>

    <section class="section"><div class="section-head"><h2>${coll && coll.kind !== 'series' ? 'Collection' : 'Series'}</h2></div>
      ${coll ? collMini(b, coll) : ''}
      <button class="link" data-act="coll">${coll ? 'Change or remove' : '+ Add to a series'}</button></section>`}

    ${b.description ? `<section class="section"><div class="section-head"><h2>About</h2></div><p class="desc" data-act="desc">${esc(b.description)}</p></section>` : ''}

    <section class="section"><div class="section-head"><h2>Details</h2></div>
      <dl class="kv card">${det.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
      <div class="row gap mt"><button class="btn ghost grow small" data-act="cover">${icon.camera}<span>${b.ownCoverId ? 'New cover photo' : 'Use my own cover photo'}</span></button>
      ${b.ownCoverId ? `<button class="btn ghost small" data-act="uncover">Original</button>` : ''}</div>
      <button class="btn ghost block small mt" data-act="edit">${icon.edit}<span>Edit details</span></button>
    </section>
    </div>`;
}

function ordinal(n) { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }

function collMini(b, c) {
  const p = collectionProgress(c.id);
  const byNo = new Map(p.books.map((x) => [x.collectionNo, x]));
  const max = Math.min(c.total, 40);
  const startAt = Math.max(1, Math.min((b.collectionNo || 1) - 4, c.total - max + 1));
  const tiles = [];
  for (let i = startAt; i < startAt + Math.min(10, max); i++) {
    const x = byNo.get(i);
    const cls = !x ? '' : isRead(x) ? 'read' : x.status === 'reading' ? 'reading' : x.status === 'wishlist' ? 'wish' : 'owned';
    tiles.push(`<span class="ctile ${cls}" style="--tc:var(--accent);${x && x.id === b.id ? 'outline:2px solid var(--ink);outline-offset:2px' : ''}">${i}</span>`);
  }
  return `<button class="card stack pressable" data-go="/collection/${c.id}" style="width:100%;text-align:left;gap:10px;background:${esc(c.color)}"><span class="row between"><b>${esc(c.name)}</b><span class="tiny" style="font-weight:700">${p.read}/${c.total} read</span></span><span class="tiles">${tiles.join('')}</span></button>`;
}

export function mount(ctx) {
  const f = flipFrom;
  const hero = ctx.el.querySelector('[data-hero-cover] .cover');
  if (f && hero && !reduceMotion()) {
    const to = hero.getBoundingClientRect();
    const dx = f.rect.left - to.left, dy = f.rect.top - to.top, s = f.rect.width / to.width;
    hero.animate([{ transform: `translate(${dx}px, ${dy}px) scale(${s})`, borderRadius: '8px' }, { transform: 'none', borderRadius: '14px' }], { duration: 560, easing: 'cubic-bezier(.22,1,.36,1)' });
    const heroBox = ctx.el.querySelector('.book-hero');
    heroBox && heroBox.animate([{ opacity: 0.2 }, { opacity: 1 }], { duration: 360, easing: 'ease-out' });
  }
}

export const actions = {
  page: (el, e, ctx) => updatePageSheet(ctx.params[0]),
  unlog: (el, e, ctx) => unlog(ctx.params[0], Number(el.dataset.t)),
  finish: (el, e, ctx) => finishFlow(ctx.params[0]),
  more: (el, e, ctx) => statusSheet(ctx.params[0]),
  start: (el, e, ctx) => { setStatus(ctx.params[0], 'reading'); haptic('success'); sound('soft'); toast('Happy reading 📖'); },
  want: (el, e, ctx) => { setStatus(ctx.params[0], 'want'); toast('Added to Up next ⭐'); },
  got: (el, e, ctx) => { setStatus(ctx.params[0], getBook(ctx.params[0]).readCount ? 'read' : 'unread'); haptic('success'); toast('Yay, a new book! 🎁'); },
  again: (el, e, ctx) => { setStatus(ctx.params[0], 'reading'); toast('Round two 📖'); },
  rate: (el, e, ctx) => rateSheet(ctx.params[0]),
  tag: (el, e, ctx) => toggleTag(ctx.params[0], el.dataset.t),
  fav: (el, e, ctx) => { toggleTag(ctx.params[0], 'fav'); if ((getBook(ctx.params[0]).tags || []).includes('fav')) { haptic('success'); el.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.35)' }, { transform: 'scale(1)' }], { duration: 420, easing: 'cubic-bezier(.34,1.56,.64,1)' }); } },
  snap: (el, e, ctx) => snapNote(ctx.params[0]),
  write: (el, e, ctx) => noteComposer({ bookId: ctx.params[0], kind: 'thought' }),
  note: (el) => { const n = state.notes[el.dataset.id]; if (n) noteComposer({ note: n }); },
  place: (el, e, ctx) => placePicker({ onPick: (sid) => { placeBookOnShelf(ctx.params[0], sid); toast('Placed on ' + state.shelves[sid].name + ' 📍'); } }),
  coll: (el, e, ctx) => { const b = getBook(ctx.params[0]); collectionPicker({ bookId: b.id, title: b.title, onPick: (cid, no) => { updateBook(b.id, { collectionId: cid, collectionNo: no }); toast(cid ? 'Added to ' + state.collections[cid].name : 'Taken out of the series'); } }); },
  desc: (el) => el.classList.toggle('open'),
  cover: async (el, e, ctx) => { const f = await pickPhoto(); if (!f) return; const blob = await shrinkImage(f, 1000); await setOwnCover(ctx.params[0], blob); haptic('success'); toast('New cover ✨'); },
  uncover: (el, e, ctx) => { const b = getBook(ctx.params[0]); updateBook(b.id, { ownCoverId: null, tint: null }); import('../covers.js').then((m) => m.processCover(b.id)); },
  edit: (el, e, ctx) => import('../sheets-edit.js').then((m) => m.editBookSheet(ctx.params[0])),
};
