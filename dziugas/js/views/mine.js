// Dziugas's own shelf: Home, Books and Stats. Kept simple on purpose: books, pages, stats and notes.
// This app is separate from Austeja's. His books live in their own database on his phone.
import {
  state, commit, books, authorsOf, readingNow, upNext, finishedInYear, goalFor, setGoal, streak, pagesToday, pagesByDay, dayKey,
  reorder, hasStarted, sessionsOf, removeSession, isRead,
} from '../store.js';
import { esc, icon, coverHTML, bookTint, greeting, timeAgo, progressRing, makeSortable, plural, promptSheet, confirmSheet, openSheet, toast } from '../ui.js';
import { readTillSheet, noteComposer, searchSheet, queueSheet, bookPicker } from '../sheets.js';
import { openScanner } from '../scanner.js';
import { cloud } from '../cloud.js';
import { go, rerender } from '../app.js';
import * as Stats from '../stats-sheets.js';
import { noteHTML } from './notes.js';

const inline = (svg, style) => svg.replace('<svg', `<svg style="${style}"`);

// Austeja's Shelfie | My Shelfie — the same kind of switch as Books / LPS / Sonny Angels on her phone
export function shelfPills(cur) {
  const pill = (id, label, ic, to) => `<button class="space-pill ${cur === id ? 'on' : ''}" ${cur === id ? 'aria-current="page"' : `data-go="${to}" data-anim="space"`}><span class="sp-ico ${id}">${ic}</span><span>${esc(label)}</span></button>`;
  return `<div class="space-pills">${pill('his', 'My Shelfie', icon.book, '/home')}${pill('her', cloud.partnerName('owner'), icon.heartFill, '/partner')}</div>`;
}

// "Page 30 of 240", or just "Page 30"
const where = (b) => (hasStarted(b) ? `Page ${b.page}${b.pages ? ` of ${b.pages}` : ''}` : 'Not started yet');
const daily = () => state.settings.dailyPages || 10;

function readingCard(b, i) {
  const pct = b.pages ? Math.min(100, Math.round((b.page || 0) / b.pages * 100)) : 0;
  return `<div class="rcard ${i === 0 ? 'first' : ''}" data-sort-id="${b.id}" style="--tint:${esc(bookTint(b).bg)}">
    <button class="row gap grow" data-go="/book/${b.id}" style="text-align:left;min-width:0" aria-label="Open ${esc(b.title)}">${coverHTML(b)}
      <span class="info"><span class="t">${esc(b.title)}</span><span class="meta">${where(b)}${b.lastReadAt && hasStarted(b) ? ' · ' + timeAgo(b.lastReadAt) : ''}</span>
      ${b.pages ? `<span class="bar"><i style="width:${pct}%"></i></span>` : ''}</span></button>
    <button class="page-pill" data-act="log" data-id="${b.id}" aria-label="Log reading for ${esc(b.title)}">Log</button></div>`;
}

const addButtons = `<div class="quick2"><button class="btn" data-act="scan">${icon.scan}<span>Scan</span></button><button class="btn ghost" data-act="search">${icon.search}<span>Search</span></button></div>`;

