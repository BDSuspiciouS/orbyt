const { app, BaseWindow, BrowserWindow, ipcMain, safeStorage, shell, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { Xtream, parseM3uLink } = require('./src/xtream');
const { Mpv } = require('./src/mpv');
const { raiseVideo } = require('./src/win32');

app.setName('Orbyt');
if (process.env.ORBYT_DATA) app.setPath('userData', process.env.ORBYT_DATA); // separate profile for testing
else {
  // Carry over login, favourites and progress from the earlier "Nova" build.
  const now = app.getPath('userData'), old = path.join(path.dirname(now), 'Nova');
  // Only when that folder really is ours (it has our account file and settings), never another app's "Nova" folder.
  try {
    if (!fs.existsSync(now) && fs.existsSync(path.join(old, 'account.bin')) && fs.existsSync(path.join(old, 'settings.json'))) {
      fs.mkdirSync(now, { recursive: true });
      for (const f of ['account.bin', 'settings.json']) fs.cpSync(path.join(old, f), path.join(now, f));
      for (const f of fs.readdirSync(old)) if (/^user-[\w-]+\.json$/.test(f)) fs.cpSync(path.join(old, f), path.join(now, f));
    }
  } catch {}
}
const DATA = app.getPath('userData');
const ACCOUNT_FILE = path.join(DATA, 'account.bin');
const SETTINGS_FILE = path.join(DATA, 'settings.json');

const DEFAULT_SETTINGS = {
  liveFormat: 'ts', hwdec: true, quality: 'high', smooth: true, deinterlace: true, fullscreen: false,
  bufferMB: 512, audioLang: 'eng,en', subLang: '', userAgent: '', mpvPath: '',
};

function readJson(f, fallback) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return fallback; } }
function writeJson(f, data) { const t = f + '.tmp'; fs.writeFileSync(t, JSON.stringify(data)); fs.renameSync(t, f); }

let settings = { ...DEFAULT_SETTINGS, ...readJson(SETTINGS_FILE, {}) };
let xt = null;           // active Xtream client
let user = null;         // per-account data: favorites, progress, recent channels
let userFile = null;
let saveTimer = null;
let win = null;

function saveUser() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { if (userFile) writeJson(userFile, user); }, 400);
}

function openAccount(creds) {
  const key = crypto.createHash('sha1').update(creds.server + '|' + creds.username).digest('hex').slice(0, 12);
  xt = new Xtream(creds, path.join(DATA, 'cache', key), () => settings.userAgent);
  userFile = path.join(DATA, `user-${key}.json`);
  user = { favorites: { live: [], vod: [], series: [] }, progress: {}, recent: [], ...readJson(userFile, {}) };
}

function storeCreds(creds) {
  const raw = JSON.stringify(creds);
  if (safeStorage.isEncryptionAvailable()) fs.writeFileSync(ACCOUNT_FILE, safeStorage.encryptString(raw));
  else fs.writeFileSync(ACCOUNT_FILE, Buffer.from(raw));
}
function loadCreds() {
  try {
    const buf = fs.readFileSync(ACCOUNT_FILE);
    const raw = safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(buf) : buf.toString();
    return JSON.parse(raw);
  } catch { return null; }
}

// ---------- player ----------
const mpv = new Mpv(() => settings, path.join(DATA, 'mpv'));
const send = (ch, data) => { if (win && !win.isDestroyed()) win.webContents.send(ch, data); };
const sendCtrl = (ch, data) => { if (ctrlWin && !ctrlWin.isDestroyed()) ctrlWin.webContents.send(ch, data); };

// The player lives inside the Orbyt window: videoWin (mpv draws into it) sits exactly over the
// app below the title bar, and ctrlWin (transparent) carries Orbyt's own controls on top of the video.
let videoWin = null, ctrlWin = null, publicQueue = null, props = {}, lastTimeSent = 0;
const TITLE_H = 38;
const playerOpen = () => !!(videoWin && !videoWin.isDestroyed());

function playerBounds() {
  const b = win.getContentBounds();
  if (win.isFullScreen()) return b;
  return { x: b.x, y: b.y + TITLE_H, width: b.width, height: Math.max(100, b.height - TITLE_H) };
}
function syncPlayer() {
  if (!playerOpen()) return;
  const b = playerBounds();
  videoWin.setBounds(b);
  fixVideoLayer();
  if (ctrlWin && !ctrlWin.isDestroyed()) ctrlWin.setBounds(b);
}

