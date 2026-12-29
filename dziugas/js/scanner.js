// The camera: barcode scanning (single, continuous, shelf-by-shelf) and guided shelf photos.
import { wireTorch } from './torch.js';
import { state, findByISBN, addBook, placeBookOnShelf, shelfPath, book as getBook, addCollection, addToCollection, updateCollection, setStatus, collectionBooks, notesFor, deleteBook, inMine } from './store.js';
import { lookupISBN, normaliseISBN, isValidISBN13 } from './lookup.js';
import { processCover } from './covers.js';
import { haptic, sound } from './feel.js';
import { esc, icon, coverHTML, hydratePhotos, toast, promptSheet, confirmSheet, plural, shortTitle } from './ui.js';
import { addFlowSheet, searchSheet, manualBookSheet } from './sheets.js';
import { seriesStartSheet, seriesDoneSheet, guessSeriesName, numberFromTitle } from './series.js';

let active = null;

function loadZXing() {
  if (window.ZXing) return Promise.resolve(window.ZXing);
  return new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = './vendor/zxing.min.js';
    s.onload = () => res(window.ZXing); s.onerror = rej; document.head.appendChild(s);
  });
}

async function startCamera(video) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('nocam');
  const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
  video.srcObject = stream;
  video.setAttribute('playsinline', ''); video.muted = true;
  await video.play().catch(() => {});
  const track = stream.getVideoTracks()[0];
  try { const caps = track.getCapabilities ? track.getCapabilities() : {}; if (caps.focusMode && caps.focusMode.includes('continuous')) await track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }); } catch (e) {}
  return { stream, track };
}

// Map the on-screen frame to the matching area of the camera picture (the video fills the screen with object-fit: cover).
function cropRect(video, frameEl) {
  const vw = video.videoWidth, vh = video.videoHeight;
  const vr = video.getBoundingClientRect(), fr = frameEl.getBoundingClientRect();
  const scale = Math.max(vr.width / vw, vr.height / vh);
  const dispW = vw * scale, dispH = vh * scale;
  const offX = (dispW - vr.width) / 2, offY = (dispH - vr.height) / 2;
  const pad = 0.12;
  let x = (fr.left - vr.left + offX) / scale, y = (fr.top - vr.top + offY) / scale;
  let w = fr.width / scale, h = fr.height / scale;
  x -= w * pad; y -= h * pad; w *= 1 + pad * 2; h *= 1 + pad * 2;
  x = Math.max(0, x); y = Math.max(0, y); w = Math.min(vw - x, w); h = Math.min(vh - y, h);
  return { x, y, w, h };
}

