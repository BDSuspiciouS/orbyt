// Xtream Codes API client. Runs in the main process only, so credentials never reach the UI.
const fs = require('fs');
const path = require('path');

const TTL = 6 * 60 * 60 * 1000; // lists are cached for 6 hours

function normalizeServer(input) {
  let s = String(input || '').trim();
  if (!s) throw new Error('Enter a server address.');
  if (!/^https?:\/\//i.test(s)) s = 'http://' + s;
  const u = new URL(s);
  return `${u.protocol}//${u.host}`;
}

// Accepts a full M3U / get.php link and pulls server, username and password out of it.
function parseM3uLink(input) {
  try {
    const u = new URL(String(input).trim());
    const username = u.searchParams.get('username');
    const password = u.searchParams.get('password');
    if (username && password) return { server: `${u.protocol}//${u.host}`, username, password };
  } catch {}
  return null;
}

const b64 = (s) => {
  if (!s) return '';
  try { return Buffer.from(s, 'base64').toString('utf8'); } catch { return s; }
};
const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
const int = (v) => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : 0; };
const yearOf = (...vals) => {
  for (const v of vals) { const m = String(v || '').match(/(19|20)\d{2}/); if (m) return m[0]; }
  return '';
};
const catOf = (x) => String(x.category_id ?? (Array.isArray(x.category_ids) ? x.category_ids[0] : '') ?? '');

class Xtream {
  constructor({ server, username, password }, cacheDir, getUserAgent) {
    this.server = normalizeServer(server);
    this.username = username;
    this.password = password;
    this.cacheDir = cacheDir;
    this.getUserAgent = getUserAgent || (() => '');
    this.mem = {};
    this.type = 'xtream';
    this.caps = { vod: true, series: true, catchup: true };
    fs.mkdirSync(cacheDir, { recursive: true });
  }

  apiUrl(params = {}) {
    const q = new URLSearchParams({ username: this.username, password: this.password, ...params });
    return `${this.server}/player_api.php?${q}`;
  }

  async call(params = {}, timeout = 45000) {
    const headers = {};
    const ua = this.getUserAgent();
    if (ua) headers['User-Agent'] = ua;
    let res;
    try {
      res = await fetch(this.apiUrl(params), { headers, signal: AbortSignal.timeout(timeout) });
    } catch (e) {
      if (e.name === 'TimeoutError') throw new Error('The server is not responding (timed out).');
      throw new Error("Can't reach the server. Is the address correct?");
    }
    if (res.status === 401 || res.status === 403) throw new Error('Sign-in was refused by the server.');
    if (!res.ok) throw new Error(`Server returned error ${res.status}.`);
    const text = await res.text();
    if (!text.trim()) return null;
    try { return JSON.parse(text); } catch { throw new Error('The server returned an unreadable response.'); }
  }

  async auth() {
    const r = await this.call({}, 20000);
    if (!r || !r.user_info || String(r.user_info.auth) === '0') throw new Error('Incorrect username or password.');
    const st = String(r.user_info.status || '').toLowerCase();
    if (st && st !== 'active') throw new Error(`Account is not active (status: ${r.user_info.status}).`);
    this.info = r;
    return this.accountInfo();
  }

  accountInfo() {
    const u = (this.info && this.info.user_info) || {};
    const s = (this.info && this.info.server_info) || {};
    return {
      username: u.username || this.username,
      status: u.status || '',
      expires: u.exp_date ? int(u.exp_date) * 1000 : null,
      trial: String(u.is_trial) === '1',
      maxConnections: int(u.max_connections),
      activeConnections: int(u.active_cons),
      formats: u.allowed_output_formats || [],
      server: this.server,
      timezone: s.timezone || '',
      type: 'xtream',
    };
  }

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

  categories(kind, force) {
    const action = { live: 'get_live_categories', vod: 'get_vod_categories', series: 'get_series_categories' }[kind];
    return this.cached('cat_' + kind, force, async () => {
      const r = (await this.call({ action })) || [];
      return (Array.isArray(r) ? r : []).map((c) => ({ id: String(c.category_id), name: String(c.category_name || '').trim() }));
    });
  }