async function openPlayer() {
  if (playerOpen()) { ctrlWin.focus(); return; }
  const b = playerBounds();
  const common = { ...b, frame: false, show: false, resizable: false, movable: false, minimizable: false, maximizable: false,
    fullscreenable: false, skipTaskbar: true, hasShadow: false, roundedCorners: false, thickFrame: false };
  // A bare native window (no web page inside) so mpv's video surface is the only thing in it.
  videoWin = new BaseWindow({ ...common, parent: win, backgroundColor: '#000000', focusable: false });
  ctrlWin = new BrowserWindow({ ...common, parent: videoWin, transparent: true, backgroundColor: '#00000000',
    webPreferences: { preload: path.join(__dirname, 'player-preload.js'), contextIsolation: true, sandbox: true } });
  ctrlWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  ctrlWin.webContents.on('will-navigate', (e) => e.preventDefault());
  const ready = new Promise((r) => ctrlWin.webContents.once('did-finish-load', r));
  ctrlWin.loadFile(path.join(__dirname, 'renderer', 'player.html'));
  await ready;
  videoWin.showInactive();
  ctrlWin.show();
  ctrlWin.focus();
}

let fixTimer = null;
function fixVideoLayer() {
  clearInterval(fixTimer);
  let n = 0;
  fixTimer = setInterval(() => {
    if (!playerOpen() || ++n > 40) return clearInterval(fixTimer);
    try { raiseVideo(wid()); } catch {}
  }, 100);
}

function closePlayer() {
  if (process.env.ORBYT_DATA) console.log('closePlayer', new Error().stack.split('\n').slice(1, 4).join(' | '));
  mpv.stop();
  for (const w of [ctrlWin, videoWin]) if (w && !w.isDestroyed()) w.destroy();
  ctrlWin = videoWin = null; publicQueue = null; props = {};
  if (win && !win.isDestroyed()) { if (win.isFullScreen()) win.setFullScreen(false); win.focus(); }
}

function wid() {
  const h = videoWin.getNativeWindowHandle();
  return h.length >= 8 ? h.readBigUInt64LE(0).toString() : String(h.readUInt32LE(0));
}

async function startPlayback(queue) {
  publicQueue = {
    mode: queue.mode, index: queue.index,
    items: queue.items.map(({ title, logo, num, liveId, sub, poster }) => ({ title, logo, num, liveId, sub, poster })),
  };
  await openPlayer();
  sendCtrl('pl:queue', publicQueue);
  await mpv.play(queue, wid());
  fixVideoLayer();
  if (settings.fullscreen && !win.isFullScreen()) win.setFullScreen(true);
}

mpv.on('state', (s) => {
  send('player:state', s);
  if (publicQueue && s.playing) publicQueue.index = s.index;
  sendCtrl('pl:state', s);
});
mpv.on('prop', (name, value) => {
  props[name] = value;
  if (name === 'time-pos') { const n = Date.now(); if (n - lastTimeSent < 200) return; lastTimeSent = n; }
  sendCtrl('pl:prop', { name, value });
});
mpv.on('loaded', () => { sendCtrl('pl:loaded'); fixVideoLayer(); });
mpv.on('error', () => sendCtrl('pl:error'));
mpv.on('osd', (o) => sendCtrl('pl:osd', o));
mpv.on('ended', () => closePlayer());
mpv.on('exit', () => { if (playerOpen()) closePlayer(); });
mpv.on('progress', ({ item, pos, dur }) => {
  if (!user || !item.key) return;
  const done = dur > 0 && pos / dur > 0.92;
  user.progress[item.key] = { ...item.meta, pos: Math.floor(pos), dur: Math.floor(dur), done, t: Date.now() };
  saveUser();
  send('progress', { key: item.key, entry: user.progress[item.key] });
});

