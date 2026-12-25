// Local fake Xtream Codes server for testing Orbyt and for making screenshots.
// Everything here is fictional: channel names, titles and artwork are generated.
// Login: server http://127.0.0.1:8899, user "test", password "test".
const http = require('http');
const fs = require('fs');
const path = require('path');

const SAMPLE = path.join(__dirname, 'sample.ts');
const HOST = 'http://127.0.0.1:8899';
const b64 = (s) => Buffer.from(String(s == null ? '' : s)).toString('base64');
const now = Math.floor(Date.now() / 1000);
const pick = (arr, i) => arr[(((Number.isFinite(i) ? i : 0) % arr.length) + arr.length) % arr.length];
const hash = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

const PALETTES = [
  ['#1b1446', '#6d4bff', '#ff7ac6'], ['#04223a', '#0fb5d6', '#e8f7ff'], ['#2a0b12', '#e2364f', '#ffb35c'],
  ['#0b2617', '#1fbf73', '#e6ff9b'], ['#1a1a1a', '#f2b33d', '#fff1c9'], ['#0d1030', '#3a66ff', '#9fe0ff'],
  ['#2b0f2e', '#b23cff', '#ffd1f7'], ['#14222b', '#ff8a3d', '#ffe0c2'], ['#081a1f', '#22d1c3', '#c9fff7'],
  ['#25121f', '#ff4f7b', '#ffd0dc'],
];

// ---------- fictional catalog ----------
const CHANNELS = [
  ['Aurora One', 'General'], ['Aurora Two', 'General'], ['Northline TV', 'General'], ['Metro 24', 'News'], ['Globe News', 'News'],
  ['Vista Sports', 'Sports'], ['Vista Sports 2', 'Sports'], ['Arena Live', 'Sports'], ['Goal TV', 'Sports'], ['Cinema Prime', 'Movies'],
  ['Cinema Classic', 'Movies'], ['Nightscreen', 'Movies'], ['Kids Planet', 'Kids'], ['Toon Harbor', 'Kids'], ['Pulse Music', 'Music'],
  ['Wave FM TV', 'Music'], ['Discover Earth', 'Documentary'], ['Wild Frontier', 'Documentary'], ['History Lane', 'Documentary'],
  ['Taste Kitchen', 'Lifestyle'], ['Home & Living', 'Lifestyle'], ['Motor Max', 'Sports'], ['Comedy Club', 'General'], ['Retro Gold', 'General'],
];
const LIVE_CATS = ['General', 'News', 'Sports', 'Movies', 'Kids', 'Music', 'Documentary', 'Lifestyle'];
const SHOWS = {
  General: ['Morning Brew', 'The Late Hour', 'Family Quiz', 'City Stories', 'Weekend Live'], News: ['World Today', 'Newsroom', 'Market Watch', 'The Briefing', 'Night Report'],
  Sports: ['Matchday Live', 'Champions Night', 'Grand Prix', 'Tennis Open', 'Goal Rush'], Movies: ['Feature Premiere', 'Midnight Thriller', 'Classic Cinema', 'Action Block', 'Indie Gems'],
  Kids: ['Robo Friends', 'Ocean Pals', 'Sky Rangers', 'Doodle Time', 'Space Cadets'], Music: ['Top 40', 'Unplugged', 'Retro Hits', 'Live Session', 'Night Grooves'],
  Documentary: ['Planet Deep', 'Ancient Roads', 'Wild Coast', 'Machines', 'Frozen Worlds'], Lifestyle: ['Street Food', 'Dream Homes', 'Garden Days', 'Bake Off Local', 'Travel Light'],
};
const MOVIE_A = ['The Last', 'Neon', 'Silent', 'Midnight', 'Crimson', 'Hidden', 'Northern', 'Broken', 'Golden', 'Electric', 'Distant', 'Fallen', 'Wild', 'Paper', 'Iron'];
const MOVIE_B = ['Horizon', 'Tides', 'Orbit', 'Harbor', 'Signal', 'Empire', 'Echoes', 'Garden', 'Frontier', 'Letters', 'Skyline', 'Run', 'Hearts', 'Machine', 'Summer'];
const VOD_CATS = ['Action', 'Drama', 'Comedy', 'Thriller', 'Sci-Fi', 'Animation', 'Documentary', 'Family', 'Romance', '4K UHD'];
const SER_A = ['Blue', 'Night', 'Cold', 'Glass', 'Velvet', 'Black', 'Paper', 'Lost', 'Salt', 'Quiet'];
const SER_B = ['District', 'Harbour', 'Files', 'Valley', 'Crown', 'Signal', 'House', 'Line', 'Kingdom', 'Witness'];
const SER_CATS = ['Drama', 'Crime', 'Comedy', 'Sci-Fi', 'Documentary'];

