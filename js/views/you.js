import { state, commit, books, finishedInYear, pagesByDay, streak, dayKey, authorsOf, byStatus, wipeEverything, rewardReady, isRead, goalFor, setGoal } from '../store.js';
import { esc, icon, progressRing, promptSheet, confirmSheet, toast, plural, openSheet } from '../ui.js';
import { haptic, showLove, confetti } from '../feel.js';
import { rewardSheet } from '../sheets.js';
import * as Stats from '../stats-sheets.js';
import { go } from '../app.js';
import { cloudCardHTML, cloudActions } from '../cloud-ui.js';

import { picState, saveAllPictures, onPics } from '../figs-data.js';

export const tab = 'you';
const picLabel = () => (picState.running ? `Saving… ${picState.total ? Math.round(picState.done / picState.total * 100) : 0}%` : picState.ok ? 'On this phone ✓' : 'Save now');
onPics(() => document.querySelectorAll('[data-picstate]').forEach((el) => { el.textContent = picLabel(); }));
let heartTaps = 0, heartTimer = 0;
const filmSeen = () => { try { return localStorage.getItem('shelfie-intro') === 'done'; } catch (e) { return false; } };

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

const toggle = (key, on) => `<button class="toggle ${on ? 'on' : ''}" data-act="toggle" data-k="${key}" role="switch" aria-checked="${on}" aria-label="${key}"></button>`;

