import { state, commit } from '../store.js';
import { icon, openSheet } from '../ui.js';
import { haptic, confetti, showLove } from '../feel.js';
import { go } from '../app.js';
import { signInSheet } from '../cloud-ui.js';

export const noTabs = true;
export const refresh = false;

export function isStandalone() { return matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; }
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function render() {
  return `<div class="welcome">
    <img class="logo" src="./icons/icon-512.png" alt="">
    <div><h1>Shelfie</h1><p class="muted mt-s">Your books, your notes, your little library — all in one pretty place.</p></div>
    <form class="stack" data-f style="text-align:left">
      <label class="field"><span>What should we call you?</span><input name="name" autocomplete="given-name" placeholder="Your name"></label>
      <label class="field"><span>How many books this year? (your goal)</span><input name="goal" type="number" inputmode="numeric" min="1" max="999" value="24"></label>
      <button class="btn block" type="submit">Let's go ✨</button>
    </form>
    <button class="link" data-signin>Already use Shelfie, or here to see someone's? Sign in</button>
    ${isIOS() && !isStandalone() ? `<div class="install-hint" style="text-align:left">${icon.share}<span><b>Do this first:</b> tap <b>Share</b> → <b>Add to Home Screen</b>, then open Shelfie from its icon. (Books added here in Safari stay in Safari — the Home Screen app keeps its own library.)</span></div>` : ''}
  </div>`;
}

export function mount(ctx) {
  ctx.el.querySelector('[data-signin]').onclick = () => { haptic('tap'); signInSheet({ onDone: (me) => go(me.role === 'viewer' ? '/partner' : '/home', { replace: true, anim: 'fade' }) }); };
  ctx.el.querySelector('[data-f]').onsubmit = (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    state.settings.name = String(fd.get('name') || '').trim();
    const g = parseInt(fd.get('goal'), 10); state.settings.goal = g > 0 && g < 1000 ? g : 24; state.settings.goals = Object.assign({}, state.settings.goals, { [new Date().getFullYear()]: state.settings.goal });
    state.settings.onboarded = true;
    commit();
    haptic('success'); confetti(0.8);
    go('/home', { replace: true, anim: 'fade' });
    setTimeout(() => showLove(`Welcome to Shelfie${state.settings.name ? ', ' + state.settings.name : ''} 💕 Made just for you`), 900);
  };
}

export function installHelp() {
  const ios = isIOS();
  openSheet(`<h2 class="sheet-title">Put Shelfie on your Home Screen</h2>
    ${isStandalone() ? '<p class="muted">You\'re already using the Home Screen app ✨</p>' : ios ? `<ol class="stack mt" style="padding-left:20px;line-height:1.5"><li>Open Shelfie in <b>Safari</b>.</li><li>Tap the <b>Share</b> button (the square with the arrow).</li><li>Scroll and tap <b>Add to Home Screen</b>, then <b>Add</b>.</li><li>Open Shelfie from its new pink icon 💕</li></ol>` : `<p class="muted mt">In Chrome, open the ⋮ menu and choose <b>Install app</b> or <b>Add to Home screen</b>.</p>`}`, { label: 'Install' });
}
