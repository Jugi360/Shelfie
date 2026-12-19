// Shelfie — app shell: routing, page transitions, tab bar, global taps.
import { load, state, subscribe, commit, flush } from './store.js';
import { $, icon, esc, hydratePhotos, closeAllSheets, toast } from './ui.js';
import { haptic, maybeLove } from './feel.js';
import { openScanner, closeScanner, scannerOpen } from './scanner.js';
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
import * as Partner from './views/partner.js';
import * as Wishlist from './views/wishlist.js';
import * as Help from './views/help.js';
import * as Figs from './views/figs.js';
import * as Intro from './views/intro.js';
import { openFigScanner } from './figscan.js';
import { KINDS } from './figs-data.js';
import { initCloud, onCloud, cloud } from './cloud.js';
import './cloud-ui.js';

const routes = [
  [/^\/?$/, Home], [/^\/home$/, Home], [/^\/library$/, Library], [/^\/book\/([\w-]+)$/, Book],
  [/^\/notes$/, Notes], [/^\/you$/, You], [/^\/collection\/([\w-]+)$/, Collection], [/^\/shelf\/([\w-]+)$/, Shelf],
  [/^\/swipe$/, Swipe], [/^\/love$/, Love], [/^\/welcome$/, Welcome], [/^\/partner$/, Partner], [/^\/wishlist$/, Wishlist], [/^\/help$/, Help],
  [/^\/figs\/(lps|sa)(?:\/([a-z]+))?(?:\/([^/?]+))?$/, Figs], [/^\/intro$/, Intro],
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
  // Dziugas's phone only shows her shelf (view only) and the love notes
  if (isViewer() && r.mod !== Partner && r.mod !== Love && r.mod !== Welcome && r.mod !== Figs) { history.replaceState({ i: navIndex }, '', '#/partner' + (r.query.love ? '?love=1' : '')); return render(anim); }
  const old = current && current.el;
  if (current && current.mod === Intro && r.mod !== Intro) { Intro.unmountIntro(); document.body.classList.remove('intro-on'); }
  const el = document.createElement('div');
  el.className = 'screen' + (r.mod.noTabs ? ' no-tabs' : '');
  const ctx = { params: r.params, query: r.query, el };
  let html;
  try { html = r.mod.render(ctx); } catch (e) { console.error(e); html = `<div class="empty"><h3>Oops</h3><p class="muted">Something went wrong here.</p><button class="btn" data-go="/home">Go home</button></div>`; }
  if (html === null) return; // view redirected
  el.innerHTML = html;
  el._last = document.createElement('div'); el._last.innerHTML = html;
  const sameTabSwitch = old && current.mod.tab && r.mod.tab && current.mod !== r.mod && !r.mod.deep && !current.mod.deep;
  const swiped = anim === 'swipeL' || anim === 'swipeR';
  const a = anim === 'none' ? null : sameTabSwitch && !swiped ? 'fade' : anim;
  if (swiped) el.classList.add(anim === 'swipeL' ? 'enter-swipe-l' : 'enter-swipe-r'); // the old page is already sliding out under her finger
  if (a === 'push') { el.classList.add(flipFrom ? 'enter-fade' : 'enter-push'); old && old.classList.add('leave-push'); }
  else if (a === 'pop') { el.classList.add('enter-pop'); old && old.classList.add('leave-pop'); }
  else if (a === 'fade') { el.classList.add('enter-fade'); old && old.classList.add('leave-fade'); }
  else if (a === 'space') { el.classList.add('enter-space'); old && old.classList.add('leave-space'); }
  view().appendChild(el);
  if (old) setTimeout(() => old.remove(), swiped ? 340 : a === 'space' ? 520 : a ? 460 : 0);
  current = { mod: r.mod, params: r.params, query: r.query, el, path: r.path, ctx };
  wire(el);
  r.mod.mount && r.mod.mount(ctx);
  hydratePhotos(el);
  space = r.mod === Figs && !isViewer() ? r.params[0] : 'books';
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
      if (!c.matches('.screen > *:only-child, .ftile, .fstrip, .fhero-figs, .fcount')) c.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 280, easing: 'ease-out' });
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

const isViewer = () => state.settings.cloudRole === 'viewer';
let shellRole = null;
let space = 'books', shellSpace = 'books';
function setTab(tab, hide) {
  if (shellRole !== (isViewer() ? 'viewer' : 'owner') || shellSpace !== space) shell();
  const bar = $('.tabbar');
  bar.classList.toggle('away', !!hide);
  for (const b of bar.querySelectorAll('[data-tab]')) b.classList.toggle('on', b.dataset.tab === tab);
}

