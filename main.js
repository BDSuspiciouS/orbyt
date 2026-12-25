const { app, BaseWindow, BrowserWindow, ipcMain, safeStorage, shell, Menu, dialog, Notification, protocol, net, nativeImage, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { Xtream, parseM3uLink } = require('./src/xtream');
const { Mpv } = require('./src/mpv');
const { raiseVideo, setCorners, captureWindow, windowRect, setTopmost, isTopmost, toTop, isAbove, windowInfo, rawPos, rawShow, zOrder } = require('./src/win32');
const { Recorder } = require('./src/recorder');
const { wrapGuide, unwrapGuide } = require('./src/guidex');
const { guideOk, guideFile, localOk } = require('./src/safe');

app.setName('Orbyt');
// The same id as the installer's shortcut, so Windows groups the taskbar button, jump list and notifications under Orbyt.
app.setAppUserModelId('app.orbyt.player');
// Artwork can be read through orbyt-img:// so the window may look at its colours (see the image handler below).
protocol.registerSchemesAsPrivileged([{ scheme: 'orbyt-img', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }]);
// Testing without disturbing whoever is at the PC: the windows open off screen, never take focus, and stay silent.
const QUIET = !!process.env.ORBYT_QUIET;
if (QUIET) {
  for (const C of [BaseWindow, BrowserWindow]) {
    C.prototype.focus = function () {};
    C.prototype.show = function () { this.showInactive(); };
    // Full screen would land on a real monitor, so while testing it is only remembered.
    C.prototype.setFullScreen = function (v) { v = !!v; if (v === !!this.fakeFull) return; this.fakeFull = v; this.emit(v ? 'enter-full-screen' : 'leave-full-screen'); };
    C.prototype.isFullScreen = function () { return !!this.fakeFull; };
  }
  // Nothing may pop up on the desktop: no notifications, no file or question windows, no browser, no folder.
  Notification.prototype.show = function () {};
  shell.openExternal = async () => {};
  shell.openPath = async () => '';
  dialog.showMessageBoxSync = () => 1;
  dialog.showOpenDialog = async () => ({ canceled: true, filePaths: [] });
  dialog.showSaveDialog = async () => ({ canceled: true });
}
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
  tvMode: false, remote: false, remoteKey: '', autoRefresh: 12, tmdbKey: '', osKey: '',
  autoStart: false, keepInTray: false, lang: 'en',
};

function readJson(f, fallback) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return fallback; } }
function writeJson(f, data) { const t = f + '.tmp'; fs.writeFileSync(t, JSON.stringify(data)); fs.renameSync(t, f); }

let settings = { ...DEFAULT_SETTINGS, ...readJson(SETTINGS_FILE, {}) };
// What the window gets to see of the settings: everything but the secrets it has no use for.
const pageSettings = () => { const { pinHash, remoteKey, ...rest } = settings; return rest; };
// Settings the window may change through settings:set, each with the values it may take. Everything else has a
// handler of its own (the PIN, TV mode, the phone remote, start-up, the language), so a page that was tricked into
// sending something odd cannot switch off the lock or point Orbyt at another program.
const PLAY_SETTINGS = {
  fullscreen: 'bool', smooth: 'bool', deinterlace: 'bool', hwdec: 'bool', lockAdult: 'bool',
  quality: ['high', 'normal'], liveFormat: ['ts', 'm3u8'], bufferMB: [256, 512, 1024],
  audioLang: 'text', subLang: 'text', userAgent: 'text', mpvPath: 'text',
};
function playValue(rule, v) {
  if (rule === 'bool') return typeof v === 'boolean' ? v : undefined;
  if (rule === 'text') return typeof v === 'string' && !/[\u0000-\u001f]/.test(v) ? v.trim().slice(0, 500) : undefined;
  return rule.includes(v) ? v : undefined;
}
// Another video player than the one Orbyt brings: its full path on a drive of this PC, and it has to be mpv.
const mpvPathOk = (file) => localOk(file) && /[\\/]mpv\.(exe|com)$/i.test(file.trim());
// Small choices as they may be stored: plain values under tidy names.
function cleanPrefs(o) {
  const out = {};
  for (const [k, v] of Object.entries(o && typeof o === 'object' && !Array.isArray(o) ? o : {})) {
    if (!/^[a-z][\w.-]{0,47}$/i.test(k)) continue;
    if (typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.length <= 300)) out[k] = v;
    if (Object.keys(out).length >= 300) break;
  }
  return out;
}
// Settings taken from a backup file: only the ones Orbyt knows, each of the kind it expects. Never where the player
// program is, never the phone remote or starting with Windows (a file may not open a door on the network or change
// what Windows starts), and never the PIN or "lock adult categories": those have their own rule in backup:apply.
function cleanSettings(o) {
  const out = {};
  if (!o || typeof o !== 'object' || Array.isArray(o)) return out;
  for (const [k, rule] of Object.entries(PLAY_SETTINGS)) {
    if (k === 'mpvPath' || k === 'lockAdult' || !(k in o)) continue;
    const v = playValue(rule, o[k]);
    if (v !== undefined) out[k] = v;
  }
  for (const k of ['cleanNames', 'mergeDupes', 'startLast', 'tvMode', 'keepInTray']) if (typeof o[k] === 'boolean') out[k] = o[k];
  if (typeof o.autoRefresh === 'number' && o.autoRefresh >= 0 && o.autoRefresh <= 168) out.autoRefresh = o.autoRefresh;
  if (typeof o.volume === 'number' && Number.isFinite(o.volume)) out.volume = Math.max(0, Math.min(130, Math.round(o.volume)));
  for (const k of ['tmdbKey', 'osKey']) if (typeof o[k] === 'string') out[k] = o[k].trim().slice(0, 400);
  if (o.lang === 'nl' || o.lang === 'en') out.lang = o.lang;
  if (o.ui && typeof o.ui === 'object') out.ui = cleanPrefs(o.ui);
  return out;
}
let xt = null;           // active source (Xtream, M3U playlist or Stalker portal); same interface for all three
let activeId = null;
let user = null;         // per-account data: favorites, progress, recent channels, locked/hidden categories
let userFile = null;
let saveTimer = null;
let win = null;

