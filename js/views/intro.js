// The anniversary welcome: a little film for Austeja, then a tour of Shelfie.
// It plays once. Dziugas arms it from the secret page (tap the ♥ on You 5 times → "Reset to welcome").
import { esc } from '../ui.js';
import { confetti, sound } from '../feel.js';
import { KINDS } from '../figs-data.js';

export const noTabs = true;
export const refresh = false;
export const deep = true;

const KEY = 'shelfie-intro';
export const introPending = () => { try { return localStorage.getItem(KEY) === 'pending'; } catch (e) { return false; } };
export function armIntro() { try { localStorage.setItem(KEY, 'pending'); } catch (e) {} }
function doneIntro() { try { localStorage.setItem(KEY, 'done'); } catch (e) {} }

// the film is for Austeja, whatever name the app was set up with
const herName = () => 'Austeja';

const PAGES = [
  { id: 'ann', ms: 13500 },
  { id: 'welcome', ms: 9500 },
  { id: 'scan', video: 'scan', ms: 6200, rate: 1, step: 1, title: 'Scan your books', text: 'Tap the pink button and point at the barcode — Shelfie finds the book, cover and all.' },
  { id: 'swipe', video: 'swipe', ms: 9800, rate: 1.25, step: 2, title: 'Swipe to sort', text: 'Swipe right if you\'ve read it, left if not yet, and up if you want to read it next.' },
  { id: 'shelves', ms: 9500, step: 3, title: 'Your real shelves', text: 'Every shelf in the sitting room, just like it really is — spines, stacks, and covers facing out. Tap a shelf and the books behind pop up.' },
  { id: 'figs', ms: 10500, step: 4, title: 'Your LPS & Sonny Angels', text: 'Tap the title to switch collections. Snap a photo of a pet and Shelfie finds it — then watch each series fill up.' },
  { id: 'reward', video: 'reward', ms: 9800, rate: 1.3, step: 5, title: 'Our little deal', text: 'Read 3 books and I buy you a new one. Shelfie keeps count — and sneaks in a love note now and then 💌' },
  { id: 'end', ms: 0 },
];

export function render() {
  const name = esc(herName());
  return `<div class="intro" data-intro>
    <div class="i-sky" aria-hidden="true"><i class="b1"></i><i class="b2"></i><i class="b3"></i></div>
    <canvas class="i-petals" aria-hidden="true"></canvas>
    <div class="i-bars" aria-hidden="true">${PAGES.map(() => '<span><i></i></span>').join('')}</div>
    <div class="i-pages">${PAGES.map((p, i) => `<section class="ipage p-${p.id}" data-i="${i}" aria-hidden="true">${pageHTML(p, name)}</section>`).join('')}</div>
    <div class="i-hint" aria-hidden="true">Tap to continue</div>
    <div class="i-load" aria-hidden="true">♥</div>
  </div>`;
}

