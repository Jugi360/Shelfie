// Dziugas's app and the cloud: looking at Austeja's Shelfie, sending her love notes and books, and his own backup.
// It can only ever READ her library. See WRITABLE below: anything else is refused here, and again by the database.
import { state, commit, setCommitHook, books } from './store.js';
import { DEFAULT_LOVE_NOTES } from './love-notes.js';

export const CONFIG = {
  url: 'https://kdjicefbogvfpourentg.supabase.co',
  key: 'sb_publishable_D__KisrnlMwTF4kZk34czw_ySIWva9v',
  vapid: 'BP8hFzeC8ihcMYfguLoTjJShmD9amClA4dH3gAS2aPDRZjVwlh49xsddzE20_XVQtkT_bDh-raHM5lyl4_KQbK8',
};

let sb = null;          // the Supabase client (loaded only when needed)
let me = null;          // { role: 'owner' | 'viewer', name, userId, email }
let partnerNames = {};  // role -> name
let sharing = null;     // her switches
let partner = null;     // what Dziugas can see: { kind: data }
let partnerUpdated = {}; // kind -> updated_at
let lovePool = [];      // [{id, text, sort}]
let loveSent = [];      // recent "send now" notes, for his history
let loveRate = null;    // how often random notes pop up (about 1 in N taps), set from his phone
let booksSent = [];     // lists of books he sent her: [{id, count, created_at, seen_at}]
let mineBackup = { state: 'off', at: 0 }; // his own shelf: off | ok | saving | setup (one database step missing) | error
let unsubCommit = null, channel = null;
const listeners = new Set();
export function onCloud(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit() { listeners.forEach((f) => { try { f(); } catch (e) { console.error(e); } }); }

export const cloud = {
  get signedIn() { return !!me; },
  get role() { return me ? me.role : (state.settings.cloudRole || null); },
  get name() { return me ? me.name : ''; },
  get email() { return me ? me.email : ''; },
  get sharing() { return sharing; },
  get partner() { return partner; },
  get partnerUpdated() { return partnerUpdated; },
  partnerName(role) { return partnerNames[role] || (role === 'owner' ? 'Austeja' : 'Dziugas'); },
  get lovePool() { return lovePool; },
  get loveSent() { return loveSent; },
  get loveRate() { return loveRate || 15; },
  get booksSent() { return booksSent; },
  get mineBackup() { return mineBackup; },
};

// ---------- loading the library ----------
function loadLib() {
  if (window.supabase && window.supabase.createClient) return Promise.resolve(window.supabase);
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = './vendor/supabase.min.js';
    s.onload = () => res(window.supabase); s.onerror = () => rej(new Error('Could not load the sync library'));
    document.head.appendChild(s);
  });
}
// The safety lock. The only places this app may write: notes and books he sends her, his notification settings, his own backup.
// Her library, her sharing switches and everything else are read-only from here, whatever the rest of the code does.
const WRITABLE = new Set(['love', 'push_subs', 'his_shelf']);
function lock(c) {
  const from = c.from.bind(c);
  c.from = (table) => {
    const q = from(table);
    if (!WRITABLE.has(table)) for (const op of ['insert', 'upsert', 'update', 'delete']) q[op] = () => { throw new Error('This app can only look at ' + table); };
    return q;
  };
  return c;
}
async function client() {
  if (sb) return sb;
  const lib = window.__SHELFIE_FAKE_SUPABASE || await loadLib(); // tests swap in a fake
  sb = lock(lib.createClient(CONFIG.url, CONFIG.key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'dz-shelfie-auth' },
  }));
  return sb;
}
const hasSavedSession = () => { try { return !!localStorage.getItem('dz-shelfie-auth'); } catch (e) { return false; } };

export async function initCloud() {
  if (!hasSavedSession()) return;
  try {
    const c = await client();
    const { data } = await c.auth.getSession();
    if (data && data.session) await afterSignIn(data.session.user);
  } catch (e) { console.warn('cloud init', e); }
}