// Changes are written a moment later, so a burst of them is one write. Anything that reads the file again,
// reloads the window, changes account or quits calls flushUser() first, or the last change would be lost.
function saveUser() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushUser, 400);
}
function flushUser() {
  if (!saveTimer) return;
  clearTimeout(saveTimer); saveTimer = null;
  if (userFile && user) writeJson(userFile, user);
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

// A name for an account that gives nothing away: the plain one holds the user name, or the MAC address a portal
// takes as its password.
function shyName(c) {
  // A name somebody gave stays, unless the login is written in it (the name Orbyt shows by itself is "user @ server",
  // and it becomes the given name when somebody renames without changing it).
  const secret = [c.username, c.password, c.mac].map((v) => String(v || '').toLowerCase()).filter((v) => v.length >= 3);
  if (c.name && !secret.some((v) => String(c.name).toLowerCase().includes(v))) return c.name;
  try {
    const t = typeOf(c);
    if (t === 'xtream') return new URL(c.server).hostname;
    if (t === 'stalker') return new URL(/^https?:/i.test(c.portal) ? c.portal : 'http://' + c.portal).hostname;
    return c.url ? new URL(c.url).hostname : path.basename(c.file || 'Playlist');
  } catch { return 'Account'; }
}
const sText = (v, max = 500) => (typeof v === 'string' && !/[\u0000-\u001f]/.test(v) ? v.trim().slice(0, max) : '');
const httpUrl = (v) => { const u = sText(v, 2000); return /^https?:\/\/\S+$/i.test(u) ? u : ''; };
// An account taken from a backup file: only the fields Orbyt knows, each of the kind it expects, and an id worked out
// here. Never the id in the file: it becomes part of file names, and a made-up one ("..\..") would let "Remove
// account" delete folders that are not Orbyt's.
function cleanAccount(a) {
  if (!a || typeof a !== 'object' || Array.isArray(a)) return null;
  const type = a.type === undefined ? 'xtream' : a.type;
  let c = null;
  if (type === 'xtream') {
    const server = httpUrl(a.server), username = sText(a.username), password = typeof a.password === 'string' ? a.password.slice(0, 500) : '';
    if (server && username && password) c = { type, server, username, password };
  } else if (type === 'm3u') {
    const url = httpUrl(a.url), file = localOk(a.file) ? a.file.trim() : '';
    if (url) c = { type, url }; else if (file) c = { type, file };
    if (c) { const g = sText(a.epgUrl, 2000); c.epgUrl = g && guideOk(g, true) ? g : ''; }
  } else if (type === 'stalker') {
    const portal = sText(a.portal, 2000), mac = sText(a.mac, 40);
    if (portal && !/[\s\\]/.test(portal) && /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(mac)) c = { type, portal, mac };
  }
  if (!c) return null;
  const name = sText(a.name, 80);
  if (name) c.name = name;
  const guide = sText(a.guideUrl, 2000);
  if (guide && guideOk(guide, true)) c.guideUrl = guide;
  return { id: accountKey(c), ...c };
}

function readEncrypted(f) {
  const buf = fs.readFileSync(f);
  const raw = safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(buf) : buf.toString();
  return JSON.parse(raw);
}
// Written beside the file and swapped in, and the file it replaces is kept as .bak: a crash or a power cut in the
// middle of a write must never cost the saved accounts.
function writeEncrypted(f, data) {
  const raw = JSON.stringify(data);
  const tmp = f + '.tmp';
  fs.writeFileSync(tmp, safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(raw) : Buffer.from(raw));
  try { if (fs.existsSync(f)) fs.copyFileSync(f, f + '.bak'); } catch {}
  fs.renameSync(tmp, f);
}
const ID_RE = /^[a-f0-9]{12}$/; // what accountKey() makes; ids become parts of file names, so nothing else may pass
let store = null; // { active, list: [{ id, type, name, ...creds }] }
let storeTrouble = false; // the accounts file was there but could not be read, and no earlier copy could either
function loadStore() {
  if (store) return store;
  const usable = (x) => !!x && typeof x === 'object' && Array.isArray(x.list);
  try { store = readEncrypted(ACCOUNTS_FILE); } catch { store = null; }
  if (!usable(store) && fs.existsSync(ACCOUNTS_FILE)) {
    // Unreadable: cut off while it was written, or Windows could not decrypt it. Never start empty over it: set it
    // aside, and go on with the copy from before the last change when that one is whole.
    try { fs.copyFileSync(ACCOUNTS_FILE, ACCOUNTS_FILE + '.unreadable'); } catch {}
    try { store = readEncrypted(ACCOUNTS_FILE + '.bak'); } catch { store = null; }
    if (usable(store)) { try { fs.copyFileSync(ACCOUNTS_FILE + '.bak', ACCOUNTS_FILE); } catch {} }
    else { storeTrouble = true; try { fs.unlinkSync(ACCOUNTS_FILE); } catch {} }
  }
  if (!usable(store)) {
    store = { active: null, list: [] };
    try { // one-time move from the single-account file
      const c = readEncrypted(ACCOUNT_FILE);
      if (c && c.server) { const id = accountKey(c); store.list.push({ id, type: 'xtream', ...c }); store.active = id; saveStore(); }
      fs.unlinkSync(ACCOUNT_FILE);
    } catch {}
  }
  // ids are used in file names: every one has to be what accountKey() makes
  store.list = store.list.filter((a) => a && typeof a === 'object');
  for (const a of store.list) if (!ID_RE.test(String(a.id))) a.id = accountKey(a);
  return store;
}
function saveStore() { writeEncrypted(ACCOUNTS_FILE, store); }
const publicAccounts = () => loadStore().list.map((a) => ({ id: a.id, type: typeOf(a), name: accountName(a), active: a.id === store.active }));

const plainObject = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
function openAccount(acc) {
  if (!ID_RE.test(String(acc.id))) throw new Error('Orbyt does not know this account.');
  flushUser();
  activeId = acc.id;
  xt = makeSource(acc, acc.id);
  if (acc.guideUrl) wrapGuide(xt, acc.guideUrl, path.join(DATA, 'cache', acc.id, 'myguide.json'), () => settings.userAgent);
  userFile = path.join(DATA, `user-${acc.id}.json`);
  user = { favorites: { live: [], vod: [], series: [] }, progress: {}, recent: [], locked: { live: [], vod: [], series: [] }, hidden: { live: [], vod: [], series: [] },
    catOrder: { live: [], vod: [], series: [] }, catSetup: false, reminders: [], lists: [], schedule: [], ...plainObject(readJson(userFile, {})) };
  // The file can come out of a backup or an older version and hold anything: here every list becomes a list and
  // every table a table, so the rest of Orbyt can count on that.
  for (const k of ['recent', 'reminders', 'lists', 'schedule']) if (!Array.isArray(user[k])) user[k] = [];
  user.progress = plainObject(user.progress);
  for (const k of ['favorites', 'locked', 'hidden', 'catOrder']) {
    user[k] = { live: [], vod: [], series: [], ...plainObject(user[k]) };
    for (const kind of ['live', 'vod', 'series']) if (!Array.isArray(user[k][kind])) user[k][kind] = [];
  }
  guideIndex = null;
  scheduleReminders();
  scheduleRecordings();
  for (const fn of accountFns) { try { fn(user, acc.id); } catch {} }
}
async function connect(acc, quick) {
  openAccount(acc);
  // A playlist is its own sign-in. With one saved on this PC nobody waits for the download when Orbyt starts: the
  // window shows the saved one and asks for a fresh one behind it (renderer/features/refresh.js).
  if (quick && typeof xt.loadSaved === 'function') await xt.loadSaved();
  try { return { account: { ...(await xt.auth()), name: accountName(acc) }, offline: false, caps: xt.caps }; }
  catch (e) { return { account: { ...xt.accountInfo(), name: accountName(acc) }, offline: true, error: e.message, caps: xt.caps }; }
}

// ---------- notifications ----------
// One place raises Windows notifications, so a feature can dress them up: featureCtx.setNotifier(fn) gets every
// { kind, title, body, data, click } first and returns false to leave it to the plain one below.
let notifier = null;
function showWindow(view) {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show(); win.focus();
  if (view) send('nav:go', view);
}
const quietNotes = []; // in a test nothing is shown outside Orbyt's windows: what would have been shown is kept here
function notify(o) {
  if (notifier) { try { if (notifier(o) !== false) return; } catch {} }
  if (QUIET) { quietNotes.push({ kind: o.kind || '', title: String(o.title || ''), body: String(o.body || '') }); if (quietNotes.length > 30) quietNotes.shift(); return; }
  if (!Notification.isSupported()) return;
  const n = new Notification({ title: o.title, body: o.body || '', icon: path.join(__dirname, 'build', 'icon.png'), silent: !!o.silent });
  if (o.click) n.on('click', o.click);
  n.show();
}

// ---------- player ----------
const mpv = new Mpv(() => settings, path.join(DATA, 'mpv'));
const send = (ch, data) => { if (win && !win.isDestroyed()) win.webContents.send(ch, data); };
const sendCtrl = (ch, data) => { if (ctrlWin && !ctrlWin.isDestroyed()) ctrlWin.webContents.send(ch, data); };

// The player lives inside the Orbyt window: videoWin (mpv draws into it) lies over the app, and ctrlWin
// (transparent) carries Orbyt's own controls on top of the video. It is one player in a few shapes:
//   full   covers the app below the title bar
//   stage  docked in the place the current screen offers (see renderer/core/stage.js)
//   mini   small, in the corner, on screens without a place
//   float  a window of its own above other programs, where the user put it; Orbyt may be minimised
// Going from one shape to another, the picture glides there; the stream never stops.
let videoWin = null, ctrlWin = null, publicQueue = null, props = {}, lastTimeSent = 0;
const TITLE_H = 48;
const playerOpen = () => !!(videoWin && !videoWin.isDestroyed());

let shape = 'full';
let slot = null;     // the place the current screen offers: { x, y, width, height } inside the window, or null
let veiled = false;  // hidden for a moment because something in the app lies over the picture, or the page scrolls
let moving = null;   // the timer of a glide that is under way
let lastStill = null, cornersOk = false;
let floatBack = null; // the shape to return to when Orbyt comes back from the taskbar
let floatGrab = null; // the floating picture is being moved or sized by hand
// What plays, for the page; kept so a page that loads again can hear it too.
let lastPlaying = null;
function tellPlaying(s) { lastPlaying = s && s.playing ? s : null; send('player:state', s); }
// The look the user chose (theme, true black, quiet effects), for the controls over the video.
const lookNow = () => { const u = (settings && settings.ui) || {}; return { theme: u['look.theme'] || 'aurora', black: !!u['look.black'], lite: !!u['look.lite'] }; };
// Only live TV docks inside a screen; a film or a recording that you shrink goes to the corner.
const liveNow = () => !!publicQueue && publicQueue.mode === 'live';
const dockShape = () => (slot && liveNow() ? 'stage' : 'mini');

// Floating: the screen the picture was left on (or the one Orbyt is on), and the spot there.
function floatArea(near) {
  const nb = win.isMinimized() ? win.getNormalBounds() : win.getBounds();
  // test windows live off screen, and so does their floating picture
  if (QUIET) return { x: nb.x - 300, y: nb.y - 200, width: nb.width + 600, height: nb.height + 400 };
  return screen.getDisplayMatching(near || nb).workArea;
}
function fitFloat(b, snap) {
  const a = floatArea(b), m = 24;
  const w = Math.round(Math.max(280, Math.min(a.width * 0.8, b.width))), h = Math.round(w * 9 / 16);
  let x = Math.max(a.x, Math.min(a.x + a.width - w, Math.round(b.x))), y = Math.max(a.y, Math.min(a.y + a.height - h, Math.round(b.y)));
  if (snap) {   // let go near an edge: it settles at a neat distance from it
    if (x - a.x < 56) x = a.x + m; else if (a.x + a.width - (x + w) < 56) x = a.x + a.width - w - m;
    if (y - a.y < 56) y = a.y + m; else if (a.y + a.height - (y + h) < 56) y = a.y + a.height - h - m;
  }
  return { x, y, width: w, height: h };
}
function floatBounds() {
  const u = settings.ui || {}, w = +u['float.w'] || 480, h = Math.round(w * 9 / 16);
  if (Number.isFinite(u['float.x']) && Number.isFinite(u['float.y'])) return fitFloat({ x: u['float.x'], y: u['float.y'], width: w, height: h });
  const a = floatArea();
  return fitFloat({ x: a.x + a.width - w - 24, y: a.y + a.height - h - 24, width: w, height: h });
}
// Floating, the picture is a window of its own: it stays when Orbyt is minimised and lies above everything else.
let floatErr = '';
function floatLayer(on) {
  floatErr = '';
  const step = (name, fn) => { try { fn(); } catch (e) { floatErr += name + ': ' + e.message + '; '; } };
  if (on) {
    step('parent', () => videoWin.setParentWindow(null));
    step('show', () => { videoWin.showInactive(); ctrlWin.showInactive(); });
    liftFloat();
  } else {
    step('ctrlTop', () => ctrlWin.setAlwaysOnTop(false));
    step('top', () => videoWin.setAlwaysOnTop(false));
    step('native', () => { if (isTopmost(wid())) setTopmost(wid(), false); });
    step('parent', () => videoWin.setParentWindow(win));
  }
  guardFloat();
}
// Above every other program. Windows only lifts a window when nothing that belongs to it is up there already, and to
// the video window belong our controls and a helper for typing that Windows adds by itself. That helper can end up
// on top alone, and then the video stays down whatever we ask. The way out: take the controls up and down once, which
// brings the whole family down, and then lift the video, which takes the family along.
// 'screen-saver' and not 'floating': the latter is tucked in behind the taskbar and then drops out of the top layer.
function liftFloat() {
  try {
    const up = () => { videoWin.setAlwaysOnTop(true, 'screen-saver'); if (isTopmost(wid()) === false) setTopmost(wid(), true); return isTopmost(wid()) !== false; };
    if (isTopmost(wid()) !== true) {
      if (ctrlWin.isAlwaysOnTop()) ctrlWin.setAlwaysOnTop(false);
      if (!up()) { floatKicks++; ctrlWin.setAlwaysOnTop(true, 'screen-saver'); ctrlWin.setAlwaysOnTop(false); up(); }
    }
    if (isTopmost(wid()) !== false && !ctrlWin.isAlwaysOnTop()) ctrlWin.setAlwaysOnTop(true, 'screen-saver');
    ctrlOnTop();
  } catch (e) { floatErr += 'lift: ' + e.message + '; '; }
}
// The controls are drawn over the picture they belong to. Windows keeps it that way by itself, except now and then
// after the two have changed layer.
function ctrlHwnd() { return hwndOf(ctrlWin); }
function ctrlOnTop() {
  try { if (playerOpen() && isAbove(ctrlHwnd(), wid()) === false) toTop(ctrlHwnd()); } catch {}
}
// Another program can push the picture down later. So while it floats we look once a second and put it back on top.
let floatGuard = null, floatKicks = 0;
function guardFloat() {
  clearInterval(floatGuard); floatGuard = null;
  if (!playerOpen() || shape !== 'float') return;
  floatGuard = setInterval(() => {
    if (!playerOpen() || shape !== 'float') { clearInterval(floatGuard); floatGuard = null; return; }
    if (isTopmost(wid()) === false) liftFloat(); else ctrlOnTop();
  }, 1000);
}
// Orbyt itself comes back to the front (from the taskbar if need be).
function backToApp() {
  floatBack = null;
  if (!win || win.isDestroyed()) return;
  if (QUIET) { win.showInactive(); return; }   // a test window never takes the keyboard
  if (win.isMinimized()) win.restore();
  if (!win.isVisible()) win.show();
  win.focus();
}

function playerBounds(sh = shape) {
  if (sh === 'float') return floatBounds();
  const b = win.getContentBounds();
  if (sh === 'stage' && slot) return { x: b.x + slot.x, y: b.y + slot.y, width: slot.width, height: slot.height };
  if (sh !== 'full') {
    const w = Math.round(Math.max(320, Math.min(460, b.width * 0.32))), h = Math.round(w * 9 / 16);
    return { x: b.x + b.width - w - 22, y: b.y + b.height - h - 22, width: w, height: h };
  }
  if (win.isFullScreen()) return b;
  return { x: b.x, y: b.y + TITLE_H, width: b.width, height: Math.max(100, b.height - TITLE_H) };
}
function placePlayer(b) {
  videoWin.setBounds(b);
  if (ctrlWin && !ctrlWin.isDestroyed()) ctrlWin.setBounds(b);
}
function syncPlayer() {
  if (!playerOpen() || moving || shape === 'float') return;
  placePlayer(playerBounds());
  fixVideoLayer();
}
// Tells both windows what shape the player has. The page also learns where the picture is, so it can keep clear of it.
function announceShape() {
  const open = playerOpen();
  sendCtrl('pl:shape', shape);
  let rect = null;
  if (open && shape !== 'float' && win && !win.isDestroyed()) {
    const b = win.getContentBounds(), p = playerBounds(), z = win.webContents.getZoomFactor() || 1;
    rect = { x: (p.x - b.x) / z, y: (p.y - b.y) / z, width: p.width / z, height: p.height / z };
  }
  send('x:stage.shape', { shape: open ? shape : null, rect, veiled });
}
// Small shapes look like part of the page: rounded, and a click on them never takes the keyboard away from the app.
function dressPlayer() {
  const small = shape !== 'full';
  // in the corner the picture floats over anything, so it gets a fine light edge; in a screen the screen frames it
  try { cornersOk = setCorners(wid(), small, shape === 'mini' || shape === 'float' ? 0x005A504C : null); } catch { cornersOk = false; }
  try { ctrlWin.setFocusable(!small); } catch {}
}
function glidePlayer(done) {
  clearInterval(moving);
  const from = videoWin.getBounds(), t0 = Date.now(), ms = 300;
  let n = 0;
  sendCtrl('pl:moving', true);
  moving = setInterval(() => {
    if (!playerOpen()) { clearInterval(moving); moving = null; return; }
    const k = Math.min(1, (Date.now() - t0) / ms), e = 1 - Math.pow(1 - k, 4);
    const to = playerBounds();   // asked again every step: the place may still be settling
    if (k < 1) {
      videoWin.setBounds({ x: Math.round(from.x + (to.x - from.x) * e), y: Math.round(from.y + (to.y - from.y) * e),
        width: Math.max(16, Math.round(from.width + (to.width - from.width) * e)), height: Math.max(9, Math.round(from.height + (to.height - from.height) * e)) });
      if (++n % 5 === 0) { try { raiseVideo(wid()); } catch {} }
      return;
    }
    clearInterval(moving); moving = null;
    placePlayer(to);
    fixVideoLayer();
    sendCtrl('pl:moving', false);
    if (done) done();
  }, 8);
}
function setShape(next, opts = {}) {
  if (next === 'stage') next = dockShape();
  const was = shape;
  shape = next;
  if (!playerOpen()) return shape;
  if (next !== 'full' && win.isFullScreen() && !win.isMinimized()) win.setFullScreen(false);
  if ((next === 'full' || next === 'float') && veiled) setVeil(false);
  if ((was === 'float') !== (next === 'float')) floatLayer(next === 'float');
  floatGrab = null;
  dressPlayer();
  announceShape();
  // Floating, the keyboard stays with whatever program the user is in.
  const settle = () => { if (shape === 'full') { if (ctrlWin && !ctrlWin.isDestroyed()) ctrlWin.focus(); } else if (shape !== 'float' && win && !win.isDestroyed()) win.focus(); ctrlOnTop(); announceShape(); };
  if (was !== next && opts.animate !== false && !veiled) glidePlayer(settle);
  else { clearInterval(moving); moving = null; sendCtrl('pl:moving', false); placePlayer(playerBounds()); fixVideoLayer(); settle(); }
  return shape;
}
// Something in the app has to lie over the picture for a moment (a dialog, a menu), or the page is scrolling:
// the video steps aside and the page shows a still of the last frame in its place. Sound goes on.
function setVeil(v) {
  v = !!v && shape !== 'full' && shape !== 'float';
  if (v === veiled) return veiled;
  veiled = v;
  if (!playerOpen()) return veiled;
  if (v) { clearInterval(moving); moving = null; sendCtrl('pl:moving', false); ctrlWin.hide(); videoWin.hide(); }
  else { placePlayer(playerBounds()); videoWin.showInactive(); ctrlWin.showInactive(); fixVideoLayer(); }
  announceShape();
  return veiled;
}
// A still of what the video shows right now, small enough to hand to the page.
function stillFrame() {
  if (!playerOpen()) return null;
  if (veiled) return lastStill;
  let c = null;
  try { c = captureWindow(wid()); } catch {}
  if (!c) return lastStill;
  for (let i = 3; i < c.data.length; i += 4) c.data[i] = 255;
  let img = nativeImage.createFromBitmap(c.data, { width: c.width, height: c.height });
  if (c.width > 1100) img = img.resize({ width: 1100, quality: 'good' });
  lastStill = 'data:image/jpeg;base64,' + img.toJPEG(84).toString('base64');
  return lastStill;
}

async function openPlayer() {
  closeMulti();
  if (playerOpen()) { if (shape === 'full') ctrlWin.focus(); return; }
  if (shape === 'stage') shape = dockShape();
  veiled = false; lastStill = null;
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
  if (!playerOpen()) return;
  dressPlayer();
  placePlayer(playerBounds());
  videoWin.showInactive();
  if (shape === 'full') { ctrlWin.show(); ctrlWin.focus(); } else ctrlWin.showInactive();
  announceShape();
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
  clearInterval(moving); moving = null;
  clearInterval(floatGuard); floatGuard = null;
  mpv.stop();
  for (const w of [ctrlWin, videoWin]) if (w && !w.isDestroyed()) w.destroy();
  const floated = shape === 'float';
  ctrlWin = videoWin = null; publicQueue = null; props = {}; shape = 'full'; veiled = false; lastStill = null; floatBack = null; floatGrab = null;
  announceShape();
  if (!win || win.isDestroyed()) return;
  // Closing the floating picture leaves Orbyt where it is: in the taskbar, or behind the program the user works in.
  if (win.isMinimized()) { if (win.isFullScreen()) win.once('restore', () => { if (!playerOpen() && win.isFullScreen()) win.setFullScreen(false); }); return; }
  if (win.isFullScreen()) win.setFullScreen(false);
  if (!floated) win.focus();
}

function hwndOf(w) {
  const h = w.getNativeWindowHandle();
  return h.length >= 8 ? h.readBigUInt64LE(0).toString() : String(h.readUInt32LE(0));
}
function wid() { return hwndOf(videoWin); }

async function startPlayback(queue, opts = {}) {
  playAccount = activeId;
  publicQueue = {
    mode: queue.mode, index: queue.index,
    items: queue.items.map(({ title, logo, num, liveId, sub, poster, archive, quality, chId }) => ({ title, logo, num, liveId, sub, poster, archive, quality, chId })),
  };
  // "Pick a channel while browsing" (dock) plays where the screen offers a place; anything else plays full.
  const want = opts.dock && dockShape() === 'stage' ? 'stage' : 'full';
  if (!playerOpen()) { shape = want; await openPlayer(); }
  else if (shape === 'float') { /* the picture stays where the user put it; what is picked next plays there */ }
  else if (want === 'full' ? shape !== 'full' : shape === 'mini') setShape(want);
  if (!playerOpen()) return;
  sendCtrl('pl:queue', publicQueue);
  await mpv.play(queue, wid());
  fixVideoLayer();
  if (settings.fullscreen && shape === 'full' && want === 'full' && !win.isFullScreen()) win.setFullScreen(true);
}

mpv.on('state', (s) => {
  tellPlaying(s);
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
let playAccount = null; // the account that started what is playing
mpv.on('progress', ({ item, pos, dur }) => {
  if (!item || !item.key) return;
  const entry = { ...item.meta, pos: Math.floor(pos), dur: Math.floor(dur), done: dur > 0 && pos / dur > 0.92, t: Date.now() };
  // The player reports where it was as it stops, and after a switch of account that arrives when the next account
  // is already open. It goes to the account it belongs to (its file is on disk by then), never to the one open now.
  if (playAccount && playAccount !== activeId) {
    if (!ID_RE.test(playAccount)) return;
    const f = path.join(DATA, `user-${playAccount}.json`);
    const u = readJson(f, null);
    if (u && typeof u === 'object' && !Array.isArray(u)) { u.progress = { ...plainObject(u.progress), [item.key]: entry }; try { writeJson(f, u); } catch {} }
    return;
  }
  if (!user) return;
  user.progress[item.key] = entry;
  saveUser();
  send('progress', { key: item.key, entry });
});

let volTimer = null;
const plHandlers = {
  snapshot: () => ({ queue: publicQueue, props, fullscreen: win.isFullScreen(), loading: mpv.loading, mini: shape !== 'full', shape, look: lookNow(), recording: currentRecording(), onlineSubs: !!String(settings.osKey || '').trim(), prefs: settings.ui || {} }),
  // Leaving the full player keeps the stream: the picture docks in the screen behind it, or shrinks to the corner.
  mini: (v) => { const small = v == null ? shape === 'full' : !!v; setShape(small ? dockShape() : 'full'); return shape !== 'full'; },
  dock: () => { if (shape === 'float') backToApp(); return setShape(dockShape()); },
  expand: () => { if (shape === 'float') backToApp(); return setShape('full'); },
  float: () => { floatBack = null; return setShape('float'); },
  // The floating picture is moved and sized by hand: the overlay reports where the pointer is on the screen.
  floatDrag: ({ phase, x, y, edge } = {}) => {
    if (phase === 'cancel') { floatGrab = null; return; }
    if (shape !== 'float' || !playerOpen() || moving) return;
    x = +x || 0; y = +y || 0;
    if (phase === 'start') { floatGrab = { at: videoWin.getBounds(), x, y, edge: /^[ns][ew]$/.test(edge) ? edge : '' }; return; }
    const g = floatGrab;
    if (!g) return;
    const dx = x - g.x, dy = y - g.y;
    let b;
    if (!g.edge) b = { ...g.at, x: g.at.x + dx, y: g.at.y + dy };
    else {   // sized from a corner: always 16:9, and the opposite corner stays where it is
      const a = floatArea(g.at), w = Math.round(Math.max(280, Math.min(a.width * 0.8, g.at.width + (g.edge[1] === 'e' ? dx : -dx)))), h = Math.round(w * 9 / 16);
      b = { x: g.edge[1] === 'w' ? g.at.x + g.at.width - w : g.at.x, y: g.edge[0] === 'n' ? g.at.y + g.at.height - h : g.at.y, width: w, height: h };
    }
    if (phase === 'end') {
      floatGrab = null;
      b = fitFloat(b, true);
      settings.ui = { ...(settings.ui || {}), 'float.x': b.x, 'float.y': b.y, 'float.w': b.width };
      writeJson(SETTINGS_FILE, settings);
    }
    placePlayer(b);
  },
  // The wheel over a docked picture scrolls the page under it.
  wheel: ({ x, y, dx, dy }) => {
    if (shape === 'full' || shape === 'float' || !playerOpen()) return;
    const b = win.getContentBounds(), p = videoWin.getBounds();
    win.webContents.sendInputEvent({ type: 'mouseWheel', x: Math.round(p.x - b.x + (+x || 0)), y: Math.round(p.y - b.y + (+y || 0)), deltaX: -(+dx || 0), deltaY: -(+dy || 0), canScroll: true });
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
  fullscreen: (v) => { if (shape === 'float') backToApp(); if (shape !== 'full') setShape('full', { animate: false }); win.setFullScreen(v == null ? !win.isFullScreen() : !!v); },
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
  sleep: (min) => setSleep(min),
  sleepAt: () => sleepAt,
};
// The sleep timer: playback stops after so many minutes (0 switches it off). The controls over the video hear every change.
let sleepTimer = null, sleepAt = 0;
function setSleep(min) {
  clearTimeout(sleepTimer); sleepAt = 0;
  min = Math.max(0, Math.min(720, +min || 0));
  if (min > 0 && playerOpen()) { sleepAt = Date.now() + min * 60000; sleepTimer = setTimeout(() => { sleepAt = 0; closePlayer(); }, min * 60000); }
  sendCtrl('pl:sleep', sleepAt);
  return sleepAt;
}
ipcMain.handle('pl', async (e, type, arg) => {
  if (!ctrlWin || e.sender !== ctrlWin.webContents) return { ok: false, error: 'no player' };
  if (typeof type !== 'string' || !Object.hasOwn(plHandlers, type)) return { ok: false, error: 'unknown request' };
  try { return { ok: true, data: await plHandlers[type](arg) }; } catch (err) { return { ok: false, error: err.message }; }
});

function pushRecent(id) {
  user.recent = [id, ...user.recent.filter((x) => x !== id)].slice(0, 30);
  saveUser();
}

// ---------- IPC ----------
// Only Orbyt's own window may ask, and only its page itself: not the controls over the video (they have their own
// short list), not a frame inside the page.
const fromApp = (e) => !!win && !win.isDestroyed() && e.sender === win.webContents && (!e.senderFrame || e.senderFrame === win.webContents.mainFrame);
const handle = (ch, fn) => ipcMain.handle(ch, async (e, ...a) => {
  if (!fromApp(e)) return { ok: false, error: 'Not allowed here.' };
  try { return { ok: true, data: await fn(...a) }; } catch (err) { return { ok: false, error: err.message || String(err) }; }
});

handle('auth:restore', async () => {
  const st = loadStore();
  const acc = st.list.find((x) => x.id === st.active) || st.list[0];
  if (!acc) return null;
  st.active = acc.id;
  return connect(acc, true);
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
    if (creds.epgUrl && !guideOk(creds.epgUrl, true)) throw new Error('The TV guide must be a link that starts with http:// or https://, or a file on a drive of this PC.');
  } else if (type === 'stalker') {
    if (!String(input.portal || '').trim() || !String(input.mac || '').trim()) throw new Error('Enter the portal address and MAC address.');
    const { normalizeMac } = require('./src/stalker');
    creds = { type, portal: String(input.portal).trim(), mac: normalizeMac(input.mac) };
  } else throw new Error('Unknown source type.');
  if (input.name && String(input.name).trim()) creds.name = String(input.name).trim();
  const probe = makeSource(creds, 'probe');
  // What the try-out keeps on disk holds this account's links (often with the password in them): it goes as soon as
  // the answer is in, and once more a little later for what was still being written.
  const dropProbe = () => { try { fs.rmSync(path.join(DATA, 'cache', 'probe'), { recursive: true, force: true }); } catch {} };
  try { await probe.auth(); } finally { dropProbe(); setTimeout(dropProbe, 5000); }
  if (type === 'xtream') creds.server = probe.server;
  const id = accountKey(creds);
  const st = loadStore();
  const was = st.list.find((x) => x.id === id); // signing in again to an account you already have keeps what you gave it
  if (was) { if (!creds.name && was.name) creds.name = was.name; if (was.guideUrl) creds.guideUrl = was.guideUrl; }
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
  return connect(acc, true);
});
handle('accounts:rename', (id, name) => {
  const acc = loadStore().list.find((x) => x.id === id);
  if (acc) {
    const given = String(name || '').trim().slice(0, 80);
    delete acc.name;
    if (given && given !== accountName(acc)) acc.name = given; // the name Orbyt shows by itself is not a name somebody gave
    saveStore();
  }
  return publicAccounts();
});
// Removes an account (and its cached lists). Favourites and progress stay, so adding it again brings them back.
// The playlist and guide Orbyt keeps for an account hold its links, often with the password in them: they go with it.
function dropCache(id) { if (ID_RE.test(String(id))) { try { fs.rmSync(path.join(DATA, 'cache', String(id)), { recursive: true, force: true }); } catch {} } }
// No account is open any more: nothing of the last one may stay behind, not even a timer for a reminder or a recording.
function closeAccount() {
  closePlayer(); flushUser();
  xt = null; user = null; userFile = null; activeId = null; guideIndex = null;
  scheduleReminders(); scheduleRecordings();
}
handle('accounts:remove', (id) => {
  id = String(id);
  const st = loadStore();
  st.list = st.list.filter((x) => x.id !== id);
  if (st.active === id) st.active = st.list[0] ? st.list[0].id : null;
  if (activeId === id) closeAccount();
  saveStore();
  dropCache(id);
  return publicAccounts();
});
handle('auth:logout', async () => {
  const gone = activeId;
  const st = loadStore();
  st.list = st.list.filter((x) => x.id !== gone);
  st.active = st.list[0] ? st.list[0].id : null;
  saveStore();
  closeAccount();
  dropCache(gone);
  return publicAccounts();
});
handle('dialog:playlist', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Choose a playlist', properties: ['openFile'], filters: [{ name: 'Playlists', extensions: ['m3u', 'm3u8', 'txt'] }, { name: 'All files', extensions: ['*'] }] });
  return r.canceled ? null : r.filePaths[0];
});

// ---------- parental lock ----------
// The PIN is kept as a slow, salted hash (scrypt), so the settings file does not give it away at a glance. Older
// versions kept a plain SHA-256: that one still opens, and is replaced the first time the PIN is entered.
// A PIN of a few digits can always be found by trying, so wrong tries are slowed down, here in the main process
// where a page cannot skip it.
const PIN_RE = /^(s1\$[a-f0-9]{32}\$[a-f0-9]{64}|[a-f0-9]{64})$/;
const oldPinHash = (pin) => crypto.createHash('sha256').update('orbyt-pin|' + String(pin)).digest('hex');
function makePinHash(pin) {
  const salt = crypto.randomBytes(16);
  return 's1$' + salt.toString('hex') + '$' + crypto.scryptSync(String(pin), salt, 32).toString('hex');
}
function pinMatches(pin) {
  const h = settings.pinHash;
  if (typeof h !== 'string' || !PIN_RE.test(h) || (typeof pin !== 'string' && typeof pin !== 'number')) return false;
  if (!h.startsWith('s1$')) return oldPinHash(pin) === h;
  const [, salt, want] = h.split('$');
  return crypto.timingSafeEqual(crypto.scryptSync(String(pin), Buffer.from(salt, 'hex'), 32), Buffer.from(want, 'hex'));
}
let pinFails = 0, pinWait = 0, pinGrant = 0;
// The one place a PIN is checked. After five wrong tries in a row every next try has to wait: 30 seconds, then
// twice as long each time, up to a quarter of an hour.
function pinOk(pin) {
  if (!settings.pinHash) return false;
  const now = Date.now();
  if (now < pinWait) throw new Error(`Too many wrong tries. Try again in ${Math.ceil((pinWait - now) / 1000)} seconds.`);
  if (!pinMatches(pin)) {
    if (++pinFails >= 5) pinWait = now + Math.min(15 * 60000, 30000 * 2 ** (pinFails - 5));
    return false;
  }
  pinFails = 0; pinWait = 0; pinGrant = now;
  if (!settings.pinHash.startsWith('s1$')) { settings.pinHash = makePinHash(pin); writeJson(SETTINGS_FILE, settings); }
  return true;
}
// "The PIN was entered a moment ago": what a step that takes the PIN asks, when the window asked for the PIN just
// before it (always true while no PIN is set).
const pinFresh = () => !settings.pinHash || Date.now() - pinGrant < 3 * 60000;
handle('parental:status', () => ({ hasPin: !!settings.pinHash, lockAdult: settings.lockAdult !== false }));
handle('parental:check', (pin) => pinOk(pin));
handle('parental:setPin', ({ current, next }) => {
  if (settings.pinHash && !pinOk(current)) throw new Error('The current PIN is not correct.');
  if (next && !/^\d{4,8}$/.test(String(next))) throw new Error('Use 4 to 8 digits.');
  settings.pinHash = next ? makePinHash(next) : '';
  pinGrant = next ? Date.now() : 0;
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
const reminded = new Set(); // reminders that went off since Orbyt started: setting another one must not ring them again
function scheduleReminders() {
  reminderTimers.forEach(clearTimeout); reminderTimers = [];
  if (!user) return;
  const now = Date.now();
  const before = user.reminders.length;
  user.reminders = user.reminders.filter((r) => r.end > now);
  if (user.reminders.length !== before) saveUser();
  for (const r of user.reminders) {
    if (reminded.has(activeId + ':' + r.id)) continue;
    const at = r.start - 60000 - now; // one minute before it starts
    if (at > 2 ** 31 - 1) continue;
    reminderTimers.push(setTimeout(() => fireReminder(r), Math.max(0, at)));
  }
}
async function fireReminder(r) {
  if (!user || !user.reminders.some((x) => x.id === r.id)) return;
  reminded.add(activeId + ':' + r.id);
  send('reminder', r); // the window shows it: a banner in the app, or a card over a picture that fills the window
  // Outside Orbyt's own windows a channel that is locked or hidden keeps its name to itself.
  const secret = await isSecret('live', r.channelId);
  if (!user) return; // signed out meanwhile
  const when = r.start > Date.now() ? 'Starts in a minute' : 'Has started';
  if (secret) notify({ kind: 'reminder', title: 'A programme you wanted to see', body: `${when}. Click to open Orbyt.`, data: { id: r.id, secret: true }, click: () => { showWindow(); } });
  else notify({ kind: 'reminder', title: r.title, body: `${when} on ${r.channelName}. Click to watch.`, data: r, click: () => { showWindow(); send('reminder:open', r); } });
}
handle('reminders:list', () => user.reminders);
handle('reminders:toggle', (r) => {
  const id = r.channelId + ':' + r.start;
  const i = user.reminders.findIndex((x) => x.id === id);
  reminded.delete(activeId + ':' + id); // set again after it went off: it may ring again
  if (i >= 0) user.reminders.splice(i, 1);
  else user.reminders.push({ id, channelId: r.channelId, channelName: r.channelName, title: r.title, start: r.start, end: r.end });
  user.reminders.sort((a, b) => a.start - b.start);
  saveUser(); scheduleReminders();
  return user.reminders;
});

handle('user:pref', (k, v) => { user.prefs = user.prefs || {}; if (v == null) delete user.prefs[k]; else user.prefs[k] = v; saveUser(); return user.prefs; });
// Display-only settings: saved without restarting the player.
handle('settings:ui', (patch) => {
  patch = plainObject(patch);
  for (const k of ['cleanNames', 'mergeDupes', 'startLast']) if (typeof patch[k] === 'boolean') settings[k] = patch[k];
  if (typeof patch.autoRefresh === 'number' && patch.autoRefresh >= 0 && patch.autoRefresh <= 168) settings.autoRefresh = patch.autoRefresh;
  for (const k of ['tmdbKey', 'osKey']) if (k in patch) settings[k] = String(patch[k] || '').trim().slice(0, 400);
  writeJson(SETTINGS_FILE, settings);
  return pageSettings();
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
// A source without a guide per period answers "nothing" for every channel asked; a channel left out of an answer means it did not answer.
handle('data:epgRange', (ids, from, to) => (xt.epgRange ? xt.epgRange(ids, from, to) : Object.fromEntries((Array.isArray(ids) ? ids : []).map((id) => [id, []]))));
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

handle('settings:get', () => ({ settings: pageSettings(), mpvFound: mpv.available() }));
handle('settings:set', (patch) => {
  const next = {};
  for (const [k, v] of Object.entries(plainObject(patch))) {
    const val = PLAY_SETTINGS[k] ? playValue(PLAY_SETTINGS[k], v) : undefined;
    if (val === undefined) throw new Error('Orbyt does not know this setting.');
    next[k] = val;
  }
  if (next.mpvPath && !mpvPathOk(next.mpvPath)) throw new Error('Give the full path of mpv.exe on this PC, for example C:\\Programs\\mpv\\mpv.exe.');
  if (next.lockAdult === false && !pinFresh()) throw new Error('Enter your PIN to change this.');
  Object.assign(settings, next);
  writeJson(SETTINGS_FILE, settings);
  if (playerOpen()) closePlayer(); else mpv.stop(); // new options apply on next start
  return pageSettings();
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
handle('play:live', async ({ channels, index, dock }) => {
  const items = channels.map((c) => ({
    key: 'live:' + (c.rid || c.id), chId: c.id, liveId: c.epgId || c.id, title: c.name, num: c.num || 0, logo: c.logo || '', archive: !!c.archive, quality: c.quality || '',
    resolve: () => xt.streamUrl('live', c.id, null, settings.liveFormat), headers: hdrs('live', c.id),
    // the same channel in another quality: used when this stream stops working
    fallbacks: (c.alts || []).map((id) => () => xt.streamUrl('live', id, null, settings.liveFormat)),
  }));
  pushRecent(channels[index].rid || channels[index].id);
  await startPlayback({ mode: 'live', items, index }, { dock: !!dock });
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
  if (r.quiet) return; // a clip the user just saved themselves needs no announcement
  notify({ kind: 'rec-done', title: 'Recording finished', body: `${r.title} (${r.channelName}) is ready to watch.`, data: r,
    click: () => { showWindow(); send('rec:open'); } });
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
    items: [{ key, title: x.title, sub: `${x.channelName} · recorded ${when}`, url: x.file, own: true, poster: '', meta: { kind: 'rec', id: x.id, name: x.title } }] });
  return true;
});
handle('rec:folder', () => { fs.mkdirSync(recorder.dir, { recursive: true }); if (!QUIET) shell.openPath(recorder.dir); return true; });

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
    tellPlaying({ playing: true, mode: 'multi', title: 'Multiview', key: 'multi' });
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
  tellPlaying({ playing: false });
  if (win && !win.isDestroyed()) win.focus();
}
function winId(w) { const h = w.getNativeWindowHandle(); return h.length >= 8 ? h.readBigUInt64LE(0).toString() : String(h.readUInt32LE(0)); }

// What stays out of sight outside the main window (the multiview picker, a Windows notification, the taskbar): hidden
// and locked categories, adult ones while that lock is on, and channels hidden one by one. kind: live, vod or series.
const ADULT = /(^|[^a-z0-9])(adults?|xxx|porn|erotic|for adults)(?![a-z0-9])|(^|[^0-9])(18\s?\+|\+\s?18)(?![0-9])/i;
async function shutOut(kind = 'live') {
  if (!['live', 'vod', 'series'].includes(kind)) throw new Error('Unknown kind.');
  const [cats, list] = await Promise.all([xt.categories(kind), xt.list(kind)]);
  const out = new Set([...((user.hidden || {})[kind] || []), ...((user.locked || {})[kind] || [])].map(String));
  if (settings.pinHash && settings.lockAdult !== false) for (const c of cats) if (ADULT.test(c.name)) out.add(String(c.id));
  const gone = new Set((kind === 'live' && user.prefs && Array.isArray(user.prefs.hiddenChannels) ? user.prefs.hiddenChannels : []).map(String));
  return { cats, list, cat: (c) => out.has(String(c.id)), chan: (c) => out.has(String(c.cat)) || gone.has(String(c.id)) };
}
// True for a channel, film or series that must not be named outside the main window. The lists are asked for that, and
// a provider can be slow: when Orbyt cannot tell in time the answer is true, so nothing is said by accident.
async function isSecret(kind, id) {
  try {
    const s = await Promise.race([shutOut(kind), new Promise((_, no) => setTimeout(() => no(new Error('slow')), 4000))]);
    const x = s.list.find((y) => String(y.id) === String(id));
    return !!x && s.chan(x);
  } catch { return true; }
}
handle('play:multi', (specs) => openMulti(specs || []));
const mvHandlers = {
  snapshot: () => mvState(),
  channels: async () => {
    const s = await shutOut(); // hidden and PIN-locked categories and channels hidden one by one stay out of the picker
    return { cats: s.cats.filter((c) => !s.cat(c)), list: s.list.filter((c) => !s.chan(c)).map((c) => ({ id: c.id, name: c.name, logo: c.logo, num: c.num, cat: c.cat, epg: c.epg })) };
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

// ---------- backup and restore ----------
// A backup is one JSON file: settings, favourites, lists, progress and so on for every account,
// and only when you ask for it the logins themselves (then the file holds your passwords).
const testFile = (o) => (process.env.ORBYT_DATA && o && o.file) || null; // the test profile skips the file dialogs
handle('backup:export', async (opts = {}) => {
  if (userFile && user) { clearTimeout(saveTimer); writeJson(userFile, user); }
  const st = loadStore();
  const users = {};
  for (const a of st.list) { const u = readJson(path.join(DATA, `user-${a.id}.json`), null); if (u) users[a.id] = u; }
  const { mpvPath, remoteKey, ...keep } = settings;
  // Without logins the file is one to pass around: no PIN in it, none of the user's own keys for online services,
  // and account names that do not give away a user name or the MAC address a portal takes as its password.
  if (!opts.logins) { delete keep.pinHash; delete keep.tmdbKey; delete keep.osKey; }
  const data = {
    app: 'Orbyt', kind: 'backup', format: 1, version: app.getVersion(), created: new Date().toISOString(), logins: !!opts.logins,
    settings: keep, active: st.active,
    accounts: st.list.map((a) => (opts.logins ? a : { id: a.id, type: typeOf(a), name: shyName(a) })),
    users,
  };
  let file = testFile(opts);
  if (!file) {
    const r = await dialog.showSaveDialog(win, {
      title: 'Save a backup', defaultPath: path.join(app.getPath('documents'), `Orbyt backup ${new Date().toISOString().slice(0, 10)}.orbyt`),
      filters: [{ name: 'Orbyt backup', extensions: ['orbyt'] }],
    });
    if (r.canceled || !r.filePath) return null;
    file = r.filePath;
  }
  fs.writeFileSync(file, JSON.stringify(data, null, 1));
  return { file, accounts: st.list.length, logins: !!opts.logins };
});
let pendingBackup = null;
handle('backup:read', async (opts = {}) => {
  // What a backup puts back replaces favourites, locks and hidden categories. With a PIN set it takes the PIN: the
  // window asks for it just before it comes here.
  if (!pinFresh()) throw new Error('Enter your PIN to restore a backup.');
  opts = plainObject(opts);
  let file = testFile(opts);
  if (!file) {
    const r = await dialog.showOpenDialog(win, { title: 'Restore a backup', properties: ['openFile'], filters: [{ name: 'Orbyt backup', extensions: ['orbyt', 'json'] }] });
    if (r.canceled || !r.filePaths[0]) return null;
    file = r.filePaths[0];
  }
  let data = null;
  try { if (fs.statSync(file).size <= 64 * 1024 * 1024) data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
  if (!data || typeof data !== 'object' || data.kind !== 'backup' || !data.users || typeof data.users !== 'object' || Array.isArray(data.users)) throw new Error('This file is not an Orbyt backup.');
  // Everything in the file is checked here, once. Accounts are rebuilt from the fields Orbyt knows and get an id
  // worked out here; what Orbyt keeps per account is only taken under an id of the right shape.
  const accounts = [];
  for (const raw of Array.isArray(data.accounts) ? data.accounts.slice(0, 200) : []) {
    const acc = cleanAccount(raw);
    if (acc) accounts.push({ acc, id: acc.id, name: accountName(acc), login: true });
    else if (raw && typeof raw === 'object' && ID_RE.test(String(raw.id))) accounts.push({ acc: null, id: String(raw.id), name: sText(raw.name, 80) || 'Account', login: false });
  }
  const users = {};
  for (const [id, u] of Object.entries(data.users)) if (ID_RE.test(id) && u && typeof u === 'object' && !Array.isArray(u)) users[id] = u;
  pendingBackup = { settings: plainObject(data.settings), active: String(data.active || ''), accounts, users, pin: !!settings.pinHash };
  const have = new Set(loadStore().list.map((a) => a.id));
  return { created: sText(data.created, 40), version: sText(data.version, 20), logins: !!data.logins,
    accounts: accounts.map((a) => ({ name: a.name, has: have.has(a.id), login: a.login, profile: !!users[a.id] })) };
});
handle('backup:apply', () => {
  const data = pendingBackup; pendingBackup = null;
  if (!data) throw new Error('Choose the backup again.');
  if (settings.pinHash && !data.pin) throw new Error('Enter your PIN to restore a backup.'); // a PIN was set after the file was chosen
  closePlayer(); closeMulti();
  const hadPin = !!settings.pinHash;
  Object.assign(settings, cleanSettings(data.settings));
  // "Lock adult categories" and the PIN travel along only to a PC that has no PIN yet: a file never removes,
  // replaces or loosens a lock that is here.
  if (!hadPin) {
    if (typeof data.settings.lockAdult === 'boolean') settings.lockAdult = data.settings.lockAdult;
    if (typeof data.settings.pinHash === 'string' && PIN_RE.test(data.settings.pinHash)) settings.pinHash = data.settings.pinHash;
  }
  writeJson(SETTINGS_FILE, settings);
  const st = loadStore();
  let added = 0, profiles = 0;
  for (const a of data.accounts) {
    if (!a.acc || st.list.some((x) => x.id === a.id)) continue;
    st.list.push(a.acc); added++;
  }
  if (!st.active || !st.list.some((x) => x.id === st.active)) st.active = (st.list.find((x) => x.id === data.active) || st.list[0] || {}).id || null;
  saveStore();
  for (const [id, u] of Object.entries(data.users)) { writeJson(path.join(DATA, `user-${id}.json`), u); profiles++; }
  // reload the open account so the restored favourites and lists show at once
  const acc = activeId && st.list.find((x) => x.id === activeId);
  if (acc) { clearTimeout(saveTimer); saveTimer = null; const src = xt; openAccount(acc); xt = src; } // what was pending belongs to the data the backup just replaced
  applyTv(); applyRemote();
  return { added, profiles };
});

// ---------- TV mode ----------
// Bigger everything, full screen, and the whole app works with arrow keys, a remote or a gamepad.
function applyTv() {
  if (!win || win.isDestroyed()) return;
  win.webContents.setZoomFactor(settings.tvMode ? 1.3 : 1);
  if (settings.tvMode && !win.isFullScreen()) win.setFullScreen(true);
  send('tv:mode', !!settings.tvMode);
  if (playerOpen()) announceShape(); // the page measures in zoomed pixels: tell it again where the picture is
}
handle('tv:set', (v) => {
  settings.tvMode = !!v;
  writeJson(SETTINGS_FILE, settings);
  if (!v && win.isFullScreen() && !playerOpen()) win.setFullScreen(false);
  applyTv();
  return settings.tvMode;
});

// ---------- phone remote ----------
// A tiny web page on your own network. The link carries a secret key, so only phones that scanned
// the QR code can use it. It only runs while "Phone remote" is on.
const http = require('http');
const os = require('os');
const REMOTE_PORT = 47100;
let remoteSrv = null, remotePort = 0;
function lanIp() {
  // skip virtual adapters (Hyper-V, WSL, VMware, VirtualBox, VPNs): a phone can't reach those
  const virt = /vEthernet|Hyper-V|WSL|VMware|VirtualBox|VBox|Docker|Loopback|Bluetooth|Tailscale|ZeroTier|TAP|WireGuard|Npcap/i;
  const real = [], other = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) for (const n of list || []) if (n.family === 'IPv4' && !n.internal) (virt.test(name) ? other : real).push(n.address);
  const all = real.length ? real : other;
  return all.find((a) => /^192\.168\./.test(a)) || all.find((a) => /^10\./.test(a)) || all.find((a) => /^172\.(1[6-9]|2\d|3[01])\./.test(a)) || all[0] || '127.0.0.1';
}
const remoteUrl = () => `http://${lanIp()}:${remotePort}/?k=${settings.remoteKey}`;
function remoteState() {
  const q = publicQueue, it = q && q.items && q.items[q.index];
  return {
    open: playerOpen() || mvOpen(), multi: mvOpen(), mode: q ? q.mode : null, tv: !!settings.tvMode, lang: settings.lang || 'en',
    title: mvOpen() ? 'Multiview' : it ? it.title : '', sub: it ? it.sub || '' : '', num: it && it.num, logo: it && (it.logo || it.poster) || '',
    paused: !!props.pause, volume: Math.round(props.volume ?? settings.volume ?? 100), mute: !!props.mute, recording: !!currentRecording(),
  };
}
// keys go to whatever has focus: multiview, the player, or the app itself
function remoteKey(key) {
  if (mvOpen()) return mvSend('mv:key', key);
  if (playerOpen()) return sendCtrl('pl:key', key);
  send('remote:key', key);
}
async function remoteCmd(c) {
  // only what is playing has a volume: with nothing on, a tap must not write a made-up level over the saved one
  const vol = (d) => { if (playerOpen() && Number.isFinite(props.volume)) plHandlers.volume(Math.max(0, Math.min(130, Math.round(props.volume + d)))); };
  switch (c.c) {
    case 'key': if (typeof c.k === 'string' && c.k.length < 20) remoteKey(c.k); break;
    case 'pp': if (playerOpen()) await plHandlers.pause(); break;
    case 'up': case 'down': if (playerOpen() && publicQueue && publicQueue.mode === 'live') mpv.step(c.c === 'up' ? -1 : 1); else remoteKey(c.c === 'up' ? 'ArrowUp' : 'ArrowDown'); break;
    case 'vol+': vol(5); break;
    case 'vol-': vol(-5); break;
    case 'mute': if (playerOpen()) await plHandlers.mute(); break;
    case 'stop': closePlayer(); closeMulti(); break;
    case 'play': send('remote:play', +c.id); break;
    case 'num': if (/^\d{1,5}$/.test(String(c.n))) { if (!playerOpen()) send('remote:play', -(+c.n)); else for (const d of String(c.n)) sendCtrl('pl:key', d); } break;
    case 'rec': if (playerOpen()) sendCtrl('pl:key', 'Ctrl+R'); break;
  }
  return remoteState();
}
async function remoteChannels() {
  if (!win || win.isDestroyed()) return [];
  try { return await win.webContents.executeJavaScript('typeof remoteChannels === "function" ? remoteChannels() : []'); } catch { return []; }
}
function startRemote() {
  if (remoteSrv) return Promise.resolve();
  if (!settings.remoteKey) { settings.remoteKey = crypto.randomBytes(12).toString('hex'); writeJson(SETTINGS_FILE, settings); }
  const page = fs.readFileSync(path.join(__dirname, 'renderer', 'remote.html'));
  const digest = (v) => crypto.createHash('sha256').update(String(v)).digest();
  remoteSrv = http.createServer(async (req, res) => {
    const json = (code, d) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(d)); };
    // any device on the network can send anything here: an address that cannot be read is answered, not thrown
    let u;
    try { u = new URL(req.url, 'http://x'); } catch { res.writeHead(400, { 'Content-Type': 'text/plain' }); return res.end('Bad request'); }
    const key = u.searchParams.get('k') || req.headers['x-orbyt-key'] || '';
    const ok = !!settings.remoteKey && crypto.timingSafeEqual(digest(key), digest(settings.remoteKey));
    if (!ok) { res.writeHead(403, { 'Content-Type': 'text/plain' }); return res.end('Scan the QR code in Orbyt (Settings > Phone remote) to use this remote.'); }
    try {
      if (u.pathname === '/') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end(page); }
      if (u.pathname === '/api/state') return json(200, remoteState());
      if (u.pathname === '/api/channels') return json(200, await remoteChannels());
      if (u.pathname === '/api/cmd' && req.method === 'POST') {
        let body = '';
        for await (const chunk of req) { body += chunk; if (body.length > 2000) break; }
        return json(200, await remoteCmd(JSON.parse(body || '{}')));
      }
      json(404, { error: 'not found' });
    } catch (e) { json(400, { error: e.message }); }
  });
  // a phone and a tablet or two, not a crowd, and nobody may keep a connection open without saying anything
  remoteSrv.maxConnections = 32; remoteSrv.headersTimeout = 10000; remoteSrv.requestTimeout = 15000; remoteSrv.keepAliveTimeout = 5000;
  return new Promise((resolve) => {
    let port = REMOTE_PORT;
    remoteSrv.on('error', (e) => { if (e.code === 'EADDRINUSE' && port < REMOTE_PORT + 20) remoteSrv.listen(++port, '0.0.0.0'); else { remoteSrv = null; resolve(); } });
    remoteSrv.listen(port, '0.0.0.0', () => { remotePort = port; resolve(); });
  });
}
function stopRemote() { if (remoteSrv) { remoteSrv.close(); remoteSrv.closeAllConnections && remoteSrv.closeAllConnections(); remoteSrv = null; remotePort = 0; } }
async function applyRemote() { if (settings.remote) await startRemote(); else stopRemote(); }
async function remoteInfo() {
  if (!remoteSrv) return { on: false };
  const url = remoteUrl();
  return { on: true, url, qr: await require('qrcode').toDataURL(url, { margin: 1, width: 360, color: { dark: '#0b0d14', light: '#ffffff' } }) };
}
handle('remote:set', async (on) => {
  settings.remote = !!on; writeJson(SETTINGS_FILE, settings);
  await applyRemote();
  if (on && !remoteSrv) throw new Error('The phone remote could not start. Another program may be using its port.');
  return remoteInfo();
});
handle('remote:info', () => remoteInfo());
handle('remote:newKey', async () => {
  settings.remoteKey = crypto.randomBytes(12).toString('hex'); writeJson(SETTINGS_FILE, settings);
  return remoteInfo();
});

// ---------- movie details from TMDB (your own free key) ----------
const TMDB_API = process.env.ORBYT_TMDB || 'https://api.themoviedb.org/3';
const TMDB_IMG = 'https://image.tmdb.org/t/p/';
const TMDB_FILE = path.join(DATA, 'tmdb.json');
let tmdbCache = null;
// "NL - The Matrix (1999) [4K] MULTI" -> { title: 'The Matrix', year: 1999 }
function titleParts(name) {
  let t = String(name || '');
  t = t.replace(/^\s*(\[[^\]]{1,12}\]|\|[^|]{1,12}\||[A-Z]{2,4}\s*[-:|▎▌]\s*)\s*/u, '');
  const y = t.match(/[([]\s*((?:19|20)\d\d)\s*[)\]]|\b((?:19|20)\d\d)\s*$/);
  const year = y ? +(y[1] || y[2]) : 0;
  if (y) t = t.slice(0, y.index);
  t = t.replace(/\b(4K|UHD|FHD|HD|SD|HEVC|H\.?265|x265|1080p|720p|2160p|MULTI(SUB)?|SUBBED|DUBBED|NL ?SUBS?|EN ?SUBS?)\b/gi, '')
    .replace(/[[\](){}|]+/g, ' ').replace(/\s[-–:]\s*$/, '').replace(/\s+/g, ' ').trim();
  return { title: t, year };
}
async function tmdbGet(pathName, params) {
  const key = String(settings.tmdbKey || '').trim();
  const u = new URL(TMDB_API + pathName);
  for (const [k, v] of Object.entries(params || {})) if (v) u.searchParams.set(k, v);
  const headers = { Accept: 'application/json' };
  if (key.length > 40) headers.Authorization = 'Bearer ' + key; else u.searchParams.set('api_key', key);
  const r = await fetch(u, { headers, signal: AbortSignal.timeout(10000) });
  if (r.status === 401) throw new Error('TMDB did not accept your key. Check it in Settings.');
  if (!r.ok) throw new Error('TMDB answered ' + r.status);
  return r.json();
}
handle('tmdb:find', async ({ kind, name, year }) => {
  if (!String(settings.tmdbKey || '').trim()) return null;
  if (!tmdbCache) tmdbCache = readJson(TMDB_FILE, {});
  const p = titleParts(name);
  const y = +year || p.year;
  const ck = `${kind}|${p.title.toLowerCase()}|${y || ''}`;
  const hit = tmdbCache[ck];
  if (hit && Date.now() - hit.t < (hit.d ? 30 : 3) * 864e5) return hit.d;
  const tv = kind === 'series';
  const search = (withYear) => tmdbGet(`/search/${tv ? 'tv' : 'movie'}`, { query: p.title, include_adult: 'false', ...(withYear && y ? { [tv ? 'first_air_date_year' : 'year']: y } : {}) });
  let res = (await search(true)).results || [];
  if (!res.length && y) res = (await search(false)).results || [];
  let d = null;
  if (res[0]) {
    const m = await tmdbGet(`/${tv ? 'tv' : 'movie'}/${res[0].id}`, { append_to_response: 'credits,videos' });
    const crew = (m.credits && m.credits.crew) || [];
    const trailer = ((m.videos && m.videos.results) || []).find((v) => v.site === 'YouTube' && /trailer/i.test(v.type));
    d = {
      plot: m.overview || '', rating: m.vote_average ? Math.round(m.vote_average * 10) / 10 : 0,
      year: String(m.release_date || m.first_air_date || '').slice(0, 4),
      poster: m.poster_path ? TMDB_IMG + 'w500' + m.poster_path : '', backdrop: m.backdrop_path ? TMDB_IMG + 'w1280' + m.backdrop_path : '',
      genre: (m.genres || []).map((g) => g.name).join(', '),
      director: tv ? (m.created_by || []).map((c) => c.name).join(', ') : crew.filter((c) => c.job === 'Director').map((c) => c.name).join(', '),
      cast: ((m.credits && m.credits.cast) || []).slice(0, 8).map((c) => c.name).join(', '),
      duration: m.runtime ? m.runtime * 60 : 0, trailer: trailer ? trailer.key : '', tmdb: true,
    };
  }
  tmdbCache[ck] = { t: Date.now(), d };
  writeJson(TMDB_FILE, tmdbCache);
  return d;
});

// ---------- subtitles from OpenSubtitles (your own free key) ----------
const OS_API = process.env.ORBYT_OS || 'https://api.opensubtitles.com/api/v1';
async function osFetch(pathName, opts = {}) {
  const r = await fetch(OS_API + pathName, {
    ...opts, signal: AbortSignal.timeout(15000),
    headers: { 'Api-Key': String(settings.osKey || '').trim(), 'User-Agent': `Orbyt v${app.getVersion()}`, Accept: 'application/json', 'Content-Type': 'application/json', ...(opts.headers || {}) },
  });
  const body = await r.json().catch(() => ({}));
  if (r.status === 401 || r.status === 403) throw new Error('OpenSubtitles did not accept your key. Check it in Settings.');
  if (r.status === 406 || r.status === 429) throw new Error(body.message || 'You have used your free subtitle downloads for today.');
  if (!r.ok) throw new Error(body.message || 'OpenSubtitles answered ' + r.status);
  return body;
}
const subLangs = () => String(settings.subLang || '').split(',').map((s) => s.trim().slice(0, 2).toLowerCase()).filter(Boolean);
plHandlers.subSearch = async ({ lang } = {}) => {
  if (!String(settings.osKey || '').trim()) throw new Error('Add your free OpenSubtitles key in Settings first.');
  const q = mpv.queue, it = q && q.items[q.index];
  if (!it) throw new Error('Nothing is playing.');
  const meta = it.meta || {};
  const ep = meta.kind === 'ep' && /S(\d+) E(\d+)/.exec(meta.label || '');
  const p = titleParts(meta.name || it.title);
  const langs = lang || subLangs().join(',') || 'en';
  const params = new URLSearchParams({ query: p.title, languages: langs, order_by: 'download_count' });
  if (ep) { params.set('season_number', ep[1]); params.set('episode_number', ep[2]); params.set('type', 'episode'); }
  else { params.set('type', 'movie'); if (p.year) params.set('year', p.year); }
  const r = await osFetch('/subtitles?' + params);
  return {
    query: p.title + (ep ? ` S${ep[1]} E${ep[2]}` : p.year ? ` (${p.year})` : ''), langs,
    items: (r.data || []).slice(0, 40).map((d) => {
      const a = d.attributes || {}, f = (a.files || [])[0] || {};
      return { fileId: f.file_id, lang: a.language || '', name: a.release || f.file_name || '', downloads: a.download_count || 0, hi: !!a.hearing_impaired, ai: !!(a.ai_translated || a.machine_translated) };
    }).filter((x) => x.fileId),
  };
};
plHandlers.subGet = async ({ fileId, lang, name }) => {
  const r = await osFetch('/download', { method: 'POST', body: JSON.stringify({ file_id: +fileId }) });
  if (!r.link) throw new Error(r.message || 'No download link.');
  const txt = await (await fetch(r.link, { signal: AbortSignal.timeout(20000) })).text();
  const dir = path.join(DATA, 'subs'); fs.mkdirSync(dir, { recursive: true });
  const ext = /^WEBVTT/.test(txt) ? 'vtt' : /^\s*\[Script Info\]/.test(txt) ? 'ass' : 'srt';
  const file = path.join(dir, `${+fileId}.${ext}`);
  fs.writeFileSync(file, txt);
  await mpv.cmd(['sub-add', file, 'select', String(name || 'OpenSubtitles').slice(0, 60), String(lang || '')]);
  return { remaining: r.remaining };
};

// ---------- your own TV guide ----------
handle('guide:set', async (url) => {
  url = String(url || '').trim();
  // never a share on another computer: only asking whether such a file exists already makes Windows sign in there
  if (url && !guideOk(url, true)) throw new Error('Enter a link that starts with http:// or https://, or a file on a drive of this PC.');
  if (url && !/^https?:\/\//i.test(url) && !fs.existsSync(guideFile(url))) throw new Error("Orbyt can't find that file.");
  const st = loadStore();
  const acc = st.list.find((x) => x.id === activeId);
  if (!acc) throw new Error('No account is open.');
  if (url) acc.guideUrl = url; else delete acc.guideUrl;
  saveStore();
  if (url) wrapGuide(xt, url, path.join(DATA, 'cache', acc.id, 'myguide.json'), () => settings.userAgent); else unwrapGuide(xt);
  guideIndex = null;
  if (!url) return { on: false };
  try {
    const d = await xt.guideStatus();
    return { on: true, matched: d.matched, total: d.total };
  } catch (e) { return { on: true, error: e.message }; }
});
handle('guide:status', async () => {
  const acc = loadStore().list.find((x) => x.id === activeId);
  if (!acc || !acc.guideUrl || !xt.guideStatus) return { on: false, url: '' };
  if (!xt.customGuide.data) {
    // not loaded yet: load it now (from the cache this is quick), but don't keep Settings waiting long
    const d = await Promise.race([xt.guideStatus().catch(() => null), new Promise((r) => setTimeout(r, 4000, null))]);
    if (!d) return { on: true, url: acc.guideUrl, loading: true };
  }
  const d = xt.customGuide.data;
  return { on: true, url: acc.guideUrl, matched: d.matched, total: d.total };
});

// ---------- start with Windows, tray ----------
const { Tray } = require('electron');
let tray = null, quitting = false;
const startedHidden = process.argv.includes('--hidden');
function makeTray() {
  if (tray || QUIET) return;
  const icon = path.join(__dirname, 'build', process.platform === 'win32' ? 'icon.ico' : 'icon.png');
  try { tray = new Tray(icon); } catch { return; }
  tray.setToolTip('Orbyt');
  const show = (view) => { if (!win) return; win.show(); win.focus(); if (view) send('nav:go', view); };
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open Orbyt', click: () => show() },
    { label: 'Recordings', click: () => show('recordings') },
    { type: 'separator' },
    { label: 'Quit Orbyt', click: () => { quitting = true; app.quit(); } },
  ]));
  tray.on('click', () => show());
}
function applyStartup() {
  if (app.isPackaged && !process.env.ORBYT_DATA) app.setLoginItemSettings({ openAtLogin: !!settings.autoStart, args: ['--hidden'] });
  if (settings.autoStart || settings.keepInTray || startedHidden) makeTray();
  else if (tray && !(win && !win.isVisible())) { tray.destroy(); tray = null; }
}
handle('startup:set', (patch) => {
  for (const k of ['autoStart', 'keepInTray']) if (k in patch) settings[k] = !!patch[k];
  writeJson(SETTINGS_FILE, settings);
  applyStartup();
  return { autoStart: settings.autoStart, keepInTray: settings.keepInTray, packaged: app.isPackaged };
});

// ---------- speed test ----------
// Downloads a few seconds of each stream and looks at how quickly and how steadily the data comes in.
async function measure(url, headers, secs = 5) {
  const t0 = Date.now();
  const ctl = new AbortController();
  const stopAt = setTimeout(() => ctl.abort(), (secs + 6) * 1000);
  let first = 0, bytes = 0, last = 0, gap = 0, status = 0;
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { 'User-Agent': headers.userAgent || settings.userAgent || 'Orbyt', ...(headers.referrer ? { Referer: headers.referrer } : {}), ...(headers.cookie ? { Cookie: headers.cookie } : {}) } });
    status = r.status;
    if (!r.ok) throw new Error('The server answered ' + r.status);
    first = Date.now() - t0; last = Date.now();
    const reader = r.body.getReader();
    const until = Date.now() + secs * 1000;
    while (Date.now() < until) {
      const { done, value } = await reader.read();
      if (done) break;
      const now = Date.now(); gap = Math.max(gap, now - last); last = now;
      bytes += value.length;
      if (bytes > 120e6) break;
    }
    ctl.abort();
  } catch (e) {
    if (!bytes) { clearTimeout(stopAt); return { ok: false, error: e.name === 'AbortError' ? 'No answer from the server.' : e.message, status }; }
  }
  clearTimeout(stopAt);
  const took = Math.max(0.5, (last - t0 - first) / 1000);
  return { ok: true, first, mbit: Math.round((bytes * 8) / took / 1e5) / 10, gap: Math.round(gap / 100) / 10, bytes };
}
handle('speed:test', async ({ ids, kind = 'live' }) => {
  const out = [];
  for (const id of (ids || []).slice(0, 6)) {
    const url = await xt.streamUrl(kind, id, null, kind === 'live' ? 'ts' : undefined);
    out.push({ id, ...(await measure(url, hdrs(kind, id))) });
  }
  return out;
});