export const Home = {
  tab: 'home',
  render() {
    const s = state.settings, y = new Date().getFullYear();
    const head = `<header class="top"><div><div class="hello">${greeting()}${s.name ? ', ' + esc(s.name) : ''}</div><h1>My Shelfie</h1></div>
      <button class="icon-btn accent" data-act="add" aria-label="Add a book">${icon.plus}</button></header>${shelfPills('his')}`;
    if (!books().length) {
      return `<div class="stagger">${head}<div class="card empty">
        <svg class="em-ill" viewBox="0 0 120 90" aria-hidden="true"><rect x="10" y="80" width="100" height="6" rx="3" fill="#16307F"/><rect x="22" y="28" width="18" height="52" rx="4" fill="#A9C0FF"/><rect x="43" y="18" width="18" height="62" rx="4" fill="#2F5BEA"/><rect x="64" y="34" width="15" height="46" rx="4" fill="#CDD8FB"/><rect x="84" y="24" width="16" height="56" rx="4" fill="#6F92F7" transform="rotate(12 84 80)"/></svg>
        <h3>Add your first book</h3><p class="muted small">Scan the barcode on the back, or search for it by title.</p><div style="width:100%">${addButtons}</div></div></div>`;
    }
    const reading = readingNow(), next = upNext().slice(0, 5), today = pagesToday(), st = streak();
    const done = finishedInYear(y).length, goal = goalFor(y), left = Math.max(0, daily() - today);
    const pagesYear = state.log.filter((e) => e.d.startsWith(String(y))).reduce((a, e) => a + e.pages, 0);
    const last = Object.values(state.notes).sort((a, b) => b.createdAt - a.createdAt)[0];
    return `<div class="stagger">${head}
      <section class="daycard">${progressRing(today / daily(), 92, 9, `<span class="big">${today}</span><span style="font-size:11px;font-weight:500;opacity:.85">of ${daily()}</span>`)}
        <div class="grow stack" style="gap:3px"><b style="font-size:17px">${left ? 'Pages today' : 'Done for today'}</b><span class="sub">${left ? `${plural(left, 'page')} to go` : today > daily() ? `${today - daily()} over your target` : 'Target hit'}${st > 1 ? ` · ${st}-day streak` : ''}</span>
        <button class="btn" data-act="today">I've been reading</button></div></section>

      <section class="section"><div class="section-head"><h2>Reading now</h2>${reading.length > 1 ? '<span class="tiny muted">Hold &amp; drag to reorder</span>' : ''}</div>
        ${reading.length ? `<div class="reading-list" data-reading>${reading.map(readingCard).join('')}</div>` : '<div class="card small muted">Nothing on the go. Open a book and tap Start reading.</div>'}</section>

      ${next.length ? `<section class="section"><div class="section-head"><h2>Up next</h2>${next.length > 1 ? '<button class="link" data-act="queue">Edit order</button>' : ''}</div>
        <div class="next-row">${next.map((b) => `<button class="nx pressable" data-go="/book/${b.id}">${coverHTML(b)}<span class="tt">${esc(b.title)}</span></button>`).join('')}</div></section>` : ''}

      <section class="section"><div class="section-head"><h2>${y} so far</h2><button class="link" data-go="/you" data-anim="fade">All stats</button></div>
        <div class="stat-grid"><button class="stat pressable" data-go="/you" data-anim="fade"><b>${pagesYear.toLocaleString()}</b><span>pages read</span></button>
        <button class="stat pressable" data-go="/you" data-anim="fade"><b>${done}<small style="font-size:16px;font-weight:600"> / ${goal}</small></b><span>books finished</span></button></div></section>

      <section class="section"><div class="section-head"><h2>Latest note</h2><button class="link" data-act="write">+ Write one</button></div>
        ${last ? noteHTML(last) : '<div class="card small muted">Write down the ideas worth keeping. They all collect in Notes.</div>'}</section>
    </div>`;
  },
  mount(ctx) {
    const list = ctx.el.querySelector('[data-reading]');
    if (list) makeSortable(list, { onDone: (ids) => reorder('reading', ids) });
  },
  actions: {
    add: () => addSheet(), scan: () => openScanner({ mode: 'add' }), search: () => searchSheet(),
    log: (el) => readTillSheet(el.dataset.id),
    today: () => {
      const r = readingNow();
      if (r.length === 1) readTillSheet(r[0].id); // one book on the go: straight to the page number
      else bookPicker({ title: 'Which book?', filter: r.length ? (b) => b.status === 'reading' : (b) => b.status !== 'read', onPick: (id) => readTillSheet(id) });
    },
    queue: () => queueSheet('want'),
    write: () => noteComposer({ bookId: readingNow().length === 1 ? readingNow()[0].id : undefined }),
    note: (el) => { const n = state.notes[el.dataset.id]; if (n) noteComposer({ note: n }); },
  },
};

function addSheet() {
  const s = openSheet(`<h2 class="sheet-title">Add a book</h2>${addButtons}`, { label: 'Add a book' });
  s.body.addEventListener('click', (e) => { const a = e.target.closest('[data-act]'); if (!a) return; s.close(); if (a.dataset.act === 'scan') openScanner({ mode: 'add' }); else searchSheet(); });
}

