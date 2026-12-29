// Feel: haptics, little sounds, confetti and the love notes.
import { state } from './store.js';

// ---------- haptics ----------
// Android: the Vibration API. iPhone: Safari has no vibration for websites. On iOS 17.4–26.4, toggling a hidden
// native switch gives a light system tap (only inside a real tap). Apple closed that trick in iOS 26.5, so on newer
// iPhones this quietly does nothing — real vibrations need an App Store version of Shelfie.
let iosSwitch = null;
function ensureSwitch() {
  if (iosSwitch) return iosSwitch;
  const label = document.createElement('label');
  label.setAttribute('aria-hidden', 'true');
  label.style.cssText = 'position:fixed;left:-200px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none';
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.setAttribute('switch', '');
  input.tabIndex = -1;
  label.appendChild(input);
  document.body.appendChild(label);
  iosSwitch = label;
  return label;
}
const PATTERNS = { light: [8], tap: [10], medium: [18], success: [12, 60, 22], heavy: [30], select: [6], warn: [20, 40, 20] };
// Vibrations are switched off: iPhones no longer let websites vibrate, so the setting was removed.
// Every place that used to vibrate still calls haptic(), so it's easy to bring back in an App Store version.
const HAPTICS_ON = false;
export function haptic(kind = 'tap') {
  if (!HAPTICS_ON) return;
  try {
    if (navigator.vibrate && !/iPhone|iPad|iPod/.test(navigator.userAgent)) { navigator.vibrate(PATTERNS[kind] || PATTERNS.tap); return; }
    const sw = ensureSwitch();
    sw.click();
    if (kind === 'success' || kind === 'heavy' || kind === 'warn') setTimeout(() => sw.click(), 90);
  } catch (e) { /* not supported */ }
}

// ---------- sounds (tiny, generated, no files) ----------
let actx = null;
function ctx() { if (!actx) { const A = window.AudioContext || window.webkitAudioContext; if (A) actx = new A(); } return actx; }
export function sound(kind = 'pop') {
  if (!state.settings.sounds) return;
  const a = ctx(); if (!a) return;
  if (a.state === 'suspended') a.resume();
  const now = a.currentTime;
  const notes = { pop: [[880, 0, 0.08]], scan: [[1046, 0, 0.07], [1568, 0.07, 0.1]], done: [[784, 0, 0.12], [988, 0.1, 0.12], [1318, 0.2, 0.22]], soft: [[660, 0, 0.06]] }[kind] || [[880, 0, 0.08]];
  for (const [f, start, dur] of notes) {
    const o = a.createOscillator(); const g = a.createGain();
    o.type = 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, now + start);
    g.gain.exponentialRampToValueAtTime(0.12, now + start + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
    o.connect(g); g.connect(a.destination);
    o.start(now + start); o.stop(now + start + dur + 0.02);
  }
}

// ---------- confetti ----------
const COLOURS = ['#FF3E8A', '#FF7EB6', '#FFC93C', '#7C5CFF', '#2EC4B6', '#FF8A3D', '#4CC9F0', '#F72585', '#B5179E', '#80ED99'];
const HIS_COLOURS = ['#2F5BEA', '#6F92F7', '#A9C0FF', '#2148CC', '#4CC9F0', '#FFC93C', '#FFFFFF'];
let confettiCanvas = null, parts = [], raf = 0;
export function confetti(power = 1, origin) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) power = Math.min(power, 0.4);
  if (!confettiCanvas) {
    confettiCanvas = document.createElement('canvas');
    confettiCanvas.className = 'confetti';
    document.body.appendChild(confettiCanvas);
  }
  const c = confettiCanvas, dpr = Math.min(2, devicePixelRatio || 1);
  c.width = innerWidth * dpr; c.height = innerHeight * dpr;
  const W = innerWidth, H = innerHeight;
  const bursts = origin ? [origin] : [{ x: 0, y: H * 0.95, dir: -1 }, { x: W, y: H * 0.95, dir: 1 }, { x: W / 2, y: H * 0.42, pop: true }];
  const his = document.body.classList.contains('mine'), palette = his ? HIS_COLOURS : COLOURS;
  const n = Math.round((his ? 60 : 110) * power);
  for (const o of bursts) {
    for (let i = 0; i < n; i++) {
      let vx, vy;
      if (o.pop || origin) { const a = Math.random() * Math.PI * 2; const sp = 4 + Math.random() * 9 * Math.sqrt(power); vx = Math.cos(a) * sp; vy = Math.sin(a) * sp - 4; }
      else { const a = (-Math.PI / 2) + o.dir * -(0.15 + Math.random() * 0.55); const sp = 13 + Math.random() * 11 * Math.sqrt(power); vx = Math.cos(a) * sp; vy = Math.sin(a) * sp; }
      parts.push({ x: o.x, y: o.y, vx, vy, r: 4 + Math.random() * 6, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, c: palette[(Math.random() * palette.length) | 0], shape: !his && Math.random() < 0.18 ? 'heart' : Math.random() < 0.5 ? 'rect' : 'circle', life: 0, tilt: Math.random() * 6 });
    }
  }
  if (!raf) loop();
}
function heart(x, s) {
  x.beginPath(); x.moveTo(0, s * 0.3);
  x.bezierCurveTo(-s, -s * 0.4, -s * 0.4, -s * 1.1, 0, -s * 0.45);
  x.bezierCurveTo(s * 0.4, -s * 1.1, s, -s * 0.4, 0, s * 0.3); x.fill();
}
function loop() {
  const c = confettiCanvas, x = c.getContext('2d'), dpr = c.width / innerWidth;
  x.setTransform(dpr, 0, 0, dpr, 0, 0);
  x.clearRect(0, 0, innerWidth, innerHeight);
  parts = parts.filter((p) => p.y < innerHeight + 40 && p.life < 420);
  for (const p of parts) {
    p.life++; p.vy += 0.28; p.vx *= 0.985; p.vy *= 0.985; p.x += p.vx + Math.sin(p.life / 12 + p.tilt) * 0.6; p.y += p.vy; p.rot += p.vr;
    x.save(); x.translate(p.x, p.y); x.rotate(p.rot); x.fillStyle = p.c;
    x.globalAlpha = p.life > 330 ? Math.max(0, (420 - p.life) / 90) : 1;
    if (p.shape === 'rect') { x.scale(1, Math.abs(Math.cos(p.life / 8 + p.tilt))); x.fillRect(-p.r / 2, -p.r, p.r, p.r * 2); }
    else if (p.shape === 'circle') { x.beginPath(); x.arc(0, 0, p.r / 2, 0, Math.PI * 2); x.fill(); }
    else heart(x, p.r * 1.1);
    x.restore();
  }
  if (parts.length) raf = requestAnimationFrame(loop);
  else { raf = 0; x.clearRect(0, 0, innerWidth, innerHeight); }
}

