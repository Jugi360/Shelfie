// App state: one JSON document saved to IndexedDB, plus photos stored separately.
import { kvGet, kvSet, photoSet, photoDel, forgetPhotoURL, photoClear } from './db.js';
import { DEFAULT_LOVE_NOTES } from './love-notes.js';

export const TAGS = [
  { id: 'fav', label: 'Favourite', short: 'Favourites', icon: '♥' },
  { id: 'again', label: 'Read again', short: 'Read again', icon: '↻' },
  { id: 'nolike', label: "Didn't like", short: "Didn't like", icon: '☹' },
  { id: 'never', label: 'Not again', short: 'Not again', icon: '✕' },
  { id: 'give', label: 'Give away', short: 'Give away', icon: '🎁' },
];

export const STATUSES = {
  reading: { label: 'Reading', short: 'Reading' },
  read: { label: 'Read', short: 'Read' },
  want: { label: 'Want to read', short: 'Want to read' },
  unread: { label: 'Not read yet', short: 'Not read yet' },
  wishlist: { label: 'Wishlist', short: 'Wishlist' },
  unsorted: { label: 'To sort', short: 'To sort' },
};

export const COLLECTION_COLORS = ['#E6DDF7', '#F9D9E3', '#DDF1E7', '#FCEBD6', '#DCE8FA', '#F7E1F0', '#E3F3F6', '#FFF0C9'];

const blank = () => ({
  v: 1,
  createdAt: Date.now(),
  settings: {
    name: '',
    onboarded: false,
    goal: 24,
    goals: { 2027: 50 },
    rewardEvery: 3,
    rewardFrom: 'Dziugas',
    rewardProgress: 0,
    rewardsEarned: 0,
    loveNotes: true,
    loveRate: 15,
    haptics: true,
    sounds: true,
    loveMessages: DEFAULT_LOVE_NOTES.slice(),
    installHintDismissed: false,
    sample: false,
  },
  books: {},
  notes: {},
  collections: {},
  rooms: {},
  cases: {},
  shelves: {},
  log: [],
});

export let state = blank();
const listeners = new Set();
export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }

let saveTimer = null;
let commitHook = null;
export function setCommitHook(fn) { commitHook = fn; }
export function commit(opts = {}) {
  state.updatedAt = Date.now();
  if (commitHook) { try { commitHook(); } catch (e) {} }
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => kvSet('state', state).catch((e) => console.warn('save failed', e)), 250);
  if (!opts.silent) listeners.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });
}
export function flush() { clearTimeout(saveTimer); return kvSet('state', state); }

// ---------- Dziugas's own shelf ----------
// On his phone the library in here is his own (hers arrives separately, from the cloud).
export const isHis = () => state.settings.cloudRole === 'viewer';
export const inMine = () => typeof document !== 'undefined' && document.body.classList.contains('mine'); // on his side of the app right now
export const tagList = () => (inMine() ? TAGS.slice(0, 3) : TAGS);
// First time only: his name, his goals, and no gift-book deal or love notes.
export function ensureMine() {
  if (state.settings.libraryOf === 'his') return;
  Object.assign(state.settings, { libraryOf: 'his', cloudRole: 'viewer', onboarded: true, name: state.settings.name || 'Dziugas', goals: {}, goal: 12, dailyPages: 10, loveNotes: false, seriesFirst: true, tickedFix: true, trackedOnly: true });
  commit({ silent: true });
}

export async function load() {
  try {
    const saved = await kvGet('state');
    if (saved && saved.v) {
      const b = blank();
      state = Object.assign(b, saved);
      state.settings = Object.assign(blank().settings, saved.settings || {});
      if (!Array.isArray(state.settings.loveMessages) || !state.settings.loveMessages.length) {
        state.settings.loveMessages = DEFAULT_LOVE_NOTES.slice();
      }
    }
  } catch (e) { console.warn('load failed', e); }
  seriesFirst();
  tidyUnread();
  tidyTicked();
  tidyTracked();
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  return state;
}

export function replaceState(next) { state = Object.assign(blank(), next); state.settings = Object.assign(blank().settings, next.settings || {}); seriesFirst(); tidyUnread(); tidyTicked(); tidyTracked(); commit(); }

