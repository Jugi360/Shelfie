// Sample library so you can try every screen before scanning real books. Removable in one tap.
import { state, commit, uid, dayKey, savePhoto, deleteBook, deleteCollection, deleteRoom } from './store.js';
import { tintFromBlob } from './tint.js';
import { toast, confirmSheet } from './ui.js';
import { confetti } from './feel.js';

const DAY = 86400000;
// [title, author, pages, coverColour, inkColour, status, extra]
const SAMPLE = [
  ['Little Women', 'Louisa May Alcott', 449, '#6B4C9A', '#F7E8FF', 'reading', { page: 220, order: 0, lastReadAt: Date.now() - 2 * 3600000 }],
  ['Jane Eyre', 'Charlotte Brontë', 532, '#1F1A1C', '#F2D7A6', 'reading', { page: 134, order: 1, lastReadAt: Date.now() - 2 * DAY }],
  ['Middlemarch', 'George Eliot', 880, '#2F6B4F', '#F3EBD3', 'reading', { page: 58, order: 2, lastReadAt: Date.now() - 8 * DAY }],
  ['North and South', 'Elizabeth Gaskell', 521, '#B23A48', '#FFE8D9', 'want', { queue: 0 }],
  ['Persuasion', 'Jane Austen', 249, '#F4F1EA', '#2C3E66', 'want', { queue: 1 }],
  ['Wuthering Heights', 'Emily Brontë', 416, '#3A4A5C', '#E9D8C4', 'want', { queue: 2 }],
  ['The Secret Garden', 'Frances Hodgson Burnett', 331, '#8FBF7F', '#2E3B1F', 'want', { queue: 3 }],
  ['Daddy-Long-Legs', 'Jean Webster', 228, '#F2C14E', '#3B2A12', 'want', { queue: 4 }],
  ['Pride and Prejudice', 'Jane Austen', 432, '#C9536F', '#FFF0F3', 'read', { rating: 5, tags: ['fav', 'again'], review: 'Mr Darcy. That is all. 💕', fin: 150 }],
  ['Emma', 'Jane Austen', 474, '#E8A0B4', '#3B1F2B', 'read', { rating: 4, fin: 95 }],
  ['Anne of Green Gables', 'L. M. Montgomery', 320, '#D9743B', '#FFF3E6', 'read', { rating: 4.5, tags: ['fav'], fin: 60, series: ['Anne series', 1] }],
  ['Anne of Avonlea', 'L. M. Montgomery', 278, '#5D8AA8', '#F2F6FA', 'want', { queue: 5, series: ['Anne series', 2] }],
  ['Frankenstein', 'Mary Shelley', 280, '#111111', '#C8E6C9', 'read', { rating: 3, tags: ['give'], fin: 30 }],
  ['Dracula', 'Bram Stoker', 418, '#5B0E14', '#F5D0D6', 'read', { rating: 2, tags: ['nolike', 'never'], fin: 12 }],
  ['Sense and Sensibility', 'Jane Austen', 409, '#A7C7E7', '#1C2B3A', 'wishlist', {}],
  ['Mansfield Park', 'Jane Austen', 507, '#FFFFFF', '#7A4E2D', 'unsorted', {}],
  ['The Picture of Dorian Gray', 'Oscar Wilde', 254, '#C7A64B', '#1B1B1B', 'unsorted', {}],
  ['Little Dorrit', 'Charles Dickens', 1008, '#7B5E57', '#FBEFE7', 'unsorted', {}],
];
const LBC = [ // Penguin-style black classics, numbered
  [1, 'The Mill on the Floss (extract)', 'read'], [2, 'Seven Sermons', 'read'], [3, 'The Nightingale', 'read'], [7, 'Lady Susan', 'reading'], [12, 'The Yellow Wallpaper', 'unread'], [43, 'The Old Man of the Mountain', 'unread'],
];

function drawCover(title, author, bg, ink) {
  const c = document.createElement('canvas'); c.width = 400; c.height = 600;
  const x = c.getContext('2d');
  x.fillStyle = bg; x.fillRect(0, 0, 400, 600);
  x.fillStyle = ink; x.globalAlpha = 0.18;
  x.beginPath(); x.arc(320, 140, 120, 0, Math.PI * 2); x.fill();
  x.fillRect(0, 470, 400, 10);
  x.globalAlpha = 1;
  x.font = '600 44px Georgia, serif'; x.textBaseline = 'top';
  const words = title.split(' '); const lines = []; let line = '';
  for (const w of words) { const t = line ? line + ' ' + w : w; if (x.measureText(t).width > 320) { lines.push(line); line = w; } else line = t; }
  lines.push(line);
  lines.forEach((l, i) => x.fillText(l, 40, 260 + i * 52));
  x.font = '24px Georgia, serif'; x.globalAlpha = 0.85; x.fillText(author, 40, 500);
  return new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85));
}

