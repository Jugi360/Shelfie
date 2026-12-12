// Shelfie — app shell: routing, page transitions, tab bar, global taps.
import { load, state, subscribe, commit, flush } from './store.js';
import { $, icon, esc, hydratePhotos, closeAllSheets, toast } from './ui.js';
import { haptic, maybeLove } from './feel.js';
import { openScanner, closeScanner } from './scanner.js';
import { finishCoverWork } from './covers.js';
import * as Home from './views/home.js';
import * as Library from './views/library.js';
import * as Book from './views/book.js';
import * as Notes from './views/notes.js';
import * as You from './views/you.js';
import * as Collection from './views/collection.js';
import * as Shelf from './views/shelf.js';
import * as Swipe from './views/swipe.js';
import * as Love from './views/love.js';
import * as Welcome from './views/welcome.js';

const routes = [
  [/^\/?$/, Home], [/^\/home$/, Home], [/^\/library$/, Library], [/^\/book\/([\w-]+)$/, Book],
  [/^\/notes$/, Notes], [/^\/you$/, You], [/^\/collection\/([\w-]+)$/, Collection], [/^\/shelf\/([\w-]+)$/, Shelf],
  [/^\/swipe$/, Swipe], [/^\/love$/, Love], [/^\/welcome$/, Welcome],
];

const view = () => $('#view');
let current = null; // { mod, params, el, path }
let navIndex = 0;
let navLock = 0;
export let flipFrom = null; // cover rect for the book-opening animation

function parse(hash) {
  const raw = (hash || location.hash || '#/').replace(/^#/, '') || '/';
  const [path, qs] = raw.split('?');
  const query = Object.fromEntries(new URLSearchParams(qs || ''));
  for (const [re, mod] of routes) { const m = path.match(re); if (m) return { mod, params: m.slice(1), query, path: raw }; }
  return { mod: Home, params: [], query: {}, path: '/home' };
}

export function go(path, opts = {}) {
  const hash = '#' + path;
  if (hash === location.hash && !opts.force) return;
  if (opts.replace) history.replaceState({ i: navIndex }, '', hash);
  else history.pushState({ i: ++navIndex }, '', hash);
  render(opts.anim || 'push');
}
export function back(fallback = '/home') {
  if (history.state && history.state.i > 0) history.back();
  else go(fallback, { replace: true, anim: 'pop' });
}

function render(anim) {
  const r = parse();
  if (!state.settings.onboarded && r.mod !== Welcome) { history.replaceState({ i: 0 }, '', '#/welcome'); return render('fade'); }
  const old = current && current.el;
  const el = document.createElement('div');
  el.className = 'screen' + (r.mod.noTabs ? ' no-tabs' : '');
  const ctx = { params: r.params, query: r.query, el };
  let html;
  try { html = r.mod.render(ctx); } catch (e) { console.error(e); html = `<div class="empty"><h3>Oops</h3><p class="muted">Something went wrong here.</p><button class="btn" data-go="/home">Go home</button></div>`; }
  if (html === null) return; // view redirected
  el.innerHTML = html;
  el._last = document.createElement('div'); el._last.innerHTML = html;
  const sameTabSwitch = old && current.mod.tab && r.mod.tab && current.mod !== r.mod && !r.mod.deep && !current.mod.deep;
  const a = anim === 'none' ? null : sameTabSwitch ? 'fade' : anim;
  if (a === 'push') { el.classList.add(flipFrom ? 'enter-fade' : 'enter-push'); old && old.classList.add('leave-push'); }
  else if (a === 'pop') { el.classList.add('enter-pop'); old && old.classList.add('leave-pop'); }
  else if (a === 'fade') { el.classList.add('enter-fade'); old && old.classList.add('leave-fade'); }
  view().appendChild(el);
  if (old) setTimeout(() => old.remove(), a ? 460 : 0);
  current = { mod: r.mod, params: r.params, query: r.query, el, path: r.path, ctx };
  wire(el);
  r.mod.mount && r.mod.mount(ctx);
  hydratePhotos(el);
  setTab(r.mod.tab, r.mod.noTabs);
  setTimeout(() => { flipFrom = null; }, 50);
}

// Re-render the current screen after data changes, keeping scroll and without replaying entrance animations.
let refreshQueued = false;
function refresh() {
  if (refreshQueued) return; refreshQueued = true;
  requestAnimationFrame(() => {
    refreshQueued = false;
    if (!current) return;
    const el = current.el;
    if (current.mod.refresh === false) return;
    const ae = document.activeElement;
    if (ae && el.contains(ae) && /INPUT|TEXTAREA|SELECT/.test(ae.tagName)) return;
    if (el.querySelector('.sorting')) return;
    const top = el.scrollTop;
    let html;
    try { html = current.mod.render(current.ctx); } catch (e) { console.error(e); return; }
    if (html === null) return;
    el.classList.add('refreshing');
    const next = document.createElement('div'); next.innerHTML = html;
    if (el._last) morph(el, el._last, next, 0); else el.innerHTML = html;
    el._last = next;
    el.scrollTop = top;
    current.mod.mount && current.mod.mount(current.ctx);
    hydratePhotos(el);
    setTimeout(() => el.classList.remove('refreshing'), 60);
  });
}

// Only swap the parts of the screen that changed, with a soft fade, so nothing jumps or blinks.
function morph(live, last, next, depth) {
  const L = [...live.children], O = [...last.children], N = [...next.children];
  if (L.length !== O.length || O.length !== N.length) { swapAll(live, next); return; }
  N.forEach((n, i) => {
    const o = O[i], l = L[i];
    if (o.outerHTML === n.outerHTML) return;
    const sameShell = o.tagName === n.tagName && o.className === n.className && o.children.length && o.children.length === n.children.length && depth < 5
      && [...o.attributes].every((a) => a.name === 'style' || n.getAttribute(a.name) === a.value);
    if (sameShell) {
      if (o.getAttribute('style') !== n.getAttribute('style')) l.setAttribute('style', n.getAttribute('style') || '');
      // text-only nodes inside (e.g. a count) are compared via the recursion
      morph(l, o, n, depth + 1);
    } else {
      const c = n.cloneNode(true);
      l.replaceWith(c);
      if (!c.matches('.screen > *:only-child')) c.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 280, easing: 'ease-out' });
    }
  });
  // direct text changes in this element (e.g. a label next to children)
  const tl = [...live.childNodes].filter((x) => x.nodeType === 3), tn = [...next.childNodes].filter((x) => x.nodeType === 3);
  if (tl.length === tn.length) tl.forEach((t, i) => { if (t.nodeValue !== tn[i].nodeValue) t.nodeValue = tn[i].nodeValue; });
}
function swapAll(live, next) {
  live.innerHTML = next.innerHTML;
  if (!live.classList.contains('screen')) live.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 280, easing: 'ease-out' });
}

