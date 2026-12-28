// The secret love-notes screen.
// On Dziugas's phone (signed in) it edits the notes in the cloud, so they reach her phone.
// On her phone before syncing, it edits the notes stored on the phone (tap the ♥ on the You page 5 times).
import { state, commit, flush } from '../store.js';
import { DEFAULT_LOVE_NOTES } from '../love-notes.js';
import { esc, icon, promptSheet, confirmSheet, toast } from '../ui.js';
import { showLove, haptic } from '../feel.js';
import { cloud, addPoolNote, editPoolNote, deletePoolNote, resetPool, setLoveRate } from '../cloud.js';

export const deep = true;
const VERSION_LABEL = 'v1.9.4';
export const noTabs = true;
const isCloud = () => cloud.signedIn && cloud.role === 'viewer';

export function render() {
  if (cloud.signedIn && cloud.role === 'owner') {
    return `<div class="top-nav"><button class="icon-btn" data-back="/you" aria-label="Back">${icon.back}</button><h1>💕</h1></div><div class="empty"><div style="font-size:50px">🤫</div><h3>Nothing to see here</h3><p class="muted small">Just love.</p></div>${devCard()}`;
  }
  const s = state.settings;
  const rate = isCloud() ? cloud.loveRate : s.loveRate;
  const list = isCloud() ? cloud.lovePool.map((r) => ({ id: r.id, text: r.text })) : s.loveMessages.map((text, i) => ({ id: String(i), text }));
  return `<div class="top-nav"><button class="icon-btn" data-back="${isCloud() ? '/partner' : '/you'}" aria-label="Back">${icon.back}</button><h1>Secret love notes 🤫</h1></div>
    <p class="small muted">${isCloud() ? `These pop up at random on ${esc(cloud.partnerName('owner'))}'s phone while she uses Shelfie. Changes reach her phone the next time she opens the app.` : 'Only you know this screen exists. These pop up now and then while she uses Shelfie.'}</p>
    <div class="card mt stack" style="gap:8px"><div class="row between"><b class="small">How often</b><span class="small muted">about 1 in <b data-rate>${rate}</b> taps</span></div>
      <input type="range" min="3" max="60" value="${rate}" data-range aria-label="How often" style="--p:${(rate - 3) / 57 * 100}%">
      <div class="row between tiny muted"><span>More often</span><span>Less often</span></div>
      ${isCloud() ? '' : `<div class="row between"><span class="small">Love notes on</span><button class="toggle ${s.loveNotes ? 'on' : ''}" data-act="onoff" role="switch" aria-checked="${s.loveNotes}" aria-label="Love notes on"></button></div>`}</div>
    <div class="row gap mt"><button class="btn grow" data-act="add">${icon.plus}<span>New note</span></button><button class="btn ghost grow" data-act="preview">${icon.heart}<span>Preview</span></button></div>
    <div class="list mt">${list.map((m) => `<div class="qrow" style="padding:12px 14px"><button class="grow" data-act="edit" data-id="${esc(m.id)}" style="text-align:left">${esc(m.text)}</button><button class="icon-btn clear" data-act="show" data-id="${esc(m.id)}" aria-label="Preview">${icon.heart}</button><button class="icon-btn clear" data-act="del" data-id="${esc(m.id)}" aria-label="Delete" style="color:var(--muted-2)">${icon.trash}</button></div>`).join('') || '<p class="small muted center">Loading…</p>'}</div>
    <button class="link mt" data-act="reset">Reset to the original notes</button>${devCard()}`;
}

// Developer bits for Dziugas
function devCard() {
  return `<div class="card stack mt dev-card"><div class="row gap"><span style="font-size:22px">🛠️</span><div class="grow"><b>Developer</b><br><span class="tiny muted">Shelfie ${esc(VERSION_LABEL)}</span></div></div>
    <button class="btn block" data-act="resetIntro">🎬 <span>Reset to welcome</span></button>
    <p class="tiny muted" style="margin-top:-4px">Closes Shelfie. The next time it's opened, the anniversary welcome plays once.</p>
    <button class="btn ghost block" data-act="previewIntro">Preview the welcome now</button></div>`;
}

export function mount(ctx) {
  const r = ctx.el.querySelector('[data-range]');
  if (!r || r._b) return; r._b = 1;
  const paint = () => { r.style.setProperty('--p', (r.value - 3) / 57 * 100 + '%'); ctx.el.querySelector('[data-rate]').textContent = r.value; };
  r.addEventListener('input', () => { if (!isCloud()) state.settings.loveRate = Number(r.value); paint(); });
  r.addEventListener('change', async () => {
    if (!isCloud()) { commit({ silent: true }); return; }
    const want = Number(r.value);
    try { await setLoveRate(want); if (Number(r.value) === want) { haptic('success'); toast(`Saved: about 1 in ${want} taps 💕`); } }
    catch (e) { r.value = cloud.loveRate; paint(); toast(e.message); }
  });
}

const textOf = (id) => (isCloud() ? (cloud.lovePool.find((r) => r.id === id) || {}).text : state.settings.loveMessages[Number(id)]);
const run = async (fn) => { try { await fn(); } catch (e) { toast(e.message); } };

export const actions = {
  resetIntro: async () => {
    if (!(await confirmSheet({ title: 'Reset to the welcome?', text: 'Shelfie will close now. Next time it opens, the anniversary welcome plays (once).', yes: 'Reset & close' }))) return;
    const { armIntro } = await import('./intro.js');
    armIntro();
    await flush().catch(() => {});
    haptic('success');
    goodbye();
  },
  previewIntro: () => import('../app.js').then((m) => m.go('/intro?preview=1', { anim: 'space' })),
  add: async () => {
    const v = await promptSheet({ title: 'New love note', label: 'Message', placeholder: 'e.g. I love you ❤️', yes: 'Add' });
    if (!v) return;
    if (isCloud()) await run(() => addPoolNote(v)); else { state.settings.loveMessages.unshift(v); commit(); }
    haptic('success');
  },
  edit: async (el) => {
    const id = el.dataset.id;
    const v = await promptSheet({ title: 'Edit love note', value: textOf(id), label: 'Message', yes: 'Save' });
    if (!v) return;
    if (isCloud()) await run(() => editPoolNote(id, v)); else { state.settings.loveMessages[Number(id)] = v; commit(); }
  },
  del: async (el) => {
    const id = el.dataset.id;
    if (isCloud()) { await run(() => deletePoolNote(id)); return; }
    if (state.settings.loveMessages.length <= 1) { toast('Keep at least one ❤️'); return; }
    state.settings.loveMessages.splice(Number(id), 1); commit();
  },
  show: (el) => showLove(textOf(el.dataset.id)),
  preview: () => { const list = isCloud() ? cloud.lovePool.map((r) => r.text) : state.settings.loveMessages; showLove(list[(Math.random() * list.length) | 0]); },
  onoff: () => { state.settings.loveNotes = !state.settings.loveNotes; commit(); },
  reset: async () => {
    if (!(await confirmSheet({ title: 'Reset the notes?', text: 'Your own messages will be replaced by the originals.', yes: 'Reset' }))) return;
    if (isCloud()) await run(() => resetPool()); else { state.settings.loveMessages = DEFAULT_LOVE_NOTES.slice(); commit(); }
  },
};

// A web app can't quit itself, so the screen goes to sleep and asks to be swiped away.
function goodbye() {
  const el = document.createElement('div');
  el.className = 'goodbye';
  el.innerHTML = `<div class="gb-in"><div class="gb-moon">🌙</div><h2>All set 💕</h2><p>Now close Shelfie: swipe up from the bottom and flick it away.</p><p class="tiny" style="opacity:.7">When it opens again, the welcome will play.</p></div>`;
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  // if the app is only put in the background (not fully closed), start the welcome when it comes back
  const back = () => {
    if (document.visibilityState !== 'visible') return;
    document.removeEventListener('visibilitychange', back);
    import('../app.js').then((m) => { m.go('/intro', { replace: true, anim: 'none', force: true }); setTimeout(() => el.remove(), 300); });
  };
  setTimeout(() => document.addEventListener('visibilitychange', back), 600);
}