export async function loadSample() {
  if (state.settings.sample) { toast('Sample books are already in'); return; }
  toast('Adding sample books…');
  const now = Date.now();
  const series = {};
  // collections
  const lbcId = uid();
  state.collections[lbcId] = { id: lbcId, name: 'Little Black Classics', kind: 'set', total: 80, color: '#E6DDF7', uniform: true, createdAt: now - 200 * DAY, sample: true };
  const anneId = uid();
  state.collections[anneId] = { id: anneId, name: 'Anne series', kind: 'series', total: 8, color: '#FCEBD6', uniform: false, createdAt: now - 100 * DAY, sample: true };
  series['Anne series'] = anneId;
  const ids = [];
  for (const [title, author, pages, bg, ink, status, ex] of SAMPLE) {
    const id = uid();
    const blob = await drawCover(title, author, bg, ink);
    const coverId = await savePhoto(blob);
    const tint = await tintFromBlob(blob);
    const fin = ex.fin != null ? now - ex.fin * DAY : null;
    state.books[id] = {
      id, isbn: '', title, subtitle: '', authors: [author], pages, publisher: 'Sample Classics', year: '', description: `A sample book so you can see how Shelfie looks. Remove all samples from the You page.`,
      categories: [], coverUrl: '', coverId, ownCoverId: null, tint, status, tags: ex.tags || [], page: ex.page || (status === 'read' ? pages : 0), rating: ex.rating || 0, review: ex.review || '',
      readCount: status === 'read' ? 1 : 0, order: ex.order ?? null, queue: ex.queue ?? null, collectionId: ex.series ? series[ex.series[0]] : null, collectionNo: ex.series ? ex.series[1] : null,
      shelfId: null, placeX: null, addedAt: now - (200 - ids.length * 9) * DAY, startedAt: status === 'reading' ? now - 20 * DAY : fin ? fin - 14 * DAY : null, finishedAt: fin, lastReadAt: ex.lastReadAt || fin, finishDates: fin ? [fin] : [], counted: fin ? [fin] : [], sample: true,
    };
    ids.push(id);
  }
  for (const [no, title, status] of LBC) {
    const id = uid();
    const blob = await drawCover(title, 'Little Black Classics', '#141414', '#F2F2F2');
    const coverId = await savePhoto(blob);
    const fin = status === 'read' ? now - (40 + no * 9) * DAY : null;
    state.books[id] = { id, isbn: '', title, subtitle: '', authors: ['Various'], pages: 64, publisher: 'Sample', year: '', description: '', categories: [], coverUrl: '', coverId, ownCoverId: null, tint: await tintFromBlob(blob), status, tags: [], page: status === 'reading' ? 30 : status === 'read' ? 64 : 0, rating: status === 'read' ? 4 : 0, review: '', readCount: status === 'read' ? 1 : 0, order: status === 'reading' ? 3 : null, queue: null, collectionId: lbcId, collectionNo: no, shelfId: null, placeX: null, addedAt: now - 120 * DAY, startedAt: status === 'reading' ? now - 3 * DAY : null, finishedAt: fin, lastReadAt: status === 'reading' ? now - 3 * DAY : fin, finishDates: fin ? [fin] : [], counted: fin ? [fin] : [], sample: true };
    ids.push(id);
  }
  state.collections[lbcId].seenRead = ids.filter((id) => state.books[id].collectionId === lbcId && state.books[id].status === 'read');
  // places
  const room = uid(), bc = uid(), s1 = uid(), s2 = uid();
  state.rooms[room] = { id: room, name: 'Sitting room', createdAt: now, sample: true };
  state.cases[bc] = { id: bc, roomId: room, name: 'Tall white bookcase', createdAt: now, sample: true };
  state.shelves[s1] = { id: s1, caseId: bc, name: 'Shelf 1', bookIds: ids.slice(0, 9), photoIds: [], createdAt: now, sample: true };
  state.shelves[s2] = { id: s2, caseId: bc, name: 'Shelf 2', bookIds: ids.slice(9, 15), photoIds: [], createdAt: now + 1, sample: true };
  for (const s of [state.shelves[s1], state.shelves[s2]]) for (const id of s.bookIds) state.books[id].shelfId = s.id;
  // notes
  const n = (bookIdx, kind, text, page, ago) => { const id = uid(); state.notes[id] = { id, bookId: ids[bookIdx], kind, text, page, tags: [], photoId: null, createdAt: now - ago * DAY, sample: true }; };
  n(0, 'quote', "I'm not afraid of storms, for I'm learning how to sail my ship.", 212, 1);
  n(0, 'thought', 'Jo reminds me of myself. Write more about the attic chapter when I finish.', 96, 6);
  n(8, 'quote', 'I declare after all there is no enjoyment like reading!', 54, 160);
  // reading log for the calendar
  for (let d = 1; d < 120; d++) if (Math.random() < 0.55) state.log.push({ d: dayKey(new Date(now - d * DAY)), t: now - d * DAY, bookId: ids[d % 3], pages: 5 + Math.round(Math.random() * 60), sample: true });
  state.log.push({ d: dayKey(), t: now, bookId: ids[0], pages: 24, sample: true });
  state.settings.sample = true;
  state.settings.rewardProgress = 2;
  commit();
  confetti(0.7);
  toast('Sample books added — have a look around ✨');
}

export async function clearSample() {
  if (!(await confirmSheet({ title: 'Remove sample books?', text: 'Only the sample books, notes and shelves go. Your own stay.', yes: 'Remove samples' }))) return;
  for (const b of Object.values(state.books)) if (b.sample) await deleteBook(b.id);
  for (const c of Object.values(state.collections)) if (c.sample) deleteCollection(c.id);
  for (const r of Object.values(state.rooms)) if (r.sample) deleteRoom(r.id);
  for (const nn of Object.values(state.notes)) if (nn.sample) delete state.notes[nn.id];
  state.log = state.log.filter((e) => !e.sample);
  state.settings.sample = false;
  state.settings.rewardProgress = 0;
  commit();
  toast('Samples removed');
}