export async function openScanner(opts = {}) {
  if (active) return;
  const mode = opts.mode || 'add'; // add | bulk | shelf | photo
  // iPhone only allows the tilt sensor if we ask right inside the tap
  let orientPerm = null;
  if (mode === 'photo' && window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === 'function') {
    orientPerm = DeviceOrientationEvent.requestPermission().catch(() => 'denied');
  }
  const el = document.createElement('div');
  el.className = 'scanner';
  const shelfInfo = opts.shelfId ? shelfPath(opts.shelfId) : null;
  const title = mode === 'shelf' && shelfInfo ? `${shelfInfo.room ? shelfInfo.room.name + ' · ' : ''}${shelfInfo.shelf.name}` : mode === 'photo' ? 'Shelf photo' : opts.collect ? 'Books for her' : 'Scan a book';
  el.innerHTML = `
    <video muted playsinline autoplay></video>
    <div class="scan-flash"></div>
    <div class="scan-top">
      <button class="icon-btn" data-x aria-label="Close">${icon.close}</button>
      <span class="scan-mode">${esc(title)}</span>
      <button class="icon-btn" data-torch aria-label="Torch" style="visibility:hidden">${icon.torch}</button>
    </div>
    ${mode === 'photo' ? `
      <div class="level" aria-hidden="true"><i></i></div>
      <div class="guide-lines"><span>Fit one shelf between the lines</span></div>
      <div class="scan-bottom"><p class="center small" style="opacity:.85">Stand back until the whole shelf (or half of a long one) fits. Hold the phone level.</p><button class="shutter" data-shoot aria-label="Take photo"></button></div>
    ` : `
      <div class="scan-frame"><span class="corner tl"></span><span class="corner tr"></span><span class="corner bl"></span><span class="corner br"></span><div class="ghost-bars" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div><div class="laser"></div></div>
      <div class="scan-hint" aria-live="polite"><b>${mode === 'shelf' ? 'Left to right ✨' : 'Find the barcode'}</b>${mode === 'shelf' ? 'Scan each book in order, then put it back' : 'It\'s on the back cover — fit it inside the frame'}</div>
      <div class="scan-msg" role="alert"></div>
      <div class="scan-bottom">
        <div class="scan-feed" aria-live="polite"></div>
        ${mode === 'shelf' || opts.single || inMine() ? '' : '<div data-series></div>'}
        <div class="scan-actions">
          ${mode === 'shelf' || opts.collect || inMine() ? '' : `<button class="btn small ${mode === 'bulk' ? 'on' : ''}" data-bulk>${icon.layers}<span>Non-stop</span></button>`}
          <button class="btn small" data-type>${icon.keyboard}<span>Type ISBN</span></button>
          ${mode === 'shelf' ? '' : `<button class="btn small" data-search>${icon.search}<span>Search</span></button>`}
        </div>
      </div>`}`;
  document.body.appendChild(el);
  document.body.classList.add('scanning');
  requestAnimationFrame(() => el.classList.add('open'));
  const video = el.querySelector('video');
  const S = active = { orientPerm, el, mode, video, paused: false, stopped: false, lastCode: '', lastAt: 0, added: 0, shelfId: opts.shelfId, onPhoto: opts.onPhoto, onDone: opts.onDone, collect: opts.collect, series: null, work: null };

  const close = () => {
    if (S.stopped) return; S.stopped = true;
    try { S.torch && S.torch.off(); } catch (e) {}
    try { S.stream && S.stream.getTracks().forEach((t) => t.stop()); } catch (e) {}
    window.removeEventListener('deviceorientation', S.orient);
    el.classList.remove('open');
    document.body.classList.remove('scanning');
    setTimeout(() => el.remove(), 360);
    active = null;
    if (S.series) { const ser = S.series; Promise.resolve(S.work).catch(() => {}).then(() => { if (ser.ids.length) finishSeries(ser); }); } // name and order it, even if she just closed the camera
    else if (S.added && mode !== 'photo' && !S.collect) toast(`${S.added} book${S.added > 1 ? 's' : ''} added 📚`);
    S.onDone && S.onDone(S.added);
  };
  S.close = close;
  el.querySelector('[data-x]').onclick = () => { haptic('select'); close(); };

  try {
    const cam = await startCamera(video);
    if (S.stopped || !document.body.contains(el)) { cam.stream.getTracks().forEach((t) => t.stop()); return; }
    S.stream = cam.stream; S.track = cam.track;
    S.torch = wireTorch(el.querySelector('[data-torch]'), cam.track);
  } catch (e) {
    const msg = el.querySelector('.scan-msg') || el.querySelector('.scan-bottom');
    const text = e && e.name === 'NotAllowedError' ? 'Shelfie needs the camera to scan. Allow camera access in Settings → Safari → Camera, then try again.' : 'The camera isn\'t available here. You can type the ISBN or search instead.';
    if (msg.classList.contains('scan-msg')) { msg.innerHTML = `<p>${esc(text)}</p>`; msg.classList.add('show'); }
    else msg.insertAdjacentHTML('afterbegin', `<p class="center">${esc(text)}</p>`);
  }
  if (S.stopped) return;

  if (mode === 'photo') return photoMode(S);

  // buttons
  const bulkBtn = el.querySelector('[data-bulk]');
  S.hint = hint;
  const sBox = el.querySelector('[data-series]');
  if (sBox) {
    sBox.onclick = (e) => {
      if (e.target.closest('[data-series-on]')) { haptic('tap'); askSeries(S); }
      if (e.target.closest('[data-series-done]')) { haptic('tap'); endSeries(S); }
    };
    seriesBar(S);
    if (opts.seriesId && state.collections[opts.seriesId]) startSeries(S, { id: opts.seriesId });
    else if (opts.askSeries) askSeries(S);
  }
  if (bulkBtn) bulkBtn.onclick = () => { S.mode = S.mode === 'bulk' ? 'add' : 'bulk'; bulkBtn.classList.toggle('on', S.mode === 'bulk'); haptic('tap'); hint(S.mode === 'bulk' ? 'Non-stop mode: books are added as "to sort" — swipe them later' : 'Find the barcode', S.mode === 'bulk' ? 'Scan, scan, scan 💨' : null); };
  el.querySelector('[data-type]').onclick = async () => {
    S.paused = true; haptic('tap');
    const v = await promptSheet({ title: 'Type the ISBN', label: 'The number under the barcode (10 or 13 digits)', type: 'number', yes: 'Look it up' });
    if (v) { const isbn = normaliseISBN(v); if (isbn) { S.work = handleCode(S, isbn, true); await S.work; if (S.mode !== 'add') S.paused = false; } else { toast('That number doesn\'t look like an ISBN'); S.paused = false; } }
    else S.paused = false;
  };
  const sb = el.querySelector('[data-search]');
  if (sb && S.collect) sb.onclick = () => { S.paused = true; haptic('tap'); S.collect.search({ onClose: () => { S.paused = false; }, done: (d, r) => { S.paused = false; if (d) collected(S, d, r); } }); };
  else if (sb) sb.onclick = () => { S.paused = true; haptic('tap'); searchSheet({ onClose: () => { S.paused = false; }, onAdded: (b) => { S.added++; if (S.series) joinSeries(S, S.series, b, true); }, onOwned: S.series ? (b) => joinSeries(S, S.series, b, false) : null }); };

  // decoding loop
  const frame = el.querySelector('.scan-frame');
  const canvas = document.createElement('canvas');
  const cx = canvas.getContext('2d', { willReadFrequently: true });
  let detector = null, Z = null, reader = null;
  if ('BarcodeDetector' in window) { try { const f = await BarcodeDetector.getSupportedFormats(); if (f.includes('ean_13')) detector = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a'] }); } catch (e) {} }
  if (!detector) {
    try {
      Z = await loadZXing();
      reader = new Z.MultiFormatReader();
      const hints = new Map();
      hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.EAN_13, Z.BarcodeFormat.EAN_8, Z.BarcodeFormat.UPC_A]);
      hints.set(Z.DecodeHintType.TRY_HARDER, true);
      reader.setHints(hints);
    } catch (e) { console.warn('zxing failed', e); }
  }
  let lastTick = 0;
  const tick = async (t) => {
    if (S.stopped) return;
    requestAnimationFrame(tick);
    if (S.paused || S.busy || !video.videoWidth || t - lastTick < 110) return;
    lastTick = t; S.busy = true;
    try {
      const r = cropRect(video, frame);
      const outW = Math.min(1000, Math.max(640, r.w)); const outH = Math.round(outW * r.h / r.w);
      canvas.width = outW; canvas.height = outH;
      cx.drawImage(video, r.x, r.y, r.w, r.h, 0, 0, outW, outH);
      let code = null;
      if (detector) { const res = await detector.detect(canvas); if (res && res[0]) code = res[0].rawValue; }
      else if (reader) {
        try {
          const src = new Z.HTMLCanvasElementLuminanceSource(canvas);
          const bmp = new Z.BinaryBitmap(new Z.HybridBinarizer(src));
          code = reader.decodeWithState(bmp).getText();
        } catch (e) { reader.reset && reader.reset(); }
      }
      if (code) await onCode(S, code);
    } catch (e) { /* keep scanning */ }
    S.busy = false;
  };
  requestAnimationFrame(tick);

  function hint(text, title) { const h = el.querySelector('.scan-hint'); if (h) h.innerHTML = (title ? `<b>${esc(title)}</b>` : '') + esc(text); }
}