function pageHTML(p, name) {
  if (p.id === 'ann') return `
    <div class="ann">
      <svg class="ann-flower" viewBox="-100 -100 200 200" aria-hidden="true">
        <defs><radialGradient id="pet" cx="50%" cy="85%" r="90%"><stop offset="0" stop-color="#FF5C93"/><stop offset=".55" stop-color="#FF9DBF"/><stop offset="1" stop-color="#FFE0EA"/></radialGradient>
        <radialGradient id="pet2" cx="50%" cy="85%" r="90%"><stop offset="0" stop-color="#E73C7E"/><stop offset=".6" stop-color="#FF7FAE"/><stop offset="1" stop-color="#FFC6D9"/></radialGradient></defs>
        ${[0, 1, 2, 3, 4, 5, 6, 7].map((k) => `<g transform="rotate(${k * 45 + 22})"><path class="pt" style="--d:${0.15 + k * 0.07}s" d="M0 0 C -30 -30 -26 -78 0 -86 C 26 -78 30 -30 0 0 Z" fill="url(#pet)"/></g>`).join('')}
        ${[0, 1, 2, 3, 4, 5].map((k) => `<g transform="rotate(${k * 60})"><path class="pt" style="--d:${0.55 + k * 0.08}s" d="M0 0 C -22 -22 -20 -58 0 -64 C 20 -58 22 -22 0 0 Z" fill="url(#pet2)"/></g>`).join('')}
        ${[0, 1, 2, 3, 4].map((k) => `<g transform="rotate(${k * 72 + 36})"><path class="pt" style="--d:${0.95 + k * 0.08}s" d="M0 0 C -14 -14 -12 -36 0 -40 C 12 -36 14 -14 0 0 Z" fill="#D72F6E"/></g>`).join('')}
        <circle class="pt core" style="--d:1.35s" r="13" fill="#FFD36E"/>
      </svg>
      <svg class="ann-hi" viewBox="0 0 700 190" aria-label="Hi ${name}">
        <defs><linearGradient id="ink" x1="0" x2="1"><stop offset="0" stop-color="#C93C74"/><stop offset=".5" stop-color="#E8508C"/><stop offset="1" stop-color="#9B4FD0"/></linearGradient></defs>
        <text x="350" y="128" text-anchor="middle">Hi ${name}</text>
      </svg>
      <p class="ann-line"><span style="--d:0s">Happy</span> <span style="--d:.28s">anniversary,</span></p>
      <p class="ann-love">my love</p>
      <svg class="ann-heart" viewBox="0 0 100 92" aria-hidden="true"><path d="M50 88 C 18 66 4 48 4 30 C 4 14 16 4 30 4 C 40 4 46 10 50 17 C 54 10 60 4 70 4 C 84 4 96 14 96 30 C 96 48 82 66 50 88 Z"/></svg>
    </div>`;
  if (p.id === 'welcome') {
    const title = 'Welcome to Shelfie';
    return `<div class="wel">
      <div class="wel-aura" aria-hidden="true"></div>
      <div class="wel-stage">
        <div class="wel-orbit" aria-hidden="true"><span class="o1">📚</span><span class="o2"><img src="${KINDS.lps.icon}" alt=""></span><span class="o3"><img src="${KINDS.sa.icon}" alt=""></span><span class="o4">💌</span><span class="o5">⭐️</span></div>
        <div class="wel-logo"><img src="./icons/icon-512.png" alt=""><span class="wel-shine"></span></div>
      </div>
      <h1 class="wel-title">${[...title].map((ch, i) => `<span style="--d:${(1.1 + i * 0.045).toFixed(3)}s">${ch === ' ' ? '&nbsp;' : esc(ch)}</span>`).join('')}</h1>
      <p class="wel-by">made by the one and only</p>
      <div class="wel-sign"><svg viewBox="0 0 520 170" aria-label="Dziugas"><text x="260" y="112" text-anchor="middle">Dziugas</text><path class="wel-under" d="M120 140 C 200 122 300 122 372 136 C 388 139 396 128 404 120 C 410 113 420 113 422 121 C 424 113 434 113 438 121 C 442 131 426 141 413 150"/></svg></div>
    </div>`;
  }
  if (p.id === 'end') return `<div class="iend">
      <div class="iend-heart" aria-hidden="true">💗</div>
      <h1>That's everything, ${name}</h1>
      <p>Every bit of Shelfie was made just for you — your books, your shelves, your little pets and angels.</p>
      <p class="iend-sig">Happy anniversary. I love you. <b>— Dziugas</b></p>
      <button class="btn block iend-go" data-go-app>Open Shelfie ✨</button>
    </div>`;
  // the how-to pages
  let stage;
  if (p.video) stage = `<div class="d-phone"><video muted playsinline preload="auto" poster="./media/help/${p.video}.jpg" data-src="./media/help/${p.video}.mp4"></video><span class="d-glare"></span></div>`;
  else if (p.id === 'shelves') stage = shelvesDemo();
  else stage = figsDemo();
  return `<div class="demo">${stage}<div class="d-text"><span class="d-step">${p.step}</span><h2>${esc(p.title)}</h2><p>${esc(p.text)}</p></div></div>`;
}

