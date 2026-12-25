'use strict';
// A provider that misbehaves on request, to test playback that repairs itself: node test/mock-flaky.js [port]
//   http://127.0.0.1:<port>/list.m3u        a playlist;  the same address also answers as an Xtream provider (test / test)
//   /ctl?mode=stall&only=101                how a stream behaves from now on (all of them without `only`):
//       ok      plays, at the pace of real television      stall   keeps the connection open and sends nothing
//       drop    is cut after a few seconds                 end     ends neatly after a few seconds
//       refuse  403     gone  404     busy  503            slow    a trickle, too little to play
//   /ctl?max=1&active=1                     what the account says about its connections;  &status=Expired
//   /ctl?away=60                            nothing answers for so many seconds
//   /ctl?log=1                              every request for a stream since the last ask, and how many are open
const http = require('http'), fs = require('fs'), path = require('path');
const PORT = +process.argv[2] || 9721, HOST = `http://127.0.0.1:${PORT}`;
const TS = fs.readFileSync(path.join(__dirname, 'sample.ts')), RATE = TS.length / 30; // thirty seconds of picture
const CH = [[101, 'Vista Sports HD'], [102, 'Vista Sports SD'], [103, 'Orbit News HD'], [104, 'Harbour TV'], [105, 'Kite Kids']];
const modes = {}; let fallback = 'ok', account = { max: 2, active: 0, status: 'Active' }, log = [], open = new Set(), peak = 0;
const modeOf = (id) => modes[id] || fallback;

function stream(req, res, id, film) {
  const mode = modeOf(id);
  log.push({ t: Date.now(), id, url: req.url, mode, range: req.headers.range || '' });
  const code = { refuse: 403, gone: 404, busy: 503 }[mode];
  if (code) { res.writeHead(code); return res.end(); }
  const range = /bytes=(\d+)-/.exec(req.headers.range || ''), head = { 'Content-Type': 'video/mp2t' };
  let at = film && range ? Math.min(+range[1], TS.length) : 0;
  if (film) { head['Accept-Ranges'] = 'bytes'; head['Content-Length'] = TS.length - at; if (range) head['Content-Range'] = `bytes ${at}-${TS.length - 1}/${TS.length}`; }
  const me = { id, res }; open.add(me); peak = Math.max(peak, open.size);
  const t0 = Date.now(); let sent = 0;
  if (mode !== 'stall') res.writeHead(film && range ? 206 : 200, head);
  const timer = setInterval(() => {
    const m = modeOf(id), s = (Date.now() - t0) / 1000;
    if (['refuse', 'gone', 'busy'].includes(m) || (m === 'drop' && s > 5)) return res.destroy();
    if (m === 'end' && s > 5) return film ? res.destroy() : res.end();
    if (m === 'stall' || !res.headersSent) return;
    // a head start of three seconds, then the pace of the picture
    const due = m === 'slow' ? sent + RATE * 0.07 : RATE * (3 + s * (film ? 2 : 1.05));
    while (sent < due && (!film || at < TS.length)) {
      const n = Math.min(9400, Math.ceil(due - sent), TS.length - at);
      res.write(TS.subarray(at, at + n)); sent += n; at += n;
      if (!film && at >= TS.length) at = 0;
    }
    if (film && at >= TS.length) { clearInterval(timer); res.end(); }
  }, 200);
  res.on('close', () => { clearInterval(timer); open.delete(me); });
}

function api(q) {
  if (q.get('username') !== 'test' || q.get('password') !== 'test') return { user_info: { auth: 0 } };
  switch (q.get('action')) {
    case null: return { user_info: { auth: 1, username: 'test', status: account.status, exp_date: '1999999999', max_connections: String(account.max), active_cons: String(account.active), allowed_output_formats: ['m3u8', 'ts'] }, server_info: {} };
    case 'get_live_categories': case 'get_vod_categories': return [{ category_id: '1', category_name: 'General' }];
    case 'get_live_streams': return CH.map(([id, name], i) => ({ num: i + 1, stream_id: id, name, category_id: '1', stream_icon: '' }));
    case 'get_vod_streams': return [{ stream_id: 201, name: 'The Long Cut', category_id: '1', container_extension: 'ts' }];
    default: return [];
  }
}

const server = http.createServer((req, res) => {
  const u = new URL(req.url, HOST), q = u.searchParams;
  const json = (d) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(d)); };
  if (u.pathname === '/ctl') {
    if (q.has('mode')) { if (q.has('only')) modes[q.get('only')] = q.get('mode'); else { for (const k in modes) delete modes[k]; fallback = q.get('mode'); } }
    for (const k of ['max', 'active']) if (q.has(k)) account[k] = +q.get(k);
    if (q.has('status')) account.status = q.get('status');
    if (q.has('away')) { json({ away: true }); setTimeout(() => { server.close(); server.closeAllConnections(); setTimeout(() => server.listen(PORT, '127.0.0.1'), q.get('away') * 1000); }, 100); return; }
    const out = { fallback, modes, account, open: [...open].map((o) => o.id), peak };
    if (q.has('log')) { out.log = log; log = []; peak = open.size; }
    return json(out);
  }
  if (u.pathname === '/list.m3u') {
    res.writeHead(200, { 'Content-Type': 'audio/x-mpegurl' });
    return res.end('#EXTM3U\n' + CH.map(([id, n]) => `#EXTINF:-1 group-title="General",${n}\n${HOST}/live/test/test/${id}.ts\n`).join('') + `#EXTINF:-1 group-title="Films",The Long Cut (2020)\n${HOST}/movie/test/test/201.mp4\n`);
  }
  if (u.pathname === '/player_api.php') return json(api(q));
  const m = /^\/(live|movie)\/test\/test\/(\d+)\.(\w+)$/.exec(u.pathname);
  if (m) return stream(req, res, m[2], m[1] === 'movie');
  res.writeHead(404); res.end();
});
server.listen(PORT, '127.0.0.1', () => console.log('Flaky provider on ' + HOST));