async function onCode(S, raw) {
  let code = String(raw).replace(/\D/g, '');
  if (code.length === 12) code = '0' + code; // UPC-A
  const now = Date.now();
  if (code === S.lastCode && now - S.lastAt < 3500) return;
  S.lastCode = code; S.lastAt = now;
  if (!isValidISBN13(code) || !/^97[89]/.test(code)) {
    haptic('warn');
    S.hint && S.hint('That barcode isn\'t a book\'s ISBN. Look for the one that starts with 978 or 979 (sometimes inside the cover).', 'Hmm, not a book barcode');
    return;
  }
  S.work = handleCode(S, code);
  await S.work;
}

async function handleCode(S, isbn, typed) {
  const el = S.el;
  const frame = el.querySelector('.scan-frame');
  frame && frame.classList.add('hit');
  const flash = el.querySelector('.scan-flash'); flash.classList.remove('go'); void flash.offsetWidth; flash.classList.add('go');
  haptic('success'); sound('scan');
  setTimeout(() => frame && frame.classList.remove('hit'), 700);

  if (S.collect) return collectBook(S, isbn);
  const existing = findByISBN(isbn);
  if (S.series) return scanIntoSeries(S, S.series, isbn, existing);
  const continuous = S.mode === 'bulk' || S.mode === 'shelf';

  if (continuous) {
    let b = existing;
    let isNew = false;
    if (!b) {
      let data = null, offline = false;
      try { data = await lookupISBN(isbn); } catch (e) { offline = true; }
      b = addBook(Object.assign({ isbn, status: 'unsorted' }, data || { title: offline ? 'Book ' + isbn : 'Unknown book', pendingLookup: offline }));
      if (!data && !offline) b.unknown = true;
      processCover(b.id);
      S.added++; isNew = true;
    }
    if (S.mode === 'shelf') placeBookOnShelf(b.id, S.shelfId);
    feed(S, b, isNew ? (S.mode === 'shelf' ? 'Added + placed' : 'Added') : (S.mode === 'shelf' ? 'Placed' : 'Already yours ♥'));
    if (S.mode === 'shelf') { const n = state.shelves[S.shelfId].bookIds.length; S.hint(`Book ${n} on this shelf. Next one!`, isNew ? 'Got it ✨' : getBook(b.id).title); }
    else S.hint(existing ? 'You already have this one — skipped' : 'Added to "to sort". Next!', existing ? 'Already on your shelf ♥' : 'Got it ✨');
    return;
  }

  S.paused = true;
  let data = null, offline = false;
  if (!existing) {
    S.hint && S.hint('Looking it up…', 'Found a barcode!');
    try { data = await lookupISBN(isbn); } catch (e) { offline = true; }
  }
  const done = (added) => {
    if (added) S.added++;
    S.paused = false; S.lastCode = isbn; S.lastAt = Date.now();
    S.hint && S.hint('It\'s on the back cover — fit it inside the frame', added ? `Added${inMine() ? '.' : ' ♥'} Scan another?` : 'Find the barcode');
  };
  if (existing) return addFlowSheet({ existing, onClose: () => done(false), scanner: S });
  if (offline) {
    const b = addBook({ isbn, title: 'Book ' + isbn, pendingLookup: true, status: inMine() ? 'unread' : 'unsorted' });
    toast('You\'re offline — saved it, details will fill in later');
    return done(!!b);
  }
  if (!data) return manualBookSheet({ isbn, onClose: (added, owned) => { if (owned) addFlowSheet({ existing: owned, onClose: () => done(false), scanner: S }); else done(added); } });
  addFlowSheet({ data, onClose: (added) => done(added), scanner: S });
}

