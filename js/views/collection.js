import { state, collectionProgress, collectionBooks, updateBook, addBook, deleteCollection, commit, books, authorsOf } from '../store.js';
import { esc, icon, coverHTML, progressRing, openSheet, promptSheet, confirmSheet, toast, plural } from '../ui.js';
import { newCollectionSheet, bookPicker } from '../sheets.js';
import { openScanner } from '../scanner.js';
import { haptic, confetti } from '../feel.js';
import { go, back } from '../app.js';

export const deep = true;
export const tab = 'library';

function tileState(b) {
  if (!b) return '';
  if (b.status === 'read' || b.readCount) return 'read';
  if (b.status === 'reading') return 'reading';
  if (b.status === 'wishlist') return 'wish';
  return 'owned';
}

export function render(ctx) {
  const c = state.collections[ctx.params[0]];
  if (!c) return `<div class="top-nav"><button class="icon-btn" data-back aria-label="Back">${icon.back}</button></div><div class="empty"><h3>Collection not found</h3></div>`;
  const p = collectionProgress(c.id);
  const byNo = new Map();
  const loose = [];
  for (const b of p.books) { if (b.collectionNo && b.collectionNo <= c.total && !byNo.has(b.collectionNo)) byNo.set(b.collectionNo, b); else loose.push(b); }
  const seen = new Set(c.seenRead || []);
  const justIds = [];
  const tiles = [];
  for (let i = 1; i <= c.total; i++) {
    const b = byNo.get(i);
    const st = tileState(b);
    const just = st === 'read' && !seen.has(b.id);
    if (just) justIds.push(b.id);
    tiles.push(`<button class="ctile ${st} ${just ? 'just' : ''}" data-act="tile" data-no="${i}" style="--tc:${esc(darken(c.color))};${just ? `animation-delay:${400 + justIds.length * 160}ms` : ''}" aria-label="No. ${i}${b ? ': ' + esc(b.title) + ' (' + st + ')' : ': missing'}">${i}${b && c.total <= 40 ? `<small>${esc(b.title)}</small>` : ''}</button>`);
  }
  ctx.justIds = justIds;
  const pct = c.total ? p.read / c.total : 0;
  const nextUp = c.kind === 'series' ? [...byNo.entries()].sort((a, b) => a[0] - b[0]).map((x) => x[1]).find((b) => tileState(b) !== 'read') : null;
  return `<div class="top-nav"><button class="icon-btn" data-back="/library?seg=collections" aria-label="Back">${icon.back}</button><h1>${esc(c.name)}</h1><button class="icon-btn" data-act="edit" aria-label="Edit collection">${icon.edit}</button></div>
    <div class="stagger">
    <div class="coll-hero" style="--coll:${esc(c.color)}">
      ${progressRing(pct, 92, 10, `<span class="serif" style="font-size:24px">${p.read}</span><span class="tiny" style="font-weight:500">of ${c.total}</span>`)}
      <div class="grow stack" style="gap:6px"><b>${c.completedAt ? 'Complete! 🏆' : `${Math.round(pct * 100)}% read`}</b>
        <span class="small" style="color:#5A3646">${plural(p.owned, 'book')} owned · ${c.total - byNo.size} missing</span>
        ${c.completedAt ? '<span class="done-badge">✓ Every one read</span>' : `<span class="tiny" style="color:#5A3646">${c.kind === 'series' ? 'A series — read in order' : 'A set'}</span>`}</div>
    </div>
    ${nextUp ? `<button class="where pressable mt" data-go="/book/${nextUp.id}"><span class="pin">📖</span><span class="grow"><span class="tiny muted">Next in the series</span><br><b class="small">No. ${nextUp.collectionNo} · ${esc(nextUp.title)}</b></span></button>` : ''}
    <div class="legend mt"><span><i style="background:${esc(darken(c.color))}"></i>Read</span><span><i style="background:#fff;box-shadow:0 0 0 1px #E2C3CF"></i>Owned</span><span><i style="border:2px solid var(--accent);background:#fff"></i>Reading</span><span><i style="border:2px dashed #E2C3CF"></i>Missing</span></div>
    <div class="tiles ${c.total <= 40 ? 'big' : ''} mt">${tiles.join('')}</div>
    ${loose.length ? `<section class="section"><div class="section-head"><h2>Not numbered yet</h2></div><div class="list">${loose.map((b) => `<button class="pick-row" data-act="number" data-id="${b.id}">${coverHTML(b, { real: true })}<span class="grow"><span class="pt">${esc(b.title)}</span><br><span class="pa">Tap to give it a number</span></span></button>`).join('')}</div></section>` : ''}
    <div class="row gap mt"><button class="btn grow" data-act="add">${icon.plus}<span>Add a book</span></button><button class="btn ghost grow" data-act="scan">${icon.scan}<span>Scan</span></button></div>
    </div>`;
}

