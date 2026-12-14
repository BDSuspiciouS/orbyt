const { app, BaseWindow, BrowserWindow, ipcMain, safeStorage, shell, Menu, dialog, Notification } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { Xtream, parseM3uLink } = require('./src/xtream');
const { Mpv } = require('./src/mpv');
const { raiseVideo } = require('./src/win32');
const { Recorder } = require('./src/recorder');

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
const ACCOUNT_FILE = path.join(DATA, 'account.bin');   // single account (before 1.2), migrated
const ACCOUNTS_FILE = path.join(DATA, 'accounts.bin'); // all accounts, encrypted
const SETTINGS_FILE = path.join(DATA, 'settings.json');

const DEFAULT_SETTINGS = {
  liveFormat: 'ts', hwdec: true, quality: 'high', smooth: true, deinterlace: true, fullscreen: false,
  bufferMB: 512, audioLang: 'eng,en', subLang: '', userAgent: '', mpvPath: '',
  pinHash: '', lockAdult: true, cleanNames: true, mergeDupes: true, startLast: false,
};

function readJson(f, fallback) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return fallback; } }
function writeJson(f, data) { const t = f + '.tmp'; fs.writeFileSync(t, JSON.stringify(data)); fs.renameSync(t, f); }

let settings = { ...DEFAULT_SETTINGS, ...readJson(SETTINGS_FILE, {}) };
let xt = null;           // active source (Xtream, M3U playlist or Stalker portal); same interface for all three
let activeId = null;
let user = null;         // per-account data: favorites, progress, recent channels, locked/hidden categories
let userFile = null;
let saveTimer = null;
let win = null;

function saveUser() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { if (userFile) writeJson(userFile, user); }, 400);
}

// ---------- accounts ----------
const SOURCES = { xtream: () => require('./src/xtream').Xtream, m3u: () => require('./src/m3u').M3u, stalker: () => require('./src/stalker').Stalker };
const typeOf = (c) => c.type || 'xtream';
function accountKey(c) {
  const t = typeOf(c);
  const id = t === 'xtream' ? c.server + '|' + c.username : t === 'm3u' ? 'm3u|' + (c.url || c.file) : 'stalker|' + c.portal + '|' + c.mac;
  return crypto.createHash('sha1').update(id).digest('hex').slice(0, 12);
}
function makeSource(creds, cacheKey) {
  const Cls = (SOURCES[typeOf(creds)] || SOURCES.xtream)();
  return new Cls(creds, path.join(DATA, 'cache', cacheKey), () => settings.userAgent);
}
function accountName(c) {
  if (c.name) return c.name;
  const t = typeOf(c);
  try {
    if (t === 'xtream') return `${c.username} @ ${new URL(c.server).hostname}`;
    if (t === 'stalker') return `${new URL(/^https?:/i.test(c.portal) ? c.portal : 'http://' + c.portal).hostname} (${c.mac})`;
    return c.url ? new URL(c.url).hostname : path.basename(c.file || 'Playlist');
  } catch { return 'Account'; }
}

function readEncrypted(f) {
  const buf = fs.readFileSync(f);
  const raw = safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(buf) : buf.toString();
  return JSON.parse(raw);
}
function writeEncrypted(f, data) {
  const raw = JSON.stringify(data);
  fs.writeFileSync(f, safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(raw) : Buffer.from(raw));
}
let store = null; // { active, list: [{ id, type, name, ...creds }] }
function loadStore() {
  if (store) return store;
  try { store = readEncrypted(ACCOUNTS_FILE); } catch { store = null; }
  if (!store || !Array.isArray(store.list)) {
    store = { active: null, list: [] };
    try { // one-time move from the single-account file
      const c = readEncrypted(ACCOUNT_FILE);
      if (c && c.server) { const id = accountKey(c); store.list.push({ id, type: 'xtream', ...c }); store.active = id; saveStore(); }
      fs.unlinkSync(ACCOUNT_FILE);
    } catch {}
  }
  return store;
}
function saveStore() { writeEncrypted(ACCOUNTS_FILE, store); }
const publicAccounts = () => loadStore().list.map((a) => ({ id: a.id, type: typeOf(a), name: accountName(a), active: a.id === store.active }));