// ---------- Dziugas scanning books for her (they go in his list, not in this phone's library) ----------
async function collectBook(S, isbn) {
  S.hint('Looking it up…', 'Found a barcode!');
  let data = null;
  try { data = await lookupISBN(isbn); } catch (e) { data = { title: 'Book ' + isbn, authors: [] }; } // no signal: her phone looks it up
  if (S.stopped) return;
  if (data) { collected(S, Object.assign({}, data, { isbn }), S.collect.put(Object.assign({}, data, { isbn }))); return; }
  S.paused = true;
  S.hint('Search for it by its title', 'That one isn\'t in the book lists');
  S.collect.search({ barcode: isbn, onClose: () => { S.paused = false; S.lastCode = isbn; S.lastAt = Date.now(); }, done: (d, r) => { S.paused = false; if (d) collected(S, d, r); } });
}
function collected(S, d, r) {
  if (r !== 'listed') { S.added++; feed(S, Object.assign({ id: 'g' + S.added }, d), r === 'hers' ? 'Already hers' : 'In your list'); }
  haptic(r === 'added' ? 'success' : 'warn');
  S.hint(r === 'added' ? `${plural(S.added, 'book')} so far. Next one!` : `“${d.title}”`, r === 'added' ? 'Got it ✨' : r === 'hers' ? 'She already has this one ♥' : 'Already in your list');
}

