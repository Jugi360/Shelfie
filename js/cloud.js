// Shelfie cloud: sign-in, syncing her library, Dziugas's view-only mode, love notes and phone notifications.
// Everything still works offline; the cloud is an extra layer on top.
import { state, commit, setCommitHook, replaceState, books } from './store.js';
import { buildDocs, fingerprint } from './cloud-docs.js';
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
let lastSync = 0, syncState = 'idle', syncTimer = 0, unsubCommit = null, channel = null;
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
  get lastSync() { return lastSync; },
  get syncState() { return syncState; },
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
async function client() {
  if (sb) return sb;
  const lib = window.__SHELFIE_FAKE_SUPABASE || await loadLib(); // tests swap in a fake
  sb = lib.createClient(CONFIG.url, CONFIG.key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'shelfie-auth' },
  });
  return sb;
}
const hasSavedSession = () => { try { return !!localStorage.getItem('shelfie-auth'); } catch (e) { return false; } };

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
  if (!mine) { await c.auth.signOut(); throw new Error('This Shelfie is private — that email isn\'t on the list.'); }
  me = { role: mine.role, name: mine.name, userId: user.id, email: user.email };
  state.settings.cloudRole = me.role;
  state.settings.onboarded = true;
  if (me.role === 'viewer' && !state.settings.name) state.settings.name = me.name;
  commit({ silent: true });
  if (me.role === 'owner') await ownerStart(); else await viewerStart();
  emit();
}

export async function signOut() {
  try { await sb?.auth.signOut(); } catch (e) {}
  try { channel && sb?.removeChannel(channel); } catch (e) {}
  channel = null; me = null; sharing = null; partner = null; lovePool = []; loveSent = []; loveRate = null;
  unsubCommit && unsubCommit(); unsubCommit = null;
  state.settings.cloudRole = null;
  try { localStorage.removeItem('shelfie-synced'); localStorage.removeItem('shelfie-auth'); } catch (e) {}
  commit();
  emit();
}

// ================= HER SIDE (owner) =================
async function ownerStart() {
  const c = await client();
  await c.from('sharing').upsert({ owner: me.userId }, { onConflict: 'owner', ignoreDuplicates: true });
  await loadSharing();
  await firstSyncCheck();
  if (!unsubCommit) { setCommitHook(() => scheduleSync()); unsubCommit = () => setCommitHook(null); }
  window.addEventListener('online', () => scheduleSync(500));
  await pullLovePool();
  listenOwner();
  await deliverPending();
  receiveBooks();
  pingOpened();
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (!me || me.role !== 'owner') return;
    if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); syncNow(); return; }
    receiveBooks();
    if (Date.now() - hiddenAt > 20 * 60 * 1000) { pingOpened(); deliverPending(); pullLovePool(); }
    else deliverPending();
  });
}

async function loadSharing() {
  const c = await client();
  const { data } = await c.from('sharing').select('*').limit(1);
  sharing = data && data[0] ? data[0] : null;
}

export async function setSharing(key, value) {
  const c = await client();
  const patch = { [key]: !!value, updated_at: new Date().toISOString() };
  const { error } = await c.from('sharing').update(patch).eq('owner', me.userId);
  if (error) throw friendly(error);
  sharing = Object.assign({}, sharing, patch);
  emit();
}

const hasLibrary = (s) => s && s.books && Object.keys(s.books).length > 0;
async function firstSyncCheck() {
  const c = await client();
  const { data } = await c.from('docs').select('data,updated_at').eq('kind', 'vault').limit(1);
  const vault = data && data[0];
  const localHas = Object.values(state.books).some((b) => !b.sample);
  if (vault && hasLibrary(vault.data) && !localHas) {
    // new phone (or reinstalled): bring her library back
    restoreVault(vault.data);
    window.dispatchEvent(new CustomEvent('shelfie-toast', { detail: `Welcome back! ${Object.keys(vault.data.books).length} books restored ✨` }));
  } else if (vault && hasLibrary(vault.data) && localHas && (vault.data.updatedAt || 0) > (state.updatedAt || 0) + 60000 && !sameLibrary(vault.data)) {
    window.dispatchEvent(new CustomEvent('shelfie-conflict', { detail: { cloudBooks: Object.keys(vault.data.books).length, cloudAt: vault.data.updatedAt, localBooks: books().length, restore: () => { restoreVault(vault.data); scheduleSync(100); } } }));
    holdBooks = true; // books from him wait until the next time she opens it, so her choice can't lose them
    return; // wait for her choice before uploading
  }
  await syncNow(true);
}
function sameLibrary(v) { const a = Object.keys(v.books).sort().join(), b = Object.keys(state.books).sort().join(); return a === b; }
function restoreVault(v) {
  const copy = JSON.parse(JSON.stringify(v));
  // photos don't travel: clear their ids so covers reload from the web
  for (const b of Object.values(copy.books || {})) { b.coverId = null; b.ownCoverId = null; b.coverTried = false; }
  for (const n of Object.values(copy.notes || {})) n.photoId = null;
  for (const s of Object.values(copy.shelves || {})) s.photoIds = [];
  copy.settings = Object.assign({}, state.settings, copy.settings, { cloudRole: 'owner', onboarded: true, loveMessages: state.settings.loveMessages });
  for (const k of ['tickedFix', 'trackedOnly', 'seriesFirst']) copy.settings[k] = !!(v.settings || {})[k]; // an older copy still needs its one-time clean-ups
  replaceState(copy);
  try { localStorage.removeItem('shelfie-synced'); } catch (e) {}
  import('./covers.js').then((m) => m.finishCoverWork());
}