function shelvesDemo() {
  const spines = ['#F4B6C8', '#C9B8EE', '#A9D4C2', '#F7D9A8', '#B8CFF0', '#E89AAE', '#F2C6E4', '#BFE3EA', '#F4B6C8', '#C9B8EE'];
  const covers = [['#2B2B2B', 'Penguin'], ['#F4B6C8', 'Love'], ['#C9B8EE', 'Moon'], ['#A9D4C2', 'Tea'], ['#F7D9A8', 'Sun']];
  return `<div class="d-phone d-draw"><div class="dshelf">
    <div class="dshelf-label">Upper shelf</div>
    <div class="dshelf-row spines">${spines.map((c, i) => `<i style="--c:${c};--h:${70 + ((i * 37) % 30)}px;--d:${0.2 + i * 0.06}s"></i>`).join('')}<span class="dpile" style="--d:.9s"><i style="--c:#F7D9A8"></i><i style="--c:#C9B8EE"></i><i style="--c:#F4B6C8"></i></span></div>
    <div class="dshelf-label">Bottom shelf · covers out</div>
    <div class="dshelf-row faces">${covers.map(([c, t], i) => i === 2 ? `<span class="dset" style="--d:${1.2 + i * 0.12}s">${Array.from({ length: 7 }, () => '<i></i>').join('')}</span>` : `<span class="dface" style="--d:${1.2 + i * 0.12}s"><b class="back" style="--c:${spines[(i + 3) % 10]}"></b><b class="back b2" style="--c:${spines[(i + 6) % 10]}"></b><b class="front" style="--c:${c}">${t}</b></span>`).join('')}</div>
    <div class="dtap" aria-hidden="true"></div>
  </div></div>`;
}

function figsDemo() {
  return `<div class="d-phone d-draw"><div class="dfigs">
    <div class="dfigs-head"><b>Series 4</b><span data-dn>0 / 9</span></div>
    <span class="fbar"><i data-dbar style="width:0%"></i></span>
    <div class="dfigs-grid" data-dgrid></div>
  </div></div>`;
}
// fill the collections page with real figures (pictures need internet; icons are the fallback)
const DEMO_LPS = ['g7-225', 'g7-226', 'g7-227', 'g7-228', 'g7-229', 'g7-230', 'g7-231', 'g7-232', 'g7-233'];
async function fillFigs(root) {
  const grid = root.querySelector('[data-dgrid]'); if (!grid || grid._f) return; grid._f = 1;
  let items = [];
  try { const { loadCatalogue, imgURL } = await import('../figs-data.js'); const c = await loadCatalogue('lps'); items = DEMO_LPS.map((id) => c.byId[id]).filter(Boolean).map((it) => imgURL('lps', it, 200)); } catch (e) {}
  if (items.length < 9) items = Array.from({ length: 9 }, (_, i) => (i % 2 ? KINDS.sa.icon : KINDS.lps.icon));
  grid.innerHTML = items.map((src, i) => `<span style="--d:${(0.9 + i * 0.55).toFixed(2)}s"><img src="${src}" alt=""><em>✓</em></span>`).join('');
}