// ---------- sign in with a 6-digit code (works inside the Home Screen app, unlike email links) ----------
const cleanEmail = (e) => String(e || '').trim().toLowerCase();
export async function sendCode(email) {
  const c = await client();
  const { error } = await c.auth.signInWithOtp({ email: cleanEmail(email), options: { shouldCreateUser: true } });
  if (error) throw friendly(error);
}
export async function verifyCode(email, code) {
  const c = await client();
  const { data, error } = await c.auth.verifyOtp({ email: cleanEmail(email), token: String(code).replace(/\D/g, ''), type: 'email' });
  if (error) throw friendly(error);
  await afterSignIn(data.user);
  return me;
}
function friendly(error) {
  const m = String((error && error.message) || error);
  if (/private|Database error saving new user|not allowed|Signups not allowed/i.test(m)) return new Error('This Shelfie is private — that email isn\'t on the list.');
  if (/rate|too many|security purposes/i.test(m)) return new Error('Too many tries — wait a minute and try again.');
  if (/expired|invalid|otp|token/i.test(m)) return new Error('That code didn\'t work — check it, or send a new one.');
  if (/fetch|network|Failed/i.test(m)) return new Error('No connection — try again when you\'re online.');
  return new Error(m);
}

async function afterSignIn(user) {
  const c = await client();
  const { data: rows, error } = await c.from('members').select('role,name,user_id,email');
  if (error) throw friendly(error);
  for (const r of rows || []) partnerNames[r.role] = r.name;
  const mine = (rows || []).find((r) => r.user_id === user.id);
  if (!mine) { await c.auth.signOut({ scope: 'local' }); throw new Error('This Shelfie is private — that email isn\'t on the list.'); }
  if (mine.role !== 'viewer') { await c.auth.signOut({ scope: 'local' }); throw new Error('This is Dziugas\'s Shelfie. Austeja\'s books are in her own app.'); }
  me = { role: 'viewer', name: mine.name, userId: user.id, email: user.email };
  await viewerStart();
  emit();
}

export async function signOut() {
  try { await sb?.auth.signOut({ scope: 'local' }); } catch (e) {}
  try { channel && sb?.removeChannel(channel); } catch (e) {}
  channel = null; me = null; sharing = null; partner = null; lovePool = []; loveSent = []; loveRate = null;
  unsubCommit && unsubCommit(); unsubCommit = null;
  mineBackup = { state: 'off', at: 0 };
  try { localStorage.removeItem('dz-shelfie-auth'); } catch (e) {}
  commit();
  emit();
}

// How often: kept as one already-delivered row whose sort is 7000 + N, so the database needs no changes
// and nothing ever pops up because of it.
const RATE = 7000;
async function fetchLoveRate() {
  const c = await client();
  const { data, error } = await c.from('love').select('id,sort').eq('kind', 'now').gte('sort', RATE).lt('sort', BOOKS).order('created_at', { ascending: false }).limit(1);
  if (error) throw friendly(error);
  const row = data && data[0];
  if (row) loveRate = Math.max(3, Math.min(60, row.sort - RATE));
  return row || null;
}
export async function setLoveRate(n) {
  const rate = Math.max(3, Math.min(60, Math.round(n)));
  const c = await client();
  const row = await fetchLoveRate();
  const t = new Date().toISOString();
  const { error } = row ? await c.from('love').update({ sort: RATE + rate }).eq('id', row.id)
    : await c.from('love').insert({ kind: 'now', text: '💕', sort: RATE + rate, delivered_at: t, seen_at: t });
  if (error) throw friendly(error);
  loveRate = rate; emit();
}