// Extra categories the way many real providers name them: a country prefix and noisy channel names.
const XCATS = [['NL', 'ALGEMEEN'], ['NL', 'SPORT'], ['DE', 'UNTERHALTUNG'], ['DE', 'SPORT'], ['UK', 'GENERAL'], ['UK', 'KIDS'], ['FR', 'GÉNÉRAL']];
const XNAMES = ['Kanaal Een', 'Kanaal Twee', 'Sportzone', 'Studio Max', 'Rivier TV'];
const live = [];
for (let r = 0; r < 4; r++) CHANNELS.forEach(([name, cat], i) => {
  const n = r * CHANNELS.length + i + 1;
  live.push({ num: n, name: r ? `${name} ${['HD', 'FHD', 'UHD'][r - 1]}` : name, stream_id: n, stream_icon: `${HOST}/img/logo/${encodeURIComponent(name)}.svg?v=2`, category_id: String(LIVE_CATS.indexOf(cat) + 1), epg_channel_id: 'ch' + n, tv_archive: n % 4 === 0 ? 1 : 0, tv_archive_duration: 7 });
});
XCATS.forEach(([cc, cat], ci) => XNAMES.forEach((nm, j) => ['HD 8K ◉ rec', 'FHD', 'SD (backup)'].forEach((q, k) => {
  if (k && j > 2) return;
  const n = 500 + ci * 20 + j * 3 + k;
  live.push({ num: n, name: `${cc}▌ ${nm} ${cc === 'NL' ? '' : cc + ' '}${q}`, stream_id: n, stream_icon: `${HOST}/img/logo/${encodeURIComponent(nm)}.svg?v=2`, category_id: String(100 + ci), epg_channel_id: 'x' + (500 + ci * 20 + j * 3), tv_archive: j === 0 ? 1 : 0, tv_archive_duration: 3 });
})));
function sched(id) {
  const ch = live.find((x) => x.stream_id === id) || live[0];
  const shows = SHOWS[LIVE_CATS[+ch.category_id - 1]] || SHOWS.Sports.concat(SHOWS.General);
  const base = Math.floor(Date.now() / 1000 / 3600) * 3600 - 2 * 86400;
  const out = []; let t = base, i = 0;
  while (t < base + 4 * 86400) { const len = [30, 45, 60, 90, 120][(id + i) % 5] * 60; out.push({ title: pick(shows, id + i), start: t, stop: t + len, archive: ch.tv_archive && t + len < Date.now() / 1000 }); t += len; i++; }
  return out;
}
const xmlEsc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const xmlTime = (t) => new Date(t * 1000).toISOString().replace(/[-:T]/g, '').slice(0, 14) + ' +0000';
const vod = [];
for (let i = 1; i <= 240; i++) {
  const title = `${pick(MOVIE_A, i * 7)} ${pick(MOVIE_B, i * 3 + (i >> 3))}${i > 225 ? ' II' : ''}`;
  vod.push({ num: i, name: title, stream_id: 100000 + i, stream_icon: `${HOST}/img/poster/m${i}.svg?v=2&t=${encodeURIComponent(title)}`, rating: (5.8 + (hash(title) % 36) / 10).toFixed(1), added: String(now - i * 5400), category_id: String((i % VOD_CATS.length) + 1), container_extension: i % 3 ? 'mkv' : 'mp4', year: String(1998 + (hash(title) % 28)) });
}
const series = [];
for (let i = 1; i <= 90; i++) {
  const title = `${pick(SER_A, i * 3)} ${pick(SER_B, i * 7 + (i >> 2))}`;
  series.push({ num: i, name: title, series_id: 5000 + i, cover: `${HOST}/img/poster/s${i}.svg?v=2&t=${encodeURIComponent(title)}`, plot: 'A gripping story told over several seasons.', genre: `${pick(SER_CATS, i)}, Thriller`, releaseDate: `${2012 + (i % 14)}-01-01`, last_modified: String(now - i * 7200), rating: (6.5 + (hash(title) % 30) / 10).toFixed(1), category_id: String((i % SER_CATS.length) + 1) });
}