// ================= Books =================
const FILTERS = [['all', 'All'], ['reading', 'Reading'], ['want', 'Want to read'], ['unread', 'Not read yet'], ['read', 'Read'], ['fav', 'Favourites']];
const SORTS = { recent: ['Recently added', (a, b) => b.addedAt - a.addedAt], title: ['Title', (a, b) => a.title.localeCompare(b.title)], author: ['Author', (a, b) => authorsOf(a).localeCompare(authorsOf(b))], rating: ['Rating', (a, b) => (b.rating || 0) - (a.rating || 0)] };
let filter = 'all', sort = 'recent', q = '';
const inFilter = (b, f) => f === 'all' || (f === 'fav' ? (b.tags || []).includes('fav') : f === 'unread' ? ['unread', 'unsorted', 'wishlist'].includes(b.status) : b.status === f);
const shown = () => books().filter((b) => inFilter(b, filter) && (!q || (b.title + ' ' + authorsOf(b)).toLowerCase().includes(q.toLowerCase()))).sort(SORTS[sort][1]);
const grid = (list) => list.map((b) => `<button class="gbook pressable" data-go="/book/${b.id}">${(b.tags || []).includes('fav') ? '<span class="badge">★</span>' : ''}${coverHTML(b)}${b.status === 'reading' && b.pages ? `<span class="gbar"><i style="width:${Math.round((b.page || 0) / b.pages * 100)}%"></i></span>` : ''}<span class="gt">${esc(b.title)}</span><span class="ga">${esc(authorsOf(b))}</span></button>`).join('') || `<p class="muted small" style="grid-column:1/-1;text-align:center;padding:24px 0">${books().length ? 'Nothing here.' : 'No books yet.'}</p>`;

export const Books = {
  tab: 'library',
  render(ctx) {
    if (ctx.query.f) { const f = ctx.query.f.replace(/^\w+:/, ''); filter = FILTERS.some((x) => x[0] === f) ? f : f === 'unsorted' ? 'unread' : 'all'; ctx.query.f = null; }
    const list = shown();
    return `<header class="top"><div><div class="hello">${plural(books().length, 'book')}</div><h1>Books</h1></div><button class="icon-btn accent" data-act="add" aria-label="Add a book">${icon.plus}</button></header>
      ${books().length > 5 ? `<div class="search">${icon.search}<input type="search" placeholder="Title or author" value="${esc(q)}" data-q aria-label="Search your books"></div>` : ''}
      <div class="chips mt" role="tablist">${FILTERS.map(([k, l]) => `<button class="chip ${filter === k ? 'on' : 'white'}" data-act="filter" data-f="${k}" role="tab" aria-selected="${filter === k}">${l} <span class="count">${books().filter((b) => inFilter(b, k)).length}</span></button>`).join('')}</div>
      <div class="row between mt"><span class="small muted" data-count>${plural(list.length, 'book')}</span>${books().length > 1 ? `<button class="link" data-act="sort">${SORTS[sort][0]} ▾</button>` : ''}</div>
      <div class="grid mt-s" data-grid>${grid(list)}</div>${books().length ? '' : addButtons}`;
  },
  mount(ctx) {
    const i = ctx.el.querySelector('[data-q]');
    if (i && !i._b) { i._b = 1; i.addEventListener('input', () => { q = i.value; const l = shown(); ctx.el.querySelector('[data-grid]').innerHTML = grid(l); ctx.el.querySelector('[data-count]').textContent = plural(l.length, 'book'); import('../ui.js').then((m) => m.hydratePhotos(ctx.el)); }); }
    else if (!i) q = '';
  },
  actions: {
    add: () => addSheet(), scan: () => openScanner({ mode: 'add' }), search: () => searchSheet(),
    filter: (el) => { filter = el.dataset.f; rerender(); },
    sort: () => { const k = Object.keys(SORTS); sort = k[(k.indexOf(sort) + 1) % k.length]; rerender(); },
  },
};

// ================= Stats =================
function longestStreak() {
  const days = Object.keys(pagesByDay()).sort();
  let best = 0, run = 0, prev = null;
  for (const d of days) {
    const t = new Date(d + 'T12:00:00').getTime();
    run = prev && Math.round((t - prev) / 86400000) === 1 ? run + 1 : 1;
    best = Math.max(best, run); prev = t;
  }
  return best;
}

function heatmap() {
  const m = pagesByDay();
  const end = new Date(); end.setHours(12);
  const start = new Date(end); start.setDate(start.getDate() - 7 * 22 - end.getDay());
  const cells = [];
  for (let d = new Date(end); d >= start; d.setDate(d.getDate() - 1)) {
    const k = dayKey(d); const p = m[k] || 0;
    const l = p === 0 ? '' : p < 15 ? 'l1' : p < 35 ? 'l2' : p < 70 ? 'l3' : 'l4';
    cells.push(`<i class="${l} ${k === dayKey() ? 'today' : ''}" title="${k}: ${p} pages" ${p ? `data-act="day" data-d="${k}"` : ''}></i>`);
  }
  // rows are days of week; we render newest-first in a right-to-left grid so today sits at the right edge
  const pad = 6 - end.getDay();
  return '<i style="visibility:hidden"></i>'.repeat(pad) + cells.join('');
}

