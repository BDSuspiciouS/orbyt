// Run: node test/safe-test.js   (no frameworks, no network)
// What Orbyt hands to the video player or opens as a file: only network streams, and files on this PC where the
// user chose them. See src/safe.js.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ok   ' + name); }
  catch (e) { console.error('  FAIL ' + name + '\n' + (e.stack || e)); process.exitCode = 1; }
}
async function testAsync(name, fn) {
  try { await fn(); passed++; console.log('  ok   ' + name); }
  catch (e) { console.error('  FAIL ' + name + '\n' + (e.stack || e)); process.exitCode = 1; }
}

const { streamOk, localOk, playable, guideOk, guideFile, fromFileUrl } = require('../src/safe');

test('network streams pass', () => {
  for (const u of ['http://a.example/live/1.ts', 'HTTPS://a.example/x.m3u8?token=1', 'rtmp://a.example/app/s', 'rtsp://cam.example/1', 'udp://239.0.0.1:1234', 'rtp://239.0.0.1:5004', 'srt://a.example:9000', 'mms://a.example/s'])
    assert.strictEqual(streamOk(u), true, u);
});
test('anything else is not a stream', () => {
  for (const u of ['', null, undefined, 42, {}, '--script=\\\\host\\share\\x.lua', '--include=C:\\x.conf', '-v', 'file:///C:/Windows/win.ini', '\\\\host\\share\\a.ts',
    '//host/share/a.ts', 'C:\\Videos\\a.mkv', 'smb://host/share/a.mkv', 'edl://x', 'lavf://x', 'av://lavfi:testsrc', 'memory://abc', 'appending://C:/x.ts', 'ytdl://x', 'bd://', 'dvd://',
    'archive://x', 'javascript:alert(1)', 'data:text/plain,hi', 'http://a.example/x\n--script=y', 'http://a.example/x\u0000', 'relative/path.ts', 'video.mp4'])
    assert.strictEqual(streamOk(u), false, String(u));
});
test('a very long address is refused', () => {
  assert.strictEqual(streamOk('http://a.example/' + 'x'.repeat(9000)), false);
});
test('files on a drive of this PC, and nothing that only looks like one', () => {
  for (const f of ['C:\\Videos\\a.mkv', 'd:/films/b.mp4', 'Z:\\x'])
    assert.strictEqual(localOk(f), true, f);
  for (const f of ['\\\\host\\share\\a.mkv', '//host/share/a.mkv', '\\\\.\\pipe\\x', '\\\\?\\C:\\a.mkv', 'C:', 'C:a.mkv', 'a.mkv', '..\\a.mkv', '/etc/passwd', 'C:\\\\host\\a', 'C://host/a', '', null, 'C:\\a\nb'])
    assert.strictEqual(localOk(f), false, String(f));
});
test('what the player gets: never an option, files only when told so', () => {
  assert.strictEqual(playable('http://a.example/1.ts'), true);
  assert.strictEqual(playable('  http://a.example/1.ts  '), true);
  assert.strictEqual(playable('C:\\Videos\\a.mkv'), false);
  assert.strictEqual(playable('C:\\Videos\\a.mkv', true), true);
  assert.strictEqual(playable('\\\\host\\share\\a.mkv', true), false);
  assert.strictEqual(playable('--script=C:\\x.lua', true), false);
  assert.strictEqual(playable('-C:\\x', true), false);
  assert.strictEqual(playable('', true), false);
});
test('a guide: http(s), or a local file when allowed', () => {
  assert.strictEqual(guideOk('http://epg.example/guide.xml.gz'), true);
  assert.strictEqual(guideOk('https://epg.example/guide.xml'), true);
  assert.strictEqual(guideOk('C:\\tv\\guide.xml'), false);
  assert.strictEqual(guideOk('C:\\tv\\guide.xml', true), true);
  assert.strictEqual(guideOk('file:///C:/tv/guide.xml', true), true);
  assert.strictEqual(guideOk('file://attacker/share/g.xml', true), false);
  assert.strictEqual(guideOk('\\\\attacker\\share\\g.xml', true), false);
  assert.strictEqual(guideOk('ftp://epg.example/guide.xml', true), false);
  assert.strictEqual(guideOk('', true), false);
});
test('the path of a guide file', () => {
  assert.strictEqual(guideFile('C:\\tv\\guide.xml'), 'C:\\tv\\guide.xml');
  assert.strictEqual(guideFile('\\\\attacker\\share\\g.xml'), '');
  assert.strictEqual(guideFile('file://attacker/share/g.xml'), '');
  assert.strictEqual(fromFileUrl('http://a.example/x'), '');
  if (process.platform === 'win32') assert.strictEqual(guideFile('file:///C:/tv/guide.xml').toLowerCase(), 'c:\\tv\\guide.xml');
});