// Books he adds for her: rows with sort = 9000 that are already "delivered" (so they never pop up as a note) and get
// their seen_at once her phone has put them on her shelves. No database changes needed.
const BOOKS = 9000;
export async function sendBooks(list, { where = 'unsorted', coll = null, shelf = null } = {}, onSent) {
  const c = await client();
  const rows = [];
  let cur = [], from = [];
  const pack = (b) => JSON.stringify(Object.assign({ s: where }, coll ? { c: [coll.name.slice(0, 60), coll.kind === 'series' ? 'series' : 'set'] } : {}, shelf ? { p: shelf.map((x) => String(x).slice(0, 40)) } : {}, { b }));
  const push = () => { if (cur.length) rows.push({ text: pack(cur), books: from }); cur = []; from = []; };
  for (const b of list) { // a message holds 500 characters, so a long list travels in a few of them
    const one = [b.isbn || '', String(b.title || '').slice(0, 90), String((b.authors || [])[0] || '').slice(0, 40), b.barcode || ''];
    while (pack([one]).length > 490 && one[1].length > 20) one[1] = one[1].slice(0, -10);
    if (cur.length && pack(cur.concat([one])).length > 490) push();
    cur.push(one); from.push(b);
  }
  push();
  for (const r of rows) {
    const slow = new Promise((res) => setTimeout(() => res({ error: { message: 'Failed to fetch' } }), 20000)); // never leave the button stuck on "Sending…"
    const { error } = await Promise.race([c.from('love').insert({ kind: 'now', text: r.text, sort: BOOKS, delivered_at: new Date().toISOString() }), slow]);
    if (error) { await loadBooksSent().catch(() => {}); emit(); throw /notes an hour/i.test(error.message || '') ? new Error('That\'s a lot of books! The rest are still in your list. Send them in an hour.') : friendly(error); }
    onSent && onSent(r.books);
  }
  await loadBooksSent().catch(() => {}); emit();
}
async function loadBooksSent() {
  const c = await client();
  const { data } = await c.from('love').select('id,text,created_at,seen_at').eq('kind', 'now').gte('sort', BOOKS).order('created_at', { ascending: false }).limit(40);
  booksSent = (data || []).map((r) => { let n = 0; try { n = JSON.parse(r.text).b.length; } catch (e) {} return { id: r.id, count: n, created_at: r.created_at, seen_at: r.seen_at }; });
}
// ================= HIS SIDE (viewer) =================
async function viewerStart() {
  await loadPartner();
  await loadLove();
  listenViewer();
  mineStart().catch((e) => console.warn('his backup', e));
  document.addEventListener('visibilitychange', () => { if (me && me.role === 'viewer' && document.visibilityState === 'hidden') backupMine(); if (me && me.role === 'viewer' && document.visibilityState === 'visible') { loadPartner().then(emit); loadLove().then(emit); } });
}