// ---------- the player ----------
let P = null;
export function mount(ctx) {
  const root = ctx.el.querySelector('[data-intro]');
  if (!root || root._b) return; root._b = 1;
  ctx.el.classList.add('intro-screen');
  document.body.classList.add('intro-on');
  const preview = ctx.query && ctx.query.preview;
  const pages = [...root.querySelectorAll('.ipage')];
  const bars = [...root.querySelectorAll('.i-bars > span')];
  const hint = root.querySelector('.i-hint');
  if (P && P.root !== root) stopInstance(P);
  const me = { i: -1, t0: 0, left: 0, timer: 0, paused: false, root };
  P = me;
  const petals = startPetals(root.querySelector('.i-petals'));
  me.petals = petals;

  const show = (i) => {
    if (i < 0 || i >= PAGES.length) return;
    const prev = me.i;
    clearTimeout(me.timer); clearTimeout(me.hintT);
    hint.classList.remove('show');
    me.i = i;
    pages.forEach((el, k) => {
      const on = k === i;
      if (on) { el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); el.removeAttribute('aria-hidden'); }
      else { el.classList.remove('on'); el.setAttribute('aria-hidden', 'true'); el.classList.toggle('past', k < i); }
      const v = el.querySelector('video');
      if (v) { if (on) { if (!v.src) v.src = v.dataset.src; v.currentTime = 0; v.playbackRate = PAGES[k].rate || 1; v.play().catch(() => {}); } else v.pause(); }
    });
    bars.forEach((b, k) => { b.className = k < i ? 'done' : k === i ? 'now' : ''; const bi = b.querySelector('i'); bi.style.animation = 'none'; void bi.offsetWidth; bi.style.animation = ''; bi.style.animationDuration = (PAGES[k].ms || 1) + 'ms'; });
    root.dataset.page = PAGES[i].id;
    const p = PAGES[i];
    if (p.id === 'figs') fillFigs(pages[i]).then(() => runFigs(pages[i]));
    if (p.id === 'ann') { petals.mode('ann'); setTimeout(() => { if (me.i === i) petals.hearts(innerWidth / 2, innerHeight * 0.62); }, 7600); }
    else if (p.id === 'welcome') petals.mode('soft');
    else if (p.id === 'end') { petals.mode('ann'); setTimeout(() => confetti(0.5), 500); }
    else petals.mode('calm');
    if (p.ms) { me.left = p.ms; me.t0 = Date.now(); me.timer = setTimeout(next, p.ms); }
    me.hintT = setTimeout(() => { if (me.i === i && i < PAGES.length - 1) hint.classList.add('show'); }, Math.min(p.ms || 4000, i === 0 ? 9500 : 3500));
    if (prev !== -1 && i > prev) sound('soft');
  };
  const next = () => { if (me.dead) return; if (me.i < PAGES.length - 1) show(me.i + 1); };
  const prevPage = () => { if (me.i > 0) show(me.i - 1); else show(0); };
  me.show = show;

  // tap right → next, tap left → back, hold → pause (like stories)
  let down = null;
  root.addEventListener('pointerdown', (e) => {
    if (e.target.closest('[data-go-app]')) return;
    down = { x: e.clientX, y: e.clientY, t: Date.now() };
    me.holdT = setTimeout(() => pause(true), 260);
  });
  const up = (e) => {
    clearTimeout(me.holdT);
    if (!down) return;
    const dx = e.clientX - down.x, dt = Date.now() - down.t;
    const wasHold = me.paused;
    pause(false);
    const d = down; down = null;
    if (wasHold && dt > 260 && Math.abs(dx) < 30) return;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(e.clientY - d.y)) { if (dx < 0) next(); else prevPage(); return; }
    if (d.x < innerWidth * 0.3) prevPage(); else next();
  };
  root.addEventListener('pointerup', up);
  root.addEventListener('pointercancel', () => { clearTimeout(me.holdT); down = null; pause(false); });
  function pause(on) {
    if (on === me.paused) return;
    me.paused = on;
    root.classList.toggle('paused', on);
    const v = pages[me.i] && pages[me.i].querySelector('video');
    const p = PAGES[me.i];
    if (on) { clearTimeout(me.timer); me.left -= Date.now() - me.t0; v && v.pause(); }
    else if (p.ms) { me.t0 = Date.now(); me.timer = setTimeout(next, Math.max(400, me.left)); v && v.play().catch(() => {}); }
  }

  root.querySelector('[data-go-app]').addEventListener('click', (e) => {
    e.stopPropagation();
    if (!preview) doneIntro();
    confetti(1.4);
    sound('done');
    root.classList.add('leaving');
    setTimeout(() => { cleanup(me); import('../app.js').then((m) => m.go('/home', { replace: true, anim: 'space' })); }, 650);
  });

  // wait for the handwriting font so "Hi Austeja" draws properly
  const fontLink = document.querySelector('link[data-intro-font]') || (() => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.dataset.introFont = '1'; l.href = 'https://fonts.googleapis.com/css2?family=Great+Vibes&display=block'; document.head.appendChild(l); return l; })();
  const fontReady = Promise.race([document.fonts ? document.fonts.load('80px "Great Vibes"', 'Hi Austeja') : Promise.resolve(), new Promise((r) => setTimeout(r, 2600))]);
  fontReady.then(() => { root.classList.add('ready'); setTimeout(() => show(0), 350); });
  void fontLink;
}

