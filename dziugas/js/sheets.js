// Every slide-up panel: adding books, updating pages, finishing, notes, pickers, reordering, "pick my next book".
import {
  state, addBook, updateBook, setStatus, setPage, toggleTag, deleteBook, book as getBook, books, authorsOf, TAGS, STATUSES,
  addNote, updateNote, deleteNote, addCollection, collectionBooks, collectionProgress, checkCollectionComplete, placeBookOnShelf,
  addRoom, addCase, addShelf, readingNow, upNext, reorder, rewardReady, claimReward, rememberBarcode, findByISBN, kindWord, forgetFinish, savePhoto, COLLECTION_COLORS, finishBook, logPages, commit, inMine, tagList, logReading, hasStarted, pagesBetween,
} from './store.js';
import { openSheet, esc, icon, coverHTML, hydratePhotos, toast, stars, makeSortable, promptSheet, confirmSheet, pickPhoto, shrinkImage, plural, $, $$ } from './ui.js';
import { haptic, sound, confetti, showLove } from './feel.js';
import { processCover, setOwnCover } from './covers.js';
import { searchBooks, normaliseISBN, searchAuthors, booksByAuthor } from './lookup.js';
import { go } from './app.js';

const STATUS_CHOICES = [
  ['reading', 'Reading now', '📖'], ['want', 'Want to read', '⭐'], ['read', 'Read it', '✓'], ['unread', 'Not read yet', '📚'], ['wishlist', 'Wishlist', '🎁'],
];
const statusChoices = () => (inMine() ? STATUS_CHOICES.filter((x) => x[0] !== 'wishlist') : STATUS_CHOICES); // his side is simpler
function statusChips(sel, name = 'status') {
  return `<div class="chips wrap" role="radiogroup" aria-label="Where should it go?">${statusChoices().map(([id, label, em]) => `<button type="button" class="chip white ${sel === id ? 'on' : ''}" data-${name}="${id}" role="radio" aria-checked="${sel === id}">${em} ${label}</button>`).join('')}</div>`;
}
function wireChoice(root, name, onPick) {
  root.addEventListener('click', (e) => {
    const b = e.target.closest(`[data-${name}]`); if (!b) return;
    $$(`[data-${name}]`, root).forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', x === b); });
    haptic('select'); onPick(b.dataset[name]);
  });
}

// ---------- add a found book ----------
export function addFlowSheet({ data, existing, onClose, scanner }) {
  let added = false;
  if (existing) {
    const s = openSheet(`<div class="found">${coverHTML(existing)}<div class="stack grow" style="gap:6px"><h2>${esc(existing.title)}</h2><p class="muted">${esc(authorsOf(existing))}</p>
      <div class="dupe">${inMine() ? '✓' : '♥'} Already on your shelf · ${esc(STATUSES[existing.status].label)}</div></div></div>
      <div class="row gap mt"><button class="btn ghost grow" data-again>Scan another</button><button class="btn grow" data-open>Open it</button></div>`, { onClose: () => onClose && onClose(false), label: 'Already on your shelf' });
    hydratePhotos(s.body);
    haptic('warn');
    s.body.querySelector('[data-again]').onclick = () => s.close();
    s.body.querySelector('[data-open]').onclick = () => { s.close(); scanner && scanner.close(); go('/book/' + existing.id); };
    return s;
  }
  const draft = { status: 'unread', collectionId: null, collectionNo: null, shelfId: null };
  const temp = Object.assign({ id: 'tmp', authors: [] }, data);
  const s = openSheet(`
    <div class="found">${coverHTML(temp)}<div class="stack grow" style="gap:5px"><h2>${esc(data.title)}</h2>${data.subtitle ? `<p class="small muted">${esc(data.subtitle)}</p>` : ''}<p class="muted">${esc(authorsOf(data))}</p>
      <p class="tiny muted">${[data.pages ? data.pages + ' pages' : '', data.year].filter(Boolean).join(' · ')}</p></div></div>
    <p class="field mt"><span>Where should it go?</span></p>
    <div class="mt-s" data-statuses>${statusChips(draft.status)}</div>
    ${inMine() ? '' : `<div class="menu-list mt">
      <button class="menu-item" data-coll><span class="mi">${icon.layers}</span><span>Part of a series?</span><span class="mr" data-coll-label>No</span></button>
      <button class="menu-item" data-place><span class="mi">${icon.pin}</span><span>Which shelf?</span><span class="mr" data-place-label>Not yet</span></button>
    </div>`}
    <button class="btn block mt" data-add>${icon.plus}<span>Add to Shelfie</span></button>`, { onClose: () => onClose && onClose(added), label: 'Add book' });
  hydratePhotos(s.body);
  wireChoice(s.body, 'status', (v) => { draft.status = v; });
  if (!inMine()) s.body.querySelector('[data-coll]').onclick = () => collectionPicker({ title: data.title, onPick: (cid, no) => {
    draft.collectionId = cid; draft.collectionNo = no;
    s.body.querySelector('[data-coll-label]').textContent = cid ? `${state.collections[cid].name}${no ? ' · No. ' + no : ''}` : 'No';
  } });
  if (!inMine()) s.body.querySelector('[data-place]').onclick = () => placePicker({ onPick: (sid) => {
    draft.shelfId = sid; const sh = state.shelves[sid];
    s.body.querySelector('[data-place-label]').textContent = sh ? sh.name : 'Not yet';
  } });
  s.body.querySelector('[data-add]').onclick = () => {
    const payload = Object.assign({}, data, { status: draft.status, collectionId: draft.collectionId, collectionNo: draft.collectionNo });
    if (draft.status === 'read') { payload.readCount = 1; }
    const b = addBook(payload);
    if (draft.shelfId) placeBookOnShelf(b.id, draft.shelfId);
    processCover(b.id);
    added = b; // the book itself, so the scanner can put it in a series
    haptic('success'); sound('done');
    confetti(0.35, { x: innerWidth / 2, y: innerHeight * 0.6 });
    toast(`Added “${b.title}” ♥`);
    s.close();
  };
  return s;
}