// ---------- the playlist leaves out what the player must never open
const { parsePlaylist, M3u } = require('../src/m3u');
const LIST = [
  '#EXTM3U url-tvg="\\\\attacker\\share\\g.xml"',
  '#EXTINF:-1 tvg-id="one" group-title="News",One',
  'http://live.example/one.ts',
  '#EXTINF:-1 group-title="News",Option',
  '--script=\\\\attacker\\share\\x.lua',
  '#EXTINF:-1 group-title="News",Share',
  '\\\\attacker\\share\\two.ts',
  '#EXTINF:-1 group-title="News",File url',
  'file://attacker/share/three.ts',
  '#EXTINF:-1 group-title="News",Local',
  'C:\\Videos\\four.ts',
  '#EXTINF:-1 group-title="News",Pseudo',
  'edl://x',
  '#EXTINF:-1 group-title="News",Five',
  'rtmp://live.example/app/five',
].join('\n');
test('a playlist from the internet: only network streams, no guide on a share', () => {
  const m = parsePlaylist(LIST);
  assert.deepStrictEqual(m.live.map((c) => c.name), ['One', 'Five']);
  assert.strictEqual(m.skipped, 5);
  assert.strictEqual(m.epgUrl, '');
});
test('a playlist opened from this PC may name files on this PC, never a share', () => {
  const m = parsePlaylist(LIST, { local: true });
  assert.deepStrictEqual(m.live.map((c) => c.name), ['One', 'Local', 'Five']);
  assert.strictEqual(m.skipped, 4);
  assert.strictEqual(m.epgUrl, '');
  assert.strictEqual(parsePlaylist('#EXTM3U url-tvg="C:\\tv\\g.xml"\n#EXTINF:-1,A\nhttp://a.example/a.ts', { local: true }).epgUrl, 'C:\\tv\\g.xml');
  assert.strictEqual(parsePlaylist('#EXTM3U url-tvg="C:\\tv\\g.xml"\n#EXTINF:-1,A\nhttp://a.example/a.ts').epgUrl, '');
  assert.strictEqual(parsePlaylist('#EXTM3U url-tvg="http://epg.example/g.xml"\n#EXTINF:-1,A\nhttp://a.example/a.ts').epgUrl, 'http://epg.example/g.xml');
});
test('the entry after a refused line does not inherit its name', () => {
  const m = parsePlaylist('#EXTM3U\n#EXTINF:-1,Bad\n--x\nhttp://a.example/nameless.ts\n');
  assert.strictEqual(m.live.length, 1);
  assert.notStrictEqual(m.live[0].name, 'Bad');
});

// ---------- the recorder: options first, then "--", then the address; and it refuses what is not an address
const cp = require('child_process');
const calls = [];
const realSpawn = cp.spawn;
cp.spawn = (bin, args) => { calls.push({ bin, args }); return { on() {}, kill() {} }; };
const { Recorder } = require('../src/recorder');
cp.spawn = realSpawn;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'orbyt-safe-'));
function recorder() {
  return new Recorder({ dir: path.join(tmp, 'rec'), indexFile: path.join(tmp, 'recordings.json'), logDir: tmp, findBin: () => 'mpv.exe' });
}
test('recording: the address comes after "--"', () => {
  const r = recorder();
  const info = r.start({ channelId: 1, channelName: 'One', title: 'News', end: Date.now() + 120000 }, 'http://live.example/one.ts', { userAgent: 'UA', referrer: 'http://ref.example/', cookie: 'a=b' });
  assert.ok(info && info.file);
  const a = calls[calls.length - 1].args;
  assert.strictEqual(a[a.length - 2], '--');
  assert.strictEqual(a[a.length - 1], 'http://live.example/one.ts');
  assert.ok(a.slice(0, -2).every((x) => x.startsWith('--')), 'everything before "--" is an option');
  assert.ok(!a.slice(0, -2).includes('--'));
  for (const rec of r.active.values()) clearTimeout(rec.timer);
});
test('recording refuses an option, a share and a pseudo address', () => {
  const r = recorder();
  const n = calls.length;
  for (const bad of ['--script=\\\\host\\share\\x.lua', '\\\\host\\share\\a.ts', 'edl://x', '', undefined])
    assert.throws(() => r.start({ channelId: 2, channelName: 'Two', title: 'T', end: Date.now() + 120000 }, bad), /does not record/);
  assert.strictEqual(calls.length, n, 'nothing was started');
});

// ---------- the guide reader refuses a share before it touches it
const { loadXmltv } = require('../src/xmltv');
(async () => {
  await testAsync('the guide reader refuses a share and a file url with a host', async () => {
    for (const bad of ['\\\\attacker\\share\\g.xml', 'file://attacker/share/g.xml', '//attacker/share/g.xml', 'relative.xml']) {
      await assert.rejects(() => loadXmltv(bad, path.join(tmp, 'g.json'), () => ''), /link that starts with http|file on a drive/, bad);
    }
  });
  await testAsync('a playlist kept from before is checked again when something is played', async () => {
    const m = new M3u({ type: 'm3u', url: 'http://lists.example/x.m3u' }, path.join(tmp, 'cache'), () => '');
    m.ensure = async () => {};
    m.entry = (type, id) => ({ 1: { url: 'http://live.example/1.ts' }, 2: { url: '--script=x' }, 3: { url: 'C:\\a.ts' } })[id];
    assert.strictEqual(await m.streamUrl('live', 1), 'http://live.example/1.ts');
    await assert.rejects(() => m.streamUrl('live', 2), /does not open/);
    await assert.rejects(() => m.streamUrl('live', 3), /does not open/);
    for (const bad of ['\\\\attacker\\share\\x.m3u', '//attacker/share/x.m3u', 'lists\\x.m3u'])
      assert.throws(() => new M3u({ type: 'm3u', file: bad }, path.join(tmp, 'cache3'), () => ''), /file on a drive of this PC/, bad);
    assert.throws(() => new M3u({ type: 'm3u', url: 'file://attacker/share/x.m3u' }, path.join(tmp, 'cache3'), () => ''), /file on a drive of this PC/);
    const f = new M3u({ type: 'm3u', file: 'C:\\lists\\x.m3u' }, path.join(tmp, 'cache2'), () => '');
    f.ensure = async () => {};
    f.entry = () => ({ url: 'C:\\a.ts' });
    assert.strictEqual(await f.streamUrl('live', 3), 'C:\\a.ts');
  });
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
  console.log(process.exitCode ? '\nSOME TESTS FAILED' : '\n' + passed + ' tests passed');
})();