// Once: "set" used to be the default, so her series were saved as sets. Everything becomes a series,
// except a real collection like the Penguin Little Black Classics (or one with numbered look-alike covers).
function seriesFirst() {
  if (state.settings.seriesFirst) return;
  for (const c of Object.values(state.collections)) if (c.kind !== 'series' && !c.uniform && !/penguin|little black|black classic/i.test(c.name || '')) c.kind = 'series';
  state.settings.seriesFirst = true;
}
export const kindWord = (c) => (c && c.kind !== 'series' ? 'collection' : 'series');

// ---------- helpers ----------
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export function dayKey(d = new Date()) {
  const x = new Date(d);
  return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0');
}
export const books = () => Object.values(state.books);
export const book = (id) => state.books[id];
export const authorsOf = (b) => (b && b.authors && b.authors.length ? b.authors.join(', ') : 'Unknown author');

export function byStatus(status) { return books().filter((b) => b.status === status); }
export function readingNow() { return byStatus('reading').sort((a, b) => (a.order ?? 999) - (b.order ?? 999) || (b.lastReadAt || 0) - (a.lastReadAt || 0)); }
export function upNext() { return byStatus('want').sort((a, b) => (a.queue ?? 9999) - (b.queue ?? 9999) || a.addedAt - b.addedAt); }
export function withTag(tag) { return books().filter((b) => (b.tags || []).includes(tag)); }
// barcodes = numbers she scanned that no book database knows, matched by hand to a book found by its title
export function findByISBN(isbn) { return books().find((b) => isbn && (b.isbn === isbn || (b.barcodes || []).includes(isbn))); }
export function rememberBarcode(id, isbn) {
  const b = state.books[id];
  if (!b || !isbn || b.isbn === isbn || (b.barcodes || []).includes(isbn)) return;
  b.barcodes = (b.barcodes || []).concat(isbn);
  commit();
}

export function shelfCounts() {
  const all = books();
  return [
    { key: 'status:reading', label: 'Reading', count: all.filter((b) => b.status === 'reading').length },
    { key: 'status:read', label: 'Read', count: all.filter((b) => b.status === 'read').length },
    { key: 'tag:fav', label: 'Favourites', count: all.filter((b) => (b.tags || []).includes('fav')).length, tone: 'pink' },
    { key: 'tag:again', label: 'Read again', count: all.filter((b) => (b.tags || []).includes('again')).length, tone: 'lilac' },
    { key: 'status:want', label: 'Want to read', count: all.filter((b) => b.status === 'want').length },
    { key: 'status:unread', label: 'Not read yet', count: all.filter((b) => b.status === 'unread').length },
    { key: 'tag:nolike', label: "Didn't like", count: all.filter((b) => (b.tags || []).includes('nolike')).length },
    { key: 'tag:never', label: 'Not again', count: all.filter((b) => (b.tags || []).includes('never')).length },
    { key: 'tag:give', label: 'Give away', count: all.filter((b) => (b.tags || []).includes('give')).length, tone: 'peach' },
    { key: 'status:wishlist', label: 'Wishlist', count: all.filter((b) => b.status === 'wishlist').length, tone: 'pink' },
  ];
}

// Has she read it? The one answer every tick, tile and number uses. A book marked "Not read yet" never counts,
// and one she's reading again (or wants to) still does.
export const isRead = (b) => !!b && (b.status === 'read' || ((b.readCount || 0) > 0 && b.status !== 'unread' && b.status !== 'unsorted'));

