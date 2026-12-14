// node test/stalker-test.js  -- runs the Stalker provider against the fake portal.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Stalker, normalizeMac } = require('../src/stalker');
const { start, MAC } = require('./mock-stalker');

let passed = 0;
async function t(name, fn) {
  try { await fn(); passed++; console.log('  ok   ' + name); }
  catch (e) { console.log('  FAIL ' + name + '\n       ' + (e.stack || e)); process.exitCode = 1; }
}
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'orbyt-stalker-'));
const mk = (m, portal, mac = MAC, ua) => new Stalker({ type: 'stalker', portal, mac }, tmp(), ua);

(async () => {
  const m = await start(0);
  const u = m.url;

  await t('normalizeMac accepts several forms and rejects junk', () => {
    assert.strictEqual(normalizeMac('00:1a:79:12:34:56'), MAC);
    assert.strictEqual(normalizeMac('00-1a-79-12-34-56'), MAC);
    assert.strictEqual(normalizeMac('001a79123456'), MAC);
    assert.strictEqual(normalizeMac(' 00.1A.79.12.34.56 '), MAC);
    assert.throws(() => normalizeMac('00:1A:79:12:34'), /valid MAC/);
    assert.throws(() => normalizeMac('zz:1A:79:12:34:56'), /valid MAC/);
    assert.throws(() => normalizeMac(''), /valid MAC/);
  });

  await t('portal URL variants all connect', async () => {
    const host = u.replace('http://', '');
    for (const v of [host, host + '/c', host + '/c/', u + '/c/', u + '/stalker_portal/c/', u + '/stalker_portal/c', u + '/c/index.html', u + '/']) {
      const s = mk(m, v, '00-1a-79-12-34-56');
      const info = await s.auth();
      assert.strictEqual(info.type, 'stalker', v);
      assert.strictEqual(info.username, MAC);
    }
  });

  await t('portal.php-only portal is discovered', async () => {
    const m2 = await start(0, { paths: ['/portal.php'] });
    try { assert.strictEqual((await mk(m2, m2.url + '/c/').auth()).server, `127.0.0.1:${m2.port}`); }
    finally { await m2.close(); }
  });

  await t('wrong MAC gives a friendly error', async () => {
    await assert.rejects(mk(m, u + '/c/', '00:1A:79:00:00:01').auth(), /The portal refused this MAC address\./);
  });

  await t('unreachable portal gives a friendly error', async () => {
    await assert.rejects(mk(m, 'http://127.0.0.1:1/c/').auth(), /Can't reach the portal\. Is the address correct\?/);
  });

  await t('not-a-portal gives a friendly error', async () => {
    const m3 = await start(0, { paths: ['/nothing'] });
    try { await assert.rejects(mk(m3, m3.url + '/c/').auth(), /doesn't look like a Stalker portal/); }
    finally { await m3.close(); }
  });

  const s = mk(m, u + '/c/');
  const info = await s.auth();

  await t('accountInfo shape and expiry', () => {
    assert.deepStrictEqual(Object.keys(info).sort(), ['activeConnections', 'expires', 'formats', 'maxConnections', 'server', 'status', 'timezone', 'trial', 'type', 'username']);
    assert.strictEqual(info.status, 'Active');
    assert.strictEqual(info.trial, false);
    assert.ok(Number.isFinite(info.expires) && info.expires > Date.now(), 'expires is a future ms timestamp');
    assert.strictEqual(s.type, 'stalker');
    assert.strictEqual(s.caps.vod, true);
  });

  await t('categories for all kinds (no "All" entry)', async () => {
    for (const [kind, n] of [['live', 3], ['vod', 3], ['series', 2]]) {
      const c = await s.categories(kind);
      assert.strictEqual(c.length, n, kind);
      for (const x of c) { assert.strictEqual(typeof x.id, 'string'); assert.ok(x.name); assert.notStrictEqual(x.id, '*'); }
    }
  });

  await t('live list shape', async () => {
    const l = await s.list('live');
    assert.strictEqual(l.length, 20);
    const x = l.find((c) => c.id === 104);
    assert.deepStrictEqual(Object.keys(x).sort(), ['archive', 'archiveDays', 'cat', 'epg', 'id', 'logo', 'name', 'num']);
    assert.strictEqual(typeof x.id, 'number');
    assert.strictEqual(x.num, 4);
    assert.strictEqual(x.archive, 1);
    assert.strictEqual(x.archiveDays, 3, '72 hours -> 3 days');
    assert.strictEqual(x.epg, 'fake4.example');
    assert.ok(l.every((c) => /^http:\/\/127\.0\.0\.1:\d+\//.test(c.logo)), 'logos are absolute');
    assert.strictEqual(s.caps.catchup, true);
  });

  await t('live list fallback via paginated get_ordered_list', async () => {
    const m4 = await start(0, { noAllChannels: true });
    try {
      const l = await mk(m4, m4.url + '/c/').list('live');
      assert.strictEqual(l.length, 20);
    } catch (e) {
      // The fallback needs auth first; use an authenticated instance.
      throw e;
    } finally { await m4.close(); }
  });

  await t('vod list: all pages fetched, shape ok', async () => {
    const l = await s.list('vod');
    assert.strictEqual(l.length, 58, '30 + 20 + 8 movies over 14-per-page pages');
    assert.strictEqual(new Set(l.map((x) => x.id)).size, 58);
    const x = l[0];
    assert.deepStrictEqual(Object.keys(x).sort(), ['added', 'cat', 'ext', 'id', 'name', 'poster', 'rating', 'year']);
    assert.strictEqual(typeof x.id, 'number');
    assert.strictEqual(x.ext, 'mp4');
    assert.ok(/^(19|20)\d\d$/.test(x.year));
    assert.ok(x.rating > 0 && x.added > 1e9);
    assert.ok(x.poster.startsWith('http'));
    assert.strictEqual(l.filter((v) => v.cat === '10').length, 30);
    const pages = m.state.log.filter((q) => q.type === 'vod' && q.action === 'get_ordered_list' && q.category === '10').map((q) => q.p);
    assert.deepStrictEqual([...new Set(pages)].sort(), ['1', '2', '3']);
  });

  await t('series list shape', async () => {
    const l = await s.list('series');
    assert.strictEqual(l.length, 17);
    assert.deepStrictEqual(Object.keys(l[0]).sort(), ['added', 'cat', 'genre', 'id', 'name', 'poster', 'rating', 'year']);
    assert.strictEqual(typeof l[0].id, 'number');
  });

  await t('lists are cached to disk', async () => {
    const before = m.state.log.length;
    await s.list('vod');
    assert.strictEqual(m.state.log.length, before, 'second call served from cache');
    const s2 = new Stalker({ portal: u + '/c/', mac: MAC }, s.cacheDir);
    assert.strictEqual((await s2.list('live')).length, 20);
  });

  await t('vodInfo shape', async () => {
    const v = await s.vodInfo(1003);
    assert.deepStrictEqual(Object.keys(v).sort(), ['backdrop', 'cast', 'director', 'duration', 'ext', 'genre', 'id', 'name', 'plot', 'poster', 'rating', 'trailer', 'year']);
    assert.ok(v.name.startsWith('Movie '));
    assert.ok(v.duration > 0 && v.plot);
  });

  let ep;
  await t('seriesInfo: seasons, episodes, integer ids', async () => {
    const si = await s.seriesInfo(502);
    assert.deepStrictEqual(Object.keys(si).sort(), ['backdrop', 'cast', 'director', 'genre', 'id', 'name', 'plot', 'poster', 'rating', 'seasons', 'trailer', 'year']);
    assert.ok(si.name.startsWith('Show '));
    assert.strictEqual(si.seasons.length, 2);
    assert.deepStrictEqual(si.seasons.map((x) => x.number), [1, 2]);
    assert.strictEqual(si.seasons[0].episodes.length, 3);
    const all = si.seasons.flatMap((x) => x.episodes);
    assert.strictEqual(new Set(all.map((e) => e.id)).size, 6);
    for (const e of all) assert.ok(Number.isInteger(e.id) && e.id > 0);
    ep = si.seasons[1].episodes[2];
    assert.deepStrictEqual(Object.keys(ep).sort(), ['duration', 'episode', 'ext', 'id', 'image', 'plot', 'rating', 'season', 'title']);
    assert.strictEqual(ep.season, 2);
    assert.strictEqual(ep.episode, 3);
    assert.deepStrictEqual(s.epMap[ep.id], { cmd: '/media/s502-2-3.mpg', series: 3 });
  });

  async function checkPlayable(url) {
    assert.ok(/^http:\/\/127\.0\.0\.1:\d+\/stream\/.+\.ts$/.test(url), 'got ' + url);
    assert.ok(!/^ffmpeg|^ffrt/.test(url));
    const res = await fetch(url, { headers: { Range: 'bytes=0-1023' } });
    assert.ok(res.status === 206 || res.status === 200);
    const buf = Buffer.from(await res.arrayBuffer());
    const sample = fs.readFileSync(path.join(__dirname, 'sample.ts')).subarray(0, 1024);
    assert.strictEqual(buf.length >= 1024 ? buf.subarray(0, 1024).compare(sample) : -1, 0, 'first bytes match the sample');
  }

  await t('streamUrl live: create_link then fetch real bytes', async () => {
    const url = await s.streamUrl('live', 105, 'ts', 'ts');
    await checkPlayable(url);
    assert.deepStrictEqual(m.state.createLinks.at(-1), { cmd: 'ffrt http://localhost/ch/105', series: '' });
  });

  await t('streamUrl vod uses the cmd from the list', async () => {
    const url = await s.streamUrl('vod', 1003, 'mp4');
    await checkPlayable(url);
    assert.strictEqual(m.state.createLinks.at(-1).cmd, '/media/1003.mpg');
  });

  await t('streamUrl episode passes series=<episode number>', async () => {
    const url = await s.streamUrl('series', ep.id, 'mp4');
    await checkPlayable(url);
    assert.deepStrictEqual(m.state.createLinks.at(-1), { cmd: '/media/s502-2-3.mpg', series: '3' });
  });

  await t('streamUrl episode works on a fresh instance (epMap rebuilt)', async () => {
    const s3 = new Stalker({ portal: u + '/c/', mac: MAC }, tmp());
    await s3.auth();
    await checkPlayable(await s3.streamUrl('series', ep.id, 'mp4'));
  });

  await t('shortEpg shape', async () => {
    const e = await s.shortEpg(103, 3);
    assert.ok(e.length >= 1 && e.length <= 3);
    for (const p of e) {
      assert.deepStrictEqual(Object.keys(p).sort(), ['desc', 'end', 'start', 'title']);
      assert.ok(p.title && p.end > p.start && p.start > 1e12);
    }
    assert.ok(e.every((p, i) => !i || p.start >= e[i - 1].start));
  });

  await t('epgRange: one call, filtered by ids and range', async () => {
    const before = m.state.log.filter((q) => q.action === 'get_epg_info').length;
    const from = Date.now(), to = from + 3 * 3600000;
    const r = await s.epgRange([101, 102], from, to);
    assert.strictEqual(m.state.log.filter((q) => q.action === 'get_epg_info').length, before + 1);
    assert.deepStrictEqual(Object.keys(r).sort(), ['101', '102']);
    assert.ok(r[101].length >= 3);
    for (const p of r[101]) assert.ok(p.end > from && p.start < to && p.title);
  });

  await t('catchupUrl: archive channel resolves, non-archive returns null', async () => {
    const prog = (await s.shortEpg(104, 2))[0];
    const url = await s.catchupUrl(104, prog.start + 60000, 30);
    await checkPlayable(url);
    assert.strictEqual(await s.catchupUrl(101, prog.start, 30), null);
    assert.strictEqual(await s.catchupUrl(104, 1000, 30), null);
  });

  await t('re-handshake once when the token becomes invalid', async () => {
    const before = m.state.handshakes;
    m.opts.dropTokens = true;
    await s.shortEpg(101, 1); // served, then all tokens are dropped
    const e = await s.shortEpg(101, 1); // 401 -> rehandshake -> retry
    assert.ok(e.length >= 1);
    assert.strictEqual(m.state.handshakes, before + 1);
  });

  await t('headers: MAG defaults, custom UA override, getHeaders()', () => {
    const h = s.getHeaders();
    assert.ok(/MAG200 stbapp/.test(h.userAgent));
    assert.strictEqual(h.cookie, `mac=${MAC}; stb_lang=en; timezone=Europe/Amsterdam`);
    assert.strictEqual(h.referrer, u + '/c/');
    assert.strictEqual(mk(m, u, MAC, () => 'MyUA/1').getHeaders().userAgent, 'MyUA/1');
  });

  await t('portal without series module: series list [] and fallback categories', async () => {
    const m5 = await start(0, { series: false });
    try {
      const p = mk(m5, m5.url + '/c/');
      await p.auth();
      assert.deepStrictEqual(await p.list('series'), []);
      assert.deepStrictEqual((await p.categories('series')).map((c) => c.name), ['TV Series']);
    } finally { await m5.close(); }
  });

  await m.close();
  console.log(`\n${passed} checks passed${process.exitCode ? ', some FAILED' : ''}`);
})().catch((e) => { console.error(e); process.exit(1); });