// ---------- watch a recording while it is still being made, record from catch-up ----------
handle('rec:watch', async (id) => {
  const r = recorder.active.get(id);
  if (!r) throw new Error('This recording has finished. Find it under Recordings.');
  const key = 'rec:' + id;
  // appending:// lets mpv keep reading a file that is still growing
  await startPlayback({ mode: 'vod', index: 0, start: 0,
    items: [{ key, title: r.info.title, sub: `${r.info.channelName} · still recording`, url: 'appending://' + r.info.file, own: true, poster: '', meta: { kind: 'rec', id, name: r.info.title } }] });
  return true;
});
handle('rec:archive', async ({ channelId, channelName, title, start, end }) => {
  if (!xt.catchupUrl) throw new Error("Your provider doesn't offer catch-up, so past programmes can't be recorded.");
  if (end > Date.now()) throw new Error('This programme has not finished yet.');
  const url = await xt.catchupUrl(channelId, start, Math.ceil((end - start) / 60000));
  return recorder.start({ channelId, channelName, title, archive: true, aired: start, duration: end - start }, url, hdrs('live', channelId), settings.userAgent);
});

// ---------- language ----------
handle('lang:set', (lang) => {
  settings.lang = lang === 'nl' ? 'nl' : 'en';
  writeJson(SETTINGS_FILE, settings);
  flushUser();
  for (const w of [win, ctrlWin, mv && mv.ctrl]) if (w && !w.isDestroyed()) w.webContents.reload();
  return settings.lang;
});

