// Figure collections: LPS and Sonny Angels. Home, series, animals/characters, wishlist and browsing.
import { state, commit } from '../store.js';
import { esc, icon, openSheet, toast, plural, progressRing, fmtDate } from '../ui.js';
import { haptic, sound, confetti } from '../feel.js';
import { KINDS, catalogue, loadCatalogue, figState, owns, wants, loves, ownCount, setOwned, setCount, toggleWish, toggleFav, progress, recent, figImg, search, characters, isViewer, RARE } from '../figs-data.js';
import { openFigScanner } from '../figscan.js';
import { spaceSheet, spacePills } from '../space.js';

export let tab = 'fhome';
export const deep = false;

let tick = false; // quick-tick mode on a series page
let filter = 'all';
let lastGroup = '';
let justId = ''; // the figure she just ticked gets a little pop (only that one)

const enc = encodeURIComponent;

function loadingHTML(kind) {
  loadCatalogue(kind).then(() => import('../app.js').then((m) => m.rerender())).catch(() => toast('Couldn\'t load the catalogue — check the internet and try again'));
  return `<div class="top-nav"><div class="grow"><h1>${esc(KINDS[kind].title)}</h1></div></div>
    <div class="stack">${'<div class="skeleton" style="height:120px;border-radius:22px"></div>'.repeat(3)}</div>`;
}

export function render(ctx) {
  const [kind, sub = '', rawArg = ''] = ctx.params;
  const K = KINDS[kind];
  if (!K) return null;
  const c = catalogue(kind);
  tab = isViewer() ? 'partner' : sub === 'wish' ? 'fwish' : sub === 'all' || sub === 'ch' || sub === 'g' ? 'fbrowse' : 'fhome';
  if (!c) return loadingHTML(kind);
  const arg = decodeURIComponent(rawArg);
  if (sub === 'g') return groupPage(kind, c, arg);
  if (sub === 'ch') return arg ? chPage(kind, c, arg) : chList(kind, c);
  if (sub === 'wish') return wishPage(kind, c);
  if (sub === 'fav') return favPage(kind, c);
  if (sub === 'all') return browsePage(kind, c, ctx.query.q || '');
  return hub(kind, c);
}

// ---------- pieces ----------
function bar(p, tone) { return `<span class="fbar ${tone || ''}"><i style="width:${(p.pct * 100).toFixed(1)}%"></i></span>`; }

export function tileHTML(kind, it, opts = {}) {
  const own = owns(kind, it.id), wish = wants(kind, it.id), n = ownCount(kind, it.id);
  const fav = own && loves(kind, it.id);
  return `<div class="ftile ${own ? 'own' : 'miss'} ${wish ? 'wish' : ''} ${fav ? 'fav' : ''} ${it.rare ? 'rare' : ''} ${justId === it.id ? 'just' : ''}" role="button" tabindex="0" data-act="${opts.act || 'item'}" data-id="${it.id}" aria-label="${esc(it.name)}${own ? ', collected' : ''}${fav ? ', a favourite' : ''}">
    <span class="ftile-img">${figImg(kind, it, 220)}</span>
    ${own ? `<span class="ftile-tick" aria-hidden="true">${n > 1 ? '×' + n : icon.check}</span>` : ''}
    ${it.rare ? `<span class="ftile-rare ${it.rare}" aria-hidden="true">${RARE[it.rare]}</span>` : ''}
    ${wish && !own ? `<span class="ftile-wish" aria-hidden="true">${icon.gift}</span>` : ''}
    ${own ? (isViewer() ? (fav ? `<span class="ftile-fav on" aria-hidden="true">${icon.heartFill}</span>` : '') : `<span class="ftile-fav ${fav ? 'on' : ''}" data-act="fav" data-id="${it.id}" role="button" aria-label="${fav ? 'Unfavourite' : 'Favourite'}">${fav ? icon.heartFill : icon.heart}</span>`) : ''}
    <span class="ftile-cap">${it.no ? `<b>${esc(it.no)}</b> ` : ''}${esc(it.name)}</span></div>`;
}

