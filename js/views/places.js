// Places: rooms → bookcases → shelves (shown inside Library › Places).
import { state, addRoom, addCase, addShelf, book as getBook, books, commit } from '../store.js';
import { esc, icon, promptSheet, plural, bookTint, openSheet } from '../ui.js';
import { haptic } from '../feel.js';

export function miniSpines(shelf) {
  const ids = (shelf.bookIds || []).slice(0, 14);
  if (!ids.length) return '<span class="mini-spines" aria-hidden="true"></span>';
  if (shelf.face) return `<span class="mini-spines" aria-hidden="true">${ids.slice(0, 5).map((id) => { const b = getBook(id); if (!b) return ''; const t = bookTint(b); return `<i style="height:24px;width:16px;border-radius:2px;background:${t.soft}"></i>`; }).join('')}</span>`;
  return `<span class="mini-spines" aria-hidden="true">${ids.map((id) => { const b = getBook(id); if (!b) return ''; const t = bookTint(b); const h = 20 + ((b.title.length * 7) % 13); return `<i style="height:${h}px;background:${t.soft}"></i>`; }).join('')}</span>`;
}

export function roomsHTML() {
  const rooms = Object.values(state.rooms).sort((a, b) => a.createdAt - b.createdAt);
  const placed = books().filter((b) => b.shelfId).length;
  return `<p class="small muted">Where every book lives at home. Scan a shelf left to right and Shelfie remembers the order — then “Find this book” shows you exactly where it is.</p>
    ${rooms.length ? `<p class="tiny muted mt-s">${plural(placed, 'book')} placed of ${books().length}</p>` : ''}
    <div class="stack mt">${rooms.map((r) => `<div class="room">
      <div class="row between"><h3>${esc(r.name)}</h3><button class="link" data-act="addcase" data-id="${r.id}">+ Bookcase or cart</button></div>
      ${Object.values(state.cases).filter((c) => c.roomId === r.id).sort((a, b) => a.createdAt - b.createdAt).map((c) => `<div class="case">
        <div class="row between"><b class="small">${c.kind === 'cart' ? '🛒 ' : ''}${esc(c.name)}</b><button class="link" data-act="addshelf" data-id="${c.id}">+ ${c.kind === 'cart' ? 'Tier' : 'Shelf'}</button></div>
        ${Object.values(state.shelves).filter((s) => s.caseId === c.id).sort((a, b) => a.createdAt - b.createdAt).map((s) => `<button class="shelf-row pressable" data-go="/shelf/${s.id}">${miniSpines(s)}<span class="grow"><b class="small">${esc(s.name)}</b><br><span class="tiny muted">${plural(s.bookIds.length, 'book')}${s.face ? ' · covers out' : ''}${(s.photoIds || []).length ? ' · 📷' : ''}</span></span>${icon.back.replace('<svg', '<svg style="width:18px;height:18px;transform:rotate(180deg);color:var(--muted)"')}</button>`).join('') || '<p class="tiny muted">No shelves yet.</p>'}
      </div>`).join('') || '<p class="tiny muted">No bookcases yet.</p>'}
    </div>`).join('') || `<div class="card empty"><svg class="em-ill" viewBox="0 0 120 90" aria-hidden="true"><rect x="20" y="8" width="80" height="78" rx="8" fill="#F3E2D3"/><rect x="26" y="40" width="68" height="5" fill="#D9B79C"/><rect x="26" y="74" width="68" height="5" fill="#D9B79C"/><rect x="32" y="20" width="8" height="20" rx="2" fill="#F4B6C8"/><rect x="42" y="16" width="8" height="24" rx="2" fill="#C9B8EE"/><rect x="52" y="22" width="7" height="18" rx="2" fill="#A9D4C2"/><rect x="34" y="52" width="8" height="22" rx="2" fill="#F7D9A8"/><rect x="44" y="56" width="8" height="18" rx="2" fill="#B8CFF0"/></svg><h3>Map your bookshelves</h3><p class="muted small">Add a room, then a bookcase, then its shelves.</p></div>`}</div>
    <button class="btn soft block mt" data-act="addroom">${icon.plus}<span>Add a room</span></button>`;
}

export const placeActions = {
  addroom: async () => { const n = await promptSheet({ title: 'New room', placeholder: 'e.g. Sitting room', yes: 'Add' }); if (n) { const r = addRoom(n); const c = addCase(r.id, 'Bookcase 1'); addShelf(c.id, 'Shelf 1'); haptic('success'); } },
  addcase: (el) => {
    const roomId = el.dataset.id;
    const sh = openSheet(`<h2 class="sheet-title">What is it?</h2><div class="stack mt">
      <button class="pick-row" data-k="case"><span style="font-size:30px">📚</span><span class="grow"><span class="pt">Bookcase</span><br><span class="pa">Shelves with books in order, standing or in stacks</span></span></button>
      <button class="pick-row" data-k="cart"><span style="font-size:30px">🛒</span><span class="grow"><span class="pt">Book cart</span><br><span class="pa">3 tiers, books popped in any old way</span></span></button></div>`, { label: 'New bookcase or cart' });
    sh.body.onclick = async (e) => {
      const k = e.target.closest('[data-k]'); if (!k) return; sh.close();
      if (k.dataset.k === 'case') { const n = await promptSheet({ title: 'New bookcase', placeholder: 'e.g. Tall white bookcase', yes: 'Add' }); if (n) { const c = addCase(roomId, n); addShelf(c.id, 'Shelf 1'); haptic('success'); } }
      else { const n = await promptSheet({ title: 'Name the cart', value: 'Book cart', yes: 'Add' }); if (n) { const c = addCase(roomId, n); c.kind = 'cart'; for (const t of ['Top tier', 'Middle tier', 'Bottom tier']) addShelf(c.id, t).loose = true; commit(); haptic('success'); } }
    };
  },
  addshelf: async (el) => {
    const c = state.cases[el.dataset.id]; const cart = c && c.kind === 'cart'; const count = Object.values(state.shelves).filter((s) => s.caseId === el.dataset.id).length;
    const n = await promptSheet({ title: cart ? 'New tier' : 'New shelf', value: (cart ? 'Tier ' : 'Shelf ') + (count + 1), yes: 'Next' });
    if (!n) return;
    if (cart) { const s = addShelf(el.dataset.id, n); s.loose = true; commit(); haptic('success'); return; }
    const sh = openSheet(`<h2 class="sheet-title">How do the books stand?</h2><div class="stack mt">
      <button class="pick-row" data-k="spines"><span style="font-size:30px">📕</span><span class="grow"><span class="pt">Spines out</span><br><span class="pa">Standing up, or lying flat in stacks</span></span></button>
      <button class="pick-row" data-k="face"><span style="font-size:30px">🖼️</span><span class="grow"><span class="pt">Covers facing out</span><br><span class="pa">Covers looking at you, books standing behind, series in between</span></span></button></div>`, { label: 'Shelf type' });
    sh.body.onclick = (e) => {
      const k = e.target.closest('[data-k]'); if (!k) return; sh.close();
      const s = addShelf(el.dataset.id, n);
      if (k.dataset.k === 'face') { s.face = true; s.slots = []; commit(); }
      haptic('success');
    };
  },
};