// ---------- artwork ----------
// orbyt-img://i/?u=<link> hands a logo or poster to the window with permission to read its pixels.
// That is how the background takes on the colours of what you are looking at. Pictures only, over
// http(s) only, and never more than a few megabytes.
const IMG_MAX = 6 * 1024 * 1024;
// A feature can answer for a picture itself (from a cache on disk, for example): featureCtx.setImageSource(async (link) =>
// Response or nothing). Nothing means: fetch it the plain way below.
let imageSource = null;
function serveImages() {
  protocol.handle('orbyt-img', async (req) => {
    const deny = (status) => new Response('', { status });
    let target = '';
    try { target = new URL(req.url).searchParams.get('u') || ''; } catch { return deny(400); }
    if (req.method !== 'GET' || !/^https?:\/\//i.test(target)) return deny(400);
    if (imageSource) { try { const own = await imageSource(target); if (own) return own; } catch {} }
    try {
      const r = await net.fetch(target, { redirect: 'follow', signal: AbortSignal.timeout(15000), headers: settings.userAgent ? { 'User-Agent': settings.userAgent } : {} });
      if (!r.ok) return deny(r.status);
      const type = (r.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (type && !type.startsWith('image/') && type !== 'application/octet-stream' && type !== 'binary/octet-stream') return deny(415);
      if (+r.headers.get('content-length') > IMG_MAX) return deny(413);
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length > IMG_MAX) return deny(413);
      return new Response(buf, { status: 200, headers: { 'content-type': type && type.startsWith('image/') ? type : 'image/png', 'access-control-allow-origin': '*', 'cache-control': 'max-age=604800' } });
    } catch { return deny(502); }
  });
}

// ---------- features ----------
// Newer parts of Orbyt live in src/features/*.js. Each file exports register(ctx) and adds its own
// commands; the window reaches them with orbyt.x('name', ...) and listens with orbyt.on('x:name', ...).
const xHandlers = new Map();
const readyFns = [], windowFns = [], accountFns = [], argFns = [], quitFns = [];
ipcMain.handle('x', async (e, name, ...a) => {
  if (!fromApp(e)) return { ok: false, error: 'Not allowed here.' };
  const fn = xHandlers.get(String(name));
  if (!fn) return { ok: false, error: 'Unknown command: ' + name };
  try { return { ok: true, data: await fn(...a) }; } catch (err) { return { ok: false, error: err.message || String(err) }; }
});
const featureCtx = {
  app, DATA, mpv, path, fs,
  handle: (name, fn) => { if (xHandlers.has(name)) throw new Error('Command defined twice: ' + name); xHandlers.set(name, fn); },
  send: (ch, data) => send('x:' + ch, data),
  onReady: (fn) => readyFns.push(fn),
  onWindow: (fn) => windowFns.push(fn),
  get win() { return win; },
  get settings() { return settings; },
  saveSettings: (patch) => { Object.assign(settings, patch); writeJson(SETTINGS_FILE, settings); return settings; },
  get user() { return user; },
  saveUser: () => saveUser(),
  get source() { return xt; },
  get activeId() { return activeId; },
  get recorder() { return recorder; },
  readJson, writeJson,
  onAccount: (fn) => accountFns.push(fn),   // (user, accountId) after an account opened and its data is loaded
  onArgs: (fn) => argFns.push(fn),          // (argv, fromSecondStart) when Orbyt starts and when it is started again
  onQuit: (fn) => quitFns.push(fn),
  get tray() { return tray; },
  show: (view) => showWindow(view),         // bring the window forward, and go to a screen
  notify: (o) => notify(o),
  setNotifier: (fn) => { notifier = fn; },
  // The TV guide, for features that plan around programmes.
  guide: {
    now: (id, limit) => xt.shortEpg(id, limit),
    range: (ids, from, to) => (xt && xt.epgRange ? xt.epgRange(ids, from, to) : {}),
    whole: () => wholeGuide(),
  },
  // Recording: start one now, see what records, and re-plan after changing user.schedule.
  rec: {
    start: (o) => startRecording(o),
    current: () => currentRecording(),
    list: () => ({ ...recorder.list(), scheduled: user ? user.schedule : [] }),
    plan: () => { scheduleRecordings(); send('rec:change'); },
  },
  headers: (type, id) => hdrs(type, id),
  setImageSource: (fn) => { imageSource = fn; },   // see serveImages
  IMG_MAX,
  hasPin: () => !!settings.pinHash,
  checkPin: (pin) => pinOk(pin),   // false when wrong; throws (with words for the user) while too many wrong tries are cooling off
  pinFresh: () => pinFresh(),      // the PIN was entered in the last few minutes, or there is none
  // Outside the main window (a Windows notification, the tray, the taskbar) a title from a locked or hidden category is
  // never named. isSecret(kind, id) is true for those; shown(kind) is the list without them. kind: live, vod, series.
  isSecret: (kind, id) => isSecret(kind, id),
  shown: async (kind) => { const s = await shutOut(kind); return s.list.filter((x) => !s.chan(x)); },
  // Small choices (see pref/setPref in renderer/core/state.js): every side reads and writes the same ones.
  pref: (key, fallback) => { const u = settings.ui || {}; return key in u ? u[key] : fallback; },
  setPrefs: (patch) => setPrefs(patch),
};
// Only plain values under tidy names, so a broken or hostile page cannot store something odd. Both windows hear the result.
function setPrefs(patch) {
  const ui = { ...(settings.ui || {}) };
  const keys = [];
  for (const [k, v] of Object.entries(patch && typeof patch === 'object' ? patch : {})) {
    if (!/^[a-z][\w.-]{0,47}$/i.test(k)) continue;
    keys.push(k);
    if (v === null || v === undefined) { delete ui[k]; continue; }
    if (typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.length <= 300)) ui[k] = v;
  }
  if (Object.keys(ui).length > 300) throw new Error('Too many preferences.');
  settings.ui = ui;
  writeJson(SETTINGS_FILE, settings);
  send('x:prefs', ui);
  sendCtrl('pl:x.prefs', ui);
  if (keys.some((k) => k.startsWith('look.'))) sendCtrl('pl:x.look', lookNow()); // the controls over the video follow the theme
  return ui;
}
// A feature can also serve the controls over the video (renderer/player/): featureCtx.player.handle('name', fn) answers
// Player.x('name', ...) there, and featureCtx.player.send('name', data) reaches pl.on('pl:x.name', fn).
featureCtx.player = {
  handle(name, fn) { plHandlers['x.' + name] = (args) => fn(...(Array.isArray(args) ? args : [])); },
  send(name, data) { sendCtrl('pl:x.' + name, data); },
  open: () => playerOpen(),
  queue: () => publicQueue,
  props: () => props,
  shape: () => (playerOpen() ? shape : null),
  look: lookNow,
  close: () => closePlayer(),
  sleep: (minutes) => setSleep(minutes),   // the sleep timer: stop after so many minutes, 0 is off; returns when it ends (a time) or 0
  sleepAt: () => sleepAt,
};
// The stage: the page says where the picture may dock and when something lies over it (renderer/core/stage.js).
featureCtx.handle('stage.slot', (r) => {
  const z = (win && win.webContents.getZoomFactor()) || 1;
  slot = r && r.width >= 120 && r.height >= 60
    ? { x: Math.round(r.x * z), y: Math.round(r.y * z), width: Math.round(r.width * z), height: Math.round(r.height * z) } : null;
  if (!playerOpen() || shape === 'full' || shape === 'float') return shape;
  if (!slot && shape === 'stage') setShape('mini');
  else if (slot && shape === 'mini' && liveNow()) setShape('stage');
  else if (slot && shape === 'stage' && !moving && !veiled) {
    // The same place moved a little (the window was resized): follow at once. Another place: glide there.
    const to = playerBounds(), at = videoWin.getBounds();
    if (Math.abs(to.x - at.x) + Math.abs(to.y - at.y) + Math.abs(to.width - at.width) > 48) glidePlayer(announceShape);
    else { placePlayer(to); announceShape(); }
  }
  return shape;
});
featureCtx.handle('stage.veil', (v) => setVeil(v));
// A page that has just loaded (again) knows nothing yet: nothing of it lies over the picture, and it wants to hear the shape.
featureCtx.handle('stage.hello', () => {
  if (lastPlaying) send('player:state', lastPlaying);
  if (!playerOpen()) return null;
  if (veiled) setVeil(false);
  announceShape();
  return shape;
});
featureCtx.handle('stage.still', () => stillFrame());
featureCtx.handle('stage.expand', () => (playerOpen() ? setShape('full') : null));
// The saved accounts could not be read at start, and the copy from before could not either (asked once, by the sign-in screen).
featureCtx.handle('accounts.trouble', () => { const t = storeTrouble; storeTrouble = false; return t; });
featureCtx.handle('stage.dock', () => { if (!playerOpen()) return null; floatBack = null; return setShape(dockShape()); });
featureCtx.handle('stage.float', () => { if (!playerOpen()) return null; floatBack = null; return setShape('float'); });
if (QUIET) {
  // Hooks for the tests only: resize the window, see where the picture is, and look at what the video shows.
  featureCtx.handle('test.notes', () => quietNotes.splice(0)); // the Windows notifications that were held back since the last call
  featureCtx.handle('test.size', (w, h) => { win.setSize(Math.round(w), Math.round(h)); return win.getContentBounds(); });
  // The PIN: forget that it was entered a moment ago, and forget the wrong tries (so a test need not wait them out).
  featureCtx.handle('test.pin', () => { pinGrant = 0; pinFails = 0; pinWait = 0; return { hasPin: !!settings.pinHash, kind: !settings.pinHash ? '' : settings.pinHash.startsWith('s1$') ? 'slow' : 'old' }; });
  // A list of raw steps on our own windows: ['pos', 'video'|'ctrl'|'main', after, flags], ['show', which, cmd], ['wait', ms], ['info'].
  featureCtx.handle('test.w32', async (ops) => {
    if (!playerOpen()) return null;
    const hw = (w) => w.getNativeWindowHandle().readBigUInt64LE(0).toString();
    const h = (which) => (which === 'video' ? wid() : which === 'ctrl' ? hw(ctrlWin) : hw(win));
    const short = (which) => { const i = windowInfo(h(which)); return which + ' ex=' + i.ex + ' style=' + i.style + ' owner=' + i.owner + ' above=' + i.above + ' below=' + i.below; };
    const out = [];
    for (const op of ops || []) {
      if (op[0] === 'pos') out.push('pos ' + op[1] + ' after=' + op[2] + ' flags=' + op[3] + ' -> ' + rawPos(h(op[1]), op[2], op[3]) + ' | ' + short(op[1]));
      else if (op[0] === 'show') out.push('show ' + op[1] + ' ' + op[2] + ' -> ' + rawShow(h(op[1]), op[2]) + ' | ' + short(op[1]));
      else if (op[0] === 'wait') await new Promise((r) => setTimeout(r, op[1]));
      else if (op[0] === 'etop') { (op[1] === 'ctrl' ? ctrlWin : videoWin).setAlwaysOnTop(!!op[2], op[3] || 'screen-saver'); out.push('etop ' + op[1] + ' ' + op[2] + ' | ' + short(op[1])); }
      else if (op[0] === 'guard') { clearInterval(floatGuard); floatGuard = null; out.push('guard off'); }
      else if (op[0] === 'z') { const pids = [process.pid, ...app.getAppMetrics().map((m) => m.pid), mpv.proc ? mpv.proc.pid : 0]; out.push('z-order (top first):', ...zOrder(wid(), pids)); }
      else if (op[0] === 'parent') { const w = op[1] === 'ctrl' ? ctrlWin : videoWin; w.setParentWindow(op[2] === 'main' ? win : op[2] === 'video' ? videoWin : null); out.push('parent ' + op[1] + ' -> ' + op[2] + ' | ' + short(op[1])); }
      else if (op[0] === 'evis') { const w = op[1] === 'ctrl' ? ctrlWin : videoWin; if (op[2]) w.showInactive(); else w.hide(); out.push('evis ' + op[1] + ' ' + op[2] + ' | ' + short(op[1])); }
      else out.push(['video', 'ctrl', 'main'].map(short).join(' || ') + ' ids: video=' + h('video') + ' ctrl=' + h('ctrl') + ' main=' + h('main'));
    }
    return out;
  });
  featureCtx.handle('test.win', (what) => { if (what === 'minimize') win.minimize(); if (what === 'restore') win.showInactive(); return { minimized: win.isMinimized() }; });
  featureCtx.handle('test.player', () => (playerOpen() ? { shape, veiled, moving: !!moving, slot, cornersOk, top: videoWin.isAlwaysOnTop(), topNative: isTopmost(wid()), ctrlTop: ctrlWin.isAlwaysOnTop(), ctrlAbove: isAbove(ctrlHwnd(), wid()), floatKicks, owned: !!videoWin.getParentWindow(), floatBack, floatErr, video: videoWin.getBounds(), ctrl: ctrlWin.getBounds(), shown: videoWin.isVisible(), ctrlShown: ctrlWin.isVisible(),
    win: win.getContentBounds(), native: windowRect(wid()), scale: screen.getDisplayMatching(win.getBounds()).scaleFactor } : null));
  featureCtx.handle('test.capture', (file) => {
    if (!playerOpen()) return null;
    const c = captureWindow(wid()); if (!c) return { failed: true };
    let sum = 0, n = 0; const seen = new Set();
    for (let i = 0; i < c.data.length; i += 4 * 97) { const b = c.data[i], g = c.data[i + 1], r = c.data[i + 2]; sum += (r + g + b) / 3; n++; if (seen.size < 500) seen.add((r >> 3) << 10 | (g >> 3) << 5 | (b >> 3)); }
    if (file) fs.writeFileSync(file, nativeImage.createFromBitmap(c.data, { width: c.width, height: c.height }).toJPEG(85));
    return { width: c.width, height: c.height, mean: Math.round(sum / n), colours: seen.size };
  });
  // The whole app as you would see it: the page, the video on top of it and the controls over the video.
  featureCtx.handle('test.composite', async (file) => {
    const base = await win.webContents.capturePage();
    const { width: W, height: H } = base.getSize();
    const out = Buffer.from(base.toBitmap());
    if (out.length !== W * H * 4) return { failed: 'scale' };
    let drew = null;
    if (playerOpen() && videoWin.isVisible()) {
      const b = win.getContentBounds(), p = videoWin.getBounds(), ox = p.x - b.x, oy = p.y - b.y, r = shape === 'full' ? 0 : 8;
      const inside = (x, y, w, h) => {
        if (!r) return true;
        const cx = x < r ? r : x >= w - r ? w - r - 1 : x, cy = y < r ? r : y >= h - r ? h - r - 1 : y;
        return (x - cx) * (x - cx) + (y - cy) * (y - cy) <= r * r;
      };
      const blit = (src, w, h, alpha) => {
        for (let y = 0; y < h; y++) {
          const ty = oy + y; if (ty < 0 || ty >= H) continue;
          for (let x = 0; x < w; x++) {
            const tx = ox + x; if (tx < 0 || tx >= W || !inside(x, y, w, h)) continue;
            const i = (y * w + x) * 4, o = (ty * W + tx) * 4, a = alpha ? src[i + 3] / 255 : 1;
            if (!a) continue;
            // the controls come premultiplied
            out[o] = alpha ? Math.min(255, src[i] + out[o] * (1 - a)) : src[i];
            out[o + 1] = alpha ? Math.min(255, src[i + 1] + out[o + 1] * (1 - a)) : src[i + 1];
            out[o + 2] = alpha ? Math.min(255, src[i + 2] + out[o + 2] * (1 - a)) : src[i + 2];
            out[o + 3] = 255;
          }
        }
      };
      const v = captureWindow(wid());
      if (v) blit(v.data, v.width, v.height, false);
      if (ctrlWin.isVisible()) {
        const c = await ctrlWin.webContents.capturePage(), cs = c.getSize(), cb = c.toBitmap();
        if (cb.length === cs.width * cs.height * 4) blit(cb, cs.width, cs.height, true);
      }
      drew = { x: ox, y: oy, width: p.width, height: p.height, video: !!v };
    }
    fs.writeFileSync(file, nativeImage.createFromBitmap(out, { width: W, height: H }).toJPEG(88));
    return { width: W, height: H, shape: playerOpen() ? shape : null, veiled, drew };
  });
}
{
  const dir = path.join(__dirname, 'src', 'features');
  let files = [];
  try { files = fs.readdirSync(dir).filter((f) => f.endsWith('.js')).sort(); } catch {}
  for (const f of files) require(path.join(dir, f)).register(featureCtx);
}