// ---------- scanning a series ----------
// S.series = { id, name, auto, ids, fresh } — the series itself is only made once the first book is in.
function seriesBar(S) {
  const box = S.el.querySelector('[data-series]'); if (!box) return;
  const ser = S.series;
  if (!ser) { box.innerHTML = `<button class="series-btn" data-series-on>${icon.books}<span>Scan a series</span></button>`; return; }
  const c = ser.id && state.collections[ser.id];
  box.innerHTML = `<div class="series-bar"><span class="sw" style="background:${esc(c ? c.color : '#F9D9E3')}">${ser.ids.length}</span><span class="grow"><b>${esc(c ? c.name : ser.name || 'New series')}</b><span>${ser.ids.length ? plural(ser.ids.length, 'book') + ' scanned' : c ? `${collectionBooks(c.id).length} of ${c.total} in here so far` : 'Scan the first book'}</span></span><button class="btn small" data-series-done>${ser.ids.length ? 'Done' : 'Cancel'}</button></div>`;
}

function askSeries(S) {
  S.paused = true;
  seriesStartSheet({ onStart: (what) => startSeries(S, what), onClose: () => { S.paused = false; } });
}

function startSeries(S, { id = null, name = '' }) {
  S.series = { id, name, auto: !id && !name, ids: [], fresh: [], back: S.mode };
  S.mode = 'series'; S.paused = false; S.lastAt = Date.now(); // a moment to move the last book away
  S.el.classList.add('in-series');
  const c = id && state.collections[id];
  S.hint(c ? 'Every book you scan goes in here' : 'Then keep going — they all go in the same series', c ? c.name : 'Scan book 1');
  seriesBar(S);
}

async function endSeries(S) {
  if (S.ending) return; S.ending = true; S.paused = true;
  try { await S.work; } catch (e) {} // a book may still be looking itself up
  S.ending = false;
  if (S.stopped) return; // she closed the camera meanwhile, which finishes the series too
  const ser = S.series;
  S.series = null; S.mode = ser.back;
  S.el.classList.remove('in-series');
  seriesBar(S);
  const f = S.el.querySelector('.scan-feed'); if (f) f.innerHTML = '';
  const ready = () => { S.paused = false; S.lastAt = Date.now(); S.hint && S.hint('It\'s on the back cover — fit it inside the frame', ser.ids.length ? 'Saved ♥ Scan another?' : 'Find the barcode'); };
  if (ser.ids.length) finishSeries(ser, ready); else ready();
}
function finishSeries(ser, onClose) { seriesDoneSheet({ cid: ser.id, ids: ser.ids.slice(), fresh: ser.fresh.slice(), onClose }); }

