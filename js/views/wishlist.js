// Her wishlist: search any book as you type (with covers), see straight away if she already owns it,
// add it with one tap, and get "Picked for you" ideas from the authors and kinds of books she loves.
import { state, books, addBook, authorsOf, STATUSES, byStatus } from '../store.js';
import { esc, icon, coverHTML, hydratePhotos, openSheet, toast, plural } from '../ui.js';
import { suggestBooks } from '../lookup.js';
import { processCover } from '../covers.js';
import { haptic, sound, confetti } from '../feel.js';
import { addFlowSheet } from '../sheets.js';

export const deep = true;
export const tab = 'library';

let query = '';
let results = [];       // live search results
let picks = null;       // recommendations (null = not loaded yet)
let picksWhy = '';
let ctl = null;          // AbortController for the request in flight
let timer = 0;

// ---------- does she already have it? ----------
const norm = (s) => String(s || '').toLowerCase().replace(/^(the|a|an)\s+/, '').replace(/[^a-z0-9]+/g, ' ').trim();
const lastName = (b) => norm((b.authors || [])[0] || '').split(' ').pop() || '';
export function findOwned(b) {
  const t = norm(b.title), a = lastName(b);
  return books().find((x) => (b.isbn && x.isbn && x.isbn === b.isbn) || (norm(x.title) === t && (!a || !lastName(x) || lastName(x) === a)));
}
function badge(b) {
  const o = findOwned(b);
  if (!o) return '';
  const label = o.status === 'wishlist' ? 'On your wishlist ♥' : o.status === 'read' || o.readCount ? 'You\'ve read it ✓' : o.status === 'reading' ? 'Reading now 📖' : 'On your shelf ✓';
  return `<span class="own-badge ${o.status === 'wishlist' ? 'wish' : ''}">${label}</span>`;
}

function rowHTML(b, i, list) {
  const own = findOwned(b);
  const temp = Object.assign({ id: 'w' + i }, b);
  return `<div class="sugg" data-i="${i}" data-list="${list}">
    <button class="sugg-main" data-act="open" data-i="${i}" data-list="${list}">${coverHTML(temp)}<span class="grow"><b class="sugg-t">${highlight(b.title)}</b><span class="sugg-a">${esc(authorsOf(b))}${b.year ? ' · ' + esc(b.year) : ''}</span>${badge(b)}</span></button>
    ${own ? '' : `<button class="sugg-add" data-act="add" data-i="${i}" data-list="${list}" aria-label="Add ${esc(b.title)} to wishlist">${icon.plus}</button>`}
  </div>`;
}
function highlight(title) {
  const q = query.trim();
  if (q.length < 2) return esc(title);
  const i = title.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return esc(title);
  return esc(title.slice(0, i)) + '<mark>' + esc(title.slice(i, i + q.length)) + '</mark>' + esc(title.slice(i + q.length));
}

function localMatches() {
  const q = norm(query);
  if (q.length < 2) return [];
  return books().filter((b) => norm(b.title).includes(q) || norm(authorsOf(b)).includes(q)).slice(0, 3);
}

export function render() {
  const wish = byStatus('wishlist').sort((a, b) => b.addedAt - a.addedAt);
  return `<div class="top-nav"><button class="icon-btn" data-back="/home" aria-label="Back">${icon.back}</button><h1>Wishlist 🎁</h1></div>
    <div class="wish-search">
      <div class="search">${icon.search}<input type="search" data-q value="${esc(query)}" placeholder="Search any book… e.g. “picture”" enterkeyhint="search" autocomplete="off" autocorrect="off" spellcheck="false" aria-label="Search for a book"><button class="icon-btn clear ${query ? '' : 'hidden'}" data-act="clear" aria-label="Clear search" style="width:34px;height:34px">${icon.close}</button></div>
      <div class="sugg-list" data-results aria-live="polite"></div>
    </div>
    <div data-rest>
    <section class="section"><div class="section-head"><h2>Your wishlist</h2><span class="tiny muted">${plural(wish.length, 'book')}</span></div>
      ${wish.length ? `<div class="grid">${wish.map((b) => `<button class="gbook pressable" data-go="/book/${b.id}">${coverHTML(b)}<span class="gt">${esc(b.title)}</span><span class="ga">${esc(authorsOf(b))}</span></button>`).join('')}</div>`
        : '<div class="card empty"><div style="font-size:40px">🎁</div><h3>Nothing on your wishlist yet</h3><p class="muted small">Search above for any book you\'d love to own. Dziugas can see this list 😉</p></div>'}
    </section>
    <section class="section"><div class="section-head"><h2>Picked for you ✨</h2><button class="link" data-act="morepicks">Shuffle</button></div>
      <p class="tiny muted" data-why>${esc(picksWhy)}</p>
      <div class="picks" data-picks>${picksHTML()}</div>
    </section></div>`;
}

