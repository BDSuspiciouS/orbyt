// Fake Stalker / Ministra portal for tests. Fictional content only.
// Usage: node test/mock-stalker.js [port]   (or PORT env, default 8898)
// Module: const { start } = require('./mock-stalker'); const m = await start(0, opts); m.close();
const http = require('http');
const fs = require('fs');
const path = require('path');

const MAC = '00:1A:79:12:34:56';
const PER_PAGE = 14;
const SAMPLE = path.join(__dirname, 'sample.ts');

const A = ['Harbor', 'Velvet', 'Copper', 'Silent', 'Golden', 'Northern', 'Paper', 'Crimson', 'Lunar', 'Wild', 'Amber', 'Hollow'];
const B = ['Lights', 'Tides', 'Orchard', 'Signal', 'Garden', 'Express', 'Harvest', 'Lantern', 'Meadow', 'Compass', 'Echo', 'Bridge'];
const title = (i) => `${A[i % A.length]} ${B[Math.floor(i / A.length + i) % B.length]}`;

function build(port) {
  const base = `http://127.0.0.1:${port}`;
  const genres = [{ id: '*', title: 'All' }, { id: '1', title: 'News' }, { id: '2', title: 'Movies' }, { id: '3', title: 'Kids' }];
  const channels = [];
  for (let i = 1; i <= 20; i++) {
    const g = 1 + (i % 3);
    channels.push({
      id: String(100 + i), name: `Channel ${title(i)}`, number: String(i), tv_genre_id: String(g),
      logo: i % 2 ? `${100 + i}.png` : `/misc/logos/custom/${100 + i}.png`, cmd: `ffrt http://localhost/ch/${100 + i}`,
      xmltv_id: `fake${i}.example`, tv_archive: i % 4 === 0 ? '1' : '0', tv_archive_duration: i % 4 === 0 ? '72' : '0',
    });
  }
  const vodCats = [{ id: '10', title: 'Drama' }, { id: '11', title: 'Comedy' }, { id: '12', title: 'Documentary' }];
  const vodCounts = { 10: 30, 11: 20, 12: 8 };
  const vod = [];
  let vid = 1000;
  for (const c of vodCats) {
    for (let i = 0; i < vodCounts[c.id]; i++, vid++) {
      vod.push({
        id: String(vid), name: `Movie ${title(vid)} (${2000 + (vid % 25)})`, category_id: c.id, cmd: `/media/${vid}.mpg`,
        screenshot_uri: `/screenshots/${vid}.jpg`, description: `A made-up story number ${vid}.`, actors: 'Ann Example, Bo Sample',
        director: 'Cy Fictional', genres_str: c.title, year: String(2000 + (vid % 25)), rating_imdb: String(5 + (vid % 5)),
        added: `2026-0${1 + (vid % 9)}-1${vid % 9} 12:00:00`, time: String(80 + (vid % 40)),
      });
    }
  }
  const serCats = [{ id: '20', title: 'Mini series' }, { id: '21', title: 'Sitcoms' }];
  const series = [];
  for (let i = 0; i < 17; i++) {
    series.push({
      id: String(500 + i), name: `Show ${title(i + 3)}`, category_id: i < 9 ? '20' : '21', screenshot_uri: `/screenshots/s${i}.jpg`,
      description: `A made-up show number ${i}.`, actors: 'Di Pretend', director: 'Ed Invented', genres_str: 'Drama', year: String(2010 + i),
      rating_imdb: '7.5', added: `2026-02-0${1 + (i % 9)} 10:00:00`, is_series: '1',
    });
  }
  const epCmd = (sid, s, e) => `/media/s${sid}-${s}-${e}.mpg`;
  return { base, genres, channels, vodCats, vod, serCats, series, epCmd };
}

