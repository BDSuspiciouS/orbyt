// Stalker / Ministra / MAG portal client. Runs in the main process only.
// Exposes the same interface and data shapes as the Xtream provider (src/xtream.js).
const fs = require('fs');
const path = require('path');

const TTL = 6 * 60 * 60 * 1000; // lists are cached for 6 hours
const MAG_UA = 'Mozilla/5.0 (QtEmbedded; U; Linux; C) AppleWebKit/533.3 (KHTML, like Gecko) MAG200 stbapp ver: 2 rev: 250 Safari/533.3';
const MAX_PAGES = 300;
const PAGE_PARALLEL = 4;

const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
const int = (v) => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : 0; };
const yearOf = (...vals) => {
  for (const v of vals) { const m = String(v || '').match(/(19|20)\d{2}/); if (m) return m[0]; }
  return '';
};

function normalizeMac(input) {
  const raw = String(input || '').trim();
  const hex = raw.replace(/[^0-9a-f]/gi, '');
  if (hex.length !== 12 || /[^0-9a-f:.\-\s]/i.test(raw)) throw new Error('Enter a valid MAC address, like 00:1A:79:12:34:56.');
  return hex.toUpperCase().match(/.{2}/g).join(':');
}

// Accepts host, host:port, host/c, host/stalker_portal/c/, full URLs ...
function parsePortal(input) {
  let s = String(input || '').trim();
  if (!s) throw new Error('Enter the portal address.');
  if (!/^https?:\/\//i.test(s)) s = 'http://' + s;
  let u;
  try { u = new URL(s); } catch { throw new Error('That portal address is not valid.'); }
  const segs = u.pathname.split('/').filter(Boolean);
  const ci = segs.findIndex((x) => x.toLowerCase() === 'c');
  const keep = ci >= 0 ? segs.slice(0, ci) : segs.filter((x) => !/\.(php|html?)$/i.test(x));
  const origin = `${u.protocol}//${u.host}`;
  const root = keep.length ? '/' + keep.join('/') : '';
  const cands = [root + '/server/load.php', root + '/portal.php'];
  if (!/stalker_portal$/i.test(root)) cands.push(root + '/stalker_portal/server/load.php');
  cands.push('/stalker_portal/server/load.php', '/server/load.php', '/portal.php');
  return {
    origin, root, host: u.host, portal: origin + root + '/c/',
    candidates: [...new Set(cands)].map((p) => origin + p),
  };
}

async function mapLimit(arr, n, fn) {
  const out = new Array(arr.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, arr.length) }, async () => {
    while (i < arr.length) { const k = i++; out[k] = await fn(arr[k], k); }
  }));
  return out;
}

function parseDate(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number' || /^\d{9,13}$/.test(String(v).trim())) {
    const n = Number(v);
    return n > 1e11 ? n : n * 1000;
  }
  const t = Date.parse(String(v).replace(/(\d{4}-\d{2}-\d{2}) (\d)/, '$1T$2'));
  return Number.isFinite(t) ? t : null;
}

const stripPrefix = (cmd) => String(cmd || '').trim().replace(/^(ffmpeg|ffrt\d?|auto)\s+/i, '').trim();

class Stalker {
  constructor(creds, cacheDir, getUserAgent) {
    creds = creds || {};
    const p = parsePortal(creds.portal);
    this.type = 'stalker';
    this.caps = { vod: true, series: true, catchup: false };
    this.mac = normalizeMac(creds.mac);
    this.p = p;
    this.portal = p.portal;
    this.cacheDir = cacheDir;
    this.getUserAgent = getUserAgent || (() => '');
    this.mem = {};
    this.token = '';
    this.apiBase = '';
    this.epMap = {};
    this.cmds = { live: null, vod: null };
    this.progs = {};
    this.info = null;
    this.account = null;
    fs.mkdirSync(cacheDir, { recursive: true });
  }

  // ---------- headers ----------
  userAgent() { return this.getUserAgent() || MAG_UA; }
  cookie() { return `mac=${this.mac}; stb_lang=en; timezone=Europe/Amsterdam`; }