let volTimer = null;
const plHandlers = {
  snapshot: () => ({ queue: publicQueue, props, fullscreen: win.isFullScreen(), loading: mpv.loading }),
  pause: () => mpv.cmd(['cycle', 'pause']),
  setPause: (v) => mpv.set('pause', !!v),
  seek: ({ sec, mode }) => mpv.cmd(['seek', sec, mode || 'relative', 'exact']),
  volume: (v) => {
    v = Math.max(0, Math.min(150, Math.round(v)));
    mpv.set('volume', v); mpv.set('mute', false);
    clearTimeout(volTimer);
    volTimer = setTimeout(() => { settings.volume = v; writeJson(SETTINGS_FILE, settings); }, 800);
  },
  mute: () => mpv.cmd(['cycle', 'mute']),
  step: (d) => mpv.step(d),
  go: (i) => mpv.go(i),
  track: ({ kind, id }) => mpv.set(kind, id),
  subToggle: () => mpv.cmd(['cycle', 'sub-visibility']),
  fullscreen: (v) => { win.setFullScreen(v == null ? !win.isFullScreen() : !!v); },
  close: () => closePlayer(),
  epg: (id) => xt.shortEpg(id, 4),
  reloadLive: () => { const q = mpv.queue; if (q) mpv.go(q.index); },
};
ipcMain.handle('pl', async (e, type, arg) => {
  if (!ctrlWin || e.sender !== ctrlWin.webContents) return { ok: false, error: 'no player' };
  try { return { ok: true, data: await plHandlers[type](arg) }; } catch (err) { return { ok: false, error: err.message }; }
});

function pushRecent(id) {
  user.recent = [id, ...user.recent.filter((x) => x !== id)].slice(0, 30);
  saveUser();
}

// ---------- IPC ----------
const handle = (ch, fn) => ipcMain.handle(ch, async (_e, ...a) => {
  try { return { ok: true, data: await fn(...a) }; } catch (e) { return { ok: false, error: e.message || String(e) }; }
});

handle('auth:restore', async () => {
  const creds = loadCreds();
  if (!creds) return null;
  openAccount(creds);
  try { return { account: await xt.auth(), offline: false }; }
  catch (e) { return { account: xt.accountInfo(), offline: true, error: e.message }; }
});

handle('auth:login', async (input) => {
  let creds = { server: input.server, username: (input.username || '').trim(), password: input.password || '' };
  const fromLink = parseM3uLink(input.server);
  if (fromLink) creds = fromLink;
  if (!creds.username || !creds.password) throw new Error('Enter your username and password.');
  const probe = new Xtream(creds, path.join(DATA, 'cache', 'probe'), () => settings.userAgent);
  await probe.auth();
  creds.server = probe.server;
  storeCreds(creds);
  openAccount(creds);
  return { account: await xt.auth() };
});

handle('auth:logout', async () => {
  mpv.stop();
  try { fs.unlinkSync(ACCOUNT_FILE); } catch {}
  xt = null; user = null; userFile = null;
  return true;
});

handle('data:categories', (kind, force) => xt.categories(kind, force));
handle('data:list', (kind, force) => xt.list(kind, force));
handle('data:vodInfo', (id) => xt.vodInfo(id));
handle('data:seriesInfo', (id) => xt.seriesInfo(id));
handle('data:epg', (id, limit) => xt.shortEpg(id, limit));
handle('data:account', () => xt.auth());

handle('user:get', () => user);
handle('user:toggleFav', (kind, id) => {
  const arr = user.favorites[kind] || (user.favorites[kind] = []);
  const i = arr.indexOf(id);
  if (i >= 0) arr.splice(i, 1); else arr.unshift(id);
  saveUser();
  return arr;
});
handle('user:clearProgress', (key) => { delete user.progress[key]; saveUser(); return true; });
handle('user:markWatched', (key, meta) => {
  user.progress[key] = { ...(user.progress[key] || {}), ...meta, done: true, t: Date.now() };
  saveUser();
  return user.progress[key];
});

handle('settings:get', () => ({ settings, mpvFound: mpv.available() }));
handle('settings:set', (patch) => {
  settings = { ...settings, ...patch };
  writeJson(SETTINGS_FILE, settings);
  if (playerOpen()) closePlayer(); else mpv.stop(); // new options apply on next start
  return settings;
});

// Live: channels = [{id, name, num}], index = channel to start on
handle('play:live', async ({ channels, index }) => {
  const items = channels.map((c) => ({
    key: 'live:' + c.id, liveId: c.id, title: c.name, num: c.num || 0, logo: c.logo || '',
    url: xt.streamUrl('live', c.id, null, settings.liveFormat),
  }));
  pushRecent(channels[index].id);
  await startPlayback({ mode: 'live', items, index });
  return true;
});