  list(kind, force) {
    return this.cached('list_' + kind, force, async () => {
      if (kind === 'live') {
        const r = (await this.call({ action: 'get_live_streams' }, 120000)) || [];
        return r.map((x) => ({
          id: int(x.stream_id), num: int(x.num), name: String(x.name || '').trim(), logo: x.stream_icon || '',
          cat: catOf(x), epg: x.epg_channel_id || '', archive: int(x.tv_archive), archiveDays: int(x.tv_archive_duration),
        }));
      }
      if (kind === 'vod') {
        const r = (await this.call({ action: 'get_vod_streams' }, 180000)) || [];
        return r.map((x) => ({
          id: int(x.stream_id), name: String(x.name || '').trim(), poster: x.stream_icon || '', cat: catOf(x),
          rating: num(x.rating), added: int(x.added), ext: x.container_extension || 'mp4', year: yearOf(x.year, x.release_date, x.name),
        }));
      }
      const r = (await this.call({ action: 'get_series' }, 180000)) || [];
      return r.map((x) => ({
        id: int(x.series_id), name: String(x.name || '').trim(), poster: x.cover || '', cat: catOf(x),
        rating: num(x.rating), added: int(x.last_modified), genre: x.genre || '', year: yearOf(x.releaseDate, x.release_date, x.name),
      }));
    });
  }

  async vodInfo(id) {
    const r = (await this.call({ action: 'get_vod_info', vod_id: id })) || {};
    const i = r.info || {};
    const bd = Array.isArray(i.backdrop_path) ? i.backdrop_path[0] : i.backdrop_path;
    return {
      id, name: (r.movie_data && r.movie_data.name) || i.name || '',
      ext: (r.movie_data && r.movie_data.container_extension) || 'mp4',
      poster: i.movie_image || i.cover_big || '', backdrop: bd || '',
      plot: i.plot || i.description || '', cast: i.cast || i.actors || '', director: i.director || '',
      genre: i.genre || '', year: yearOf(i.releasedate, i.release_date), rating: num(i.rating),
      duration: int(i.duration_secs) || 0, trailer: i.youtube_trailer || '',
    };
  }

  async seriesInfo(id) {
    const r = (await this.call({ action: 'get_series_info', series_id: id })) || {};
    const i = r.info || {};
    const bd = Array.isArray(i.backdrop_path) ? i.backdrop_path[0] : i.backdrop_path;
    let eps = r.episodes || {};
    if (Array.isArray(eps)) {
      // Some panels return an array of arrays, or a flat array.
      const flat = eps.flat();
      eps = {};
      for (const e of flat) (eps[e.season] = eps[e.season] || []).push(e);
    }
    const seasons = Object.keys(eps).map((k) => int(k)).sort((a, b) => a - b).map((n) => {
      const meta = (r.seasons || []).find((s) => int(s.season_number) === n) || {};
      const list = (eps[n] || eps[String(n)] || []).map((e) => {
        const ei = e.info || {};
        return {
          id: int(e.id), season: n, episode: int(e.episode_num), title: String(e.title || '').trim(),
          ext: e.container_extension || 'mp4', plot: ei.plot || '', image: ei.movie_image || ei.cover_big || '',
          duration: int(ei.duration_secs) || 0, rating: num(ei.rating),
        };
      }).sort((a, b) => a.episode - b.episode);
      return { number: n, name: meta.name || `Season ${n}`, cover: meta.cover || meta.cover_big || '', episodes: list };
    }).filter((s) => s.episodes.length);
    return {
      id, name: i.name || '', poster: i.cover || '', backdrop: bd || '', plot: i.plot || '', cast: i.cast || '',
      director: i.director || '', genre: i.genre || '', year: yearOf(i.releaseDate, i.release_date), rating: num(i.rating),
      trailer: i.youtube_trailer || '', seasons,
    };
  }

