// Dziugas helps fill her library: he scans or searches on his phone, the books wait in a list, and one tap sends them.
// Her phone looks each one up and adds it. Her own books are never changed from his phone.
import { cloud, sendBooks, onCloud } from './cloud.js';
import { state, addBook, books, findByISBN, rememberBarcode, setStatus, addCollection, addToCollection, placeBookOnShelf, checkCollectionComplete, flush } from './store.js';
import { numberFromTitle } from './series.js';
import { lookupISBN } from './lookup.js';
import { processCover } from './covers.js';
import { openSheet, esc, icon, coverHTML, hydratePhotos, toast, plural, promptSheet, timeAgo, makeSortable } from './ui.js';
import { haptic, sound, confetti } from './feel.js';

const flat = (t) => String(t || '').toLowerCase().replace(/^(the|a|an) /, '').replace(/[^\p{L}\p{N}]/gu, '');
const last = (a) => flat(String(a || '').trim().split(/\s+/).pop());
const same = (t1, a1, t2, a2) => flat(t1) === flat(t2) && (!last(a1) || !last(a2) || last(a1) === last(a2));
const WHERE = [['unsorted', '👆 Let her sort them'], ['unread', '📚 Not read yet'], ['read', '✓ She\'s read them']];

// ================= his phone =================
let basket = null, where = 'unsorted', sending = false;
let to = { coll: null, shelf: null }; // coll: { name, kind }, shelf: [room, bookcase, shelf]
try { to = Object.assign(to, JSON.parse(localStorage.getItem('shelfie-basket-to') || '{}')); } catch (e) {}
function setTo(p) { Object.assign(to, p); try { localStorage.setItem('shelfie-basket-to', JSON.stringify(to)); } catch (e) {} }
const herColls = () => ((cloud.partner || {}).collections || []).filter((c) => c.name !== '__figs__');
const herShelves = () => ((cloud.partner || {}).shelves || []).flatMap((r) => (r.cases || []).flatMap((c) => (c.shelves || []).map((s) => ({ path: [r.name, c.name, s.name], n: s.books.length }))));
// Books she already has only travel when there's a series or shelf to put them in.
const ready = () => load().filter((b) => !b.hers || to.coll || to.shelf);
function load() { if (!basket) { try { basket = JSON.parse(localStorage.getItem('shelfie-basket') || '[]'); } catch (e) { basket = []; } } return basket; }
function save() { try { localStorage.setItem('shelfie-basket', JSON.stringify(basket)); } catch (e) {} }
export const basketCount = () => load().length;

// 'added', 'listed' (already in this list) or 'hers' (already on her shelves)
const match = (d, barcode) => {
  const codes = [d.isbn, barcode].filter(Boolean), by = (d.authors || [])[0] || '';
  return (x) => (x.isbn && codes.includes(x.isbn)) || (x.barcode && codes.includes(x.barcode)) || (!x.isbn || !d.isbn ? same(x.title, (x.authors || [])[0], d.title, by) : false);
};
const herCopy = (d, barcode) => ((cloud.partner || {}).books || []).find(match(d, barcode));
function put(d, barcode) {
  if (load().some(match(d, barcode))) return 'listed';
  const hers = !!herCopy(d, barcode);
  basket.unshift({ hers, key: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), isbn: d.isbn || barcode || '', barcode: barcode && d.isbn && barcode !== d.isbn ? barcode : '', title: d.title, authors: d.authors || [], coverUrl: d.coverUrl || '' });
  save();
  return hers ? 'hers' : 'added';
}
const SAY = { added: 'Got it ✨', listed: 'Already in your list', hers: 'She already has this one ♥' };

async function typeIt(title, barcode, done) {
  const t = await promptSheet({ title: 'What\'s it called?', label: 'Title', value: title || '', yes: 'Next' });
  if (!t) { done && done(null); return; }
  const a = await promptSheet({ title: 'Who wrote it?', label: 'Author (you can leave this empty)', yes: 'Add to the list' });
  const d = { title: t, authors: a ? [a] : [], isbn: '' };
  done && done(d, put(d, barcode));
}
async function search({ barcode = '', done, onClose } = {}) {
  const { searchSheet } = await import('./sheets.js');
  searchSheet({ onClose, onPick: (d) => done(d, put(d, barcode)), onManual: (q) => typeIt(q, barcode, done) });
}
async function scan() {
  const { openScanner } = await import('./scanner.js');
  openScanner({ mode: 'bulk', single: true, collect: { put, search }, onDone: () => helpAddSheet() });
}

