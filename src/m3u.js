// M3U playlist + XMLTV guide provider. Same interface and data shapes as src/xtream.js, so the app can use either.
// Runs in the main process only.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { loadXmltv } = require('./xmltv');
const { streamOk, localOk, guideOk } = require('./safe');

const TTL = 6 * 60 * 60 * 1000; // parsed playlist + guide are cached for 6 hours
const DEFAULT_UA = 'Orbyt/1.x';
const UNCAT = 'Uncategorised';
const MODEL_VERSION = 2; // 2: entries the player must never open are left out (src/safe.js)
const VOD_EXT = new Set(['mp4', 'mkv', 'avi', 'mov', 'm4v', 'wmv', 'webm', 'mpg', 'mpeg']);

const int = (v) => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : 0; };
const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
const yearOf = (...vals) => {
  for (const v of vals) { const m = String(v || '').match(/(?:^|\D)((?:19|20)\d{2})(?!\d)/); if (m) return m[1]; }
  return '';
};
const pad = (n, l = 2) => String(n).padStart(l, '0');

// 31-bit FNV-1a: positive, stable integer ids.
function fnv(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  h = (h >>> 0) & 0x7fffffff;
  return h || 1;
}
function uniqueId(set, h) {
  while (set.has(h)) h = ((h + 1) & 0x7fffffff) || 1;
  set.add(h);
  return h;
}

// ---------- parsing ----------

// "#EXTINF:" payload: `-1 tvg-id="x" group-title="y",Channel name`. Single pass, no regex.
function parseExtinf(line) {
  const attrs = {};
  const n = line.length;
  let i = 0, name = '';
  while (i < n) { const c = line.charCodeAt(i); if (c === 32 || c === 44 || c === 9) break; i++; } // duration
  while (i < n) {
    let c = line.charCodeAt(i);
    if (c === 32 || c === 9) { i++; continue; }
    if (c === 44) { name = line.slice(i + 1).trim(); break; }
    const ks = i;
    while (i < n) { c = line.charCodeAt(i); if (c === 61 || c === 32 || c === 44 || c === 9) break; i++; }
    if (line.charCodeAt(i) !== 61) continue;
    const key = line.slice(ks, i).toLowerCase();
    i++;
    let val;
    c = line.charCodeAt(i);
    if (c === 34) {
      const e = line.indexOf('"', i + 1);
      if (e < 0) { val = line.slice(i + 1); i = n; } else { val = line.slice(i + 1, e); i = e + 1; }
    } else {
      const vs = i;
      while (i < n) { c = line.charCodeAt(i); if (c === 32 || c === 44 || c === 9) break; i++; }
      val = line.slice(vs, i);
    }
    if (key) attrs[key] = val;
  }
  return { attrs, name };
}

