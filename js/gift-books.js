// Dziugas helps fill her library: he scans or searches on his phone, the books wait in a list, and one tap sends them.
// Her phone looks each one up and adds it. Her own books are never changed from his phone.
import { cloud, sendBooks, onCloud } from './cloud.js';
import { state, addBook, books, findByISBN, rememberBarcode, setStatus, flush } from './store.js';
import { lookupISBN } from './lookup.js';
import { processCover } from './covers.js';
import { openSheet, esc, icon, coverHTML, hydratePhotos, toast, plural, promptSheet, timeAgo } from './ui.js';
import { haptic, sound, confetti } from './feel.js';

const flat = (t) => String(t || '').toLowerCase().replace(/^(the|a|an) /, '').replace(/[^\p{L}\p{N}]/gu, '');
const last = (a) => flat(String(a || '').trim().split(/\s+/).pop());
const same = (t1, a1, t2, a2) => flat(t1) === flat(t2) && (!last(a1) || !last(a2) || last(a1) === last(a2));
const WHERE = [['unsorted', '👆 Let her sort them'], ['unread', '📚 Not read yet'], ['read', '✓ She\'s read them']];

// ================= his phone =================
let basket = null, where = 'unsorted', sending = false;
function load() { if (!basket) { try { basket = JSON.parse(localStorage.getItem('shelfie-basket') || '[]'); } catch (e) { basket = []; } } return basket; }
function save() { try { localStorage.setItem('shelfie-basket', JSON.stringify(basket)); } catch (e) {} }
export const basketCount = () => load().length;

// 'added', 'listed' (already in this list) or 'hers' (already on her shelves)
function put(d, barcode) {
  const codes = [d.isbn, barcode].filter(Boolean), by = (d.authors || [])[0] || '';
  const hit = (x) => (x.isbn && codes.includes(x.isbn)) || (x.barcode && codes.includes(x.barcode)) || (!x.isbn || !d.isbn ? same(x.title, (x.authors || [])[0], d.title, by) : false);
  if (load().some(hit)) return 'listed';
  if (((cloud.partner || {}).books || []).some(hit)) return 'hers';
  basket.unshift({ key: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), isbn: d.isbn || barcode || '', barcode: barcode && d.isbn && barcode !== d.isbn ? barcode : '', title: d.title, authors: d.authors || [], coverUrl: d.coverUrl || '' });
  save();
  return 'added';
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

