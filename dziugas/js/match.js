// Figure recognition that runs on the phone itself: no AI service, no account, no cost.
// A small free image model (MobileNet, bundled in /vendor) turns a picture into a "fingerprint" of shapes,
// and a colour histogram adds the colours. Every figure in the catalogue was fingerprinted ahead of time
// with exactly the same code, so a photo is compared against all of them in a split second.
const MODEL_URL = './vendor/mobilenet/model.json';
const SIZE = 224;
const HB = 12, SB = 3, GB = 4; // hue bins x saturation bins + grey levels
export const HIST_LEN = HB * SB + GB;

let tfReady = null, model = null;
// Preferred: the background worker (keeps the app smooth). Fallback: run on the page.
let worker = null, workerReady = null, jobId = 0;
const jobs = new Map();
function startWorker() {
  if (workerReady) return workerReady;
  workerReady = new Promise((res, rej) => {
    try {
      worker = new Worker(new URL('./fig-worker.js', import.meta.url));
    } catch (e) { rej(e); return; }
    const t = setTimeout(() => rej(new Error('worker timeout')), 90000);
    worker.onmessage = (e) => {
      const m = e.data || {};
      if (m.type === 'ready') { clearTimeout(t); res(m.backend); return; }
      if (m.type === 'failed') { clearTimeout(t); rej(new Error(m.error)); return; }
      const j = jobs.get(m.id); if (!j) return; jobs.delete(m.id);
      if (m.type === 'done') j.res(m.out); else j.rej(new Error(m.error));
    };
    worker.onerror = (e) => { clearTimeout(t); rej(e); };
  });
  workerReady.catch(() => { try { worker && worker.terminate(); } catch (e) {} worker = null; });
  return workerReady;
}
function workerEmbed(canvases) {
  const images = canvases.map((c) => c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height));
  return new Promise((res, rej) => { const id = ++jobId; jobs.set(id, { res, rej }); worker.postMessage({ id, images }); });
}
let useWorker = typeof Worker !== 'undefined' && !(typeof location !== 'undefined' && /noworker/.test(location.search));
function loadScript(src) {
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
}
export function loadModel(base = '.') {
  if (useWorker) {
    return startWorker().catch((e) => { console.warn('figure finder worker unavailable, using the page', e); useWorker = false; workerReady = null; return loadModel(base); });
  }
  return loadModelHere(base);
}
function loadModelHere(base = '.') {
  if (tfReady) return tfReady;
  tfReady = (async () => {
    if (!window.tf) await loadScript(base + '/vendor/tf.min.js');
    try { await tf.setBackend('webgl'); } catch (e) { await tf.setBackend('cpu'); }
    await tf.ready();
    model = await tf.loadGraphModel(base + MODEL_URL.slice(1));
    tf.tidy(() => { model.predict(tf.zeros([1, SIZE, SIZE, 3])); }); // warm up
    return model;
  })();
  tfReady.catch(() => { tfReady = null; });
  return tfReady;
}

