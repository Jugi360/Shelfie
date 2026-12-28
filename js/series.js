// Scanning a whole series: guessing its name and numbers, and the panels before and after scanning.
import { state, book as getBook, updateBook, updateCollection, collectionBooks, setStatus, checkCollectionComplete, authorsOf, commit } from './store.js';
import { openSheet, esc, icon, coverHTML, hydratePhotos, makeSortable, promptSheet, toast, plural, $$ } from './ui.js';
import { haptic, sound, confetti } from './feel.js';

// ---------- reading the title for clues ----------
const NUMS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
const NUM = `(\\d{1,2}|${Object.keys(NUMS).join('|')})\\b(?!\\s*[-–&]\\s*\\d)`;
const MARK = `(?:\\b(?:book|volume|vol\\.?|bk\\.?)\\s*#?\\s*|#\\s*)`;

// "Catching Fire (Hunger Games, Book Two)" → 2
export function numberFromTitle(b) {
  const m = `${b.title || ''} | ${b.subtitle || ''}`.match(new RegExp(MARK + NUM, 'i'));
  if (!m) return null;
  const n = NUMS[m[1].toLowerCase()] || parseInt(m[1], 10);
  return n > 0 ? n : null;
}

const SMALL = new Set('a an the and of in on to for with at by from or is & -'.split(' '));
const tidy = (s) => String(s || '').replace(/[\s,:;.\-–(]+$/, '').replace(/^[\s,:;.\-–)]+/, '').trim();
const plain = (s) => /^(a|the)?\s*(novel|story|book|series)?$/i.test(s) || s.length > 50;