// ---------- love notes ----------
let lastLove = 0, tapsSince = 0;
export function maybeLove(ev) {
  const s = state.settings;
  if (!s.loveNotes || !s.loveMessages.length) return;
  if (document.body.classList.contains('scanning')) return;
  tapsSince++;
  const now = Date.now();
  if (now - lastLove < 25000) return; // never two in a row
  const chance = 1 / Math.max(2, s.loveRate || 15);
  if (Math.random() < chance || tapsSince > (s.loveRate || 15) * 3) {
    lastLove = now; tapsSince = 0;
    setTimeout(() => showLove(null, ev ? { x: ev.clientX, y: ev.clientY } : null), 260);
  }
}
let lastMsg = -1;
export function showLove(msg, at) {
  const list = state.settings.loveMessages;
  if (!msg) { let i; do { i = (Math.random() * list.length) | 0; } while (list.length > 1 && i === lastMsg); lastMsg = i; msg = list[i]; }
  const el = document.createElement('div');
  el.className = 'love-note';
  el.setAttribute('role', 'status');
  el.textContent = msg;
  document.body.appendChild(el);
  const half = Math.min(innerWidth - 24, el.offsetWidth || 260) / 2 + 12;
  const x = at && at.x ? Math.min(Math.max(at.x, half), innerWidth - half) : innerWidth / 2;
  const y = at && at.y ? Math.min(Math.max(at.y, 170), innerHeight - 160) : innerHeight * 0.45;
  el.style.left = x + 'px'; el.style.top = y + 'px';
  for (let i = 0; i < 9; i++) {
    const h = document.createElement('span');
    h.className = 'love-heart';
    h.textContent = ['❤', '💕', '💗', '💖'][i % 4];
    h.style.left = x + (Math.random() - 0.5) * 140 + 'px';
    h.style.top = y + 20 + Math.random() * 30 + 'px';
    h.style.animationDelay = i * 70 + 'ms';
    h.style.setProperty('--dx', (Math.random() - 0.5) * 80 + 'px');
    h.style.fontSize = 14 + Math.random() * 14 + 'px';
    document.body.appendChild(h);
    setTimeout(() => h.remove(), 2600);
  }
  haptic('light');
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => { el.classList.remove('show'); el.classList.add('hide'); }, 3200);
  setTimeout(() => el.remove(), 3900);
}

// A "send now" note from Dziugas: a big card in the middle of the screen, hearts and a little confetti.
// Resolves when she taps it away (or after a while), so several notes show one after another.
export function showLoveNow(text, from = 'Dziugas') {
  return new Promise((resolve) => {
    const wrap = document.createElement('div');
    wrap.className = 'love-now';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-label', 'Note from ' + from);
    const safe = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    wrap.innerHTML = `<div class="love-now-card"><div class="love-now-env">💌</div><div class="love-now-from">A note from ${safe(from)}</div><p class="love-now-text">${safe(text)}</p><button type="button" class="btn">Aww 🥰</button></div>`;
    document.body.appendChild(wrap);
    requestAnimationFrame(() => wrap.classList.add('show'));
    sound('done');
    setTimeout(() => confetti(0.6, { x: innerWidth / 2, y: innerHeight * 0.42 }), 350);
    let done = false;
    const close = () => {
      if (done) return; done = true;
      haptic('light');
      wrap.classList.remove('show');
      setTimeout(() => { wrap.remove(); resolve(); }, 420);
    };
    wrap.addEventListener('click', close);
    setTimeout(close, 15000);
  });
}