function pickColl(done) {
  const list = herColls(), k = (c) => (c.kind === 'series' ? 'series' : 'collection');
  const s = openSheet(`<h2 class="sheet-title">Which series or collection?</h2><p class="muted small">They go in the order you scanned them.</p>
    <div class="row gap mt"><button class="btn ghost grow" data-new="series">${icon.plus}<span>New series</span></button><button class="btn ghost grow" data-new="set">${icon.plus}<span>New collection</span></button></div>
    <div class="list mt">${list.map((c, i) => `<button class="pick-row" data-i="${i}" style="padding:14px"><b class="small grow">${esc(c.name)}</b><span class="small muted">${k(c)} · ${c.owned != null ? c.owned : (c.items || []).length} of ${c.total}</span></button>`).join('')}</div>
    <button class="link mt" data-none>None</button>`, { label: 'Series or collection' });
  s.body.addEventListener('click', async (e) => {
    const n = e.target.closest('[data-new]'), i = e.target.closest('[data-i]');
    if (n) { const v = await promptSheet({ title: n.dataset.new === 'series' ? 'New series' : 'New collection', label: 'What\'s it called?', yes: 'Use this' }); if (!v) return; setTo({ coll: { name: v.trim().slice(0, 60), kind: n.dataset.new } }); }
    else if (i) { const c = list[Number(i.dataset.i)]; setTo({ coll: { name: c.name, kind: c.kind } }); }
    else if (e.target.closest('[data-none]')) setTo({ coll: null });
    else return;
    haptic('select'); s.close(); done();
  });
}
function pickShelf(done) {
  const list = herShelves();
  const s = openSheet(`<h2 class="sheet-title">Which shelf?</h2><p class="muted small">${list.length ? 'Scan them left to right and they stand in that order.' : `There are no shelves to choose from. ${esc(cloud.partnerName('owner'))} can make them in Library → Places.`}</p>
    <div class="list mt">${list.map((x, i) => `<button class="pick-row" data-i="${i}" style="padding:14px"><span class="grow"><b class="small">${esc(x.path[2])}</b><br><span class="tiny muted">${esc(x.path.slice(0, 2).join(' · '))}</span></span><span class="small muted">${plural(x.n, 'book')}</span></button>`).join('')}</div>
    <button class="link mt" data-none>No shelf</button>`, { label: 'Shelf' });
  s.body.addEventListener('click', (e) => {
    const i = e.target.closest('[data-i]');
    if (i) setTo({ shelf: list[Number(i.dataset.i)].path }); else if (e.target.closest('[data-none]')) setTo({ shelf: null }); else return;
    haptic('select'); s.close(); done();
  });
}