async function scanIntoSeries(S, ser, isbn, existing) {
  if (existing) return joinSeries(S, ser, existing, false);
  S.hint('Looking it up…', 'Found a barcode!');
  let data = null, offline = false;
  try { data = await lookupISBN(isbn); } catch (e) { offline = true; }
  if (!data && !offline && !S.stopped) { // not in the databases: she types the title, and it still joins the series
    S.paused = true;
    const [b, owned] = await new Promise((r) => manualBookSheet({ isbn, onClose: (...x) => r(x) }));
    S.paused = !!S.ending;
    if (owned) return joinSeries(S, ser, owned, false);
    if (b) { S.added++; return joinSeries(S, ser, b, true); }
    S.hint('Skipped that one. Scan the next book', 'No problem'); return;
  }
  const b = addBook(Object.assign({ isbn, status: 'unsorted' }, data || { title: offline ? 'Book ' + isbn : 'Unknown book', pendingLookup: offline }));
  processCover(b.id);
  S.added++;
  return joinSeries(S, ser, b, true);
}

async function joinSeries(S, ser, b, isNew) {
  const say = (text, title) => { if (!S.stopped && S.hint) S.hint(text, title); };
  if (ser.id && !state.collections[ser.id]) { ser.id = null; }
  if (ser.id && b.collectionId === ser.id && b.collectionNo) {
    const found = b.status === 'wishlist' && !isNew; // it was on the wishlist, and now it's in her hands
    if (found) { setStatus(b.id, 'unsorted'); ser.fresh.push(b.id); }
    if ((found || isNew) && !ser.ids.includes(b.id)) { ser.ids.push(b.id); if (!S.stopped) feed(S, b, `No. ${b.collectionNo}`, state.collections[ser.id]); }
    seriesBar(S); say(`It's No. ${b.collectionNo}. Scan the next one`, found ? 'The missing one! 🎉' : isNew ? 'Got it ✨' : 'Already in this series ♥'); return;
  }
  const other = b.collectionId && b.collectionId !== ser.id && state.collections[b.collectionId];
  if (other && isNew) { say(`It went in ${other.name}. Scan the next one`, 'Got it ✨'); return; } // she chose that herself while adding it
  if (other) { // a book lives in one collection at a time, so never move it without asking
    S.paused = true;
    const move = await confirmSheet({ title: `Move it from ${other.name}?`, text: `“${b.title}” is already in ${other.name}. A book can only be in one at a time.`, yes: 'Move it', no: 'Leave it' });
    S.paused = !!S.ending;
    if (!move) { say('Left where it was. Scan the next one', 'Okay'); return; }
  }
  if (b.status === 'wishlist' && !isNew) { setStatus(b.id, 'unsorted'); ser.fresh.push(b.id); } // it's in her hands now
  const list = () => ser.ids.map(getBook).filter(Boolean);
  if (!ser.id) ser.id = addCollection({ name: ser.name || guessSeriesName([b]), kind: 'series', total: 1 }).id;
  const c = state.collections[ser.id];
  let no = c.kind === 'series' ? numberFromTitle(b) : null;
  // a missing book she wrote on the wishlist by name: the real one takes its place
  const flat = (t) => String(t).toLowerCase().replace(/^(the|a|an) /, '').replace(/[^\p{L}\p{N}]/gu, '');
  const wish = collectionBooks(ser.id).find((x) => x.id !== b.id && x.status === 'wishlist' && !x.isbn && flat(x.title) === flat(b.title) && !notesFor(x.id).length);
  if (wish) { no = wish.collectionNo; deleteBook(wish.id); }
  const n = addToCollection(b.id, ser.id, no);
  ser.ids.push(b.id);
  if (isNew && b.status === 'unsorted') ser.fresh.push(b.id);
  if (ser.auto) updateCollection(ser.id, { name: guessSeriesName(list()) });
  if (!S.stopped) { feed(S, b, `No. ${n}`, c); seriesBar(S); }
  say(`“${b.title}” is No. ${n}. Scan the next one`, 'Got it ✨');
}