handle('play:vod', async (m) => {
  const key = 'vod:' + m.id;
  const p = user.progress[key];
  const start = m.fromStart ? 0 : (p && !p.done ? p.pos : 0);
  const items = [{
    key, title: m.name, url: xt.streamUrl('vod', m.id, m.ext), poster: m.poster || '', sub: m.year || '',
    meta: { kind: 'vod', id: m.id, name: m.name, poster: m.poster || '' },
  }];
  await startPlayback({ mode: 'vod', items, index: 0, start });
  return true;
});

// Series: episodes in watch order, index = episode to start on
handle('play:series', async ({ series, episodes, index, fromStart }) => {
  const items = episodes.map((e) => {
    const key = 'ep:' + e.id;
    const p = user.progress[key];
    const label = `S${e.season} E${e.episode}`;
    return {
      key, title: series.name, sub: `${label}${e.title ? ' · ' + e.title : ''}`, url: xt.streamUrl('series', e.id, e.ext), poster: series.poster || '',
      resume: p && !p.done ? p.pos : 0,
      meta: { kind: 'ep', id: e.id, seriesId: series.id, name: series.name, poster: series.poster || '', label, epTitle: e.title || '' },
    };
  });
  await startPlayback({ mode: 'series', items, index, start: fromStart ? 0 : items[index].resume });
  return true;
});

handle('play:stop', () => { closePlayer(); return true; });
handle('open:external', (url) => { if (/^https?:\/\//.test(url)) shell.openExternal(url); return true; });

// ---------- updates (GitHub Releases) ----------
const REPO_URL = 'https://github.com/BDSuspiciouS/orbyt';
const SPONSOR_URL = 'https://github.com/sponsors/BDSuspiciouS';
let updater = null;
let updateState = { status: 'idle' };
const setUpdate = (patch) => { updateState = { ...updateState, ...patch }; send('update', updateState); };
function initUpdater() {
  if (!app.isPackaged) return;
  try { ({ autoUpdater: updater } = require('electron-updater')); } catch { return; }
  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = true;
  updater.on('checking-for-update', () => setUpdate({ status: 'checking' }));
  updater.on('update-available', (i) => setUpdate({ status: 'downloading', version: i.version, percent: 0 }));
  updater.on('update-not-available', () => setUpdate({ status: 'latest', checkedAt: Date.now() }));
  updater.on('download-progress', (p) => setUpdate({ status: 'downloading', percent: Math.round(p.percent) }));
  updater.on('update-downloaded', (i) => setUpdate({ status: 'ready', version: i.version }));
  updater.on('error', (e) => setUpdate({ status: 'error', error: String(e && e.message || e).split('\n')[0] }));
  const check = () => updater.checkForUpdates().catch(() => {});
  setTimeout(check, 8000);
  setInterval(check, 6 * 3600 * 1000);
}
handle('app:info', () => ({ version: app.getVersion(), repo: REPO_URL, sponsor: SPONSOR_URL, packaged: app.isPackaged, update: updateState }));
handle('update:check', async () => {
  if (!updater) { setUpdate({ status: app.isPackaged ? 'error' : 'dev', error: 'Updates only work in the installed app.' }); return updateState; }
  await updater.checkForUpdates().catch((e) => setUpdate({ status: 'error', error: String(e.message || e).split('\n')[0] }));
  return updateState;
});
handle('update:install', () => { if (updater && updateState.status === 'ready') { mpv.stop(); setImmediate(() => updater.quitAndInstall(false, true)); } return true; });

// ---------- window ----------
function createWindow() {
  win = new BrowserWindow({
    width: 1480, height: 900, minWidth: 1100, minHeight: 680,
    backgroundColor: '#07080c', title: 'Orbyt', show: false,
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#07080c', symbolColor: '#9aa3b5', height: 38 },
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  win.once('ready-to-show', () => win.show());
  for (const ev of ['move', 'resize', 'maximize', 'unmaximize', 'restore', 'enter-full-screen', 'leave-full-screen']) win.on(ev, syncPlayer);
  win.on('closed', () => { win = null; });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

Menu.setApplicationMenu(null);
app.whenReady().then(() => { createWindow(); initUpdater(); });
app.on('window-all-closed', () => { mpv.stop(); app.quit(); });
