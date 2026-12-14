// Renders Orbyt's icon and installer artwork with Electron:
//   build/icon.png (512), build/icon.ico (16–256, BMP entries so NSIS accepts it),
//   build/installerSidebar.bmp + build/uninstallerSidebar.bmp (164x314, 24-bit).
// Run: electron build/make-assets.js
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const ICON_SVG = (s) => `<svg width="${s}" height="${s}" viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7c6cff"/><stop offset=".5" stop-color="#4f8bff"/><stop offset="1" stop-color="#2fd6f0"/></linearGradient></defs>
<rect x="16" y="16" width="480" height="480" rx="118" fill="url(#g)"/>
<path d="M200 150 L372 256 L200 362 Z" fill="#07080c" stroke="#07080c" stroke-width="34" stroke-linejoin="round"/></svg>`;

const SIDEBAR = `<div style="width:164px;height:314px;position:relative;overflow:hidden;font-family:'Segoe UI Variable Display','Segoe UI',sans-serif;
  background:radial-gradient(220px 200px at 10% 0%, rgba(124,108,255,.55), transparent 70%), radial-gradient(220px 220px at 100% 100%, rgba(47,214,240,.35), transparent 70%), #07080c;">
  <div style="position:absolute;left:24px;top:34px">${ICON_SVG(56)}</div>
  <div style="position:absolute;left:24px;top:104px;color:#eceff5;font-size:28px;font-weight:750;letter-spacing:-.01em">Orbyt</div>
  <div style="position:absolute;left:24px;top:142px;color:#8b93a7;font-size:12px;line-height:1.45;width:120px">Live TV, movies & series. Smooth, sharp, stutter-free.</div>
  <div style="position:absolute;left:24px;bottom:22px;width:40px;height:3px;border-radius:3px;background:linear-gradient(90deg,#7c6cff,#2fd6f0)"></div>
</div>`;

async function render(win, html, w, h) {
  win.setContentSize(w, h);
  await win.loadURL('data:text/html,' + encodeURIComponent(`<html><body style="margin:0;background:transparent;overflow:hidden">${html}</body></html>`));
  await new Promise((r) => setTimeout(r, 300));
  const img = await win.webContents.capturePage({ x: 0, y: 0, width: w, height: h });
  return img.resize({ width: w, height: h, quality: 'best' });
}

// 32-bit BGRA DIB entry (+ empty AND mask) for an .ico file.
function dibEntry(img) {
  const { width: w, height: h } = img.getSize();
  const bgra = img.toBitmap(); // BGRA, top-down
  const rowMask = Math.ceil(w / 32) * 4;
  const header = Buffer.alloc(40);
  header.writeUInt32LE(40, 0); header.writeInt32LE(w, 4); header.writeInt32LE(h * 2, 8);
  header.writeUInt16LE(1, 12); header.writeUInt16LE(32, 14); header.writeUInt32LE(w * h * 4 + rowMask * h, 20);
  const pixels = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) bgra.copy(pixels, (h - 1 - y) * w * 4, y * w * 4, (y + 1) * w * 4); // bottom-up
  return Buffer.concat([header, pixels, Buffer.alloc(rowMask * h)]);
}

function ico(images) {
  const dir = Buffer.alloc(6 + 16 * images.length);
  dir.writeUInt16LE(1, 2); dir.writeUInt16LE(images.length, 4);
  const blobs = images.map(dibEntry);
  let off = dir.length;
  images.forEach((img, i) => {
    const { width: w } = img.getSize();
    const e = 6 + i * 16;
    dir.writeUInt8(w >= 256 ? 0 : w, e); dir.writeUInt8(w >= 256 ? 0 : w, e + 1);
    dir.writeUInt16LE(1, e + 4); dir.writeUInt16LE(32, e + 6);
    dir.writeUInt32LE(blobs[i].length, e + 8); dir.writeUInt32LE(off, e + 12);
    off += blobs[i].length;
  });
  return Buffer.concat([dir, ...blobs]);
}

// 24-bit bottom-up BMP (what NSIS wants for wizard images).
function bmp24(img) {
  const { width: w, height: h } = img.getSize();
  const src = img.toBitmap();
  const row = Math.ceil((w * 3) / 4) * 4;
  const out = Buffer.alloc(54 + row * h);
  out.write('BM', 0); out.writeUInt32LE(out.length, 2); out.writeUInt32LE(54, 10);
  out.writeUInt32LE(40, 14); out.writeInt32LE(w, 18); out.writeInt32LE(h, 22);
  out.writeUInt16LE(1, 26); out.writeUInt16LE(24, 28); out.writeUInt32LE(row * h, 34);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const s = (y * w + x) * 4, d = 54 + (h - 1 - y) * row + x * 3;
    out[d] = src[s]; out[d + 1] = src[s + 1]; out[d + 2] = src[s + 2];
  }
  return out;
}

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, frame: false, transparent: true, backgroundColor: '#00000000', useContentSize: true, webPreferences: { offscreen: true } });
  const dir = __dirname;
  const big = await render(win, ICON_SVG(512), 512, 512);
  fs.writeFileSync(path.join(dir, 'icon.png'), big.toPNG());
  const sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256];
  const imgs = [];
  for (const s of sizes) imgs.push(await render(win, ICON_SVG(s), s, s));
  fs.writeFileSync(path.join(dir, 'icon.ico'), ico(imgs));
  const side = await render(win, SIDEBAR, 164, 314);
  fs.writeFileSync(path.join(dir, 'installerSidebar.bmp'), bmp24(side));
  fs.writeFileSync(path.join(dir, 'uninstallerSidebar.bmp'), bmp24(side));
  fs.writeFileSync(path.join(dir, 'sidebar-preview.png'), side.toPNG());
  console.log('assets ok');
  app.quit();
});