function stripHTML(kind, items, n = 6) {
  const own = figState(kind).own;
  const pick = [...items].sort((a, b) => (own[b.id] ? 1 : 0) - (own[a.id] ? 1 : 0)).slice(0, n);
  return `<span class="fstrip">${pick.map((it) => `<span class="${own[it.id] ? 'own' : 'miss'}">${figImg(kind, it, 120)}</span>`).join('')}</span>`;
}

function groupCard(kind, c, g) {
  const items = c.inGroup[g.id] || [];
  const p = progress(kind, items);
  return `<button class="fgroup pressable ${p.have === p.total && p.total ? 'done' : ''}" data-go="/figs/${kind}/g/${g.id}">
    <span class="row between" style="width:100%"><span class="grow" style="text-align:left"><b>${esc(g.name)}</b><br><span class="tiny muted">${esc(g.sub || '')}</span></span>
    <span class="fcount">${p.have}<i>/${p.total}</i></span></span>
    ${stripHTML(kind, items)}
    ${bar(p)}</button>`;
}

function header(kind, title, opts = {}) {
  const K = KINDS[kind];
  if (isViewer()) {
    return `<header class="top-nav fig-top"><button class="icon-btn" data-back="/partner" aria-label="Back">${icon.back}</button><div class="grow" style="min-width:0"><div class="tiny muted"><span class="view-only">👀 View only</span></div><h1>Her ${esc(title || K.short)}</h1></div>
      <button class="icon-btn" data-go="/figs/${kind}/all" aria-label="Search">${icon.search}</button></header>`;
  }
  const who = state.settings.name ? esc(state.settings.name) + '\'s' : 'My';
  return `<header class="top fig-top">
    <div style="min-width:0"><div class="hello">${who} collection</div>
      <button class="space-title" data-act="space" aria-label="Switch collection"><h1>${esc(title || K.short)}</h1><span class="chev">${icon.back}</span></button></div>
    <div class="row" style="gap:8px"><button class="icon-btn" data-go="/figs/${kind}/all" aria-label="Search">${icon.search}</button>${opts.noScan ? '' : `<button class="icon-btn accent" data-act="scan" aria-label="Scan">${icon.camera}</button>`}</div>
  </header>`;
}

// ---------- home ----------
function hub(kind, c) {
  const K = KINDS[kind];
  const p = progress(kind, c.items);
  const rec = recent(kind, 10);
  const fs = figState(kind);
  const wishN = Object.keys(fs.wish).length;
  const favN = Object.keys(fs.fav || {}).filter((id) => fs.own[id]).length;
  let groupsHTML;
  if (kind === 'lps') {
    groupsHTML = `<section class="section"><div class="section-head"><h2>Series</h2><span class="tiny muted">Generation 7</span></div>
      <div class="stack">${c.groups.map((g) => groupCard(kind, c, g)).join('')}</div></section>`;
  } else {
    const mine = c.groups.filter((g) => (c.inGroup[g.id] || []).some((x) => fs.own[x.id]));
    const regular = c.groups.filter((g) => /^Regular/.test(g.sub) && !/old version/.test(g.name));
    const newest = c.groups.filter((g) => /^Limited/.test(g.sub)).slice(0, 6);
    groupsHTML = `${mine.length ? `<section class="section"><div class="section-head"><h2>My series</h2><span class="tiny muted">${plural(mine.length, 'series', 'series')}</span></div><div class="stack">${mine.map((g) => groupCard(kind, c, g)).join('')}</div></section>` : ''}
      <section class="section"><div class="section-head"><h2>Newest limited series</h2><button class="link" data-go="/figs/${kind}/all">See all ${c.groups.length}</button></div>
        <div class="hscroll">${newest.map((g) => miniGroup(kind, c, g)).join('')}</div></section>
      <section class="section"><div class="section-head"><h2>Regular series</h2><span class="tiny muted">Always in shops</span></div>
        <div class="hscroll">${regular.map((g) => miniGroup(kind, c, g)).join('')}</div></section>`;
  }
  return `<div class="stagger fig-home" style="--ft:${K.tint};--fi:${K.ink}">
    ${header(kind)}
    ${isViewer() ? '' : spacePills(kind)}
    <div class="fhero">
      <div class="fhero-glow" aria-hidden="true"></div>
      ${rec.length ? `<div class="fhero-figs" aria-hidden="true">${rec.slice(0, 3).map((it, i) => `<span style="--i:${i}">${figImg(kind, it, 240)}</span>`).join('')}</div>` : `<div class="fhero-figs empty-figs" aria-hidden="true"><span style="--i:1"><img src="${K.icon}" alt=""></span></div>`}
      <div class="fhero-text">${progressRing(p.pct, 74, 8, `<b>${Math.round(p.pct * 100)}%</b>`)}
        <div><div class="fhero-num">${p.have}<span> / ${p.total}</span></div><div class="small muted">${esc(K.nouns)} collected</div></div></div>
      ${!p.have && !isViewer() ? `<p class="small mt-s" style="position:relative;max-width:60%">Tap the camera to scan your first ${esc(K.noun)} — or open a series and tick the ones you have ✨</p>` : ''}
    </div>
    <div class="fquick ${isViewer() ? 'three' : ''}">
      ${isViewer() ? '' : `<button class="fq pressable" data-act="scan">${icon.camera}<span>Scan</span></button>`}
      <button class="fq pressable" data-go="/figs/${kind}/ch">${icon.grid}<span>${esc(K.chWords)}</span></button>
      <button class="fq pressable" data-go="/figs/${kind}/fav">${icon.heart}<span>Favourites</span>${favN ? `<em>${favN}</em>` : ''}</button>
      <button class="fq pressable" data-go="/figs/${kind}/wish">${icon.gift}<span>Wishlist</span>${wishN ? `<em>${wishN}</em>` : ''}</button>
    </div>
    ${rec.length ? `<section class="section"><div class="section-head"><h2>Just added</h2></div><div class="hscroll">${rec.map((it) => `<div style="width:104px;flex-shrink:0">${tileHTML(kind, it)}</div>`).join('')}</div></section>` : ''}
    ${groupsHTML}
  </div>`;
}

