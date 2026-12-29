// Dziugas's view: her library, read-only, with the wishlist first — plus sending love.
import { KINDS, catalogue, loadCatalogue, setViewerSource } from '../figs-data.js';
import { unitsOf } from '../store.js';
import { cloud, loadPartner, sendLoveNow } from '../cloud.js';
import { esc, icon, openSheet, toast, progressRing, timeAgo, fmtDate, stars, plural } from '../ui.js';
import { haptic, confetti } from '../feel.js';
import { tintForTitle, fallbackPastel } from '../tint.js';
import { helpAddSheet, basketCount } from '../gift-books.js';
import { wirePushToggle, signInSheet } from '../cloud-ui.js';
import { shelfPills } from './mine.js';

export const tab = 'partner';
export const refresh = true;
let seg = 'all'; // books filter

const QUICK = ['I love you ❤️', 'Thinking of you 💭', 'Proud of you, bookworm 📚', 'Come give me a kiss 💋', 'Enjoy your book, beautiful 🥰'];

function cover(b, w) {
  const t = b.tint || tintForTitle(b.title || '');
  const style = `width:${w}px;--cover-bg:${esc(t.soft || '#F9D9E3')}`;
  if (b.cover) return `<div class="cover" style="${style}"><img alt="" draggable="false" src="${esc(b.cover)}" referrerpolicy="no-referrer" onload="this.classList.add('in')" onerror="this.closest('.cover').classList.add('broken')"><span class="cover-fallback" style="background:${esc(fallbackPastel(b.title))}"><b>${esc(b.title)}</b><i>${esc((b.authors || []).join(', '))}</i></span></div>`;
  return `<div class="cover cover-blank" style="width:${w}px;background:${esc(fallbackPastel(b.title))}"><b>${esc(b.title)}</b><i>${esc((b.authors || []).join(', '))}</i></div>`;
}
const locked = (what) => `<div class="locked"><span>🔒</span><span>${esc(cloud.partnerName('owner'))} keeps her ${esc(what)} private</span></div>`;
const shared = (k) => !!(cloud.partner && cloud.partner[k]) && !!(cloud.sharing ? cloud.sharing[k] !== false : true);