function monthBars(year) {
  const counts = new Array(12).fill(0);
  for (const f of finishedInYear(year)) counts[new Date(f.t).getMonth()]++;
  const max = Math.max(1, ...counts);
  const now = new Date();
  const names = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
  return counts.map((c, i) => `<div ${c ? `data-act="month" data-m="${i}" role="button" aria-label="${c} finished"` : ''} class="b ${year === now.getFullYear() && i === now.getMonth() ? 'now' : ''}"><em>${c || ''}</em><i style="height:${Math.max(4, c / max * 100)}%;animation-delay:${i * 40}ms"></i><span>${names[i]}</span></div>`).join('');
}

function topAuthors() {
  const m = {};
  for (const b of books()) if (isRead(b)) for (const a of b.authors || []) m[a] = (m[a] || 0) + 1;
  const top = Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const max = top.length ? top[0][1] : 1;
  return top.map(([a, n]) => `<button class="tl" data-act="author" data-a="${esc(a)}"><span style="width:44%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(a)}</span><span class="grow"><i style="width:${n / max * 100}%"></i></span><b class="small">${n}</b></button>`).join('') || '<p class="small muted">Finish a few books to see your favourite authors.</p>';
}

const sum = (a) => a.reduce((x, e) => x + e, 0);
function weekBars() {
  const m = pagesByDay(), out = [];
  for (let i = 6; i >= 0; i--) { const d = new Date(); d.setHours(12); d.setDate(d.getDate() - i); out.push({ k: dayKey(d), n: m[dayKey(d)] || 0, l: i ? d.toLocaleDateString(undefined, { weekday: 'short' }) : 'Today' }); }
  const max = Math.max(daily(), ...out.map((x) => x.n));
  return { total: sum(out.map((x) => x.n)), html: out.map((x, i) => `<div class="b ${i === 6 ? 'now' : ''}" ${x.n ? `data-act="day" data-d="${x.k}" role="button" aria-label="${x.n} pages"` : ''}><em>${x.n || ''}</em><i style="height:${Math.max(4, x.n / max * 100)}%;animation-delay:${i * 40}ms"></i><span>${x.l}</span></div>`).join('') };
}
function monthPages(y) {
  const c = new Array(12).fill(0); for (const e of state.log) if (e.pages > 0 && e.d.startsWith(y + '-')) c[Number(e.d.slice(5, 7)) - 1] += e.pages;
  const max = Math.max(1, ...c), now = new Date().getMonth();
  return c.map((n, i) => `<div class="b ${i === now ? 'now' : ''}"><em>${n || ''}</em><i style="height:${Math.max(4, n / max * 100)}%;animation-delay:${i * 40}ms"></i><span>${'JFMAMJJASOND'[i]}</span></div>`).join('');
}
// At the speed of the last two weeks, when does he finish the book he's on?
function forecast() {
  const b = readingNow()[0]; if (!b || !b.pages || !hasStarted(b)) return '';
  const from = Date.now() - 14 * 86400e3, log = state.log.filter((e) => e.bookId === b.id && e.pages > 0 && e.t > from); if (!log.length) return '';
  const days = Math.max(1, Math.round((new Date(dayKey() + 'T12:00') - new Date(log.reduce((a, e) => (e.d < a ? e.d : a), log[0].d) + 'T12:00')) / 86400e3) + 1);
  const pace = sum(log.map((e) => e.pages)) / days, left = b.pages - b.page; if (left <= 0) return '';
  const n = Math.max(1, Math.ceil(left / pace));
  return `<button class="card row gap pressable mt" data-go="/book/${b.id}" style="width:100%;text-align:left"><span style="width:40px;flex-shrink:0">${coverHTML(b)}</span><span class="grow"><b class="small">${esc(b.title)}</b><br><span class="small muted">${left} pages left. At about ${Math.round(pace) || 1} a day, that's ${n === 1 ? '1 more day' : n < 90 ? `${n} more days` : 'a good few months'}.</span></span></button>`;
}
const backupLabel = () => (!cloud.signedIn ? 'Sign in to turn on' : { ok: 'On ✓', setup: 'Not on yet', error: 'Will try again', empty: 'Starts with your first book', off: 'Checking…' }[cloud.mineBackup.state]);

