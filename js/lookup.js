// Looking up books: barcode (ISBN) -> title, author, cover, pages. Free public APIs, no keys needed.
// Google Books first (good metadata), Open Library as a fallback and for nicer large covers.

export function cleanISBN(raw) { return String(raw || '').replace(/[^0-9Xx]/g, '').toUpperCase(); }

export function isValidISBN13(s) {
  if (!/^\d{13}$/.test(s)) return false;
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(s[i]) * (i % 2 ? 3 : 1);
  return (10 - (sum % 10)) % 10 === Number(s[12]);
}
export function isValidISBN10(s) {
  if (!/^\d{9}[\dX]$/.test(s)) return false;
  let sum = 0;
  for (let i = 0; i < 10; i++) sum += (s[i] === 'X' ? 10 : Number(s[i])) * (10 - i);
  return sum % 11 === 0;
}
export function isbn10to13(s) {
  const core = '978' + s.slice(0, 9);
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(core[i]) * (i % 2 ? 3 : 1);
  return core + ((10 - (sum % 10)) % 10);
}
// A scanned EAN-13 is a book if it starts 978/979.
export function isBookBarcode(code) { return isValidISBN13(code) && /^97[89]/.test(code); }
export function normaliseISBN(raw) {
  const s = cleanISBN(raw);
  if (isValidISBN13(s)) return s;
  if (isValidISBN10(s)) return isbn10to13(s);
  return null;
}

// Shelfie's own Google Books key (locked to jugi360.github.io and the Books API), so search
// doesn't depend on Google's shared free allowance that everyone else uses up.
const GKEY = 'AIzaSyCIpc1LlMwQogqt9lFtsDtW1f0spWlv6IE';
const gk = (url) => url + (url.includes('?') ? '&' : '?') + 'country=IE&key=' + GKEY;

async function getJSON(url, ms = 9000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}

const https = (u) => (u ? u.replace(/^http:/, 'https:') : '');
function googleCover(links) {
  if (!links) return '';
  const u = links.extraLarge || links.large || links.medium || links.thumbnail || links.smallThumbnail || '';
  return https(u).replace('&edge=curl', '').replace('zoom=5', 'zoom=1');
}
function yearOf(d) { const m = String(d || '').match(/\d{4}/); return m ? m[0] : ''; }

function fromGoogle(item) {
  const v = item.volumeInfo || {};
  const isbn = (v.industryIdentifiers || []).find((x) => x.type === 'ISBN_13');
  return {
    isbn: isbn ? isbn.identifier : '',
    title: v.title || 'Untitled',
    subtitle: v.subtitle || '',
    authors: v.authors || [],
    pages: v.pageCount || 0,
    publisher: v.publisher || '',
    year: yearOf(v.publishedDate),
    description: (v.description || '').replace(/<[^>]+>/g, ''),
    categories: v.categories || [],
    coverUrl: googleCover(v.imageLinks),
    language: v.language || '',
    _ed: v.ratingsCount || 0,
  };
}

async function google(isbn) {
  if (!googleOK()) return null;
  let j;
  try { j = await getJSON(gk('https://www.googleapis.com/books/v1/volumes?q=isbn:' + isbn)); } catch (e) { const m = String(e.message).match(/HTTP (\d+)/); googleFailed(m ? +m[1] : 0); throw e; }
  if (!j.items || !j.items.length) return null;
  const b = fromGoogle(j.items[0]);
  b.isbn = isbn;
  return b;
}

async function openLibrary(isbn) {
  const j = await getJSON('https://openlibrary.org/api/books?bibkeys=ISBN:' + isbn + '&format=json&jscmd=data');
  const d = j['ISBN:' + isbn];
  if (!d) return null;
  return {
    isbn,
    title: d.title || 'Untitled',
    subtitle: d.subtitle || '',
    authors: (d.authors || []).map((a) => a.name),
    pages: d.number_of_pages || 0,
    publisher: (d.publishers || [])[0] ? d.publishers[0].name : '',
    year: yearOf(d.publish_date),
    description: '',
    categories: (d.subjects || []).slice(0, 3).map((s) => s.name),
    coverUrl: d.cover ? https(d.cover.large || d.cover.medium || '') : '',
    seriesName: '',
  };
}

// Open Library has a cover for many books even when the data call has none.
export const openLibraryCoverURL = (isbn) => 'https://covers.openlibrary.org/b/isbn/' + isbn + '-L.jpg?default=false';

