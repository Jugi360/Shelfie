// Tinder-style sorting: right = read it, left = not yet, up (or ⭐) = want to read.
import { state, byStatus, book as getBook, authorsOf, commit, normaliseQueue, normaliseReadingOrder } from '../store.js';
import { esc, icon, coverHTML, bookTint, hydratePhotos, reduceMotion } from '../ui.js';
import { haptic, sound, confetti } from '../feel.js';

export const deep = true;
export const noTabs = true;
export const refresh = false; // this screen manages its own DOM

let deck = [], history = [], counts = { read: 0, unread: 0, want: 0 }, mode = 'unsorted';

export function render(ctx) {
  mode = ctx.query.all ? 'unread' : 'unsorted';
  deck = byStatus(mode).sort((a, b) => a.addedAt - b.addedAt).map((b) => b.id);
  history = []; counts = { read: 0, unread: 0, want: 0 };
  return `<div class="top-nav"><button class="icon-btn" data-back aria-label="Back">${icon.back}</button>
      <div class="grow center"><h1 style="font-size:22px">Sort your shelf</h1><span class="small muted" data-left></span></div>
      <button class="icon-btn" data-act="undo" aria-label="Undo">${icon.undo}</button></div>
    <div class="counts"><span class="chip white">Read · <b data-c="read">0</b></span><span class="chip white">Not yet · <b data-c="unread">0</b></span><span class="chip white">Want · <b data-c="want">0</b></span></div>
    <div class="deck mt" data-deck></div>
    <div class="row between tiny muted mt" style="padding:0 18px"><span>← Not read yet</span><span>↑ Want to read</span><span>Read it →</span></div>
    <div class="swipe-btns" data-btns>
      <button class="sb" data-act="no" aria-label="Not read yet">${icon.close}</button>
      <button class="sb mid" data-act="want" aria-label="Want to read">${icon.star}</button>
      <button class="sb yes" data-act="yes" aria-label="Read it">${icon.check}</button>
    </div>`;
}

function cardHTML(id, cls) {
  const b = getBook(id); if (!b) return '';
  const t = bookTint(b);
  return `<div class="swipe-card ${cls}" data-card="${id}">
    <span class="stamp yes">READ IT</span><span class="stamp no">NOT YET</span><span class="stamp want">WANT ⭐</span>
    <div class="sc-cover" style="--tintbg:${esc(t.bg)}">${coverHTML(b, { real: true })}</div>
    <div class="row between" style="gap:10px"><div class="stack grow" style="gap:2px;min-width:0"><b class="serif" style="font-size:20px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(b.title)}</b>
      <span class="small muted" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(authorsOf(b))}${b.pages ? ' · ' + b.pages + ' pages' : ''}${b.year ? ' · ' + esc(b.year) : ''}</span></div>
      ${b.collectionId && state.collections[b.collectionId] ? `<span class="chip lilac">${esc(state.collections[b.collectionId].name)}</span>` : ''}</div></div>`;
}

let ctxRef = null;
function draw() {
  const el = ctxRef.el;
  const d = el.querySelector('[data-deck]');
  el.querySelector('[data-left]').textContent = deck.length ? `${deck.length} book${deck.length > 1 ? 's' : ''} to sort` : 'All done';
  for (const k of Object.keys(counts)) el.querySelector(`[data-c="${k}"]`).textContent = counts[k];
  if (!deck.length) {
    d.innerHTML = `<div class="swipe-card" style="align-items:center;justify-content:center;text-align:center;gap:12px;padding:30px">
      <div style="font-size:52px">🎉</div><h2>All sorted!</h2><p class="muted small">${history.length ? 'Your shelf is up to date.' : mode === 'unsorted' ? 'Nothing new to sort. Scan books with “Non-stop” mode and they\'ll land here.' : 'No unread books.'}</p>
      ${mode === 'unsorted' && byStatus('unread').length ? `<button class="btn soft" data-go="/swipe?all=1" data-anim="fade">Re-sort my unread books</button>` : ''}
      <button class="btn" data-back>Back to my shelf</button></div>`;
    el.querySelector('[data-btns]').style.visibility = 'hidden';
    if (history.length) { confetti(0.9); sound('done'); }
    return;
  }
  el.querySelector('[data-btns]').style.visibility = 'visible';
  const ids = deck.slice(0, 4);
  // keep existing card elements (so motion stays smooth), add missing ones behind
  const existing = new Map([...d.querySelectorAll('[data-card]')].map((c) => [c.dataset.card, c]));
  existing.forEach((c, id) => { if (!ids.includes(id) && !c.classList.contains('gone')) c.remove(); });
  ids.forEach((id, i) => {
    let c = existing.get(id);
    if (!c || c.classList.contains('gone')) { d.insertAdjacentHTML('afterbegin', cardHTML(id, 'back3')); c = d.querySelector(`[data-card="${id}"]:not(.gone)`); }
    c.style.zIndex = String(10 - i);
    c.classList.remove('back1', 'back2', 'back3');
    if (i) c.classList.add('back' + Math.min(3, i));
  });
  hydratePhotos(d);
  bindTop();
}