// onClose(added, owned): the new book, or (after a title search) one she already had that this barcode belongs to
export function manualBookSheet({ isbn = '', title = '', onClose }) {
  let added = false, photo = null, owned = null;
  const draft = { status: 'unread' };
  const s = openSheet(`<h2 class="sheet-title">${isbn ? 'We couldn\'t find this one' : 'Add a book yourself'}</h2>
    <p class="muted small">${isbn ? 'The scan worked, but this edition isn\'t in the book lists yet. Find it by its title and Shelfie will remember the barcode.' : 'For old books, gifts, or anything without a barcode.'}</p>
    ${isbn ? `<button type="button" class="btn block mt" data-bytitle>${icon.search}<span>Search by title</span></button><p class="tiny muted center mt">or type it in yourself</p>` : ''}
    <form class="stack mt" data-f>
      <label class="field"><span>Title</span><input name="title" required value="${esc(title)}" autocomplete="off"></label>
      <label class="field"><span>Author</span><input name="author" autocomplete="off"></label>
      <div class="row gap"><label class="field grow"><span>Pages</span><input name="pages" type="number" inputmode="numeric" min="0"></label>
      <label class="field grow"><span>Year</span><input name="year" type="number" inputmode="numeric"></label></div>
      <label class="field"><span>ISBN (optional)</span><input name="isbn" value="${esc(isbn)}" inputmode="numeric" autocomplete="off"></label>
      <button type="button" class="btn soft" data-photo>${icon.camera}<span data-photo-label>Snap the cover</span></button>
      <p class="field"><span>Where should it go?</span></p>${statusChips('unread')}
      <button class="btn block" type="submit">${icon.plus}<span>Add to Shelfie</span></button>
    </form>`, { onClose: () => onClose && onClose(added, owned), label: 'Add a book yourself', tall: true });
  const byTitle = s.body.querySelector('[data-bytitle]');
  if (byTitle) byTitle.onclick = () => {
    haptic('tap');
    searchSheet({
      barcode: isbn, query: s.body.querySelector('[name=title]').value.trim(),
      onAdded: (b) => { added = b; s.close(); }, onOwned: (b) => { owned = b; s.close(); },
      onManual: (q) => { const f = s.body.querySelector('[name=title]'); if (q && !f.value) f.value = q; },
    });
  };
  wireChoice(s.body, 'status', (v) => { draft.status = v; });
  s.body.querySelector('[data-photo]').onclick = async () => {
    const f = await pickPhoto(); if (!f) return;
    photo = await shrinkImage(f, 1000);
    s.body.querySelector('[data-photo-label]').textContent = 'Cover photo added ✓';
    haptic('success');
  };
  s.body.querySelector('[data-f]').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const t = String(fd.get('title') || '').trim();
    if (!t) { toast('Give it a title first'); return; }
    const b = addBook({ title: t, authors: String(fd.get('author') || '').split(/\s*[,&]\s*/).filter(Boolean), pages: Math.max(0, parseInt(fd.get('pages'), 10) || 0), year: String(fd.get('year') || ''), isbn: normaliseISBN(fd.get('isbn')) || '', status: draft.status, readCount: draft.status === 'read' ? 1 : 0 });
    if (photo) await setOwnCover(b.id, photo); else processCover(b.id);
    added = b; haptic('success'); sound('done');
    toast(`Added “${b.title}” ♥`);
    s.close();
  };
  return s;
}

// onOwned: what to do if she picks a book she already has (used when scanning a series)
// barcode: a scanned number the databases don't know, to be remembered on whichever book she picks
export function searchSheet({ onClose, onPick, onAdded, onOwned, barcode, query = '', onManual } = {}) {
  const s = openSheet(`<h2 class="sheet-title">Find a book</h2>
    <form class="search mt" data-f>${icon.search}<input type="search" name="q" placeholder="${barcode ? 'Title and author' : 'Title, author or ISBN'}" value="${esc(query)}" enterkeyhint="search" autocomplete="off" aria-label="Search for a book"></form>
    <div class="pick-list mt" data-res><p class="muted small center">Search by title and author for the best matches.</p></div>
    <button class="btn ghost block mt" data-manual>${icon.edit}<span>Add it yourself</span></button>`, { onClose, label: 'Find a book', tall: true });
  const input = s.body.querySelector('input'); setTimeout(() => input.focus(), 350);
  const res = s.body.querySelector('[data-res]');
  let results = [];
  s.body.querySelector('[data-f]').onsubmit = async (e) => {
    e.preventDefault();
    const q = input.value.trim(); if (!q) return;
    input.blur();
    res.innerHTML = '<p class="muted small center">Searching…</p>';
    let authors = [];
    try {
      const isbn = normaliseISBN(q);
      [results, authors] = await Promise.all([searchBooks(isbn ? 'isbn:' + isbn : q), isbn ? [] : searchAuthors(q).catch(() => [])]);
    } catch (err) { res.innerHTML = '<p class="muted small center">Couldn\'t search — are you online?</p>'; return; }
    if (!results.length && !authors.length) { res.innerHTML = '<p class="muted small center">Nothing found. Try fewer words, or add it yourself.</p>'; return; }
    lastQ = q; lastAuthors = authors;
    drawList();
  };
  let lastQ = '', lastAuthors = [], saved = [];
  const authorRows = () => lastAuthors.length ? `<p class="tiny muted" style="font-weight:700;letter-spacing:.06em;text-transform:uppercase;margin:4px 4px 0">Authors</p>` + lastAuthors.map((a, i) => `<button class="pick-row" data-author="${i}"><span class="author-ava">${esc(a.name.split(/\s+/).filter((w) => /^[A-Za-z]/.test(w)).map((w) => w[0]).slice(0, 2).join('').toUpperCase())}</span><span class="grow"><span class="pt">${esc(a.name)}</span><br><span class="pa">${a.works.toLocaleString()} books${a.top ? ' · ' + esc(a.top) : ''}</span></span><span class="author-go">All ›</span></button>`).join('') : '';
  const drawList = (head = '') => {
    const titleHit = results.slice(0, 5).some((b) => b.title.toLowerCase().replace(/^(the|a|an) /, '').startsWith(lastQ.toLowerCase().replace(/^(the|a|an) /, '')));
    const books = results.map((b, i) => `<button class="pick-row" data-i="${i}">${coverHTML(Object.assign({ id: 'r' + i }, b))}<span class="grow"><span class="pt">${esc(b.title)}</span><br><span class="pa">${esc(authorsOf(b))}${b.year ? ' · ' + esc(b.year) : ''}</span></span></button>`).join('');
    const qn = lastQ.toLowerCase().replace(/^(the|a|an) /, '');
    const nameHit = lastAuthors.some((a) => a.name.toLowerCase().startsWith(qn));
    res.innerHTML = head ? head + books : (nameHit || !titleHit ? authorRows() + books : books);
    hydratePhotos(res);
  };
  res.addEventListener('click', async (e) => {
    const back = e.target.closest('[data-unauthor]');
    if (back) { results = saved; drawList(); return; }
    const au = e.target.closest('[data-author]');
    if (au) {
      const a = lastAuthors[Number(au.dataset.author)]; if (!a) return;
      haptic('tap');
      saved = results;
      res.innerHTML = '<p class="muted small center">Finding ' + esc(a.name) + '\'s books…</p>';
      try { results = await booksByAuthor(a.name); } catch (err) { results = []; }
      drawList(`<div class="author-head"><button class="chip pink" data-unauthor>‹ Back</button><b>Books by ${esc(a.name)}</b></div>` + (results.length ? '' : '<p class="muted small center">Couldn\'t find their books — are you online?</p>'));
      return;
    }
    const r = e.target.closest('[data-i]'); if (!r) return;
    haptic('tap');
    const b = results[Number(r.dataset.i)];
    if (onPick) { s.close(); onPick(b); return; } // he's choosing one for her
    if (barcode) {
      const same = (b.isbn && findByISBN(b.isbn)) || books().find((x) => sameBook(x, b));
      if (same && await confirmSheet({ title: 'Is it the one you already have?', text: `“${same.title}” is ${same.status === 'wishlist' ? 'on your wishlist' : 'already in Shelfie'}.`, yes: 'Yes, that one', no: 'No, another copy' })) {
        rememberBarcode(same.id, barcode); s.close(); onOwned && onOwned(same); return;
      }
      // keep the ISBN the databases know (for the cover and details) and the one on her copy (for scanning)
      const data = Object.assign({}, b, b.isbn && b.isbn !== barcode ? { barcodes: [barcode] } : { isbn: barcode });
      addFlowSheet({ data, onClose: (added) => { if (added) { onAdded && onAdded(added); s.close(); } } });
      return;
    }
    const dupe = b.isbn && findByISBN(b.isbn);
    if (dupe && onOwned) { s.close(); onOwned(dupe); return; }
    addFlowSheet(dupe ? { existing: dupe, onClose: () => {} } : { data: b, onClose: (added) => { if (added) { onAdded && onAdded(added); s.close(); } } });
  });
  s.body.querySelector('[data-manual]').onclick = () => onManual ? (s.close(), onManual(input.value.trim())) : manualBookSheet({ title: input.value.trim(), onClose: (added) => { if (added) { onAdded && onAdded(added); s.close(); } } });
  return s;
}