function miniGroup(kind, c, g) {
  const items = c.inGroup[g.id] || [];
  const p = progress(kind, items);
  const hero = items.find((x) => owns(kind, x.id)) || items[0];
  return `<button class="fmini pressable" data-go="/figs/${kind}/g/${g.id}"><span class="fmini-img">${hero ? figImg(kind, hero, 200) : ''}</span><b>${esc(g.name)}</b><span class="tiny muted">${p.have}/${p.total}${g.sub ? ' · ' + esc(g.sub.split(' · ')[1] || g.sub) : ''}</span>${bar(p)}</button>`;
}

// ---------- one series ----------
function groupPage(kind, c, gid) {
  const g = c.groupById[gid];
  if (!g) return `<div class="top-nav"><button class="icon-btn" data-back="/figs/${kind}" aria-label="Back">${icon.back}</button></div><div class="empty"><h3>Series not found</h3></div>`;
  if (lastGroup !== gid) { lastGroup = gid; tick = false; filter = 'all'; }
  const every = c.inGroup[gid] || [];
  const all = every.filter((x) => !x.rare);
  const p = progress(kind, all);
  const pick = (xs) => (filter === 'have' ? xs.filter((x) => owns(kind, x.id)) : filter === 'miss' ? xs.filter((x) => !owns(kind, x.id)) : xs);
  const items = pick(all);
  const rares = pick(every.filter((x) => x.rare));
  const rareAll = every.filter((x) => x.rare);
  // LPS series mix many product lines; show them as little headings so it's easy to find the box she bought
  let body;
  if (kind === 'lps') {
    const byLine = {};
    for (const it of items) { const l = (it.lines && it.lines[0]) || 'Other'; (byLine[l] || (byLine[l] = [])).push(it); }
    body = Object.entries(byLine).map(([l, xs]) => `<div class="fline"><span class="tiny"><b>${esc(l)}</b> · ${xs.filter((x) => owns(kind, x.id)).length}/${xs.length}</span></div><div class="fgrid">${xs.map((it) => tileHTML(kind, it, { act: tick ? 'tick' : 'item' })).join('')}</div>`).join('');
  } else body = `<div class="fgrid">${items.map((it) => tileHTML(kind, it, { act: tick ? 'tick' : 'item' })).join('')}</div>`;
  if (rares.length) {
    const odds = [...new Set(rareAll.map((x) => x.odds).filter(Boolean))].join(' or ');
    body += `<div class="fline frare-head"><span class="tiny"><b>✨ Secrets & Robby Angels</b> · ${rareAll.filter((x) => owns(kind, x.id)).length}/${rareAll.length}${odds ? ` · each about ${esc(odds.replace(/\//g, ' in '))}` : ''}</span></div>
      <div class="fgrid">${rares.map((it) => tileHTML(kind, it, { act: tick ? 'tick' : 'item' })).join('')}</div>`;
  }
  return `<div class="top-nav"><button class="icon-btn" data-back="/figs/${kind}" aria-label="Back">${icon.back}</button>
      <div class="grow" style="min-width:0"><h1 style="font-size:22px">${esc(g.name)}</h1><span class="tiny muted">${esc(g.sub || '')}</span></div>
      ${isViewer() ? '' : `<button class="icon-btn" data-act="scan" aria-label="Scan">${icon.camera}</button>`}</div>
    <div class="fprog card" style="--ft:${KINDS[kind].tint}"><div class="row between"><b>${p.have} of ${p.total} collected</b><span class="small muted">${p.total - p.have ? (p.total - p.have) + ' to find' : 'Complete! 🎉'}</span></div>${bar(p)}</div>
    <div class="row gap mt" style="align-items:center">
      <div class="seg grow" data-seg><button class="${filter === 'all' ? 'on' : ''}" data-act="filter" data-f="all">All</button><button class="${filter === 'have' ? 'on' : ''}" data-act="filter" data-f="have">Have</button><button class="${filter === 'miss' ? 'on' : ''}" data-act="filter" data-f="miss">Missing</button></div>
      ${isViewer() ? '' : `<button class="chip ${tick ? 'on' : 'white'}" data-act="tickmode" style="min-height:44px">${icon.check}<span>${tick ? 'Done' : 'Select'}</span></button>`}
    </div>
    ${tick ? `<div class="fselect mt-s"><span class="tiny muted">Tap every ${esc(KINDS[kind].noun)} you have — tap again to untick</span><button class="chip white" data-act="selectall">${p.have === p.total ? 'Untick all' : 'Select all'}</button></div>` : ''}
    <div class="mt">${body || ''}${!items.length && !rares.length ? `<p class="small muted center mt">${filter === 'have' ? 'None yet — tick the ones you have.' : 'You have every one! 🎉'}</p>` : ''}</div>`;
}

// ---------- animals / characters ----------
function chList(kind, c) {
  const K = KINDS[kind];
  const list = characters(kind);
  const big = list.filter((x) => x.items.length > 1), small = list.filter((x) => x.items.length === 1);
  const card = (x) => {
    const p = progress(kind, x.items);
    const hero = x.items.find((it) => owns(kind, it.id)) || x.items[0];
    return `<button class="fch pressable ${p.have ? '' : 'none'}" data-go="/figs/${kind}/ch/${enc(x.name)}"><span class="fch-img">${figImg(kind, hero, 200)}</span><b>${esc(x.name)}</b><span class="tiny muted">${p.have}/${p.total}</span></button>`;
  };
  return `<div class="top-nav"><button class="icon-btn" data-back="/figs/${kind}" aria-label="Back">${icon.back}</button><h1>${esc(K.chWords)}</h1></div>
    <p class="small muted">Every ${esc(K.chWord.toLowerCase())} together, across all the series — the grey ones are still to find.</p>
    <div class="fchgrid mt">${big.map(card).join('')}</div>
    ${small.length ? `<div class="section-head mt"><h2>One of a kind</h2><span class="tiny muted">${small.length}</span></div><div class="fgrid">${small.map((x) => tileHTML(kind, x.items[0])).join('')}</div>` : ''}`;
}
function chPage(kind, c, name) {
  const items = c.inCh[name] || [];
  const p = progress(kind, items);
  const byG = {};
  for (const it of items) (byG[it.g] || (byG[it.g] = [])).push(it);
  return `<div class="top-nav"><button class="icon-btn" data-back="/figs/${kind}/ch" aria-label="Back">${icon.back}</button><div class="grow" style="min-width:0"><h1 style="font-size:24px">${esc(name)}</h1><span class="tiny muted">${p.have} of ${plural(p.total, KINDS[kind].noun)}</span></div></div>
    <div class="fprog card">${bar(p)}</div>
    ${Object.entries(byG).map(([g, xs]) => `<div class="fline mt"><span class="tiny"><b>${esc(c.groupById[g].name)}</b></span></div><div class="fgrid">${xs.map((it) => tileHTML(kind, it)).join('')}</div>`).join('')}`;
}

// ---------- wishlist ----------
function favPage(kind, c) {
  const K = KINDS[kind];
  const fs = figState(kind);
  const items = Object.entries(fs.fav || {}).filter(([id]) => fs.own[id]).sort((a, b) => b[1] - a[1]).map(([id]) => c.byId[id]).filter(Boolean);
  return `<div class="stagger" style="--ft:${K.tint}"><div class="top-nav"><button class="icon-btn" data-back="/figs/${kind}" aria-label="Back">${icon.back}</button><h1>${isViewer() ? 'Her favourites' : 'Favourites'} 💗</h1></div>
    ${items.length ? `<p class="small muted">${isViewer() ? 'The ones she loves most 💕' : `Your very favourite ${esc(K.nouns)} 💕 Tap the little heart on any ${esc(K.noun)} you have to add it.`}</p><div class="fgrid mt">${items.map((it) => tileHTML(kind, it)).join('')}</div>`
      : `<div class="card empty"><div style="font-size:46px">💗</div><h3>No favourites yet</h3><p class="small muted">${isViewer() ? 'She hasn\'t picked any yet.' : `Tap the little heart in the corner of any ${esc(K.noun)} in your collection.`}</p></div>`}</div>`;
}

function wishPage(kind, c) {
  const K = KINDS[kind];
  const w = figState(kind).wish;
  const items = Object.entries(w).sort((a, b) => b[1] - a[1]).map(([id]) => c.byId[id]).filter(Boolean);
  return `<div class="stagger" style="--ft:${K.tint}">${header(kind, 'Wishlist', { noScan: true })}
    ${items.length ? `<p class="small muted">${isViewer() ? `${plural(items.length, K.noun)} she'd love — gift ideas 🎁` : `${plural(items.length, K.noun)} you'd love. Tap one and press “Got it!” when it's yours.`}</p><div class="fgrid mt">${items.map((it) => tileHTML(kind, it)).join('')}</div>`
      : `<div class="card empty"><div style="font-size:46px">💝</div><h3>Nothing on the wishlist yet</h3><p class="small muted">${isViewer() ? 'Nothing on her wishlist right now.' : `Browse the series, tap any ${esc(K.noun)} and press “Add to wishlist” — it'll wait here for you.`}</p><button class="btn mt-s" data-go="/figs/${kind}/all">${icon.search}<span>Browse ${esc(K.short)}</span></button></div>`}</div>`;
}

// ---------- browse everything ----------
function browsePage(kind, c, q) {
  const K = KINDS[kind];
  const groups = q ? '' : browseGroups(kind, c);
  return `<div style="--ft:${K.tint}">${header(kind, 'Browse')}
    <label class="search"><span aria-hidden="true">${icon.search}</span><input data-q type="search" enterkeyhint="search" placeholder="${K.hasNo ? 'Number, animal or series… e.g. 225 or panda' : 'Name or series… e.g. rabbit or strawberry'}" value="${esc(q)}" autocomplete="off"></label>
    <div class="row gap mt-s"><button class="chip white" data-go="/figs/${kind}/ch">${icon.grid}<span>${esc(K.chWords)}</span></button><button class="chip white" data-go="/figs/${kind}/wish">${icon.heart}<span>Wishlist</span></button></div>
    <div data-results>${q ? resultsHTML(kind, q) : groups}</div></div>`;
}
function resultsHTML(kind, q) {
  const hits = search(kind, q).slice(0, 120);
  return `<p class="tiny muted mt">${hits.length ? plural(hits.length, 'match', 'matches') + (hits.length === 120 ? ' (first 120)' : '') : 'Nothing found — try another word.'}</p><div class="fgrid mt-s">${hits.map((it) => tileHTML(kind, it)).join('')}</div>`;
}
function browseGroups(kind, c) {
  const sections = {};
  for (const g of c.groups) { const k = (g.sub || '').split(' · ')[0] || 'Series'; (sections[k] || (sections[k] = [])).push(g); }
  return Object.entries(sections).map(([name, gs]) => `<section class="section"><div class="section-head"><h2>${esc(kind === 'lps' ? 'Series' : name)}</h2><span class="tiny muted">${gs.length}</span></div><div class="stack">${gs.map((g) => groupRow(kind, c, g)).join('')}</div></section>`).join('');
}
function groupRow(kind, c, g) {
  const items = c.inGroup[g.id] || [];
  const p = progress(kind, items);
  const hero = items.find((x) => owns(kind, x.id)) || items[0];
  return `<button class="fgrow pressable" data-go="/figs/${kind}/g/${g.id}"><span class="fgrow-img">${hero ? figImg(kind, hero, 120) : ''}</span><span class="grow" style="text-align:left;min-width:0"><b class="small">${esc(g.name)}</b><br><span class="tiny muted">${esc(g.sub || '')}</span>${bar(p, 'thin')}</span><span class="fcount small">${p.have}<i>/${p.total}</i></span></button>`;
}

// ---------- mount: the search box ----------
export function mount(ctx) {
  const inp = ctx.el.querySelector('[data-q]');
  if (inp && !inp._b) {
    inp._b = 1;
    let t = 0;
    inp.addEventListener('input', () => {
      clearTimeout(t);
      t = setTimeout(() => {
        const q = inp.value.trim();
        history.replaceState(history.state, '', `#/figs/${ctx.params[0]}/all${q ? '?q=' + enc(q) : ''}`);
        ctx.query.q = q;
        const box = ctx.el.querySelector('[data-results]');
        const c = catalogue(ctx.params[0]);
        if (box && c) {
          box.innerHTML = q ? resultsHTML(ctx.params[0], q) : browseGroups(ctx.params[0], c);
          box.animate([{ opacity: 0.4 }, { opacity: 1 }], { duration: 220 });
          // keep the screen's diffing copy in step so the next refresh doesn't fight it
          if (ctx.el._last) { const lb = ctx.el._last.querySelector('[data-results]'); if (lb) lb.innerHTML = box.innerHTML; }
        }
      }, 180);
    });
    if (ctx.query.q) { /* keep the keyboard closed when coming back to results */ }
  }
}

// ---------- the figure panel ----------
export function itemSheet(kind, id, opts = {}) {
  const c = catalogue(kind); const it = c && c.byId[id]; if (!it) return;
  const K = KINDS[kind];
  const g = c.groupById[it.g];
  const sh = openSheet(`<div class="fsheet" style="--ft:${K.tint}"><div class="fsheet-hero"><span class="fsheet-glow" aria-hidden="true"></span>${figImg(kind, it, 520)}<button class="fsheet-fav" data-a="fav" data-favbtn hidden aria-label="Favourite"></button></div>
    <div class="center"><h2 class="sheet-title" style="margin:6px 0 2px">${esc(it.name)}</h2>
    <p class="small muted">${it.no ? `<b style="color:var(--ink)">${esc(it.no)}</b> · ` : ''}${esc(g ? g.name : '')}${it.lines && it.lines.length ? ' · ' + esc(it.lines.join(', ')) : ''}</p></div>
    <div data-own class="mt"></div>
    <button class="link mt-s" data-a="same" style="display:block;margin:10px auto 0">More ${esc(it.ch)}${/s$/i.test(it.ch) ? '' : 's'} →</button></div>`, { label: it.name });
  const box = sh.body.querySelector('[data-own]');
  const draw = () => {
    const own = owns(kind, id), n = ownCount(kind, id), wish = wants(kind, id), fav = loves(kind, id);
    const since = own && figState(kind).own[id].at;
    const favBtn = sh.body.querySelector('[data-favbtn]');
    if (favBtn) { favBtn.hidden = !own || (isViewer() && !fav); favBtn.classList.toggle('on', fav); favBtn.innerHTML = fav ? icon.heartFill : icon.heart; }
    if (isViewer()) {
      box.innerHTML = own ? `<div class="fowned"><span class="fowned-badge">${icon.check}<span>In her collection${n > 1 ? ' · ×' + n : ''}${since ? ' since ' + fmtDate(since) : ''}</span></span>${fav ? '<span class="small" style="color:var(--accent);font-weight:700">💗 One of her favourites</span>' : ''}</div>`
        : wish ? `<div class="fowned"><span class="fowned-badge" style="background:var(--pink-faint);color:var(--accent-dark)">${icon.gift}<span>On her wishlist — a perfect gift idea</span></span><a class="btn block" href="https://www.google.com/search?q=${encodeURIComponent((kind === 'lps' ? 'Littlest Pet Shop G7 ' + (it.no || '') + ' ' : 'Sonny Angel ') + it.name + (kind === 'sa' && g ? ' ' + g.name : ''))}" target="_blank" rel="noopener">Find it online</a></div>`
        : `<p class="small muted center">She doesn't have this one yet.</p>`;
      return;
    }
    box.innerHTML = own
      ? `<div class="fowned"><span class="fowned-badge">${icon.check}<span>In your collection${since ? ' since ' + fmtDate(since) : ''}</span></span>
         <div class="fstep"><span class="small muted">How many?</span><button class="icon-btn" data-a="minus" aria-label="One less">−</button><b>${n}</b><button class="icon-btn" data-a="plus" aria-label="One more">+</button></div></div>
         <button class="link" data-a="remove" style="display:block;margin:8px auto 0;color:var(--muted-2)">Remove from my collection</button>`
      : `<button class="btn block" data-a="own">${opts.fromScan ? 'Yes! Add it to my collection 🎉' : wish ? 'Got it! Add to my collection' : 'I have this one'}</button>
         <button class="btn ${wish ? 'soft' : 'ghost'} block mt-s" data-a="wish">${icon.gift}<span>${wish ? 'On your wishlist ✓' : 'Add to wishlist'}</span></button>
         ${opts.fromScan ? '<button class="link" data-a="notit" style="display:block;margin:10px auto 0">Not this one — back to the matches</button>' : ''}`;
  };
  draw();
  sh.body.addEventListener('click', (e) => {
    const a = e.target.closest('[data-a]'); if (!a) return;
    const k = a.dataset.a;
    if (k === 'same') { sh.close(); import('../app.js').then((m) => m.go(`/figs/${kind}/ch/${enc(it.ch)}`)); return; }
    if (isViewer()) return;
    if (k === 'own') { justId = id; setOwned(kind, id, true); sh.close('added'); celebrate(kind, id); return; }
    if (isViewer()) return;
    if (k === 'wish') { const on = toggleWish(kind, id); haptic('tap'); if (on) { sound('pop'); toast('On your wishlist 🎁'); } draw(); return; }
    if (k === 'fav') { const on = toggleFav(kind, id); haptic('tap'); if (on) { sound('pop'); const r = a.getBoundingClientRect(); confetti(0.2, { x: r.left + r.width / 2, y: r.top + r.height / 2 }); } draw(); return; }
    if (k === 'plus') { setCount(kind, id, ownCount(kind, id) + 1); haptic('tap'); draw(); return; }
    if (k === 'minus') {
      const n = ownCount(kind, id);
      if (n > 1) { setCount(kind, id, n - 1); haptic('tap'); draw(); return; }
      const keep = JSON.parse(JSON.stringify({ own: figState(kind).own[id], fav: figState(kind).fav[id] }));
      setOwned(kind, id, false); haptic('tap'); draw();
      toast('Removed from your collection', { action: 'Undo', onAction: () => { const s = figState(kind); s.own[id] = keep.own; if (keep.fav) s.fav[id] = keep.fav; setCount(kind, id, keep.own.n); draw(); } });
      return;
    }
    if (k === 'remove') { setOwned(kind, id, false); toast('Removed'); draw(); return; }
    if (k === 'same') { sh.close(); import('../app.js').then((m) => m.go(`/figs/${kind}/ch/${enc(it.ch)}`)); return; }
    if (k === 'notit') { sh.close('notit'); opts.onNot && opts.onNot(); }
  });
  return sh;
}

// ---------- the celebration ----------
// Quick and light: the card pops straight in, the button works at once, and a single small sprinkle of confetti
// (a bigger one only when a whole series is finished).
export function celebrate(kind, id) {
  const c = catalogue(kind); const it = c.byId[id]; const g = c.groupById[it.g];
  const items = c.inGroup[it.g] || [];
  const p = progress(kind, items);
  const done = !it.rare && p.have === p.total;
  const el = document.createElement('div');
  el.className = 'fcele';
  el.innerHTML = `<div class="fcele-card" role="status">
      <span class="fcele-img">${figImg(kind, it, 520)}</span>
      <div class="fcele-k">${done ? 'Series complete!!' : it.rare ? (it.rare === 'robby' ? 'A Robby Angel!! 🤍' : 'A secret one!! 🤫') : 'Added to your collection!'}</div>
      <h2>${esc(it.name)}${it.no ? ` <span>${esc(it.no)}</span>` : ''}</h2>
      <div class="small muted">${esc(g ? g.name : '')}</div>
      <div class="fcele-prog"><span class="fbar big"><i style="width:${(p.pct * 100).toFixed(1)}%"></i></span><b>${p.have} of ${p.total}</b></div>
      <button class="btn block mt" data-ok>${done ? 'Yay!! 🎉' : 'Amazing ✨'}</button></div>`;
  document.body.appendChild(el);
  el.classList.add('show');
  haptic('success'); sound('done');
  confetti(done ? 0.7 : 0.25, done ? undefined : { x: innerWidth / 2, y: innerHeight * 0.36 });
  let closed = false;
  const close = () => { if (closed) return; closed = true; el.classList.remove('show'); el.classList.add('hide'); setTimeout(() => el.remove(), 220); };
  el.addEventListener('pointerdown', (e) => { if (e.target.closest('[data-ok]') || e.target === el) close(); });
  el.addEventListener('click', (e) => { if (e.target.closest('[data-ok]') || e.target === el) close(); });
  setTimeout(close, done ? 4500 : 2600);
}

// ---------- actions ----------
export const actions = {
  space: () => spaceSheet(),
  scan: (el, e, ctx) => openFigScanner(ctx.params[0], { group: ctx.params[1] === 'g' ? decodeURIComponent(ctx.params[2] || '') : null }),
  item: (el, e, ctx) => itemSheet(ctx.params[0], el.dataset.id),
  fav: (el, e, ctx) => {
    if (isViewer()) return;
    const on = toggleFav(ctx.params[0], el.dataset.id);
    haptic('tap');
    if (on) { sound('pop'); const r = el.getBoundingClientRect(); confetti(0.12, { x: r.left + r.width / 2, y: r.top + r.height / 2 }); }
  },
  tick: (el, e, ctx) => {
    if (isViewer()) return;
    const kind = ctx.params[0], id = el.dataset.id;
    const on = !owns(kind, id);
    setOwned(kind, id, on);
    haptic(on ? 'success' : 'tap'); if (on) sound('pop');
    const c = catalogue(kind); const items = c.inGroup[c.byId[id].g] || []; const p = progress(kind, items);
    justId = on ? id : '';
    if (on && !c.byId[id].rare && p.have === p.total) setTimeout(() => celebrate(kind, id), 150);
  },
  selectall: (el, e, ctx) => {
    if (isViewer()) return;
    const kind = ctx.params[0], c = catalogue(kind);
    const xs = (c.inGroup[decodeURIComponent(ctx.params[2] || '')] || []).filter((x) => !x.rare);
    const s = figState(kind);
    const before = JSON.parse(JSON.stringify({ own: s.own, wish: s.wish, fav: s.fav }));
    const allIn = xs.every((x) => s.own[x.id]);
    if (allIn) { for (const x of xs) { delete s.own[x.id]; delete s.fav[x.id]; } }
    else { const now = Date.now(); for (const x of xs) if (!s.own[x.id]) { s.own[x.id] = { at: now, n: 1 }; delete s.wish[x.id]; } }
    commit();
    haptic('success');
    toast(allIn ? 'All unticked' : 'All ticked ✓', { action: 'Undo', ms: 5000, onAction: () => { const t = figState(kind); t.own = before.own; t.wish = before.wish; t.fav = before.fav; commit(); } });
    if (!allIn) celebrate(kind, xs[0].id);
  },
  tickmode: () => { tick = !tick; haptic('select'); import('../app.js').then((m) => m.rerender()); },
  filter: (el) => { filter = el.dataset.f; haptic('select'); import('../app.js').then((m) => m.rerender()); },
  number: async (el, e, ctx) => {
    const { numberSheet } = await import('../figscan.js');
    numberSheet(ctx.params[0]);
  },
};
