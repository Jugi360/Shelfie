import { state, books, authorsOf, TAGS, STATUSES, collectionProgress, byStatus } from '../store.js';
import { esc, icon, coverHTML, plural } from '../ui.js';
import { newCollectionSheet, placePicker, searchSheet } from '../sheets.js';
import { openScanner } from '../scanner.js';
import { go } from '../app.js';
import { roomsHTML, placeActions } from './places.js';

export const tab = 'library';
let seg = 'books';
let filter = 'all';
let sort = 'recent';
let query = '';

const FILTERS = [
  ['all', 'All'], ['status:reading', 'Reading'], ['status:read', 'Read'], ['status:want', 'Want to read'], ['status:unread', 'Not read yet'],
  ['status:wishlist', 'Wishlist'], ['tag:fav', 'Favourites'], ['tag:again', 'Read again'], ['tag:nolike', "Didn't like"], ['tag:never', 'Not again'], ['tag:give', 'Give away'], ['status:unsorted', 'To sort'],
];
const SORTS = [['recent', 'Recently added'], ['title', 'Title'], ['author', 'Author'], ['rating', 'Rating'], ['finished', 'Recently finished']];

function matches(b) {
  if (filter.startsWith('status:') && b.status !== filter.slice(7)) return false;
  if (filter.startsWith('tag:') && !(b.tags || []).includes(filter.slice(4))) return false;
  if (query) {
    const q = query.toLowerCase();
    const coll = b.collectionId && state.collections[b.collectionId];
    if (!(b.title.toLowerCase().includes(q) || authorsOf(b).toLowerCase().includes(q) || (b.isbn || '').includes(q) || (coll && coll.name.toLowerCase().includes(q)))) return false;
  }
  return true;
}
const sorters = {
  recent: (a, b) => b.addedAt - a.addedAt,
  title: (a, b) => a.title.localeCompare(b.title),
  author: (a, b) => authorsOf(a).split(' ').pop().localeCompare(authorsOf(b).split(' ').pop()) || a.title.localeCompare(b.title),
  rating: (a, b) => (b.rating || 0) - (a.rating || 0) || a.title.localeCompare(b.title),
  finished: (a, b) => (b.finishedAt || 0) - (a.finishedAt || 0),
};

function booksHTML() {
  const list = books().filter(matches).sort(sorters[sort]);
  const total = books().length;
  return `
    <div class="search">${icon.search}<input type="search" placeholder="Search title, author, collection" value="${esc(query)}" data-q aria-label="Search your library"></div>
    <div class="chips mt" role="tablist" aria-label="Filter">${FILTERS.map(([k, l]) => `<button class="chip ${filter === k ? 'on' : 'white'}" data-act="filter" data-f="${k}" role="tab" aria-selected="${filter === k}">${l}</button>`).join('')}</div>
    <div class="row between mt"><span class="small muted" data-count>${plural(list.length, 'book')}${list.length !== total ? ` of ${total}` : ''}</span><button class="link" data-act="sort">${esc(SORTS.find((s) => s[0] === sort)[1])} ▾</button></div>
    <div class="grid mt-s" data-grid>${gridHTML(list)}</div>
    ${!total ? `<div class="empty"><h3>No books yet</h3><p class="muted small">Scan one to get started.</p><button class="btn" data-act="scan">${icon.scan}<span>Scan a book</span></button></div>` : ''}
    ${filter === 'status:wishlist' ? `<button class="btn block mt" data-go="/wishlist">${icon.search}<span>Search books for my wishlist</span></button>` : ''}
    ${total ? `<div class="row gap mt"><button class="btn ghost grow small" data-act="search">${icon.search}<span>Find online</span></button><button class="btn ghost grow small" data-act="bulk">${icon.layers}<span>Scan lots</span></button></div>` : ''}`;
}
function gridHTML(list) {
  if (!list.length && books().length) return '<p class="muted small" style="grid-column:1/-1;text-align:center;padding:24px 0">Nothing matches that.</p>';
  return list.slice(0, 600).map((b) => {
    const pct = b.status === 'reading' && b.pages ? Math.round((b.page || 0) / b.pages * 100) : null;
    const fav = (b.tags || []).includes('fav');
    return `<button class="gbook pressable" data-go="/book/${b.id}">${fav ? '<span class="badge">♥</span>' : ''}${coverHTML(b)}${pct !== null ? `<span class="gbar"><i style="width:${pct}%"></i></span>` : ''}<span class="gt">${esc(b.title)}</span><span class="ga">${esc(authorsOf(b))}</span></button>`;
  }).join('');
}