function shell() {
  shellRole = isViewer() ? 'viewer' : 'owner';
  shellSpace = space;
  const existing = document.getElementById('view');
  if (shellRole === 'viewer') {
    const nav = `<nav class="tabbar" aria-label="Main">
      <button class="tab" data-tab="partner" data-nav="/partner">${icon.books}<span>Her shelf</span></button>
      <button class="tab-scan" data-nav="/partner?love=1" aria-label="Send love">${icon.heartFill}</button>
      <button class="tab" data-tab="love" data-nav="/love">${icon.heart}<span>Love notes</span></button>
    </nav>`;
    if (existing) { document.querySelector('.tabbar').outerHTML = nav; } else document.getElementById('app').innerHTML = `<main id="view"></main>${nav}`;
    wireTabbar();
    return;
  }
  if (existing) { document.querySelector('.tabbar').outerHTML = ownerNav(); wireTabbar(); return; }
  document.getElementById('app').innerHTML = `<main id="view"></main>${ownerNav()}`;
  wireTabbar();
}
function ownerNav() {
  if (space !== 'books') {
    const k = space, K = KINDS[k];
    return `
    <nav class="tabbar fig-tabbar" aria-label="Main" style="--ft:${K.tint}">
      <button class="tab" data-tab="fhome" data-nav="/figs/${k}"><img class="tab-fig" src="${K.icon}" alt=""><span>${k === 'lps' ? 'LPS' : 'Angels'}</span></button>
      <button class="tab" data-tab="fbrowse" data-nav="/figs/${k}/all">${icon.grid}<span>Browse</span></button>
      <button class="tab-scan" data-scan aria-label="Scan">${icon.camera}</button>
      <button class="tab" data-tab="fwish" data-nav="/figs/${k}/wish">${icon.gift}<span>Wishlist</span></button>
      <button class="tab" data-tab="books" data-nav="/home" data-space-go>${icon.books}<span>Books</span></button>
    </nav>`;
  }
  return `
    <nav class="tabbar" aria-label="Main">
      <button class="tab" data-tab="home" data-nav="/home">${icon.home}<span>Home</span></button>
      <button class="tab" data-tab="library" data-nav="/library">${icon.books}<span>Library</span></button>
      <button class="tab-scan" data-scan aria-label="Scan a book">${icon.scan}</button>
      <button class="tab" data-tab="notes" data-nav="/notes">${icon.note}<span>Notes</span></button>
      <button class="tab" data-tab="you" data-nav="/you">${icon.you}<span>You</span></button>
    </nav>`;
}
function wireTabbar() {
  $('.tabbar').addEventListener('click', (e) => {
    const b = e.target.closest('[data-nav],[data-scan]');
    if (!b) return;
    haptic('select');
    if (b.hasAttribute('data-scan')) { if (space !== 'books') openFigScanner(space, { group: current && current.mod === Figs && current.params[1] === 'g' ? current.params[2] : null }); else openScanner({ mode: 'add' }); return; }
    const path = b.dataset.nav;
    if (b.hasAttribute('data-space-go')) { go(path, { anim: 'space' }); return; }
    if (path === '/partner?love=1' && current && current.mod === Partner) { current.el.scrollTo({ top: 0, behavior: 'smooth' }); setTimeout(() => current.el.querySelector('[data-love]')?.focus(), 350); return; }
    const cp = current ? '/' + current.path.replace(/^\//, '').split('?')[0] : '';
    if (current && (cp === path || (!path.startsWith('/figs') && cp.startsWith(path)))) { current.el.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    go(path, { anim: 'fade' });
  });
}

// ---------- swipe left/right between the main pages (Home ↔ Library ↔ Notes ↔ You) ----------
const PAGES = ['home', 'library', 'notes', 'you'];
const PATHS = { home: '/home', library: '/library', notes: '/notes', you: '/you' };
const NO_SWIPE = 'input, textarea, select, [contenteditable], [data-drag], .handle, .swipe-card, .spines, .pile, .chips, .picks, .photo-strip, .seg, .help-phone, .crop-wrap, [data-noswipe], .sortable-ghost';
function scrollsSideways(el, stop) {
  for (let n = el; n && n !== stop; n = n.parentElement) {
    if (n.scrollWidth > n.clientWidth + 4) { const o = getComputedStyle(n).overflowX; if (o === 'auto' || o === 'scroll') return true; }
  }
  return false;
}
function wireSwipe() {
  const root = view();
  let st = null;
  root.addEventListener('touchstart', (e) => {
    st = null;
    if (e.touches.length !== 1 || isViewer() || !current || current.mod.deep || !PAGES.includes(current.mod.tab) || current.mod.tab !== tabOf(current.mod)) return;
    if (document.body.classList.contains('sheet-open') || scannerOpen()) return;
    const t = e.target;
    if (t.closest(NO_SWIPE) || scrollsSideways(t, current.el)) return;
    const x = e.touches[0].clientX;
    if (x < 18 || x > innerWidth - 18) return; // leave the screen edges to iOS
    st = { x, y: e.touches[0].clientY, t: Date.now(), dx: 0, lock: null, el: current.el, i: PAGES.indexOf(current.mod.tab) };
  }, { passive: true });
  root.addEventListener('touchmove', (e) => {
    if (!st) return;
    const dx = e.touches[0].clientX - st.x, dy = e.touches[0].clientY - st.y;
    if (!st.lock) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      st.lock = Math.abs(dx) > Math.abs(dy) * 1.4 ? 'x' : 'y';
      if (st.lock === 'x') { st.el.style.animation = 'none'; st.el.style.transition = 'none'; st.el.style.willChange = 'transform'; } // an entrance animation would pin the page in place
    }
    if (st.lock !== 'x') return;
    e.preventDefault();
    const nextExists = dx < 0 ? st.i < PAGES.length - 1 : st.i > 0;
    st.dx = nextExists ? dx : dx * 0.25; // rubber band at the ends
    st.el.style.transform = `translateX(${st.dx}px)`;
    st.el.style.opacity = String(1 - Math.min(0.35, Math.abs(st.dx) / innerWidth * 0.6));
  }, { passive: false });
  const end = () => {
    if (!st || st.lock !== 'x') { st = null; return; }
    const { dx, el, i, t } = st; st = null;
    const v = Math.abs(dx) / Math.max(1, Date.now() - t);
    const dir = dx < 0 ? 1 : -1;
    const target = PAGES[i + dir];
    if (target && (Math.abs(dx) > innerWidth * 0.28 || (v > 0.45 && Math.abs(dx) > 40))) {
      el.style.transition = 'transform .3s cubic-bezier(.2,.8,.2,1), opacity .3s';
      el.style.transform = `translateX(${dir > 0 ? '-' : ''}100%)`; el.style.opacity = '.4';
      haptic('select');
      go(PATHS[target], { anim: dir > 0 ? 'swipeL' : 'swipeR' });
    } else {
      el.style.transition = 'transform .35s cubic-bezier(.2,.8,.2,1), opacity .35s';
      el.style.transform = ''; el.style.opacity = '';
      setTimeout(() => { el.style.transition = ''; el.style.willChange = ''; }, 380);
    }
  };
  root.addEventListener('touchend', end);
  root.addEventListener('touchcancel', end);
}
// a page's own tab (Home, Library…) — deep pages like a book belong to a tab but aren't swipeable
function tabOf(mod) { return mod === Home ? 'home' : mod === Library ? 'library' : mod === Notes ? 'notes' : mod === You ? 'you' : null; }

async function boot() {
  await load();
  shell();
  wireSwipe();
  history.replaceState({ i: 0 }, '', location.hash || (isViewer() ? '#/partner' : '#/home'));
  // the anniversary welcome plays once, the next time the app opens after Dziugas resets it
  if (Intro.introPending() && !isViewer() && state.settings.onboarded) history.replaceState({ i: 0 }, '', '#/intro');
  // Shelfie always opens on Books
  else if (/^#\/figs\//.test(location.hash)) history.replaceState({ i: 0 }, '', '#/home');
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
    // love notes belong to the books side only — not the LPS / Sonny Angel pages, the camera or the welcome film
    if (space !== 'books' || /^#\/(figs|intro)/.test(location.hash) || document.body.classList.contains('intro-on') || e.target.closest('.space-row, .space-pill, .space-title, [data-space-go]')) return;
    if (!isViewer() && e.target.closest('button, a, [data-act], [data-go], .tab, [role=tab]')) maybeLove(e);
  }, true);
  render('fade');
  finishCoverWork();
  onCloud(() => { if (current && current.mod === Welcome && state.settings.onboarded) go(isViewer() ? '/partner' : '/home', { replace: true, anim: 'fade' }); else { setTab(current && current.mod.tab, current && current.mod.noTabs); refresh(); } });
  initCloud();
  // get the LPS and Sonny Angel catalogues ready and keep every figure picture on the phone, so those pages open instantly
  setTimeout(() => import('./figs-data.js').then((m) => { m.loadCatalogue('lps').catch(() => {}); m.loadCatalogue('sa').catch(() => {}); m.autoSavePictures(); }), 1200);
  // a tap on a notification opens the right screen
  if (navigator.serviceWorker) navigator.serviceWorker.addEventListener('message', (e) => { if (e.data && e.data.type === 'open' && e.data.url) { const h = e.data.url.split('#')[1]; if (h) go(h, { anim: 'fade' }); } });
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