  async shortEpg(id, limit = 4) {
    const r = await this.call({ action: 'get_short_epg', stream_id: id, limit }, 15000);
    const list = (r && r.epg_listings) || [];
    return list.map((p) => ({
      title: b64(p.title), desc: b64(p.description),
      start: int(p.start_timestamp) * 1000 || Date.parse(p.start), end: int(p.stop_timestamp) * 1000 || Date.parse(p.end),
    })).filter((p) => p.end > Date.now() - 60000).sort((a, b) => a.start - b.start);
  }

  // Full guide for a set of channels between two moments (for the TV guide grid).
  async epgRange(ids, from, to) {
    const out = {};
    const one = async (id) => {
      try {
        const r = await this.call({ action: 'get_simple_data_table', stream_id: id }, 20000);
        out[id] = ((r && r.epg_listings) || []).map((p) => ({
          title: b64(p.title), desc: b64(p.description),
          start: int(p.start_timestamp) * 1000 || Date.parse(p.start), end: int(p.stop_timestamp) * 1000 || Date.parse(p.end),
          archive: String(p.has_archive) === '1',
        })).filter((p) => p.end > from && p.start < to).sort((a, b) => a.start - b.start);
      } catch { /* left out of the answer: "this channel did not answer" is not the same as "no guide" */ }
    };
    const queue = [...ids];
    await Promise.all(Array.from({ length: Math.min(6, queue.length) }, async () => { while (queue.length) await one(queue.shift()); }));
    return out;
  }

  // Catch-up ("timeshift") link for a programme that already aired. Xtream wants the start in the server's time zone.
  catchupUrl(id, startMs, durationMin) {
    const tz = (this.info && this.info.server_info && this.info.server_info.timezone) || undefined;
    let parts;
    try { parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(startMs)).map((x) => [x.type, x.value])); }
    catch { parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(startMs)).map((x) => [x.type, x.value])); }
    const stamp = `${parts.year}-${parts.month}-${parts.day}:${parts.hour}-${parts.minute}`;
    const u = encodeURIComponent(this.username), p = encodeURIComponent(this.password);
    return `${this.server}/timeshift/${u}/${p}/${Math.max(1, Math.ceil(durationMin))}/${stamp}/${id}.ts`;
  }

  getHeaders() { return {}; }

  // The whole guide at once (xmltv.php), for searching programmes. Cached on disk for 6 hours by loadXmltv.
  async guideAll(from, to) {
    const live = await this.list('live');
    const byEpg = new Map();
    for (const c of live) if (c.epg) { const k = c.epg.toLowerCase(); (byEpg.get(k) || byEpg.set(k, []).get(k)).push(c.id); }
    if (!this.guideP || Date.now() - this.guideT > 30 * 60000) {
      const { loadXmltv } = require('./xmltv');
      const q = new URLSearchParams({ username: this.username, password: this.password });
      this.guideT = Date.now();
      this.guideP = loadXmltv(`${this.server}/xmltv.php?${q}`, { cacheFile: path.join(this.cacheDir, 'xmltv.json'), getUserAgent: this.getUserAgent, channelIds: [...byEpg.keys()] })
        .catch((e) => { this.guideP = null; throw e; });
    }
    const { byId } = await this.guideP;
    const out = {};
    for (const [k, progs] of Object.entries(byId)) {
      const ids = byEpg.get(k.toLowerCase()); if (!ids) continue;
      const list = progs.filter((p) => p.end > from && p.start < to);
      for (const id of ids) out[id] = list;
    }
    return out;
  }

  streamUrl(type, id, ext, liveFormat = 'ts') {
    const u = encodeURIComponent(this.username), p = encodeURIComponent(this.password);
    if (type === 'live') return `${this.server}/live/${u}/${p}/${id}.${liveFormat === 'm3u8' ? 'm3u8' : 'ts'}`;
    if (type === 'vod') return `${this.server}/movie/${u}/${p}/${id}.${ext || 'mp4'}`;
    return `${this.server}/series/${u}/${p}/${id}.${ext || 'mp4'}`;
  }
}

module.exports = { Xtream, normalizeServer, parseM3uLink };