const EP_RE = /(?:^|[\s._\-\[(])S(\d{1,3})[\s._-]{0,2}E(\d{1,4})(?!\d)|(?:^|[\s._\-\[(])(\d{1,2})x(\d{2,3})(?![\dxpi])/i;

function cleanShow(s) {
  s = s.replace(/[._]+/g, ' ').replace(/\s+/g, ' ').replace(/^[\s\-:|]+|[\s\-:|]+$/g, '');
  return s;
}

// "Show Name S01 E02" / "S01E02" / "1x02" -> { show, season, episode, title } or null
function matchEpisode(title) {
  const t = title.length > 300 ? title.slice(0, 300) : title;
  const m = EP_RE.exec(t);
  if (!m) return null;
  const show = cleanShow(t.slice(0, m.index));
  if (!show) return null;
  const season = int(m[1] !== undefined ? m[1] : m[3]);
  const episode = int(m[2] !== undefined ? m[2] : m[4]);
  const rest = t.slice(m.index + m[0].length).replace(/[._]+/g, ' ').replace(/^[\s\-:|]+|[\s\-:|]+$/g, '');
  return { show, season, episode, title: rest };
}

function extOf(url) {
  const q = url.search(/[?#]/);
  const p = q < 0 ? url : url.slice(0, q);
  const d = p.lastIndexOf('.');
  if (d > p.lastIndexOf('/') && d >= 0) {
    const e = p.slice(d + 1).toLowerCase();
    if (e.length >= 2 && e.length <= 5 && /^[a-z0-9]+$/.test(e)) return e;
  }
  return '';
}

function nameFromUrl(url) {
  const q = url.search(/[?#]/);
  const p = q < 0 ? url : url.slice(0, q);
  const s = p.slice(p.lastIndexOf('/') + 1);
  try { return decodeURIComponent(s) || url; } catch { return s || url; }
}

function typeFromAttr(t) {
  t = String(t || '').toLowerCase();
  if (t === 'movie' || t === 'movies' || t === 'vod' || t === 'film') return 'vod';
  if (t === 'series' || t === 'serie' || t === 'show' || t === 'episode' || t === 'tvshow') return 'series';
  if (t === 'live' || t === 'tv' || t === 'channel') return 'live';
  return '';
}

// Whole playlist text -> compact model that is cached as JSON.
// opts.local: the playlist is a file the user opened from this PC, so its entries may be files on this PC too.
function parsePlaylist(text, opts) {
  const local = !!(opts && opts.local);
  let skipped = 0;
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const len = text.length;
  const groups = new Map();
  const live = [], vod = [], eps = [];
  const idsL = new Set(), idsV = new Set(), idsE = new Set();
  const showCount = new Map();
  let epgUrl = '';
  let pending = null, ua = '', rf = '', grp = '';
  let pos = 0, liveN = 0;

  while (pos < len) {
    let nl = text.indexOf('\n', pos);
    if (nl < 0) nl = len;
    let s = pos, end = nl;
    pos = nl + 1;
    while (s < end && text.charCodeAt(s) <= 32) s++;
    while (end > s && text.charCodeAt(end - 1) <= 32) end--;
    if (s >= end) continue;

    if (text.charCodeAt(s) === 35) { // '#'
      if (text.startsWith('#EXTINF:', s)) {
        pending = parseExtinf(text.slice(s + 8, end));
      } else if (text.startsWith('#EXTM3U', s)) {
        if (!epgUrl) {
          const h = parseExtinf(text.slice(s + 7, end)).attrs;
          const u = h['url-tvg'] || h['x-tvg-url'] || h['tvg-url'] || '';
          const first = u.split(',')[0].trim();
          if (guideOk(first, local)) epgUrl = first; // never a share on another computer, or a file named by a list from the internet
        }
      } else if (text.startsWith('#EXTVLCOPT:', s)) {
        const o = text.slice(s + 11, end);
        const eq = o.indexOf('=');
        if (eq > 0) {
          const k = o.slice(0, eq).trim().toLowerCase(), v = o.slice(eq + 1).trim();
          if (k === 'http-user-agent') ua = v;
          else if (k === 'http-referrer' || k === 'http-referer') rf = v;
        }
      } else if (text.startsWith('#EXTGRP:', s)) {
        grp = text.slice(s + 8, end).trim();
      }
      continue;
    }

    // A stream URL line.
    const url = text.slice(s, end);
    // Only what the player may open. A line that is an option for the player, a share on another computer or one of
    // the player's own pseudo addresses is left out of the list (src/safe.js says why).
    if (!(streamOk(url) || (local && localOk(url)))) { skipped++; pending = null; ua = ''; rf = ''; grp = ''; continue; }
    const a = pending ? pending.attrs : {};
    const tn = (a['tvg-name'] || '').trim();
    let name = pending ? pending.name : '';
    if (!name) name = tn || nameFromUrl(url);
    const logo = a['tvg-logo'] || a['tvg_logo'] || a['logo'] || '';
    const group = (a['group-title'] || grp || '').trim() || UNCAT;
    const cat = String(fnv(group));
    if (!groups.has(cat)) groups.set(cat, group);

    // Classify.
    let kind = typeFromAttr(a['tvg-type'] || a['type']);
    let strict = !!kind;
    let ep = null;
    if (!kind) {
      if (url.indexOf('/movie/') >= 0) { kind = 'vod'; strict = true; }
      else if (url.indexOf('/series/') >= 0) { kind = 'series'; strict = true; }
      else if (url.indexOf('/live/') >= 0) { kind = 'live'; strict = true; }
      else {
        const e = extOf(url);
        kind = VOD_EXT.has(e) ? 'vod' : 'live';
      }
    }
    if (!strict) { ep = matchEpisode(name); if (ep) kind = 'series'; }
    else if (kind === 'series') ep = matchEpisode(name);

    const ext = extOf(url);
    if (kind === 'live') {
      liveN++;
      const archiveType = (a['catchup'] || a['catchup-type'] || '').trim().toLowerCase();
      const cu = archiveType === '0' || archiveType === 'none' ? '' : archiveType;
      const cs = a['catchup-source'] || '';
      const days = int(a['catchup-days'] || a['timeshift'] || a['tvg-rec']);
      const archive = cu || cs || days ? 1 : 0;
      const it = {
        id: uniqueId(idsL, fnv(url)), num: int(a['tvg-chno'] || a['channel-number']) || liveN, name, logo, cat,
        epg: (a['tvg-id'] || '').trim() || tn, archive, archiveDays: archive ? days || 7 : 0, url,
      };
      if (tn) it.tn = tn;
      if (cu) it.cu = cu;
      if (cs) it.cs = cs;
      if (ua) it.ua = ua;
      if (rf) it.rf = rf;
      live.push(it);
    } else if (kind === 'vod') {
      const it = {
        id: uniqueId(idsV, fnv(url)), name, poster: logo, cat, rating: num(a['tvg-rating'] || a['rating']), added: 0,
        ext: ext || 'mp4', year: yearOf(a['tvg-year'], a['year'], name), url,
      };
      if (ua) it.ua = ua;
      if (rf) it.rf = rf;
      vod.push(it);
    } else {
      let show, season, episode, title;
      if (ep) { show = ep.show; season = ep.season; episode = ep.episode; title = ep.title; }
      else {
        show = cleanShow(name) || name; season = 1; title = '';
        const key = show.toLowerCase();
        episode = (showCount.get(key) || 0) + 1;
        showCount.set(key, episode);
      }
      const it = {
        id: uniqueId(idsE, fnv(url)), show, season, episode, title, url, ext: ext || 'mp4', image: logo, cat,
        year: yearOf(a['tvg-year'], a['year'], show),
      };
      if (ua) it.ua = ua;
      if (rf) it.rf = rf;
      eps.push(it);
    }
    pending = null; ua = ''; rf = ''; grp = '';
  }
  return { v: MODEL_VERSION, epgUrl, skipped, groups: Object.fromEntries(groups), live, vod, eps };
}

const showKey = (s) => s.toLowerCase().replace(/\s+/g, ' ').trim();

// ---------- catch-up ----------

function substitute(tpl, startMs, durSec, nowMs) {
  const d = new Date(startMs);
  return tpl.replace(/\$?\{([A-Za-z]+)(?::(\d+))?\}/g, (m, k, arg) => {
    switch (k) {
      case 'utc': case 'start': case 'timestamp': return String(Math.floor(startMs / 1000));
      case 'lutc': case 'now': return String(Math.floor(nowMs / 1000));
      case 'duration': return String(arg ? Math.floor(durSec / int(arg)) : durSec);
      case 'durationmin': return String(Math.round(durSec / 60));
      case 'offset': return String(Math.floor((nowMs - startMs) / 1000));
      case 'Y': return pad(d.getUTCFullYear(), 4);
      case 'm': return pad(d.getUTCMonth() + 1);
      case 'd': return pad(d.getUTCDate());
      case 'H': return pad(d.getUTCHours());
      case 'M': return pad(d.getUTCMinutes());
      case 'S': return pad(d.getUTCSeconds());
      default: return m;
    }
  });
}

const XC_LIVE_RE = /^(https?:\/\/[^/]+)\/(?:live\/)?([^/?#]+)\/([^/?#]+)\/(\d+)(\.[A-Za-z0-9]+)?(?:[?#].*)?$/;

// ---------- provider ----------

class M3u {
  constructor(creds, cacheDir, getUserAgent) {
    this.creds = creds || {};
    this.type = 'm3u';
    this.cacheDir = cacheDir;
    this.getUserAgent = getUserAgent || (() => '');
    this.caps = { vod: true, series: true, catchup: false };
    const c = this.creds;
    let src = String(c.url || '').trim();
    this.file = '';
    if (/^file:/i.test(src)) { this.file = require('url').fileURLToPath(src); src = ''; }
    if (!src && !this.file && c.file) this.file = String(c.file).trim();
    this.url = src;
    if (!this.url && !this.file) throw new Error('Enter a playlist link or choose a playlist file.');
    if (this.file && !localOk(this.file)) throw new Error('Orbyt reads a playlist from a link, or from a file on a drive of this PC.');
    if (this.url && !/^https?:\/\//i.test(this.url)) this.url = 'http://' + this.url;
    this.source = this.url || this.file;
    this.key = crypto.createHash('sha1').update(this.source).digest('hex').slice(0, 12);
    this.model = null;
    this.loadedAt = 0;
    this.loading = null;
    this._epg = null; this._epgP = null; this._epgFail = 0;
    fs.mkdirSync(cacheDir, { recursive: true });
  }

  // ----- loading + cache -----
  get cacheFile() { return path.join(this.cacheDir, `m3u_${this.key}.json`); }

  readCache() {
    try {
      const st = fs.statSync(this.cacheFile);
      if (Date.now() - st.mtimeMs > TTL) return null;
      const m = JSON.parse(fs.readFileSync(this.cacheFile, 'utf8'));
      if (!m || m.v !== MODEL_VERSION) return null;
      return m;
    } catch { return null; }
  }

  writeCache(m) {
    const f = this.cacheFile;
    fs.writeFile(f + '.tmp', JSON.stringify(m), (err) => { if (!err) fs.rename(f + '.tmp', f, () => {}); });
  }

  // The playlist as it was last saved on this PC, however old. Orbyt shows it at once when it starts and fetches a
  // fresh one behind what you are looking at. Says when it was saved, or 0 when there is nothing it can use.
  async loadSaved() {
    if (this.model) return this.savedAt || this.loadedAt;
    try {
      const [st, text] = await Promise.all([fs.promises.stat(this.cacheFile), fs.promises.readFile(this.cacheFile, 'utf8')]);
      const m = JSON.parse(text);
      if (!m || m.v !== MODEL_VERSION || !Array.isArray(m.live) || !Array.isArray(m.vod) || !Array.isArray(m.eps)) return 0;
      if (this.model) return this.savedAt || this.loadedAt; // a fresh one came in while the file was being read
      this.setModel(m);
      this.savedAt = st.mtimeMs;
      return this.savedAt;
    } catch { return 0; }
  }

  async download() {
    let buf;
    if (this.url) {
      try {
        const ua = this.getUserAgent() || DEFAULT_UA;
        const res = await fetch(this.url, { headers: { 'User-Agent': ua }, signal: AbortSignal.timeout(120000), redirect: 'follow' });
        if (!res.ok) throw Object.assign(new Error('http'), { status: res.status });
        buf = Buffer.from(await res.arrayBuffer());
      } catch (e) {
        if (e.status) {
          if (e.status === 401 || e.status === 403) throw new Error('The playlist server refused access.');
          throw new Error(`The playlist server returned error ${e.status}.`);
        }
        if (e.name === 'TimeoutError') throw new Error('The playlist server is not responding (timed out).');
        throw new Error("Can't reach the playlist. Is the link correct?");
      }
    } else {
      try { buf = await fs.promises.readFile(this.file); }
      catch { throw new Error("Can't open the playlist file. Does it still exist?"); }
    }
    if (buf.length > 1 && buf[0] === 0x1f && buf[1] === 0x8b) {
      try { buf = zlib.gunzipSync(buf); } catch { throw new Error("This doesn't look like an M3U playlist."); }
    }
    let text;
    if (buf.length > 1 && buf[0] === 0xff && buf[1] === 0xfe) text = buf.toString('utf16le');
    else text = buf.toString('utf8');
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    const head = text.slice(0, 4096);
    if (head.indexOf('#EXTM3U') < 0 && head.indexOf('#EXTINF') < 0) throw new Error("This doesn't look like an M3U playlist.");
    return parsePlaylist(text, { local: !this.url });
  }

  async ensure(force) {
    if (this.loading) return this.loading;
    const fresh = this.model && Date.now() - this.loadedAt < TTL;
    if (fresh && (!force || (this.downloaded && Date.now() - this.loadedAt < 3000))) return this.model;
    this.loading = (async () => {
      let m = force ? null : this.readCache();
      this.downloaded = false;
      if (!m) { m = await this.download(); this.downloaded = true; this.writeCache(m); }
      this.setModel(m);
      this.savedAt = 0;
      return m;
    })().finally(() => { this.loading = null; });
    return this.loading;
  }

  setModel(m) {
    this.model = m;
    this.loadedAt = Date.now();
    this._epg = null; this._epgP = null; this._epgFail = 0;
    const liveMap = new Map(), vodMap = new Map(), epMap = new Map();
    for (const x of m.live) liveMap.set(x.id, x);
    for (const x of m.vod) vodMap.set(x.id, x);
    for (const x of m.eps) epMap.set(x.id, x);

    // Group episodes into series.
    const shows = new Map();
    const idsS = new Set();
    for (const e of m.eps) {
      const k = showKey(e.show);
      let s = shows.get(k);
      if (!s) {
        s = { id: uniqueId(idsS, fnv(k)), name: e.show, poster: '', cat: e.cat, year: '', eps: [] };
        shows.set(k, s);
      }
      if (!s.poster && e.image) s.poster = e.image;
      if (!s.year && e.year) s.year = e.year;
      s.eps.push(e);
    }
    const seriesMap = new Map();
    for (const s of shows.values()) seriesMap.set(s.id, s);

    this.liveMap = liveMap; this.vodMap = vodMap; this.epMap = epMap; this.seriesMap = seriesMap;
    this.pub = {
      live: m.live.map((x) => ({ id: x.id, num: x.num, name: x.name, logo: x.logo, cat: x.cat, epg: x.epg, archive: x.archive, archiveDays: x.archiveDays })),
      vod: m.vod.map((x) => ({ id: x.id, name: x.name, poster: x.poster, cat: x.cat, rating: x.rating, added: x.added, ext: x.ext, year: x.year })),
      series: [...shows.values()].map((s) => ({ id: s.id, name: s.name, poster: s.poster, cat: s.cat, rating: 0, added: 0, genre: '', year: s.year })),
    };
    const catsOf = (arr) => {
      const seen = new Set(), out = [];
      for (const x of arr) if (!seen.has(x.cat)) { seen.add(x.cat); out.push({ id: x.cat, name: m.groups[x.cat] || UNCAT }); }
      return out;
    };
    this.cats = { live: catsOf(this.pub.live), vod: catsOf(this.pub.vod), series: catsOf(this.pub.series) };
    this.caps = { vod: m.vod.length > 0, series: m.eps.length > 0, catchup: m.live.some((x) => x.archive) };
  }

  // ----- public API -----
  async auth() {
    await this.ensure(false);
    return this.accountInfo();
  }

  accountInfo() {
    let host = '', name = '';
    if (this.url) { try { host = new URL(this.url).host; } catch { host = this.url; } }
    else name = path.basename(this.file);
    return {
      username: this.creds.name || host || name, status: 'Active', expires: null, trial: false,
      maxConnections: 0, activeConnections: 0, formats: [], server: host || 'Local file', timezone: '', type: 'm3u',
    };
  }

  async categories(kind, force) {
    await this.ensure(force);
    return this.cats[kind] ? this.cats[kind].map((c) => ({ ...c })) : [];
  }

  async list(kind, force) {
    await this.ensure(force);
    return this.pub[kind] || [];
  }

  async vodInfo(id) {
    await this.ensure(false);
    const v = this.vodMap.get(Number(id));
    if (!v) throw new Error('Movie not found in the playlist.');
    return {
      id: v.id, name: v.name, ext: v.ext, poster: v.poster, backdrop: '', plot: '', cast: '', director: '', genre: '',
      year: v.year, rating: v.rating || 0, duration: 0, trailer: '',
    };
  }

  async seriesInfo(id) {
    await this.ensure(false);
    const s = this.seriesMap.get(Number(id));
    if (!s) throw new Error('Series not found in the playlist.');
    const bySeason = new Map();
    for (const e of s.eps) {
      if (!bySeason.has(e.season)) bySeason.set(e.season, []);
      bySeason.get(e.season).push({
        id: e.id, season: e.season, episode: e.episode, title: e.title || `Episode ${e.episode}`, ext: e.ext,
        plot: '', image: e.image || '', duration: 0, rating: 0,
      });
    }
    const seasons = [...bySeason.keys()].sort((a, b) => a - b).map((n) => ({
      number: n, name: `Season ${n}`, cover: '', episodes: bySeason.get(n).sort((a, b) => a.episode - b.episode),
    }));
    return {
      id: s.id, name: s.name, poster: s.poster, backdrop: '', plot: '', cast: '', director: '', genre: '',
      year: s.year, rating: 0, trailer: '', seasons,
    };
  }

  entry(type, id) {
    const n = Number(id);
    const map = type === 'live' ? this.liveMap : type === 'vod' ? this.vodMap : this.epMap;
    return map ? map.get(n) : undefined;
  }

  async streamUrl(type, id) {
    await this.ensure(false);
    const e = this.entry(type, id);
    if (!e) throw new Error('That item is no longer in the playlist.');
    if (!(streamOk(e.url) || (!this.url && localOk(e.url)))) throw new Error('Orbyt does not open this kind of address.');
    return e.url;
  }

  getHeaders(type, id) {
    const e = this.entry(type, id);
    const h = {};
    if (e && e.ua) h.userAgent = e.ua;
    if (e && e.rf) h.referrer = e.rf;
    return h;
  }

  catchupUrl(id, startMs, durationMin) {
    const ch = this.entry('live', id);
    if (!ch || !ch.archive) return null;
    const mode = ch.cu || '';
    const now = Date.now();
    const durSec = Math.max(1, Math.round(durationMin * 60));
    const url = ch.url;
    if (ch.cs && mode !== 'shift' && mode !== 'timeshift' && mode !== 'xc') {
      const res = substitute(ch.cs, startMs, durSec, now);
      if (mode === 'append' || !/^[a-z][a-z0-9+.\-]*:\/\//i.test(res)) return url + res;
      return res;
    }
    if (mode === 'shift' || mode === 'timeshift') {
      return `${url}${url.indexOf('?') >= 0 ? '&' : '?'}utc=${Math.floor(startMs / 1000)}&lutc=${Math.floor(now / 1000)}`;
    }
    if (mode === 'xc' || mode === '' || mode === 'default') {
      const m = XC_LIVE_RE.exec(url);
      if (m) {
        const d = new Date(startMs); // Xtream timeshift URLs use the server's local time
        const stamp = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}:${pad(d.getHours())}-${pad(d.getMinutes())}`;
        return `${m[1]}/timeshift/${m[2]}/${m[3]}/${Math.max(1, Math.round(durationMin))}/${stamp}/${m[4]}${m[5] || '.ts'}`;
      }
    }
    return null;
  }

  // ----- guide -----
  get epgSource() { return String(this.creds.epgUrl || '').trim() || (this.model && this.model.epgUrl) || ''; }

  async guide() {
    await this.ensure(false);
    if (this._epg && Date.now() - this._epg.t < TTL) return this._epg.byId;
    if (this._epgP) return this._epgP;
    if (this._epgFail && Date.now() - this._epgFail < 10 * 60 * 1000) return {};
    const src = this.epgSource;
    if (!src) return {};
    const ids = new Set();
    for (const c of this.model.live) {
      if (c.epg) ids.add(c.epg.toLowerCase());
      if (c.tn) ids.add(c.tn.toLowerCase());
    }
    this._epgP = loadXmltv(src, {
      cacheFile: path.join(this.cacheDir, `epg_${this.key}.json`), getUserAgent: () => this.getUserAgent() || DEFAULT_UA, channelIds: ids,
    }).then((r) => { this._epg = { t: Date.now(), byId: r.byId }; return r.byId; })
      .catch(() => { this._epgFail = Date.now(); return {}; })
      .finally(() => { this._epgP = null; });
    return this._epgP;
  }

  progs(byId, ch) {
    const a = ch.epg ? byId[ch.epg.toLowerCase()] : null;
    if (a && a.length) return a;
    const b = ch.tn ? byId[ch.tn.toLowerCase()] : null;
    return b || [];
  }

  async shortEpg(id, limit = 4) {
    const byId = await this.guide();
    const ch = this.entry('live', id);
    if (!ch) return [];
    const now = Date.now();
    return this.progs(byId, ch).filter((p) => p.end > now).slice(0, limit).map((p) => ({ title: p.title, desc: p.desc, start: p.start, end: p.end }));
  }

  async epgRange(ids, fromMs, toMs) {
    const byId = await this.guide();
    const out = {};
    for (const id of ids || []) {
      const ch = this.entry('live', id);
      if (!ch) { out[id] = []; continue; }
      out[id] = this.progs(byId, ch).filter((p) => p.end > fromMs && p.start < toMs).map((p) => ({ title: p.title, desc: p.desc, start: p.start, end: p.end }));
    }
    return out;
  }
}

module.exports = { M3u, parsePlaylist, parseExtinf, matchEpisode, fnv };