export async function lookupISBN(isbn) {
  const [g, o] = await Promise.allSettled([google(isbn), openLibrary(isbn)]);
  const gb = g.status === 'fulfilled' ? g.value : null;
  const ol = o.status === 'fulfilled' ? o.value : null;
  if (!gb && !ol) {
    if (g.status === 'rejected' && o.status === 'rejected') throw new Error('offline');
    return null;
  }
  const out = Object.assign({}, ol || {}, gb || {});
  if (gb && ol) {
    if (!gb.pages && ol.pages) out.pages = ol.pages;
    if (!gb.authors.length && ol.authors.length) out.authors = ol.authors;
    // Open Library large covers are usually sharper than Google's thumbnails.
    if (ol.coverUrl) out.coverUrl = ol.coverUrl;
  }
  out.coverCandidates = [out.coverUrl, openLibraryCoverURL(isbn), gb && gb.coverUrl].filter(Boolean);
  return out;
}

// ---------- Open Library search: the backup when Google says no (its free daily allowance runs out) ----------
let googleDownUntil = 0;
const googleOK = () => Date.now() > googleDownUntil;
function googleFailed(status) { if (status === 429 || status === 403 || status === 0) googleDownUntil = Date.now() + 15 * 60e3; }
const OL_FIELDS = 'key,title,subtitle,author_name,isbn,cover_i,number_of_pages_median,first_publish_year,subject,publisher,language,edition_count';
function fromOL(d) {
  const isbns = d.isbn || [];
  const isbn = isbns.find((x) => x.length === 13 && x.startsWith('978')) || isbns.find((x) => x.length === 13) || '';
  return {
    isbn,
    title: d.title || 'Untitled',
    subtitle: d.subtitle || '',
    authors: d.author_name || [],
    pages: d.number_of_pages_median || 0,
    publisher: (d.publisher || [])[0] || '',
    year: d.first_publish_year ? String(d.first_publish_year) : '',
    description: '',
    categories: (d.subject || []).slice(0, 3),
    coverUrl: d.cover_i ? 'https://covers.openlibrary.org/b/id/' + d.cover_i + '-L.jpg' : '',
    language: (d.language || [])[0] || '',
    _ed: d.edition_count || 0,
  };
}
async function olSearch(query, { max = 15, signal } = {}) {
  let params = '';
  const a = query.match(/inauthor:"([^"]+)"/i), sub = query.match(/subject:"([^"]+)"/i), isb = query.match(/isbn:(\d+)/i);
  if (a) params = 'author=' + encodeURIComponent(a[1]) + '&sort=rating';
  else if (sub) params = 'subject=' + encodeURIComponent(sub[1].toLowerCase()) + '&sort=rating';
  else if (isb) params = 'isbn=' + isb[1];
  const one = async (ps) => {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 9000);
    if (signal) signal.addEventListener('abort', () => ctl.abort(), { once: true });
    try {
      const r = await fetch('https://openlibrary.org/search.json?' + ps + '&limit=' + max + '&fields=' + OL_FIELDS, { signal: ctl.signal });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return ((await r.json()).docs || []).map(fromOL);
    } finally { clearTimeout(t); }
  };
  if (params) return one(params);
  // typed words: titles starting with what she typed come first (so "pictu" finds "The Picture of…"), then everything else
  const q = query.trim();
  const [byTitle, byAll] = await Promise.allSettled([one('title=' + encodeURIComponent(q) + '*'), one('q=' + encodeURIComponent(q))]);
  if (byTitle.status === 'rejected' && byAll.status === 'rejected') throw byAll.reason;
  return rank([...(byTitle.value || []), ...(byAll.value || [])], q);
}
// best first: title starts with what she typed > author matches > popular (editions / ratings) > has a cover
function rank(list, q) {
  // ignore apostrophes (iPhones type ’ not ') and other punctuation
  const n = (x) => String(x || '').toLowerCase().replace(/['’‘`]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/^(the|a|an) /, '');
  const qn = n(q);
  // "title author" typed together: the title and the name are both inside what she typed
  const within = (s) => s.length > 2 && qn.length > s.length && (' ' + qn + ' ').includes(' ' + s + ' ');
  const both = (b) => {
    const t = n(b.title), who = b.authors.map(n);
    return (within(t) ? 4 * Math.min(1, t.length / (qn.length * 0.5)) : 0) + (who.some(within) ? 3 : who.some((a) => within(a.split(' ').pop())) ? 1.5 : 0);
  };
  const score = (b) => both(b) + (n(b.title).startsWith(qn) ? 4 : n(b.title).includes(qn) ? 2 : 0) + (b.authors.some((a) => n(a).includes(qn)) ? 3 : 0)
    + Math.min(4, Math.log10((b._ed || 0) + 1) * 1.6) + (b.coverUrl ? 1.5 : 0) + (b.description ? 0.5 : 0)
    - (/\b(collection set|books? (collection|set)|box(ed)? set|ebook collection|\d+ books)\b/i.test(b.title) ? 4 : 0); // box sets go to the bottom
  return list.map((b, i) => ({ b, s: score(b) - i * 0.01 })).sort((x, y) => y.s - x.s).map((x) => x.b);
}
async function googleSearch(url, signal) {
  if (!googleOK()) throw new Error('google resting');
  let r;
  try { r = await fetch(url, { signal }); } catch (e) { if (e.name === 'AbortError') throw e; googleFailed(0); throw e; }
  if (!r.ok) { googleFailed(r.status); throw new Error('HTTP ' + r.status); }
  const j = await r.json();
  return (j.items || []).map(fromGoogle);
}
// Google first (better descriptions); Open Library if Google fails or finds nothing.
async function anySearch(query, gUrl, { max, signal, both = false }) {
  const plain = !/(inauthor|subject|isbn):/i.test(query);
  if (!plain && both) {
    const [g, o] = await Promise.allSettled([googleSearch(gk(gUrl), signal), olSearch(query, { max, signal })]);
    if (signal && signal.aborted) throw new DOMException('aborted', 'AbortError');
    const gl = g.status === 'fulfilled' ? g.value : [], ol = o.status === 'fulfilled' ? o.value : [];
    if (!gl.length && !ol.length && o.status === 'rejected') throw o.reason;
    return rank(mergeShared(gl, ol), '');
  }
  if (!plain) {
    let list = [];
    try { list = await googleSearch(gk(gUrl), signal); } catch (e) { if (e.name === 'AbortError') throw e; }
    return list.length ? list : olSearch(query, { max, signal });
  }
  // typed words: ask both at once — Google has the blurbs, Open Library is better with half-typed words
  const [g, o] = await Promise.allSettled([googleSearch(gk(gUrl), signal), olSearch(query, { max, signal })]);
  if (signal && signal.aborted) throw new DOMException('aborted', 'AbortError');
  const gl = g.status === 'fulfilled' ? g.value : [], ol = o.status === 'fulfilled' ? o.value : [];
  if (!gl.length && !ol.length && g.status === 'rejected' && o.status === 'rejected') throw o.reason;
  // when both have the same book, keep Google's (it has the blurb) but borrow Open Library's popularity
  return rank(mergeShared(gl, ol), query.trim());
}
// when both services have the same book, Open Library's copy borrows Google's blurb and vice versa
function mergeShared(gl, ol) {
  const key = (b) => b.title.toLowerCase().replace(/^(the|a|an) /, '').split(/[:/(]/)[0].trim() + '|' + (b.authors[0] || '').toLowerCase().replace(/[^a-z]/g, '').slice(-8);
  const gBy = new Map(); for (const b of gl) if (!gBy.has(key(b))) gBy.set(key(b), b);
  for (const b of ol) { const m = gBy.get(key(b)); if (m) { m._ed = Math.max(m._ed, b._ed); if (!b.description) b.description = m.description; if (!b.pages) b.pages = m.pages; if (!m.coverUrl) m.coverUrl = b.coverUrl; } }
  return [...gl, ...ol];
}
const dedupe = (list) => { const seen = new Set(); return list.filter((b) => { const k = b.title.toLowerCase().replace(/^(the|a|an) /, '').split(/[:/(]/)[0].replace(/[^a-z0-9]+/g, '') + '|' + (b.authors[0] || '').toLowerCase().replace(/[^a-z]/g, '').slice(-8); if (seen.has(k)) return false; seen.add(k); return true; }); };
const withCovers = (b) => { b.coverCandidates = [b.coverUrl, b.isbn ? openLibraryCoverURL(b.isbn) : ''].filter(Boolean); return b; };

const FIELDS = '&fields=items(id,volumeInfo(title,subtitle,authors,pageCount,publishedDate,description,categories,imageLinks,industryIdentifiers,language,averageRating,ratingsCount))';
const cache = new Map();
// Live suggestions while typing. Cancels the previous request when a new letter is typed.
export async function suggestBooks(query, { signal, max = 10, raw = false, both = false } = {}) {
  const q = query.trim();
  if (q.length < 2) return [];
  const key = (raw ? 'r:' : both ? 'b:' : 'q:') + q.toLowerCase() + ':' + max;
  if (cache.has(key)) return cache.get(key);
  const url = 'https://www.googleapis.com/books/v1/volumes?printType=books&orderBy=relevance&maxResults=' + max + '&q=' + encodeURIComponent(q) + FIELDS;
  const out = dedupe(await anySearch(q, url, { max, signal, both })).map(withCovers);
  cache.set(key, out);
  if (cache.size > 200) cache.delete(cache.keys().next().value);
  return out;
}

export async function searchBooks(query) {
  const q = query.trim();
  const url = 'https://www.googleapis.com/books/v1/volumes?maxResults=15&printType=books&q=' + encodeURIComponent(q);
  return dedupe(await anySearch(q, url, { max: 15 })).map(withCovers);
}

// Download a cover so it works offline and so we can read its colours.
export async function fetchCover(candidates) {
  for (const url of candidates || []) {
    try {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 9000);
      const r = await fetch(url, { signal: ctl.signal, mode: 'cors' });
      clearTimeout(t);
      if (!r.ok) continue;
      const blob = await r.blob();
      if (!blob.type.startsWith('image/') || blob.size < 1500) continue; // 1x1 placeholder images
      return { blob, url };
    } catch (e) { /* try the next one */ }
  }
  return null;
}

// ---------- authors ----------
// "austen", "sally roo", "stephen k" → the real authors, most prolific first.
const authorCache = new Map();
export async function searchAuthors(query, { signal } = {}) {
  const q = query.trim().toLowerCase();
  if (q.length < 3) return [];
  if (authorCache.has(q)) return authorCache.get(q);
  const words = q.replace(/[^a-z0-9\u00c0-\u024f .'-]/g, ' ').split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const url = 'https://openlibrary.org/search/authors.json?q=' + encodeURIComponent(words.join(' ') + '*') + '&limit=20&sort=work_count%20desc';
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 8000);
  if (signal) signal.addEventListener('abort', () => ctl.abort(), { once: true });
  let docs = [];
  try { const r = await fetch(url, { signal: ctl.signal }); if (r.ok) docs = (await r.json()).docs || []; } finally { clearTimeout(t); }
  const norm = (x) => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]+/g, ' ');
  const qw = norm(words.join(' ')).split(' ').filter(Boolean);
  // every word she typed must start one of the words in the author's name (so "stephen k" ≠ Goethe)
  const fits = (name) => { const nw = norm(name).split(' ').filter(Boolean); return qw.every((w) => nw.some((x) => x.startsWith(w))); };
  const seen = new Set();
  const notPerson = /\b(pictures|staff|press|inc|ltd|publishing|publications|studios?|company|editors|corporation|association|society|department|university|council|group)\b/i;
  const out = docs.filter((d) => d.name && fits(d.name) && !notPerson.test(d.name) && (d.work_count || 0) >= 3).filter((d) => { const k = norm(d.name).replace(/ /g, ''); if (seen.has(k)) return false; seen.add(k); return true; })
    .slice(0, 3).map((d) => ({ name: d.name, works: d.work_count || 0, top: d.top_work || '', key: d.key || '' }));
  authorCache.set(q, out);
  return out;
}
// All the well-known books by one author, most popular first.
export async function booksByAuthor(name, { signal, max = 24 } = {}) {
  const last = name.toLowerCase().split(/\s+/).pop().replace(/[^a-z]/g, '');
  const list = await suggestBooks('inauthor:"' + name + '"', { signal, max, both: true });
  // her own language only (the same book in Romanian isn't much use), and only books really by this author
  const seen = new Set();
  return list.filter((b) => b.authors.some((a) => a.toLowerCase().replace(/[^a-z ]/g, '').includes(last)) && (!b.language || /^(en|eng)$/i.test(b.language)))
    .filter((b) => { const k = b.title.toLowerCase().split(/[:(]/)[0].replace(/[^a-z0-9]+/g, ''); if (seen.has(k)) return false; seen.add(k); return true; }); // one edition each
}