export function render(ctx) {
  const her = cloud.partnerName('owner');
  if (!cloud.signedIn) {
    return `<div class="welcome">${shelfPills('her')}<div style="font-size:54px">💞</div><h1>${esc(her)}'s Shelfie</h1><p class="muted">Sign in to see her shelves and send her love notes.</p><button class="btn block" data-act="signin">Sign in</button></div>`;
  }
  const p = cloud.partner || {};
  const st = p.stats, prog = p.progress;
  const lastRead = (st && st.lastReadAt) || (prog && prog.reading && prog.reading[0] && prog.reading[0].lastReadAt);
  const sentNew = cloud.loveSent.slice(0, 3);
  return `<div class="stagger">
    <header class="top"><div><div class="hello"><span class="view-only">👀 View only</span></div><h1>${esc(her)}'s Shelfie</h1>
      ${lastRead ? `<div class="tiny muted mt-s">Last reading ${timeAgo(lastRead)}</div>` : ''}</div>
      <button class="icon-btn" data-act="reload" aria-label="Refresh">${icon.undo.replace('<svg', '<svg style="transform:scaleX(-1)"')}</button></header>
    ${shelfPills('her')}

    <section class="send-love" id="love">
      <b class="serif" style="font-size:20px">Send her some love 💌</b>
      <textarea data-love maxlength="500" placeholder="Write a little note… it pops up on her screen"></textarea>
      <div class="chips">${QUICK.map((q, i) => `<button class="chip white" data-act="quick" data-i="${i}">${esc(q)}</button>`).join('')}</div>
      <button class="btn" data-act="send">${icon.heartFill}<span>Send now</span></button>
      ${sentNew.length ? `<div class="stack" style="gap:6px">${sentNew.map((n) => `<div class="sent-row"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(n.text)}</span><span class="st ${n.seen_at ? 'seen' : ''}">${n.seen_at ? 'Seen ✓✓' : 'Sent ✓'}</span></div>`).join('')}</div>` : ''}
      <span class="tiny muted">If she's in Shelfie it appears straight away — otherwise the next time she opens it.</span>
    </section>

    <section class="section"><button class="card row gap pressable" data-act="helpadd" style="width:100%;text-align:left"><span style="font-size:30px">📚</span><span class="grow"><b>Add books for her</b><br><span class="small muted">${basketCount() ? `${plural(basketCount(), 'book')} in your list, ready to send` : 'Scan or search, then send them to her Shelfie'}</span></span><span class="chev-r">${icon.back}</span></button></section>

    <section class="section"><div class="section-head"><h2>🎁 Her wishlist</h2>${shared('wishlist') ? `<span class="tiny muted">${plural(p.wishlist.length, 'book')}</span>` : ''}</div>
      ${shared('wishlist') ? (p.wishlist.length ? `<div class="grid">${p.wishlist.map((b, i) => `<button class="gbook pressable" data-act="wish" data-i="${i}">${cover(b, 0).replace('width:0px;', '')}<span class="gt">${esc(b.title)}</span><span class="ga">${esc((b.authors || []).join(', '))}</span></button>`).join('')}</div>` : '<p class="small muted">Her wishlist is empty right now.</p>') : locked('wishlist')}
    </section>

    <section class="section"><div class="section-head"><h2>📖 Reading now</h2></div>
      ${shared('progress') ? (prog.reading.length ? `<div class="reading-list">${prog.reading.map((b, i) => {
        const pct = b.pages ? Math.min(100, Math.round(b.page / b.pages * 100)) : 0;
        const t = b.tint || tintForTitle(b.title);
        return `<button class="rcard ${i === 0 ? 'first' : ''}" data-act="book" data-k="reading" data-i="${i}" style="--tint:${esc(t.bg)};text-align:left;width:100%"><span class="num">${i + 1}</span>${cover(b, i === 0 ? 54 : 40)}<span class="info"><span class="t">${esc(b.title)}</span><span class="meta">${b.pages ? `p. ${b.page} of ${b.pages}` : esc((b.authors || []).join(', '))} · ${timeAgo(b.lastReadAt)}</span><span class="bar"><i style="width:${pct}%"></i></span></span></button>`;
      }).join('')}</div>` : '<p class="small muted">Nothing on the go right now.</p>') : locked('reading progress')}
    </section>

    ${shared('stats') ? `<section class="section"><div class="card row gap">${progressRing(st.goal ? st.finished / st.goal : 0, 80, 9, `<span class="serif" style="font-size:22px">${st.finished}</span><span class="tiny muted" style="font-weight:500">of ${st.goal}</span>`)}
      <div class="grow stack" style="gap:4px"><b>${st.year} goal</b><span class="small muted">${st.pages.toLocaleString()} pages · ${st.streak}-day streak${st.avg ? ` · ${st.avg}★ avg` : ''}</span>
      <span class="small">🎁 ${st.rewardProgress} of ${st.rewardEvery} books towards her next book from you${st.rewardProgress >= st.rewardEvery ? ' — <b>you owe her one!</b>' : ''}</span></div></div></section>` : ''}

    ${shared('progress') && prog.finished.length ? `<section class="section"><div class="section-head"><h2>Finished this year</h2></div>
      <div class="next-row">${prog.finished.slice(0, 10).map((b) => `<div class="nx">${cover(b, 0).replace('width:0px;', '')}<span class="tt">${esc(b.title)}</span></div>`).join('')}</div></section>` : ''}

    <section class="section"><div class="section-head"><h2>📚 Her books</h2></div>
      ${shared('books') ? booksHTML(p.books) : locked('book list')}</section>

    ${figsSection(p)}

    ${shared('collections') && bookColls(p).length ? `<section class="section"><div class="section-head"><h2>📚 Series &amp; collections</h2></div><div class="list">${bookColls(p).map((c) => {
      const byNo = new Map(c.items.filter((x) => x.no).map((x) => [x.no, x.state]));
      return `<div class="card stack" style="gap:10px;background:${esc(c.color)}"><div class="row between"><b>${esc(c.name)}</b><span class="tiny" style="font-weight:700">${c.read}/${c.total} read${c.completed ? ' 🏆' : ''}</span></div>
        <div class="ptiles">${Array.from({ length: Math.min(c.total, 120) }, (_, i) => `<i class="${byNo.get(i + 1) || ''}">${i + 1}</i>`).join('')}</div></div>`;
    }).join('')}</div></section>` : ''}

    ${shared('reviews') && p.reviews.length ? `<section class="section"><div class="section-head"><h2>⭐ Her reviews</h2></div><div class="list">${p.reviews.slice(0, 20).map((b) => `<div class="card stack" style="gap:6px"><div class="row between"><b class="small">${esc(b.title)}</b>${stars(b.rating || 0)}</div>${b.review ? `<p class="small" style="white-space:pre-wrap">${esc(b.review)}</p>` : ''}</div>`).join('')}</div></section>` : ''}

    ${shared('notes') && p.notes.length ? `<section class="section"><div class="section-head"><h2>✍️ Her notes</h2></div><div class="list">${p.notes.slice(0, 30).map((n) => `<div class="note"><span class="nk"><span class="k-${esc(n.kind)}">${n.kind === 'quote' ? 'Quote' : n.kind === 'photo' ? 'Page photo' : 'Thought'}${n.page ? ' · p. ' + n.page : ''}</span><span class="muted" style="font-weight:500;text-transform:none;letter-spacing:0">${fmtDate(n.createdAt)}</span></span>${n.text ? (n.kind === 'quote' ? `<blockquote>“${esc(n.text)}”</blockquote>` : `<span class="nt">${esc(n.text)}</span>`) : '<span class="nt muted">📷 A page photo (stays on her phone)</span>'}<span class="nbook">${esc(n.book)}</span></div>`).join('')}</div></section>` : ''}

    ${shared('shelves') && p.shelves.length ? `<section class="section"><div class="section-head"><h2>📍 Where her books live</h2></div><div class="stack">${p.shelves.map((r) => `<div class="room"><h3>${esc(r.name)}</h3>${r.cases.map((c) => `<div class="case"><b class="small">${esc(c.name)}</b>${c.shelves.map((s) => `<div class="stack" style="gap:6px"><span class="tiny muted">${esc(s.name)} · ${plural(s.books.length, 'book')}</span><div class="spines" style="min-height:90px;border-bottom-width:8px">${unitsOf(s.books, (b) => b.stack).map((u) => u.sid
  ? `<span class="pile">${[...u.ids].reverse().map((b) => `<span class="flat" style="width:${62 + (b.title.length * 5) % 14}px;height:${Math.max(12, Math.min(22, 11 + (b.pages || 250) / 45))}px;background:${esc((b.tint && b.tint.soft) || '#F9D9E3')}"><span>${esc(b.title)}</span></span>`).join('')}</span>`
  : u.ids.map((b) => `<span class="spine" style="width:${Math.max(14, Math.min(30, 12 + (b.pages || 250) / 32))}px;height:${70 + (b.title.length * 7) % 22}px;background:${esc((b.tint && b.tint.soft) || '#F9D9E3')}"><span>${esc(b.title)}</span></span>`).join('')).join('')}</div></div>`).join('')}</div>`).join('')}</div>`).join('')}</div></section>` : ''}

    <section class="section"><div class="section-head"><h2>Settings</h2></div>
      <div class="menu-list">
        <div class="menu-item"><span class="grow"><b class="small">Notifications on this phone</b><br><span class="tiny muted" data-push-note>Checking…</span></span><button class="toggle" data-push role="switch" aria-checked="false" aria-label="Notifications"></button></div>
        <div class="menu-item"><span class="grow small">"${esc(her)} is reading" alerts</span><span class="mr small">${cloud.sharing && cloud.sharing.notify_open ? 'She turned them on 💕' : 'She hasn\'t turned these on'}</span></div>
        <button class="menu-item" data-go="/love" data-anim="push"><span class="mi">${icon.heart}</span>Random love notes<span class="mr">${cloud.lovePool.length}</span></button>
        <button class="menu-item" data-act="signout"><span class="mi">${icon.you}</span>Sign out<span class="mr">${esc(cloud.email)}</span></button>
      </div></section>
  </div>`;
}