export function helpAddSheet() {
  const her = cloud.partnerName('owner');
  const s = openSheet('', { label: 'Add books for her', tall: true, onClose: () => off() });
  let dragging = false;
  const draw = () => {
    if (dragging) return;
    // kept newest first, shown in the order he scanned them (the order they get in a collection and on a shelf)
    const list = load().slice().reverse(), mine = (cloud.partner || {}).books;
    const copies = new Map(list.map((b) => [b, herCopy(b, b.barcode)]));
    if (mine) list.forEach((b) => { b.hers = !!copies.get(b); });
    const go = ready().length, owned = list.filter((b) => b.hers).length, fresh = list.length - owned;
    const sent = cloud.booksSent[0], way = cloud.booksSent.filter((r) => !r.seen_at).reduce((n, r) => n + r.count, 0);
    const note = (b) => { const c = (copies.get(b) || {}).collection; return b.hers ? `♥ Already hers${c ? ` · ${esc(c.name)}${c.no ? ' No. ' + c.no : ''}` : ''}` : esc((b.authors || []).join(', ')); };
    s.body.innerHTML = `<h2 class="sheet-title">Add books for ${esc(her)} 📚</h2>
      <p class="muted small">Scan the barcodes or search. When your list is ready, send it to her Shelfie.</p>
      <div class="row gap mt"><button class="btn ${list.length ? 'ghost ' : ''}grow" data-a="scan">${icon.scan}<span>Scan${list.length ? ' more' : ''}</span></button><button class="btn ghost grow" data-a="search">${icon.search}<span>Search</span></button></div>
      <div class="menu-list mt">
        <button class="menu-item" data-a="coll"><span class="mi">${icon.layers}</span><span>Series or collection</span><span class="mr">${to.coll ? esc(to.coll.name) : 'Choose'}</span></button>
        <button class="menu-item" data-a="shelf"><span class="mi">${icon.pin}</span><span>Shelf</span><span class="mr">${to.shelf ? esc(to.shelf[2]) : 'Choose'}</span></button></div>
      ${list.length ? `${fresh ? `<p class="field mt"><span>${owned ? `The ${plural(fresh, 'new one')} go to…` : 'Where should they go?'}</span></p>
        <div class="chips wrap mt-s" role="radiogroup">${WHERE.map(([k, l]) => `<button class="chip white ${where === k ? 'on' : ''}" data-w="${k}" role="radio" aria-checked="${where === k}">${l}</button>`).join('')}</div>
        <p class="tiny muted mt-s">${where === 'unsorted' ? 'She swipes each one: read it, or not yet.' : where === 'read' ? 'They get a tick, but don\'t count towards her year.' : 'They go straight on her shelf.'}</p>` : ''}
        ${owned ? `<div class="card mt small" data-owned>♥ ${owned === list.length ? (owned === 1 ? 'She already has this one' : `She already has all ${owned}`) : `She already has ${owned} of these`}, so ${owned === 1 ? 'it isn\'t' : 'they aren\'t'} added twice. ${to.coll || to.shelf ? 'Sending puts them in the place you picked.' : 'Choose a series, collection or shelf above to put them in place.'}</div>` : ''}
        <button class="btn block mt" data-a="send" ${sending ? 'disabled' : ''}>${go ? icon.heartFill : icon.layers}<span>${sending ? 'Sending…' : go ? `Send ${plural(go, 'book')} to ${esc(her)}` : 'Choose where they go'}</span></button>
        <div class="row between mt"><b class="small">${plural(list.length, 'book')} in your list</b><span class="row gap"><button class="link" data-a="az">A to Z</button><button class="link" data-a="flip">Flip order</button></span></div>
        <p class="tiny muted">Hold and drag a book to move it. They go in this order.</p>
        <div class="list mt-s" data-order>${list.map((b, i) => `<div class="qrow" data-sort-id="${esc(b.key)}"><span class="tiny" style="font-weight:700;min-width:20px;color:var(--accent)">${i + 1}</span>${coverHTML(Object.assign({ id: b.key }, b))}<span class="grow"><b class="small">${esc(b.title)}</b><br><span class="tiny muted">${note(b)}</span></span><button class="icon-btn clear" data-rm="${esc(b.key)}" aria-label="Take ${esc(b.title)} out">${icon.close}</button></div>`).join('')}</div>` : '<p class="muted small center" style="padding:22px 0">Your list is empty. Scan the first book!</p>'}
      ${way ? `<p class="tiny muted center mt">⏳ ${plural(way, 'book')} on the way. They're added when she opens Shelfie.</p>` : sent ? `<p class="tiny muted center mt">✓ Last ones added to her Shelfie ${timeAgo(new Date(sent.seen_at).getTime())}</p>` : ''}`;
    hydratePhotos(s.body);
    const l = s.body.querySelector('[data-order]');
    if (l) {
      makeSortable(l, { onDone: (keys) => { dragging = false; const by = new Map(load().map((b) => [b.key, b])); basket = keys.map((k) => by.get(k)).filter(Boolean).reverse(); save(); draw(); } });
      l.addEventListener('pointerdown', () => { dragging = true; }); // her side changing mustn't redraw the list under his finger
      for (const ev of ['pointerup', 'pointercancel']) l.addEventListener(ev, () => { dragging = false; });
    }
  };
  let later = 0;
  const off = onCloud(() => { clearTimeout(later); later = setTimeout(() => { if (!sending && !s.closed) draw(); }, 300); });
  draw();
  s.body.addEventListener('click', async (e) => {
    const rm = e.target.closest('[data-rm]'), w = e.target.closest('[data-w]'), a = e.target.closest('[data-a]');
    if (rm) { basket = load().filter((b) => b.key !== rm.dataset.rm); save(); haptic('tap'); draw(); }
    if (w) { where = w.dataset.w; haptic('select'); draw(); }
    if (!a) return;
    const act = a.dataset.a;
    haptic('tap');
    if (act === 'scan') { s.close(); scan(); }
    if (act === 'coll') pickColl(draw);
    if (act === 'shelf') pickShelf(draw);
    if (act === 'search') search({ done: (d, r) => { if (d) { toast(SAY[r]); draw(); } } });
    if (act === 'az') { load().sort((x, y) => String(y.title).localeCompare(String(x.title), undefined, { numeric: true })); save(); draw(); }
    if (act === 'flip') { load().reverse(); save(); draw(); }
    if (act === 'send' && !sending) {
      const list = ready().slice().reverse(), n = list.length;
      if (!n) { pickColl(draw); return; }
      sending = true; draw();
      try {
        await sendBooks(list, { where, coll: to.coll, shelf: to.shelf }, (gone) => { basket = load().filter((b) => !gone.includes(b)); save(); });
        basket = []; save(); setTo({ coll: null, shelf: null }); // what's left were books she has already
        haptic('success'); sound('done'); confetti(0.7); toast(`${plural(n, 'book')} sent to ${her} 💕`);
      } catch (err) { haptic('warn'); toast(err.message, { ms: 6000 }); }
      sending = false; draw();
    }
  });
}