export const StatsPage = {
  tab: 'you',
  render() {
    const s = state.settings, y = new Date().getFullYear(), dec = new Date().getMonth() === 11;
    const fin = finishedInYear(y), goal = goalFor(y), days = pagesByDay();
    const yr = Object.entries(days).filter(([d]) => d.startsWith(String(y))), pagesYear = sum(yr.map((x) => x[1]));
    const rated = books().filter((b) => b.rating), avg = rated.length ? (sum(rated.map((b) => b.rating)) / rated.length).toFixed(1) : '–';
    const wk = weekBars(), need = Math.max(0, goal - fin.length), best = Math.max(0, ...yr.map((x) => x[1]));
    return `<div class="stagger">
      <header class="top"><div><div class="hello">${s.name ? esc(s.name) + '’s reading' : 'Your reading'}</div><h1>Stats</h1></div></header>
      <div class="card row gap" style="padding:18px"><button data-act="show" data-w="finished" class="pressable" aria-label="Books finished this year">${progressRing(goal ? fin.length / goal : 0, 100, 10, `<span class="serif" style="font-size:28px">${fin.length}</span><span class="tiny muted" style="font-weight:500">of ${goal}</span>`)}</button>
        <div class="grow stack" style="gap:4px"><b>${y} goal</b><span class="small muted">${need ? `${plural(need, 'book')} to go` : 'Goal reached'}</span>${dec ? `<span class="small">${y + 1}: ${plural(goalFor(y + 1), 'book')}</span>` : ''}<button class="link" data-act="goal" data-y="${dec ? y + 1 : y}" style="text-align:left">Change ${dec ? y + 1 : ''} goal</button></div></div>

      <section class="section"><div class="stat-grid">
        <button class="stat pressable" data-act="show" data-w="pages"><b>${pagesYear.toLocaleString()}</b><span>pages in ${y}</span></button>
        <button class="stat pressable" data-act="show" data-w="days"><b>${streak()}</b><span>day streak · best ${longestStreak()}</span></button>
        <button class="stat pressable" data-act="show" data-w="days"><b>${yr.length ? Math.round(pagesYear / yr.length) : 0}</b><span>pages per reading day</span></button>
        <button class="stat pressable" data-act="show" data-w="days"><b>${best}</b><span>most in one day</span></button>
        <button class="stat pressable" data-act="show" data-w="rated"><b>${avg}<small style="font-size:16px"> ★</small></b><span>average rating</span></button>
        <button class="stat pressable" data-go="/notes" data-anim="fade"><b>${Object.keys(state.notes).length}</b><span>notes &amp; quotes</span></button></div></section>

      <section class="section"><div class="section-head"><h2>Last 7 days</h2><span class="tiny muted">${plural(wk.total, 'page')}</span></div><div class="card"><div class="bars wk">${wk.html}</div></div>${forecast()}</section>
      <section class="section"><div class="section-head"><h2>Reading calendar</h2><span class="tiny muted">tap a day</span></div><div class="card"><div class="heat" aria-label="Reading calendar">${heatmap()}</div>
        <div class="row gap tiny muted mt-s" style="justify-content:flex-end">Less <span class="heat" style="direction:ltr;grid-template-rows:1fr;display:flex;gap:3px"><i></i><i class="l1"></i><i class="l2"></i><i class="l3"></i><i class="l4"></i></span> More</div></div></section>
      <section class="section"><div class="section-head"><h2>Pages per month</h2><span class="tiny muted">${y}</span></div><div class="card"><div class="bars">${monthPages(y)}</div></div></section>
      <section class="section"><div class="section-head"><h2>Books per month</h2><span class="tiny muted">${y}</span></div><div class="card"><div class="bars">${monthBars(y)}</div></div></section>
      <section class="section"><div class="section-head"><h2>Top authors</h2></div><div class="card toplist">${topAuthors()}</div></section>
      <button class="btn soft block mt" data-act="recap">${icon.sparkle}<span>My ${y} in books</span></button>

      <section class="section"><div class="section-head"><h2>Settings</h2></div><div class="menu-list">
        <button class="menu-item" data-act="daily"><span class="mi">${icon.book}</span>Daily target<span class="mr">${plural(daily(), 'page')}</span></button>
        <button class="menu-item" data-act="goal" data-y="${y}"><span class="mi">${icon.chart}</span>${y} goal<span class="mr">${plural(goal, 'book')}</span></button>
        <button class="menu-item" data-act="name"><span class="mi">${icon.you}</span>Your name<span class="mr">${esc(s.name || 'Add')}</span></button>
        <button class="menu-item" data-act="online"><span class="mi">${icon.layers}</span>Online backup<span class="mr" data-backup>${backupLabel()}</span></button>
        <button class="menu-item" data-act="backup"><span class="mi">${icon.share}</span>Save a copy to a file</button>
        <button class="menu-item" data-act="restore"><span class="mi">${icon.undo}</span>Restore from a file</button>
        <div class="menu-item"><span class="mi">♪</span><span class="grow">Sounds</span><button class="toggle ${s.sounds ? 'on' : ''}" data-act="sounds" role="switch" aria-checked="${!!s.sounds}" aria-label="Sounds"></button></div>
      </div></section></div>`;
  },
  actions: {
    show: (el) => Stats[el.dataset.w](), month: (el) => Stats.finished(new Date().getFullYear(), Number(el.dataset.m)), day: (el) => Stats.day(el.dataset.d), author: (el) => Stats.author(el.dataset.a),
    goal: async (el) => { const y = Number(el.dataset.y); const n = parseInt(await promptSheet({ title: `Books to finish in ${y}`, value: String(goalFor(y)), type: 'number', label: `${y} goal`, yes: 'Save' }), 10); if (n > 0 && n < 1000) { setGoal(y, n); toast('Goal saved'); } },
    daily: async () => { const n = parseInt(await promptSheet({ title: 'Pages a day', value: String(daily()), type: 'number', label: 'Daily target', yes: 'Save' }), 10); if (n > 0 && n < 1000) { state.settings.dailyPages = n; commit(); toast('Target saved'); } },
    name: async () => { const v = await promptSheet({ title: 'Your name', value: state.settings.name, yes: 'Save' }); if (v !== null) { state.settings.name = v; commit(); } },
    sounds: () => { state.settings.sounds = !state.settings.sounds; commit(); },
    recap: () => import('../recap.js').then((m) => m.recapSheet()),
    backup: () => import('../backup.js').then((m) => m.downloadBackup()),
    restore: () => import('../backup.js').then((m) => m.restoreBackup()),
    online: () => onlineSheet(),
  },
};

