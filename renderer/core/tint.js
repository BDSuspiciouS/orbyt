'use strict';
// ---------- colour from artwork ----------
// The main colour of a logo or poster, so a card can glow in it and the room can take it on.
// The picture comes through orbyt-img:// (see main.js), which lets this window read its pixels.
const TINT_KEY = 'orbyt-tints-1';
const tintCache = new Map(); // link -> [r, g, b], or null when the picture has no colour to give
try { for (const [k, v] of JSON.parse(localStorage.getItem(TINT_KEY) || '[]')) tintCache.set(k, v); } catch {}
const tintJobs = new Map(), tintQueue = [];
let tintBusy = 0;
const saveTints = debounce(() => { try { localStorage.setItem(TINT_KEY, JSON.stringify([...tintCache].slice(-2500))); } catch {} }, 2000);

function rgb2hsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const hh = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(hh * 60 + 360) % 360, s, l];
}
function hsl2rgb(hh, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((hh / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = hh < 60 ? [c, x, 0] : hh < 120 ? [x, c, 0] : hh < 180 ? [0, c, x] : hh < 240 ? [0, x, c] : hh < 300 ? [x, 0, c] : [c, 0, x];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}
const css3 = (t) => `rgb(${t[0]} ${t[1]} ${t[2]})`;
// A steady colour from a name, for things without artwork.
function nameTint(name) {
  let x = 7;
  for (const ch of String(name || '?')) x = (x * 31 + ch.codePointAt(0)) >>> 0;
  return hsl2rgb(x % 360, .62, .6);
}

function readTint(img) {
  const N = 24;
  const cv = readTint.cv || (readTint.cv = document.createElement('canvas'));
  cv.width = cv.height = N;
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.clearRect(0, 0, N, N);
  g.drawImage(img, 0, 0, N, N);
  const d = g.getImageData(0, 0, N, N).data;
  const bins = Array.from({ length: 18 }, () => [0, 0, 0, 0]); // weight, then weighted r, g, b
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 120) continue;
    const [hh, s, l] = rgb2hsl(d[i], d[i + 1], d[i + 2]);
    if (s < .2 || l < .12 || l > .93) continue; // white, black and grey say nothing about the brand
    const w = s * s * (1 - Math.abs(l - .55));
    const bin = bins[Math.floor(hh / 20) % 18];
    bin[0] += w; bin[1] += d[i] * w; bin[2] += d[i + 1] * w; bin[3] += d[i + 2] * w;
  }
  let best = null;
  for (const b of bins) if (b[0] > 0 && (!best || b[0] > best[0])) best = b;
  if (!best || best[0] < .8) return null;
  const [hh, s, l] = rgb2hsl(best[1] / best[0], best[2] / best[0], best[3] / best[0]);
  return hsl2rgb(hh, Math.min(.82, Math.max(.5, s)), Math.min(.66, Math.max(.54, l)));
}
function pumpTints() {
  while (tintBusy < 4 && tintQueue.length) {
    const { url, done } = tintQueue.shift();
    tintBusy++;
    const img = new Image();
    let over = false;
    const finish = (t) => { if (over) return; over = true; clearTimeout(timer); tintBusy--; tintCache.set(url, t); saveTints(); done(t); pumpTints(); };
    const timer = setTimeout(() => finish(null), 12000);
    img.crossOrigin = 'anonymous';
    img.onload = () => { let t = null; try { t = readTint(img); } catch {} finish(t); };
    img.onerror = () => finish(null);
    img.src = 'orbyt-img://i/?u=' + encodeURIComponent(url);
  }
}
// tintOf(link, name) -> Promise<[r, g, b]>. Always answers: without usable artwork it is the name's colour.
function tintOf(url, name) {
  url = imgOk(url);
  if (!url) return Promise.resolve(nameTint(name));
  if (tintCache.has(url)) return Promise.resolve(tintCache.get(url) || nameTint(name));
  let job = tintJobs.get(url);
  if (!job) {
    job = new Promise((resolve) => { tintQueue.push({ url, done: resolve }); pumpTints(); }).then((t) => { tintJobs.delete(url); return t; });
    tintJobs.set(url, job);
  }
  return job.then((t) => t || nameTint(name));
}
// What is known right now, without waiting.
const tintNow = (url, name) => (imgOk(url) && tintCache.get(url)) || nameTint(name);
// Gives an element its colour (--c): the best guess now, the real one as soon as it is known.
function tintEl(el, url, name) {
  el.style.setProperty('--c', css3(tintNow(url, name)));
  if (imgOk(url) && !tintCache.has(url)) tintOf(url, name).then((t) => el.style.setProperty('--c', css3(t)));
}
// Lights the room in a colour and two neighbours of it.
function ambientFrom(t) {
  if (!t || !pref('look.tint', true)) return setAmbient();
  const [hh, s] = rgb2hsl(t[0], t[1], t[2]);
  const sat = Math.min(.8, Math.max(.45, s));
  setAmbient(css3(hsl2rgb(hh, sat, .58)), css3(hsl2rgb((hh + 44) % 360, sat * .92, .56)), css3(hsl2rgb((hh + 316) % 360, .7, .6)));
}