export function render() {
  const s = state.settings;
  const y = new Date().getFullYear();
  const fin = finishedInYear(y);
  const pagesYear = state.log.filter((e) => e.d.startsWith(String(y))).reduce((a, e) => a + e.pages, 0);
  const rated = books().filter((b) => b.rating);
  const avg = rated.length ? (rated.reduce((a, b) => a + b.rating, 0) / rated.length).toFixed(1) : '—';
  const monthsLeft = 12 - new Date().getMonth();
  const goal = goalFor(y), next = new Date().getMonth() === 11;
  const need = Math.max(0, goal - fin.length);
  const pace = need === 0 ? 'Goal smashed — anything now is a bonus 🏆' : (monthsLeft === 1 ? `${need} more this month to hit it — go go go 💪` : `About ${Math.ceil(need / monthsLeft * 10) / 10} a month to get there`);
  return `<div class="stagger">
    <header class="top"><div><div class="hello">${s.name ? esc(s.name) + '’s reading life' : 'Your reading life'}</div><h1>You</h1></div>
      <button class="icon-btn" data-act="name" aria-label="Your name">${icon.edit}</button></header>

    <div class="card row gap" style="padding:20px">
      <button data-act="show" data-w="finished" class="pressable" aria-label="Books finished this year">${progressRing(goal ? fin.length / goal : 0, 104, 11, `<span class="serif" style="font-size:28px">${fin.length}</span><span class="tiny muted" style="font-weight:500">of ${goal}</span>`)}</button>
      <div class="grow stack" style="gap:6px"><b>${y} reading goal</b><span class="small muted">${pace}</span>${next ? `<span class="small" data-next-goal>✨ ${y + 1}: ${goalFor(y + 1)} books</span>` : ''}<button class="link" data-act="goal" style="text-align:left">Change goal</button></div>
    </div>

    <button class="reward pressable mt ${rewardReady() ? 'ready' : ''}" data-act="reward" style="width:100%;text-align:left">${icon.gift.replace('<svg', '<svg style="width:30px;height:30px;color:var(--accent);flex-shrink:0"')}
      <span class="grow"><b class="small">Read ${s.rewardEvery}, get a book from ${esc(s.rewardFrom)}</b><br><span class="tiny muted">${s.rewardProgress || 0} of ${s.rewardEvery} so far · ${plural(s.rewardsEarned || 0, 'book')} earned</span></span>
      <span class="link">Edit</span></button>

    <section class="section">${cloudCardHTML()}</section>

    <section class="section"><div class="stat-grid">
      <button class="stat pressable" data-act="show" data-w="finished"><b>${fin.length}</b><span>books finished in ${y}</span></button>
      <button class="stat pressable" data-act="show" data-w="pages"><b>${pagesYear.toLocaleString()}</b><span>pages read in ${y}</span></button>
      <button class="stat pressable" data-act="show" data-w="days"><b>${streak()}<small style="font-size:16px"> 🔥</small></b><span>day streak · best ${longestStreak()}</span></button>
      <button class="stat pressable" data-act="show" data-w="rated"><b>${avg}<small style="font-size:16px"> ★</small></b><span>average rating</span></button>
      <button class="stat pressable" data-act="show" data-w="shelves"><b>${books().filter((b) => b.status !== 'wishlist').length}</b><span>books on your shelves</span></button>
      <button class="stat pressable" data-go="/notes"><b>${Object.keys(state.notes).length}</b><span>notes &amp; quotes saved</span></button>
    </div></section>

    <section class="section"><div class="section-head"><h2>Reading calendar</h2><span class="tiny muted">tap a day to see it</span></div>
      <div class="card"><div class="heat" aria-label="Reading calendar">${heatmap()}</div>
      <div class="row gap tiny muted mt-s" style="justify-content:flex-end">Less <span class="heat" style="direction:ltr;grid-template-rows:1fr;display:flex;gap:3px"><i></i><i class="l1"></i><i class="l2"></i><i class="l3"></i><i class="l4"></i></span> More</div></div></section>

    <section class="section"><div class="section-head"><h2>Books per month</h2><span class="tiny muted">${y}</span></div>
      <div class="card"><div class="bars">${monthBars(y)}</div></div></section>

    <section class="section"><div class="section-head"><h2>Favourite authors</h2></div><div class="card toplist">${topAuthors()}</div></section>

    <button class="btn lilac block mt" data-act="recap">${icon.sparkle}<span>My ${y} in books</span></button>

    <section class="section"><div class="section-head"><h2>Settings</h2></div>
      <div class="menu-list">
        <button class="menu-item" data-act="name"><span class="mi">${icon.you}</span>Your name<span class="mr">${esc(s.name || 'Add')}</span></button>
        <button class="menu-item" data-act="goal"><span class="mi">${icon.chart}</span>${y} goal<span class="mr">${goal} books</span></button>${next ? `
        <button class="menu-item" data-act="goal" data-y="${y + 1}"><span class="mi">${icon.chart}</span>${y + 1} goal<span class="mr">${goalFor(y + 1)} books</span></button>` : ''}
        <button class="menu-item" data-act="reward"><span class="mi">${icon.gift}</span>Book reward<span class="mr">every ${s.rewardEvery}</span></button>
        <button class="menu-item" data-go="/help" style="width:100%;text-align:left"><span class="mi">💡</span><span class="grow">Help &amp; how-tos</span><span class="mr">Watch how</span></button>
        ${filmSeen() ? `<button class="menu-item" data-go="/intro?preview=1" data-anim="space" style="width:100%;text-align:left"><span class="mi">💗</span><span class="grow">Our anniversary film</span><span class="mr">Watch again</span></button>` : ''}
        <button class="menu-item" data-go="/figs/lps" data-anim="space" style="width:100%;text-align:left"><span class="mi"><img src="./icons/lps.png" alt="" style="width:26px;height:26px;object-fit:contain"></span><span class="grow">My LPS</span><span class="mr">${Object.keys(((state.figs || {}).lps || {}).own || {}).length} pets</span></button>
        <button class="menu-item" data-go="/figs/sa" data-anim="space" style="width:100%;text-align:left"><span class="mi"><img src="./icons/sa.png" alt="" style="width:26px;height:26px;object-fit:contain"></span><span class="grow">My Sonny Angels</span><span class="mr">${Object.keys(((state.figs || {}).sa || {}).own || {}).length} angels</span></button>
        <button class="menu-item" data-act="pics" style="width:100%;text-align:left"><span class="mi">🖼️</span><span class="grow">LPS &amp; Sonny Angel pictures</span><span class="mr" data-picstate>${picLabel()}</span></button>
        <div class="menu-item"><span class="mi">${icon.heart}</span><span class="grow">Little love notes</span>${toggle('loveNotes', s.loveNotes)}</div>
        <div class="menu-item"><span class="mi">♪</span><span class="grow">Sounds</span>${toggle('sounds', s.sounds)}</div>
        <button class="menu-item" data-go="/library?seg=places" data-anim="fade"><span class="mi">${icon.pin}</span>Rooms &amp; shelves<span class="mr">${Object.keys(state.shelves).length}</span></button>
        <button class="menu-item" data-go="/library?seg=collections" data-anim="fade"><span class="mi">${icon.layers}</span>Series<span class="mr">${Object.keys(state.collections).length}</span></button>
        <button class="menu-item" data-act="install"><span class="mi">${icon.share}</span>Add Shelfie to Home Screen</button>
        <button class="menu-item" data-act="backup"><span class="mi">${icon.books}</span>Save a backup copy</button>
        <button class="menu-item" data-act="restore"><span class="mi">${icon.undo}</span>Restore from a backup</button>
        ${s.sample ? `<button class="menu-item" data-act="clearsample"><span class="mi">${icon.trash}</span>Remove sample books</button>` : `<button class="menu-item" data-act="sample"><span class="mi">${icon.dice}</span>Try with sample books</button>`}
        <button class="menu-item" data-act="wipe" style="color:#C0394F"><span class="mi" style="background:#FBE0E4;color:#C0394F">${icon.trash}</span>Start over</button>
      </div></section>
    <p class="made">Shelfie · made with <button data-act="heart" aria-label="Love">${icon.heartFill}</button> by Dziugas</p>
  </div>`;
}

