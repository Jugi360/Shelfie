// Scanning a figure with the camera. Everything happens on the phone: the photo is compared with the
// fingerprints of every figure in the catalogue, and the closest few are shown to pick from.
import { esc, icon, openSheet, toast, promptSheet, shrinkImage } from './ui.js';
import { haptic, sound } from './feel.js';
import { KINDS, catalogue, loadCatalogue, findByNumber, search, figImg, owns, figState } from './figs-data.js';
import { loadModel, features, unpackIndex, rank, WEIGHTS } from './match.js';
import { wireTorch } from './torch.js';

let active = null;
const indexes = {};
function loadIndex(kind) {
  if (indexes[kind]) return indexes[kind];
  indexes[kind] = fetch(`./data/${kind}.idx?v=2`).then((r) => { if (!r.ok) throw new Error('index'); return r.arrayBuffer(); }).then(unpackIndex);
  indexes[kind].catch(() => { delete indexes[kind]; });
  return indexes[kind];
}
// warm everything up quietly so the first scan is quick
export function prepareScanning(kind) { loadCatalogue(kind).catch(() => {}); loadIndex(kind).catch(() => {}); return loadModel().catch(() => {}); }

export async function openFigScanner(kind, opts = {}) {
  if (active) return;
  const K = KINDS[kind];
  await loadCatalogue(kind).catch(() => null);
  const ready = prepareScanning(kind);
  const el = document.createElement('div');
  el.className = 'scanner figscan';
  el.innerHTML = `
    <video muted playsinline autoplay></video>
    <canvas class="figscan-still" aria-hidden="true"></canvas>
    <div class="scan-flash"></div>
    <div class="scan-top">
      <button class="icon-btn" data-x aria-label="Close">${icon.close}</button>
      <span class="scan-mode">Scan ${esc(K.noun === 'pet' ? 'an LPS' : 'a Sonny Angel')}</span>
      <button class="icon-btn" data-torch aria-label="Torch" style="visibility:hidden">${icon.torch}</button>
    </div>
    <div class="fig-frame"><span class="corner tl"></span><span class="corner tr"></span><span class="corner bl"></span><span class="corner br"></span><div class="fig-sweep"></div><div class="fig-sil"><img src="${K.icon}" alt=""></div></div>
    <div class="scan-hint" aria-live="polite"><b>Fill the frame with your ${esc(K.noun)}</b>A plain background (a table or a sheet of paper) works best</div>
    <div class="fig-status" aria-live="polite"></div>
    <div class="scan-bottom">
      <div class="fig-row">
        <button class="fig-side" data-lib aria-label="Choose a photo">${icon.grid}<span>Photos</span></button>
        <button class="shutter" data-shoot aria-label="Take photo"></button>
        ${K.hasNo ? `<button class="fig-side" data-num aria-label="Type the number"><b style="font-size:20px">#</b><span>Number</span></button>` : `<button class="fig-side" data-find aria-label="Search">${icon.search}<span>Search</span></button>`}
      </div>
    </div>`;
  document.body.appendChild(el);
  document.body.classList.add('scanning');
  requestAnimationFrame(() => el.classList.add('open'));
  const video = el.querySelector('video');
  const S = active = { el, kind, video, stopped: false, group: opts.group };
  const status = (html, busy) => { const s = el.querySelector('.fig-status'); s.innerHTML = html || ''; s.classList.toggle('show', !!html); el.classList.toggle('busy', !!busy); };
  const close = () => {
    if (S.stopped) return; S.stopped = true;
    try { S.torch && S.torch.off(); } catch (e) {}
    try { S.stream && S.stream.getTracks().forEach((t) => t.stop()); } catch (e) {}
    try { video.srcObject = null; } catch (e) {}
    el.classList.remove('open'); document.body.classList.remove('scanning');
    setTimeout(() => el.remove(), 360); active = null;
  };
  S.close = close;
  const xb = el.querySelector('[data-x]');
  xb.addEventListener('click', (e) => { e.stopPropagation(); haptic('select'); close(); });
  // a fallback for a busy moment: the close button also reacts as soon as a finger lifts
  xb.addEventListener('pointerup', (e) => { e.stopPropagation(); close(); });

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
    if (S.stopped) { stream.getTracks().forEach((t) => t.stop()); return; } // closed while the camera was starting
    S.stream = stream; video.srcObject = stream; video.setAttribute('playsinline', ''); await video.play().catch(() => {});
    const track = stream.getVideoTracks()[0];
    S.torch = wireTorch(el.querySelector('[data-torch]'), track);
    try { const caps = track.getCapabilities ? track.getCapabilities() : {}; if (caps.focusMode && caps.focusMode.includes('continuous')) await track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }); } catch (e) {}
  } catch (e) {
    status(e && e.name === 'NotAllowedError' ? 'Shelfie needs the camera to scan. Allow camera access in Settings → Safari → Camera — or choose a photo instead.' : 'The camera isn\'t available here — choose a photo instead.');
  }
  if (S.stopped) return;

  // first time: the figure finder downloads once (about 9 MB), then it's saved on the phone
  let warm = false;
  ready.then(() => { warm = true; });
  setTimeout(() => { if (!warm && !S.stopped && !S.busy) status('<span class="dots"></span> Getting the figure finder ready (only the first time)…'); }, 900);
  ready.then(() => { if (!S.busy && !S.stopped) status(''); });

  const run = async (source, w, h) => {
    if (S.busy) return; S.busy = true;
    status('<span class="dots"></span> Looking closely…', true);
    try {
      await ready;
      const [idx] = await Promise.all([loadIndex(kind), loadModel()]);
      const q = await features(source, w, h);
      const c = catalogue(kind);
      const ids = c.idxIds || c.items.map((x) => x.id); // the finder's fingerprints follow the original catalogue order
      let ranked = rank(q, idx, ids, WEIGHTS[kind]);
      // a little nudge towards the series she's scanning from or already collects
      const mine = new Set(Object.keys(figState(kind).own).map((id) => c.byId[id] && c.byId[id].g).filter(Boolean));
      ranked = ranked.slice(0, 60).map((r) => { const g = c.byId[r.id].g; return Object.assign(r, { score: r.score + (S.group && g === S.group ? 0.035 : 0) + (mine.has(g) ? 0.012 : 0) }); }).sort((a, b) => b.score - a.score);
      status('', false);
      S.busy = false;
      results(S, ranked, q.cut.canvas);
    } catch (err) {
      console.error(err);
      S.busy = false;
      status('Hmm, that didn\'t work — check the internet (needed once) and try again.', false);
    }
  };

  el.querySelector('[data-shoot]').onclick = () => {
    if (!video.videoWidth) { toast('The camera isn\'t ready yet'); return; }
    haptic('tap'); sound('soft');
    const fl = el.querySelector('.scan-flash'); fl.classList.remove('go'); void fl.offsetWidth; fl.classList.add('go');
    // crop to the square frame
    const r = frameRect(video, el.querySelector('.fig-frame'));
    const cv = el.querySelector('.figscan-still');
    cv.width = Math.round(r.w); cv.height = Math.round(r.h);
    cv.getContext('2d').drawImage(video, r.x, r.y, r.w, r.h, 0, 0, cv.width, cv.height);
    el.classList.add('frozen');
    run(cv, cv.width, cv.height);
  };
  el.querySelector('[data-lib]').onclick = () => {
    haptic('tap');
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
    inp.onchange = async () => {
      const f = inp.files && inp.files[0]; if (!f) return;
      const blob = await shrinkImage(f, 1000, 0.9);
      const img = new Image(); img.src = URL.createObjectURL(blob); await img.decode();
      const cv = el.querySelector('.figscan-still'); cv.width = img.naturalWidth; cv.height = img.naturalHeight; cv.getContext('2d').drawImage(img, 0, 0);
      el.classList.add('frozen', 'fromlib');
      run(img, img.naturalWidth, img.naturalHeight);
    };
    inp.click();
  };
  const nb = el.querySelector('[data-num]'); if (nb) nb.onclick = () => { haptic('tap'); numberSheet(kind, { onPick: (id) => pickedFromScan(S, id) }); };
  const fb = el.querySelector('[data-find]'); if (fb) fb.onclick = () => { haptic('tap'); findSheet(kind, { onPick: (id) => pickedFromScan(S, id) }); };
}

function frameRect(video, frameEl) {
  const vw = video.videoWidth, vh = video.videoHeight;
  const vr = video.getBoundingClientRect(), fr = frameEl.getBoundingClientRect();
  const scale = Math.max(vr.width / vw, vr.height / vh);
  const offX = (vw * scale - vr.width) / 2, offY = (vh * scale - vr.height) / 2;
  let x = (fr.left - vr.left + offX) / scale, y = (fr.top - vr.top + offY) / scale, w = fr.width / scale, h = fr.height / scale;
  x = Math.max(0, x); y = Math.max(0, y); w = Math.min(vw - x, w); h = Math.min(vh - y, h);
  return { x, y, w, h };
}

function unfreeze(S) { S.el.classList.remove('frozen', 'fromlib'); }

function pickedFromScan(S, id) {
  import('./views/figs.js').then((F) => {
    F.itemSheet(S.kind, id, { fromScan: true, onClose: null, onNot: () => {} });
    // after adding, close the camera so the celebration shows on top of the app
    const check = setInterval(() => { if (owns(S.kind, id)) { clearInterval(check); S.close(); } }, 200);
    setTimeout(() => clearInterval(check), 60000);
  });
}

// The best matches, biggest first. She taps the right one.
function results(S, ranked, cutCanvas) {
  const kind = S.kind; const c = catalogue(kind); const K = KINDS[kind];
  let groupFilter = '';
  const sh = openSheet(`<div class="fres">
      <div class="row gap"><span class="fres-shot"></span><div class="grow"><h2 class="sheet-title" style="margin:0">Is it one of these?</h2><p class="small muted">Tap the right ${esc(K.noun)} ✨</p></div></div>
      <div class="chips mt-s" data-gchips></div>
      <div class="fres-grid mt" data-res></div>
      <div class="row gap mt"><button class="btn ghost grow small" data-a="again">${icon.camera}<span>Try again</span></button><button class="btn ghost grow small" data-a="find">${icon.search}<span>${K.hasNo ? 'Number / search' : 'Search'}</span></button></div>
      <p class="tiny muted center mt-s">Tip: fill the frame and use a plain background for the best matches.</p></div>`, { label: 'Matches', tall: true, onClose: (r) => { if (r !== 'picked') unfreeze(S); } });
  const shot = sh.body.querySelector('.fres-shot');
  const im = document.createElement('img'); im.src = cutCanvas.toDataURL('image/jpeg', 0.8); im.alt = 'Your photo'; shot.appendChild(im);
  // which series show up in the top matches
  const topGroups = [...new Set(ranked.slice(0, 24).map((r) => c.byId[r.id].g))].slice(0, 6);
  const chips = sh.body.querySelector('[data-gchips]');
  const drawChips = () => { chips.innerHTML = [['', 'Best matches'], ...topGroups.map((g) => [g, c.groupById[g].name])].map(([g, n]) => `<button class="chip ${groupFilter === g ? 'on' : 'white'}" data-g="${g}">${esc(n)}</button>`).join(''); };
  const box = sh.body.querySelector('[data-res]');
  const draw = () => {
    const list = (groupFilter ? ranked.filter((r) => c.byId[r.id].g === groupFilter) : ranked).slice(0, groupFilter ? 18 : 9);
    box.innerHTML = list.map((r, i) => {
      const it = c.byId[r.id]; const g = c.groupById[it.g];
      return `<button class="fres-tile ${i === 0 && !groupFilter ? 'best' : ''} ${owns(kind, it.id) ? 'own' : ''}" data-id="${it.id}" style="--d:${i * 45}ms">
        ${i === 0 && !groupFilter ? '<span class="fres-best">Best match</span>' : ''}
        <span class="fres-img">${figImg(kind, it, 260)}</span>
        <span class="fres-txt"><b>${it.no ? esc(it.no) + ' ' : ''}${esc(it.name)}</b><span class="tiny muted">${esc(g ? g.name : '')}${owns(kind, it.id) ? ' · have it' : ''}</span></span></button>`;
    }).join('');
  };
  drawChips(); draw();
  sh.body.addEventListener('click', (e) => {
    const g = e.target.closest('[data-g]'); if (g) { groupFilter = g.dataset.g; haptic('select'); drawChips(); draw(); return; }
    const t = e.target.closest('[data-id]');
    if (t) { haptic('tap'); const id = t.dataset.id; sh.close('picked'); pickedOrBack(S, id, ranked, cutCanvas); return; }
    const a = e.target.closest('[data-a]'); if (!a) return;
    if (a.dataset.a === 'again') { sh.close(); }
    if (a.dataset.a === 'find') { sh.close('picked'); (K.hasNo ? numberSheet : findSheet)(kind, { onPick: (id) => pickedFromScan(S, id), onCancel: () => unfreeze(S) }); }
  });
}
function pickedOrBack(S, id, ranked, cutCanvas) {
  import('./views/figs.js').then((F) => {
    const sh = F.itemSheet(S.kind, id, { fromScan: true, onNot: () => results(S, ranked, cutCanvas) });
    const check = setInterval(() => { if (owns(S.kind, id)) { clearInterval(check); S.close(); } else if (sh && sh.closed && !document.querySelector('.fres')) { clearInterval(check); if (!S.stopped && !document.querySelector('.sheet-wrap')) unfreeze(S); } }, 200);
    setTimeout(() => clearInterval(check), 120000);
  });
}

// Type the number from the collector card or the bottom of the box.
export function numberSheet(kind, opts = {}) {
  const K = KINDS[kind];
  const sh = openSheet(`<h2 class="sheet-title">Find by number</h2><p class="small muted">It's on the collector card or the box, e.g. <b>225</b> or <b>#225</b>.</p>
    <label class="search mt"><b style="color:var(--accent)">#</b><input data-n inputmode="text" autocomplete="off" placeholder="225" enterkeyhint="search"></label>
    <div class="fres-grid mt" data-out></div>
    <button class="link mt" data-name style="display:block;margin:12px auto 0">Search by name instead</button>`, { label: 'Find by number', onClose: (r) => { if (r !== 'picked') opts.onCancel && opts.onCancel(); } });
  const inp = sh.body.querySelector('[data-n]'), out = sh.body.querySelector('[data-out]');
  setTimeout(() => inp.focus(), 350);
  const draw = () => {
    const v = inp.value.trim();
    const hit = findByNumber(kind, v);
    const list = hit ? [hit] : v ? search(kind, v).slice(0, 12) : [];
    out.innerHTML = list.map((it) => tileFor(kind, it)).join('') || (v ? `<p class="small muted" style="grid-column:1/-1;text-align:center">No ${esc(K.noun)} with that number in Series 3–6.</p>` : '');
  };
  inp.addEventListener('input', draw);
  sh.body.addEventListener('click', (e) => {
    const t = e.target.closest('[data-id]'); if (t) { sh.close('picked'); pick(kind, t.dataset.id, opts); return; }
    if (e.target.closest('[data-name]')) { sh.close('picked'); findSheet(kind, opts); }
  });
}
export function findSheet(kind, opts = {}) {
  const K = KINDS[kind];
  const sh = openSheet(`<h2 class="sheet-title">Search ${esc(K.short)}</h2>
    <label class="search mt-s">${icon.search}<input data-n autocomplete="off" placeholder="${K.hasNo ? 'e.g. panda, 225, series 4' : 'e.g. rabbit, strawberry'}" enterkeyhint="search"></label>
    <div class="fres-grid mt" data-out></div>`, { label: 'Search', tall: true, onClose: (r) => { if (r !== 'picked') opts.onCancel && opts.onCancel(); } });
  const inp = sh.body.querySelector('[data-n]'), out = sh.body.querySelector('[data-out]');
  setTimeout(() => inp.focus(), 350);
  inp.addEventListener('input', () => { const v = inp.value.trim(); out.innerHTML = v ? search(kind, v).slice(0, 30).map((it) => tileFor(kind, it)).join('') || '<p class="small muted" style="grid-column:1/-1;text-align:center">Nothing found</p>' : ''; });
  sh.body.addEventListener('click', (e) => { const t = e.target.closest('[data-id]'); if (t) { sh.close('picked'); pick(kind, t.dataset.id, opts); } });
}
function tileFor(kind, it) {
  const c = catalogue(kind); const g = c.groupById[it.g];
  return `<button class="fres-tile ${owns(kind, it.id) ? 'own' : ''}" data-id="${it.id}"><span class="fres-img">${figImg(kind, it, 260)}</span><span class="fres-txt"><b>${it.no ? esc(it.no) + ' ' : ''}${esc(it.name)}</b><span class="tiny muted">${esc(g ? g.name : '')}${owns(kind, it.id) ? ' · have it' : ''}</span></span></button>`;
}
function pick(kind, id, opts) {
  haptic('tap');
  if (opts.onPick) { opts.onPick(id); return; }
  import('./views/figs.js').then((F) => F.itemSheet(kind, id, { fromScan: true }));
}