// "I haven't read this after all": take back everything finishing it did — the date, the pages it filled in,
// the tick towards the gift book, a series marked complete. What's removed is kept in b.tookBack, and the
// returned function puts it all back.
const finishLog = (id, t) => state.log.filter((e) => e.bookId === id && (e.fin === t || Math.abs((e.t || 0) - t) < 2000));
export function forgetFinish(id) {
  const b = state.books[id];
  if (!b || !((b.readCount || 0) > 0 || (b.finishDates || []).length)) return null;
  const s = state.settings, c = b.collectionId && state.collections[b.collectionId];
  const dates = b.finishDates || [];
  const log = [...new Set(dates.flatMap((t) => finishLog(id, t)))];
  const was = { book: Object.assign({}, b), reward: s.rewardProgress, done: c ? c.completedAt : null };
  const counted = (state.settings.trackedOnly ? dates.filter((t) => isCounted(b, t)) : dates).length; // older copies: every finish counted
  b.tookBack = { finishDates: dates, readCount: b.readCount, log };
  state.log = state.log.filter((e) => !log.includes(e));
  s.rewardProgress = Math.max(0, (s.rewardProgress || 0) - counted);
  if (b.pages && b.page >= b.pages) b.page = Math.max(0, b.finishFrom != null ? b.finishFrom : log.length ? b.pages - log[log.length - 1].pages : 0);
  Object.assign(b, { readCount: 0, counted: [], finishDates: [], finishedAt: null, finishFrom: null });
  if (b.status === 'read') b.status = 'unread';
  if (c && c.completedAt && collectionProgress(c.id).read < c.total) c.completedAt = null;
  return () => {
    if (!state.books[id]) return;
    delete state.books[id].tookBack;
    Object.assign(state.books[id], was.book);
    state.log.push(...log); s.rewardProgress = was.reward;
    if (c && state.collections[c.id]) state.collections[c.id].completedAt = was.done;
    normaliseReadingOrder(); normaliseQueue(); commit();
  };
}
// Older versions left the tick on books that were changed back to "Not read yet".
function tidyUnread() { for (const b of Object.values(state.books)) if (b.status === 'unread') forgetFinish(b.id); }

// Once: ticking an old book "Read it" used to count as finishing it that day. Those books (never started, no pages
// logged, no date picked by hand) stay read, but lose the date and their place in the year and the gift-book count.
function tidyTicked() {
  const s = state.settings; if (s.tickedFix) return;
  s.tickedFix = true;
  const logged = new Set(state.log.map((e) => e.bookId));
  const byHand = (t) => { const d = new Date(t); return d.getHours() === 12 && !d.getMinutes() && !d.getSeconds() && !d.getMilliseconds(); };
  for (const b of Object.values(state.books)) {
    const dates = b.finishDates || [];
    if (b.status !== 'read' || b.startedAt || !dates.length || logged.has(b.id) || dates.some(byHand)) continue;
    b.tickedOn = dates;
    Object.assign(b, { counted: [], finishDates: [], finishedAt: null, finishFrom: null, readCount: Math.max(1, b.readCount || 0) });
    s.rewardProgress = Math.max(0, (s.rewardProgress || 0) - dates.length);
  }
}

// What counts towards her year: only books she tracked. b.counted holds the finish dates that count. A finish counts when
// she had added pages for the book since the last time she finished it, or typed her way to the last page.
const wasTracked = (b, t) => {
  const before = Math.max(0, ...(b.finishDates || []).filter((x) => x < t));
  return state.log.some((e) => e.bookId === b.id && e.pages > 0 && !e.fin && e.t > before && e.t < t - 2000);
};
// Once: finishes with no pages behind them (books she was only adding to Shelfie) stop counting. They stay read.
function tidyTracked() {
  const s = state.settings; if (s.trackedOnly) return;
  s.trackedOnly = true;
  for (const b of Object.values(state.books)) {
    const dates = b.finishDates || []; if (!dates.length) continue;
    b.counted = b.sample ? dates.slice() : dates.filter((t) => wasTracked(b, t));
    const off = dates.filter((t) => !b.counted.includes(t));
    if (!off.length) continue;
    const log = [...new Set(off.flatMap((t) => finishLog(b.id, t)))]; // pages filled in by tapping "Finished", not read
    if (log.length) { b.untracked = log; state.log = state.log.filter((e) => !log.includes(e)); }
    s.rewardProgress = Math.max(0, (s.rewardProgress || 0) - off.length);
  }
}
export const isCounted = (b, t) => (b.counted || []).includes(t);
// Her own say in the stats: count this finish, or don't.
export function setCounted(id, t, on) {
  const b = state.books[id]; if (!b || !t || isCounted(b, t) === !!on) return;
  b.counted = on ? (b.counted || []).concat(t) : b.counted.filter((x) => x !== t);
  if (on) bumpReward(); else state.settings.rewardProgress = Math.max(0, (state.settings.rewardProgress || 0) - 1);
  commit();
}

