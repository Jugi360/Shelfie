// What's behind each number on the You page. Tap a book to open it, tap the pencil to fix it.
import { state, book as getBook, books, finishedInYear, pagesByDay, authorsOf, isRead, setFinishDate, setStatus, isCounted, setCounted, subscribe, dayKey, STATUSES, inMine } from './store.js';
import { openSheet, esc, icon, coverHTML, hydratePhotos, toast, plural, stars, fmtDate } from './ui.js';
import { rateSheet } from './sheets.js';
import { haptic } from './feel.js';
import { go } from './app.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const dayName = (k) => new Date(k + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

const row = (b, sub, edit = '') => `<div class="qrow"><button class="grow row gap" data-open="${esc(b.id)}" style="text-align:left">${coverHTML(b, { real: true })}<span class="grow"><b class="small">${esc(b.title)}</b><br><span class="tiny muted">${sub}</span></span></button>${edit ? `<button class="icon-btn clear" ${edit} aria-label="Edit ${esc(b.title)}">${icon.edit}</button>` : ''}</div>`;
const none = (t) => `<p class="muted small center" style="padding:20px 0">${t}</p>`;

// A list panel that redraws itself when something is edited on top of it.
function listSheet(label, draw, onTap) {
  const s = openSheet('', { label, onClose: () => off() });
  const paint = () => { const top = s.body.scrollTop; s.body.innerHTML = draw(); hydratePhotos(s.body); s.body.scrollTop = top; };
  const off = subscribe(paint);
  paint();
  s.body.addEventListener('click', (e) => {
    const o = e.target.closest('[data-open]');
    if (o) { s.close(); go('/book/' + o.dataset.open); return; }
    const f = e.target.closest('[data-fin]');
    if (f) { finishEdit(f.dataset.fin, Number(f.dataset.t) || null); return; }
    const l = e.target.closest('[data-to]');
    if (l) { s.close(); go(l.dataset.to, { anim: 'fade' }); return; }
    onTap && onTap(e, s);
  });
  return s;
}

const lastFin = (b) => (b.finishDates || [])[(b.finishDates || []).length - 1] || null;
const uncounted = () => books().filter((b) => isRead(b) && !(b.counted || []).length).sort((a, b) => a.title.localeCompare(b.title));

export function finished(year = new Date().getFullYear(), month = null) {
  listSheet('Finished books', () => {
    const list = finishedInYear(year).filter((f) => month === null || new Date(f.t).getMonth() === month).reverse();
    const more = month === null ? uncounted().length : 0;
    return `<h2 class="sheet-title">Finished in ${month === null ? year : MONTHS[month]}</h2><p class="muted small">${plural(list.length, 'book')}. A book counts when you add your pages as you read, then finish it.</p>
      <div class="list mt">${list.map(({ book: b, t }) => row(b, `Finished ${fmtDate(t)}${b.rating ? ' · ' + b.rating + ' ★' : ''}`, `data-fin="${esc(b.id)}" data-t="${t}"`)).join('') || none(`None yet. Your next one will show up here${inMine() ? '' : ' 💕'}`)}</div>
      ${more ? `<button class="btn soft block mt" data-undated>${plural(more, 'more book')} read, not counted</button>` : ''}`;
  }, (e) => { if (e.target.closest('[data-undated]')) noDate(); });
}
function noDate() {
  listSheet('Read, not counted', () => `<h2 class="sheet-title">Read, not counted</h2><p class="muted small">These are ticked off as read, but no pages were added while reading them, so they aren't in your yearly count. Really read one this year? Tap the pencil.</p>
    <div class="list mt">${uncounted().map((b) => { const t = lastFin(b); return row(b, t ? `Finished ${fmtDate(t)}` : esc(authorsOf(b)), `data-fin="${esc(b.id)}"${t ? ` data-t="${t}"` : ''}`); }).join('') || none('All sorted ✨')}</div>`);
}

