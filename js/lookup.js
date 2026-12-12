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
  };
}

async function google(isbn) {
  const j = await getJSON('https://www.googleapis.com/books/v1/volumes?q=isbn:' + isbn);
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

const FIELDS = '&fields=items(id,volumeInfo(title,subtitle,authors,pageCount,publishedDate,description,categories,imageLinks,industryIdentifiers,language,averageRating,ratingsCount))';
const cache = new Map();
// Live suggestions while typing. Cancels the previous request when a new letter is typed.
export async function suggestBooks(query, { signal, max = 10, raw = false } = {}) {
  const q = query.trim();
  if (q.length < 2) return [];
  const key = (raw ? 'r:' : 'q:') + q.toLowerCase() + ':' + max;
  if (cache.has(key)) return cache.get(key);
  const url = 'https://www.googleapis.com/books/v1/volumes?printType=books&orderBy=relevance&maxResults=' + max + '&q=' + encodeURIComponent(q) + FIELDS;
  const r = await fetch(url, { signal });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const j = await r.json();
  const seen = new Set();
  const out = (j.items || []).map(fromGoogle).filter((b) => {
    const k = b.title.toLowerCase() + '|' + (b.authors[0] || '').toLowerCase();
    if (seen.has(k)) return false; seen.add(k); return true;
  }).map((b) => { b.coverCandidates = [b.coverUrl].filter(Boolean); return b; });
  cache.set(key, out);
  if (cache.size > 200) cache.delete(cache.keys().next().value);
  return out;
}

export async function searchBooks(query) {
  const q = encodeURIComponent(query.trim());
  const j = await getJSON('https://www.googleapis.com/books/v1/volumes?maxResults=15&printType=books&q=' + q);
  return (j.items || []).map(fromGoogle).map((b) => { b.coverCandidates = [b.coverUrl].filter(Boolean); return b; });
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