// Change when a book was finished. was = the old date (or null to add one), t = the new one (null takes that one away).
export function setFinishDate(id, was, t) {
  const b = state.books[id]; if (!b) return;
  const dates = (b.finishDates || []).filter((x) => x !== was);
  if (was) for (const e of finishLog(id, was)) { if (t) { e.d = dayKey(t); e.fin = t; e.t = t; } else state.log = state.log.filter((x) => x !== e); }
  if (was && isCounted(b, was)) { if (t) b.counted = b.counted.map((x) => (x === was ? t : x)); else setCounted(id, was, false); }
  if (t) dates.push(t); else b.readCount = Math.max(1, (b.readCount || 1) - 1);
  b.finishDates = dates.sort((x, y) => x - y);
  b.finishedAt = dates.length ? dates[dates.length - 1] : null;
  b.readCount = Math.max(b.readCount || 0, dates.length, 1);
  commit();
}

// ---------- mutations ----------
export function addBook(data) {
  const id = uid();
  const b = Object.assign({
    id, isbn: '', title: 'Untitled', subtitle: '', authors: [], pages: 0, publisher: '', year: '', description: '',
    categories: [], coverUrl: '', coverId: null, ownCoverId: null, tint: null,
    status: 'unsorted', tags: [], page: 0, rating: 0, review: '', readCount: 0,
    order: null, queue: null, collectionId: null, collectionNo: null, seriesName: '', seriesNo: null,
    shelfId: null, placeX: null, addedAt: Date.now(), startedAt: null, finishedAt: null, lastReadAt: null, finishDates: [],
  }, data, { id });
  state.books[id] = b;
  if (b.status === 'reading') { b.order = readingNow().length; b.startedAt = b.startedAt || Date.now(); }
  if (b.status === 'want') b.queue = upNext().length;
  commit();
  return b;
}

export function updateBook(id, patch, opts) {
  const b = state.books[id];
  if (!b) return null;
  Object.assign(b, patch);
  commit(opts);
  return b;
}

export function setStatus(id, status, { typed = false } = {}) {
  const b = state.books[id];
  if (!b) return { finished: false };
  const prev = b.status;
  if (prev === status) return { finished: false };
  let undo = null;
  if (status === 'unread') { // "Not read yet" means just that
    undo = forgetFinish(id);
    if (undo) b.page = 0;
  }
  b.status = status;
  let finished = false, counted = false;
  if (status === 'reading') {
    b.order = -1; // newly started goes to top
    b.startedAt = b.startedAt || Date.now();
    b.lastReadAt = Date.now();
    if (prev === 'read') { b.page = 0; b.startedAt = Date.now(); }
    normaliseReadingOrder();
  }
  if (status === 'want') { b.queue = upNext().filter((x) => x.id !== id).length; }
  if (status === 'read') {
    // Only a book she was reading counts as finished today. Ticking off one she read long ago just marks it read.
    if (prev === 'reading') {
      finished = true;
      const now = Date.now();
      counted = typed || wasTracked(b, now + 2001);
      if (counted) b.counted = (b.counted || []).concat(now);
      b.finishedAt = now;
      b.finishDates = (b.finishDates || []).concat(now);
      b.finishFrom = b.page || 0;
      b.readCount = (b.readCount || 0) + 1;
      if (counted && typed !== 'exact' && b.pages && b.page < b.pages) logPages(id, b.pages - b.page, now);
      if (b.pages) b.page = b.pages;
      if (counted) bumpReward();
    } else {
      b.readCount = Math.max(1, b.readCount || 0);
    }
  }
  normaliseReadingOrder();
  normaliseQueue();
  commit();
  return { finished, counted, undo };
}

// typed: she entered pages up to the end, rather than just tapping Finished
export function finishBook(id, opts) {
  const b = state.books[id];
  if (!b || b.status === 'read') return { finished: false };
  if (b.status !== 'reading') { b.status = 'reading'; }
  return setStatus(id, 'read', opts);
}