function darken(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return '#C93C74';
  const n = parseInt(m[1], 16); let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  // turn a pale pastel into a rich version of the same colour
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const f = (v) => Math.round(Math.max(0, Math.min(255, (v - min) / Math.max(1, max - min) * 150 + 70)));
  return `rgb(${f(r)}, ${f(g)}, ${f(b)})`;
}

export function mount(ctx) {
  const c = state.collections[ctx.params[0]];
  if (c && ctx.justIds && ctx.justIds.length) {
    c.seenRead = Array.from(new Set([...(c.seenRead || []), ...ctx.justIds]));
    commit({ silent: true });
    setTimeout(() => { haptic('success'); if (c.completedAt && ctx.justIds.length) confetti(1.6); }, 500 + ctx.justIds.length * 160);
  } else if (c && !c.seenRead) { c.seenRead = collectionBooks(c.id).filter((b) => tileState(b) === 'read').map((b) => b.id); commit({ silent: true }); }
}

function assign(cid, no) {
  bookPicker({ title: `Which book is No. ${no}?`, filter: (b) => b.collectionId !== cid, onPick: (id) => { updateBook(id, { collectionId: cid, collectionNo: no }); haptic('success'); toast('Added as No. ' + no); } });
}

export const actions = {
  tile: (el, e, ctx) => {
    const cid = ctx.params[0]; const no = Number(el.dataset.no);
    const b = collectionBooks(cid).find((x) => x.collectionNo === no);
    if (b) { go('/book/' + b.id); return; }
    const s = openSheet(`<h2 class="sheet-title">No. ${no}</h2><p class="muted">You don't have this one in Shelfie yet.</p>
      <div class="stack mt"><button class="btn" data-a="scan">${icon.scan}<span>Scan it</span></button>
      <button class="btn ghost" data-a="pick">${icon.books}<span>Pick from my books</span></button>
      <button class="btn soft" data-a="wish">🎁 Add to wishlist</button></div>`, { label: 'Missing book' });
    s.body.onclick = async (ev) => {
      const a = ev.target.closest('[data-a]'); if (!a) return;
      s.close();
      if (a.dataset.a === 'pick') assign(cid, no);
      if (a.dataset.a === 'scan') {
        const before = new Set(books().map((x) => x.id));
        openScanner({ mode: 'add', onDone: () => { const nb = books().filter((x) => !before.has(x.id)); if (nb.length) { updateBook(nb[nb.length - 1].id, { collectionId: cid, collectionNo: no }); toast('Added as No. ' + no + ' ✨'); } } });
      }
      if (a.dataset.a === 'wish') {
        const t = await promptSheet({ title: `What's No. ${no} called?`, label: 'Title', yes: 'Add to wishlist' });
        if (t) { addBook({ title: t, status: 'wishlist', collectionId: cid, collectionNo: no }); toast('On the wishlist 🎁'); }
      }
    };
  },
  number: async (el, e, ctx) => {
    const c = state.collections[ctx.params[0]];
    const v = await promptSheet({ title: 'Which number?', label: `1–${c.total}`, type: 'number', yes: 'Save' });
    const n = parseInt(v, 10); if (n > 0 && n <= c.total) updateBook(el.dataset.id, { collectionNo: n });
  },
  add: (el, e, ctx) => {
    const c = state.collections[ctx.params[0]];
    const taken = new Set(collectionBooks(c.id).map((b) => b.collectionNo));
    let next = 1; while (taken.has(next) && next <= c.total) next++;
    assign(c.id, next <= c.total ? next : null);
  },
  scan: (el, e, ctx) => {
    const cid = ctx.params[0];
    const before = new Set(books().map((x) => x.id));
    openScanner({ mode: 'add', onDone: () => {
      const nb = books().filter((x) => !before.has(x.id));
      const taken = new Set(collectionBooks(cid).map((b) => b.collectionNo));
      for (const b of nb) { let n = 1; while (taken.has(n)) n++; taken.add(n); updateBook(b.id, { collectionId: cid, collectionNo: n <= state.collections[cid].total ? n : null }); }
      if (nb.length) toast(`${plural(nb.length, 'book')} added — tap a tile to fix numbers`);
    } });
  },
  edit: (el, e, ctx) => {
    const c = state.collections[ctx.params[0]];
    const s = openSheet(`<h2 class="sheet-title">${esc(c.name)}</h2><div class="stack mt"><button class="btn" data-a="edit">${icon.edit}<span>Edit name, size &amp; colour</span></button><button class="btn ghost" data-a="del" style="color:#C0394F">${icon.trash}<span>Delete collection</span></button><p class="tiny muted center">Deleting keeps the books — they just leave the collection.</p></div>`, { label: 'Collection options' });
    s.body.onclick = async (ev) => {
      const a = ev.target.closest('[data-a]'); if (!a) return; s.close();
      if (a.dataset.a === 'edit') newCollectionSheet({ edit: c });
      if (a.dataset.a === 'del' && await confirmSheet({ title: 'Delete this collection?', text: 'Your books stay in your library.', yes: 'Delete', danger: true })) { deleteCollection(c.id); back('/library?seg=collections'); }
    };
  },
};
