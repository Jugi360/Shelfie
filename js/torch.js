// The phone's flash as a torch while the camera is open.
// iPhones only allow this on newer iOS versions; if it can't turn on we say so instead of doing nothing.
import { toast } from './ui.js';
import { haptic } from './feel.js';

export function torchSupported(track) {
  try { const caps = track.getCapabilities ? track.getCapabilities() : {}; return !!caps.torch; } catch (e) { return false; }
}
async function setTorch(track, on) {
  const tries = [{ advanced: [{ torch: on }] }, { torch: on }];
  for (const c of tries) {
    try { await track.applyConstraints(c); } catch (e) { continue; }
    try { const st = track.getSettings ? track.getSettings() : {}; if (st.torch === undefined || st.torch === on) return true; } catch (e) { return true; }
  }
  return false;
}
// Wire up the torch button. It is always shown so it's easy to find; if the phone won't allow it, a tap explains why.
export function wireTorch(btn, track) {
  if (!btn) return;
  btn.style.visibility = 'visible';
  let on = false;
  const supported = track && torchSupported(track);
  btn.classList.toggle('dim', !supported);
  btn.onclick = async (e) => {
    e.stopPropagation();
    haptic('tap');
    if (!track || !supported) { toast('This phone doesn\'t let apps like Shelfie use the flash — switch on a lamp, or the torch in Control Centre 🔦'); return; }
    const want = !on;
    const ok = await setTorch(track, want);
    if (ok) { on = want; btn.classList.toggle('on', on); btn.setAttribute('aria-pressed', on); }
    else toast('The flash wouldn\'t switch on — try the torch in Control Centre 🔦');
  };
  return { off: () => { if (on && track) setTorch(track, false); } };
}