function stopInstance(x) { x.dead = true; clearTimeout(x.timer); clearTimeout(x.hintT); clearTimeout(x.holdT); x.petals && x.petals.stop(); x.root.querySelectorAll('video').forEach((v) => v.pause()); }
function cleanup(x) {
  document.body.classList.remove('intro-on');
  if (x) stopInstance(x);
  if (P === x) P = null;
}
// leaving the film any other way (e.g. the back gesture) stops it too
export function unmountIntro() { if (P) cleanup(P); }

// the collection page: figures light up one by one
function runFigs(page) {
  const spans = [...page.querySelectorAll('.dfigs-grid span')];
  const n = page.querySelector('[data-dn]'), bar = page.querySelector('[data-dbar]');
  let k = 0;
  const step = () => {
    if (!P || !page.classList.contains('on')) return;
    if (k >= spans.length) { const r = page.querySelector('.dfigs').getBoundingClientRect(); confetti(0.6, { x: r.left + r.width / 2, y: r.top + r.height / 2 }); n.textContent = '9 / 9 🎉'; return; }
    spans[k].classList.add('got'); k++;
    n.textContent = k + ' / 9'; bar.style.width = (k / 9 * 100) + '%';
    setTimeout(step, 620);
  };
  spans.forEach((s) => s.classList.remove('got')); n.textContent = '0 / 9'; bar.style.width = '0%';
  setTimeout(step, 1200);
}

