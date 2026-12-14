// Renders the README artwork into docs/images/: banner.png (2560x800) and social.png (1280x640).
// All titles and channel names are fictional. Run: electron build/make-banner.js
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const OUT = path.join(__dirname, '..', 'docs', 'images');
const ICON = 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, 'icon.png')).toString('base64');

const PAL = [['#1b1446', '#6d4bff', '#ff7ac6'], ['#04223a', '#0fb5d6', '#e8f7ff'], ['#2a0b12', '#e2364f', '#ffb35c'], ['#0b2617', '#1fbf73', '#e6ff9b'], ['#1a1a1a', '#f2b33d', '#fff1c9'], ['#0d1030', '#3a66ff', '#9fe0ff'], ['#2b0f2e', '#b23cff', '#ffd1f7']];
const poster = (title, i) => {
  const [bg, a, c] = PAL[i % PAL.length];
  return `<div class="poster" style="background:
    radial-gradient(120% 70% at ${30 + (i * 17) % 50}% ${28 + (i * 11) % 30}%, ${c}ee, transparent 55%),
    linear-gradient(170deg, ${a}, ${bg} 75%)">
    <div class="hill" style="background:${bg}"></div>
    <div class="pt">${title.split(' ').map((w) => `<span>${w.toUpperCase()}</span>`).join('')}<i style="background:${c}"></i></div>
  </div>`;
};

const CSS = `
* { margin: 0; box-sizing: border-box; }
body { font-family: "Segoe UI Variable Display", "Segoe UI", sans-serif; color: #eceff5; overflow: hidden; }
.stage { position: relative; overflow: hidden; background: #07080c; }
.blob { position: absolute; border-radius: 50%; filter: blur(110px); }
.grid { position: absolute; inset: 0; background-image: linear-gradient(rgba(255,255,255,.035) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.035) 1px, transparent 1px); background-size: 64px 64px; -webkit-mask-image: radial-gradient(70% 90% at 65% 50%, #000, transparent); }
.logo { display: flex; align-items: center; gap: 34px; }
.logo img { filter: drop-shadow(0 20px 60px rgba(124,108,255,.65)); }
.name { font-weight: 800; letter-spacing: -.045em; line-height: 1.12; padding: 0 .06em .06em 0; background: linear-gradient(100deg, #ffffff 0%, #d9d4ff 35%, #8fb6ff 65%, #5ee6f7 100%); -webkit-background-clip: text; color: transparent; }
.tag { color: #b9c0d2; }
.chips { display: flex; gap: 14px; }
.chip { border: 1px solid rgba(255,255,255,.16); background: rgba(255,255,255,.05); border-radius: 99px; font-weight: 650; color: #dfe4f0; }
.poster { position: absolute; inset: 0; border-radius: 22px; overflow: hidden; box-shadow: 0 30px 80px rgba(0,0,0,.6), 0 0 0 1px rgba(255,255,255,.08) inset; }
.poster .hill { position: absolute; left: -20%; right: -20%; bottom: -30%; height: 60%; border-radius: 50% 50% 0 0; opacity: .8; }
.poster .pt { position: absolute; left: 9%; bottom: 8%; display: flex; flex-direction: column; font-weight: 800; color: #fff; letter-spacing: -.01em; line-height: 1.05; }
.poster .pt i { display: block; width: 22%; height: 4px; border-radius: 2px; margin-top: 10px; }
.card { position: absolute; border-radius: 26px; background: rgba(14,16,24,.82); backdrop-filter: blur(20px); border: 1px solid rgba(255,255,255,.12); box-shadow: 0 40px 100px rgba(0,0,0,.65); }
.live { display: inline-flex; align-items: center; gap: 8px; background: #ff3b6b; color: #fff; font-weight: 800; border-radius: 9px; }
.live::before { content: ''; width: 9px; height: 9px; border-radius: 50%; background: #fff; }
.bar { height: 7px; border-radius: 7px; background: rgba(255,255,255,.12); overflow: hidden; }
.bar i { display: block; height: 100%; background: linear-gradient(90deg, #7c6cff, #4f8bff, #2fd6f0); border-radius: 7px; }
.mark { display: grid; place-items: center; font-weight: 900; color: #fff; }
.row { display: flex; align-items: center; }
.muted { color: #8b93a7; }
.badge { font-weight: 750; border-radius: 8px; background: rgba(255,255,255,.1); color: #e6ebf5; }
`;

