// Downloads covers (so they work offline), works out each card's pastel tint,
// and retries look-ups that happened while offline.
import { state, updateBook, savePhoto, books } from './store.js';
import { fetchCover, lookupISBN, openLibraryCoverURL } from './lookup.js';
import { tintFromBlob, tintForTitle } from './tint.js';
import { photoGet } from './db.js';

const busy = new Set();

export async function processCover(id) {
  const b = state.books[id];
  if (!b || busy.has(id)) return;
  busy.add(id);
  try {
    if (b.ownCoverId) {
      const blob = await photoGet(b.ownCoverId);
      if (blob) { const t = await tintFromBlob(blob); if (t) updateBook(id, { tint: t }); }
      return;
    }
    if (!b.coverId) {
      const cands = (b.coverCandidates && b.coverCandidates.length ? b.coverCandidates : [b.coverUrl, b.isbn ? openLibraryCoverURL(b.isbn) : null]).filter(Boolean);
      if (!cands.length) { if (!b.tint) updateBook(id, { tint: tintForTitle(b.title) }); return; }
      const got = await fetchCover(cands);
      if (got) {
        const pid = await savePhoto(got.blob);
        const t = await tintFromBlob(got.blob);
        updateBook(id, { coverId: pid, coverUrl: got.url, tint: t || tintForTitle(b.title), coverCandidates: undefined });
      } else if (!b.tint) {
        updateBook(id, { tint: tintForTitle(b.title) });
      }
    } else if (!b.tint) {
      const blob = await photoGet(b.coverId);
      if (blob) { const t = await tintFromBlob(blob); updateBook(id, { tint: t || tintForTitle(b.title) }); }
    }
  } catch (e) { console.warn('cover', e); }
  finally { busy.delete(id); }
}

export async function setOwnCover(id, blob) {
  const pid = await savePhoto(blob);
  const t = await tintFromBlob(blob);
  updateBook(id, { ownCoverId: pid, tint: t || state.books[id].tint });
}

export async function retryLookup(id) {
  const b = state.books[id];
  if (!b || !b.pendingLookup || !b.isbn) return;
  try {
    const data = await lookupISBN(b.isbn);
    if (data) {
      const patch = { pendingLookup: false, title: data.title, subtitle: data.subtitle, authors: data.authors, pages: data.pages, publisher: data.publisher, year: data.year, description: data.description, categories: data.categories, coverUrl: data.coverUrl, coverCandidates: data.coverCandidates };
      updateBook(id, patch);
      processCover(id);
    } else updateBook(id, { pendingLookup: false });
  } catch (e) { /* still offline */ }
}

export function finishCoverWork() {
  if (!navigator.onLine) return;
  for (const b of books()) {
    if (b.pendingLookup) retryLookup(b.id);
    else if (!b.coverId && !b.ownCoverId && (b.coverUrl || b.isbn) && !b.coverTried) { updateBook(b.id, { coverTried: true }, { silent: true }); processCover(b.id); }
    else if (!b.tint) processCover(b.id);
  }
}