function wire(el) {
  el.addEventListener('click', (e) => {
    const t = e.target.closest('[data-go],[data-back],[data-act]');
    if (!t || !el.contains(t)) return;
    if (t.hasAttribute('data-back')) { haptic('select'); back(t.dataset.back || '/home'); return; }
    if (t.hasAttribute('data-go')) {
      e.preventDefault();
      if (navLock > Date.now()) return; // one navigation at a time
      navLock = Date.now() + 350;
      haptic('select');
      const path = t.dataset.go;
      const cov = t.querySelector('.cover[data-cover]') || (t.matches('.cover') ? t : null);
      if (/^\/book\//.test(path) && cov) {
        const r = cov.getBoundingClientRect();
        flipFrom = { rect: r, html: cov.outerHTML };
      }
      go(path, { anim: t.dataset.anim || 'push' });
      return;
    }
    const now = Date.now();
    if (t._tap && now - t._tap < 380) return; // ignore accidental double taps
    t._tap = now;
    const act = t.dataset.act;
    const fn = current && current.mod.actions && current.mod.actions[act];
    if (fn) { haptic(t.dataset.haptic || 'tap'); fn(t, e, current.ctx); }
  });
}

function setTab(tab, hide) {
  const bar = $('.tabbar');
  bar.classList.toggle('away', !!hide);
  for (const b of bar.querySelectorAll('[data-tab]')) b.classList.toggle('on', b.dataset.tab === tab);
}

function shell() {
  document.getElementById('app').innerHTML = `
    <main id="view"></main>
    <nav class="tabbar" aria-label="Main">
      <button class="tab" data-tab="home" data-nav="/home">${icon.home}<span>Home</span></button>
      <button class="tab" data-tab="library" data-nav="/library">${icon.books}<span>Library</span></button>
      <button class="tab-scan" data-scan aria-label="Scan a book">${icon.scan}</button>
      <button class="tab" data-tab="notes" data-nav="/notes">${icon.note}<span>Notes</span></button>
      <button class="tab" data-tab="you" data-nav="/you">${icon.you}<span>You</span></button>
    </nav>`;
  $('.tabbar').addEventListener('click', (e) => {
    const b = e.target.closest('[data-nav],[data-scan]');
    if (!b) return;
    haptic('select');
    if (b.hasAttribute('data-scan')) { openScanner({ mode: 'add' }); return; }
    const path = b.dataset.nav;
    if (current && ('/' + current.path.replace(/^\//, '')).startsWith(path)) { current.el.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    go(path, { anim: 'fade' });
  });
}

async function boot() {
  await load();
  shell();
  history.replaceState({ i: 0 }, '', location.hash || '#/home');
  window.addEventListener('popstate', (e) => {
    closeAllSheets();
    closeScanner();
    const i = (e.state && e.state.i) || 0;
    const anim = i < navIndex ? 'pop' : 'push';
    navIndex = i;
    render(anim);
  });
  subscribe(refresh);
  // love notes + a gentle tap feel on everything you can press
  document.addEventListener('click', (e) => {
    if (e.target.closest('button, a, [data-act], [data-go], .tab, [role=tab]')) maybeLove(e);
  }, true);
  render('fade');
  finishCoverWork();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('./sw.js').then((reg) => {
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        nw && nw.addEventListener('statechange', () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) toast('Shelfie was updated ✨', { action: 'Refresh', onAction: () => location.reload(), ms: 8000 });
        });
      });
    }).catch(() => {});
  }
  window.addEventListener('online', () => finishCoverWork());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush().catch(() => {}); });
  window.addEventListener('pagehide', () => { flush().catch(() => {}); });
}

export function currentPath() { return current ? current.path : ''; }
export function rerender() { refresh(); }
boot();