function collectionsHTML() {
  const cs = Object.values(state.collections).sort((a, b) => a.createdAt - b.createdAt);
  return `<p class="small muted">Sets, boxes and series. Watch the tiles fill in as you read 💕</p>
    <div class="list mt">${cs.map((c) => { const p = collectionProgress(c.id); return `<button class="coll-card pressable" data-go="/collection/${c.id}">
      <span class="swatch" style="background:${esc(c.color)}"></span>
      <span class="grow stack" style="gap:4px"><b>${esc(c.name)}</b><span class="tiny muted">${c.kind === 'series' ? 'Series' : 'Set'} · ${p.read} of ${c.total} read · ${p.owned} owned</span>
      <span class="bar" style="background:var(--pink-soft)"><i style="width:${c.total ? Math.round(p.read / c.total * 100) : 0}%"></i></span></span>
      ${c.completedAt ? '<span class="done-badge">✓</span>' : ''}</button>`; }).join('') || '<div class="card empty"><h3>No collections yet</h3><p class="muted small">Make one for a box set, a series, or the Penguin Little Black Classics.</p></div>'}</div>
    <button class="btn soft block mt" data-act="newcoll">${icon.plus}<span>New collection</span></button>`;
}

export function render(ctx) {
  if (ctx.query.f) { filter = ctx.query.f; seg = 'books'; ctx.query.f = null; }
  if (ctx.query.seg) { seg = ctx.query.seg; ctx.query.seg = null; }
  const segs = [['books', 'Books'], ['collections', 'Collections'], ['places', 'Places']];
  return `<header class="top"><div><div class="hello">${plural(books().length, 'book')} · ${byStatus('read').length} read</div><h1>Library</h1></div>
    <button class="icon-btn accent" data-act="scan" aria-label="Scan a book">${icon.scan}</button></header>
    <div class="seg" role="tablist">${segs.map(([k, l]) => `<button class="${seg === k ? 'on' : ''}" data-act="seg" data-s="${k}" role="tab" aria-selected="${seg === k}">${l}</button>`).join('')}<span class="seg-pill"></span></div>
    <div class="mt" data-segbody>${seg === 'books' ? booksHTML() : seg === 'collections' ? collectionsHTML() : roomsHTML()}</div>`;
}

function placePill(el, animate) {
  const seg = el.querySelector('.seg'); if (!seg) return;
  const on = seg.querySelector('button.on'); const pill = seg.querySelector('.seg-pill');
  if (!animate) pill.style.transition = 'none';
  pill.style.left = on.offsetLeft + 'px'; pill.style.width = on.offsetWidth + 'px';
  if (!animate) requestAnimationFrame(() => { pill.style.transition = ''; });
}

export function mount(ctx) {
  placePill(ctx.el, false);
  const q = ctx.el.querySelector('[data-q]');
  let deb = 0;
  if (q && !q._b) q._b = 1, q.addEventListener('input', () => { clearTimeout(deb); deb = setTimeout(run, 140); });
  function run() {
    query = q.value;
    const list = books().filter(matches).sort(sorters[sort]);
    ctx.el.querySelector('[data-grid]').innerHTML = gridHTML(list);
    ctx.el.querySelector('[data-count]').textContent = plural(list.length, 'book') + (list.length !== books().length ? ` of ${books().length}` : '');
    import('../ui.js').then((m) => m.hydratePhotos(ctx.el));
  }
}

export const actions = {
  seg: (el, e, ctx) => {
    seg = el.dataset.s;
    ctx.el.querySelectorAll('.seg button').forEach((b) => { b.classList.toggle('on', b === el); b.setAttribute('aria-selected', b === el); });
    placePill(ctx.el, true);
    const body = ctx.el.querySelector('[data-segbody]');
    body.style.opacity = '0'; body.style.transform = 'translateY(8px)';
    setTimeout(() => {
      body.innerHTML = seg === 'books' ? booksHTML() : seg === 'collections' ? collectionsHTML() : roomsHTML();
      import('../ui.js').then((m) => m.hydratePhotos(body));
      mount(ctx);
      ctx.el._last = document.createElement('div'); ctx.el._last.innerHTML = render(ctx);
      body.style.transition = 'opacity .3s, transform .4s var(--ease)'; body.style.opacity = '1'; body.style.transform = 'none';
    }, 140);
  },
  filter: (el, e, ctx) => {
    filter = el.dataset.f;
    import('../app.js').then((m) => m.rerender());
    setTimeout(() => el.scrollIntoView && ctx.el.querySelector(`[data-f="${filter}"]`)?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }), 50);
  },
  sort: () => {
    const i = SORTS.findIndex((s) => s[0] === sort);
    sort = SORTS[(i + 1) % SORTS.length][0];
    import('../app.js').then((m) => m.rerender());
  },
  scan: () => openScanner({ mode: 'add' }),
  bulk: () => openScanner({ mode: 'bulk' }),
  search: () => searchSheet(),
  newcoll: () => newCollectionSheet({ onDone: (c) => go('/collection/' + c.id) }),
  room: () => placePicker({ onPick: (sid) => go('/shelf/' + sid) }),
  shelf: (el) => go('/shelf/' + el.dataset.id),
  ...placeActions,
};