async function onlineSheet() {
  if (!cloud.signedIn) { const { signInSheet } = await import('../cloud-ui.js'); signInSheet({ intro: 'Use your own email. We\'ll send a code.' }); return; }
  const st = cloud.mineBackup;
  openSheet(`<h2 class="sheet-title">Online backup</h2><p class="muted">${st.state === 'ok' ? `Your books, pages and notes are saved online${st.at ? ' (' + timeAgo(st.at) + ')' : ''}. Only you can see them. Photos stay on this phone.` : st.state === 'error' ? 'The last try didn\'t work. It tries again next time you change something.' : st.state === 'setup' ? 'Not switched on yet. Your books are safe on this phone, and you can save a copy to a file any time. To turn it on, ask Claude in your chat.' : 'It starts by itself once you add a book.'}</p>`, { label: 'Online backup' });
}

// ================= the reading log on a book's page =================
export function sessionsHTML(b) {
  const l = sessionsOf(b.id); if (!l.length) return '';
  return `<section class="section"><div class="section-head"><h2>Reading log</h2><span class="tiny muted">${plural(sum(l.map((e) => e.pages)), 'page')}</span></div><div class="card rlog">${l.slice(0, 30).map((e) => `<div class="rl"><span>${esc(e.d === dayKey() ? 'Today' : new Date(e.d + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }))}</span><span class="muted">${e.to != null ? `page ${e.from} to ${e.to}` : 'to the end'}</span><b>+${e.pages}</b>${e.fin ? '' : `<button class="icon-btn clear" data-act="unlog" data-t="${e.t}" aria-label="Remove this entry" style="width:32px;height:32px;color:var(--muted-2)">${icon.close.replace('<svg', '<svg style="width:16px;height:16px"')}</button>`}</div>`).join('')}</div></section>`;
}
export async function unlog(id, t) {
  if (await confirmSheet({ title: 'Remove this entry?', text: 'Its pages come off your stats too.', yes: 'Remove', danger: true })) { removeSession(id, t); toast('Removed'); }
}