// Cut the figure out of its background: flood-fill inwards from the edges while the colour stays close
// to the background colour. Works for the white catalogue photos and for a figure on a table or a hand.
export function cutout(src, sw, sh) {
  const max = 260;
  const k = Math.min(1, max / Math.max(sw, sh));
  const w = Math.max(8, Math.round(sw * k)), h = Math.max(8, Math.round(sh * k));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.fillStyle = '#fff'; x.fillRect(0, 0, w, h);
  x.drawImage(src, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data;
  const n = w * h;
  const bg = new Uint8Array(n); // 1 = background
  const L = (i) => d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11;
  // border colour statistics
  const border = [];
  for (let i = 0; i < w; i++) { border.push(i, (h - 1) * w + i); }
  for (let j = 0; j < h; j++) { border.push(j * w, j * w + w - 1); }
  const dist = (a, b) => { const p = a * 4, q = b * 4; return Math.abs(d[p] - d[q]) + Math.abs(d[p + 1] - d[q + 1]) + Math.abs(d[p + 2] - d[q + 2]); };
  // grow from every border pixel: neighbours join if close to the pixel they came from (gradual shading) and
  // not too far from where the fill started (so it can't leak through the figure)
  const seed = new Int32Array(n).fill(-1);
  const q = new Int32Array(n); let qh = 0, qt = 0;
  for (const i of border) if (!bg[i]) { bg[i] = 1; seed[i] = i; q[qt++] = i; }
  while (qh < qt) {
    const i = q[qh++]; const cx = i % w, cy = (i / w) | 0;
    const nb = [cx > 0 ? i - 1 : -1, cx < w - 1 ? i + 1 : -1, cy > 0 ? i - w : -1, cy < h - 1 ? i + w : -1];
    for (const j of nb) {
      if (j < 0 || bg[j]) continue;
      if (dist(i, j) < 26 && dist(seed[i], j) < 80) { bg[j] = 1; seed[j] = seed[i]; q[qt++] = j; }
    }
  }
  // bounding box of the figure
  let x0 = w, y0 = h, x1 = -1, y1 = -1, fg = 0;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    if (!bg[j * w + i]) { fg++; if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j; }
  }
  if (fg < n * 0.02) { x0 = 0; y0 = 0; x1 = w - 1; y1 = h - 1; bg.fill(0); } // nothing found: use the whole picture
  // paint the background white so photo and catalogue look alike to the model
  const out = x.getImageData(0, 0, w, h);
  for (let i = 0; i < n; i++) if (bg[i]) { out.data[i * 4] = 255; out.data[i * 4 + 1] = 255; out.data[i * 4 + 2] = 255; }
  x.putImageData(out, 0, 0);
  // square crop around the figure with a little margin
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1, side = Math.round(Math.max(bw, bh) * 1.08);
  const sq = document.createElement('canvas'); sq.width = SIZE; sq.height = SIZE;
  const sx = sq.getContext('2d', { willReadFrequently: true });
  sx.fillStyle = '#fff'; sx.fillRect(0, 0, SIZE, SIZE);
  const s = SIZE / side;
  sx.imageSmoothingQuality = 'high';
  sx.drawImage(c, x0, y0, bw, bh, (SIZE - bw * s) / 2, (SIZE - bh * s) / 2, bw * s, bh * s);
  // the top half on its own: on a Sonny Angel the headgear is what tells them apart, and on a pet it's the face
  const hh = Math.round(bh * 0.5), hs = Math.round(Math.max(bw, hh) * 1.06);
  const hd = document.createElement('canvas'); hd.width = SIZE; hd.height = SIZE;
  const hx = hd.getContext('2d', { willReadFrequently: true });
  hx.fillStyle = '#fff'; hx.fillRect(0, 0, SIZE, SIZE);
  const k2 = SIZE / hs; hx.imageSmoothingQuality = 'high';
  hx.drawImage(c, x0, y0, bw, hh, (SIZE - bw * k2) / 2, (SIZE - hh * k2) / 2, bw * k2, hh * k2);
  return { canvas: sq, head: hd, mask: bg, w, h, data: out.data, fgShare: fg / n, L };
}

// Colour histogram of the figure's own pixels (background ignored).
export function colourHist(cut) {
  const { data, mask, w, h } = cut;
  const hist = new Float32Array(HIST_LEN);
  let tot = 0;
  for (let i = 0; i < w * h; i++) {
    if (mask[i]) continue;
    const r = data[i * 4] / 255, g = data[i * 4 + 1] / 255, b = data[i * 4 + 2] / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), dl = mx - mn;
    const v = mx, s = mx ? dl / mx : 0;
    if (s < 0.18 || v < 0.12) { hist[HB * SB + Math.min(GB - 1, (v * GB) | 0)] += 1; tot++; continue; }
    let hu = 0;
    if (mx === r) hu = ((g - b) / dl) % 6; else if (mx === g) hu = (b - r) / dl + 2; else hu = (r - g) / dl + 4;
    hu = (hu * 60 + 360) % 360;
    const hb = Math.min(HB - 1, (hu / 360 * HB) | 0), sb = Math.min(SB - 1, (((s - 0.18) / 0.82) * SB) | 0);
    hist[hb * SB + sb] += 1; tot++;
  }
  if (tot) for (let i = 0; i < HIST_LEN; i++) hist[i] /= tot;
  return hist;
}

// The shape fingerprint: 1280 numbers from the image model, scaled to length 1.
export async function embed(canvas) {
  await loadModelHere();
  const v = tf.tidy(() => {
    const t = tf.browser.fromPixels(canvas).toFloat().div(255).expandDims(0);
    // also look at the mirror image: the figure may face the other way in her photo
    const both = tf.concat([t, t.reverse(2)], 0);
    const f = model.predict(both);
    return f.mean(0);
  });
  const arr = await v.data(); v.dispose();
  let n = 0; for (const a of arr) n += a * a; n = Math.sqrt(n) || 1;
  return Float32Array.from(arr, (a) => a / n);
}

