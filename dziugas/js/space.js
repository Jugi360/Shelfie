// Switching between her collections: Books, LPS and Sonny Angels.
// Shelfie always opens on Books; this panel hops to the others.
import { state, books } from './store.js';
import { esc, openSheet } from './ui.js';
import { haptic } from './feel.js';
import { KINDS, figState, loadCatalogue } from './figs-data.js';

export function currentSpace() {
  const m = (location.hash || '').match(/^#\/figs\/(lps|sa)/);
  return m ? m[1] : 'books';
}

export function spaceSheet() {
  const cur = currentSpace();
  const n = (k) => Object.keys(figState(k).own).length;
  const row = (id, title, sub, img) => `<button class="space-row ${cur === id ? 'on' : ''}" data-space="${id}">
      <span class="space-ico ${id}">${img}</span>
      <span class="grow" style="text-align:left"><b>${esc(title)}</b><br><span class="small muted">${esc(sub)}</span></span>
      ${cur === id ? '<span class="space-here">Here</span>' : ''}</button>`;
  const bookIco = `<svg viewBox="0 0 64 64" aria-hidden="true"><rect x="10" y="14" width="12" height="40" rx="3" fill="#F4B6C8"/><rect x="24" y="8" width="12" height="46" rx="3" fill="#C9B8EE"/><rect x="38" y="18" width="10" height="36" rx="3" fill="#A9D4C2"/><rect x="47" y="15" width="10" height="38" rx="3" fill="#F7D9A8" transform="rotate(10 52 53)"/><rect x="6" y="54" width="52" height="4" rx="2" fill="#C93C74"/></svg>`;
  const sh = openSheet(`<h2 class="sheet-title">My collections</h2><p class="small muted">Pick what you'd like to look at 💕</p>
    <div class="stack mt">
      ${row('books', 'Books', `${books().length} in the library`, bookIco)}
      ${row('lps', 'Littlest Pet Shop', `${n('lps')} pets collected`, `<img src="${KINDS.lps.icon}" alt="">`)}
      ${row('sa', 'Sonny Angels', `${n('sa')} angels collected`, `<img src="${KINDS.sa.icon}" alt="">`)}
    </div>`, { label: 'My collections' });
  loadCatalogue('lps').catch(() => {}); loadCatalogue('sa').catch(() => {});
  sh.body.addEventListener('click', (e) => {
    const b = e.target.closest('[data-space]'); if (!b) return;
    const k = b.dataset.space; haptic('select'); sh.close();
    if (k === cur) return;
    import('./app.js').then((m) => m.go(k === 'books' ? '/home' : '/figs/' + k, { anim: 'space' }));
  });
}

// the little row of collection bubbles under the title
export function spacePills(cur) {
  const pill = (id, label, img, to) => `<button class="space-pill ${cur === id ? 'on' : ''}" ${cur === id ? 'data-act="space"' : `data-go="${to}" data-anim="space"`} aria-label="${esc(label)}"><span class="sp-ico">${img}</span><span>${esc(label)}</span></button>`;
  return `<div class="space-pills">${pill('books', 'Books', '<span class="sp-emoji">📚</span>', '/home')}${pill('lps', 'LPS', `<img src="${KINDS.lps.icon}" alt="">`, '/figs/lps')}${pill('sa', 'Sonny Angels', `<img src="${KINDS.sa.icon}" alt="">`, '/figs/sa')}</div>`;
}
