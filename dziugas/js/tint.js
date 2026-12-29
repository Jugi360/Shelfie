// Reads a cover's main colour and turns it into a soft pastel for the card behind it.
// Dark, white or grey covers (and the black Penguin classics) get the house blush pink instead.

export const HOUSE = { bg: '#FBE4EC', soft: '#F6CFDC', ink: '#A52D5D', hue: 338 };
export const HOUSE_HIS = { bg: '#E6EDFF', soft: '#CBD8FC', ink: '#2148CC', hue: 224 };
const COOL = ['#B8CFF0', '#A9C0FF', '#BFE3EA', '#C9CFEA', '#A9D4C2', '#CDD8FB'];
const onHisSide = () => typeof document !== 'undefined' && document.body.classList.contains('mine');
export const PASTELS = ['#F4B6C8', '#C9B8EE', '#A9D4C2', '#F7D9A8', '#B8CFF0', '#E89AAE', '#F2C6E4', '#BFE3EA'];

function hsl(h, s, l) { return `hsl(${Math.round(h)} ${Math.round(s)}% ${Math.round(l)}%)`; }

export function tintFromHue(h) {
  return { bg: hsl(h, 70, 93), soft: hsl(h, 60, 84), ink: hsl(h, 45, 34), hue: Math.round(h) };
}

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0; const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return [h, s, l];
}

export async function tintFromBlob(blob) {
  try {
    const bmp = await createImageBitmap(blob);
    const w = 24, h = 36;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(bmp, 0, 0, w, h);
    if (bmp.close) bmp.close();
    const d = x.getImageData(0, 0, w, h).data;
    const buckets = new Array(18).fill(0).map(() => ({ w: 0, hx: 0, hy: 0 }));
    let colourful = 0;
    for (let i = 0; i < d.length; i += 4) {
      const [hh, s, l] = rgbToHsl(d[i], d[i + 1], d[i + 2]);
      if (s < 0.22 || l < 0.14 || l > 0.9) continue;
      const wgt = s * (1 - Math.abs(l - 0.5));
      colourful++;
      const k = Math.floor(hh / 20) % 18;
      const rad = hh * Math.PI / 180;
      buckets[k].w += wgt; buckets[k].hx += Math.cos(rad) * wgt; buckets[k].hy += Math.sin(rad) * wgt;
    }
    if (colourful < (w * h) * 0.08) return Object.assign({}, HOUSE);
    const best = buckets.reduce((a, b) => (b.w > a.w ? b : a));
    let hue = Math.atan2(best.hy, best.hx) * 180 / Math.PI; if (hue < 0) hue += 360;
    return tintFromHue(hue);
  } catch (e) { return null; }
}

export function hashCode(str) { let h = 0; for (const ch of String(str)) h = (h * 31 + ch.charCodeAt(0)) | 0; return Math.abs(h); }
export function fallbackPastel(title) { if (onHisSide()) return COOL[hashCode(title) % COOL.length]; return PASTELS[hashCode(title) % PASTELS.length]; }
export function tintForTitle(title, his = onHisSide()) { const hues = his ? [224, 206, 238, 190, 160, 250] : [338, 268, 152, 36, 214, 350, 310, 190]; return tintFromHue(hues[hashCode(title) % hues.length]); }
