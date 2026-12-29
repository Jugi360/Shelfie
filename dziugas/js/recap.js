// "My year in books" — a shareable pastel card drawn on a canvas.
import { state, finishedInYear, authorsOf, books, isRead, inMine } from './store.js';
import { openSheet, toast } from './ui.js';
import { photoGet } from './db.js';
import { haptic, confetti } from './feel.js';

async function coverBitmap(b) {
  const id = b.ownCoverId || b.coverId; if (!id) return null;
  try { const blob = await photoGet(id); return blob ? await createImageBitmap(blob) : null; } catch (e) { return null; }
}
function rr(x, X, Y, W, H, r) { x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + W, Y, X + W, Y + H, r); x.arcTo(X + W, Y + H, X, Y + H, r); x.arcTo(X, Y + H, X, Y, r); x.arcTo(X, Y, X + W, Y, r); x.closePath(); }

export async function drawRecap(year = new Date().getFullYear()) {
  await document.fonts.ready;
  const P = inMine() ? { bg: '#F1F4FF', a: '#CDD8FB', b: '#DCE5FE', ink: '#0B1022', mut: '#59637F', acc: '#2F5BEA', head: '"Inter Tight"', body: 'Inter', it: '' }
    : { bg: '#FFF4F6', a: '#F9D9E3', b: '#E6DDF7', ink: '#3B1F2B', mut: '#85606E', acc: '#C93C74', head: 'Fraunces', body: '"DM Sans"', it: 'italic ' };
  const fin = finishedInYear(year);
  const W = 1080, H = 1920;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d');
  x.fillStyle = P.bg; x.fillRect(0, 0, W, H);
  x.fillStyle = P.a; x.beginPath(); x.arc(W - 60, 200, 300, 0, Math.PI * 2); x.fill();
  x.fillStyle = P.b; x.beginPath(); x.arc(80, H - 260, 260, 0, Math.PI * 2); x.fill();
  x.fillStyle = P.ink; x.textBaseline = 'top';
  x.font = `600 52px ${P.body}, sans-serif`; x.fillStyle = P.acc; x.fillText('SHELFIE', 90, 120);
  x.fillStyle = P.ink; x.font = `600 110px ${P.head}, Georgia, serif`;
  x.fillText(`My ${year}`, 90, 200); x.fillText('in books', 90, 320);
  const pages = state.log.filter((e) => e.d.startsWith(String(year))).reduce((a, e) => a + e.pages, 0);
  const rated = fin.filter((f) => f.book.rating);
  const avg = rated.length ? (rated.reduce((a, f) => a + f.book.rating, 0) / rated.length).toFixed(1) : '–';
  const stats = [[fin.length, 'books'], [pages.toLocaleString(), 'pages'], [avg + '★', 'avg rating']];
  stats.forEach(([v, l], i) => {
    const X = 90 + i * 310;
    x.fillStyle = '#FFFFFF'; rr(x, X, 500, 280, 220, 40); x.fill();
    x.fillStyle = P.ink; x.font = `600 84px ${P.head}, Georgia, serif`; x.fillText(String(v), X + 34, 540);
    x.fillStyle = P.mut; x.font = `500 34px ${P.body}, sans-serif`; x.fillText(l, X + 36, 650);
  });
  const show = fin.slice(-12);
  const cw = 190, ch = 285, gap = 34, cols = 4;
  for (let i = 0; i < show.length; i++) {
    const b = show[i].book; const col = i % cols, row = Math.floor(i / cols);
    const X = 90 + col * (cw + gap), Y = 800 + row * (ch + gap);
    x.save(); x.shadowColor = 'rgba(59,31,43,.25)'; x.shadowBlur = 30; x.shadowOffsetY = 12;
    x.fillStyle = (b.tint && b.tint.soft) || P.a; rr(x, X, Y, cw, ch, 18); x.fill(); x.restore();
    const bmp = await coverBitmap(b);
    x.save(); rr(x, X, Y, cw, ch, 18); x.clip();
    if (bmp) { const s = Math.max(cw / bmp.width, ch / bmp.height); x.drawImage(bmp, X + (cw - bmp.width * s) / 2, Y + (ch - bmp.height * s) / 2, bmp.width * s, bmp.height * s); }
    else { x.fillStyle = P.ink; x.font = `600 26px ${P.head}, Georgia, serif`; x.fillText(b.title.slice(0, 14), X + 16, Y + ch - 60); }
    x.restore();
  }
  const favs = books().filter((b) => (b.tags || []).includes('fav') && isRead(b) && (b.counted || []).some((t) => new Date(t).getFullYear() === year));
  x.fillStyle = P.ink; x.font = `600 44px ${P.head}, Georgia, serif`;
  const top = favs[0] || [...fin].sort((a, b) => (b.book.rating || 0) - (a.book.rating || 0))[0]?.book;
  if (top) { x.fillText('Favourite:', 90, H - 300); x.font = `${P.it}500 50px ${P.head}, Georgia, serif`; x.fillStyle = P.acc; x.fillText(top.title.slice(0, 32), 90, H - 240); x.fillStyle = P.mut; x.font = `500 34px ${P.body}, sans-serif`; x.fillText(authorsOf(top), 90, H - 176); }
  if (!fin.length) { x.fillStyle = P.mut; x.font = `500 44px ${P.body}, sans-serif`; x.fillText('The first chapter starts now ✨', 90, 860); }
  return await new Promise((r) => c.toBlob(r, 'image/png'));
}

export async function recapSheet() {
  const s = openSheet('<h2 class="sheet-title">Your year in books</h2><p class="muted small">Making your card…</p>', { label: 'Year in books', tall: true });
  const blob = await drawRecap();
  const url = URL.createObjectURL(blob);
  s.body.innerHTML = `<h2 class="sheet-title">Your year in books ✨</h2><img src="${url}" alt="Your year in books" style="width:100%;border-radius:22px;box-shadow:var(--shadow-m);margin-top:12px">
    <button class="btn block mt" data-share>Share or save</button>`;
  confetti(0.6); haptic('success');
  s.body.querySelector('[data-share]').onclick = async () => {
    const file = new File([blob], `my-${new Date().getFullYear()}-in-books.png`, { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file] }); } catch (e) {} return; }
    const a = document.createElement('a'); a.href = url; a.download = file.name; a.click(); toast('Saved 📸');
  };
}