function createWindow() {
  win = new BrowserWindow({
    width: 1480, height: 900, minWidth: 1100, minHeight: 680,
    backgroundColor: '#040509', title: 'Orbyt', show: false,
    ...(QUIET ? { x: -20000, y: 80 } : {}),
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#00000000', symbolColor: '#aab2c5', height: TITLE_H },
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  win.once('ready-to-show', () => { if (QUIET) win.showInactive(); else if (!startedHidden) win.show(); });
  win.webContents.on('did-finish-load', applyTv);
  for (const ev of ['move', 'resize', 'maximize', 'unmaximize', 'restore', 'enter-full-screen', 'leave-full-screen']) win.on(ev, () => { syncPlayer(); syncMulti(); });
  // Orbyt goes to the taskbar while something plays: the picture stays, floating. Windows is still busy putting the
  // window away when it tells us, so the picture moves a moment later.
  win.on('minimize', () => setTimeout(() => {
    if (!playerOpen() || shape === 'float' || !win.isMinimized() || (settings.ui || {})['float.onMinimize'] === false) return;
    floatBack = shape;
    setShape('float', { animate: false });
  }, 0));
  win.on('restore', () => setTimeout(() => {
    if (!playerOpen() || shape !== 'float' || !floatBack || win.isMinimized()) return;
    const to = floatBack; floatBack = null;
    setShape(to === 'full' ? 'full' : dockShape());
  }, 0));
  // Closing Orbyt stops recordings, so ask first.
  win.on('close', (e) => {
    // "Keep Orbyt in the tray": closing only hides the window, so planned recordings still happen
    if ((settings.keepInTray || settings.autoStart) && !quitting && !QUIET) {
      e.preventDefault(); closePlayer(); closeMulti();
      if (win.isFullScreen()) win.setFullScreen(false);
      makeTray(); win.hide(); return;
    }
    if (!recorder.active.size) return;
    const n = recorder.active.size;
    const r = dialog.showMessageBoxSync(win, { type: 'question', buttons: ['Keep recording', 'Stop and quit'], defaultId: 0, cancelId: 0, title: 'Orbyt',
      message: `Orbyt is recording ${n === 1 ? 'a programme' : n + ' programmes'}.`, detail: 'Closing Orbyt stops the recording. What has been recorded so far is kept.' });
    if (r === 0) { e.preventDefault(); quitting = false; } else recorder.stopAll(); // "keep recording" also takes back the wish to quit
  });
  win.on('closed', () => { win = null; if (playerOpen()) closePlayer(); });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  // The window never leaves its own page. Loading that same page again is fine (the page does it after a change of language).
  win.webContents.on('will-navigate', (e, url) => {
    let own = false;
    try { const to = new URL(url), now = new URL(win.webContents.getURL()); own = to.protocol === 'file:' && to.pathname === now.pathname; } catch {}
    if (own) flushUser(); else e.preventDefault();
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  for (const fn of windowFns) fn(win);
}

Menu.setApplicationMenu(null);
// One Orbyt at a time: starting it again brings the open one (maybe hidden in the tray) to the front.
if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', (_e, argv) => {
  if (win) { win.show(); if (win.isMinimized()) win.restore(); win.focus(); }
  for (const fn of argFns) { try { fn(argv || [], true); } catch {} }
});
app.on('before-quit', () => { quitting = true; flushUser(); for (const fn of quitFns) { try { fn(); } catch {} } });
app.whenReady().then(() => {
  serveImages(); for (const fn of readyFns) fn(); createWindow(); initUpdater(); applyRemote(); applyStartup();
  for (const fn of argFns) { try { fn(process.argv, false); } catch {} }
});
app.on('window-all-closed', () => { stopRemote(); mpv.stop(); closeMulti(); recorder.stopAll(); app.quit(); });