function bindTop() {
  const d = ctxRef.el.querySelector('[data-deck]');
  const top = d.querySelector(`[data-card="${deck[0]}"]:not(.gone)`);
  if (!top || top._bound) return;
  top._bound = true;
  let sx = 0, sy = 0, dx = 0, dy = 0, dragging = false, t0 = 0, lastZone = '';
  const stamps = { yes: top.querySelector('.stamp.yes'), no: top.querySelector('.stamp.no'), want: top.querySelector('.stamp.want') };
  top.addEventListener('pointerdown', (e) => { dragging = true; sx = e.clientX; sy = e.clientY; dx = dy = 0; t0 = Date.now(); top.style.transition = 'none'; top.setPointerCapture(e.pointerId); });
  top.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    dx = e.clientX - sx; dy = e.clientY - sy;
    top.style.transform = `translate(${dx}px, ${dy}px) rotate(${dx / 18}deg)`;
    const zone = dx > 90 ? 'yes' : dx < -90 ? 'no' : dy < -100 ? 'want' : '';
    stamps.yes.style.opacity = Math.max(0, Math.min(1, dx / 110));
    stamps.no.style.opacity = Math.max(0, Math.min(1, -dx / 110));
    stamps.want.style.opacity = Math.abs(dx) < 70 ? Math.max(0, Math.min(1, -dy / 130)) : 0;
    if (zone !== lastZone) { if (zone) haptic('select'); lastZone = zone; }
  });
  const up = () => {
    if (!dragging) return; dragging = false;
    const v = Math.hypot(dx, dy) / Math.max(1, Date.now() - t0);
    top.style.transition = '';
    if (dx > 110 || (dx > 50 && v > 0.7)) decide('read', dx, dy);
    else if (dx < -110 || (dx < -50 && v > 0.7)) decide('unread', dx, dy);
    else if (dy < -120 && Math.abs(dx) < 90) decide('want', dx, dy);
    else { top.style.transform = ''; Object.values(stamps).forEach((s) => { s.style.transition = 'opacity .3s'; s.style.opacity = 0; }); }
  };
  top.addEventListener('pointerup', up); top.addEventListener('pointercancel', up);
}

function decide(status, dx = 0, dy = 0) {
  const id = deck[0]; if (!id) return;
  const d = ctxRef.el.querySelector('[data-deck]');
  const top = d.querySelector(`[data-card="${id}"]:not(.gone)`);
  const b = getBook(id);
  history.push({ id, prev: b.status, status, prevRead: b.readCount });
  b.status = status;
  if (status === 'read') b.readCount = Math.max(1, b.readCount || 0);
  if (status === 'want') b.queue = 9999;
  normaliseQueue(); normaliseReadingOrder();
  commit({ silent: true });
  counts[status]++;
  deck.shift();
  haptic(status === 'read' ? 'success' : 'tap');
  sound(status === 'read' ? 'pop' : 'soft');
  if (top) {
    top.classList.add('gone');
    const W = innerWidth * 1.3;
    const tx = status === 'read' ? W : status === 'unread' ? -W : dx;
    const ty = status === 'want' ? -innerHeight : dy + 60;
    const st = top.querySelector(`.stamp.${status === 'read' ? 'yes' : status === 'unread' ? 'no' : 'want'}`); if (st) st.style.opacity = 1;
    top.style.transition = reduceMotion() ? 'opacity .2s' : 'transform .55s cubic-bezier(.3,.7,.4,1), opacity .5s';
    top.style.transform = `translate(${tx}px, ${ty}px) rotate(${status === 'want' ? 0 : tx / 30}deg)`;
    top.style.opacity = '0';
    setTimeout(() => top.remove(), 560);
  }
  draw();
}

function undo() {
  const h = history.pop(); if (!h) { haptic('warn'); return; }
  const b = getBook(h.id);
  if (b) { b.status = h.prev; b.readCount = h.prevRead; normaliseQueue(); commit({ silent: true }); }
  counts[h.status] = Math.max(0, counts[h.status] - 1);
  deck.unshift(h.id);
  const d = ctxRef.el.querySelector('[data-deck]');
  if (!d.querySelector('[data-card]')) d.innerHTML = '';
  d.insertAdjacentHTML('beforeend', cardHTML(h.id, ''));
  const c = d.lastElementChild;
  const from = h.status === 'read' ? innerWidth : h.status === 'unread' ? -innerWidth : 0;
  c.style.transition = 'none';
  c.style.transform = `translate(${from}px, ${h.status === 'want' ? -innerHeight : 40}px) rotate(${from / 30}deg)`;
  c.style.zIndex = '20';
  requestAnimationFrame(() => requestAnimationFrame(() => { c.style.transition = ''; c.style.transform = ''; }));
  haptic('tap');
  draw();
}

export function mount(ctx) { ctxRef = ctx; draw(); }

export const actions = {
  yes: () => decide('read', 0, 0),
  no: () => decide('unread', 0, 0),
  want: () => decide('want', 0, 0),
  undo: () => undo(),
};