export const actions = {
  ...cloudActions,
  show: (el) => { haptic('tap'); Stats[el.dataset.w](); },
  month: (el) => { haptic('tap'); Stats.finished(new Date().getFullYear(), Number(el.dataset.m)); },
  day: (el) => { haptic('tap'); Stats.day(el.dataset.d); },
  author: (el) => { haptic('tap'); Stats.author(el.dataset.a); },
  name: async () => { const v = await promptSheet({ title: 'What should Shelfie call you?', value: state.settings.name, label: 'Your name', yes: 'Save' }); if (v !== null) { state.settings.name = v; commit(); } },
  goal: async (el) => { const y = Number(el.dataset.y) || new Date().getFullYear(); const v = await promptSheet({ title: `Books to read in ${y}`, value: String(goalFor(y)), type: 'number', label: `${y} goal`, yes: 'Set goal' }); const n = parseInt(v, 10); if (n > 0 && n < 1000) { setGoal(y, n); toast('Goal set — you\'ve got this ✨'); } },
  reward: () => {
    if (rewardReady()) { rewardSheet(); return; }
    const s = state.settings;
    const sh = openSheet(`<h2 class="sheet-title">The book deal 🎁</h2><p class="muted small">Every time she finishes this many books, a gift book is earned.</p>
      <form class="stack mt" data-f><label class="field"><span>Books to read</span><input name="n" type="number" inputmode="numeric" min="1" max="50" value="${s.rewardEvery}"></label>
      <label class="field"><span>Who buys the book?</span><input name="from" value="${esc(s.rewardFrom)}" autocomplete="off"></label>
      <label class="field"><span>Progress so far</span><input name="p" type="number" inputmode="numeric" min="0" value="${s.rewardProgress || 0}"></label>
      <button class="btn" type="submit">Save</button></form>`, { label: 'Book reward' });
    sh.body.querySelector('[data-f]').onsubmit = (e) => { e.preventDefault(); const fd = new FormData(e.target); s.rewardEvery = Math.max(1, Math.min(50, parseInt(fd.get('n'), 10) || 3)); s.rewardFrom = String(fd.get('from')).trim() || 'Dziugas'; s.rewardProgress = Math.max(0, parseInt(fd.get('p'), 10) || 0); commit(); sh.close(); };
  },
  toggle: (el) => { const k = el.dataset.k; state.settings[k] = !state.settings[k]; commit(); if (k === 'loveNotes' && state.settings.loveNotes) showLove('Yay, love notes are back 💕'); },
  heart: (el) => {
    heartTaps++; clearTimeout(heartTimer); heartTimer = setTimeout(() => { heartTaps = 0; }, 1500);
    el.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.5)' }, { transform: 'scale(1)' }], { duration: 300 });
    if (heartTaps >= 5) { heartTaps = 0; go('/love'); } else if (heartTaps === 1) showLove(null, { x: el.getBoundingClientRect().left, y: el.getBoundingClientRect().top });
  },
  pics: async () => {
    if (picState.ok) { toast('Every picture is already saved on this phone ✨'); return; }
    toast('Saving the pictures on this phone — best on Wi-Fi');
    const ok = await saveAllPictures();
    toast(ok ? 'All pictures saved — they\'ll open instantly now ✨' : 'Some pictures didn\'t save — try again on Wi-Fi');
  },
  recap: () => import('../recap.js').then((m) => m.recapSheet()),
  install: () => import('./welcome.js').then((m) => m.installHelp()),
  backup: () => import('../backup.js').then((m) => m.downloadBackup()),
  restore: () => import('../backup.js').then((m) => m.restoreBackup()),
  sample: () => import('../sample.js').then((m) => m.loadSample()),
  clearsample: () => import('../sample.js').then((m) => m.clearSample()),
  wipe: async () => {
    const ok = await confirmSheet({ title: 'Start over?', text: 'This deletes every book, note and photo in Shelfie on this phone. Save a backup first if you might want it back.', yes: 'Delete everything', danger: true });
    if (!ok) return;
    const ok2 = await confirmSheet({ title: 'Really sure?', text: 'There\'s no undo.', yes: 'Yes, start over', danger: true });
    if (ok2) { const name = state.settings.name; await wipeEverything(); state.settings.name = name; state.settings.onboarded = true; commit(); toast('Fresh start ✨'); go('/home', { anim: 'fade' }); }
  },
};