function bumpReward() {
  const s = state.settings;
  s.rewardProgress = (s.rewardProgress || 0) + 1;
}
export function rewardReady() { return state.settings.rewardProgress >= state.settings.rewardEvery; }
export function claimReward() {
  const s = state.settings;
  s.rewardProgress = Math.max(0, s.rewardProgress - s.rewardEvery);
  s.rewardsEarned = (s.rewardsEarned || 0) + 1;
  commit();
}

export function normaliseReadingOrder() {
  readingNow().forEach((b, i) => { b.order = i; });
}
export function normaliseQueue() {
  upNext().forEach((b, i) => { b.queue = i; });
}
export function reorder(kind, ids) {
  ids.forEach((id, i) => { const b = state.books[id]; if (b) b[kind === 'reading' ? 'order' : 'queue'] = i; });
  commit();
}

export function logPages(bookId, pages, fin) {
  if (!pages) return;
  state.log.push(Object.assign({ d: dayKey(), t: Date.now(), bookId, pages }, fin ? { fin } : {}));
}

export function setPage(id, page) {
  const b = state.books[id];
  if (!b) return;
  const diff = page - (b.page || 0);
  if (diff > 0) logPages(id, diff);
  b.page = page;
  b.lastReadAt = Date.now();
  if (b.status !== 'reading' && b.status !== 'read') { b.status = 'reading'; b.order = -1; b.startedAt = b.startedAt || Date.now(); normaliseReadingOrder(); normaliseQueue(); }
  commit();
}

// "I read till page 30": the pages in between are worked out from where he stopped last time.
// from = the page he started on. Pages 6 to 15 are 10 pages (both read); after stopping on 15, reading till 30 adds 15.
export const hasStarted = (b) => (b.page || 0) > 0;
export const pagesBetween = (b, from, to) => (hasStarted(b) && from === b.page ? to - from : to - from + 1);
export function logReading(id, from, to) {
  const b = state.books[id]; if (!b) return 0;
  const n = Math.max(0, pagesBetween(b, from, to));
  if (n) state.log.push({ d: dayKey(), t: Date.now(), bookId: id, pages: n, from, to });
  if (!hasStarted(b)) b.firstPage = from;
  b.page = to; b.lastReadAt = Date.now();
  if (b.status !== 'reading' && b.status !== 'read') { b.status = 'reading'; b.order = -1; b.startedAt = b.startedAt || Date.now(); normaliseReadingOrder(); normaliseQueue(); }
  commit();
  return n;
}
export const sessionsOf = (id) => state.log.filter((e) => e.bookId === id && e.pages > 0).sort((a, b) => b.t - a.t);
// Take back one logged session. If it was the latest, the book goes back to the page before it.
export function removeSession(id, t) {
  const b = state.books[id], s = sessionsOf(id), e = s.find((x) => x.t === t); if (!b || !e) return;
  const latest = s[0] === e, prev = s[1];
  state.log = state.log.filter((x) => x !== e); forgetFor(e.t + ':' + e.bookId);
  if (latest && b.status === 'reading' && e.from != null) b.page = prev && prev.to != null ? prev.to : prev ? Math.max(0, e.from) : 0;
  commit();
}

export function toggleTag(id, tag) {
  const b = state.books[id];
  if (!b) return;
  const t = new Set(b.tags || []);
  if (t.has(tag)) t.delete(tag); else t.add(tag);
  // opposites
  if (tag === 'fav' && t.has('fav')) t.delete('nolike');
  if (tag === 'nolike' && t.has('nolike')) t.delete('fav');
  if (tag === 'again' && t.has('again')) t.delete('never');
  if (tag === 'never' && t.has('never')) t.delete('again');
  b.tags = [...t];
  commit();
}

