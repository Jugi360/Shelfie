import { state, readingNow, upNext, byStatus, shelfCounts, finishedInYear, streak, pagesToday, authorsOf, reorder, rewardReady, goalFor } from '../store.js';
import { esc, icon, coverHTML, bookTint, greeting, timeAgo, progressRing, makeSortable, plural } from '../ui.js';
import { updatePageSheet, pickNext, queueSheet, rewardSheet } from '../sheets.js';
import { openScanner } from '../scanner.js';
import { go } from '../app.js';
import { spacePills } from '../space.js';

export const tab = 'home';

function rewardCard() {
  const s = state.settings;
  const n = Math.max(1, s.rewardEvery || 3);
  const have = Math.min(n, s.rewardProgress || 0);
  const ready = rewardReady();
  const left = n - have;
  return `<button class="reward pressable ${ready ? 'ready' : ''}" data-act="reward" style="width:100%;text-align:left">
    <div class="hearts" aria-hidden="true">${Array.from({ length: Math.min(n, 8) }, (_, i) => `<span class="${i < have ? 'on' : ''}">${i < have ? icon.heartFill : icon.heart}</span>`).join('')}</div>
    <div class="grow"><b class="small">${ready ? `${esc(s.rewardFrom || 'Dziugas')} owes you a book! 🎁` : `${plural(left, 'more book')} until ${esc(s.rewardFrom || 'Dziugas')} buys you one`}</b>
    <div class="tiny muted">${ready ? 'Tap to claim it' : `Read ${n}, get a book — that's the deal 💕`}</div></div></button>`;
}

function readingCard(b, i) {
  const t = bookTint(b);
  const pct = b.pages ? Math.min(100, Math.round((b.page || 0) / b.pages * 100)) : 0;
  const coll = b.collectionId && state.collections[b.collectionId];
  return `<div class="rcard ${i === 0 ? 'first' : ''}" data-sort-id="${b.id}" style="--tint:${esc(t.bg)}">
    <span class="num">${i + 1}</span>
    <button class="row gap grow" data-go="/book/${b.id}" style="text-align:left;min-width:0" aria-label="Open ${esc(b.title)}">
      ${coverHTML(b)}
      <span class="info"><span class="t">${esc(b.title)}</span>
      <span class="meta">${coll ? `${esc(coll.name)}${b.collectionNo ? ' · No. ' + b.collectionNo : ''} · ` : ''}${b.pages ? `p. ${b.page || 0} of ${b.pages}` : esc(authorsOf(b))} · ${timeAgo(b.lastReadAt || b.startedAt || b.addedAt)}</span>
      <span class="bar"><i style="width:${pct}%"></i></span></span></button>
    <button class="page-pill" data-act="page" data-id="${b.id}" aria-label="Update page">p. ${b.page || 0}</button></div>`;
}

