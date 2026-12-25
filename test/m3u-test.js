// Run: node test/m3u-test.js   (no frameworks; spins up a local http server on 127.0.0.1)
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const zlib = require('zlib');
const { M3u, parsePlaylist, fnv } = require('../src/m3u');
const { loadXmltv, parseTime } = require('../src/xmltv');

const FIX = path.join(__dirname, 'fixtures');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'orbyt-m3u-'));
const UA = 'OrbytTest/1.0';
const t0 = Math.floor(Date.now() / 60000) * 60000;
const MIN = 60000;
let passed = 0;
const timings = [];

async function test(name, fn) {
  try { await fn(); passed++; console.log('  ok   ' + name); }
  catch (e) { console.error('  FAIL ' + name + '\n' + (e.stack || e)); process.exitCode = 1; throw e; }
}

// "@30@ +0100" -> XMLTV time for now+30min expressed in that UTC offset
function fillXmltv(tpl) {
  return tpl.replace(/@(-?\d+)@ ([+-])(\d{2})(\d{2})/g, (m, off, sg, hh, mm) => {
    const zone = (sg === '+' ? 1 : -1) * (+hh * 60 + +mm) * MIN;
    const d = new Date(t0 + +off * MIN + zone);
    const p = (n, l = 2) => String(n).padStart(l, '0');
    return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}00 ${sg}${hh}${mm}`;
  });
}
const xmltvText = fillXmltv(fs.readFileSync(path.join(FIX, 'sample.xmltv'), 'utf8'));
const xmlFile = path.join(tmp, 'guide.xml');
const xmlGzFile = path.join(tmp, 'guide.xml.gz');
fs.writeFileSync(xmlFile, xmltvText);
fs.writeFileSync(xmlGzFile, zlib.gzipSync(xmltvText));

const hits = { playlist: 0, uas: new Set() };
const server = http.createServer((req, res) => {
  hits.uas.add(req.headers['user-agent']);
  if (req.url === '/list.m3u') {
    hits.playlist++;
    res.setHeader('content-type', 'audio/x-mpegurl');
    return res.end(m3uText);
  }
  if (req.url === '/bom-crlf.m3u') return res.end('\uFEFF' + m3uText.replace(/\n/g, '\r\n'));
  if (req.url === '/guide.xml') return res.end(xmltvText);
  if (req.url === '/guide.xml.gz') return res.end(zlib.gzipSync(xmltvText));
  if (req.url === '/notm3u') return res.end('<html>hello</html>');
  res.statusCode = 404; res.end('nope');
});
let m3uText = '';
const mk = (creds) => new M3u(Object.assign({ type: 'm3u' }, creds), fs.mkdtempSync(path.join(tmp, 'c-')), () => UA);

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}`;
  m3uText = fs.readFileSync(path.join(FIX, 'sample.m3u'), 'utf8').replace(/__PORT__/g, String(port));
  const m3uFile = path.join(tmp, 'list.m3u');
  fs.writeFileSync(m3uFile, m3uText);

  console.log('M3U provider');
  const p = mk({ url: base + '/list.m3u', name: 'My List' });

  await test('auth returns account info and sends the User-Agent', async () => {
    const info = await p.auth();
    assert.deepStrictEqual(info, {
      username: 'My List', status: 'Active', expires: null, trial: false, maxConnections: 0, activeConnections: 0,
      formats: [], server: `127.0.0.1:${port}`, timezone: '', type: 'm3u',
    });
    assert.strictEqual(p.type, 'm3u');
    assert.deepStrictEqual(p.caps, { vod: true, series: true, catchup: true });
    assert.ok(hits.uas.has(UA));
  });

  await test('categories use group-title, missing group becomes Uncategorised', async () => {
    const live = await p.categories('live');
    assert.deepStrictEqual(live.map((c) => c.name), ['UK', 'Xtream', 'News', 'Uncategorised']);
    for (const c of live) { assert.strictEqual(typeof c.id, 'string'); assert.deepStrictEqual(Object.keys(c).sort(), ['id', 'name']); }
    assert.deepStrictEqual((await p.categories('vod')).map((c) => c.name), ['Movies']);
    assert.deepStrictEqual((await p.categories('series')).map((c) => c.name), ['Shows']);
    assert.deepStrictEqual(await p.categories('nope'), []);
  });

  let live, vod, series;
  await test('live list shape, ids, numbers, catch-up flags', async () => {
    live = await p.list('live');
    assert.strictEqual(live.length, 6);
    for (const c of live) {
      assert.deepStrictEqual(Object.keys(c).sort(), ['archive', 'archiveDays', 'cat', 'epg', 'id', 'logo', 'name', 'num']);
      assert.ok(Number.isInteger(c.id) && c.id > 0 && c.id <= 0x7fffffff);
    }
    const bbc = live.find((c) => c.name === 'BBC One HD');
    assert.strictEqual(bbc.num, 101); assert.strictEqual(bbc.epg, 'bbc1.uk'); assert.strictEqual(bbc.logo, 'http://img.example.com/bbc1.png');
    assert.strictEqual(bbc.archive, 1); assert.strictEqual(bbc.archiveDays, 3);
    assert.strictEqual(bbc.id, fnv('http://live.example.com/bbc1/index.m3u8'));
    const cats = await p.categories('live');
    assert.strictEqual(cats.find((c) => c.id === bbc.cat).name, 'UK');
    const news = live.find((c) => c.name === 'News 24');
    assert.strictEqual(news.epg, 'News 24'); assert.strictEqual(news.archive, 0); assert.strictEqual(news.archiveDays, 0);
    assert.strictEqual(live.find((c) => c.name === 'Plain TV, with comma').num, 6); // position fallback
    assert.strictEqual(new Set(live.map((c) => c.id)).size, live.length);
    assert.strictEqual((await p.categories('live')).find((c) => c.id === live.find((x) => x.name === 'Plain TV, with comma').cat).name, 'Uncategorised');
  });

  await test('vod and series list shapes', async () => {
    vod = await p.list('vod');
    assert.strictEqual(vod.length, 3);
    for (const v of vod) assert.deepStrictEqual(Object.keys(v).sort(), ['added', 'cat', 'ext', 'id', 'name', 'poster', 'rating', 'year']);
    const inc = vod.find((v) => v.name === 'Inception (2010)');
    assert.strictEqual(inc.ext, 'mkv'); assert.strictEqual(inc.year, '2010'); assert.strictEqual(inc.poster, 'http://img.example.com/inception.jpg');
    assert.strictEqual(vod.find((v) => v.name === 'Heat 1995').year, '1995'); // tvg-type="movie" without extension
    assert.strictEqual(vod.find((v) => v.name === 'The Matrix').ext, 'mp4');
    series = await p.list('series');
    assert.deepStrictEqual(series.map((s) => s.name).sort(), ['Breaking Bad', 'The Wire']);
    for (const s of series) {
      assert.deepStrictEqual(Object.keys(s).sort(), ['added', 'cat', 'genre', 'id', 'name', 'poster', 'rating', 'year']);
      assert.ok(Number.isInteger(s.id) && s.id > 0);
    }
  });

  await test('seriesInfo groups episodes across notations', async () => {
    const bb = await p.seriesInfo(series.find((s) => s.name === 'Breaking Bad').id);
    assert.deepStrictEqual(Object.keys(bb).sort(), ['backdrop', 'cast', 'director', 'genre', 'id', 'name', 'plot', 'poster', 'rating', 'seasons', 'trailer', 'year']);
    assert.strictEqual(bb.poster, 'http://img.example.com/bb.jpg');
    assert.deepStrictEqual(bb.seasons.map((s) => [s.number, s.name, s.episodes.length]), [[1, 'Season 1', 2], [2, 'Season 2', 1]]);
    const e = bb.seasons[0].episodes[0];
    assert.deepStrictEqual(Object.keys(e).sort(), ['duration', 'episode', 'ext', 'id', 'image', 'plot', 'rating', 'season', 'title']);
    assert.strictEqual(e.title, 'Pilot'); assert.strictEqual(e.ext, 'mkv'); assert.strictEqual(bb.seasons[1].episodes[0].ext, 'mp4');
    const wire = await p.seriesInfo(series.find((s) => s.name === 'The Wire').id);
    assert.deepStrictEqual(wire.seasons.map((s) => [s.number, s.episodes.map((x) => x.episode)]), [[1, [1, 2]], [2, [1]]]);
    assert.strictEqual(wire.seasons[0].episodes[1].title, 'Ebb Tide');
    assert.strictEqual(wire.seasons[1].episodes[0].title, '720p');
    assert.strictEqual(await p.streamUrl('series', wire.seasons[0].episodes[0].id), 'http://cdn.example.com/wire/101.mp4');
    await assert.rejects(() => p.seriesInfo(1), /not found/);
  });

  await test('vodInfo, streamUrl, getHeaders', async () => {
    const inc = vod.find((v) => v.name === 'Inception (2010)');
    const vi = await p.vodInfo(inc.id);
    assert.deepStrictEqual(Object.keys(vi).sort(), ['backdrop', 'cast', 'director', 'duration', 'ext', 'genre', 'id', 'name', 'plot', 'poster', 'rating', 'trailer', 'year']);
    assert.strictEqual(vi.name, 'Inception (2010)'); assert.strictEqual(vi.ext, 'mkv');
    assert.strictEqual(await p.streamUrl('vod', inc.id, 'mkv'), 'http://vod.example.com/movie/user1/pass1/5001.mkv');
    const plain = live.find((c) => c.name === 'Plain TV, with comma');
    assert.strictEqual(await p.streamUrl('live', plain.id, '', 'ts'), 'http://live.example.com/plain.ts');
    assert.deepStrictEqual(p.getHeaders('live', plain.id), { userAgent: 'PlainAgent/2.0', referrer: 'http://referrer.example.com/' });
    assert.deepStrictEqual(p.getHeaders('live', live[0].id), {});
    assert.deepStrictEqual(p.getHeaders('live', 12345), {});
    await assert.rejects(() => p.streamUrl('live', 12345), /no longer/);
  });

  await test('guide from url-tvg/x-tvg-url header: shortEpg', async () => {
    assert.strictEqual(p.epgSource, base + '/guide.xml');
    const bbc = live.find((c) => c.name === 'BBC One HD');
    const now = await p.shortEpg(bbc.id);
    assert.strictEqual(now.length, 4);
    assert.deepStrictEqual(Object.keys(now[0]).sort(), ['desc', 'end', 'start', 'title']);
    assert.strictEqual(now[0].title, 'News & Weather');
    assert.strictEqual(now[0].desc, 'Rock <&> "roll" AB caf\u00e9');
    assert.strictEqual(now[0].start, t0 - 30 * MIN); assert.strictEqual(now[0].end, t0 + 30 * MIN);
    assert.strictEqual(now[1].desc, 'Cdata <b>desc</b>');
    assert.strictEqual((await p.shortEpg(bbc.id, 2)).length, 2);
    assert.strictEqual((await p.shortEpg(bbc.id, 10)).length, 5); // Show 5 is the last; yesterday/far-future are outside the window
    // tvg-id "ITV.UK" matches xml "itv.uk" case-insensitively; offset +0000 parses right
    const itv = await p.shortEpg(live.find((c) => c.name === 'ITV').id);
    assert.deepStrictEqual(itv.map((x) => x.title), ['ITV Now', 'ITV Next']);
    assert.strictEqual(itv[0].start, t0 - 10 * MIN);
    // no tvg-id, tvg-name matches a display-name
    const n = await p.shortEpg(live.find((c) => c.name === 'News 24').id);
    assert.deepStrictEqual(n.map((x) => x.title), ['News Live']);
    assert.deepStrictEqual(await p.shortEpg(live.find((c) => c.name === 'XC Channel').id), []);
    assert.deepStrictEqual(await p.shortEpg(999), []);
  });

  await test('epgRange for the guide grid', async () => {
    const bbc = live.find((c) => c.name === 'BBC One HD'), itv = live.find((c) => c.name === 'ITV');
    const r = await p.epgRange([bbc.id, itv.id, 999], t0 - 90 * MIN, t0 + 40 * MIN);
    // a channel the playlist does not have gets an empty list: "no guide", which is not the same as "no answer" (left out)
    assert.deepStrictEqual(Object.keys(r).sort(), [String(bbc.id), String(itv.id), '999'].sort());
    assert.deepStrictEqual(r[999], []);
    assert.deepStrictEqual(r[bbc.id].map((x) => x.title), ['Earlier Show', 'News & Weather', 'Show 2']);
    assert.deepStrictEqual(r[itv.id].map((x) => x.title), ['ITV Now']); // ITV Next starts after the range
  });

  await test('catchupUrl variants', async () => {
    const id = (n) => live.find((c) => c.name === n).id;
    const start = Date.UTC(2026, 11, 14, 20, 30, 0);
    const u1 = p.catchupUrl(id('BBC One HD'), start, 60);
    const m = /^http:\/\/cu\.example\.com\/bbc1\?start=(\d+)&end=(\d+)&dur=(\d+)&d=(\d{8}T\d{6})$/.exec(u1);
    assert.ok(m, u1);
    assert.strictEqual(+m[1], start / 1000); assert.ok(Math.abs(+m[2] - Date.now() / 1000) < 5);
    assert.strictEqual(+m[3], 3600); assert.strictEqual(m[4], '20261214T203000');
    assert.strictEqual(p.catchupUrl(id('ITV'), start, 30), `http://live.example.com/itv/index.m3u8?utc=${start / 1000}&len=1800`);
    const sh = p.catchupUrl(id('Shifty'), start, 30);
    assert.ok(new RegExp(`^http://live\\.example\\.com/shifty/mpegts\\?token=abc&utc=${start / 1000}&lutc=\\d+$`).test(sh), sh);
    const d = new Date(start), pd = (n) => String(n).padStart(2, '0');
    const stamp = `${d.getFullYear()}-${pd(d.getMonth() + 1)}-${pd(d.getDate())}:${pd(d.getHours())}-${pd(d.getMinutes())}`;
    assert.strictEqual(p.catchupUrl(id('XC Channel'), start, 90), `http://xc.example.com:8080/timeshift/user1/pass1/90/${stamp}/777.ts`);
    assert.strictEqual(p.catchupUrl(id('News 24'), start, 30), null);
    assert.strictEqual(p.catchupUrl(424242, start, 30), null);
  });

  await test('xtream get.php style live urls without attributes fall back to timeshift only when catch-up is flagged', async () => {
    const x = parsePlaylist('#EXTM3U\n#EXTINF:-1 catchup-days="3",A\nhttp://h.tv:80/user/pass/12.ts\n#EXTINF:-1,B\nhttp://h.tv:80/user/pass/13.ts\n');
    const q = mk({ file: m3uFile });
    q.setModel(x);
    assert.ok(/^http:\/\/h\.tv:80\/timeshift\/user\/pass\/45\/\d{4}-\d\d-\d\d:\d\d-\d\d\/12\.ts$/.test(q.catchupUrl(x.live[0].id, Date.now(), 45)));
    assert.strictEqual(q.catchupUrl(x.live[1].id, Date.now(), 45), null);
  });

  await test('local file source gives the same ids as the url source', async () => {
    const f = mk({ file: m3uFile });
    const info = await f.auth();
    assert.strictEqual(info.server, 'Local file'); assert.strictEqual(info.username, 'list.m3u');
    assert.deepStrictEqual(await f.list('live'), live);
    assert.deepStrictEqual(await f.list('vod'), vod);
    assert.deepStrictEqual(await f.list('series'), series);
    // guide via header url works from a file playlist too
    assert.strictEqual((await f.shortEpg(live[0].id, 1)).length, 1);
  });

  await test('creds.epgUrl overrides the header; gz and plain file guides work', async () => {
    const g1 = mk({ file: m3uFile, epgUrl: base + '/guide.xml.gz' });
    assert.strictEqual(g1.epgSource, base + '/guide.xml.gz');
    assert.strictEqual((await g1.shortEpg(live[0].id, 3)).length, 3);
    const g2 = mk({ file: m3uFile, epgUrl: xmlGzFile });
    assert.strictEqual((await g2.shortEpg(live[0].id, 3)).length, 3);
    const g3 = mk({ file: m3uFile, epgUrl: xmlFile });
    assert.strictEqual((await g3.shortEpg(live[0].id, 3)).length, 3);
    const g4 = mk({ file: m3uFile, epgUrl: base + '/missing.xml' }); // broken guide must not throw
    assert.deepStrictEqual(await g4.shortEpg(live[0].id), []);
  });

  await test('BOM + CRLF playlist parses identically', async () => {
    const b = mk({ url: base + '/bom-crlf.m3u' });
    await b.auth();
    assert.deepStrictEqual(await b.list('live'), live);
    assert.deepStrictEqual(await b.list('series'), series);
  });

  await test('disk cache is used on the second start (6 h TTL)', async () => {
    const dir = fs.mkdtempSync(path.join(tmp, 'cc-'));
    const a = new M3u({ type: 'm3u', url: base + '/list.m3u' }, dir, () => UA);
    const before = hits.playlist;
    await a.auth();
    assert.strictEqual(hits.playlist, before + 1);
    await new Promise((r) => setTimeout(r, 300)); // async cache write
    assert.ok(fs.readdirSync(dir).some((f) => /^m3u_.*\.json$/.test(f)));
    const b = new M3u({ type: 'm3u', url: base + '/list.m3u' }, dir, () => UA);
    await b.auth(); await b.list('live');
    assert.strictEqual(hits.playlist, before + 1);
    await b.list('live', true); // force reload
    assert.strictEqual(hits.playlist, before + 2);
  });

  await test('friendly errors', async () => {
    await assert.rejects(() => mk({ url: 'http://127.0.0.1:1/x.m3u' }).auth(), /Can't reach the playlist\. Is the link correct\?/);
    await assert.rejects(() => mk({ url: base + '/notm3u' }).auth(), /This doesn't look like an M3U playlist\./);
    await assert.rejects(() => mk({ url: base + '/404' }).auth(), /error 404/);
    await assert.rejects(() => mk({ file: path.join(tmp, 'nope.m3u') }).auth(), /Can't open the playlist file/);
    assert.throws(() => mk({}), /playlist link/);
  });

  console.log('XMLTV');
  await test('parseTime handles offsets', async () => {
    assert.strictEqual(parseTime('20261214213000 +0100'), Date.UTC(2026, 11, 14, 20, 30, 0));
    assert.strictEqual(parseTime('20261214213000 -0530'), Date.UTC(2026, 11, 15, 3, 0, 0));
    assert.strictEqual(parseTime('20261214213000'), Date.UTC(2026, 11, 14, 21, 30, 0));
    assert.ok(Number.isNaN(parseTime('garbage')));
  });

  await test('loadXmltv: filters ids/window, display-name mapping, cache file', async () => {
    const cacheFile = path.join(tmp, 'x', 'cache.json');
    const src = path.join(tmp, 'copy.xml.gz'); fs.copyFileSync(xmlGzFile, src);
    const r = await loadXmltv(src, { cacheFile, getUserAgent: () => UA, channelIds: new Set(['BBC1.UK', 'news 24']) });
    assert.deepStrictEqual(Object.keys(r.byId).sort(), ['bbc1.uk', 'news 24']);
    assert.strictEqual(r.byId['bbc1.uk'].length, 6); // earlier + now + 4 future; yesterday and far-future dropped
    assert.ok(r.byId['bbc1.uk'].every((x, i, a) => i === 0 || a[i - 1].start <= x.start));
    assert.ok(fs.existsSync(cacheFile));
    // cache hit: the source file may be gone
    fs.unlinkSync(src);
    const again = await loadXmltv(src, { cacheFile, channelIds: new Set(['BBC1.UK', 'news 24']) });
    assert.strictEqual(again.byId['bbc1.uk'].length, 6);
    await assert.rejects(() => loadXmltv(src, { channelIds: new Set(['BBC1.UK']) }), /Can't find the TV guide file/);
  });

  console.log('Performance');
  await test('100,000 entry playlist parses fast', async () => {
    const parts = ['#EXTM3U x-tvg-url="http://e.example/g.xml"'];
    for (let i = 0; i < 100000; i++) {
      const g = `Group ${i % 120}`;
      if (i % 10 === 7) parts.push(`#EXTINF:-1 tvg-logo="http://i/${i}.png" group-title="${g}",Movie ${i} (${1980 + (i % 40)})`, `http://h.example/movie/u/p/${i}.mkv`);
      else if (i % 10 === 8) parts.push(`#EXTINF:-1 group-title="${g}",Show ${Math.floor(i / 10) % 300} S0${1 + (i % 5)} E${10 + (i % 20)}`, `http://h.example/series/u/p/${i}.mp4`);
      else parts.push(`#EXTINF:-1 tvg-id="ch${i}.x" tvg-name="Channel ${i}" tvg-logo="http://i/${i}.png" tvg-chno="${i}" group-title="${g}" catchup="xc" catchup-days="3",Channel ${i}`, `http://h.example/live/u/p/${i}.ts`);
    }
    const text = parts.join('\r\n');
    const t = process.hrtime.bigint();
    const m = parsePlaylist(text);
    const ms = Number(process.hrtime.bigint() - t) / 1e6;
    timings.push(`parsePlaylist 100,000 entries (${(text.length / 1e6).toFixed(1)} MB): ${ms.toFixed(0)} ms`);
    assert.strictEqual(m.live.length + m.vod.length + m.eps.length, 100000);
    assert.strictEqual(m.vod.length, 10000);
    assert.ok(ms < 5000, `too slow: ${ms} ms`);
    // full provider path including indexing
    const f = path.join(tmp, 'big.m3u');
    fs.writeFileSync(f, text);
    const big = mk({ file: f });
    const t2 = process.hrtime.bigint();
    await big.auth();
    const ms2 = Number(process.hrtime.bigint() - t2) / 1e6;
    timings.push(`M3u.auth() on file incl. indexing: ${ms2.toFixed(0)} ms`);
    assert.ok(ms2 < 8000);
    assert.strictEqual((await big.list('live')).length, 80000);
    assert.strictEqual((await big.list('series')).length, 300);
    assert.strictEqual(new Set((await big.list('live')).map((x) => x.id)).size, 80000);
  });

  await test('50 MB XMLTV stream parses in streaming fashion', async () => {
    const f = path.join(tmp, 'big.xml');
    const fd = fs.openSync(f, 'w');
    const p2 = (n) => String(n).padStart(2, '0');
    const fmt = (ms) => { const d = new Date(ms); return `${d.getUTCFullYear()}${p2(d.getUTCMonth() + 1)}${p2(d.getUTCDate())}${p2(d.getUTCHours())}${p2(d.getUTCMinutes())}00 +0000`; };
    fs.writeSync(fd, '<?xml version="1.0" encoding="UTF-8"?>\n<tv>\n');
    for (let c = 0; c < 200; c++) fs.writeSync(fd, `<channel id="ch${c}.x"><display-name>Channel ${c}</display-name></channel>\n`);
    const blob = 'x'.repeat(240);
    let programmes = 0;
    for (let c = 0; c < 200; c++) {
      let chunk = '';
      for (let i = 0; i < 590; i++) {
        const s = t0 - 6 * 24 * 60 * MIN + i * 30 * MIN;
        chunk += `<programme start="${fmt(s)}" stop="${fmt(s + 30 * MIN)}" channel="ch${c}.x">\n  <title lang="en">Programme ${c}-${i} &amp; co</title>\n  <desc lang="en">${blob} description ${i}</desc>\n  <category lang="en">Drama</category>\n</programme>\n`;
        programmes++;
      }
      fs.writeSync(fd, chunk);
    }
    fs.writeSync(fd, '</tv>\n'); fs.closeSync(fd);
    const size = fs.statSync(f).size;
    assert.ok(size > 50 * 1e6, 'fixture size ' + size);
    const ids = new Set(); for (let c = 0; c < 100; c++) ids.add(`CH${c}.X`);
    const t = process.hrtime.bigint();
    const r = await loadXmltv(f, { channelIds: ids, getUserAgent: () => UA });
    const ms = Number(process.hrtime.bigint() - t) / 1e6;
    const kept = Object.values(r.byId).reduce((a, b) => a + b.length, 0);
    timings.push(`loadXmltv ${(size / 1e6).toFixed(0)} MB / ${programmes} programmes -> ${kept} kept: ${ms.toFixed(0)} ms`);
    assert.strictEqual(Object.keys(r.byId).length, 100);
    assert.ok(kept > 0 && kept < programmes / 2 + 1);
    assert.strictEqual(r.byId['ch5.x'][0].title.includes('& co'), true);
    // gz of the same data through the same code path
    const gz = path.join(tmp, 'big.xml.gz');
    fs.writeFileSync(gz, zlib.gzipSync(fs.readFileSync(f)));
    const t2 = process.hrtime.bigint();
    const r2 = await loadXmltv(gz, { channelIds: ids });
    const ms2 = Number(process.hrtime.bigint() - t2) / 1e6;
    timings.push(`loadXmltv same data gzipped: ${ms2.toFixed(0)} ms`);
    assert.strictEqual(Object.values(r2.byId).reduce((a, b) => a + b.length, 0), kept);
    assert.ok(ms < 60000 && ms2 < 60000);
  });

  console.log('\nTimings:'); for (const t of timings) console.log('  ' + t);
  console.log(`\n${passed} tests passed`);
})().catch(() => { process.exitCode = 1; }).finally(() => {
  server.close();
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
});
