// Screens for the cloud: signing in with a code, her sharing switches, notifications.
import { cloud, sendCode, verifyCode, setSharing, enablePush, disablePush, pushStatus, syncNow, signOut, isStandalone } from './cloud.js';
import { openSheet, esc, toast, confirmSheet, $$ } from './ui.js';
import { haptic, confetti } from './feel.js';

export function signInSheet({ onDone, intro } = {}) {
  let email = '';
  const s = openSheet(`<h2 class="sheet-title">Sign in to Shelfie</h2>
    <p class="muted small">${esc(intro || 'We\'ll email you a code — no passwords to remember.')}</p>
    <form class="stack mt" data-step1>
      <label class="field"><span>Your email</span><input name="email" type="email" inputmode="email" autocomplete="email" autocapitalize="off" spellcheck="false" required placeholder="you@gmail.com"></label>
      <p class="small" data-err1 style="color:#B8325F;font-weight:600" role="alert"></p>
      <button class="btn" type="submit">Email me a code</button>
    </form>
    <form class="stack mt hidden" data-step2>
      <p class="small">We sent a code to <b data-addr></b>. It can take a minute — check spam too.</p>
      <label class="field"><span>The code from the email</span><input name="code" class="code-input" inputmode="numeric" autocomplete="one-time-code" maxlength="10" required></label>
      <p class="small" data-err2 style="color:#B8325F;font-weight:600" role="alert"></p>
      <button class="btn" type="submit">Sign in</button>
      <div class="row between"><button type="button" class="link" data-back>Use another email</button><button type="button" class="link" data-resend>Send a new code</button></div>
    </form>`, { label: 'Sign in', tall: true });
  const f1 = s.body.querySelector('[data-step1]'), f2 = s.body.querySelector('[data-step2]');
  const busy = (form, on, label) => { const b = form.querySelector('button[type=submit]'); b.disabled = on; if (label) b.textContent = label; };
  setTimeout(() => f1.querySelector('input').focus(), 350);
  f1.onsubmit = async (e) => {
    e.preventDefault();
    email = f1.email.value.trim();
    s.body.querySelector('[data-err1]').textContent = '';
    busy(f1, true, 'Sending…');
    try {
      await sendCode(email);
      s.body.querySelector('[data-addr]').textContent = email;
      f1.classList.add('hidden'); f2.classList.remove('hidden');
      setTimeout(() => f2.querySelector('input').focus(), 200);
      haptic('success');
    } catch (err) { s.body.querySelector('[data-err1]').textContent = err.message; haptic('warn'); }
    busy(f1, false, 'Email me a code');
  };
  f2.onsubmit = async (e) => {
    e.preventDefault();
    s.body.querySelector('[data-err2]').textContent = '';
    busy(f2, true, 'Checking…');
    try {
      const me = await verifyCode(email, f2.code.value);
      haptic('success'); confetti(0.6, { x: innerWidth / 2, y: innerHeight * 0.5 });
      s.close();
      toast(me.role === 'viewer' ? `Hi ${me.name}! You're in 💕` : 'Signed in — your library is backed up ✨');
      onDone && onDone(me);
    } catch (err) { s.body.querySelector('[data-err2]').textContent = err.message; haptic('warn'); busy(f2, false, 'Sign in'); }
  };
  f2.code.addEventListener('input', () => { const v = f2.code.value.replace(/\D/g, ''); f2.code.value = v; if (v.length === 6 || v.length === 8) f2.requestSubmit(); });
  s.body.querySelector('[data-back]').onclick = () => { f2.classList.add('hidden'); f1.classList.remove('hidden'); };
  s.body.querySelector('[data-resend]').onclick = async () => {
    try { await sendCode(email); toast('New code sent ✉️'); } catch (err) { s.body.querySelector('[data-err2]').textContent = err.message; }
  };
}

const SHARE_ITEMS = [
  ['wishlist', '🎁 Wishlist', 'The books you\'d love to get'],
  ['books', '📚 My books', 'Everything on your shelves and their status'],
  ['progress', '📖 Pages & progress', 'What you\'re reading and which page you\'re on'],
  ['shelves', '📍 Rooms & shelves', 'Where your books live at home'],
  ['collections', '📚 Series & collections', 'Your book series, plus your LPS and Sonny Angels'],
  ['notes', '✍️ Notes & quotes', 'The lines you saved (photos stay on your phone)'],
  ['reviews', '⭐ Ratings & reviews', 'Your stars and the words you wrote'],
  ['stats', '📊 Stats & goal', 'Your yearly goal, streak and numbers'],
];

