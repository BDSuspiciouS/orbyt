// Signing in and your accounts: a try-out that says what is wrong in a way the window can explain, what is known
// about each account (never a password), and the lists saved on this PC for when the provider cannot be reached.
const crypto = require('crypto');
const { net, safeStorage } = require('electron');

const typeOf = (a) => a.type || 'xtream';
const hostOf = (link) => { try { return new URL(/^[a-z][\w+.-]*:\/\//i.test(link) ? link : 'http://' + link).host; } catch { return ''; } };

// What the provider clients say, as a reason the window has words for.
function reasonOf(message) {
  const m = String(message || '');
  const http = /error (\d{3})/.exec(m);
  if (http) {
    const n = +http[1];
    if (n === 458 || n === 429) return { code: 'busy' };        // what many servers answer when every screen is taken
    if (n === 404 || n === 405 || n === 410) return { code: 'notfound' };
    return { code: 'server', status: n };
  }
  if (/timed out/i.test(m)) return { code: 'timeout' };
  if (/can't reach/i.test(m)) return { code: net.isOnline() ? 'unreachable' : 'offline' };
  if (/incorrect username/i.test(m)) return { code: 'wrong' };
  if (/refused this MAC/i.test(m)) return { code: 'mac' };
  if (/valid MAC/i.test(m)) return { code: 'macform' };
  if (/refused/i.test(m)) return { code: 'refused' };
  if (/unreadable/i.test(m)) return { code: 'notfound' };
  if (/look like an M3U/i.test(m)) return { code: 'notplaylist' };
  if (/look like a Stalker/i.test(m)) return { code: 'notportal' };
  if (/open the playlist file/i.test(m)) return { code: 'file' };
  if (/invalid url|not valid|server address/i.test(m)) return { code: 'address' };
  return { code: 'other', message: m };
}

exports.register = (ctx) => {
  const { path, fs, DATA } = ctx;
  const PROBE = path.join(DATA, 'cache', 'probe');
  const agent = () => ctx.settings.userAgent;

  // ---------- trying it out ----------
  // Nothing is stored and the account in use stays in use, so the window can still walk away from the answer.
  let read = null; // the playlist that was just read, so signing in does not have to fetch it again
  async function check(input) {
    read = null;
    if (input.type === 'm3u') {
      const { M3u } = require('../m3u');
      const src = String(input.url || '').trim();
      const link = src && !/^https?:\/\//i.test(src) ? 'http://' + src : src;
      const p = new M3u({ type: 'm3u', ...(input.file ? { file: input.file } : { url: link }) }, PROBE, agent);
      const model = await p.ensure(true);
      if (!model.live.length && !model.vod.length && !model.eps.length) return { ok: false, code: 'empty' };
      read = { model, file: path.basename(p.cacheFile), id: crypto.createHash('sha1').update('m3u|' + (input.file || link)).digest('hex').slice(0, 12) };
      return { ok: true };
    }
    if (input.type === 'stalker') {
      const { Stalker } = require('../stalker');
      const info = await new Stalker({ portal: input.portal, mac: input.mac }, PROBE, agent).auth();
      if (info.expires && info.expires < Date.now() - 864e5) return { ok: false, code: 'expired', expires: info.expires };
      return { ok: true };
    }
    const { Xtream } = require('../xtream');
    const x = new Xtream({ server: input.server, username: input.username, password: input.password }, PROBE, agent);
    const r = await x.call({}, 20000);
    const u = r && r.user_info;
    if (!u) return { ok: false, code: r && typeof r === 'object' && !Array.isArray(r) && !('user_info' in r) && !Object.keys(r).length ? 'wrong' : r ? 'notfound' : 'wrong' };
    if (String(u.auth) === '0') return { ok: false, code: 'wrong' };
    const status = String(u.status || '').toLowerCase(), expires = parseInt(u.exp_date, 10) * 1000 || null;
    if (status === 'expired') return { ok: false, code: 'expired', expires };
    if (status && status !== 'active') return { ok: false, code: 'inactive' };
    const max = parseInt(u.max_connections, 10) || 0, now = parseInt(u.active_cons, 10) || 0;
    return { ok: true, full: max > 0 && now >= max ? max : 0 };
  }
  ctx.handle('login.check', async (input = {}) => {
    try { return await check(input || {}); } catch (e) { return { ok: false, ...reasonOf(e.message) }; }
  });
  // Puts the playlist that was just read where the new account looks for it.
  ctx.handle('login.keep', async () => {
    const r = read; read = null;
    if (!r) return false;
    const text = JSON.stringify(r.model);
    for (const dir of [PROBE, path.join(DATA, 'cache', r.id)]) {
      try { await fs.promises.mkdir(dir, { recursive: true }); await fs.promises.writeFile(path.join(dir, r.file), text); } catch {}
    }
    return true;
  });

  // ---------- what is known about each account ----------
  const INFO = path.join(DATA, 'accounts-info.json');
  function stored() {
    try {
      const buf = fs.readFileSync(path.join(DATA, 'accounts.bin'));
      const d = JSON.parse(safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(buf) : buf.toString());
      return Array.isArray(d.list) ? d : { list: [] };
    } catch { return { list: [] }; }
  }
  // After signing in: remember when this account ends, so the list of accounts can say it without asking every provider.
  ctx.handle('login.note', () => {
    if (!ctx.source || !ctx.activeId) return false;
    const i = ctx.source.accountInfo() || {}, all = ctx.readJson(INFO, {}) || {};
    const ids = new Set(stored().list.map((a) => a.id));
    all[ctx.activeId] = { expires: i.expires || null, screens: i.maxConnections || 0 };
    for (const id of Object.keys(all)) if (!ids.has(id)) delete all[id];
    ctx.writeJson(INFO, all);
    return true;
  });
  // For the window: never a password, and no links either (a playlist link often holds one).
  ctx.handle('login.accounts', () => {
    const all = ctx.readJson(INFO, {}) || {}, d = stored();
    return d.list.map((a) => {
      const t = typeOf(a), i = all[a.id] || {};
      const at = t === 'xtream' ? hostOf(a.server) : t === 'stalker' ? hostOf(a.portal) : a.url ? hostOf(a.url) : path.basename(String(a.file || ''));
      return { id: a.id, type: t, at, file: t === 'm3u' && !a.url, user: t === 'xtream' ? String(a.username || '') : '', expires: i.expires || null, screens: i.screens || 0 };
    });
  });

  // ---------- the lists saved on this PC, however old ----------
  ctx.handle('login.saved', async (kind) => {
    const s = ctx.source;
    if (!s || !['live', 'vod', 'series'].includes(kind)) return null;
    const load = async (f) => {
      try { const [st, text] = await Promise.all([fs.promises.stat(f), fs.promises.readFile(f, 'utf8')]); return { at: st.mtimeMs, data: JSON.parse(text) }; } catch { return null; }
    };
    if (s.type === 'm3u') {
      const at = await s.loadSaved();
      return at ? { cats: s.cats[kind] || [], list: s.pub[kind] || [], at } : null;
    }
    // What the provider client already holds is never older than the file (a fresh list is in memory before it is on disk).
    const held = s.mem['list_' + kind], heldCats = s.mem['cat_' + kind];
    if (held && Array.isArray(held.data)) return { cats: (heldCats && Array.isArray(heldCats.data) && heldCats.data) || [], list: held.data, at: held.at || held.t };
    const [cats, list] = await Promise.all([load(s.cacheFile('cat_' + kind)), load(s.cacheFile('list_' + kind))]);
    if (!list || !Array.isArray(list.data)) return null;
    if (s !== ctx.source) return null; // another account was opened while the files were being read
    // the provider client goes on with the same lists until they are fetched again
    s.mem['list_' + kind] = { t: Date.now(), data: list.data, at: list.at };
    if (cats && Array.isArray(cats.data)) s.mem['cat_' + kind] = { t: Date.now(), data: cats.data, at: cats.at };
    // A portal plays a title by the command that came with its list: that is saved next to it. And whether it has
    // catch-up shows in the channels.
    if (s.cmds && kind !== 'series' && !s.cmds[kind]) {
      const c = await load(s.cacheFile('cmd_' + kind));
      if (c && c.data && typeof c.data === 'object' && !Array.isArray(c.data) && !s.cmds[kind]) s.cmds[kind] = c.data;
    }
    if (s.cmds && kind === 'live' && s.caps) s.caps.catchup = list.data.some((x) => x && x.archive);
    return { cats: (cats && cats.data) || [], list: list.data, at: list.at };
  });
};