export function render() {
  const s = state.settings;
  const reading = readingNow();
  const next = upNext().slice(0, 5);
  const unsorted = byStatus('unsorted').length;
  const year = new Date().getFullYear();
  const done = finishedInYear(year).length;
  const goal = goalFor(year);
  const st = streak();
  const today = pagesToday();
  const empty = !Object.keys(state.books).length;
  return `<div class="stagger">
    <header class="top">
      <div><div class="hello">${greeting()}${s.name ? ', ' + esc(s.name) : ''} ${st > 1 ? `· ${icon.flame.replace('<svg', '<svg style="width:13px;height:13px;vertical-align:-2px;color:#E8743B"')} ${st}-day streak` : ''}</div><button class="space-title" data-act="space" aria-label="Switch collection"><h1>My Shelf</h1><span class="chev">${icon.back}</span></button></div>
      <div class="row" style="gap:8px"><button class="icon-btn" data-go="/help" aria-label="Help" style="font-size:19px;font-weight:700;color:var(--accent)">?</button><button class="icon-btn accent" data-act="scan" aria-label="Scan a book">${icon.scan}</button></div>
    </header>
    ${spacePills('books')}
    ${empty ? `<div class="card empty">
        <svg class="em-ill" viewBox="0 0 120 90" aria-hidden="true"><rect x="10" y="80" width="100" height="6" rx="3" fill="#C93C74"/><rect x="22" y="28" width="18" height="52" rx="4" fill="#F4B6C8"/><rect x="43" y="18" width="18" height="62" rx="4" fill="#C9B8EE"/><rect x="64" y="34" width="15" height="46" rx="4" fill="#A9D4C2"/><rect x="84" y="24" width="16" height="56" rx="4" fill="#F7D9A8" transform="rotate(12 84 80)"/></svg>
        <h3>Your shelf is empty… for now</h3><p class="muted small">Scan the barcode on the back of any book to add it. Start with the one you're reading!</p>
        <button class="btn mt-s" data-act="scan">${icon.scan}<span>Scan my first book</span></button>
        <button class="link" data-act="sample">or try it with sample books</button></div>` : ''}
    ${!empty ? rewardCard() : ''}
    ${unsorted ? `<button class="sort-banner pressable mt" data-go="/swipe" style="width:100%;text-align:left"><span class="stack-ill" aria-hidden="true"><i></i><i></i><i></i></span><span class="grow"><b>${plural(unsorted, 'book')} to sort</b><br><span class="small">Swipe: read it, or not yet?</span></span>${icon.sort.replace('<svg', '<svg style="width:24px;height:24px"')}</button>` : ''}
    ${!empty ? `<section class="section">
      <div class="section-head"><h2>Reading now</h2>${reading.length > 1 ? '<span class="tiny muted">Hold &amp; drag to reorder</span>' : ''}</div>
      ${reading.length ? `<div class="reading-list" data-reading>${reading.map(readingCard).join('')}</div>` : `<div class="card row gap"><span style="font-size:28px">📖</span><span class="grow small muted">Not reading anything right now. Pick something from Up next, or let fate decide!</span></div>`}
      ${today ? `<p class="tiny muted mt-s center">${today} pages read today ✨</p>` : ''}
    </section>
    <section class="section">
      <div class="section-head"><h2>Up next</h2>${next.length ? '<button class="link" data-act="queue">Edit order</button>' : ''}</div>
      ${next.length ? `<div class="next-row">${next.map((b, i) => `<button class="nx pressable" data-go="/book/${b.id}"><span class="n">${i + 1}</span>${coverHTML(b)}<span class="tt">${esc(b.title)}</span></button>`).join('')}</div>` : '<p class="small muted">Mark books as “Want to read” to build your queue.</p>'}
      <button class="btn lilac block mt" data-act="pick">${icon.dice}<span>Pick my next book</span></button>
    </section>
    <section class="section">
      <button class="card goal-mini pressable" data-go="/you" style="width:100%;text-align:left">
        ${progressRing(goal ? done / goal : 0, 64, 7, `${done}<small class="tiny muted" style="font-weight:500">/${goal}</small>`)}
        <span class="grow"><b>${year} reading goal</b><br><span class="small muted">${done >= goal ? 'Goal smashed! 🏆' : `${goal - done} to go — you've got this`}</span></span>${icon.chart.replace('<svg', '<svg style="width:22px;height:22px;color:var(--accent)"')}</button>
    </section>
    <section class="section">
      <div class="section-head"><h2>My shelves</h2></div>
      <div class="chips wrap">${shelfCounts().map((c) => `<button class="chip ${c.tone || 'white'}" data-go="${c.key === 'status:wishlist' ? '/wishlist' : '/library?f=' + encodeURIComponent(c.key)}" data-anim="${c.key === 'status:wishlist' ? 'push' : 'fade'}">${esc(c.label)} <span class="count">${c.count}</span></button>`).join('')}</div>
      <button class="card row gap pressable mt" data-go="/wishlist" style="width:100%;text-align:left"><span style="font-size:28px">🎁</span><span class="grow"><b>Wishlist</b><br><span class="small muted">Search any book &amp; get picks you'll love</span></span>${icon.search.replace('<svg', '<svg style="width:22px;height:22px;color:var(--accent)"')}</button>
    </section>` : ''}
  </div>`;
}

export function mount(ctx) {
  const list = ctx.el.querySelector('[data-reading]');
  if (list) makeSortable(list, { onDone: (ids) => reorder('reading', ids) });
}

export const actions = {
  space: () => import('../space.js').then((m) => m.spaceSheet()),
  page: (el) => updatePageSheet(el.dataset.id),
  scan: () => openScanner({ mode: 'add' }),
  pick: () => pickNext(),
  queue: () => queueSheet('want'),
  reward: () => { if (rewardReady()) rewardSheet(); else go('/you'); },
  sample: () => import('../sample.js').then((m) => m.loadSample()),
};
