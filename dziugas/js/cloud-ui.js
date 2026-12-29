// Screens for the cloud: signing in with a code, her sharing switches, notifications.
import { sendCode, verifyCode, enablePush, disablePush, pushStatus } from './cloud.js';
import { openSheet, esc, toast } from './ui.js';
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
      toast(`Hi ${me.name}! You're in`);
      onDone && onDone(me);
    } catch (err) { s.body.querySelector('[data-err2]').textContent = err.message; haptic('warn'); busy(f2, false, 'Sign in'); }
  };
  f2.code.addEventListener('input', () => { const v = f2.code.value.replace(/\D/g, ''); f2.code.value = v; if (v.length === 6 || v.length === 8) f2.requestSubmit(); });
  s.body.querySelector('[data-back]').onclick = () => { f2.classList.add('hidden'); f1.classList.remove('hidden'); };
  s.body.querySelector('[data-resend]').onclick = async () => {
    try { await sendCode(email); toast('New code sent ✉️'); } catch (err) { s.body.querySelector('[data-err2]').textContent = err.message; }
  };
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

window.addEventListener('shelfie-toast', (e) => toast(e.detail));