// ---------- generated artwork ----------
function posterSvg(title, seed) {
  const [bg, a, c] = pick(PALETTES, seed);
  const words = title.split(' ');
  const r = 80 + (seed % 70), cx = 60 + (seed % 180), cy = 120 + (seed % 160);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="600" viewBox="0 0 400 600">
<defs><linearGradient id="g" x1="0" y1="0" x2="0.4" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${bg}"/></linearGradient>
<radialGradient id="r" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="${c}" stop-opacity=".95"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>
<linearGradient id="f" x1="0" y1="0" x2="0" y2="1"><stop offset=".45" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".85"/></linearGradient></defs>
<rect width="400" height="600" fill="url(#g)"/>
<circle cx="${cx * 1.4}" cy="${cy * 1.3}" r="${r * 2.2}" fill="url(#r)"/>
<path d="M0 ${430 - (seed % 60)} Q 200 ${360 + (seed % 90)} 400 ${410 - (seed % 40)} L400 600 L0 600 Z" fill="${bg}" opacity=".75"/>
<path d="M0 ${470 - (seed % 30)} Q 220 ${420 + (seed % 50)} 400 ${470} L400 600 L0 600 Z" fill="#000" opacity=".35"/>
<rect width="400" height="600" fill="url(#f)"/>
${words.map((w, k) => `<text x="32" y="${520 - (words.length - 1 - k) * 44}" font-family="Segoe UI Variable Display, Segoe UI, sans-serif" font-weight="800" font-size="40" fill="#fff" letter-spacing="-.5">${w.toUpperCase()}</text>`).join('')}
<rect x="32" y="545" width="56" height="4" rx="2" fill="${c}"/>
</svg>`;
}
function logoSvg(name) {
  const seed = hash(name), [, a, c] = pick(PALETTES, seed);
  const parts = name.split(' ');
  const mark = (parts[0][0] + (parts[1] ? parts[1][0] : parts[0][1])).toUpperCase();
  return `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${c}"/></linearGradient></defs>
<rect x="36" y="24" width="128" height="128" rx="${seed % 2 ? 64 : 34}" fill="url(#g)"/>
<text x="100" y="109" text-anchor="middle" font-family="Segoe UI, sans-serif" font-weight="900" font-size="58" fill="#fff">${mark}</text>
<text x="100" y="188" text-anchor="middle" font-family="Segoe UI, sans-serif" font-weight="800" font-size="24" fill="#fff" letter-spacing="1">${parts[0].toUpperCase()}</text>
</svg>`;
}

// ---------- API ----------
function api(q) {
  if (q.get('username') !== 'test' || q.get('password') !== 'test') return { user_info: { auth: 0 } };
  switch (q.get('action')) {
    case null: return { user_info: { auth: 1, username: 'demo', status: 'Active', exp_date: String(now + 86400 * 180), is_trial: '0', active_cons: '0', max_connections: '2', allowed_output_formats: ['m3u8', 'ts'] }, server_info: { timezone: 'Europe/Amsterdam' } };
    case 'get_live_categories': return LIVE_CATS.map((n, i) => ({ category_id: String(i + 1), category_name: n })).concat(XCATS.map(([cc, n], i) => ({ category_id: String(100 + i), category_name: `${cc}▌ ${n}` })));
    case 'get_vod_categories': return VOD_CATS.map((n, i) => ({ category_id: String(i + 1), category_name: n }));
    case 'get_series_categories': return SER_CATS.map((n, i) => ({ category_id: String(i + 1), category_name: n }));
    case 'get_live_streams': return live;
    case 'get_vod_streams': return vod;
    case 'get_series': return series;
    case 'get_vod_info': {
      const m = vod.find((x) => x.stream_id === +q.get('vod_id')) || vod[0];
      // every 7th movie comes without any details, like many real providers (tests the TMDB fallback)
      if (m.stream_id % 7 === 0) return { info: {}, movie_data: { stream_id: m.stream_id, name: m.name, container_extension: m.container_extension } };
      return { info: { plot: 'When a signal from the edge of the map reaches a small coastal town, an unlikely crew sets out to find where it came from, and what it wants.', cast: 'Mara Ellison, Theo Brandt, Ines Calder, Jonah Reyes', director: 'Lena Voss', genre: 'Adventure, Drama', releasedate: `${m.year}-05-01`, duration_secs: 6840, rating: m.rating, backdrop_path: [m.stream_icon] }, movie_data: { stream_id: m.stream_id, name: m.name, container_extension: m.container_extension } };
    }
    case 'get_series_info': {
      const id = +q.get('series_id');
      const s = series.find((x) => x.series_id === id) || series[0];
      const episodes = {};
      const EP = ['Pilot', 'The Arrival', 'Undertow', 'Glass Walls', 'Night Shift', 'Paper Trail', 'Crossing', 'Low Tide', 'The Witness', 'Endgame'];
      for (let n = 1; n <= 3; n++) episodes[n] = Array.from({ length: 8 }, (_, e) => ({ id: String(id * 100 + n * 10 + e + 1), episode_num: e + 1, title: pick(EP, e + n * 3), container_extension: 'mkv', season: n, info: { duration_secs: 2700 + (e % 3) * 300, plot: 'Old loyalties are tested when a new lead points somewhere nobody expected.', movie_image: `${HOST}/img/poster/e${id}${n}${e}.svg?t=${encodeURIComponent(s.name)}` } }));
      return { seasons: [1, 2, 3].map((n) => ({ season_number: n, name: `Season ${n}` })), info: { name: s.name, cover: s.cover, plot: 'In a city that never quite sleeps, a small team follows the threads nobody else will touch. Every season, one case, and the people it changes.', cast: 'Ada Moreno, Felix Hart, Noor Haddad', director: 'Sam Okafor', genre: s.genre, releaseDate: s.releaseDate, rating: s.rating, backdrop_path: [s.cover] }, episodes };
    }
    case 'get_short_epg': {
      const id = +q.get('stream_id');
      if (!Number.isFinite(id)) return { epg_listings: [] }; // a channel this provider does not know has no guide
      const ch = live.find((x) => x.stream_id === id) || live[0];
      const shows = SHOWS[LIVE_CATS[+ch.category_id - 1]] || SHOWS.General;
      const start = Math.floor(Date.now() / 1000 / 1800) * 1800 - 900;
      const limit = +q.get('limit') || 4;
      return { epg_listings: Array.from({ length: limit }, (_, i) => ({ title: b64(pick(shows, id + i)), description: b64('Tonight: highlights, guests and the stories everyone is talking about.'), start_timestamp: String(start + i * 2700), stop_timestamp: String(start + (i + 1) * 2700) })) };
    }
    case 'get_simple_data_table': {
      const id = +q.get('stream_id');
      if (!Number.isFinite(id)) return { epg_listings: [] };
      return { epg_listings: sched(id).map((p) => ({ title: b64(p.title), description: b64('Tonight: highlights, guests and the stories everyone is talking about.'), start_timestamp: String(p.start), stop_timestamp: String(p.stop), has_archive: p.archive ? 1 : 0 })) };
    }
    default: return [];
  }
}

// Many test windows share this one server, so a request it cannot answer must never take it down.
process.on('uncaughtException', (e) => console.error('mock: kept running after', e && e.stack || e));
const serve = (req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/player_api.php') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify(api(u.searchParams)));
  }
  // ---- stand-ins for TMDB and OpenSubtitles (ORBYT_TMDB / ORBYT_OS point here in tests) ----
  const json = (code, d) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(d)); };
  if (u.pathname.startsWith('/tmdb/')) {
    const key = u.searchParams.get('api_key') || (req.headers.authorization || '').replace('Bearer ', '');
    if (key !== 'goodkey') return json(401, { status_message: 'Invalid API key' });
    if (/\/search\/(movie|tv)$/.test(u.pathname)) return json(200, { results: [{ id: 42, title: u.searchParams.get('query') }] });
    if (/\/(movie|tv)\/42$/.test(u.pathname)) return json(200, { overview: 'TMDB plot for ' + u.searchParams.get('append_to_response'), vote_average: 7.83, release_date: '2001-03-04', poster_path: '/p.jpg', backdrop_path: '/b.jpg', genres: [{ name: 'Mystery' }], runtime: 101,
      credits: { crew: [{ job: 'Director', name: 'Tess Mock' }], cast: [{ name: 'Ann One' }, { name: 'Bo Two' }] }, videos: { results: [{ site: 'YouTube', type: 'Trailer', key: 'abc123' }] } });
    return json(404, {});
  }
  if (u.pathname.startsWith('/os/')) {
    if (u.pathname === '/os/file/1.srt') { res.writeHead(200, { 'Content-Type': 'text/plain' }); return res.end('1\n00:00:01,000 --> 00:00:05,000\nHello from the online subtitle\n'); }
    if (req.headers['api-key'] !== 'goodkey') return json(401, { message: 'Invalid key' });
    if (u.pathname === '/os/api/v1/subtitles') return json(200, { data: [1, 2].map((i) => ({ attributes: { language: u.searchParams.get('languages').split(',')[0], release: `${u.searchParams.get('query')}.release.${i}`, download_count: 1000 * i, files: [{ file_id: i, file_name: 'x.srt' }] } })) });
    if (u.pathname === '/os/api/v1/download') return json(200, { link: `${HOST}/os/file/1.srt`, remaining: 19 });
  }
  if (u.pathname === '/xmltv.php') {
    if (u.searchParams.get('username') !== 'test') { res.writeHead(401); return res.end(); }
    res.writeHead(200, { 'Content-Type': 'application/xml' });
    const seen = new Set(); let x = '<?xml version="1.0" encoding="UTF-8"?>\n<tv>\n';
    for (const c of live) if (!seen.has(c.epg_channel_id)) { seen.add(c.epg_channel_id); x += `<channel id="${c.epg_channel_id}"><display-name>${xmlEsc(c.name)}</display-name></channel>\n`; }
    seen.clear();
    for (const c of live) if (!seen.has(c.epg_channel_id)) { seen.add(c.epg_channel_id); for (const p of sched(c.stream_id)) x += `<programme start="${xmlTime(p.start)}" stop="${xmlTime(p.stop)}" channel="${c.epg_channel_id}"><title>${xmlEsc(p.title)}</title><desc>Tonight: highlights, guests and the stories everyone is talking about.</desc></programme>\n`; }
    return res.end(x + '</tv>\n');
  }
  let m;
  if ((m = /^\/img\/poster\/(.+)\.svg$/.exec(u.pathname))) {
    res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'max-age=3600' });
    return res.end(posterSvg(u.searchParams.get('t') || m[1], hash(m[1])));
  }
  if ((m = /^\/img\/logo\/(.+)\.svg$/.exec(u.pathname))) {
    res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'max-age=3600' });
    return res.end(logoSvg(decodeURIComponent(m[1])));
  }
  // FAIL=501 makes that stream id refuse to play, to test switching to a backup stream
  if (process.env.FAIL && new RegExp(`/${process.env.FAIL}\\.\\w+$`).test(u.pathname)) { res.writeHead(404); return res.end(); }
  if (/^\/(live|movie|series|timeshift)\//.test(u.pathname)) {
    const size = fs.statSync(SAMPLE).size;
    const r = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
    if (r) {
      const s = +r[1], e = r[2] ? +r[2] : size - 1;
      res.writeHead(206, { 'Content-Type': 'video/mp2t', 'Content-Range': `bytes ${s}-${e}/${size}`, 'Content-Length': e - s + 1, 'Accept-Ranges': 'bytes' });
      return fs.createReadStream(SAMPLE, { start: s, end: e }).pipe(res);
    }
    res.writeHead(200, { 'Content-Type': 'video/mp2t', 'Content-Length': size, 'Accept-Ranges': 'bytes' });
    return fs.createReadStream(SAMPLE).pipe(res);
  }
  res.writeHead(404); res.end();
};
http.createServer((req, res) => {
  try { serve(req, res); }
  catch (e) {
    console.error('mock: could not answer ' + req.url, e && e.stack || e);
    try { if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'application/json' }); res.end('{"error":"mock"}'); } catch {}
  }
}).listen(8899, '127.0.0.1', () => console.log('Mock Xtream on http://127.0.0.1:8899 (test/test)'));