export function helpAddSheet() {
  const her = cloud.partnerName('owner');
  const s = openSheet('', { label: 'Add books for her', tall: true, onClose: () => off() });
  const draw = () => {
    const list = load(), sent = cloud.booksSent[0], way = cloud.booksSent.filter((r) => !r.seen_at).reduce((n, r) => n + r.count, 0);
    s.body.innerHTML = `<h2 class="sheet-title">Add books for ${esc(her)} 📚</h2>
      <p class="muted small">Scan the barcodes or search. When your list is ready, send it to her Shelfie.</p>
      <div class="row gap mt"><button class="btn grow" data-a="scan">${icon.scan}<span>Scan</span></button><button class="btn ghost grow" data-a="search">${icon.search}<span>Search</span></button></div>
      ${list.length ? `<p class="field mt"><span>${plural(list.length, 'book')} in your list</span></p>
        <div class="list mt-s">${list.map((b) => `<div class="qrow">${coverHTML(Object.assign({ id: b.key }, b))}<span class="grow"><b class="small">${esc(b.title)}</b><br><span class="tiny muted">${esc((b.authors || []).join(', '))}</span></span><button class="icon-btn clear" data-rm="${esc(b.key)}" aria-label="Take ${esc(b.title)} out">${icon.close}</button></div>`).join('')}</div>
        <p class="field mt"><span>Where should they go?</span></p>
        <div class="chips wrap mt-s" role="radiogroup">${WHERE.map(([k, l]) => `<button class="chip white ${where === k ? 'on' : ''}" data-w="${k}" role="radio" aria-checked="${where === k}">${l}</button>`).join('')}</div>
        <p class="tiny muted mt-s">${where === 'unsorted' ? 'She swipes each one: read it, or not yet.' : where === 'read' ? 'They get a tick, but don\'t count towards her year.' : 'They go straight on her shelf.'}</p>
        <button class="btn block mt" data-a="send" ${sending ? 'disabled' : ''}>${icon.heartFill}<span>${sending ? 'Sending…' : `Send ${plural(list.length, 'book')} to ${esc(her)}`}</span></button>` : '<p class="muted small center" style="padding:22px 0">Your list is empty. Scan the first book!</p>'}
      ${way ? `<p class="tiny muted center mt">⏳ ${plural(way, 'book')} on the way. They're added when she opens Shelfie.</p>` : sent ? `<p class="tiny muted center mt">✓ Last ones added to her Shelfie ${timeAgo(new Date(sent.seen_at).getTime())}</p>` : ''}`;
    hydratePhotos(s.body);
  };
  const off = onCloud(() => { if (!sending) draw(); });
  draw();
  s.body.addEventListener('click', async (e) => {
    const rm = e.target.closest('[data-rm]'), w = e.target.closest('[data-w]'), a = e.target.closest('[data-a]');
    if (rm) { basket = load().filter((b) => b.key !== rm.dataset.rm); save(); haptic('tap'); draw(); }
    if (w) { where = w.dataset.w; haptic('select'); draw(); }
    if (!a) return;
    haptic('tap');
    if (a.dataset.a === 'scan') { s.close(); scan(); }
    if (a.dataset.a === 'search') search({ done: (d, r) => { if (d) { toast(SAY[r]); draw(); } } });
    if (a.dataset.a === 'send' && !sending) {
      sending = true; draw();
      const n = load().length;
      try {
        await sendBooks(load().slice().reverse(), where, (gone) => { basket = load().filter((b) => !gone.includes(b)); save(); });
        haptic('success'); sound('done'); confetti(0.7); toast(`${plural(n, 'book')} sent to ${her} 💕`);
      } catch (err) { haptic('warn'); toast(err.message); }
      sending = false; draw();
    }
  });
}

// ================= her phone =================
const str = (x, n) => (typeof x === 'string' ? x.trim().slice(0, n) : '');
// One message from him: { s: where, b: [[isbn, title, author, barcode], …] }. Returns the books that were new.
export async function receive(text) {
  let m; try { m = JSON.parse(text); } catch (e) { return []; }
  const status = WHERE.some((w) => w[0] === m.s) ? m.s : 'unsorted';
  const out = [];
  for (const row of Array.isArray(m.b) ? m.b : []) {
    if (!Array.isArray(row)) continue;
    const isbn = /^97[89]\d{10}$/.test(row[0]) ? row[0] : '', title = str(row[1], 200), author = str(row[2], 100), bar = /^97[89]\d{10}$/.test(row[3]) ? row[3] : '';
    if (!isbn && !title) continue;
    const mine = () => (isbn && findByISBN(isbn)) || (bar && findByISBN(bar)) || books().find((b) => (!isbn || !b.isbn) && same(b.title, (b.authors || [])[0], title, author));
    const gotIt = (b) => { if (bar) rememberBarcode(b.id, bar); if (b.status === 'wishlist') { setStatus(b.id, status); out.push(b); } }; // it was on her wishlist, and now it's here
    if (mine()) { gotIt(mine()); continue; }
    let data = null, offline = false;
    if (isbn) { try { data = await lookupISBN(isbn); } catch (e) { offline = true; } }
    if (mine()) { gotIt(mine()); continue; } // she added it herself in the meantime
    const b = addBook(Object.assign({ title: title || 'Book ' + isbn, authors: author ? [author] : [], pendingLookup: offline }, data || {}, { isbn, status, readCount: status === 'read' ? 1 : 0, addedBy: 'him' }, bar ? { barcodes: [bar] } : {}));
    processCover(b.id);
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