function feed(S, b, label, coll) {
  const f = S.el.querySelector('.scan-feed'); if (!f) return;
  const d = document.createElement('div');
  d.className = 'sf';
  d.innerHTML = `${coverHTML(b)}<span>${esc(label)} · ${esc(coll ? shortTitle(b, coll) : b.title)}</span>`;
  f.prepend(d);
  hydratePhotos(d);
  while (f.children.length > 12) f.lastChild.remove();
}

// ---------- guided shelf photo ----------
function photoMode(S) {
  const el = S.el, video = S.video;
  const level = el.querySelector('.level');
  S.orient = (e) => {
    if (e.gamma == null) return;
    // portrait: gamma is left/right tilt
    const tilt = Math.max(-20, Math.min(20, e.gamma));
    level.querySelector('i').style.transform = `translateX(${tilt * 2.6}px)`;
    level.classList.toggle('ok', Math.abs(tilt) < 2.5);
  };
  const startOrient = () => window.addEventListener('deviceorientation', S.orient);
  if (S.orientPerm) S.orientPerm.then((p) => { if (p === 'granted') startOrient(); else level.style.display = 'none'; });
  else if (window.DeviceOrientationEvent && 'ondeviceorientation' in window) startOrient(); else level.style.display = 'none';

  el.querySelector('[data-shoot]').onclick = async () => {
    if (!video.videoWidth) { toast('Camera not ready yet'); return; }
    haptic('medium'); sound('pop');
    const flash = el.querySelector('.scan-flash'); flash.classList.remove('go'); void flash.offsetWidth; flash.classList.add('go');
    const c = document.createElement('canvas');
    const max = 1800, sc = Math.min(1, max / Math.max(video.videoWidth, video.videoHeight));
    c.width = Math.round(video.videoWidth * sc); c.height = Math.round(video.videoHeight * sc);
    c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
    const sharp = sharpness(c);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.86));
    const url = URL.createObjectURL(blob);
    const bottom = el.querySelector('.scan-bottom');
    const prev = bottom.innerHTML;
    const blurry = sharp < 60;
    bottom.innerHTML = `<div class="card" style="color:var(--ink)"><img src="${url}" alt="Shelf photo preview" style="width:100%;border-radius:14px;max-height:34dvh;object-fit:cover">
      <p class="mt-s ${blurry ? '' : 'muted'} small" style="${blurry ? 'color:#B8325F;font-weight:600' : ''}">${blurry ? 'It looks a bit blurry — hold still and try again?' : 'Looking good! ✨'}</p>
      <div class="row gap mt-s"><button class="btn ghost grow" data-retake>Retake</button><button class="btn grow" data-use>Use photo</button></div></div>`;
    bottom.querySelector('[data-retake]').onclick = () => { haptic('tap'); URL.revokeObjectURL(url); bottom.innerHTML = prev; photoMode(S); };
    bottom.querySelector('[data-use]').onclick = () => { haptic('success'); S.onPhoto && S.onPhoto(blob); S.close(); };
  };
}

// Variance of the Laplacian on a small greyscale copy: low = blurry.
function sharpness(src) {
  const w = 320, h = Math.round(320 * src.height / src.width);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(src, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data;
  const g = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) g[i] = d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114;
  let sum = 0, sum2 = 0, n = 0;
  for (let y = 1; y < h - 1; y++) for (let xx = 1; xx < w - 1; xx++) {
    const i = y * w + xx;
    const l = g[i - w] + g[i + w] + g[i - 1] + g[i + 1] - 4 * g[i];
    sum += l; sum2 += l * l; n++;
  }
  const mean = sum / n; return sum2 / n - mean * mean;
}

export function closeScanner() { if (active) active.close(); }
export function scannerOpen() { return !!active; }