// So merging in his backup can't bring back something he deleted. (Only kept for his shelf.)
const forgetFor = (key) => { if (state.settings.libraryOf === 'his') (state.settings.removed || (state.settings.removed = {}))[key] = 1; };
export async function deleteBook(id) {
  const b = state.books[id];
  if (!b) return;
  for (const n of Object.values(state.notes)) if (n.bookId === id) await deleteNote(n.id, true);
  for (const s of Object.values(state.shelves)) s.bookIds = (s.bookIds || []).filter((x) => x !== id);
  if (b.coverId) { photoDel(b.coverId).catch(() => {}); forgetPhotoURL(b.coverId); }
  if (b.ownCoverId) { photoDel(b.ownCoverId).catch(() => {}); forgetPhotoURL(b.ownCoverId); }
  delete state.books[id]; forgetFor(id);
  normaliseReadingOrder();
  normaliseQueue();
  commit();
}

// ---------- notes ----------
export function addNote(data) {
  const id = uid();
  state.notes[id] = Object.assign({ id, bookId: null, kind: 'thought', text: '', page: null, tags: [], photoId: null, createdAt: Date.now() }, data, { id });
  commit();
  return state.notes[id];
}
export function updateNote(id, patch) { Object.assign(state.notes[id], patch); commit(); }
export async function deleteNote(id, silent) {
  const n = state.notes[id];
  if (!n) return;
  if (n.photoId) { photoDel(n.photoId).catch(() => {}); forgetPhotoURL(n.photoId); }
  delete state.notes[id]; forgetFor(id);
  if (!silent) commit();
}
export const notesFor = (bookId) => Object.values(state.notes).filter((n) => n.bookId === bookId).sort((a, b) => b.createdAt - a.createdAt);

// ---------- collections ----------
export function addCollection(data) {
  const id = uid();
  const n = Object.keys(state.collections).length;
  state.collections[id] = Object.assign({ id, name: 'New series', kind: 'series', total: 5, color: COLLECTION_COLORS[n % COLLECTION_COLORS.length], uniform: false, createdAt: Date.now(), completedAt: null }, data, { id });
  commit();
  return state.collections[id];
}
export function updateCollection(id, patch) { Object.assign(state.collections[id], patch); commit(); }
export function deleteCollection(id) {
  for (const b of books()) if (b.collectionId === id) { b.collectionId = null; b.collectionNo = null; }
  delete state.collections[id];
  commit();
}
export const collectionBooks = (id) => books().filter((b) => b.collectionId === id).sort((a, b) => (a.collectionNo ?? 9999) - (b.collectionNo ?? 9999));
export function collectionProgress(id) {
  const c = state.collections[id];
  const bs = collectionBooks(id);
  const owned = bs.filter((b) => b.status !== 'wishlist').length;
  const read = bs.filter(isRead).length;
  return { total: c ? c.total : 0, owned, read, books: bs };
}
// Put a book in a collection: at the number asked for if it's free, otherwise in the first empty spot.
// If every spot is taken the collection grows to fit. Returns the number it got.
export function addToCollection(bookId, cid, want) {
  const b = state.books[bookId], c = state.collections[cid];
  if (!b || !c) return null;
  const taken = new Set(collectionBooks(cid).filter((x) => x.id !== bookId).map((x) => x.collectionNo));
  let n = want > 0 && !taken.has(want) ? want : 1;
  while (taken.has(n)) n++;
  b.collectionId = cid; b.collectionNo = n;
  if (n > c.total) c.total = n;
  if (c.completedAt && collectionProgress(cid).read < c.total) c.completedAt = null;
  commit();
  return n;
}
// returns true if this finish completed the collection
export function checkCollectionComplete(bookId) {
  const b = state.books[bookId];
  if (!b || !b.collectionId) return false;
  const c = state.collections[b.collectionId];
  if (!c || c.completedAt) return false;
  const p = collectionProgress(c.id);
  if (c.total > 0 && p.read >= c.total) { c.completedAt = Date.now(); commit(); return true; }
  return false;
}