export async function features(src, sw, sh) {
  const cut = cutout(src, sw, sh);
  let whole, head;
  await loadModel();
  if (useWorker && worker) {
    try { [whole, head] = await workerEmbed([cut.canvas, cut.head]); } catch (e) { console.warn('worker embed failed', e); useWorker = false; }
  }
  if (!whole) { await loadModelHere(); whole = await embed(cut.canvas); head = await embed(cut.head); }
  const emb = new Float32Array(whole.length * 2); emb.set(whole, 0); emb.set(head, whole.length);
  return { emb, hist: colourHist(cut), cut };
}

// ---------- the catalogue fingerprints ----------
// File layout (little endian): "FIG1", count:u32, dim:u32, hist:u32, then per figure:
// scale:f32, dim × int8 (shape), hist × u8 (colours × 255)
export function packIndex(list) {
  const dim = list[0].emb.length, hl = list[0].hist.length;
  const per = 4 + dim + hl;
  const buf = new ArrayBuffer(16 + list.length * per);
  const dv = new DataView(buf);
  [70, 73, 71, 49].forEach((c, i) => dv.setUint8(i, c));
  dv.setUint32(4, list.length, true); dv.setUint32(8, dim, true); dv.setUint32(12, hl, true);
  list.forEach((f, k) => {
    const o = 16 + k * per;
    let mx = 0; for (const a of f.emb) mx = Math.max(mx, Math.abs(a));
    const sc = mx / 127 || 1;
    dv.setFloat32(o, sc, true);
    const i8 = new Int8Array(buf, o + 4, dim);
    for (let i = 0; i < dim; i++) i8[i] = Math.round(f.emb[i] / sc);
    const u8 = new Uint8Array(buf, o + 4 + dim, hl);
    for (let i = 0; i < hl; i++) u8[i] = Math.round(Math.min(1, f.hist[i]) * 255);
  });
  return buf;
}
export function unpackIndex(buf) {
  const dv = new DataView(buf);
  const count = dv.getUint32(4, true), dim = dv.getUint32(8, true), hl = dv.getUint32(12, true);
  const per = 4 + dim + hl;
  const out = [];
  for (let k = 0; k < count; k++) {
    const o = 16 + k * per;
    const sc = dv.getFloat32(o, true);
    const i8 = new Int8Array(buf, o + 4, dim);
    const emb = new Float32Array(dim);
    for (let i = 0; i < dim; i++) emb[i] = i8[i] * sc;
    // the fingerprint is two halves (whole figure, top half); each is scaled to length 1
    for (const [a0, a1] of [[0, dim / 2], [dim / 2, dim]]) { let n = 0; for (let i = a0; i < a1; i++) n += emb[i] * emb[i]; n = Math.sqrt(n) || 1; for (let i = a0; i < a1; i++) emb[i] /= n; }
    const u8 = new Uint8Array(buf, o + 4 + dim, hl);
    const hist = new Float32Array(hl); let t = 0;
    for (let i = 0; i < hl; i++) { hist[i] = u8[i] / 255; t += hist[i]; }
    if (t) for (let i = 0; i < hl; i++) hist[i] /= t;
    out.push({ emb, hist });
  }
  return out;
}

// Compare a photo with every figure; best first.
export const WEIGHTS = { lps: { whole: 0.5, head: 0.35, colour: 0.15 }, sa: { whole: 0.3, head: 0.55, colour: 0.15 } };
export function rank(q, index, ids, w = WEIGHTS.lps) {
  const res = [];
  const half = q.emb.length / 2;
  for (let k = 0; k < index.length; k++) {
    const f = index[k];
    let c1 = 0, c2 = 0;
    for (let i = 0; i < half; i++) c1 += q.emb[i] * f.emb[i];
    for (let i = half; i < q.emb.length; i++) c2 += q.emb[i] * f.emb[i];
    let inter = 0; for (let i = 0; i < q.hist.length; i++) inter += Math.min(q.hist[i], f.hist[i]);
    res.push({ id: ids[k], score: w.whole * c1 + w.head * c2 + w.colour * inter, c1, c2, inter });
  }
  return res.sort((a, b) => b.score - a.score);
}