function openAccount(acc) {
  activeId = acc.id;
  xt = makeSource(acc, acc.id);
  userFile = path.join(DATA, `user-${acc.id}.json`);
  user = { favorites: { live: [], vod: [], series: [] }, progress: {}, recent: [], locked: { live: [], vod: [], series: [] }, hidden: { live: [], vod: [], series: [] },
    catOrder: { live: [], vod: [], series: [] }, catSetup: false, reminders: [], lists: [], schedule: [], ...readJson(userFile, {}) };
  for (const k of ['locked', 'hidden', 'catOrder']) user[k] = { live: [], vod: [], series: [], ...(user[k] || {}) };
  guideIndex = null;
  scheduleReminders();
  scheduleRecordings();
}
async function connect(acc) {
  openAccount(acc);
  try { return { account: { ...(await xt.auth()), name: accountName(acc) }, offline: false, caps: xt.caps }; }
  catch (e) { return { account: { ...xt.accountInfo(), name: accountName(acc) }, offline: true, error: e.message, caps: xt.caps }; }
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

let mini = false; // mini player: a small window in the corner while you browse the app
function playerBounds() {
  const b = win.getContentBounds();
  if (win.isFullScreen()) return b;
  if (mini) {
    const w = Math.round(Math.max(320, Math.min(460, b.width * 0.32))), h = Math.round(w * 9 / 16);
    return { x: b.x + b.width - w - 22, y: b.y + b.height - h - 22, width: w, height: h };
  }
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
  closeMulti();
  if (playerOpen()) { if (!mini) ctrlWin.focus(); return; }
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
  clearTimeout(sleepTimer); sleepAt = 0;
  mpv.stop();
  for (const w of [ctrlWin, videoWin]) if (w && !w.isDestroyed()) w.destroy();
  ctrlWin = videoWin = null; publicQueue = null; props = {}; mini = false;
  if (win && !win.isDestroyed()) { if (win.isFullScreen()) win.setFullScreen(false); win.focus(); }
}

function wid() {
  const h = videoWin.getNativeWindowHandle();
  return h.length >= 8 ? h.readBigUInt64LE(0).toString() : String(h.readUInt32LE(0));
}

async function startPlayback(queue) {
  publicQueue = {
    mode: queue.mode, index: queue.index,
    items: queue.items.map(({ title, logo, num, liveId, sub, poster, archive, quality, chId }) => ({ title, logo, num, liveId, sub, poster, archive, quality, chId })),
  };
  await openPlayer();
  sendCtrl('pl:queue', publicQueue);
  await mpv.play(queue, wid());
  fixVideoLayer();
  if (settings.fullscreen && !mini && !win.isFullScreen()) win.setFullScreen(true);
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
  snapshot: () => ({ queue: publicQueue, props, fullscreen: win.isFullScreen(), loading: mpv.loading, mini, recording: currentRecording() }),
  mini: (v) => {
    mini = v == null ? !mini : !!v;
    if (mini && win.isFullScreen()) win.setFullScreen(false);
    syncPlayer();
    sendCtrl('pl:mini', mini);
    if (mini) win.focus(); else ctrlWin.focus();
    return mini;
  },
  record: ({ title, end }) => {
    const it = mpv.current(); if (!it || !it.chId) throw new Error('Only live channels can be recorded.');
    const on = recorder.isRecording(it.chId);
    if (on) { recorder.stop(on.id); mpv.osd('Recording stopped. Find it under Recordings.', 3000); return null; }
    return startRecording({ channelId: it.chId, channelName: it.title, title: title || it.title, end }).then((r) => { mpv.osd(`Recording ${r.title}`, 2500); return r; });
  },
  multiview: () => {
    const it = mpv.current(); if (!it || !it.chId) return;
    const spec = { id: it.chId, name: it.title, logo: it.logo, num: it.num, liveId: it.liveId };
    openMulti([spec]);
  },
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
  fullscreen: (v) => { if (mini) { mini = false; sendCtrl('pl:mini', false); } win.setFullScreen(v == null ? !win.isFullScreen() : !!v); },
  close: () => closePlayer(),
  epg: (id) => xt.shortEpg(id, 4),
  reloadLive: () => { const q = mpv.queue; if (q) mpv.go(q.index); },
  aspect: (v) => { mpv.set('video-aspect-override', v === 'fill' ? '-1' : v); mpv.set('panscan', v === 'fill' ? 1 : 0); },
  speed: (v) => mpv.set('speed', Math.max(0.25, Math.min(3, +v || 1))),
  audioDelay: (v) => mpv.set('audio-delay', Math.max(-10, Math.min(10, +v || 0))),
  subDelay: (v) => mpv.set('sub-delay', Math.max(-30, Math.min(30, +v || 0))),
  screenshot: async () => {
    const dir = path.join(app.getPath('pictures'), 'Orbyt');
    fs.mkdirSync(dir, { recursive: true });
    await mpv.set('screenshot-directory', dir);
    await mpv.cmd(['screenshot', 'video']);
    mpv.osd('Screenshot saved to Pictures\\Orbyt', 2500);
  },
  sleep: (min) => {
    clearTimeout(sleepTimer); sleepAt = 0;
    if (min > 0) { sleepAt = Date.now() + min * 60000; sleepTimer = setTimeout(() => { sleepAt = 0; closePlayer(); }, min * 60000); }
    return sleepAt;
  },
  sleepAt: () => sleepAt,
};
let sleepTimer = null, sleepAt = 0;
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
  const st = loadStore();
  const acc = st.list.find((x) => x.id === st.active) || st.list[0];
  if (!acc) return null;
  st.active = acc.id;
  return connect(acc);
});