// ---------- places ----------
export function addRoom(name) { const id = uid(); state.rooms[id] = { id, name, createdAt: Date.now() }; commit(); return state.rooms[id]; }
export function addCase(roomId, name) { const id = uid(); state.cases[id] = { id, roomId, name, createdAt: Date.now() }; commit(); return state.cases[id]; }
export function addShelf(caseId, name) { const id = uid(); state.shelves[id] = { id, caseId, name, bookIds: [], photoIds: [], createdAt: Date.now() }; commit(); return state.shelves[id]; }
export function shelfPath(shelfId) {
  const s = state.shelves[shelfId]; if (!s) return null;
  const c = state.cases[s.caseId]; const r = c ? state.rooms[c.roomId] : null;
  return { shelf: s, bookcase: c, room: r };
}
export function placeBookOnShelf(bookId, shelfId, index) {
  for (const s of Object.values(state.shelves)) { s.bookIds = (s.bookIds || []).filter((x) => x !== bookId); if (s.stacks && s.stacks[bookId]) { delete s.stacks[bookId]; tidyStacks(s); } }
  const s = state.shelves[shelfId];
  if (!s) return;
  if (index == null || index > s.bookIds.length) s.bookIds.push(bookId); else s.bookIds.splice(index, 0, bookId);
  const b = state.books[bookId];
  if (b) { b.shelfId = shelfId; b.placeX = null; }
  commit();
}
// ---------- stacks: books lying flat in a pile on a shelf ----------
// shelf.stacks maps bookId -> stackId. Books in one stack sit next to each other in shelf.bookIds,
// bottom book first. Anything else on the shelf stands up as normal.
export function unitsOf(ids, sidOf) {
  const out = [];
  for (const id of ids) {
    const sid = sidOf(id);
    const last = out[out.length - 1];
    if (sid && last && last.sid === sid) last.ids.push(id);
    else out.push({ sid: sid || null, ids: [id] });
  }
  return out;
}
export function shelfUnits(shelf) { const st = shelf.stacks || {}; return unitsOf(shelf.bookIds || [], (id) => st[id]); }
export function tidyStacks(shelf) {
  const st = shelf.stacks || (shelf.stacks = {});
  for (const id of Object.keys(st)) if (!(shelf.bookIds || []).includes(id)) delete st[id];
  const seen = new Set();
  for (const u of shelfUnits(shelf)) {
    if (!u.sid) continue;
    if (seen.has(u.sid)) { const n = uid(); for (const id of u.ids) st[id] = n; } // split piles get their own id
    seen.add(u.sid);
  }
}
// ids: top first (the order she taps them in)
export function makeStack(shelfId, idsTopFirst) {
  const s = state.shelves[shelfId]; if (!s || !idsTopFirst.length) return;
  const bottomFirst = [...idsTopFirst].reverse();
  const at = Math.min(...bottomFirst.map((id) => s.bookIds.indexOf(id)).filter((i) => i >= 0));
  const rest = s.bookIds.filter((id) => !bottomFirst.includes(id));
  const before = s.bookIds.slice(0, at).filter((id) => !bottomFirst.includes(id)).length;
  rest.splice(before, 0, ...bottomFirst);
  s.bookIds = rest;
  const st = s.stacks || (s.stacks = {});
  const sid = uid();
  for (const id of bottomFirst) { st[id] = sid; const b = state.books[id]; if (b) { b.shelfId = shelfId; b.placeX = null; } }
  tidyStacks(s); commit();
}
export function unstack(shelfId, sid) {
  const s = state.shelves[shelfId]; if (!s || !s.stacks) return;
  for (const [id, v] of Object.entries(s.stacks)) if (v === sid) delete s.stacks[id];
  commit();
}
export function setStackOrder(shelfId, sid, idsTopFirst) {
  const s = state.shelves[shelfId]; if (!s) return;
  const bottomFirst = [...idsTopFirst].reverse();
  const at = s.bookIds.findIndex((id) => (s.stacks || {})[id] === sid);
  const rest = s.bookIds.filter((id) => !bottomFirst.includes(id));
  const before = s.bookIds.slice(0, at).filter((id) => !bottomFirst.includes(id)).length;
  rest.splice(before, 0, ...bottomFirst);
  s.bookIds = rest; commit();
}
export function addToStack(shelfId, sid, bookId) {
  const s = state.shelves[shelfId]; if (!s) return;
  for (const o of Object.values(state.shelves)) if (o.id !== shelfId && o.bookIds.includes(bookId)) { o.bookIds = o.bookIds.filter((x) => x !== bookId); if (o.stacks) delete o.stacks[bookId]; }
  s.bookIds = s.bookIds.filter((x) => x !== bookId);
  const last = s.bookIds.reduce((a, id, i) => ((s.stacks || {})[id] === sid ? i : a), -1);
  s.bookIds.splice(last + 1, 0, bookId);
  (s.stacks || (s.stacks = {}))[bookId] = sid;
  const b = state.books[bookId]; if (b) { b.shelfId = shelfId; b.placeX = null; }
  commit();
}
export function standUp(shelfId, bookId) {
  const s = state.shelves[shelfId]; if (!s || !s.stacks) return;
  const sid = s.stacks[bookId]; delete s.stacks[bookId];
  // move it just to the right of its old pile
  s.bookIds = s.bookIds.filter((x) => x !== bookId);
  const last = s.bookIds.reduce((a, id, i) => (s.stacks[id] === sid ? i : a), -1);
  s.bookIds.splice(last + 1, 0, bookId);
  tidyStacks(s); commit();
}
export function removeFromShelf(bookId) {
  for (const s of Object.values(state.shelves)) { s.bookIds = (s.bookIds || []).filter((x) => x !== bookId); if (s.stacks && s.stacks[bookId]) { delete s.stacks[bookId]; tidyStacks(s); } }
  const b = state.books[bookId]; if (b) { b.shelfId = null; b.placeX = null; }
  commit();
}
export function deleteRoom(id) {
  for (const c of Object.values(state.cases)) if (c.roomId === id) deleteCase(c.id, true);
  delete state.rooms[id]; commit();
}
export function deleteCase(id, silent) {
  for (const s of Object.values(state.shelves)) if (s.caseId === id) deleteShelf(s.id, true);
  delete state.cases[id]; if (!silent) commit();
}
export function deleteShelf(id, silent) {
  const s = state.shelves[id]; if (!s) return;
  for (const bid of s.bookIds || []) { const b = state.books[bid]; if (b) { b.shelfId = null; b.placeX = null; } }
  for (const p of s.photoIds || []) { photoDel(p).catch(() => {}); forgetPhotoURL(p); }
  delete state.shelves[id]; if (!silent) commit();
}
export function bookPlace(bookId) {
  const b = state.books[bookId]; if (!b || !b.shelfId) return null;
  const p = shelfPath(b.shelfId); if (!p) return null;
  const units = shelfUnits(p.shelf);
  const ui = units.findIndex((u) => u.ids.includes(bookId));
  const u = units[ui] || { ids: [bookId] };
  const stack = u.sid ? { fromTop: u.ids.length - u.ids.indexOf(bookId), size: u.ids.length } : null;
  return Object.assign(p, { index: ui, count: units.length, books: p.shelf.bookIds.length, stack });
}