function start(port = 8898, opts = {}) {
  const paths = opts.paths || ['/server/load.php', '/stalker_portal/server/load.php'];
  const hasSeries = opts.series !== false;
  const state = { tokens: new Set(), log: [], handshakes: 0, createLinks: [] };
  let data;

  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname.startsWith('/stream/')) return serveStream(req, res);
    if (!paths.includes(u.pathname)) { res.writeHead(404); return res.end('not found'); }
    const q = Object.fromEntries(u.searchParams);
    state.log.push(q);
    const send = (js, status = 200) => {
      res.writeHead(status, { 'Content-Type': 'text/javascript; charset=utf-8' });
      res.end(JSON.stringify({ js }));
    };
    const mac = ((req.headers.cookie || '').match(/(?:^|;\s*)mac=([^;]+)/) || [])[1];
    const macOk = mac && decodeURIComponent(mac).toUpperCase() === MAC;
    if (q.type === 'stb' && q.action === 'handshake') {
      if (!macOk) return send([]);
      const token = Math.random().toString(36).slice(2).toUpperCase().padEnd(32, 'A');
      state.tokens.add(token);
      state.handshakes++;
      return send({ token, random: 'x' });
    }
    const bearer = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!macOk || !state.tokens.has(bearer)) { res.writeHead(401, { 'Content-Type': 'text/plain' }); return res.end('Authorization failed.'); }
    if (opts.dropTokens) { state.tokens.clear(); delete opts.dropTokens; }

    const d = data;
    const { type, action } = q;
    const page = (arr, p) => {
      const n = Math.max(1, parseInt(p, 10) || 1);
      return { total_items: arr.length, max_page_items: PER_PAGE, selected_item: 0, cur_page: n, data: arr.slice((n - 1) * PER_PAGE, n * PER_PAGE) };
    };
    const item = (x) => ({ ...x });

    if (type === 'stb' && action === 'get_profile') return send({ id: '1', name: 'fake', status: 1, mac: MAC, expire_billing_date: '2027-06-30 12:00:00' });
    if (type === 'account_info' && action === 'get_main_info') return send({ mac: MAC, phone: 'December 31, 2027, 12:00 am', status: 'Active' });

    if (type === 'itv') {
      if (action === 'get_genres') return send(d.genres);
      if (action === 'get_all_channels') return opts.noAllChannels ? send({ total_items: 0, data: [] }) : send({ total_items: d.channels.length, data: d.channels });
      if (action === 'get_ordered_list') {
        const list = d.channels.filter((c) => !q.genre || q.genre === '*' || c.tv_genre_id === q.genre);
        return send(page(list, q.p));
      }
      if (action === 'get_short_epg') {
        const size = parseInt(q.size, 10) || 4;
        return send(progsFor(q.ch_id).slice(0, size));
      }
      if (action === 'get_epg_info') {
        const hours = parseInt(q.period, 10) || 3;
        const out = {};
        for (const c of d.channels) out[c.id] = progsFor(c.id, hours);
        return send({ data: out });
      }
      if (action === 'create_link') return linkFor(q.cmd, send);
    }
    if (type === 'tv_archive' && action === 'create_link') return linkFor(q.cmd, send);
    if (type === 'vod') {
      if (action === 'get_categories') return send([{ id: '*', title: 'All' }, ...d.vodCats, ...(hasSeries ? [] : [{ id: '30', title: 'TV Series' }])]);
      if (action === 'get_ordered_list') {
        let list = d.vod;
        if (q.movie_id) list = list.filter((v) => v.id === q.movie_id);
        else if (q.category && q.category !== '*') list = list.filter((v) => v.category_id === q.category);
        return send(page(list.map(item), q.p));
      }
      if (action === 'create_link') return linkFor(q.cmd, send, q.series);
    }
    if (type === 'series') {
      if (!hasSeries) return send([]);
      if (action === 'get_categories') return send([{ id: '*', title: 'All' }, ...d.serCats]);
      if (action === 'get_ordered_list') {
        if (q.movie_id) {
          const s = d.series.find((x) => x.id === q.movie_id);
          if (!s) return send({ total_items: 0, max_page_items: PER_PAGE, data: [] });
          const sid = s.id;
          if (!q.season_id || q.season_id === '0') {
            const seasons = [1, 2].map((n) => ({
              id: `${sid}:${n}`, name: `Season ${n}`, o_name: s.name, description: s.description, actors: s.actors, director: s.director,
              genres_str: s.genres_str, year: s.year, rating_imdb: s.rating_imdb, screenshot_uri: s.screenshot_uri, is_season: '1',
            }));
            return send({ total_items: 2, max_page_items: PER_PAGE, cur_page: 1, data: seasons });
          }
          const n = parseInt(String(q.season_id).split(':')[1], 10) || 1;
          const eps = [1, 2, 3].map((e) => ({
            id: `${sid}:${n}:${e}`, name: `Episode ${e} of ${s.name} S${n}`, series_number: String(e), cmd: d.epCmd(sid, n, e),
            description: `Fake episode ${e}.`, time: '45',
          }));
          return send({ total_items: 3, max_page_items: PER_PAGE, cur_page: 1, data: eps });
        }
        const list = d.series.filter((x) => !q.category || q.category === '*' || x.category_id === q.category);
        return send(page(list, q.p));
      }
    }
    return send([]);

    function progsFor(chId, hours = 4) {
      const hour = Math.floor(Date.now() / 3600000) * 3600;
      const out = [];
      for (let i = 0; i < Math.max(4, hours + 1); i++) {
        const s = hour + i * 3600, e = s + 3600;
        const fmt = (t) => new Date(t * 1000).toISOString().replace('T', ' ').slice(0, 19);
        out.push({
          id: `${chId}${s}`, ch_id: String(chId), name: `Programme ${title(i + parseInt(chId, 10))}`, descr: `Made-up programme ${i}.`,
          time: fmt(s), time_to: fmt(e), start_timestamp: s, stop_timestamp: e, duration: 3600,
        });
      }
      return out;
    }
    function linkFor(cmd, sendFn, series) {
      state.createLinks.push({ cmd, series: series ?? q.series ?? '' });
      const id = (String(cmd).match(/(\d+)/g) || ['0']).join('-');
      return sendFn({ id: '0', cmd: `ffmpeg ${d.base}/stream/${id}.ts`, streamer_id: 0, load: 0, error: '' });
    }
  });

  function serveStream(req, res) {
    let st;
    try { st = fs.statSync(SAMPLE); } catch { res.writeHead(404); return res.end(); }
    const range = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
    let s = 0, e = st.size - 1, code = 200;
    const h = { 'Content-Type': 'video/mp2t', 'Accept-Ranges': 'bytes' };
    if (range) {
      if (range[1] !== '') s = parseInt(range[1], 10);
      if (range[2] !== '') e = Math.min(parseInt(range[2], 10), st.size - 1);
      if (range[1] === '' && range[2] !== '') { s = Math.max(0, st.size - parseInt(range[2], 10)); e = st.size - 1; }
      if (s > e || s >= st.size) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); return res.end(); }
      code = 206;
      h['Content-Range'] = `bytes ${s}-${e}/${st.size}`;
    }
    h['Content-Length'] = e - s + 1;
    res.writeHead(code, h);
    if (req.method === 'HEAD') return res.end();
    const rs = fs.createReadStream(SAMPLE, { start: s, end: e });
    rs.on('error', () => res.destroy());
    res.on('close', () => rs.destroy());
    rs.pipe(res);
  }

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(Number(port), '127.0.0.1', () => {
      const p = server.address().port;
      data = build(p);
      resolve({
        port: p, url: `http://127.0.0.1:${p}`, mac: MAC, state, data,
        close: () => new Promise((r) => { server.closeAllConnections && server.closeAllConnections(); server.close(() => r()); }),
        opts,
      });
    });
  });
}

module.exports = { start, MAC };

if (require.main === module) {
  const port = process.env.PORT || process.argv[2] || 8898;
  start(port).then((m) => console.log(`Mock Stalker portal on ${m.url}/c/  (MAC ${MAC})`));
}
