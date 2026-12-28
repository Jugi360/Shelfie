import { state, books, authorsOf, TAGS, STATUSES, collectionProgress, byStatus } from '../store.js';
import { esc, icon, coverHTML, plural, shortTitle } from '../ui.js';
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
  ['all', 'All'], ['series', '📚 By series'], ['status:reading', 'Reading'], ['status:read', 'Read'], ['status:want', 'Want to read'], ['status:unread', 'Not read yet'],
  ['status:wishlist', 'Wishlist'], ['tag:fav', 'Favourites'], ['tag:again', 'Read again'], ['tag:nolike', "Didn't like"], ['tag:never', 'Not again'], ['tag:give', 'Give away'], ['status:unsorted', 'To sort'],
];
const SORTS = [['recent', 'Recently added'], ['title', 'Title'], ['author', 'Author'], ['rating', 'Rating'], ['finished', 'Recently finished']];

const isSeries = (c) => !!c && c.kind === 'series';
function matches(b) {
  if (filter === 'series' && !isSeries(state.collections[b.collectionId])) return false;
  if (filter.startsWith('status:') && b.status !== filter.slice(7)) return false;
  if (filter.startsWith('tag:') && !(b.tags || []).includes(filter.slice(4))) return false;
  if (query) {
    const q = query.toLowerCase();
    const coll = b.collectionId && state.collections[b.collectionId];
    if (!(b.title.toLowerCase().includes(q) || authorsOf(b).toLowerCase().includes(q) || (b.isbn || '').includes(q) || (b.barcodes || []).some((x) => x.includes(q)) || (coll && coll.name.toLowerCase().includes(q)))) return false;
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
    <div class="search">${icon.search}<input type="search" placeholder="Search title, author, series" value="${esc(query)}" data-q aria-label="Search your library"></div>
    <div class="chips mt" role="tablist" aria-label="Filter">${FILTERS.map(([k, l]) => `<button class="chip ${filter === k ? 'on' : 'white'}" data-act="filter" data-f="${k}" role="tab" aria-selected="${filter === k}">${l}</button>`).join('')}</div>
    <div class="row between mt"><span class="small muted" data-count>${plural(list.length, 'book')}${list.length !== total ? ` of ${total}` : ''}</span>${filter === 'series' ? '<button class="link" data-act="scanseries">+ Scan a series</button>' : `<button class="link" data-act="sort">${esc(SORTS.find((s) => s[0] === sort)[1])} ▾</button>`}</div>
    <div class="${filter === 'series' ? 'by-series' : 'grid'} mt-s" data-grid>${gridHTML(list)}</div>
    ${!total ? `<div class="empty"><h3>No books yet</h3><p class="muted small">Scan one to get started.</p><button class="btn" data-act="scan">${icon.scan}<span>Scan a book</span></button></div>` : ''}
    ${filter === 'status:wishlist' ? `<button class="btn block mt" data-go="/wishlist">${icon.search}<span>Search books for my wishlist</span></button>` : ''}
    ${total ? `<div class="row gap mt"><button class="btn ghost grow small" data-act="search">${icon.search}<span>Find online</span></button><button class="btn ghost grow small" data-act="bulk">${icon.layers}<span>Scan lots</span></button></div>` : ''}`;
}
// Books grouped under the series they belong to, in reading order, with gaps for the ones she's missing.
function seriesHTML(list) {
  const cs = Object.values(state.collections).filter(isSeries).sort((a, b) => a.name.localeCompare(b.name));
  if (!cs.length) return `<div class="card empty"><h3>No series yet</h3><p class="muted small">Scan the books of a series one after another and Shelfie keeps them together here.</p><button class="btn" data-act="scanseries">${icon.scan}<span>Scan a series</span></button></div>`;
  const groups = cs.map((c) => {
    const bs = list.filter((b) => b.collectionId === c.id).sort((a, b) => (a.collectionNo ?? 9999) - (b.collectionNo ?? 9999));
    if (!bs.length) return '';
    const p = collectionProgress(c.id);
    const have = new Set(p.books.map((b) => b.collectionNo));
    const items = bs.map((b) => ({ no: b.collectionNo ?? 9999, html: `<button class="gbook pressable ${b.status === 'wishlist' ? 'wish' : ''}" data-go="/book/${b.id}">${b.status === 'read' || b.readCount ? '<span class="badge" aria-label="Read">✓</span>' : ''}${coverHTML(b)}<span class="gt">${esc(shortTitle(b, c))}</span><span class="ga">${b.collectionNo ? 'No. ' + b.collectionNo : 'No number yet'}</span></button>` }));
    if (!query && c.total <= 30) for (let n = 1; n <= c.total; n++) if (!have.has(n)) items.push({ no: n, html: `<button class="gbook gap" data-go="/collection/${c.id}" aria-label="No. ${n} is missing"><span class="gap-cover">${n}</span><span class="gt muted">Missing</span><span class="ga">No. ${n}</span></button>` });
    items.sort((a, b) => a.no - b.no);
    return `<section class="sgroup"><button class="sgroup-head" data-go="/collection/${c.id}"><i style="background:${esc(c.color)}"></i><span class="grow"><b>${esc(c.name)}</b><span>${p.owned} of ${c.total} on the shelf · ${p.read} read</span></span>${c.completedAt ? '<span class="done-badge">✓</span>' : ''}<span class="chev">${icon.back}</span></button>
      <div class="sstrip" data-noswipe>${items.map((x) => x.html).join('')}</div></section>`;
  }).join('');
  return groups || '<p class="muted small center" style="padding:24px 0">Nothing matches that.</p>';
}
function gridHTML(list) {
  if (filter === 'series') return seriesHTML(list);
  if (!list.length && books().length) return '<p class="muted small" style="grid-column:1/-1;text-align:center;padding:24px 0">Nothing matches that.</p>';
  return list.slice(0, 600).map((b) => {
    const pct = b.status === 'reading' && b.pages ? Math.round((b.page || 0) / b.pages * 100) : null;
    const fav = (b.tags || []).includes('fav');
    return `<button class="gbook pressable" data-go="/book/${b.id}">${fav ? '<span class="badge">♥</span>' : ''}${coverHTML(b)}${pct !== null ? `<span class="gbar"><i style="width:${pct}%"></i></span>` : ''}<span class="gt">${esc(b.title)}</span><span class="ga">${esc(authorsOf(b))}</span></button>`;
  }).join('');
}

function collCard(c) {
  const p = collectionProgress(c.id);
  const fan = p.books.filter((b) => b.status !== 'wishlist').slice(0, 3);
  return `<button class="coll-card pressable" data-go="/collection/${c.id}">
      ${fan.length ? `<span class="fan n${fan.length}">${fan.map((b) => coverHTML(b)).join('')}</span>` : `<span class="swatch" style="background:${esc(c.color)}"></span>`}
      <span class="grow stack" style="gap:4px"><b>${esc(c.name)}</b><span class="tiny muted">${p.read} of ${c.total} read · ${p.owned} owned</span>
      <span class="bar" style="background:var(--pink-soft)"><i style="width:${c.total ? Math.round(p.read / c.total * 100) : 0}%"></i></span></span>
      ${c.completedAt ? '<span class="done-badge">✓</span>' : ''}</button>`;
}
function collectionsHTML() {
  const cs = Object.values(state.collections).sort((a, b) => a.createdAt - b.createdAt);
  const series = cs.filter(isSeries), sets = cs.filter((c) => !isSeries(c));
  return `<p class="small muted">Watch each series fill in as you read 💕</p>
    <button class="btn block mt" data-act="scanseries">${icon.scan}<span>Scan a series</span></button>
    ${series.length ? `<section class="section"><div class="section-head"><h2>Series</h2><span class="tiny muted">${series.length}</span></div><div class="list">${series.map(collCard).join('')}</div></section>` : ''}
    ${sets.length ? `<section class="section"><div class="section-head"><h2>${sets.length > 1 ? 'My collections' : 'My collection'}</h2><span class="tiny muted">${sets.length}</span></div><div class="list">${sets.map(collCard).join('')}</div></section>` : ''}
    ${cs.length ? '' : '<div class="card empty mt"><h3>No series yet</h3><p class="muted small">Scan the books of a series one after another, or make one here and add books to it.</p></div>'}
    <button class="btn soft block mt" data-act="newcoll">${icon.plus}<span>New series</span></button>`;
}

export function render(ctx) {
  if (ctx.query.f) { filter = ctx.query.f; seg = 'books'; ctx.query.f = null; }
  if (ctx.query.seg) { seg = ctx.query.seg; ctx.query.seg = null; }
  const segs = [['books', 'Books'], ['collections', 'Series'], ['places', 'Places']];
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
  scanseries: () => openScanner({ mode: 'add', askSeries: true }),
  search: () => searchSheet(),
  newcoll: () => newCollectionSheet({ onDone: (c) => go('/collection/' + c.id) }),
  room: () => placePicker({ onPick: (sid) => go('/shelf/' + sid) }),
  shelf: (el) => go('/shelf/' + el.dataset.id),
  ...placeActions,
};