// ---------- stats ----------
// Each year has its own goal. 2027: 50 books, set by Dziugas for her.
export function goalFor(y = new Date().getFullYear()) {
  const g = state.settings.goals || {}, ys = Object.keys(g).map(Number).filter((x) => x <= y);
  return ys.length ? g[Math.max(...ys)] : state.settings.goal;
}
export function setGoal(y, n) { state.settings.goals = Object.assign({}, state.settings.goals, { [y]: n }); commit(); }

export function finishedInYear(y = new Date().getFullYear()) {
  const out = [];
  for (const b of books()) if (isRead(b)) for (const t of b.counted || []) if (new Date(t).getFullYear() === y) out.push({ book: b, t });
  return out.sort((a, b) => a.t - b.t);
}
export function pagesByDay() {
  const m = {};
  for (const e of state.log) if (e.pages > 0) m[e.d] = (m[e.d] || 0) + e.pages;
  return m;
}
export function streak() {
  const m = pagesByDay();
  let n = 0; const d = new Date();
  if (!m[dayKey(d)]) d.setDate(d.getDate() - 1); // today not logged yet still keeps streak alive
  while (m[dayKey(d)]) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
export function pagesToday() { return pagesByDay()[dayKey()] || 0; }

// ---------- photos ----------
export async function savePhoto(blob) { const id = 'p_' + uid(); await photoSet(id, blob); return id; }

export async function wipeEverything() {
  state = blank();
  await photoClear();
  await flush();
  commit();
}