const flatText = (t) => String(t || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const surname = (b) => flatText(String((b.authors || [])[0] || '').trim().split(/\s+/).pop());
const sameBook = (a, b) => flatText(a.title) === flatText(b.title) && (!surname(a) || !surname(b) || surname(a) === surname(b));

// ---------- update page ----------
export function updatePageSheet(id) {
  const b = getBook(id); if (!b) return;
  if (inMine()) { readTillSheet(id); return; }
  if (!b.pages) {
    promptSheet({ title: 'How many pages?', label: `“${b.title}” doesn't say how long it is`, type: 'number', yes: 'Next' }).then((v) => {
      const n = parseInt(v, 10);
      if (n > 0) { updateBook(id, { pages: n }); updatePageSheet(id); }
    });
    return;
  }
  const start = b.page || 0;
  let page = start;
  const s = openSheet(`
    <div class="row gap">${coverHTML(b, { real: true })}<div class="stack grow" style="gap:2px"><h2 class="sheet-title" style="margin:0">${esc(b.title)}</h2><span class="muted small">Was on p. ${start} · <b data-pct>${Math.round(start / b.pages * 100)}</b>% done</span></div></div>
    <div class="card mt stack" style="align-items:center;gap:14px">
      <span class="tiny muted" style="font-weight:700;letter-spacing:.08em">I'M NOW ON PAGE</span>
      <div class="pager"><button class="step" data-d="-10" aria-label="Back 10 pages">−10</button>
        <input class="big-num" type="number" inputmode="numeric" value="${start}" min="0" max="${b.pages}" aria-label="Page number">
        <button class="step plus" data-d="10" aria-label="Forward 10 pages">+10</button></div>
      <div class="row gap" style="width:100%"><button class="chip white" data-d="-1">−1</button><input type="range" min="0" max="${b.pages}" value="${start}" aria-label="Page slider" class="grow" data-drag><button class="chip white" data-d="1">+1</button></div>
      <div class="row between tiny muted" style="width:100%"><span data-gain>+0 pages today</span><span>of ${b.pages}</span></div>
    </div>
    ${start === 0 ? `<div class="card row gap mt" style="padding:14px"><span class="grow"><b class="small">I was already on this page</b><br><span class="tiny muted">Turn on if you started it before Shelfie, so it doesn't count as today's reading.</span></span><button class="toggle" data-already role="switch" aria-checked="false" aria-label="I was already on this page"></button></div>` : ''}
    <p class="field mt"><span>Also mark it as</span></p>
    <div class="chips wrap tag-chips mt-s">${tagList().map((t) => `<button class="chip white ${(b.tags || []).includes(t.id) ? 'on' : ''}" data-tag="${t.id}">${t.label}</button>`).join('')}</div>
    <div class="row gap mt"><button class="btn ghost grow" data-finish>🎉 Finished it!</button><button class="btn grow" data-save>Save</button></div>`, { label: 'Update page' });
  hydratePhotos(s.body);
  s.el.style.setProperty('--cover-w', '50px');
  s.body.querySelector('.cover').style.width = '50px';
  const num = s.body.querySelector('.big-num'), range = s.body.querySelector('input[type=range]');
  const already = () => !!s.body.querySelector('[data-already].on');
  const set = (v, from) => {
    page = Math.max(0, Math.min(b.pages, Math.round(v) || 0));
    if (from !== 'num') num.value = page;
    if (from !== 'range') range.value = page;
    range.style.setProperty('--p', (page / b.pages * 100) + '%');
    s.body.querySelector('[data-pct]').textContent = Math.round(page / b.pages * 100);
    const g = page - start;
    s.body.querySelector('[data-gain]').textContent = already() ? 'Starting page' : (g >= 0 ? '+' : '−') + Math.abs(g) + ' pages today';
  };
  set(start);
  s.body.addEventListener('click', (e) => {
    const al = e.target.closest('[data-already]'); if (al) { al.setAttribute('aria-checked', al.classList.toggle('on')); set(page); haptic('select'); }
    const d = e.target.closest('[data-d]'); if (d) { haptic('select'); set(page + Number(d.dataset.d)); num.classList.remove('bump'); void num.offsetWidth; num.classList.add('bump'); }
    const t = e.target.closest('[data-tag]'); if (t) { toggleTag(id, t.dataset.tag); t.classList.toggle('on'); haptic('select'); }
  });
  num.addEventListener('input', () => set(num.value, 'num'));
  num.addEventListener('focus', () => num.select());
  let lastTick = page;
  range.addEventListener('input', () => { set(range.value, 'range'); if (Math.abs(page - lastTick) >= 10) { haptic('select'); lastTick = page; } });
  s.body.querySelector('[data-save]').onclick = () => {
    if (page >= b.pages && b.pages) { s.close(); finishFlow(id, { typed: !already() }); return; }
    if (already()) { updateBook(id, { page, lastReadAt: Date.now() }); toast(`Starting from page ${page} 📖`); s.close(); return; }
    setPage(id, page);
    haptic('success'); sound('soft');
    const g = page - start;
    toast(g > 0 ? `+${g} pages — lovely ✨` : 'Saved');
    s.close();
  };
  s.body.querySelector('[data-finish]').onclick = () => { s.close(); finishFlow(id, { typed: page > start && !already() }); };
}

// ---------- his way: "I read till page…" ----------
// He only says where he stopped. Shelfie remembers the page from last time and works out how many pages that was.
export function readTillSheet(id) {
  const b = getBook(id); if (!b) return;
  const again = hasStarted(b), start = again ? b.page : 1;
  const s = openSheet(`
    <div class="row gap">${coverHTML(b, { real: true })}<div class="stack grow" style="gap:2px"><h2 class="sheet-title" style="margin:0">${esc(b.title)}</h2><span class="muted small">${again ? `Last time you stopped on page ${b.page}` : 'Your first time logging this one'}${b.pages ? ` · ${b.pages} pages` : ''}</span></div></div>
    <form data-f><div class="card mt till no-drag">
      <label class="from-row"><span>${again ? 'Carried on from page' : 'I started on page'}</span><input data-from type="number" inputmode="numeric" min="0" value="${start}" aria-label="${again ? 'Carried on from page' : 'I started on page'}"></label>
      <span class="small" style="font-weight:650">I read till page</span>
      <input class="big-num" data-to type="number" inputmode="numeric" min="0" placeholder="${again ? b.page : '0'}" aria-label="I read till page">
      <div class="gain plain" data-gain aria-live="polite"></div>
      <div class="row gap mt-s" style="justify-content:center"><button type="button" class="chip" data-add="1">+1 page</button><button type="button" class="chip" data-add="10">+10 pages</button></div>
    </div>
    ${b.pages ? '' : `<label class="field mt"><span>How many pages is the book? (optional, for your progress)</span><input data-len type="number" inputmode="numeric" min="0" placeholder="e.g. 240"></label>`}
    <button class="btn block mt" type="submit" data-save>Save</button></form>
    <div class="row gap mt-s"><button class="btn ghost grow small" data-note>${icon.note}<span>Save + note</span></button><button class="btn ghost grow small" data-finish>${icon.check}<span>Finished it</span></button></div>`, { label: 'Log reading' });
  hydratePhotos(s.body);
  s.body.querySelector('.cover').style.width = '50px';
  const F = s.body.querySelector('[data-from]'), T = s.body.querySelector('[data-to]'), gain = s.body.querySelector('[data-gain]'), len = s.body.querySelector('[data-len]');
  const num = (el) => { const n = parseInt(el.value, 10); return Number.isFinite(n) ? Math.max(0, n) : null; };
  const long = () => b.pages || (len && num(len)) || 0;
  const read = () => {
    const to = num(T); let from = num(F); if (from == null) from = start; if (!again) from = Math.max(1, from);
    if (to == null) return { from, to };
    if (long() && to > long()) return { from, to, bad: `This book has ${long()} pages` };
    if (to === from && again && from === b.page) return { from, to, n: 0, say: 'Same page as last time' };
    if (to < from) return { from, to, n: 0, back: true, say: 'That\'s before where you started, so no pages are added' };
    const n = pagesBetween(b, from, to);
    return { from, to, n };
  };
  const paint = () => {
    const r = read(), left = long() && r.to != null ? long() - r.to : 0;
    gain.textContent = r.bad || r.say || (r.to == null ? 'Just the page you\'re on now' : `That's ${plural(r.n, 'page')} read${left > 0 ? ` · ${left} to go` : ''}`);
    gain.classList.toggle('plain', !r.n || !!r.bad);
  };
  paint();
  setTimeout(() => T.focus(), 380);
  for (const el of [F, T, len]) if (el) el.addEventListener('input', paint);
  F.addEventListener('focus', () => F.select());
  s.body.addEventListener('click', (e) => {
    const a = e.target.closest('[data-add]'); if (!a) return;
    const cur = num(T) ?? (again ? num(F) ?? start : (num(F) ?? 1) - 1);
    T.value = long() ? Math.min(long(), cur + Number(a.dataset.add)) : cur + Number(a.dataset.add); paint();
  });
  const save = (then) => {
    const r = read();
    if (r.to == null) { toast('Type the page you\'re on'); T.focus(); return; }
    if (r.bad) { toast(r.bad); T.select(); return; }
    if (len && num(len)) updateBook(id, { pages: num(len) }, { silent: true });
    if (long() && r.to >= long()) { finish(r); return; }
    const n = r.back || !r.n ? (updateBook(id, { page: r.to, lastReadAt: Date.now() }), 0) : logReading(id, r.from, r.to);
    sound('soft'); s.close();
    if (then) { setTimeout(then, 250); return; }
    toast(n ? `+${plural(n, 'page')}. You're on page ${r.to}` : `Saved. You're on page ${r.to}`);
  };
  // the last pages count too, from wherever he left off up to the end
  const finish = (r) => {
    if (len && num(len)) updateBook(id, { pages: num(len) }, { silent: true });
    const tracked = r.n > 0;
    if (tracked) logReading(id, r.from, r.to);
    s.close(); finishFlow(id, { typed: tracked && 'exact' }); // exact: he said where he stopped, so nothing extra is filled in
  };
  s.body.querySelector('[data-f]').onsubmit = (e) => { e.preventDefault(); save(); };
  s.body.querySelector('[data-note]').onclick = () => save(() => noteComposer({ bookId: id, kind: 'thought' }));
  s.body.querySelector('[data-finish]').onclick = () => { const r = read(); if (r.bad) { toast(r.bad); return; } finish(r); };
}

// ---------- finishing a book ----------
export function finishFlow(id, opts) {
  const b = getBook(id); if (!b) return;
  const { finished, counted } = finishBook(id, opts);
  if (!finished) return; // already finished (e.g. a double tap)
  const completed = checkCollectionComplete(id);
  haptic('success'); sound('done');
  confetti(1.4);
  setTimeout(() => confetti(0.8), 450);
  setTimeout(() => rateSheet(id, { justFinished: true, completed, counted }), 650);
}

export function rateSheet(id, opts = {}) {
  const b = getBook(id); if (!b) return;
  let rating = b.rating || 0;
  const series = b.collectionId ? collectionBooks(b.collectionId).find((x) => x.id !== id && x.status !== 'read' && (x.collectionNo ?? 0) > (b.collectionNo ?? 0)) : null;
  const s = openSheet(`
    ${opts.justFinished ? `<div class="center"><div style="font-size:44px;line-height:1">🎉</div><h2 class="sheet-title mt-s">You finished it!</h2><p class="muted">${esc(b.title)}</p>${opts.counted ? '' : '<p class="tiny muted mt-s" data-uncounted>Ticked off as read. It isn\'t in your yearly count, because no pages were added while reading it.</p>'}</div>` : `<h2 class="sheet-title">Your thoughts</h2><p class="muted">${esc(b.title)}</p>`}
    <div class="center mt">${stars(rating, { big: true, act: 'rate' })}</div>
    <p class="field mt"><span>Quick tags</span></p>
    <div class="chips wrap tag-chips mt-s">${tagList().map((t) => `<button class="chip white ${(b.tags || []).includes(t.id) ? 'on' : ''}" data-tag="${t.id}">${t.label}</button>`).join('')}</div>
    <label class="field mt"><span>A few words (just for you)</span><textarea data-review placeholder="What did you love? What would you tell a friend?">${esc(b.review || '')}</textarea></label>
    ${series ? `<button class="where mt" data-next>${coverHTML(series)}<span class="grow"><span class="tiny muted">Next in ${esc(state.collections[b.collectionId].name)}</span><br><b>${series.collectionNo ? 'No. ' + series.collectionNo + ' · ' : ''}${esc(series.title)}</b></span><span class="chip pink">Start</span></button>` : ''}
    <button class="btn block mt" data-done>Save</button>`, { label: 'Rate the book', onClose: () => afterFinish(opts) });
  hydratePhotos(s.body);
  $$('.where .cover', s.body).forEach((c) => { c.style.width = '40px'; });
  s.body.addEventListener('click', (e) => {
    const st = e.target.closest('[data-act="rate"]');
    if (st) {
      const v = Number(st.dataset.val);
      rating = rating === v ? v - 0.5 : v; // tap again for a half star
      $$('.star', s.body).forEach((x, i) => { x.classList.toggle('on', rating >= i + 1); x.classList.toggle('half', rating === i + 0.5); });
      haptic('select');
    }
    const t = e.target.closest('[data-tag]'); if (t) { toggleTag(id, t.dataset.tag); t.classList.toggle('on'); haptic('select'); }
  });
  const nx = s.body.querySelector('[data-next]');
  if (nx) nx.onclick = () => { setStatus(series.id, 'reading'); toast(`Started “${series.title}” 📖`); save(); };
  const save = () => { updateBook(id, { rating, review: s.body.querySelector('[data-review]').value.trim() }); haptic('success'); s.close(); };
  s.body.querySelector('[data-done]').onclick = save;
}

function afterFinish(opts) {
  if (!opts.justFinished) return;
  if (opts.completed) {
    setTimeout(() => { confetti(2.2); setTimeout(() => confetti(1.5), 600); haptic('heavy'); toast('Collection complete! 🏆 You read every single one'); }, 300);
  }
  if (inMine()) return; // the gift-book deal and love notes are hers
  if (opts.counted && rewardReady()) setTimeout(rewardSheet, opts.completed ? 2200 : 400);
  else if (Math.random() < 0.5) setTimeout(() => showLove('So proud of you for finishing it 🥹❤️ — Dziugas'), 700);
}

export function rewardSheet() {
  const st = state.settings;
  confetti(2); setTimeout(() => confetti(1.2), 500);
  haptic('heavy'); sound('done');
  const s = openSheet(`<div class="center stack" style="align-items:center">
    <div style="font-size:64px;line-height:1;animation:pop .6s var(--spring)">🎁</div>
    <h2 class="sheet-title">${esc(st.rewardFrom || 'Someone')} owes you a book!</h2>
    <p class="muted">You read ${st.rewardEvery} books. That's the deal — pick any book you like 💕</p>
    <button class="btn block mt" data-claim>Claim my book ✨</button>
    <button class="link" data-later>Save it for later</button></div>`, { label: 'Reward' });
  s.body.querySelector('[data-claim]').onclick = () => { claimReward(); showLove(`Go pick it! Love you — ${st.rewardFrom || 'Dziugas'} 💋`); s.close(); };
  s.body.querySelector('[data-later]').onclick = () => s.close();
}

// ---------- status ----------
function againOrNot(b) {
  return new Promise((resolve) => {
    const s = openSheet(`<h2 class="sheet-title">Have you read it before?</h2><p class="muted">“${esc(b.title)}” is marked as read.</p>
      <div class="stack mt"><button class="btn" data-a="again">Yes, I'm reading it again</button><button class="btn ghost" data-a="not">No, I haven't finished it yet</button></div>`, { onClose: (r) => resolve(r || null), label: 'Read before?' });
    s.body.onclick = (e) => { const a = e.target.closest('[data-a]'); if (a) { haptic('tap'); s.close(a.dataset.a); } };
  });
}

export function statusSheet(id) {
  const b = getBook(id); if (!b) return;
  const s = openSheet(`<h2 class="sheet-title">Move “${esc(b.title)}”</h2><div class="menu-list mt">
    ${statusChoices().map(([k, label, em]) => `<button class="menu-item" data-s="${k}"><span class="mi">${em}</span><span>${label}</span>${b.status === k ? `<span class="mr" style="color:var(--accent)">${icon.check}</span>` : ''}</button>`).join('')}
    </div><button class="btn ghost block mt" data-del style="color:#C0394F">${icon.trash}<span>Remove from Shelfie</span></button>`, { label: 'Move book' });
  $$('.menu-item .mr svg', s.body).forEach((x) => { x.style.width = '20px'; });
  s.body.addEventListener('click', async (e) => {
    const r = e.target.closest('[data-s]');
    if (r) {
      const st = r.dataset.s;
      s.close();
      if (st === 'read' && b.status === 'reading') { finishFlow(id); return; }
      let undo = null;
      if (b.status === 'read' && (st === 'reading' || st === 'want')) { // reading it again, or was "Read" a slip?
        const a = await againOrNot(b); if (!a) return;
        if (a === 'not') undo = forgetFinish(id);
      }
      const r2 = setStatus(id, st);
      undo = undo || r2.undo;
      if (st === 'read' && b.status === 'read') { // an old book, unless she says otherwise
        const done = checkCollectionComplete(id);
        if (done) confetti(1);
        toast('Marked as read ✓');
        return;
      }
      toast(st === 'reading' ? 'Moved to Reading now 📖' : `Moved to ${STATUS_CHOICES.find((x) => x[0] === st)[1]}`, undo ? { action: 'Undo', onAction: undo, ms: 5000 } : {});
      return;
    }
    if (e.target.closest('[data-del]')) {
      const ok = await confirmSheet({ title: 'Remove this book?', text: 'Its notes and photos will be deleted too.', yes: 'Remove', danger: true });
      if (ok) { s.close(); await deleteBook(id); toast('Removed'); if (location.hash.includes(id)) history.back(); }
    }
  });
}

// ---------- notes ----------
let tesseractP = null;
function loadTesseract() {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  if (tesseractP) return tesseractP;
  tesseractP = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
    s.onload = () => res(window.Tesseract); s.onerror = () => { tesseractP = null; rej(new Error('load')); };
    document.head.appendChild(s);
  });
  return tesseractP;
}