export function guessSeriesName(list) {
  // the title or subtitle says it outright
  for (const b of list) {
    const paren = [...`${b.title || ''} ${b.subtitle || ''}`.matchAll(/\(([^()]+)\)/g)].map((m) => m[1]);
    for (const s of [...paren, b.subtitle || '']) {
      const before = s.match(new RegExp(`^(.+?)[\\s,:;\\-–]+${MARK}${NUM}`, 'i'));
      const after = s.match(new RegExp(`${MARK}${NUM}\\s+(?:of|in)\\s+(.+)$`, 'i'));
      const name = tidy(before ? before[1] : after ? after[2] : '').replace(/\s+series$/i, '');
      if (name && !plain(name)) return name[0].toUpperCase() + name.slice(1);
    }
  }
  // otherwise, whatever the titles share at the start
  const titles = list.map((b) => String(b.title || '').replace(/\(.*$/, '').trim()).filter(Boolean);
  if (titles.length > 1) {
    const words = titles.map((t) => t.split(/\s+/));
    const norm = (w) => (w || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    let k = 0;
    while (words.every((w) => w[k] && norm(w[k]) === norm(words[0][k]))) k++;
    while (k && (SMALL.has(words[0][k - 1].toLowerCase()) || !norm(words[0][k - 1]))) k--;
    const name = tidy(words[0].slice(0, k).join(' ')).replace(/[\s,:;.\-–]+(book|volume|vol)$/i, '');
    const big = words[0].slice(0, k).filter((w) => !SMALL.has(w.toLowerCase())).length;
    if (name && !/^(book|volume|vol)$/i.test(name) && (big > 1 || words.some((w) => w.length === k) || /[:,]$/.test(words[0][k - 1]))) return name;
  }
  const a = (list.find((b) => b.authors && b.authors.length) || {}).authors;
  return a ? `${a[0]} series` : 'New series';
}

// ---------- before scanning ----------
// onStart({ id }) to carry on with one she has, onStart({ name }) for a new one (name may be empty)
export function seriesStartSheet({ onStart, onClose } = {}) {
  const colls = Object.values(state.collections).sort((a, b) => (b.kind === 'series') - (a.kind === 'series') || b.createdAt - a.createdAt);
  let picked = false;
  const s = openSheet(`<h2 class="sheet-title">Scan a series 📚</h2>
    <p class="muted small">Start with book 1. Every book you scan goes into the same series, in order, until you tap Done.</p>
    <form class="stack mt" data-f>
      <label class="field"><span>What's the series called?</span><input name="name" placeholder="Leave empty and Shelfie will guess" autocomplete="off" enterkeyhint="go" maxlength="80"></label>
      <button class="btn block" type="submit">${icon.scan}<span>Start scanning</span></button>
    </form>
    ${colls.length ? `<p class="field mt"><span>Or add to one you already have</span></p>
    <div class="list mt-s">${colls.map((c) => `<button class="pick-row" data-c="${esc(c.id)}"><span class="cover" style="background:${esc(c.color)}"></span><span class="grow"><span class="pt">${esc(c.name)}</span><br><span class="pa">${collectionBooks(c.id).length} of ${c.total} · ${c.kind === 'series' ? 'series' : 'set'}</span></span></button>`).join('')}</div>` : ''}`,
  { label: 'Scan a series', onClose: () => { if (!picked) onClose && onClose(); } });
  const start = (what) => { picked = true; haptic('tap'); s.close(); onStart(what); };
  s.body.querySelector('[data-f]').onsubmit = (e) => {
    e.preventDefault();
    const input = e.target.querySelector('input'); input.blur();
    const name = input.value.trim();
    const same = name && colls.find((c) => c.name.toLowerCase() === name.toLowerCase());
    start(same ? { id: same.id } : { name });
  };
  s.body.addEventListener('click', (e) => { const r = e.target.closest('[data-c]'); if (r) start({ id: r.dataset.c }); });
  return s;
}

// ---------- after scanning ----------
const LATER = [['', '👆 Sort later'], ['read', '✓ Read them'], ['unread', '📚 Not read yet'], ['want', '⭐ Want to read']];

// ids = the books scanned just now, fresh = the ones that were new to Shelfie
export function seriesDoneSheet({ cid, ids, fresh = [], onClose }) {
  const c = state.collections[cid];
  if (!c) { onClose && onClose(); return null; }
  const word = c.kind === 'series' ? 'series' : 'set';
  // small series: show every book, so new ones can be slotted between old ones. Big sets: just the ones scanned now.
  const all = collectionBooks(cid).filter((b) => b.collectionNo);
  let order = (all.length <= 30 ? all : all.filter((b) => ids.includes(b.id))).map((b) => b.id);
  let status = '';
  const row = (id) => { const b = getBook(id); return `<div class="qrow" data-sort-id="${esc(id)}"><button type="button" class="no-btn" data-no="${esc(id)}" aria-label="Number ${b.collectionNo}. Tap to change">${b.collectionNo}</button>${coverHTML(b, { real: true })}<span class="grow"><b class="small">${esc(b.title)}</b><br><span class="tiny muted">${esc(authorsOf(b))}</span></span><span class="handle" data-drag aria-label="Drag to reorder">${icon.grip}</span></div>`; };
  const s = openSheet(`<h2 class="sheet-title">${plural(ids.length, 'book')} scanned ✨</h2>
    <form class="stack mt" data-f>
      <label class="field"><span>Name of the ${word}</span><input name="name" value="${esc(c.name)}" autocomplete="off" maxlength="80"></label>
      <div><p class="field"><span>In the right order? Drag to move, or tap a number to change it</span></p>
      <div class="list mt-s" data-list></div></div>
      <div class="row gap card" style="padding:12px 16px"><span class="grow small"><b>How many books are in the whole ${word}?</b><br><span class="muted">Missing ones show as empty spots</span></span><input class="total-in" name="total" type="number" inputmode="numeric" min="1" max="2000" value="${c.total}" aria-label="Books in the whole ${word}"></div>
      ${fresh.length ? `<div><p class="field"><span>Where should the new ones go?</span></p>
      <div class="chips wrap mt-s" role="radiogroup" aria-label="Where should the new ones go?">${LATER.map(([k, l]) => `<button type="button" class="chip white ${k === '' ? 'on' : ''}" data-st="${k}" role="radio" aria-checked="${k === ''}">${l}</button>`).join('')}</div></div>` : ''}
      <button class="btn block" type="submit">Save ${word}</button>
    </form>`, { label: `Finish the ${word}`, onClose: () => { save(); onClose && onClose(); } });
  const list = s.body.querySelector('[data-list]');
  const total = s.body.querySelector('.total-in');
  const draw = () => {
    order.sort((a, b) => getBook(a).collectionNo - getBook(b).collectionNo);
    list.innerHTML = order.map(row).join('');
    hydratePhotos(list);
  };
  draw();
  makeSortable(list, { onDone: (next) => {
    const nums = order.map((id) => getBook(id).collectionNo); // the same numbers, dealt out in the new order
    next.forEach((id, i) => updateBook(id, { collectionNo: nums[i] }, { silent: true }));
    order = next; commit(); draw();
  } });
  s.body.addEventListener('click', async (e) => {
    const n = e.target.closest('[data-no]');
    if (n) {
      const id = n.dataset.no, was = getBook(id).collectionNo;
      const v = parseInt(await promptSheet({ title: 'Which number is it?', label: getBook(id).title, value: String(was), type: 'number', yes: 'Done' }), 10);
      if (!(v > 0 && v <= 2000) || v === was || !state.collections[cid]) return;
      const other = collectionBooks(cid).find((b) => b.collectionNo === v && b.id !== id);
      if (other) updateBook(other.id, { collectionNo: was }, { silent: true }); // swap places
      updateBook(id, { collectionNo: v });
      if (v > (parseInt(total.value, 10) || 0)) total.value = v;
      draw(); haptic('select');
      return;
    }
    const t = e.target.closest('[data-st]');
    if (t) { status = t.dataset.st; $$('[data-st]', s.body).forEach((x) => { x.classList.toggle('on', x === t); x.setAttribute('aria-checked', x === t); }); haptic('select'); }
  });
  s.body.querySelector('[data-f]').onsubmit = (e) => { e.preventDefault(); haptic('success'); sound('done'); s.close(); };
  // closing the panel any way at all keeps what she did
  function save() {
    if (!state.collections[cid]) return;
    const top = Math.max(0, ...collectionBooks(cid).map((b) => b.collectionNo || 0));
    const name = s.body.querySelector('[name=name]').value.trim() || c.name;
    updateCollection(cid, { name, total: Math.max(1, top, Math.min(2000, parseInt(total.value, 10) || 0)) });
    if (status) fresh.filter((id) => getBook(id)).forEach((id) => setStatus(id, status));
    const done = ids.length && checkCollectionComplete(ids[0]);
    if (done) confetti(1);
    toast(done ? `${name} — every one read! 🏆` : `${name} saved 📚`);
  }
  return s;
}