function banner() {
  const posters = [
    ['Hidden Horizon', 1640, 110, 270, 5, 0], ['Crimson Echoes', 1925, 70, 290, 6, 1], ['Northern Letters', 2225, 120, 270, 3, 2],
  ];
  return `<div class="stage" style="width:2560px;height:800px">
    <div class="blob" style="width:900px;height:900px;left:-250px;top:-380px;background:rgba(124,108,255,.55)"></div>
    <div class="blob" style="width:800px;height:800px;right:-200px;top:-200px;background:rgba(47,214,240,.32)"></div>
    <div class="blob" style="width:600px;height:600px;left:900px;bottom:-460px;background:rgba(255,95,158,.25)"></div>
    <div class="grid"></div>
    <div style="position:absolute;left:170px;top:150px">
      <div class="logo"><img src="${ICON}" width="230" height="230"><div class="name" style="font-size:250px">Orbyt</div></div>
      <div class="tag" style="font-size:50px;margin:34px 0 0 6px">IPTV that feels like a streaming app</div>
      <div class="chips" style="margin:38px 0 0 4px">${['Live TV', 'Movies', 'Series', 'Xtream Codes', 'mpv inside'].map((c) => `<span class="chip" style="font-size:26px;padding:11px 24px">${c}</span>`).join('')}</div>
    </div>
    ${posters.map(([t, x, y, w, i, rot]) => `<div style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${w * 1.5}px;font-size:${Math.round(w / 8.5)}px;transform:rotate(${[-5, 0, 5][rot]}deg)">${poster(t, i)}</div>`).join('')}
    <div class="card" style="left:1700px;top:540px;width:760px;padding:28px 32px">
      <div class="row" style="gap:22px">
        <div class="mark" style="width:78px;height:78px;border-radius:22px;background:linear-gradient(135deg,#6d4bff,#2fd6f0);font-size:32px">AO</div>
        <div style="flex:1">
          <div class="row" style="gap:14px"><b style="font-size:34px">Aurora One</b><span class="live" style="font-size:19px;padding:5px 12px">LIVE</span></div>
          <div class="muted" style="font-size:24px;margin-top:2px">22:15 – 23:00 · The Late Hour</div>
        </div>
        <div class="row" style="gap:8px"><span class="badge" style="font-size:19px;padding:6px 11px">4K</span><span class="badge" style="font-size:19px;padding:6px 11px">HEVC</span><span class="badge" style="font-size:19px;padding:6px 11px;background:rgba(124,108,255,.35)">GPU</span></div>
      </div>
      <div class="bar" style="margin-top:22px"><i style="width:62%"></i></div>
    </div>
  </div>`;
}

function social() {
  return `<div class="stage" style="width:1280px;height:640px">
    <div class="blob" style="width:700px;height:700px;left:-200px;top:-300px;background:rgba(124,108,255,.6)"></div>
    <div class="blob" style="width:600px;height:600px;right:-160px;bottom:-260px;background:rgba(47,214,240,.38)"></div>
    <div class="grid"></div>
    <div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center">
      <img src="${ICON}" width="150" height="150" style="filter:drop-shadow(0 16px 50px rgba(124,108,255,.7))">
      <div class="name" style="font-size:150px;margin-top:20px">Orbyt</div>
      <div class="tag" style="font-size:38px;margin-top:18px">IPTV that feels like a streaming app</div>
      <div class="chips" style="margin-top:34px">${['Free', 'Open source', 'Windows'].map((c) => `<span class="chip" style="font-size:22px;padding:8px 20px">${c}</span>`).join('')}</div>
    </div>
  </div>`;
}

async function render(win, html, w, h, file) {
  win.setContentSize(w, h);
  await win.loadURL('data:text/html,' + encodeURIComponent(`<html><head><meta charset="utf-8"><style>${CSS}</style></head><body>${html}</body></html>`));
  await new Promise((r) => setTimeout(r, 600));
  const img = await win.webContents.capturePage({ x: 0, y: 0, width: w, height: h });
  fs.writeFileSync(path.join(OUT, file), img.resize({ width: w, height: h, quality: 'best' }).toPNG());
}

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const win = new BrowserWindow({ show: false, frame: false, useContentSize: true, webPreferences: { offscreen: true } });
  win.webContents.setZoomFactor(1);
  await render(win, banner(), 2560, 800, 'banner.png');
  await render(win, social(), 1280, 640, 'social.png');
  console.log('banner ok');
  app.quit();
});
