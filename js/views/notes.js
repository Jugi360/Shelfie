import { state, book as getBook, books } from '../store.js';
import { esc, icon, coverHTML, fmtDate, plural } from '../ui.js';
import { photoURLSync } from '../db.js';
import { noteComposer, snapNote } from '../sheets.js';

export const tab = 'notes';
let kind = 'all';
let q = '';

export function noteHTML(n, showBook = true) {
  const b = getBook(n.bookId);
  const label = { quote: 'Quote', thought: 'Thought', photo: 'Page photo' }[n.kind] || 'Note';
  const src = n.photoId ? photoURLSync(n.photoId) : null;
  return `<button class="note pressable" data-act="note" data-id="${n.id}" style="text-align:left;width:100%">
    <span class="nk"><span class="k-${n.kind}">${label}${n.page ? ' · p. ' + n.page : ''}</span><span class="muted" style="font-weight:500;letter-spacing:0;text-transform:none">${fmtDate(n.createdAt)}</span></span>
    ${n.photoId ? `<img class="nphoto" alt="Page photo" data-photo="${esc(n.photoId)}" ${src ? `src="${esc(src)}"` : ''}>` : ''}
    ${n.text ? (n.kind === 'quote' ? `<blockquote>“${esc(n.text.replace(/^[“"]|[”"]$/g, ''))}”</blockquote>` : `<span class="nt">${esc(n.text)}</span>`) : ''}
    ${showBook && b ? `<span class="nbook">${coverHTML(b)}<span>${esc(b.title)}</span></span>` : ''}
  </button>`;
}

export function render(ctx) {
  const bookFilter = ctx.query.book;
  const fb = bookFilter && getBook(bookFilter);
  let list = Object.values(state.notes).sort((a, b) => b.createdAt - a.createdAt);
  if (fb) list = list.filter((n) => n.bookId === fb.id);
  const total = list.length;
  if (kind !== 'all') list = list.filter((n) => n.kind === kind);
  if (q) { const ql = q.toLowerCase(); list = list.filter((n) => (n.text || '').toLowerCase().includes(ql) || (getBook(n.bookId)?.title || '').toLowerCase().includes(ql)); }
  return `${fb ? `<div class="top-nav"><button class="icon-btn" data-back aria-label="Back">${icon.back}</button><h1>${esc(fb.title)}</h1></div>` : `<header class="top"><div><div class="hello">${plural(Object.keys(state.notes).length, 'note')}</div><h1>Notes</h1></div></header>`}
    <div class="row gap"><button class="btn grow" data-act="snap">${icon.camera}<span>Snap a page</span></button><button class="btn ghost grow" data-act="write">${icon.note}<span>Write a note</span></button></div>
    ${total ? `<div class="search mt">${icon.search}<input type="search" placeholder="Search quotes and thoughts" value="${esc(q)}" data-q aria-label="Search notes"></div>
    <div class="chips mt" role="tablist">${[['all', 'All'], ['quote', 'Quotes'], ['photo', 'Photos'], ['thought', 'Thoughts']].map(([k, l]) => `<button class="chip ${kind === k ? 'on' : 'white'}" data-act="kind" data-k="${k}" role="tab" aria-selected="${kind === k}">${l}</button>`).join('')}</div>` : ''}
    <div class="list mt stagger" data-list>${list.map((n) => noteHTML(n, !fb)).join('') || (total ? '<p class="muted small center mt">Nothing matches.</p>' : `<div class="card empty"><div style="font-size:40px">✍️</div><h3>Keep the lines you love</h3><p class="muted small">Snap a page and drag over a quote — Shelfie reads the words for you. Your photo is always kept too.</p></div>`)}</div>`;
}

export function mount(ctx) {
  const inp = ctx.el.querySelector('[data-q]');
  if (inp && !inp._b) inp._b = 1, inp.addEventListener('input', () => {
    q = inp.value;
    const tmp = document.createElement('div'); tmp.innerHTML = render(ctx);
    ctx.el.querySelector('[data-list]').innerHTML = tmp.querySelector('[data-list]').innerHTML;
    import('../ui.js').then((m) => m.hydratePhotos(ctx.el));
  });
}

export const actions = {
  snap: (el, e, ctx) => snapNote(ctx.query.book),
  write: (el, e, ctx) => noteComposer({ bookId: ctx.query.book, kind: 'thought' }),
  kind: (el) => { kind = el.dataset.k; import('../app.js').then((m) => m.rerender()); },
  note: (el) => { const n = state.notes[el.dataset.id]; if (n) noteComposer({ note: n }); },
};
