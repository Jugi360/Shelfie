// Backup: one file with every book, note and photo. Until online sync is set up, this is the safety net.
import { state, replaceState, flush } from './store.js';
import { photoKeys, photoGet, photoSet } from './db.js';
import { toast, confirmSheet } from './ui.js';

const toDataURL = (blob) => new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(blob); });

export async function downloadBackup() {
  toast('Packing up your library…');
  const photos = {};
  for (const k of await photoKeys()) { const b = await photoGet(k); if (b) photos[k] = await toDataURL(b); }
  const data = JSON.stringify({ app: 'shelfie', version: 1, savedAt: new Date().toISOString(), state, photos });
  const blob = new Blob([data], { type: 'application/json' });
  const name = `shelfie-backup-${new Date().toISOString().slice(0, 10)}.json`;
  const file = new File([blob], name, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Shelfie backup' }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  toast('Backup saved 💾');
}

export function restoreBackup() {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'application/json,.json';
  inp.onchange = async () => {
    const f = inp.files[0]; if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      if (j.app !== 'shelfie' || !j.state) throw new Error('not a backup');
      const n = Object.keys(j.state.books || {}).length;
      if (!(await confirmSheet({ title: `Restore ${n} books?`, text: 'This replaces everything currently in Shelfie on this phone.', yes: 'Restore', danger: true }))) return;
      for (const [k, url] of Object.entries(j.photos || {})) { const b = await (await fetch(url)).blob(); await photoSet(k, b); }
      replaceState(j.state);
      await flush();
      toast('Library restored ✨');
    } catch (e) { toast('That file isn\'t a Shelfie backup'); }
  };
  inp.click();
}