function picksHTML() {
  if (picks === null) return Array.from({ length: 4 }, () => '<div class="pick skeleton"><div class="cover"></div><span></span></div>').join('');
  if (!picks.length) return '<p class="small muted">No new ideas right now — tap Shuffle in a bit, or add a few favourites ♥</p>';
  return picks.map((b, i) => {
    const temp = Object.assign({ id: 'p' + i }, b);
    return `<div class="pick"><button data-act="open" data-i="${i}" data-list="picks" style="text-align:left">${coverHTML(temp)}<span class="pt">${esc(b.title)}</span><span class="pa">${esc(authorsOf(b))}</span></button>
      <button class="chip pink" data-act="add" data-i="${i}" data-list="picks">${icon.plus.replace('<svg', '<svg style="width:15px;height:15px"')} Wishlist</button></div>`;
  }).join('');
}

function drawResults(el, status) {
  const box = el.querySelector('[data-results]');
  if (!query.trim()) { box.innerHTML = ''; box.classList.remove('open'); el.querySelector('[data-rest]').classList.remove('dim'); return; }
  box.classList.add('open'); el.querySelector('[data-rest]').classList.add('dim');
  const local = localMatches();
  let html = '';
  if (local.length) html += `<p class="sugg-head">In your library</p>` + local.map((b) => `<button class="sugg-main mine" data-go="/book/${b.id}">${coverHTML(b)}<span class="grow"><b class="sugg-t">${highlight(b.title)}</b><span class="sugg-a">${esc(authorsOf(b))}</span><span class="own-badge ${b.status === 'wishlist' ? 'wish' : ''}">${esc(STATUSES[b.status].label)}</span></span></button>`).join('');
  if (status === 'loading' && !results.length) html += `<p class="sugg-head">Searching…</p>` + Array.from({ length: 3 }, () => '<div class="sugg skeleton"><div class="cover"></div><span></span></div>').join('');
  else if (status === 'error') html += `<p class="sugg-head">Couldn't search — are you online?</p>`;
  else if (results.length) {
    // books already listed under "In your library" aren't repeated
    const mine = new Set(local.map((b) => b.id));
    const rows = results.map((b, i) => { const o = findOwned(b); return o && mine.has(o.id) ? '' : rowHTML(b, i, 'results'); }).join('');
    if (rows) html += `<p class="sugg-head">${status === 'loading' ? 'Updating…' : 'Books'}</p>` + rows;
    else if (status === 'done' && !local.length) html += `<p class="sugg-head">No books found — try fewer words</p>`;
  }
  else if (status === 'done') html += `<p class="sugg-head">No books found — try fewer words</p>`;
  box.innerHTML = html;
  hydratePhotos(box);
}

async function runSearch(el) {
  const q = query.trim();
  if (ctl) ctl.abort();
  if (q.length < 2) { results = []; drawResults(el, 'done'); return; }
  ctl = new AbortController();
  drawResults(el, 'loading');
  try {
    const r = await suggestBooks(q, { signal: ctl.signal, max: 12 });
    if (q !== query.trim()) return; // she kept typing
    // books whose title starts with what she typed come first (that's the "autofill" feel)
    const ql = q.toLowerCase();
    results = r.sort((a, b) => (norm(b.title).startsWith(norm(ql)) ? 1 : 0) - (norm(a.title).startsWith(norm(ql)) ? 1 : 0));
    drawResults(el, 'done');
  } catch (e) {
    if (e.name === 'AbortError') return;
    results = []; drawResults(el, 'error');
  }
}

// ---------- "Picked for you" ----------
function tasteProfile() {
  const liked = books().filter((b) => (b.tags || []).includes('fav') || b.rating >= 4 || (b.status === 'read' && !(b.tags || []).includes('nolike')));
  const authors = {}, cats = {};
  for (const b of liked) {
    const w = (b.tags || []).includes('fav') ? 3 : b.rating >= 4 ? 2 : 1;
    for (const a of b.authors || []) if (a && !/various|unknown/i.test(a)) authors[a] = (authors[a] || 0) + w;
    for (const c of b.categories || []) cats[c] = (cats[c] || 0) + w;
  }
  const top = (o, n) => Object.entries(o).sort((x, y) => y[1] - x[1]).slice(0, n).map((x) => x[0]);
  return { authors: top(authors, 4), cats: top(cats, 3), wishAuthors: [...new Set(byStatus('wishlist').flatMap((b) => b.authors || []))].slice(0, 2) };
}
async function loadPicks(el, shuffle) {
  const t = tasteProfile();
  const pool = [];
  const shuffleArr = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
  let authors = t.authors.concat(t.wishAuthors);
  if (shuffle) authors = shuffleArr(authors);
  const queries = [...new Set(authors)].slice(0, 3).map((a) => 'inauthor:"' + a + '"').concat(t.cats.slice(0, 2).map((c) => 'subject:"' + c + '"'));
  if (!queries.length) queries.push('subject:"Fiction" classics', 'subject:"Romance"');
  picksWhy = t.authors.length ? `Because you love ${t.authors.slice(0, 2).join(' and ')}${t.cats.length ? ' and ' + t.cats[0].toLowerCase() : ''}` : 'A few popular picks to get you started';
  const settled = await Promise.allSettled(queries.map((q) => suggestBooks(q, { max: 15 })));
  for (const s of settled) if (s.status === 'fulfilled') pool.push(...s.value);
  const seen = new Set();
  picks = shuffleArr(pool.filter((b) => {
    const k = norm(b.title);
    if (seen.has(k) || findOwned(b) || !b.coverUrl) return false;
    seen.add(k); return true;
  })).slice(0, 12);
  try { sessionStorage.setItem('shelfie-picks', JSON.stringify({ at: Date.now(), picks, why: picksWhy })); } catch (e) {}
  if (el.isConnected) { el.querySelector('[data-picks]').innerHTML = picksHTML(); el.querySelector('[data-why]').textContent = picksWhy; hydratePhotos(el); }
}