// her LPS and Sonny Angels (shared inside "collections")
const bookColls = (p) => (p.collections || []).filter((c) => c.name !== '__figs__');
export function partnerFigs() { const p = cloud.partner || {}; const e = (p.collections || []).find((c) => c.name === '__figs__'); return e && e.figs; }
setViewerSource((kind) => { const f = partnerFigs(); const k = f && f[kind]; return k ? { own: k.own || {}, wish: k.wish || {}, fav: k.fav || {} } : null; });
function figsSection(p) {
  if (!shared('collections')) return '';
  const f = partnerFigs();
  const card = (kind) => {
    const K = KINDS[kind]; const d = (f && f[kind]) || { own: {}, wish: {}, fav: {} };
    const c = catalogue(kind);
    const total = c ? c.items.length : 0, have = Object.keys(d.own || {}).length, wish = Object.keys(d.wish || {}).length, fav = Object.keys(d.fav || {}).length;
    return `<button class="pfig pressable" data-go="/figs/${kind}" style="--ft:${K.tint}"><img src="${K.icon}" alt=""><span class="grow" style="text-align:left"><b>${esc(K.title)}</b><br><span class="small muted">${have}${total ? ' of ' + total : ''} collected${fav ? ' · ' + fav + ' ♥' : ''}</span>${wish ? `<br><span class="tiny" style="color:var(--accent);font-weight:700">🎁 ${plural(wish, 'gift idea')} on her wishlist</span>` : ''}</span><span class="chev-r">${icon.back}</span></button>`;
  };
  if (!catalogue('lps') || !catalogue('sa')) Promise.all([loadCatalogue('lps'), loadCatalogue('sa')]).then(() => import('../app.js').then((m) => m.rerender())).catch(() => {});
  return `<section class="section"><div class="section-head"><h2>🐾 Her little collections</h2></div><div class="stack">${card('lps')}${card('sa')}</div></section>`;
}