// ---------- his own shelf, backed up ----------
// Its own table (supabase.sql in this folder), so it never sits next to her library. Until that table exists, nothing is sent.
function fingerprint(obj) {
  const s = JSON.stringify(obj);
  let h1 = 0x811c9dc5, h2 = 0;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619); h2 = (h2 * 31 + c) | 0; }
  return (h1 >>> 0).toString(36) + (h2 >>> 0).toString(36) + s.length.toString(36);
}
const hasLibrary = (s) => s && s.books && Object.keys(s.books).length > 0;
const noTable = (e) => /PGRST205|42P01|PGRST204|42501|does not exist|could not find the table|row-level security/i.test(`${e.code} ${e.message}`);
let mineTimer = 0, mineBusy = false;
const minePrint = () => fingerprint(Object.assign({}, state, { updatedAt: 0, settings: Object.assign({}, state.settings, { loveMessages: 0 }) }));
const mineCopy = () => { const v = JSON.parse(JSON.stringify(state)); delete v.settings.loveMessages; return v; };
const savedPrint = () => { try { return localStorage.getItem('dz-shelfie-mine-synced'); } catch (e) { return null; } };
async function mineStart() {
  if (!unsubCommit) { setCommitHook(() => { clearTimeout(mineTimer); mineTimer = setTimeout(backupMine, 3000); }); unsubCommit = () => { clearTimeout(mineTimer); setCommitHook(null); }; }
  const c = await client();
  const { data, error } = await c.from('his_shelf').select('data').eq('user_id', me.userId).limit(1);
  if (error) { mineBackup = { state: noTable(error) ? 'setup' : 'error', at: 0 }; emit(); return; }
  const cloudCopy = data && data[0] && data[0].data;
  if (hasLibrary(cloudCopy) && fingerprintOf(cloudCopy) !== minePrint()) {
    const fresh = !books().length;
    const n = mergeMine(cloudCopy);
    if (n) { commit(); import('./covers.js').then((m) => m.finishCoverWork()); if (fresh) window.dispatchEvent(new CustomEvent('shelfie-toast', { detail: `Welcome back! ${n} ${n === 1 ? 'book' : 'books'} restored` })); }
  }
  await backupMine();
}
const fingerprintOf = (v) => fingerprint(Object.assign({}, v, { updatedAt: 0, settings: Object.assign({}, v.settings, { loveMessages: 0 }) }));
// Bring in anything this phone doesn't have. Nothing here is ever replaced or removed. Returns how many books came in.
function mergeMine(v) {
  const gone = state.settings.removed || {};
  let n = 0;
  const empty = !books().length;
  for (const [id, b] of Object.entries(v.books || {})) {
    if (state.books[id] || gone[id]) continue;
    state.books[id] = Object.assign({}, b, { coverId: null, ownCoverId: null, coverTried: false }); n++; // photos stay on the old phone, covers reload
  }
  for (const [id, x] of Object.entries(v.notes || {})) if (!state.notes[id] && !gone[id] && state.books[x.bookId]) state.notes[id] = Object.assign({}, x, { photoId: null });
  const have = new Set(state.log.map((e) => e.t + ':' + e.bookId));
  for (const e of v.log || []) if (!have.has(e.t + ':' + e.bookId) && !gone[e.t + ':' + e.bookId]) state.log.push(e);
  if (empty && n) Object.assign(state.settings, v.settings, { cloudRole: 'viewer', onboarded: true, loveMessages: state.settings.loveMessages });
  return n;
}
export async function backupMine() {
  if (!me || mineBusy || mineBackup.state === 'setup') return;
  const print = minePrint();
  if (mineBackup.state === 'ok' && print === savedPrint()) return;
  if (!navigator.onLine) return;
  if (!books().length && !savedPrint()) { mineBackup = { state: mineBackup.state === 'off' ? 'empty' : mineBackup.state, at: 0 }; emit(); return; }
  mineBusy = true;
  try {
    const c = await client();
    const { error } = await c.from('his_shelf').upsert([{ user_id: me.userId, data: mineCopy(), updated_at: new Date().toISOString() }], { onConflict: 'user_id' });
    if (error) mineBackup = { state: noTable(error) ? 'setup' : 'error', at: mineBackup.at };
    else { mineBackup = { state: 'ok', at: Date.now() }; try { localStorage.setItem('dz-shelfie-mine-synced', print); } catch (e) {} }
  } catch (e) { mineBackup = { state: 'error', at: mineBackup.at }; }
  mineBusy = false;
  emit();
}

export async function loadPartner() {
  const c = await client();
  const [{ data: docs }, { data: sh }] = await Promise.all([
    c.from('docs').select('kind,data,updated_at'),
    c.from('sharing').select('*').limit(1),
  ]);
  partner = {}; partnerUpdated = {};
  for (const d of docs || []) { partner[d.kind] = d.data; partnerUpdated[d.kind] = d.updated_at; }
  sharing = sh && sh[0] ? sh[0] : sharing;
}