export function mount(ctx) {
  const el = ctx.el;
  const inp = el.querySelector('[data-q]');
  if (!inp._b) {
    inp._b = 1;
    inp.addEventListener('input', () => {
      query = inp.value;
      el.querySelector('[data-act=clear]').classList.toggle('hidden', !query);
      drawResults(el, results.length ? 'loading' : 'loading');
      clearTimeout(timer);
      timer = setTimeout(() => runSearch(el), 260);
    });
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(timer); runSearch(el); inp.blur(); } });
  }
  if (query) drawResults(el, 'done');
  if (picks === null) {
    try { const c = JSON.parse(sessionStorage.getItem('shelfie-picks') || 'null'); if (c && Date.now() - c.at < 6 * 3600e3) { picks = c.picks.filter((b) => !findOwned(b)); picksWhy = c.why; el.querySelector('[data-picks]').innerHTML = picksHTML(); el.querySelector('[data-why]').textContent = picksWhy; hydratePhotos(el); } } catch (e) {}
    if (picks === null) loadPicks(el);
  }
}

function listOf(name) { return name === 'picks' ? picks || [] : results; }

function addToWishlist(b, el) {
  if (findOwned(b)) { toast('Already in your library ♥'); return; }
  const nb = addBook(Object.assign({}, b, { status: 'wishlist' }));
  processCover(nb.id);
  haptic('success'); sound('pop');
  if (el) { const r = el.getBoundingClientRect(); confetti(0.25, { x: r.left + r.width / 2, y: r.top }); }
  toast(`Added “${b.title}” to your wishlist 🎁`);
}

export const actions = {
  clear: (el, e, ctx) => { query = ''; results = []; const inp = ctx.el.querySelector('[data-q]'); inp.value = ''; inp.focus(); el.classList.add('hidden'); drawResults(ctx.el); },
  add: (el, e, ctx) => {
    const b = listOf(el.dataset.list)[Number(el.dataset.i)]; if (!b) return;
    addToWishlist(b, el);
    if (el.dataset.list === 'picks') { picks.splice(Number(el.dataset.i), 1); }
    drawResults(ctx.el, 'done');
  },
  open: (el, e, ctx) => {
    const b = listOf(el.dataset.list)[Number(el.dataset.i)]; if (!b) return;
    const own = findOwned(b);
    if (own) { import('../app.js').then((m) => m.go('/book/' + own.id)); return; }
    const temp = Object.assign({ id: 'tmp' }, b);
    const s = openSheet(`<div class="found">${coverHTML(temp)}<div class="stack grow" style="gap:5px"><h2>${esc(b.title)}</h2>${b.subtitle ? `<p class="small muted">${esc(b.subtitle)}</p>` : ''}<p class="muted">${esc(authorsOf(b))}</p><p class="tiny muted">${[b.pages ? b.pages + ' pages' : '', b.year, (b.categories || [])[0]].filter(Boolean).map(esc).join(' · ')}</p></div></div>
      ${b.description ? `<p class="desc mt" style="-webkit-line-clamp:7">${esc(b.description)}</p>` : ''}
      <button class="btn block mt" data-wish>🎁 Add to my wishlist</button>
      <button class="btn ghost block mt-s" data-own>I already own it</button>`, { label: b.title, tall: !!b.description });
    hydratePhotos(s.body);
    s.body.querySelector('[data-wish]').onclick = () => { addToWishlist(b, s.body.querySelector('[data-wish]')); s.close(); drawResults(ctx.el, 'done'); };
    s.body.querySelector('[data-own]').onclick = () => { s.close(); setTimeout(() => addFlowSheet({ data: b, onClose: () => drawResults(ctx.el, 'done') }), 200); };
  },
  morepicks: (el, e, ctx) => { picks = null; ctx.el.querySelector('[data-picks]').innerHTML = picksHTML(); loadPicks(ctx.el, true); },
};
