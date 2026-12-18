// Turns her library into separate pieces, so each piece can be shared with Dziugas (or kept private) on its own.
// Photos stay on her phone; covers travel as their web address.
import { figsForSharing } from './figs-data.js';
import { state, books, finishedInYear, streak, pagesByDay, authorsOf, collectionProgress, readingNow, upNext } from './store.js';

const coverOf = (b) => (b.coverUrl && /^https:/.test(b.coverUrl) ? b.coverUrl : '');
const tintOf = (b) => (b.tint ? { bg: b.tint.bg, soft: b.tint.soft } : null);
const card = (b) => ({ id: b.id, title: b.title, authors: b.authors || [], cover: coverOf(b), tint: tintOf(b), pages: b.pages || 0, year: b.year || '', isbn: b.isbn || '' });
const coll = (b) => (b.collectionId && state.collections[b.collectionId] ? { name: state.collections[b.collectionId].name, no: b.collectionNo || null } : null);

export function buildDocs() {
  const all = books();
  const y = new Date().getFullYear();
  const docs = {};

  docs.wishlist = all.filter((b) => b.status === 'wishlist').sort((a, b) => b.addedAt - a.addedAt)
    .map((b) => Object.assign(card(b), { addedAt: b.addedAt, collection: coll(b) }));

  docs.books = all.filter((b) => b.status !== 'wishlist').sort((a, b) => b.addedAt - a.addedAt)
    .map((b) => Object.assign(card(b), { status: b.status, tags: b.tags || [], addedAt: b.addedAt, finishedAt: b.finishedAt || null, collection: coll(b) }));

  const days = pagesByDay();
  const since = new Date(); since.setDate(since.getDate() - 200);
  const recent = {};
  for (const [d, p] of Object.entries(days)) if (new Date(d) >= since) recent[d] = p;
  docs.progress = {
    reading: readingNow().map((b) => Object.assign(card(b), { page: b.page || 0, lastReadAt: b.lastReadAt || b.startedAt || null, collection: coll(b) })),
    upNext: upNext().slice(0, 10).map(card),
    finished: finishedInYear(y).map((f) => ({ id: f.book.id, title: f.book.title, authors: f.book.authors || [], cover: coverOf(f.book), tint: tintOf(f.book), at: f.t })).reverse(),
    days: recent,
  };

  docs.reviews = all.filter((b) => b.rating || b.review).sort((a, b) => (b.finishedAt || 0) - (a.finishedAt || 0))
    .map((b) => Object.assign(card(b), { rating: b.rating || 0, review: b.review || '', tags: b.tags || [] }));

  docs.notes = Object.values(state.notes).sort((a, b) => b.createdAt - a.createdAt).map((n) => {
    const b = state.books[n.bookId];
    return { id: n.id, kind: n.kind, text: n.text || '', page: n.page || null, createdAt: n.createdAt, book: b ? b.title : '', bookId: n.bookId, hasPhoto: !!n.photoId };
  });

  docs.shelves = Object.values(state.rooms).sort((a, b) => a.createdAt - b.createdAt).map((r) => ({
    name: r.name,
    cases: Object.values(state.cases).filter((c) => c.roomId === r.id).sort((a, b) => a.createdAt - b.createdAt).map((c) => ({
      name: c.name,
      shelves: Object.values(state.shelves).filter((s) => s.caseId === c.id).sort((a, b) => a.createdAt - b.createdAt).map((s) => ({
        name: s.name, loose: !!s.loose, books: (s.bookIds || []).map((id) => state.books[id]).filter(Boolean).map((b) => ({ id: b.id, title: b.title, tint: tintOf(b), pages: b.pages || 0, stack: (s.stacks || {})[b.id] || null })),
      })),
    })),
  }));

  docs.collections = Object.values(state.collections).sort((a, b) => a.createdAt - b.createdAt).map((c) => {
    const p = collectionProgress(c.id);
    return { name: c.name, kind: c.kind, total: c.total, color: c.color, completed: !!c.completedAt, read: p.read, owned: p.owned,
      items: p.books.map((b) => ({ no: b.collectionNo, title: b.title, state: b.status === 'read' || b.readCount ? 'read' : b.status === 'reading' ? 'reading' : b.status === 'wishlist' ? 'wish' : 'owned' })) };
  });

  // her LPS and Sonny Angel ticks ride along with the collections (same sharing switch)
  try { docs.collections.push({ name: '__figs__', figs: figsForSharing() }); } catch (e) {}

  const fin = finishedInYear(y);
  const rated = all.filter((b) => b.rating);
  docs.stats = {
    year: y, goal: state.settings.goal, finished: fin.length,
    pages: state.log.filter((e) => e.d.startsWith(String(y))).reduce((a, e) => a + e.pages, 0),
    streak: streak(), owned: all.filter((b) => b.status !== 'wishlist').length,
    avg: rated.length ? Math.round(rated.reduce((a, b) => a + b.rating, 0) / rated.length * 10) / 10 : 0,
    rewardEvery: state.settings.rewardEvery, rewardProgress: state.settings.rewardProgress || 0,
    lastReadAt: Math.max(0, ...all.map((b) => b.lastReadAt || 0)) || null,
  };

  // Her private full copy (only she can ever read it) — lets her restore on a new phone.
  const vault = JSON.parse(JSON.stringify(state));
  delete vault.settings.loveMessages; // these live in the cloud's own love notes list
  docs.vault = vault;
  return docs;
}

// Small, fast fingerprint so only changed pieces get uploaded.
export function fingerprint(obj) {
  const s = JSON.stringify(obj);
  let h1 = 0x811c9dc5, h2 = 0;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619); h2 = (h2 * 31 + c) | 0; }
  return (h1 >>> 0).toString(36) + (h2 >>> 0).toString(36) + s.length.toString(36);
}

export { authorsOf };
