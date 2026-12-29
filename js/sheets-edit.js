// Edit a book's details by hand (title, author, pages, page you're on...).
import { book as getBook, updateBook, isRead, setFinishDate, dayKey } from './store.js';
import { openSheet, esc, toast } from './ui.js';
import { haptic } from './feel.js';

export function editBookSheet(id) {
  const b = getBook(id); if (!b) return;
  const last = (b.finishDates || [])[(b.finishDates || []).length - 1] || null;
  const s = openSheet(`<h2 class="sheet-title">Edit details</h2><form class="stack mt" data-f>
    <label class="field"><span>Title</span><input name="title" value="${esc(b.title)}" required autocomplete="off"></label>
    <label class="field"><span>Subtitle</span><input name="subtitle" value="${esc(b.subtitle || '')}" autocomplete="off"></label>
    <label class="field"><span>Author(s), separated by commas</span><input name="authors" value="${esc((b.authors || []).join(', '))}" autocomplete="off"></label>
    <div class="row gap"><label class="field grow"><span>Pages</span><input name="pages" type="number" inputmode="numeric" min="0" value="${b.pages || ''}"></label>
    <label class="field grow"><span>Current page</span><input name="page" type="number" inputmode="numeric" min="0" value="${b.page || 0}"></label></div>
    <div class="row gap"><label class="field grow"><span>Year</span><input name="year" value="${esc(b.year || '')}" inputmode="numeric"></label>
    <label class="field grow"><span>Publisher</span><input name="publisher" value="${esc(b.publisher || '')}" autocomplete="off"></label></div>
    ${isRead(b) ? `<label class="field"><span>Finished on</span><input name="fin" type="date" max="${dayKey()}" value="${last ? dayKey(last) : ''}"></label>` : ''}
    <button class="btn" type="submit">Save</button></form>`, { label: 'Edit details', tall: true });
  s.body.querySelector('[data-f]').onsubmit = (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const pages = Math.max(0, parseInt(fd.get('pages'), 10) || 0);
    let page = Math.max(0, parseInt(fd.get('page'), 10) || 0);
    if (pages) page = Math.min(page, pages);
    const title = String(fd.get('title')).trim() || b.title;
    updateBook(id, { title, subtitle: String(fd.get('subtitle')).trim(), authors: String(fd.get('authors')).split(',').map((x) => x.trim()).filter(Boolean), pages, year: String(fd.get('year')).trim(), publisher: String(fd.get('publisher')).trim() }, { silent: true });
    updateBook(id, { page }); // a correction, not reading: it never adds to her pages
    const fin = String(fd.get('fin') || '');
    if (fin && fin <= dayKey() && fin !== (last ? dayKey(last) : '')) setFinishDate(id, last, new Date(fin + 'T12:00:00').getTime());
    haptic('success'); toast('Saved'); s.close();
  };
}
