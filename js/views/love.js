// The secret screen: edit the little love notes. Opened by tapping the heart on the "You" page 5 times.
import { state, commit } from '../store.js';
import { DEFAULT_LOVE_NOTES } from '../love-notes.js';
import { esc, icon, promptSheet, confirmSheet, toast } from '../ui.js';
import { showLove, haptic } from '../feel.js';

export const deep = true;
export const noTabs = true;

export function render() {
  const s = state.settings;
  return `<div class="top-nav"><button class="icon-btn" data-back="/you" aria-label="Back">${icon.back}</button><h1>Secret love notes 🤫</h1></div>
    <p class="small muted">Only you know this screen exists. These pop up now and then while she uses Shelfie.</p>
    <div class="card mt stack" style="gap:8px"><div class="row between"><b class="small">How often</b><span class="small muted">about 1 in <b data-rate>${s.loveRate}</b> taps</span></div>
      <input type="range" min="3" max="60" value="${s.loveRate}" data-range aria-label="How often" style="--p:${(s.loveRate - 3) / 57 * 100}%">
      <div class="row between"><span class="small">Love notes on</span><button class="toggle ${s.loveNotes ? 'on' : ''}" data-act="onoff" role="switch" aria-checked="${s.loveNotes}" aria-label="Love notes on"></button></div></div>
    <div class="row gap mt"><button class="btn grow" data-act="add">${icon.plus}<span>New note</span></button><button class="btn ghost grow" data-act="preview">${icon.heart}<span>Preview</span></button></div>
    <div class="list mt">${s.loveMessages.map((m, i) => `<div class="qrow" style="padding:12px 14px"><button class="grow" data-act="edit" data-i="${i}" style="text-align:left">${esc(m)}</button><button class="icon-btn clear" data-act="show" data-i="${i}" aria-label="Preview">${icon.heart}</button><button class="icon-btn clear" data-act="del" data-i="${i}" aria-label="Delete" style="color:var(--muted-2)">${icon.trash}</button></div>`).join('')}</div>
    <button class="link mt" data-act="reset">Reset to the original notes</button>`;
}

export function mount(ctx) {
  const r = ctx.el.querySelector('[data-range]');
  if (r._b) return; r._b = 1;
  r.addEventListener('input', () => { state.settings.loveRate = Number(r.value); r.style.setProperty('--p', (r.value - 3) / 57 * 100 + '%'); ctx.el.querySelector('[data-rate]').textContent = r.value; });
  r.addEventListener('change', () => commit({ silent: true }));
}

export const actions = {
  add: async () => { const v = await promptSheet({ title: 'New love note', label: 'Message', placeholder: 'e.g. I love you ❤️', yes: 'Add' }); if (v) { state.settings.loveMessages.unshift(v); commit(); haptic('success'); } },
  edit: async (el) => { const i = Number(el.dataset.i); const v = await promptSheet({ title: 'Edit love note', value: state.settings.loveMessages[i], label: 'Message', yes: 'Save' }); if (v) { state.settings.loveMessages[i] = v; commit(); } },
  del: (el) => { const i = Number(el.dataset.i); if (state.settings.loveMessages.length <= 1) { toast('Keep at least one ❤️'); return; } state.settings.loveMessages.splice(i, 1); commit(); },
  show: (el) => showLove(state.settings.loveMessages[Number(el.dataset.i)]),
  preview: () => showLove(),
  onoff: () => { state.settings.loveNotes = !state.settings.loveNotes; commit(); },
  reset: async () => { if (await confirmSheet({ title: 'Reset the notes?', text: 'Your own messages will be replaced by the originals.', yes: 'Reset' })) { state.settings.loveMessages = DEFAULT_LOVE_NOTES.slice(); commit(); } },
};