export async function loadLove() {
  const c = await client();
  const [{ data: pool }, { data: sent }] = await Promise.all([
    c.from('love').select('id,text,sort').eq('kind', 'pool').order('sort', { ascending: true }),
    c.from('love').select('id,text,created_at,delivered_at,seen_at').eq('kind', 'now').lt('sort', RATE).order('created_at', { ascending: false }).limit(30),
    fetchLoveRate().catch(() => null),
    loadBooksSent().catch(() => null),
  ]);
  lovePool = pool || []; loveSent = sent || [];
}
let reloadTimer = 0;
function listenViewer() {
  if (channel) return;
  const reload = () => { clearTimeout(reloadTimer); reloadTimer = setTimeout(async () => { await loadPartner(); emit(); }, 600); };
  channel = sb.channel('shelfie-viewer')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'docs' }, reload)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'sharing' }, reload)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'love' }, async () => { await loadLove(); emit(); })
    .subscribe();
}

export async function sendLoveNow(text) {
  const t = String(text || '').trim();
  if (!t) throw new Error('Write something first 💕');
  const c = await client();
  const { error } = await c.from('love').insert({ kind: 'now', text: t.slice(0, 500) });
  if (error) throw friendly(error);
  c.functions.invoke('Notify', { body: { type: 'love' } }).catch(() => {});
  await loadLove(); emit();
}
export async function addPoolNote(text) {
  const c = await client();
  const sort = lovePool.length ? Math.min(...lovePool.map((r) => r.sort)) - 1 : 0;
  const { error } = await c.from('love').insert({ kind: 'pool', text: String(text).trim().slice(0, 500), sort });
  if (error) throw friendly(error);
  await loadLove(); emit();
}
export async function editPoolNote(id, text) {
  const c = await client();
  const { error } = await c.from('love').update({ text: String(text).trim().slice(0, 500) }).eq('id', id);
  if (error) throw friendly(error);
  await loadLove(); emit();
}
export async function deletePoolNote(id) {
  if (lovePool.length <= 1) throw new Error('Keep at least one ❤️');
  const c = await client();
  const { error } = await c.from('love').delete().eq('id', id);
  if (error) throw friendly(error);
  await loadLove(); emit();
}
export async function resetPool() {
  const c = await client();
  await c.from('love').delete().eq('kind', 'pool');
  lovePool = [];
  await seedPoolFrom(DEFAULT_LOVE_NOTES);
}
async function seedPoolFrom(list) {
  const c = await client();
  await c.from('love').insert(list.map((text, i) => ({ kind: 'pool', text, sort: i })));
  await loadLove(); emit();
}

// ================= phone notifications =================
function b64ToBytes(s) {
  const pad = '='.repeat((4 - (s.length % 4)) % 4);
  const raw = atob((s + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (ch) => ch.charCodeAt(0));
}
export const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export async function pushStatus() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return /iPhone|iPad|iPod/.test(navigator.userAgent) && !isStandalone() ? 'needs-install' : 'unsupported';
  }
  if (Notification.permission === 'denied') return 'denied';
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg && await reg.pushManager.getSubscription();
    return sub && Notification.permission === 'granted' ? 'on' : 'off';
  } catch (e) { return 'off'; }
}
// Must be called straight from a tap (Apple only shows the "Allow" prompt then).
export async function enablePush() {
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error(perm === 'denied' ? 'Notifications are blocked — turn them on in Settings → Notifications → Shelfie.' : 'Notifications weren\'t allowed.');
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(CONFIG.vapid) });
  const j = sub.toJSON();
  const c = await client();
  const { error } = await c.from('push_subs').upsert({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth }, { onConflict: 'endpoint' });
  if (error) throw friendly(error);
  c.functions.invoke('Notify', { body: { type: 'test' } }).catch(() => {});
  emit();
}
export async function disablePush() {
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = reg && await reg.pushManager.getSubscription();
  if (sub) {
    try { const c = await client(); await c.from('push_subs').delete().eq('endpoint', sub.endpoint); } catch (e) {}
    await sub.unsubscribe();
  }
  emit();
}