// ================= her phone =================
const str = (x, n) => (typeof x === 'string' ? x.trim().slice(0, n) : '');
// One message from him: { s: where, c: [series name, kind], p: [room, bookcase, shelf], b: [[isbn, title, author, barcode], …] }.
// Returns the books that were new to her shelves.
export async function receive(text) {
  let m; try { m = JSON.parse(text); } catch (e) { return []; }
  const status = WHERE.some((w) => w[0] === m.s) ? m.s : 'unsorted';
  const out = [];
  const cname = Array.isArray(m.c) ? str(m.c[0], 80) : '', p = Array.isArray(m.p) ? m.p.map((x) => str(x, 80)) : null;
  const eq = (a, b) => String(a || '').trim().toLowerCase().slice(0, 40) === String(b || '').trim().toLowerCase().slice(0, 40);
  const shelf = p && Object.values(state.shelves).find((s) => { const c = state.cases[s.caseId], r = c && state.rooms[c.roomId]; return r && eq(s.name, p[2]) && eq(c.name, p[1]) && eq(r.name, p[0]); });
  const place = (b, hisTitle) => {
    if (cname && !(b.collectionId && state.collections[b.collectionId])) { // a book she already put in a series stays there
      let c = Object.values(state.collections).find((x) => eq(x.name, cname));
      if (!c) c = addCollection({ name: cname, kind: m.c[1] === 'series' ? 'series' : 'set', total: 1 });
      addToCollection(b.id, c.id, c.kind === 'series' ? numberFromTitle(b) || numberFromTitle({ title: hisTitle }) : null);
      checkCollectionComplete(b.id);
    }
    if (shelf && b.shelfId !== shelf.id) placeBookOnShelf(b.id, shelf.id);
  };
  for (const row of Array.isArray(m.b) ? m.b : []) {
    if (!Array.isArray(row)) continue;
    const isbn = /^97[89]\d{10}$/.test(row[0]) ? row[0] : '', title = str(row[1], 200), author = str(row[2], 100), bar = /^97[89]\d{10}$/.test(row[3]) ? row[3] : '';
    if (!isbn && !title) continue;
    const mine = () => (isbn && findByISBN(isbn)) || (bar && findByISBN(bar)) || books().find((b) => (!isbn || !b.isbn) && same(b.title, (b.authors || [])[0], title, author));
    const gotIt = (b) => { if (bar) rememberBarcode(b.id, bar); if (b.status === 'wishlist') { setStatus(b.id, status); out.push(b); } place(b, title); }; // it was on her wishlist, and now it's here
    if (mine()) { gotIt(mine()); continue; }
    let data = null, offline = false;
    if (isbn) { try { data = await lookupISBN(isbn); } catch (e) { offline = true; } }
    if (mine()) { gotIt(mine()); continue; } // she added it herself in the meantime
    const b = addBook(Object.assign({ title: title || 'Book ' + isbn, authors: author ? [author] : [], pendingLookup: offline }, data || {}, { isbn, status, readCount: status === 'read' ? 1 : 0, addedBy: 'him' }, bar ? { barcodes: [bar] } : {}));
    processCover(b.id);
    place(b, title);
    out.push(b);
  }
  await flush();
  return out;
}
export function announce(list) {
  if (!list.length) return;
  const sort = list.some((b) => b.status === 'unsorted' && state.books[b.id]);
  haptic('success'); sound('done');
  toast(`${cloud.partnerName('viewer')} added ${plural(list.length, 'book')} for you 💕`, { action: sort ? 'Sort them' : 'See them', onAction: () => import('./app.js').then((m) => m.go(sort ? '/swipe' : '/library')), ms: 8000 });
}