function booksHTML(list) {
  const filters = [['all', 'All'], ['reading', 'Reading'], ['read', 'Read'], ['want', 'Want to read'], ['unread', 'Not read yet'], ['fav', 'Favourites']];
  const shown = list.filter((b) => seg === 'all' || (seg === 'fav' ? (b.tags || []).includes('fav') : b.status === seg));
  return `<div class="chips">${filters.map(([k, l]) => `<button class="chip ${seg === k ? 'on' : 'white'}" data-act="seg" data-s="${k}">${l}</button>`).join('')}</div>
    <p class="tiny muted mt-s">${plural(shown.length, 'book')}</p>
    <div class="grid mt-s">${shown.slice(0, 300).map((b) => `<button class="gbook pressable" data-act="book" data-k="books" data-id="${esc(b.id)}">${(b.tags || []).includes('fav') ? '<span class="badge">♥</span>' : ''}${cover(b, 0).replace('width:0px;', '')}<span class="gt">${esc(b.title)}</span><span class="ga">${esc((b.authors || []).join(', '))}</span></button>`).join('') || '<p class="small muted" style="grid-column:1/-1">Nothing here.</p>'}</div>`;
}

function bookSheet(b, extra = '') {
  const p = cloud.partner || {};
  const rev = shared('reviews') ? (p.reviews || []).find((r) => r.id === b.id) : null;
  const notes = shared('notes') ? (p.notes || []).filter((n) => n.bookId === b.id) : [];
  const q = encodeURIComponent(`${b.title} ${(b.authors || [])[0] || ''} book`);
  const st = { reading: 'Reading', read: 'Read', want: 'Want to read', unread: 'Not read yet', unsorted: 'To sort', wishlist: 'On her wishlist 🎁' }[b.status || (extra === 'wish' ? 'wishlist' : '')] || '';
  openSheet(`<div class="found">${cover(b, 96)}<div class="stack grow" style="gap:5px"><h2>${esc(b.title)}</h2><p class="muted">${esc((b.authors || []).join(', '))}</p>
      ${st ? `<span class="chip pink" style="align-self:flex-start">${esc(st)}</span>` : ''}
      ${b.page != null && b.pages ? `<span class="small">Page ${b.page} of ${b.pages}</span>` : ''}
      ${b.collection ? `<span class="tiny muted">${esc(b.collection.name)}${b.collection.no ? ' · No. ' + b.collection.no : ''}</span>` : ''}</div></div>
    ${rev && (rev.rating || rev.review) ? `<div class="card mt stack" style="gap:6px">${stars(rev.rating || 0)}${rev.review ? `<p class="small" style="white-space:pre-wrap">${esc(rev.review)}</p>` : ''}</div>` : ''}
    ${notes.length ? `<div class="list mt">${notes.slice(0, 5).map((n) => `<div class="note">${n.kind === 'quote' ? `<blockquote>“${esc(n.text)}”</blockquote>` : `<span class="nt">${esc(n.text || '📷 Page photo')}</span>`}</div>`).join('')}</div>` : ''}
    ${extra === 'wish' ? `<p class="small muted mt">Gift idea! 🎁 She won't see that you looked.</p><a class="btn block mt-s" href="https://www.google.com/search?q=${q}" target="_blank" rel="noopener">Find it online</a>` : ''}`, { label: b.title });
}

export function mount(ctx) {
  wirePushToggle(ctx.el);
  if (ctx.query.love) { setTimeout(() => { ctx.el.querySelector('[data-love]')?.focus(); }, 500); ctx.query.love = null; }
}

export const actions = {
  helpadd: () => { haptic('tap'); helpAddSheet(); },
  signin: () => signInSheet({ intro: 'Use your own email (dziugas.ie@gmail.com). We\'ll send a code.' }),
  reload: async () => { await loadPartner(); toast('Up to date ✨'); import('../app.js').then((m) => m.rerender()); },
  quick: (el, e, ctx) => { const ta = ctx.el.querySelector('[data-love]'); ta.value = QUICK[Number(el.dataset.i)]; ta.focus(); },
  send: async (el, e, ctx) => {
    const ta = ctx.el.querySelector('[data-love]');
    const text = ta.value.trim();
    if (!text) { toast('Write something first 💕'); ta.focus(); return; }
    el.disabled = true;
    try { await sendLoveNow(text); ta.value = ''; haptic('success'); confetti(0.5, { x: innerWidth / 2, y: el.getBoundingClientRect().top }); toast('Sent! 💌 It\'ll pop up on her screen'); }
    catch (err) { toast(err.message); }
    el.disabled = false;
  },
  seg: (el) => { seg = el.dataset.s; import('../app.js').then((m) => m.rerender()); },
  wish: (el) => { const b = (cloud.partner.wishlist || [])[Number(el.dataset.i)]; if (b) bookSheet(b, 'wish'); },
  book: (el) => {
    const p = cloud.partner || {};
    const b = el.dataset.k === 'reading' ? p.progress.reading[Number(el.dataset.i)] : (p.books || []).find((x) => x.id === el.dataset.id);
    if (!b) return;
    const prog = shared('progress') ? (p.progress.reading || []).find((x) => x.id === b.id) : null;
    bookSheet(Object.assign({}, b, prog ? { page: prog.page } : {}));
  },
  signout: async () => {
    const { confirmSheet } = await import('../ui.js');
    if (await confirmSheet({ title: 'Sign out?', yes: 'Sign out' })) { const { signOut } = await import('../cloud.js'); await signOut(); import('../app.js').then((m) => m.go('/partner', { replace: true, anim: 'fade' })); }
  },
};