function finishEdit(id, t) {
  const b = getBook(id); if (!b) return;
  haptic('tap');
  const many = (b.finishDates || []).length > 1;
  const s = openSheet(`<div class="row gap">${coverHTML(b, { real: true })}<div class="grow"><h2 class="sheet-title" style="margin:0">${esc(b.title)}</h2><span class="muted small">${esc(authorsOf(b))}</span></div></div>
    <form class="stack mt" data-f><label class="field"><span>When did you finish it?</span><input name="d" type="date" required max="${dayKey()}" value="${t ? dayKey(t) : ''}"></label>
      <div class="card row gap" style="padding:14px"><span class="grow"><b class="small">Count it towards my year</b><br><span class="tiny muted">${inMine() ? 'In your goal and months' : 'In your goal, months and gift book'}</span></span><button type="button" class="toggle ${t && isCounted(b, t) ? 'on' : ''}" data-count role="switch" aria-checked="${!!(t && isCounted(b, t))}" aria-label="Count it towards my year"></button></div>
      <button class="btn block" type="submit">Save</button></form>
    <div class="stack mt"><button class="btn ghost" data-a="rate">★ <span>${b.rating ? 'Change my rating' : 'Rate it'}</span></button>
      <button class="btn ghost" data-a="open">${icon.book}<span>Open the book</span></button>
      ${many && t ? '<button class="btn ghost" data-a="one">Remove just this time</button>' : ''}
      <button class="btn ghost" data-a="not" style="color:#C0394F">I haven't read this one</button></div>`, { label: 'Edit finished book' });
  s.body.querySelector('.cover').style.width = '50px';
  hydratePhotos(s.body);
  const count = s.body.querySelector('[data-count]');
  count.onclick = () => { count.setAttribute('aria-checked', count.classList.toggle('on')); haptic('select'); };
  s.body.querySelector('[data-f]').onsubmit = (e) => {
    e.preventDefault();
    const v = e.target.querySelector('input').value;
    if (!v || v > dayKey()) { toast('Pick a day that\'s already happened'); return; }
    s.close();
    let at = t;
    if (!t || v !== dayKey(t)) { at = new Date(v + 'T12:00:00').getTime(); setFinishDate(id, t, at); }
    setCounted(id, at, count.classList.contains('on'));
    haptic('success'); toast('Saved 💕');
  };
  s.body.addEventListener('click', (e) => {
    const a = e.target.closest('[data-a]'); if (!a) return;
    s.close();
    if (a.dataset.a === 'rate') rateSheet(id);
    if (a.dataset.a === 'one') { setFinishDate(id, t, null); toast('Removed'); }
    if (a.dataset.a === 'open') { import('./ui.js').then((m) => m.closeAllSheets()); go('/book/' + id); }
    if (a.dataset.a === 'not') { const { undo } = setStatus(id, 'unread'); toast('Moved to Not read yet', undo ? { action: 'Undo', onAction: undo, ms: 5000 } : {}); }
  });
}

const sumBy = (log) => { const m = new Map(); for (const e of log) if (e.pages > 0) m.set(e.bookId, (m.get(e.bookId) || 0) + e.pages); return [...m.entries()].sort((a, b) => b[1] - a[1]); };
const pageRows = (log) => {
  const all = sumBy(log); let gone = 0;
  const html = all.map(([id, n]) => { const b = getBook(id); if (!b) { gone += n; return ''; } return row(b, plural(n, 'page')); }).join('');
  return html + (gone ? `<p class="tiny muted center">+ ${plural(gone, 'page')} from books you've removed</p>` : '');
};
export function pages() {
  const y = String(new Date().getFullYear());
  listSheet('Pages read', () => `<h2 class="sheet-title">Pages read in ${y}</h2><p class="muted small">Which books they came from.</p><div class="list mt">${pageRows(state.log.filter((e) => e.d.startsWith(y))) || none('Update the page you\'re on and it adds up here.')}</div>`);
}
export function day(k) {
  listSheet('Reading day', () => `<h2 class="sheet-title">${esc(dayName(k))}</h2><p class="muted small">${plural(pagesByDay()[k] || 0, 'page')} read</p><div class="list mt">${pageRows(state.log.filter((e) => e.d === k))}</div>`);
}
export function days() {
  listSheet('Reading days', () => {
    const m = pagesByDay(); const ks = Object.keys(m).sort().reverse().slice(0, 60);
    return `<h2 class="sheet-title">Your reading days${inMine() ? '' : ' 🔥'}</h2><p class="muted small">Tap a day to see what you read.</p><div class="list mt">${ks.map((k) => `<button class="pick-row" data-day="${k}" style="padding:14px"><b class="small grow">${k === dayKey() ? 'Today' : esc(dayName(k))}</b><span class="small muted">${plural(m[k], 'page')}</span></button>`).join('') || none('Update the page you\'re on to start a streak.')}</div>`;
  }, (e) => { const d = e.target.closest('[data-day]'); if (d) { haptic('tap'); day(d.dataset.day); } });
}
export function rated() {
  listSheet('Ratings', () => {
    const list = books().filter((b) => b.rating).sort((a, b) => b.rating - a.rating || a.title.localeCompare(b.title));
    return `<h2 class="sheet-title">Your ratings</h2><p class="muted small">Best first. Tap the pencil to change one.</p><div class="list mt">${list.map((b) => row(b, stars(b.rating), `data-rate="${esc(b.id)}"`)).join('') || none('Rate a book and it shows up here.')}</div>`;
  }, (e) => { const r = e.target.closest('[data-rate]'); if (r) rateSheet(r.dataset.rate); });
}
export function author(name) {
  listSheet(name, () => {
    const list = books().filter((b) => isRead(b) && (b.authors || []).includes(name)).sort((a, b) => a.title.localeCompare(b.title));
    return `<h2 class="sheet-title">${esc(name)}</h2><p class="muted small">${plural(list.length, 'book')} read</p><div class="list mt">${list.map((b) => row(b, b.rating ? stars(b.rating) : 'Not rated yet')).join('')}</div>`;
  });
}
export function shelves() {
  listSheet('On your shelves', () => {
    const own = books().filter((b) => b.status !== 'wishlist');
    const parts = ['reading', 'read', 'want', 'unread', 'unsorted'].map((k) => [k, own.filter((b) => b.status === k).length]).filter((x) => x[1]);
    return `<h2 class="sheet-title">${plural(own.length, 'book')} on your shelves</h2><p class="muted small">Tap one to see the books.</p><div class="list mt">${parts.map(([k, n]) => `<button class="pick-row" data-to="/library?f=status:${k}" style="padding:14px"><b class="small grow">${esc(STATUSES[k].label)}</b><span class="small muted">${n}</span></button>`).join('') || none('Scan a book to get started.')}</div>`;
  });
}