// ---------- falling petals, floating lights and heart bursts ----------
// Everything is drawn once into small pictures (sprites) and then only moved around each frame,
// which keeps the animation smooth on a phone.
function sprite(size, draw) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size); return c;
}
function startPetals(cv) {
  const x = cv.getContext('2d');
  let W = 0, H = 0, dpr = 1, raf = 0, alive = true, rate = 1, hidden = false;
  const parts = [], hearts = [];
  const resize = () => { dpr = Math.min(2, devicePixelRatio || 1); W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px'; };
  resize(); addEventListener('resize', resize);
  const COLS = ['#FFB3CB', '#FF8FB4', '#FFD0DE', '#F7A1C4', '#FFC2D4', '#E9B8F5', '#FFE1EA'];
  const S = 64;
  const PETALS = COLS.map((c) => sprite(S, (g, n) => {
    const s = n * 0.42; g.translate(n / 2, n / 2);
    g.fillStyle = c; g.beginPath(); g.moveTo(0, -s); g.bezierCurveTo(s * 0.9, -s * 0.7, s * 0.8, s * 0.6, 0, s); g.bezierCurveTo(-s * 0.8, s * 0.6, -s * 0.9, -s * 0.7, 0, -s); g.fill();
    g.globalAlpha = 0.45; g.fillStyle = '#fff'; g.beginPath(); g.ellipse(-s * 0.2, -s * 0.25, s * 0.18, s * 0.45, 0.3, 0, 6.3); g.fill();
  }));
  const LIGHT = sprite(S, (g, n) => { const r = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2); r.addColorStop(0, 'rgba(255,255,255,.95)'); r.addColorStop(1, 'rgba(255,220,235,0)'); g.fillStyle = r; g.fillRect(0, 0, n, n); });
  const HCOLS = ['#FF4D8D', '#FF7EB6', '#FFA6C9', '#E8508C', '#FFC2D9', '#C77DFF'];
  const HEARTS = HCOLS.map((c) => sprite(S, (g, n) => { const s = n * 0.44; g.translate(n / 2, n * 0.54); g.fillStyle = c; g.beginPath(); g.moveTo(0, s * 0.35); g.bezierCurveTo(-s * 1.1, -s * 0.35, -s * 0.45, -s * 1.15, 0, -s * 0.5); g.bezierCurveTo(s * 0.45, -s * 1.15, s * 1.1, -s * 0.35, 0, s * 0.35); g.fill(); }));
  const spawn = (top) => parts.push({
    x: Math.random() * W, y: top ? -20 - Math.random() * H * 0.2 : Math.random() * H, z: 0.45 + Math.random() * 0.9,
    r: 6 + Math.random() * 8, rot: Math.random() * 6.3, vr: (Math.random() - 0.5) * 0.05, sw: Math.random() * 6.3, c: (Math.random() * COLS.length) | 0, spin: Math.random() * 6.3,
    kind: Math.random() < 0.16 ? 'light' : 'petal',
  });
  for (let i = 0; i < 30; i++) spawn(false);
  let last = 0;
  const loop = (t) => {
    if (!alive) return;
    raf = requestAnimationFrame(loop);
    // move by real time passed, so a slow frame never makes the petals stutter or speed up
    const k = last ? Math.min(3, (t - last) / 16.7) : 1; last = t;
    x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, W, H);
    const want = Math.round(30 * rate);
    if (parts.length < want && Math.random() < 0.3 * k) spawn(true);
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.sw += 0.012 * k; p.rot += p.vr * k; p.spin += 0.03 * k;
      if (p.kind === 'light') {
        p.y -= (0.45 + p.z * 0.9) * 0.2 * k; p.x += Math.sin(p.sw) * 0.4 * p.z * k;
        const s = p.r * p.z * 4.4; x.globalAlpha = 0.45 + 0.3 * Math.sin(t / 700 + p.sw);
        x.drawImage(LIGHT, p.x - s / 2, p.y - s / 2, s, s);
        if (p.y < -60) parts.splice(i, 1);
      } else {
        p.y += (0.45 + p.z * 0.9) * k; p.x += Math.sin(p.sw) * 0.7 * p.z * k;
        const s = p.r * p.z * 2.4;
        x.globalAlpha = Math.min(1, 0.35 + p.z * 0.55);
        x.setTransform(dpr, 0, 0, dpr, p.x * dpr, p.y * dpr); x.rotate(p.rot); x.scale(1, Math.abs(Math.cos(p.spin)) * 0.7 + 0.3);
        x.drawImage(PETALS[p.c], -s / 2, -s / 2, s, s);
        x.setTransform(dpr, 0, 0, dpr, 0, 0);
        if (p.y > H + 30) parts.splice(i, 1);
      }
    }
    for (let i = hearts.length - 1; i >= 0; i--) {
      const h = hearts[i]; h.life += k; h.vy -= 0.02 * k; h.x += h.vx * k; h.y += h.vy * k; h.vx *= Math.pow(0.985, k);
      x.globalAlpha = h.life < 10 ? h.life / 10 : Math.max(0, 1 - (h.life - 10) / 110);
      const s = h.s * 2.6;
      x.setTransform(dpr, 0, 0, dpr, h.x * dpr, h.y * dpr); x.rotate(Math.sin(h.life / 14 + h.ph) * 0.3);
      x.drawImage(HEARTS[h.c], -s / 2, -s / 2, s, s);
      x.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (h.life > 120) hearts.splice(i, 1);
    }
    x.globalAlpha = 1;
  };
  raf = requestAnimationFrame(loop);
  const vis = () => { if (document.hidden) { hidden = true; cancelAnimationFrame(raf); } else if (hidden && alive) { hidden = false; last = 0; raf = requestAnimationFrame(loop); } };
  document.addEventListener('visibilitychange', vis);
  return {
    mode(m) { rate = m === 'ann' ? 1.1 : m === 'soft' ? 0.7 : 0.35; },
    hearts(cx, cy) {
      for (let i = 0; i < 40; i++) { const a = Math.random() * 6.3, sp = 1.5 + Math.random() * 5; hearts.push({ x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 2.5, s: 6 + Math.random() * 12, life: 0, ph: Math.random() * 6, c: (Math.random() * HCOLS.length) | 0 }); }
    },
    stop() { alive = false; cancelAnimationFrame(raf); removeEventListener('resize', resize); document.removeEventListener('visibilitychange', vis); },
  };
}