// input.type: 'xtream' { server, username, password } (server may also be a full M3U/get.php link with credentials),
// 'm3u' { url | file, epgUrl, name }, 'stalker' { portal, mac }
handle('auth:login', async (input) => {
  const type = input.type || 'xtream';
  let creds;
  if (type === 'xtream') {
    creds = { type, server: input.server, username: (input.username || '').trim(), password: input.password || '' };
    const fromLink = parseM3uLink(input.server);
    if (fromLink) creds = { type, ...fromLink };
    if (!creds.username || !creds.password) throw new Error('Enter your username and password.');
  } else if (type === 'm3u') {
    const src = String(input.url || '').trim();
    if (!src && !input.file) throw new Error('Paste a playlist link or choose a file.');
    creds = { type, ...(input.file ? { file: input.file } : { url: /^https?:\/\//i.test(src) ? src : 'http://' + src }), epgUrl: String(input.epgUrl || '').trim() };
  } else if (type === 'stalker') {
    if (!String(input.portal || '').trim() || !String(input.mac || '').trim()) throw new Error('Enter the portal address and MAC address.');
    const { normalizeMac } = require('./src/stalker');
    creds = { type, portal: String(input.portal).trim(), mac: normalizeMac(input.mac) };
  } else throw new Error('Unknown source type.');
  if (input.name && String(input.name).trim()) creds.name = String(input.name).trim();
  const probe = makeSource(creds, 'probe');
  await probe.auth();
  if (type === 'xtream') creds.server = probe.server;
  const id = accountKey(creds);
  const st = loadStore();
  st.list = st.list.filter((x) => x.id !== id);
  st.list.push({ id, ...creds });
  st.active = id;
  saveStore();
  return connect(st.list[st.list.length - 1]);
});

handle('accounts:list', () => publicAccounts());
handle('accounts:switch', async (id) => {
  const st = loadStore();
  const acc = st.list.find((x) => x.id === id);
  if (!acc) throw new Error('That account no longer exists.');
  closePlayer();
  st.active = id; saveStore();
  return connect(acc);
});
handle('accounts:rename', (id, name) => {
  const acc = loadStore().list.find((x) => x.id === id);
  if (acc) { acc.name = String(name || '').trim() || undefined; saveStore(); }
  return publicAccounts();
});
// Removes an account (and its cached lists). Favourites and progress stay, so adding it again brings them back.
handle('accounts:remove', (id) => {
  const st = loadStore();
  st.list = st.list.filter((x) => x.id !== id);
  try { fs.rmSync(path.join(DATA, 'cache', id), { recursive: true, force: true }); } catch {}
  if (st.active === id) { st.active = st.list[0] ? st.list[0].id : null; if (activeId === id) { closePlayer(); xt = null; user = null; userFile = null; activeId = null; } }
  saveStore();
  return publicAccounts();
});
handle('auth:logout', async () => {
  closePlayer();
  const st = loadStore();
  st.list = st.list.filter((x) => x.id !== activeId);
  st.active = st.list[0] ? st.list[0].id : null;
  saveStore();
  xt = null; user = null; userFile = null; activeId = null;
  return publicAccounts();
});
handle('dialog:playlist', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Choose a playlist', properties: ['openFile'], filters: [{ name: 'Playlists', extensions: ['m3u', 'm3u8', 'txt'] }, { name: 'All files', extensions: ['*'] }] });
  return r.canceled ? null : r.filePaths[0];
});

// ---------- parental lock ----------
const pinHash = (pin) => crypto.createHash('sha256').update('orbyt-pin|' + String(pin)).digest('hex');
handle('parental:status', () => ({ hasPin: !!settings.pinHash, lockAdult: settings.lockAdult !== false }));
handle('parental:check', (pin) => !!settings.pinHash && pinHash(pin) === settings.pinHash);
handle('parental:setPin', ({ current, next }) => {
  if (settings.pinHash && pinHash(current) !== settings.pinHash) throw new Error('The current PIN is not correct.');
  if (next && !/^\d{4,8}$/.test(String(next))) throw new Error('Use 4 to 8 digits.');
  settings.pinHash = next ? pinHash(next) : '';
  writeJson(SETTINGS_FILE, settings);
  return { hasPin: !!settings.pinHash };
});
// Category manager: replace the hidden list and the order in one go.
handle('user:setCats', (kind, { hidden, order, setup }) => {
  if (Array.isArray(hidden)) user.hidden[kind] = hidden.map(String);
  if (Array.isArray(order)) user.catOrder[kind] = order.map(String);
  if (setup) user.catSetup = true;
  saveUser();
  return { hidden: user.hidden, catOrder: user.catOrder, catSetup: user.catSetup };
});

// ---------- programme search (whole guide) ----------
let guideIndex = null; // { t, from, to, data: { channelId: [prog] } }
async function wholeGuide() {
  if (guideIndex && Date.now() - guideIndex.t < 20 * 60000) return guideIndex;
  const from = Date.now() - 2 * 864e5, to = Date.now() + 2 * 864e5;
  let data = {};
  if (xt.guideAll) data = await xt.guideAll(from, to);
  else if (xt.epgRange) {
    // Sources without one guide file are asked per channel: favourites and recent first, at most 400.
    const live = await xt.list('live');
    const ids = [...new Set([...user.favorites.live, ...user.recent, ...live.map((c) => c.id)])].slice(0, 400);
    data = await xt.epgRange(ids, from, to);
  }
  guideIndex = { t: Date.now(), from, to, data };
  return guideIndex;
}
const normTxt = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
handle('epg:search', async (q, ids) => {
  const n = normTxt(q).trim(); if (n.length < 2) return [];
  const { data } = await wholeGuide();
  const allow = Array.isArray(ids) ? new Set(ids) : null;
  const now = Date.now(), out = [];
  for (const [id, progs] of Object.entries(data)) {
    if (allow && !allow.has(+id)) continue;
    for (const p of progs) if (p.end > now - 864e5 && normTxt(p.title).includes(n)) out.push({ id: +id, title: p.title, desc: p.desc, start: p.start, end: p.end });
  }
  // what's on now first, then what's coming up, then what already aired
  const rank = (p) => (p.start <= now && p.end > now ? 0 : p.start > now ? 1 : 2);
  out.sort((a, b) => rank(a) - rank(b) || (rank(a) === 2 ? b.start - a.start : a.start - b.start));
  const seen = new Set();
  return out.filter((p) => { const k = p.id + ':' + p.start; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 120);
});

// ---------- reminders ----------
let reminderTimers = [];
function scheduleReminders() {
  reminderTimers.forEach(clearTimeout); reminderTimers = [];
  if (!user) return;
  const now = Date.now();
  const before = user.reminders.length;
  user.reminders = user.reminders.filter((r) => r.end > now);
  if (user.reminders.length !== before) saveUser();
  for (const r of user.reminders) {
    const at = r.start - 60000 - now; // one minute before it starts
    if (at > 2 ** 31 - 1) continue;
    reminderTimers.push(setTimeout(() => fireReminder(r), Math.max(0, at)));
  }
}
function fireReminder(r) {
  if (!user || !user.reminders.some((x) => x.id === r.id)) return;
  const when = r.start > Date.now() ? 'starts in a minute' : 'has started';
  send('reminder', r);
  sendCtrl('pl:osd', { text: `${r.title} ${when} on ${r.channelName}`, ms: 8000 });
  if (Notification.isSupported()) {
    const n = new Notification({ title: r.title, body: `${when[0].toUpperCase() + when.slice(1)} on ${r.channelName}. Click to watch.`, icon: path.join(__dirname, 'build', 'icon.png'), silent: false });
    n.on('click', () => { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } send('reminder:open', r); });
    n.show();
  }
}
handle('reminders:list', () => user.reminders);
handle('reminders:toggle', (r) => {
  const id = r.channelId + ':' + r.start;
  const i = user.reminders.findIndex((x) => x.id === id);
  if (i >= 0) user.reminders.splice(i, 1);
  else user.reminders.push({ id, channelId: r.channelId, channelName: r.channelName, title: r.title, start: r.start, end: r.end });
  user.reminders.sort((a, b) => a.start - b.start);
  saveUser(); scheduleReminders();
  return user.reminders;
});

handle('user:pref', (k, v) => { user.prefs = user.prefs || {}; if (v == null) delete user.prefs[k]; else user.prefs[k] = v; saveUser(); return user.prefs; });
// Display-only settings: saved without restarting the player.
handle('settings:ui', (patch) => {
  const ok = ['cleanNames', 'mergeDupes', 'startLast'];
  for (const k of Object.keys(patch)) if (ok.includes(k)) settings[k] = patch[k];
  writeJson(SETTINGS_FILE, settings);
  return settings;
});
handle('user:catFlag', (kind, catId, flag, on) => {
  if (!['locked', 'hidden'].includes(flag)) throw new Error('bad flag');
  const arr = user[flag][kind] || (user[flag][kind] = []);
  const i = arr.indexOf(String(catId));
  if (on && i < 0) arr.push(String(catId));
  if (!on && i >= 0) arr.splice(i, 1);
  saveUser();
  return user[flag];
});

handle('data:categories', (kind, force) => xt.categories(kind, force));
handle('data:list', (kind, force) => xt.list(kind, force));
handle('data:vodInfo', (id) => xt.vodInfo(id));
handle('data:seriesInfo', (id) => xt.seriesInfo(id));
handle('data:epg', (id, limit) => xt.shortEpg(id, limit));
handle('data:account', async () => ({ ...(await xt.auth()), name: accountName(loadStore().list.find((x) => x.id === activeId) || {}) }));
handle('data:epgRange', (ids, from, to) => (xt.epgRange ? xt.epgRange(ids, from, to) : {}));
handle('data:caps', () => ({ type: xt.type, ...xt.caps }));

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

const hdrs = (type, id) => { try { return (xt.getHeaders && xt.getHeaders(type, id)) || {}; } catch { return {}; } };

// Catch-up: play a programme that already aired, from the provider's archive.
handle('play:catchup', async ({ channel, prog }) => {
  if (!xt.catchupUrl) throw new Error("This source doesn't offer catch-up.");
  const url = await xt.catchupUrl(channel.id, prog.start, (prog.end - prog.start) / 60000);
  if (!url) throw new Error("This channel doesn't offer catch-up.");
  const when = new Date(prog.start).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
  const items = [{ title: prog.title || channel.name, sub: `${channel.name} · ${when}`, url, headers: hdrs('live', channel.id), poster: '', logo: channel.logo || '' }];
  await startPlayback({ mode: 'vod', items, index: 0, start: 0 });
  return true;
});

// Live: channels = [{id, name, num}], index = channel to start on
handle('play:live', async ({ channels, index }) => {
  const items = channels.map((c) => ({
    key: 'live:' + (c.rid || c.id), chId: c.id, liveId: c.epgId || c.id, title: c.name, num: c.num || 0, logo: c.logo || '', archive: !!c.archive, quality: c.quality || '',
    resolve: () => xt.streamUrl('live', c.id, null, settings.liveFormat), headers: hdrs('live', c.id),
    // the same channel in another quality: used when this stream stops working
    fallbacks: (c.alts || []).map((id) => () => xt.streamUrl('live', id, null, settings.liveFormat)),
  }));
  pushRecent(channels[index].rid || channels[index].id);
  await startPlayback({ mode: 'live', items, index });
  return true;
});

handle('play:vod', async (m) => {
  const key = 'vod:' + m.id;
  const p = user.progress[key];
  const start = m.fromStart ? 0 : (p && !p.done ? p.pos : 0);
  const items = [{
    key, title: m.name, resolve: () => xt.streamUrl('vod', m.id, m.ext), headers: hdrs('vod', m.id), poster: m.poster || '', sub: m.year || '',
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
      key, title: series.name, sub: `${label}${e.title ? ' · ' + e.title : ''}`, resolve: () => xt.streamUrl('series', e.id, e.ext), headers: hdrs('series', e.id), poster: series.poster || '',
      resume: p && !p.done ? p.pos : 0,
      meta: { kind: 'ep', id: e.id, seriesId: series.id, name: series.name, poster: series.poster || '', label, epTitle: e.title || '' },
    };
  });
  await startPlayback({ mode: 'series', items, index, start: fromStart ? 0 : items[index].resume });
  return true;
});

handle('play:stop', () => { closePlayer(); closeMulti(); return true; });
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
// ---------- own channel lists ----------
handle('lists:save', (lists) => {
  user.lists = (Array.isArray(lists) ? lists : []).slice(0, 50).map((l) => ({ id: String(l.id), name: String(l.name || 'My list').slice(0, 60), ids: (l.ids || []).map(Number).filter(Boolean).slice(0, 2000) }));
  saveUser();
  return user.lists;
});

// ---------- recordings ----------
const { findMpv } = require('./src/mpv');
const recorder = new Recorder({
  findBin: () => findMpv(settings.mpvPath),
  // the test profile keeps its recordings to itself
  dir: process.env.ORBYT_DATA ? path.join(DATA, 'Recordings') : path.join(app.getPath('videos'), 'Orbyt'),
  indexFile: path.join(DATA, 'recordings.json'),
  logDir: path.join(DATA, 'mpv'),
});
recorder.on('change', () => { send('rec:change'); sendCtrl('pl:rec', currentRecording()); });
recorder.on('done', (r) => {
  if (Notification.isSupported()) {
    const n = new Notification({ title: 'Recording finished', body: `${r.title} (${r.channelName}) is ready to watch.`, icon: path.join(__dirname, 'build', 'icon.png') });
    n.on('click', () => { if (win) { win.show(); win.focus(); } send('rec:open'); });
    n.show();
  }
});
recorder.on('failed', (r) => send('rec:failed', r));
function currentRecording() { const it = mpv.current(); return it && it.chId ? recorder.isRecording(it.chId) : null; }

async function startRecording({ channelId, channelName, title, end }) {
  const url = await xt.streamUrl('live', channelId, null, 'ts');
  if (!url) throw new Error("Can't open this channel to record it.");
  // a couple of minutes extra: programmes often start or end a little late
  return recorder.start({ channelId, channelName, title, end: end ? end + 2 * 60000 : 0 }, url, hdrs('live', channelId), settings.userAgent);
}

let recTimers = [];
function scheduleRecordings() {
  recTimers.forEach(clearTimeout); recTimers = [];
  if (!user) return;
  const now = Date.now();
  const before = user.schedule.length;
  user.schedule = user.schedule.filter((r) => r.end > now);
  if (user.schedule.length !== before) saveUser();
  for (const r of user.schedule) {
    const at = r.start - 60000 - now; // start a minute early
    if (at > 2 ** 31 - 1) continue;
    recTimers.push(setTimeout(() => {
      user.schedule = user.schedule.filter((x) => x.id !== r.id); saveUser();
      startRecording({ channelId: r.channelId, channelName: r.channelName, title: r.title, end: r.end })
        .catch((e) => send('rec:failed', { ...r, error: e.message }))
        .finally(() => send('rec:change'));
    }, Math.max(0, at)));
  }
}
handle('rec:list', () => ({ ...recorder.list(), scheduled: user ? user.schedule : [], dir: recorder.dir }));
handle('rec:now', (o) => startRecording(o));
handle('rec:stop', (id) => { recorder.stop(id); return true; });
handle('rec:schedule', (r) => {
  const id = r.channelId + ':' + r.start;
  const i = user.schedule.findIndex((x) => x.id === id);
  if (i >= 0) user.schedule.splice(i, 1);
  else user.schedule.push({ id, channelId: r.channelId, channelName: r.channelName, title: r.title, start: r.start, end: r.end });
  user.schedule.sort((a, b) => a.start - b.start);
  saveUser(); scheduleRecordings(); send('rec:change');
  return user.schedule;
});
handle('rec:delete', async (id) => {
  const x = recorder.remove(id); if (!x) return false;
  try { await shell.trashItem(x.file); } catch {} // to the Recycle Bin, so it can be brought back
  return true;
});
handle('rec:play', async (id) => {
  const x = recorder.list().done.find((r) => r.id === id);
  if (!x) throw new Error('This recording is no longer there.');
  const when = new Date(x.start).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const key = 'rec:' + x.id, p = user.progress[key];
  await startPlayback({ mode: 'vod', index: 0, start: p && !p.done ? p.pos : 0,
    items: [{ key, title: x.title, sub: `${x.channelName} · recorded ${when}`, url: x.file, poster: '', meta: { kind: 'rec', id: x.id, name: x.title } }] });
  return true;
});
handle('rec:folder', () => { fs.mkdirSync(recorder.dir, { recursive: true }); shell.openPath(recorder.dir); return true; });

// ---------- multiview: up to four channels at once ----------
// A black box window over the app holds one small native window per channel, each with its own mpv,
// and a transparent page on top with the labels and buttons.
let mv = null; // { box, ctrl, slots: [{ ch, win, mpv } | null], layout, audio }
const mvOpen = () => !!(mv && mv.box && !mv.box.isDestroyed());
const mvSend = (ch, d) => { if (mvOpen() && mv.ctrl && !mv.ctrl.isDestroyed()) mv.ctrl.webContents.send(ch, d); };
function mvRects() {
  const b = playerBounds(), top = 0, gap = 3;
  const W = b.width, H = b.height - top;
  const n = mv.layout;
  const cells = n === 2
    ? [[0, 0, 0.5, 1], [0.5, 0, 0.5, 1]]
    : [[0, 0, 0.5, 0.5], [0.5, 0, 0.5, 0.5], [0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]];
  return cells.map(([x, y, w, h]) => {
    const rx = Math.round(x * W) + (x ? gap : 0), ry = top + Math.round(y * H) + (y ? gap : 0);
    return { x: rx, y: ry, width: Math.round(w * W) - (x ? gap : 0), height: Math.round(h * H) - (y ? gap : 0) };
  });
}
function syncMulti() {
  if (!mvOpen()) return;
  const b = playerBounds();
  mv.box.setBounds(b);
  if (mv.ctrl && !mv.ctrl.isDestroyed()) mv.ctrl.setBounds(b);
  const rects = mvRects();
  mv.slots.forEach((s, i) => { if (s && s.win && !s.win.isDestroyed()) { const r = rects[i]; s.win.setBounds({ x: b.x + r.x, y: b.y + r.y, width: r.width, height: r.height }); } });
  mvSend('mv:layout', mvState());
}
function mvState() {
  return { layout: mv.layout, audio: mv.audio, rects: mvRects(), fullscreen: win.isFullScreen(),
    slots: mv.slots.slice(0, mv.layout).map((s) => (s ? { ch: s.ch, loading: s.loading, error: s.error } : null)) };
}
async function openMulti(specs) {
  if (playerOpen()) closePlayer();
  if (!mvOpen()) {
    const b = playerBounds();
    const common = { ...b, frame: false, show: false, resizable: false, movable: false, minimizable: false, maximizable: false,
      fullscreenable: false, skipTaskbar: true, hasShadow: false, roundedCorners: false, thickFrame: false };
    mv = { slots: [null, null, null, null], layout: 4, audio: 0 };
    mv.box = new BaseWindow({ ...common, parent: win, backgroundColor: '#05060a', focusable: false });
    mv.ctrl = new BrowserWindow({ ...common, parent: mv.box, transparent: true, backgroundColor: '#00000000',
      webPreferences: { preload: path.join(__dirname, 'mv-preload.js'), contextIsolation: true, sandbox: true } });
    mv.ctrl.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    mv.ctrl.webContents.on('will-navigate', (e) => e.preventDefault());
    const ready = new Promise((r) => mv.ctrl.webContents.once('did-finish-load', r));
    mv.ctrl.loadFile(path.join(__dirname, 'renderer', 'multiview.html'));
    await ready;
    mv.box.showInactive();
    mv.ctrl.show(); mv.ctrl.focus();
    send('player:state', { playing: true, mode: 'multi', title: 'Multiview', key: 'multi' });
  }
  for (const spec of specs) {
    const free = mv.slots.findIndex((s, i) => i < mv.layout && !s);
    if (free < 0) break;
    await mvSet(free, spec);
  }
  mvSend('mv:layout', mvState());
}
function mvItem(c) {
  return { key: 'live:' + c.id, chId: c.id, liveId: c.liveId || c.id, title: c.name, num: c.num || 0, logo: c.logo || '',
    resolve: () => xt.streamUrl('live', c.id, null, settings.liveFormat), headers: hdrs('live', c.id),
    fallbacks: (c.alts || []).map((id) => () => xt.streamUrl('live', id, null, settings.liveFormat)) };
}
async function mvSet(i, spec) {
  if (!mvOpen()) return;
  let s = mv.slots[i];
  if (!s) {
    const b = playerBounds(), r = mvRects()[i];
    const w = new BaseWindow({ x: b.x + r.x, y: b.y + r.y, width: r.width, height: r.height, parent: mv.box, frame: false, show: false, focusable: false,
      resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, hasShadow: false,
      roundedCorners: false, thickFrame: false, backgroundColor: '#000000' });
    const player = new Mpv(() => ({ ...settings, lite: true, fullscreen: false }), path.join(DATA, 'mpv-tile' + i));
    s = mv.slots[i] = { win: w, mpv: player, ch: null, loading: true, error: false };
    const fix = () => { let n = 0; const t = setInterval(() => { if (w.isDestroyed() || ++n > 30) return clearInterval(t); try { raiseVideo(winId(w)); } catch {} }, 100); };
    player.on('loaded', () => { s.loading = false; s.error = false; fix(); if (mv && mv.ctrl && !mv.ctrl.isDestroyed()) mv.ctrl.moveTop(); mvSend('mv:layout', mvState()); });
    player.on('error', () => { s.loading = false; s.error = true; mvSend('mv:layout', mvState()); });
    player.on('osd', (o) => mvSend('mv:osd', { slot: i, text: o.text }));
    w.showInactive();
    mv.ctrl.moveTop();
  }
  s.ch = spec; s.loading = true; s.error = false;
  mvSend('mv:layout', mvState());
  await s.mpv.play({ mode: 'live', items: [mvItem(spec)], index: 0 }, winId(s.win));
  await s.mpv.set('mute', i !== mv.audio);
  mv.ctrl.moveTop();
}
function mvRemove(i) {
  const s = mv && mv.slots[i]; if (!s) return;
  s.mpv.stop();
  if (!s.win.isDestroyed()) s.win.destroy();
  mv.slots[i] = null;
  if (mv.audio === i) { const next = mv.slots.findIndex(Boolean); mv.audio = next < 0 ? 0 : next; mvAudio(mv.audio); }
}
function mvAudio(i) {
  mv.audio = i;
  mv.slots.forEach((s, j) => { if (s) s.mpv.set('mute', j !== i).catch(() => {}); });
}
function closeMulti() {
  if (!mv) return;
  for (let i = 0; i < 4; i++) mvRemove(i);
  for (const w of [mv.ctrl, mv.box]) if (w && !w.isDestroyed()) w.destroy();
  mv = null;
  send('player:state', { playing: false });
  if (win && !win.isDestroyed()) win.focus();
}
function winId(w) { const h = w.getNativeWindowHandle(); return h.length >= 8 ? h.readBigUInt64LE(0).toString() : String(h.readUInt32LE(0)); }

handle('play:multi', (specs) => openMulti(specs || []));
const mvHandlers = {
  snapshot: () => mvState(),
  channels: async () => {
    const [cats, list] = await Promise.all([xt.categories('live'), xt.list('live')]);
    // hidden and PIN-locked categories stay out of the picker
    const ADULT = /\b(adult|adults|xxx|18\+|\+18|porn|erotic|for adults)\b/i;
    const hidden = new Set([...user.hidden.live, ...user.locked.live].map(String));
    if (settings.pinHash && settings.lockAdult) for (const c of cats) if (ADULT.test(c.name)) hidden.add(String(c.id));
    return { cats: cats.filter((c) => !hidden.has(String(c.id))), list: list.filter((c) => !hidden.has(String(c.cat))).map((c) => ({ id: c.id, name: c.name, logo: c.logo, num: c.num, cat: c.cat, epg: c.epg })) };
  },
  set: ({ slot, ch }) => mvSet(slot, ch),
  remove: (slot) => { mvRemove(slot); mvSend('mv:layout', mvState()); },
  audio: (slot) => { mvAudio(slot); mvSend('mv:layout', mvState()); },
  layout: (n) => {
    mv.layout = n === 2 ? 2 : 4;
    if (mv.layout === 2) for (const i of [2, 3]) mvRemove(i);
    if (mv.audio >= mv.layout) mvAudio(0);
    syncMulti();
  },
  fullscreen: () => { win.setFullScreen(!win.isFullScreen()); },
  close: () => closeMulti(),
  // watch one tile on its own, with all the normal player controls
  single: async (slot) => {
    const s = mv.slots[slot]; if (!s) return;
    const c = s.ch;
    closeMulti();
    pushRecent(c.id);
    await startPlayback({ mode: 'live', index: 0, items: [mvItem(c)] });
  },
  epg: (id) => xt.shortEpg(id, 2),
  volume: (v) => { mv.slots.forEach((s) => { if (s) s.mpv.set('volume', Math.max(0, Math.min(150, v))).catch(() => {}); }); },
};
ipcMain.handle('mv', async (e, type, arg) => {
  if (!mvOpen() || !mv.ctrl || e.sender !== mv.ctrl.webContents) return { ok: false, error: 'no multiview' };
  try { return { ok: true, data: await mvHandlers[type](arg) }; } catch (err) { return { ok: false, error: err.message }; }
});

function createWindow() {
  win = new BrowserWindow({
    width: 1480, height: 900, minWidth: 1100, minHeight: 680,
    backgroundColor: '#07080c', title: 'Orbyt', show: false,
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#07080c', symbolColor: '#9aa3b5', height: 38 },
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  win.once('ready-to-show', () => win.show());
  for (const ev of ['move', 'resize', 'maximize', 'unmaximize', 'restore', 'enter-full-screen', 'leave-full-screen']) win.on(ev, () => { syncPlayer(); syncMulti(); });
  // Closing Orbyt stops recordings, so ask first.
  win.on('close', (e) => {
    if (!recorder.active.size) return;
    const n = recorder.active.size;
    const r = dialog.showMessageBoxSync(win, { type: 'question', buttons: ['Keep recording', 'Stop and quit'], defaultId: 0, cancelId: 0, title: 'Orbyt',
      message: `Orbyt is recording ${n === 1 ? 'a programme' : n + ' programmes'}.`, detail: 'Closing Orbyt stops the recording. What has been recorded so far is kept.' });
    if (r === 0) e.preventDefault(); else recorder.stopAll();
  });
  win.on('closed', () => { win = null; });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

Menu.setApplicationMenu(null);
app.whenReady().then(() => { createWindow(); initUpdater(); });
app.on('window-all-closed', () => { mpv.stop(); closeMulti(); recorder.stopAll(); app.quit(); });