export function scheduleSync(ms = 2500) {
  if (!me || me.role !== 'owner') return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => syncNow(), ms);
}

let syncing = null;
export async function syncNow(force) {
  if (!me || me.role !== 'owner') return;
  if (syncing) { scheduleSync(1500); return syncing; }
  if (!navigator.onLine) { syncState = 'offline'; emit(); return; }
  syncing = (async () => {
    syncState = 'syncing'; emit();
    try {
      const c = await client();
      let done = {};
      try { done = JSON.parse(localStorage.getItem('shelfie-synced') || '{}'); } catch (e) {}
      const docs = buildDocs();
      const now = new Date().toISOString();
      const rows = [];
      const prints = {};
      for (const [kind, data] of Object.entries(docs)) {
        const fp = fingerprint(kind === 'vault' ? Object.assign({}, data, { updatedAt: 0 }) : data);
        prints[kind] = fp;
        if (force || done[kind] !== fp) rows.push({ owner: me.userId, kind, data, updated_at: now });
      }
      if (rows.length) {
        const { error } = await c.from('docs').upsert(rows, { onConflict: 'owner,kind' });
        if (error) throw error;
      }
      try { localStorage.setItem('shelfie-synced', JSON.stringify(prints)); } catch (e) {}
      lastSync = Date.now(); syncState = 'ok';
    } catch (e) { console.warn('sync failed', e); syncState = 'error'; scheduleSync(navigator.onLine === false ? 30000 : 8000); }
    emit();
  })();
  try { await syncing; } finally { syncing = null; }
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
let holdBooks = false, receiving = false, receiveAgain = false;
async function receiveBooks() {
  if (!me || me.role !== 'owner' || holdBooks) return;
  if (receiving) { receiveAgain = true; return; }
  receiving = true;
  const all = [];
  try {
    do {
      receiveAgain = false;
      const c = await client();
      const { data } = await c.from('love').select('id,text').eq('kind', 'now').gte('sort', BOOKS).is('seen_at', null).order('created_at', { ascending: true });
      if (!data || !data.length) continue;
      const g = await import('./gift-books.js');
      for (const r of data) {
        all.push(...await g.receive(r.text)); // sending the same list twice is harmless: books she has are skipped
        const { error } = await c.from('love').update({ seen_at: new Date().toISOString() }).eq('id', r.id);
        if (error) throw error;
      }
    } while (receiveAgain);
  } catch (e) { console.warn('books from him', e); }
  receiving = false;
  if (all.length) (await import('./gift-books.js')).announce(all);
}

// love notes arriving on her phone
async function pullLovePool() {
  const c = await client();
  try {
    if (await fetchLoveRate() && state.settings.loveRate !== loveRate) { state.settings.loveRate = loveRate; commit({ silent: true }); }
  } catch (e) { console.warn('love rate', e); }
  const { data, error } = await c.from('love').select('id,text,sort').eq('kind', 'pool').order('sort', { ascending: true });
  if (error || !data) return;
  lovePool = data;
  if (data.length) { state.settings.loveMessages = data.map((r) => r.text); commit({ silent: true }); }
}

let delivering = false;
async function deliverPending() {
  if (!me || me.role !== 'owner' || delivering) return;
  delivering = true;
  try {
    const c = await client();
    const { data } = await c.from('love').select('id,text,created_at').eq('kind', 'now').is('delivered_at', null).order('created_at', { ascending: true });
    for (const n of data || []) await showNow(n);
  } catch (e) { console.warn('love deliver', e); }
  delivering = false;
}
const shown = new Set();
async function showNow(n) {
  if (shown.has(n.id)) return;
  shown.add(n.id);
  const { showLoveNow } = await import('./feel.js');
  await showLoveNow(n.text, cloud.partnerName('viewer'));
  const c = await client();
  const t = new Date().toISOString();
  await c.from('love').update({ delivered_at: t, seen_at: t }).eq('id', n.id);
}

function listenOwner() {
  if (channel) return;
  channel = sb.channel('shelfie-owner')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'love' }, (p) => {
      const n = p.new;
      if (n.kind === 'now' && n.sort >= BOOKS) receiveBooks();
      else if (n.kind === 'now' && !(n.sort >= RATE)) { if (document.visibilityState === 'visible') showNow(n); }
      else pullLovePool();
    })
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'love' }, () => pullLovePool())
    .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'love' }, () => pullLovePool())
    .subscribe();
}

let lastPing = 0;
async function pingOpened() {
  if (!me || me.role !== 'owner' || !sharing || !sharing.notify_open) return;
  if (Date.now() - lastPing < 30 * 60 * 1000) return;
  lastPing = Date.now();
  try { const c = await client(); await c.functions.invoke('Notify', { body: { type: 'opened' } }); } catch (e) { /* notifications are a bonus */ }
}

// ================= HIS SIDE (viewer) =================
async function viewerStart() {
  await loadPartner();
  await loadLove();
  if (!lovePool.length) await seedPool();
  listenViewer();
  document.addEventListener('visibilitychange', () => { if (me && me.role === 'viewer' && document.visibilityState === 'visible') { loadPartner().then(emit); loadLove().then(emit); } });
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
async function seedPool() {
  const c = await client();
  const texts = (state.settings.loveMessages && state.settings.loveMessages.length ? state.settings.loveMessages : DEFAULT_LOVE_NOTES);
  const rows = texts.map((text, i) => ({ kind: 'pool', text, sort: i }));
  const { error } = await c.from('love').insert(rows);
  if (!error) await loadLove();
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