  getHeaders() { return { userAgent: this.userAgent(), cookie: this.cookie(), referrer: this.portal }; }

  reqHeaders() {
    const h = {
      'User-Agent': this.userAgent(),
      'X-User-Agent': 'Model: MAG250; Link: WiFi',
      Cookie: this.cookie(),
      Referer: this.portal,
      Accept: '*/*',
    };
    if (this.token) h.Authorization = 'Bearer ' + this.token;
    return h;
  }

  async http(url, timeout) {
    let res;
    try {
      res = await fetch(url, { headers: this.reqHeaders(), signal: AbortSignal.timeout(timeout) });
    } catch (e) {
      const err = new Error(e.name === 'TimeoutError' ? 'The portal is not responding (timed out).' : "Can't reach the portal. Is the address correct?");
      err.net = e.name === 'TimeoutError' ? 'timeout' : 'down';
      throw err;
    }
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch {}
    return { status: res.status, text, json };
  }

  query(params) {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...params, JsHttpRequest: '1-xml' })) q.set(k, v == null ? '' : String(v));
    return q.toString();
  }

  // ---------- handshake / auth ----------
  async tryHandshake(base) {
    this.token = '';
    let r;
    try { r = await this.http(`${base}?${this.query({ type: 'stb', action: 'handshake', token: '' })}`, 15000); }
    catch (e) { return { state: e.net }; }
    if (r.status === 401 || r.status === 403) return { state: 'refused' };
    if (!r.json || typeof r.json !== 'object' || !('js' in r.json)) return { state: 'nojson' };
    const js = r.json.js;
    const token = js && typeof js === 'object' && !Array.isArray(js) ? String(js.token || '') : '';
    return token ? { state: 'ok', token } : { state: 'refused' };
  }

  async handshake() {
    if (!this.apiBase) {
      const seen = {};
      for (const base of this.p.candidates) {
        const r = await this.tryHandshake(base);
        seen[r.state] = (seen[r.state] || 0) + 1;
        if (r.state === 'ok') { this.apiBase = base; this.token = r.token; return; }
      }
      if (seen.refused) throw new Error('The portal refused this MAC address.');
      if (seen.nojson) throw new Error("This address doesn't look like a Stalker portal.");
      if (seen.timeout && !seen.down) throw new Error('The portal is not responding (timed out).');
      throw new Error("Can't reach the portal. Is the address correct?");
    }
    const r = await this.tryHandshake(this.apiBase);
    if (r.state !== 'ok') {
      if (r.state === 'refused') throw new Error('The portal refused this MAC address.');
      throw new Error(r.state === 'timeout' ? 'The portal is not responding (timed out).' : "Can't reach the portal. Is the address correct?");
    }
    this.token = r.token;
  }

  // One shared re-handshake, even when several requests fail at the same time.
  rehandshake(failedToken) {
    if (this.token && this.token !== failedToken) return Promise.resolve();
    if (!this.hsPromise) {
      this.hsPromise = this.handshake().finally(() => { this.hsPromise = null; });
    }
    return this.hsPromise;
  }

  async api(params, timeout = 45000, retried = false) {
    if (!this.token) await this.rehandshake('');
    const used = this.token;
    const r = await this.http(`${this.apiBase}?${this.query(params)}`, timeout);
    const js = r.json && r.json.js;
    const bad = r.status === 401 || r.status === 403 || !r.json || js == null || js === false || js === '';
    if (bad && !retried) {
      this.token = '';
      await this.rehandshake(used);
      return this.api(params, timeout, true);
    }
    if (bad) {
      if (r.status === 401 || r.status === 403) throw new Error('The portal rejected the request (sign-in expired).');
      if (r.status >= 500) throw new Error(`Portal returned error ${r.status}.`);
      return null;
    }
    return js;
  }

  async auth() {
    this.token = '';
    this.apiBase = '';
    await this.handshake();
    let profile = null;
    try {
      profile = await this.api({
        type: 'stb', action: 'get_profile', hd: '1', num_banks: '2', stb_type: 'MAG250', client_type: 'STB',
        image_version: '218', video_out: 'hdmi', auth_second_step: '1', hw_version: '1.7-BD-00',
        not_valid_token: '0', api_signature: '262', ver: 'ImageDescription: 0.2.18-r14-pub-250; ImageDate: Fri Jan 15 15:20:44 EET 2016',
      }, 20000, true);
    } catch (e) { if (e.net) throw e; }
    let acc = null;
    try { acc = await this.api({ type: 'account_info', action: 'get_main_info' }, 20000, true); } catch {}
    this.info = { profile: profile && typeof profile === 'object' ? profile : {}, account: acc && typeof acc === 'object' ? acc : {} };
    return this.accountInfo();
  }

  accountInfo() {
    const a = (this.info && this.info.account) || {};
    const pr = (this.info && this.info.profile) || {};
    let expires = null;
    for (const v of [a.end_date, a.expire_billing_date, a.phone, pr.expire_billing_date, pr.end_date]) {
      const t = parseDate(v);
      if (t) { expires = t; break; }
    }
    const st = typeof a.status === 'string' && a.status && !/^\d+$/.test(a.status) ? a.status : 'Active';
    return {
      username: this.mac, status: st, expires, trial: false, maxConnections: 0, activeConnections: 0,
      formats: [], server: this.p.host, timezone: '', type: 'stalker',
    };
  }

  // ---------- cache ----------
  cacheFile(name) { return path.join(this.cacheDir, name + '.json'); }

  readCache(name, force) {
    if (!force && this.mem[name] && Date.now() - this.mem[name].t < TTL) return this.mem[name].data;
    if (force) return null;
    try {
      const f = this.cacheFile(name);
      const st = fs.statSync(f);
      if (Date.now() - st.mtimeMs > TTL) return null;
      const data = JSON.parse(fs.readFileSync(f, 'utf8'));
      this.mem[name] = { t: st.mtimeMs, data };
      return data;
    } catch { return null; }
  }

  writeCache(name, data) {
    this.mem[name] = { t: Date.now(), data };
    const f = this.cacheFile(name);
    fs.writeFile(f + '.tmp', JSON.stringify(data), (err) => { if (!err) fs.rename(f + '.tmp', f, () => {}); });
  }

  async cached(name, force, loader) {
    const hit = this.readCache(name, force);
    if (hit) return hit;
    const data = await loader();
    // A provider in trouble sometimes answers with nothing at all. This session shows what it said, but the list
    // saved on disk (what Orbyt falls back on without a connection) keeps the last answer that had something in it.
    if (Array.isArray(data) && !data.length && /^(list|cat)_/.test(name) && this.savedSome(name)) { this.mem[name] = { t: Date.now(), data }; return data; }
    this.writeCache(name, data);
    return data;
  }
  savedSome(name) { try { return fs.statSync(this.cacheFile(name)).size > 2; } catch { return false; } }

  // ---------- helpers ----------
  abs(u) {
    u = String(u || '').trim();
    if (!u) return '';
    if (/^https?:\/\//i.test(u)) return u;
    if (u.startsWith('//')) return 'http:' + u;
    if (u.startsWith('/')) return this.p.origin + u;
    return `${this.p.origin}${this.p.root}/misc/logos/320/${u}`;
  }

  absImg(u) {
    u = String(u || '').trim();
    if (!u) return '';
    if (/^https?:\/\//i.test(u)) return u;
    if (u.startsWith('//')) return 'http:' + u;
    return this.p.origin + (u.startsWith('/') ? '' : '/') + u;
  }

  async pagedAll(type, extra) {
    const q = (p) => ({ type, action: 'get_ordered_list', ...extra, p: String(p) });
    const first = await this.api(q(1));
    const items = (first && !Array.isArray(first) && first.data) || [];
    if (!items.length) return [];
    const total = int(first.total_items);
    const per = int(first.max_page_items) || items.length;
    const pages = Math.min(MAX_PAGES, per ? Math.ceil(total / per) : 1);
    if (pages <= 1) return items;
    const nums = [];
    for (let p = 2; p <= pages; p++) nums.push(p);
    const rest = await mapLimit(nums, PAGE_PARALLEL, async (p) => {
      const r = await this.api(q(p));
      return (r && !Array.isArray(r) && r.data) || [];
    });
    return items.concat(...rest);
  }

  async seriesCats() {
    try {
      const r = await this.api({ type: 'series', action: 'get_categories' });
      return Array.isArray(r) && r.length ? r : null;
    } catch (e) { if (e.net) throw e; return null; }
  }

  mapCats(r) {
    return (Array.isArray(r) ? r : [])
      .filter((c) => String(c.id) !== '*')
      .map((c) => ({ id: String(c.id), name: String(c.title || c.name || '').trim() }));
  }

  categories(kind, force) {
    return this.cached('cat_' + kind, force, async () => {
      if (kind === 'live') return this.mapCats(await this.api({ type: 'itv', action: 'get_genres' }));
      if (kind === 'vod') return this.mapCats(await this.api({ type: 'vod', action: 'get_categories' }));
      const sc = await this.seriesCats();
      if (sc) return this.mapCats(sc);
      const vc = this.mapCats(await this.api({ type: 'vod', action: 'get_categories' }));
      return vc.filter((c) => /series|show|tv|serie/i.test(c.name));
    });
  }

  // ---------- lists ----------
  async list(kind, force) {
    const items = await this.cached('list_' + kind, force, () => this.loadList(kind));
    if (kind === 'live') this.caps.catchup = items.some((x) => x.archive);
    return items;
  }

  async loadList(kind) {
    if (kind === 'live') {
      let raw = [];
      try {
        const r = await this.api({ type: 'itv', action: 'get_all_channels' }, 120000);
        raw = (r && !Array.isArray(r) ? r.data : r) || [];
      } catch (e) { if (e.net) throw e; }
      if (!raw.length) {
        const genres = await this.categories('live');
        const parts = await mapLimit(genres, 2, (g) => this.pagedAll('itv', { genre: g.id, sortby: 'number' }));
        raw = [].concat(...parts);
      }
      const cmds = {};
      const seen = new Set();
      const out = [];
      for (const x of raw) {
        const id = int(x.id);
        if (!id || seen.has(id)) continue;
        seen.add(id);
        if (x.cmd) cmds[id] = String(x.cmd);
        let days = int(x.tv_archive_duration);
        if (days > 30) days = Math.ceil(days / 24);
        const archive = int(x.tv_archive) || (x.archive && String(x.archive) !== '0' ? 1 : 0);
        out.push({
          id, num: int(x.number), name: String(x.name || '').trim(), logo: this.abs(x.logo),
          cat: String(x.tv_genre_id ?? ''), epg: x.xmltv_id || '', archive, archiveDays: archive ? days : 0,
        });
      }
      this.cmds.live = cmds;
      this.writeCache('cmd_live', cmds);
      return out;
    }
    if (kind === 'vod') {
      const cats = await this.categories('vod');
      const cmds = {};
      const out = [];
      const seen = new Set();
      for (const c of cats) {
        const raw = await this.pagedAll('vod', { category: c.id, sortby: 'added' });
        for (const x of raw) {
          const id = int(x.id);
          if (!id || seen.has(id)) continue;
          seen.add(id);
          if (x.cmd) cmds[id] = String(x.cmd);
          out.push({
            id, name: String(x.name || '').trim(), poster: this.absImg(x.screenshot_uri || x.cover), cat: c.id,
            rating: num(x.rating_imdb || x.rating_kinopoisk || x.rating), added: Math.floor((parseDate(x.added) || 0) / 1000),
            ext: 'mp4', year: yearOf(x.year, x.name),
          });
        }
      }
      this.cmds.vod = cmds;
      this.writeCache('cmd_vod', cmds);
      return out;
    }
    // series
    const sc = await this.seriesCats();
    if (!sc) return [];
    const out = [];
    const seen = new Set();
    for (const c of this.mapCats(sc)) {
      const raw = await this.pagedAll('series', { category: c.id, sortby: 'added' });
      for (const x of raw) {
        const id = int(x.id);
        if (!id || seen.has(id)) continue;
        seen.add(id);
        out.push({
          id, name: String(x.name || '').trim(), poster: this.absImg(x.screenshot_uri || x.cover), cat: c.id,
          rating: num(x.rating_imdb || x.rating_kinopoisk || x.rating), added: Math.floor((parseDate(x.added) || 0) / 1000),
          genre: x.genres_str || '', year: yearOf(x.year, x.name),
        });
      }
    }
    return out;
  }

  // ---------- details ----------
  async vodInfo(id) {
    const r = await this.api({ type: 'vod', action: 'get_ordered_list', movie_id: id, p: '1' });
    const data = (r && !Array.isArray(r) && r.data) || [];
    const x = data.find((d) => String(d.id) === String(id)) || data[0] || {};
    if (x.cmd) { this.cmds.vod = this.cmds.vod || {}; this.cmds.vod[id] = String(x.cmd); }
    return {
      id, name: String(x.name || '').trim(), ext: 'mp4', poster: this.absImg(x.screenshot_uri || x.cover), backdrop: '',
      plot: x.description || '', cast: x.actors || '', director: x.director || '',
      genre: x.genres_str || '', year: yearOf(x.year, x.name), rating: num(x.rating_imdb || x.rating_kinopoisk || x.rating),
      duration: int(x.time) * 60 || int(x.duration) || 0, trailer: '',
    };
  }

  async seriesInfo(id) {
    const sid = int(id);
    const r = await this.api({ type: 'series', action: 'get_ordered_list', movie_id: sid, season_id: '0', episode_id: '0', p: '1' });
    const entries = (r && !Array.isArray(r) && r.data) || [];
    const head = entries[0] || {};
    let listItem = null;
    const mem = this.mem.list_series && this.mem.list_series.data;
    if (mem) listItem = mem.find((s) => s.id === sid) || null;
    const seasons = [];
    let idx = 0;
    for (const s of entries) {
      idx++;
      const parts = String(s.id || '').split(':');
      let n = int(s.season_number) || (parts.length > 1 ? int(parts[parts.length - 1]) : 0) || int(String(s.name || '').match(/\d+/)) || idx;
      let eps = [];
      if (Array.isArray(s.series) && s.series.length) {
        eps = s.series.map((e) => ({ num: int(e), title: `Episode ${int(e)}`, cmd: s.cmd, raw: {} }));
      } else {
        const er = await this.api({ type: 'series', action: 'get_ordered_list', movie_id: sid, season_id: String(s.id), episode_id: '0', p: '1' });
        const edata = (er && !Array.isArray(er) && er.data) || [];
        eps = edata.map((e, i) => {
          const ep = String(e.id || '').split(':');
          return {
            num: int(e.series_number) || int(e.episode_number) || (ep.length > 2 ? int(ep[ep.length - 1]) : 0) || int(String(e.name || '').match(/\d+/)) || i + 1,
            title: String(e.name || '').trim(), cmd: e.cmd || s.cmd, raw: e,
          };
        });
      }
      const list = eps.map((e) => {
        const eid = sid * 100000 + Math.min(n, 99) * 1000 + Math.min(e.num, 999);
        this.epMap[eid] = { cmd: e.cmd, series: e.num };
        return {
          id: eid, season: n, episode: e.num, title: e.title || `Episode ${e.num}`, ext: 'mp4',
          plot: e.raw.description || '', image: this.absImg(e.raw.screenshot_uri || ''),
          duration: int(e.raw.time) * 60 || int(e.raw.duration) || 0, rating: num(e.raw.rating_imdb || e.raw.rating),
        };
      }).sort((a, b) => a.episode - b.episode);
      if (list.length) seasons.push({ number: n, name: String(s.name || '').trim() || `Season ${n}`, cover: this.absImg(s.screenshot_uri || ''), episodes: list });
    }
    seasons.sort((a, b) => a.number - b.number);
    return {
      id, name: head.o_name || head.series_name || (listItem && listItem.name) || '',
      poster: this.absImg(head.screenshot_uri || '') || (listItem && listItem.poster) || '', backdrop: '',
      plot: head.description || '', cast: head.actors || '', director: head.director || '',
      genre: head.genres_str || (listItem && listItem.genre) || '', year: yearOf(head.year) || (listItem && listItem.year) || '',
      rating: num(head.rating_imdb || head.rating_kinopoisk || head.rating), trailer: '', seasons,
    };
  }

  // ---------- EPG ----------
  mapProg(p) {
    const start = int(p.start_timestamp) * 1000 || parseDate(p.time) || 0;
    const end = int(p.stop_timestamp) * 1000 || parseDate(p.time_to) || 0;
    return { title: String(p.name || '').trim(), desc: String(p.descr || p.description || '').trim(), start, end };
  }

  async shortEpg(id, limit = 4) {
    const r = await this.api({ type: 'itv', action: 'get_short_epg', ch_id: id, size: limit }, 15000);
    const raw = Array.isArray(r) ? r : (r && r.data) || [];
    this.progs[id] = raw.map((p) => ({ ...this.mapProg(p), id: p.id }));
    return raw.map((p) => this.mapProg(p)).filter((p) => p.end > Date.now() - 60000).sort((a, b) => a.start - b.start).slice(0, limit);
  }

  async epgRange(ids, fromMs, toMs) {
    const hours = Math.max(1, Math.min(168, Math.ceil((toMs - Date.now()) / 3600000)));
    const r = await this.api({ type: 'itv', action: 'get_epg_info', period: hours }, 60000);
    const data = (r && !Array.isArray(r) ? r.data : null) || {};
    const want = ids == null ? null : new Set(ids.map(String));
    const out = {};
    for (const [chId, list] of Object.entries(data)) {
      if (want && !want.has(String(chId))) continue;
      if (!Array.isArray(list)) continue;
      this.progs[chId] = list.map((p) => ({ ...this.mapProg(p), id: p.id }));
      out[chId] = list.map((p) => this.mapProg(p)).filter((p) => p.end > fromMs && p.start < toMs).sort((a, b) => a.start - b.start);
    }
    if (want) for (const id of want) if (!out[id]) out[id] = [];
    return out;
  }

  // ---------- playback ----------
  async loadCmds(kind) {
    if (this.cmds[kind]) return this.cmds[kind];
    const hit = this.readCache('cmd_' + kind, false);
    if (hit) { this.cmds[kind] = hit; return hit; }
    if (kind === 'live') { await this.list('live', true); return this.cmds.live || {}; }
    return {};
  }

  async createLink(type, cmd, series) {
    const r = await this.api({ type, action: 'create_link', cmd, series: series == null ? '' : series, forced_storage: 'undefined', disable_ad: '0', download: '0' }, 20000);
    const link = r && !Array.isArray(r) ? stripPrefix(r.cmd) : '';
    if (!link) throw new Error('The portal did not return a stream link.');
    return /^https?:\/\//i.test(link) ? link : this.abs(link);
  }

  async streamUrl(type, id, ext, liveFormat) {
    if (type === 'live') {
      const cmds = await this.loadCmds('live');
      const cmd = cmds[id] || `ffrt http://localhost/ch/${id}`;
      return this.createLink('itv', cmd);
    }
    if (type === 'vod') {
      const cmds = await this.loadCmds('vod');
      return this.createLink('vod', cmds[id] || `/media/${id}.mpg`);
    }
    id = int(id);
    let ep = this.epMap[id];
    if (!ep) { await this.seriesInfo(Math.floor(id / 100000)); ep = this.epMap[id]; }
    if (!ep) throw new Error('That episode is not available on this portal.');
    return this.createLink('vod', ep.cmd, ep.series);
  }

  // Best effort: needs the programme id from the portal's EPG; returns null when it cannot be resolved.
  async catchupUrl(id, startMs, durationMin) {
    try {
      const ch = (await this.list('live')).find((x) => x.id === int(id));
      if (!ch || !ch.archive) return null;
      let progs = this.progs[id];
      const find = () => (progs || []).find((p) => p.id && startMs >= p.start - 90000 && startMs < p.end);
      let p = find();
      if (!p) { try { await this.shortEpg(id, 20); } catch {} progs = this.progs[id]; p = find(); }
      if (!p) return null;
      return await this.createLink('tv_archive', `auto /media/${p.id}.mpg`);
    } catch { return null; }
  }
}

module.exports = { Stalker, normalizeMac };