// Snap first (the camera can only open straight from a tap), then choose the book if needed, then the note.
export async function snapNote(bookId) {
  const f = await pickPhoto(); if (!f) return;
  if (bookId) noteComposer({ bookId, kind: 'quote', photoFile: f });
  else bookPicker({ title: 'Which book is this page from?', onPick: (id) => noteComposer({ bookId: id, kind: 'quote', photoFile: f }) });
}

export function noteComposer({ bookId, kind = 'thought', note, photoFile } = {}) {
  if (!bookId && !note) { bookPicker({ title: 'Which book is this note for?', onPick: (id) => noteComposer({ bookId: id, kind }) }); return; }
  const editing = !!note;
  const b = getBook(editing ? note.bookId : bookId);
  let draft = editing ? Object.assign({}, note) : { kind, text: '', page: b && b.status === 'reading' ? b.page || '' : '', photoBlob: null };
  let crop = null, imgURL = null;
  const s = openSheet(`
    <h2 class="sheet-title">${editing ? 'Edit note' : 'New note'}</h2><p class="muted small">${b ? esc(b.title) : ''}</p>
    <div class="chips wrap mt" data-kinds>${[['quote', '❝ Quote'], ['thought', '💭 Thought'], ['photo', '📷 Page photo']].map(([k, l]) => `<button class="chip white ${draft.kind === k ? 'on' : ''}" data-kind="${k}">${l}</button>`).join('')}</div>
    <div class="mt" data-photo-area></div>
    <button class="btn soft block mt" data-snap>${icon.camera}<span>${editing && note.photoId ? 'Replace photo' : 'Snap a page'}</span></button>
    <label class="field mt"><span data-text-label>${draft.kind === 'quote' ? 'The quote' : 'Your note'}</span><textarea data-text placeholder="${draft.kind === 'quote' ? 'Type it, or snap the page and I\'ll read it for you' : 'What are you thinking?'}">${esc(draft.text)}</textarea></label>
    <label class="field mt"><span>Page</span><input data-page type="number" inputmode="numeric" value="${esc(draft.page ?? '')}" placeholder="—"></label>
    <div class="row gap mt">${editing ? `<button class="icon-btn" data-del aria-label="Delete note" style="color:#C0394F">${icon.trash}</button>` : ''}<button class="btn grow" data-save>Save note</button></div>`, { label: 'Note', tall: true });
  const area = s.body.querySelector('[data-photo-area]');
  const showPhoto = (url) => {
    imgURL = url;
    area.innerHTML = `<div class="crop-wrap no-drag"><img src="${url}" alt="Page photo"><div class="crop-box" data-box><i class="tl"></i><i class="br"></i></div></div>
      <p class="tiny muted mt-s">Drag the ${inMine() ? '' : 'pink '}box over the lines you want, then tap “Read the text”.</p>
      <div class="ocr-progress mt-s hidden"><i></i></div>
      <button class="btn lilac block mt-s" data-ocr>${icon.sparkle}<span>Read the text</span></button>`;
    const wrap = area.querySelector('.crop-wrap'), box = area.querySelector('[data-box]');
    const img = wrap.querySelector('img');
    img.onload = () => {
      const W = wrap.clientWidth, H = wrap.clientHeight;
      crop = { x: W * 0.08, y: H * 0.35, w: W * 0.84, h: H * 0.22 };
      place();
    };
    function place() { Object.assign(box.style, { left: crop.x + 'px', top: crop.y + 'px', width: crop.w + 'px', height: crop.h + 'px' }); }
    let drag = null;
    wrap.addEventListener('pointerdown', (e) => {
      const r = wrap.getBoundingClientRect(); const x = e.clientX - r.left, y = e.clientY - r.top;
      const corner = e.target.closest('i');
      drag = { mode: corner ? corner.className : (e.target === box ? 'move' : 'new'), sx: x, sy: y, c: Object.assign({}, crop) };
      if (drag.mode === 'new') { crop = { x, y, w: 10, h: 10 }; drag.c = Object.assign({}, crop); drag.mode = 'br'; place(); }
      wrap.setPointerCapture(e.pointerId); e.preventDefault();
    });
    wrap.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const r = wrap.getBoundingClientRect(); const W = r.width, H = r.height;
      const dx = e.clientX - r.left - drag.sx, dy = e.clientY - r.top - drag.sy; const c = drag.c;
      if (drag.mode === 'move') crop = { x: Math.max(0, Math.min(W - c.w, c.x + dx)), y: Math.max(0, Math.min(H - c.h, c.y + dy)), w: c.w, h: c.h };
      if (drag.mode === 'br') crop = { x: c.x, y: c.y, w: Math.max(30, Math.min(W - c.x, c.w + dx)), h: Math.max(24, Math.min(H - c.y, c.h + dy)) };
      if (drag.mode === 'tl') { const nx = Math.max(0, Math.min(c.x + c.w - 30, c.x + dx)), ny = Math.max(0, Math.min(c.y + c.h - 24, c.y + dy)); crop = { x: nx, y: ny, w: c.x + c.w - nx, h: c.y + c.h - ny }; }
      place();
    });
    wrap.addEventListener('pointerup', () => { drag = null; });
    wrap.addEventListener('pointercancel', () => { drag = null; });
    area.querySelector('[data-ocr]').onclick = () => runOCR(img, wrap);
  };
  async function runOCR(img, wrap) {
    const btn = area.querySelector('[data-ocr]'); const bar = area.querySelector('.ocr-progress');
    btn.disabled = true; btn.querySelector('span').textContent = 'Reading…'; bar.classList.remove('hidden');
    try {
      const T = await loadTesseract();
      const sx = img.naturalWidth / wrap.clientWidth, sy = img.naturalHeight / wrap.clientHeight;
      const c = document.createElement('canvas');
      const cw = Math.round(crop.w * sx), ch = Math.round(crop.h * sy);
      const up = Math.min(3, Math.max(1, 1400 / cw));
      c.width = Math.round(cw * up); c.height = Math.round(ch * up);
      const cx = c.getContext('2d'); cx.filter = 'grayscale(1) contrast(1.35)';
      cx.drawImage(img, crop.x * sx, crop.y * sy, cw, ch, 0, 0, c.width, c.height);
      const r = await T.recognize(c, 'eng', { logger: (m) => { if (m.status === 'recognizing text') bar.firstElementChild.style.width = Math.round(m.progress * 100) + '%'; } });
      const text = (r.data.text || '').replace(/-\n/g, '').replace(/\s*\n\s*/g, ' ').replace(/\s{2,}/g, ' ').trim();
      const ta = s.body.querySelector('[data-text]');
      if (text) { ta.value = draft.kind === 'quote' && !/^[“"]/.test(text) ? text : text; haptic('success'); toast('Got the text — fix anything I misread ✨'); }
      else toast('I couldn\'t read any text there — try a closer photo');
    } catch (e) { toast('Reading text needs the internet the first time'); }
    btn.disabled = false; btn.querySelector('span').textContent = 'Read the text'; bar.classList.add('hidden');
  }
  if (editing && note.photoId) import('./db.js').then(({ photoURL }) => photoURL(note.photoId).then((u) => u && showPhoto(u)));
  wireChoice(s.body, 'kind', (k) => {
    draft.kind = k;
    s.body.querySelector('[data-text-label]').textContent = k === 'quote' ? 'The quote' : k === 'photo' ? 'Caption (optional)' : 'Your note';
    if (k === 'photo' && !imgURL) s.body.querySelector('[data-snap]').click(); // inside the tap, so the camera may open
  });
  s.body.querySelector('[data-snap]').onclick = async () => {
    const f = await pickPhoto(); if (!f) return;
    draft.photoBlob = await shrinkImage(f, 2000, 0.88);
    showPhoto(URL.createObjectURL(draft.photoBlob));
    if (draft.kind === 'thought') { draft.kind = 'quote'; $$('[data-kind]', s.body).forEach((x) => x.classList.toggle('on', x.dataset.kind === 'quote')); s.body.querySelector('[data-text-label]').textContent = 'The quote'; }
    haptic('success');
  };
  s.body.querySelector('[data-save]').onclick = async () => {
    const text = s.body.querySelector('[data-text]').value.trim();
    const pg = parseInt(s.body.querySelector('[data-page]').value, 10);
    if (!text && !draft.photoBlob && !(editing && note.photoId)) { toast('Write something or snap a page first'); return; }
    let photoId = editing ? note.photoId : null;
    if (draft.photoBlob) photoId = await savePhoto(draft.photoBlob);
    const kindFinal = !text && photoId ? 'photo' : draft.kind;
    if (editing) updateNote(note.id, { kind: kindFinal, text, page: isNaN(pg) ? null : pg, photoId });
    else addNote({ bookId: b.id, kind: kindFinal, text, page: isNaN(pg) ? null : pg, photoId });
    haptic('success'); sound('soft');
    toast(editing ? 'Note saved' : 'Note added ✍️');
    s.close();
  };
  const del = s.body.querySelector('[data-del]');
  if (del) del.onclick = async () => { if (await confirmSheet({ title: 'Delete this note?', yes: 'Delete', danger: true })) { deleteNote(note.id); s.close(); toast('Note deleted'); } };
  if (photoFile) shrinkImage(photoFile, 2000, 0.88).then((blob) => { draft.photoBlob = blob; showPhoto(URL.createObjectURL(blob)); });
}

// ---------- pickers ----------
export function bookPicker({ title = 'Pick a book', filter, onPick }) {
  const list = books().filter(filter || (() => true)).sort((a, b) => (a.status === 'reading' ? -1 : 0) - (b.status === 'reading' ? -1 : 0) || (b.lastReadAt || b.addedAt) - (a.lastReadAt || a.addedAt));
  const s = openSheet(`<h2 class="sheet-title">${esc(title)}</h2>
    <div class="search mt">${icon.search}<input type="search" placeholder="Search your books" data-q aria-label="Search your books"></div>
    <div class="pick-list mt" data-list></div>`, { label: title, tall: true });
  const box = s.body.querySelector('[data-list]');
  const draw = (q = '') => {
    const ql = q.toLowerCase();
    const l = list.filter((b) => !ql || b.title.toLowerCase().includes(ql) || authorsOf(b).toLowerCase().includes(ql));
    box.innerHTML = l.length ? l.slice(0, 200).map((b) => `<button class="pick-row" data-id="${b.id}">${coverHTML(b)}<span class="grow"><span class="pt">${esc(b.title)}</span><br><span class="pa">${esc(authorsOf(b))}${b.status === 'reading' ? ' · reading' : ''}</span></span></button>`).join('') : '<p class="muted small center">No books yet — scan one first ✨</p>';
    hydratePhotos(box);
  };
  draw();
  s.body.querySelector('[data-q]').addEventListener('input', (e) => draw(e.target.value));
  box.addEventListener('click', (e) => { const r = e.target.closest('[data-id]'); if (!r) return; haptic('tap'); s.close(); setTimeout(() => onPick(r.dataset.id), 120); });
}

export function collectionPicker({ bookId, title, onPick }) {
  const all = Object.values(state.collections).sort((a, b) => b.createdAt - a.createdAt); // the one she made last is the likeliest
  const series = all.filter((c) => c.kind === 'series'), colls = all.filter((c) => c.kind !== 'series');
  const mine = bookId && getBook(bookId).collectionId;
  const row = (c) => `<button class="pick-row ${mine === c.id ? 'on' : ''}" data-c="${c.id}"><span class="cover" style="width:36px;background:${esc(c.color)}"></span><span class="grow"><span class="pt">${esc(c.name)}</span><br><span class="pa">${collectionProgress(c.id).books.length} of ${c.total} books</span></span></button>`;
  const s = openSheet(`<h2 class="sheet-title">Which series is it in?</h2><p class="muted small">${series.length ? 'Pick one, or start a new series.' : 'Start a series and this will be the first book in it.'}</p>
    ${series.length ? `<div class="pick-list mt">${series.map(row).join('')}</div>` : ''}
    <button class="btn ${series.length ? 'soft' : ''} block mt" data-new>${icon.plus}<span>New series</span></button>
    ${colls.length ? `<p class="field mt"><span>Or a collection</span></p><div class="pick-list mt-s">${colls.map(row).join('')}</div>` : ''}
    ${mine ? `<button class="btn ghost block mt" data-none>Take it out of ${esc((state.collections[mine] || {}).name || 'the series')}</button>` : ''}`, { label: 'Series' });
  const askNo = (cid) => {
    const c = state.collections[cid];
    const taken = new Set(collectionBooks(cid).filter((b) => b.id !== bookId).map((b) => b.collectionNo));
    let next = 1; while (taken.has(next) && next <= c.total) next++;
    promptSheet({ title: 'Which number is it?', label: `Its number in ${c.name}. Leave it if you're not sure.`, value: next <= c.total ? String(next) : '', type: 'number', yes: 'Done' }).then((v) => {
      if (v === null) return;
      const n = parseInt(v, 10);
      if (n && taken.has(n)) toast(`No. ${n} is already taken — you can fix the order later`);
      if (n > c.total) { c.total = Math.min(2000, n); commit(); } // book 7 of a series she said had 5
      onPick(cid, n > 0 ? Math.min(2000, n) : null);
    });
  };
  s.body.addEventListener('click', (e) => {
    const r = e.target.closest('[data-c]'); if (r) { haptic('tap'); s.close(); askNo(r.dataset.c); }
  });
  s.body.querySelector('[data-new]').onclick = () => { s.close(); newCollectionSheet({ suggest: title, onDone: (c) => askNo(c.id) }); };
  const none = s.body.querySelector('[data-none]'); if (none) none.onclick = () => { s.close(); onPick(null, null); };
}

export function newCollectionSheet({ onDone, edit } = {}) {
  const c = edit || { name: '', kind: 'series', total: 5, uniform: false, color: COLLECTION_COLORS[Object.keys(state.collections).length % COLLECTION_COLORS.length] };
  const s = openSheet(`<h2 class="sheet-title" data-head>${edit ? 'Edit' : 'New'} ${kindWord(c)}</h2>
    <form class="stack mt" data-f>
      <label class="field"><span>Name</span><input name="name" required value="${esc(c.name)}" placeholder="e.g. Harry Potter" autocomplete="off"></label>
      <div class="chips wrap" data-kinds>${[['series', '📚 Series'], ['set', '🖤 Collection']].map(([k, l]) => `<button type="button" class="chip white ${c.kind === k ? 'on' : ''}" data-kind="${k}">${l}</button>`).join('')}</div>
      <label class="field"><span>How many books in total?</span><input name="total" type="number" inputmode="numeric" min="1" max="2000" value="${c.total}" required></label>
      <div class="row between card" style="padding:12px 16px"><span class="small"><b>Covers all look the same?</b><br><span class="muted">Show numbered pastel tiles instead (great for the black Penguins)</span></span><button type="button" class="toggle ${c.uniform ? 'on' : ''}" data-uni role="switch" aria-checked="${c.uniform}" aria-label="Use numbered tiles"></button></div>
      <p class="field"><span>Colour</span></p>
      <div class="row gap wrap" data-colours>${COLLECTION_COLORS.map((col) => `<button type="button" data-col="${col}" aria-label="Colour ${col}" style="width:40px;height:40px;border-radius:20px;background:${col};box-shadow:${col === c.color ? '0 0 0 3px #fff, 0 0 0 5px var(--accent)' : 'var(--shadow-s)'};transition:box-shadow .2s"></button>`).join('')}</div>
      <button class="btn block" type="submit">${edit ? 'Save' : 'Create'}</button>
    </form>`, { label: 'Series', tall: true });
  const d = Object.assign({}, c);
  wireChoice(s.body, 'kind', (k) => { d.kind = k; s.body.querySelector('[data-head]').textContent = `${edit ? 'Edit' : 'New'} ${kindWord(d)}`; });
  s.body.querySelector('[data-uni]').onclick = (e) => { d.uniform = !d.uniform; e.currentTarget.classList.toggle('on', d.uniform); e.currentTarget.setAttribute('aria-checked', d.uniform); haptic('select'); };
  s.body.querySelector('[data-colours]').onclick = (e) => { const b = e.target.closest('[data-col]'); if (!b) return; d.color = b.dataset.col; $$('[data-col]', s.body).forEach((x) => { x.style.boxShadow = x === b ? '0 0 0 3px #fff, 0 0 0 5px var(--accent)' : 'var(--shadow-s)'; }); haptic('select'); };
  s.body.querySelector('[data-f]').onsubmit = (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const name = String(fd.get('name')).trim(); const total = Math.max(1, Math.min(2000, parseInt(fd.get('total'), 10) || 1));
    if (!name) return;
    let out;
    if (edit) { Object.assign(state.collections[edit.id], { name, total, kind: d.kind, uniform: d.uniform, color: d.color }); commit(); out = state.collections[edit.id]; }
    else out = addCollection({ name, total, kind: d.kind, uniform: d.uniform, color: d.color });
    haptic('success'); s.close();
    setTimeout(() => onDone && onDone(out), 150);
  };
}

export function placePicker({ onPick }) {
  const draw = () => {
    const rooms = Object.values(state.rooms);
    if (!rooms.length) return `<p class="muted small">No places yet. Start with a room, like “Sitting room”.</p>`;
    return rooms.map((r) => `<div class="room"><div class="row between"><b>${esc(r.name)}</b><button class="link" data-addcase="${r.id}">+ Bookcase</button></div>
      ${Object.values(state.cases).filter((c) => c.roomId === r.id).map((c) => `<div class="case"><div class="row between"><span class="small" style="font-weight:600">${esc(c.name)}</span><button class="link" data-addshelf="${c.id}">+ Shelf</button></div>
        ${Object.values(state.shelves).filter((s) => s.caseId === c.id).map((s) => `<button class="shelf-row" data-shelf="${s.id}"><span class="grow"><b>${esc(s.name)}</b> <span class="muted small">· ${s.bookIds.length} books</span></span><span class="chip pink">Choose</span></button>`).join('')}</div>`).join('')}</div>`).join('');
  };
  const s = openSheet(`<h2 class="sheet-title">Which shelf?</h2><div class="stack mt" data-tree>${draw()}</div><button class="btn soft block mt" data-room>${icon.plus}<span>Add a room</span></button>`, { label: 'Places', tall: true });
  const tree = s.body.querySelector('[data-tree]');
  const redraw = () => { tree.innerHTML = draw(); };
  s.body.addEventListener('click', async (e) => {
    const sh = e.target.closest('[data-shelf]'); if (sh) { haptic('tap'); onPick(sh.dataset.shelf); s.close(); return; }
    const ac = e.target.closest('[data-addcase]'); if (ac) { const n = await promptSheet({ title: 'New bookcase', placeholder: 'e.g. Tall white bookcase', yes: 'Add' }); if (n) { addCase(ac.dataset.addcase, n); redraw(); } return; }
    const as = e.target.closest('[data-addshelf]'); if (as) { const count = Object.values(state.shelves).filter((x) => x.caseId === as.dataset.addshelf).length; const n = await promptSheet({ title: 'New shelf', value: 'Shelf ' + (count + 1), yes: 'Add' }); if (n) { addShelf(as.dataset.addshelf, n); redraw(); } return; }
    if (e.target.closest('[data-room]')) { const n = await promptSheet({ title: 'New room', placeholder: 'e.g. Sitting room', yes: 'Add' }); if (n) { const r = addRoom(n); const c = addCase(r.id, 'Bookcase 1'); addShelf(c.id, 'Shelf 1'); redraw(); } }
  });
}

// ---------- reorder ----------
export function queueSheet(kind) {
  const list = kind === 'reading' ? readingNow() : upNext();
  const s = openSheet(`<h2 class="sheet-title">${kind === 'reading' ? 'Reading order' : 'Up next'}</h2><p class="muted small">Drag the handles to reorder. Top = first.</p>
    <div class="list mt" data-list>${list.map((b, i) => `<div class="qrow" data-sort-id="${b.id}"><span class="num tiny" style="font-weight:700;width:18px;color:var(--accent)">${i + 1}</span>${coverHTML(b)}<span class="grow"><b class="small">${esc(b.title)}</b><br><span class="tiny muted">${esc(authorsOf(b))}</span></span>
      ${kind === 'want' ? `<button class="icon-btn clear" data-start="${b.id}" aria-label="Start reading">📖</button>` : ''}<span class="handle" data-drag aria-label="Drag to reorder">${icon.grip}</span></div>`).join('') || '<p class="muted small center">Nothing here yet.</p>'}</div>
    <button class="btn block mt" data-done>Done</button>`, { label: 'Reorder', tall: list.length > 6 });
  hydratePhotos(s.body);
  const l = s.body.querySelector('[data-list]');
  makeSortable(l, { onDone: (ids) => { reorder(kind, ids); $$('.qrow', l).forEach((r) => r.remove()); ids.forEach((id, i) => { const b = getBook(id); l.insertAdjacentHTML('beforeend', `<div class="qrow" data-sort-id="${id}"><span class="num tiny" style="font-weight:700;width:18px;color:var(--accent)">${i + 1}</span>${coverHTML(b)}<span class="grow"><b class="small">${esc(b.title)}</b><br><span class="tiny muted">${esc(authorsOf(b))}</span></span>${kind === 'want' ? `<button class="icon-btn clear" data-start="${b.id}" aria-label="Start reading">📖</button>` : ''}<span class="handle" data-drag aria-label="Drag to reorder">${icon.grip}</span></div>`); }); hydratePhotos(l); } });
  s.body.addEventListener('click', (e) => { const st = e.target.closest('[data-start]'); if (st) { setStatus(st.dataset.start, 'reading'); haptic('success'); toast('Started reading 📖'); st.closest('.qrow').remove(); } });
  s.body.querySelector('[data-done]').onclick = () => s.close();
}

// ---------- pick my next book ----------
export function pickNext() {
  let pool = upNext();
  if (!pool.length) pool = books().filter((b) => b.status === 'unread' || b.status === 'unsorted');
  if (!pool.length) { toast('Add some books to “Want to read” first ✨'); return; }
  const el = document.createElement('div');
  el.className = 'picker';
  el.innerHTML = `<div class="pk-title"><h2>Shuffling…</h2><p>Let fate choose 🔮</p></div>
    <div class="flip shuffle"><div class="flip-inner"><div class="flip-face flip-front">${icon.dice}</div><div class="flip-face flip-back"></div></div></div>
    <div class="row gap" style="visibility:hidden" data-btns><button class="btn ghost" data-again>${icon.dice}<span>Again</span></button><button class="btn" data-start>Start reading</button></div>
    <button class="link" style="color:#fff" data-close>Close</button>`;
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add('open'));
  let pick = null;
  const roll = () => {
    const flip = el.querySelector('.flip');
    flip.classList.remove('flipped'); flip.classList.add('shuffle');
    el.querySelector('[data-btns]').style.visibility = 'hidden';
    el.querySelector('.pk-title').innerHTML = '<h2>Shuffling…</h2><p>Let fate choose 🔮</p>';
    let n = 0;
    const iv = setInterval(() => { haptic('select'); n++; if (n > 6) clearInterval(iv); }, 140);
    setTimeout(() => {
      const prev = pick;
      do { pick = pool[(Math.random() * pool.length) | 0]; } while (pool.length > 1 && prev && pick.id === prev.id);
      el.querySelector('.flip-back').innerHTML = coverHTML(pick, { real: true });
      hydratePhotos(el);
      flip.classList.remove('shuffle'); flip.classList.add('flipped');
      haptic('success'); sound('done');
      setTimeout(() => {
        el.querySelector('.pk-title').innerHTML = `<h2>${esc(pick.title)}</h2><p>${esc(authorsOf(pick))}</p>`;
        el.querySelector('[data-btns]').style.visibility = 'visible';
        confetti(0.5, { x: innerWidth / 2, y: innerHeight * 0.45 });
      }, 500);
    }, 1100);
  };
  const close = () => { el.classList.remove('open'); setTimeout(() => el.remove(), 350); };
  el.querySelector('[data-again]').onclick = () => { haptic('tap'); roll(); };
  el.querySelector('[data-start]').onclick = () => { haptic('success'); setStatus(pick.id, 'reading'); toast(`Started “${pick.title}” 📖`); close(); };
  el.querySelector('[data-close]').onclick = close;
  el.addEventListener('click', (e) => { if (e.target === el) close(); });
  roll();
}

// ---------- tiny helpers used elsewhere ----------
export function quickLogSheet(id) { updatePageSheet(id); }
export { logPages };