export async function sharingSheet() {
  const sh = cloud.sharing || {};
  const him = cloud.partnerName('viewer');
  const toggle = (key, on, label) => `<button class="toggle ${on ? 'on' : ''}" data-key="${key}" role="switch" aria-checked="${!!on}" aria-label="${esc(label)}"></button>`;
  const s = openSheet(`<h2 class="sheet-title">Sharing with ${esc(him)}</h2>
    <p class="muted small">${esc(him)} can look but never change anything. Switch off whatever you'd like to keep just for you — it disappears from his phone straight away.</p>
    <div class="menu-list mt">${SHARE_ITEMS.map(([k, label, sub]) => `<div class="menu-item"><span class="grow"><b class="small">${label}</b><br><span class="tiny muted">${sub}</span></span>${toggle(k, sh[k], label)}</div>`).join('')}</div>
    <h3 class="mt">Little alerts</h3>
    <div class="menu-list mt-s">
      <div class="menu-item"><span class="grow"><b class="small">Let ${esc(him)} know when I'm reading</b><br><span class="tiny muted">His phone gets a little "📖 reading" ping when you open Shelfie (at most every 3 hours)</span></span>${toggle('notify_open', sh.notify_open, 'Let him know when I am reading')}</div>
      <div class="menu-item"><span class="grow"><b class="small">Notify me when ${esc(him)} sends a note</b><br><span class="tiny muted" data-push-note>Checking…</span></span><button class="toggle" data-push role="switch" aria-checked="false" aria-label="Notify me about notes"></button></div>
    </div>
    <button class="btn block mt" data-done>Done</button>`, { label: 'Sharing', tall: true });
  s.body.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-key]');
    if (t) {
      const on = !t.classList.contains('on');
      t.classList.toggle('on', on); t.setAttribute('aria-checked', on); haptic('select');
      try { await setSharing(t.dataset.key, on); } catch (err) { t.classList.toggle('on', !on); toast(err.message); }
    }
  });
  await wirePushToggle(s.body);
  s.body.querySelector('[data-done]').onclick = () => s.close();
}

export async function wirePushToggle(root) {
  const btn = root.querySelector('[data-push]'); const note = root.querySelector('[data-push-note]');
  if (!btn) return;
  const paint = async () => {
    const st = await pushStatus();
    btn.classList.toggle('on', st === 'on'); btn.setAttribute('aria-checked', st === 'on');
    btn.disabled = st === 'unsupported' || st === 'needs-install';
    note.textContent = { on: 'On for this phone ✓', off: 'Off', denied: 'Blocked — allow it in iPhone Settings → Notifications → Shelfie', unsupported: 'This browser can\'t do notifications', 'needs-install': 'Open Shelfie from its Home Screen icon to turn this on' }[st] || '';
  };
  await paint();
  btn.addEventListener('click', async () => {
    haptic('select');
    try { if (btn.classList.contains('on')) await disablePush(); else { await enablePush(); toast('Notifications on ✨'); } } catch (err) { toast(err.message); }
    paint();
  });
}

export function cloudCardHTML() {
  if (!cloud.signedIn) {
    return `<button class="card row gap pressable" data-act="cloudsignin" style="width:100%;text-align:left;background:linear-gradient(135deg,#FFE1EC,#EADFFF)">
      <span style="font-size:30px">💞</span><span class="grow"><b>Back up &amp; share with ${esc(cloud.partnerName('viewer'))}</b><br><span class="small muted">Keeps your library safe online, and you choose what he can see</span></span></button>`;
  }
  const st = cloud.syncState;
  const when = cloud.lastSync ? Math.max(0, Math.round((Date.now() - cloud.lastSync) / 60000)) : null;
  const label = st === 'syncing' ? 'Syncing…' : st === 'offline' ? 'Offline — will sync later' : st === 'error' ? 'Couldn\'t sync — will retry' : when === null ? 'Synced' : when < 1 ? 'Synced just now' : `Synced ${when} min ago`;
  return `<div class="card stack" style="gap:10px">
    <div class="row between"><b>Cloud &amp; sharing</b><span class="sync-pill ${st}"><i></i>${label}</span></div>
    <span class="tiny muted">Signed in as ${esc(cloud.email)}</span>
    <div class="row gap"><button class="btn small grow" data-act="sharing">💞 Sharing with ${esc(cloud.partnerName('viewer'))}</button><button class="btn small ghost" data-act="syncnow">Sync now</button></div>
    <button class="link" data-act="signout" style="align-self:flex-start">Sign out</button></div>`;
}

export const cloudActions = {
  cloudsignin: () => signInSheet({ intro: 'Use Austeja\'s email. We\'ll send a code — no passwords.' }),
  sharing: () => sharingSheet(),
  syncnow: async () => { await syncNow(true); toast(cloud.syncState === 'ok' ? 'All synced ✨' : 'Couldn\'t sync right now'); },
  signout: async () => {
    if (await confirmSheet({ title: 'Sign out?', text: 'Your books stay on this phone. Syncing and sharing pause until you sign in again.', yes: 'Sign out' })) { await signOut(); toast('Signed out'); }
  },
};

// The two things the cloud can ask her about, from anywhere in the app.
window.addEventListener('shelfie-toast', (e) => toast(e.detail));
window.addEventListener('shelfie-conflict', async (e) => {
  const d = e.detail;
  const keepPhone = await confirmSheet({
    title: 'Which library should Shelfie keep?',
    text: `This phone has ${d.localBooks} books. Your online copy has ${d.cloudBooks} books from ${new Date(d.cloudAt).toLocaleString()}.`,
    yes: 'Keep this phone\'s', no: 'Use the online copy',
  });
  if (keepPhone) syncNow(true); else { d.restore(); toast('Online copy restored ✨'); }
});
export { isStandalone };
