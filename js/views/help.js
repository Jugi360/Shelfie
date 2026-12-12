// Help: little blocks for every feature, each with a short recording of the real app and the steps.
// Search box filters as she types. While a video plays, the matching step lights up.
import { esc, icon } from '../ui.js';
import { HELP, HELP_GROUPS } from '../help-data.js';
import { haptic } from '../feel.js';

export const deep = true;
export const tab = 'you';

let q = '';
let open = null;
let timings = null; // { id: [startSecondsOfEachStep] } from the recordings

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]+/g, ' ');
const STOP = new Set('how do does i a an the to can my me what is are use using in on of it its where when why with for and or you your want get make do this that there please help'.split(' '));
const stem = (w) => w.replace(/(ing|ed|es|s)$/, '') || w;
function score(t, all) {
  const words = all.filter((w) => !STOP.has(w));
  if (!words.length) return 0;
  const hay = { title: norm(t.title), words: norm(t.words), steps: norm(t.steps.join(' ')) };
  let s = 0, hit = 0;
  for (const w0 of words) {
    const w = w0.length > 3 ? stem(w0) : w0;
    const re = new RegExp('\\b' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    if (hay.title.includes(w)) { s += re.test(hay.title) ? 6 : 4; hit++; }
    else if (re.test(hay.words)) { s += 3; hit++; }
    else if (hay.words.includes(w)) { s += 2; hit++; }
    else if (hay.steps.includes(w)) { s += 1; hit++; }
  }
  // most of what she typed has to match (so "how do I add a book" still finds things)
  return hit && hit >= Math.ceil(words.length * 0.6) ? s + hit * 2 : 0;
}
function results() {
  const words = norm(q).split(' ').filter((w) => w.length > 1 || /\d/.test(w));
  if (!words.length) return null;
  return HELP.map((t) => ({ t, s: score(t, words) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).map((x) => x.t);
}
function mark(text) {
  const words = norm(q).split(' ').filter((w) => w.length > 1);
  let out = esc(text);
  for (const w of words) out = out.replace(new RegExp('(' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'ig'), '<mark>$1</mark>');
  return out;
}

function cardHTML(t) {
  const on = open === t.id;
  return `<div class="help-card ${on ? 'open' : ''}" data-topic="${t.id}">
    <button class="help-head" data-act="toggle" data-id="${t.id}" aria-expanded="${on}"><span class="help-emoji">${t.emoji}</span><span class="grow">${mark(t.title)}</span><span class="help-chev">${icon.back}</span></button>
    ${on ? `<div class="help-body">
      <div class="help-phone"><video muted loop playsinline webkit-playsinline preload="metadata" poster="media/help/${t.id}.jpg" src="media/help/${t.id}.mp4" aria-label="How to: ${esc(t.title)}"></video><span class="help-replay" aria-hidden="true">▶︎</span></div>
      <ol class="help-steps">${t.steps.map((s, i) => `<li data-step="${i}"><span class="n">${i + 1}</span><span>${mark(s)}</span></li>`).join('')}</ol>
      ${t.go ? `<button class="btn soft block" data-go="${t.go}">Show me in the app</button>` : ''}
    </div>` : ''}
  </div>`;
}

export function render(ctx) {
  if (ctx.query.t && HELP.some((t) => t.id === ctx.query.t)) { open = ctx.query.t; q = ''; }
  const r = results();
  return `<div class="top-nav"><button class="icon-btn" data-back="/you" aria-label="Back">${icon.back}</button><h1>Help 💡</h1></div>
    <p class="small muted">Tap anything to watch how it's done.</p>
    <div class="search mt-s help-search">${icon.search}<input type="search" data-q value="${esc(q)}" placeholder="What do you want to do? e.g. “stack”" autocomplete="off" autocorrect="off" enterkeyhint="search" aria-label="Search help"></div>
    <div data-help>${listHTML(r)}</div>`;
}
function listHTML(r) {
  if (r) return r.length ? `<p class="tiny muted mt">${r.length} ${r.length === 1 ? 'match' : 'matches'}</p><div class="stack mt-s" style="gap:10px">${r.map(cardHTML).join('')}</div>`
    : `<div class="card empty mt"><div style="font-size:36px">🤔</div><h3>Nothing for “${esc(q)}”</h3><p class="small muted">Try a simpler word, like “shelf”, “page” or “cover”.</p></div>`;
  return HELP_GROUPS.map((g) => `<section class="section"><div class="section-head"><h2>${g.emoji} ${esc(g.name)}</h2></div><div class="stack" style="gap:10px">${HELP.filter((t) => t.group === g.id).map(cardHTML).join('')}</div></section>`).join('');
}

function wireVideo(el) {
  const card = el.querySelector('.help-card.open'); if (!card) return;
  const v = card.querySelector('video'); if (!v || v._b) return; v._b = 1;
  const id = card.dataset.topic;
  const p = v.play(); if (p && p.catch) p.catch(() => card.classList.add('paused'));
  card.querySelector('.help-phone').addEventListener('click', () => { if (v.paused) { v.play(); card.classList.remove('paused'); } else { v.pause(); card.classList.add('paused'); } });
  const steps = [...card.querySelectorAll('[data-step]')];
  const light = () => {
    const ts = timings && timings[id]; if (!ts) return;
    let k = 0; for (let i = 0; i < ts.length; i++) if (v.currentTime >= ts[i]) k = i;
    steps.forEach((s, i) => s.classList.toggle('now', i === k));
  };
  v.addEventListener('timeupdate', light);
  if (!timings) fetch('media/help/timings.json').then((r) => r.ok ? r.json() : {}).then((j) => { timings = j; light(); }).catch(() => { timings = {}; });
}

export function mount(ctx) {
  const el = ctx.el;
  const inp = el.querySelector('[data-q]');
  if (!inp._b) {
    inp._b = 1;
    inp.addEventListener('input', () => {
      q = inp.value;
      const r = results();
      if (r && r.length && !r.some((t) => t.id === open)) open = r[0].id === open ? open : null;
      el.querySelector('[data-help]').innerHTML = listHTML(r);
      wireVideo(el);
    });
  }
  wireVideo(el);
  if (ctx.query.t && !el._scrolled) { el._scrolled = 1; setTimeout(() => { const c = el.querySelector('.help-card.open'); if (c) c.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 300); }
}

export const actions = {
  toggle: (btn, e, ctx) => {
    const id = btn.dataset.id;
    open = open === id ? null : id;
    haptic('tap');
    const box = ctx.el.querySelector('[data-help]');
    box.innerHTML = listHTML(results());
    wireVideo(ctx.el);
    if (open) { const c = box.querySelector('.help-card.open'); if (c) setTimeout(() => { const r = c.getBoundingClientRect(); if (r.top < 70 || r.top > window.innerHeight * 0.45) c.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 60); }
  },
};
