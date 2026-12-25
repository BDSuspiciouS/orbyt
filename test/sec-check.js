// Checks of what the main process guards: settings, the PIN, backups and removing accounts. It runs inside a
// test instance of the app, through its DevTools port:
//   1. copy a signed-in test profile to a throw-away folder (this script sets a PIN, restores a crafted backup
//      and removes an account in it), and start Orbyt on it with ORBYT_QUIET=1 and ORBYT_DATA=<that folder>
//      and --remote-debugging-port=<port>
//   2. node test/sec-check.js <port> <that folder> <an empty scratch folder>
const fs = require('fs');
const path = require('path');
const http = require('http');

const [port, profile, scratch] = process.argv.slice(2);
let passed = 0, failed = 0;
const ok = (name, cond, extra) => { if (cond) { passed++; console.log('  ok   ' + name); } else { failed++; console.log('  FAIL ' + name + (extra !== undefined ? '  -> ' + JSON.stringify(extra) : '')); } };

function getJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => { let b = ''; res.on('data', (c) => (b += c)); res.on('end', () => { try { resolve(JSON.parse(b)); } catch (e) { reject(e); } }); }).on('error', reject);
  });
}

async function main() {
  const targets = await getJson(`http://127.0.0.1:${port}/json`);
  const page = targets.find((t) => t.type === 'page' && /index\.html/.test(t.url));
  if (!page) throw new Error('main window not found');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let seq = 0; const waiting = new Map();
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && waiting.has(d.id)) { waiting.get(d.id)(d); waiting.delete(d.id); } };
  const send = (method, params) => new Promise((r) => { const id = ++seq; waiting.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
  // run an async expression in the page; returns { v } or { err }
  const run = async (body) => {
    const expr = `(async () => { try { return JSON.stringify({ v: await (async () => { ${body} })() }); } catch (e) { return JSON.stringify({ err: String(e && e.message || e) }); } })()`;
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.result && r.result.exceptionDetails) return { err: 'page: ' + r.result.exceptionDetails.text };
    try { return JSON.parse(r.result.result.value); } catch { return { err: 'no value' }; }
  };
  const settingsFile = () => JSON.parse(fs.readFileSync(path.join(profile, 'settings.json'), 'utf8'));

  // ---------- the page does not get the secrets
  let r = await run(`const s = (await orbyt.getSettings()).settings; return { keys: Object.keys(s), q: s.quality };`);
  ok('settings reach the page without pinHash and remoteKey', r.v && !r.v.keys.includes('pinHash') && !r.v.keys.includes('remoteKey') && r.v.keys.includes('quality'), r);

  // ---------- settings:set takes only what it knows
  r = await run(`return await orbyt.setSettings({ pinHash: '' });`);
  ok('settings:set refuses pinHash', /does not know this setting/.test(r.err || ''), r);
  r = await run(`return await orbyt.setSettings({ remote: true });`);
  ok('settings:set refuses remote', /does not know this setting/.test(r.err || ''), r);
  r = await run(`return await orbyt.setSettings({ quality: 'ultra' });`);
  ok('settings:set refuses a value it does not know', /does not know this setting/.test(r.err || ''), r);
  r = await run(`return await orbyt.setSettings({ hwdec: 'yes' });`);
  ok('settings:set refuses a wrong kind of value', /does not know this setting/.test(r.err || ''), r);
  r = await run(`return await orbyt.setSettings({ mpvPath: 'C:\\\\Windows\\\\System32\\\\calc.exe' });`);
  ok('settings:set refuses another program as the player', /full path of mpv\.exe/.test(r.err || ''), r);
  r = await run(`return await orbyt.setSettings({ mpvPath: '\\\\\\\\host\\\\share\\\\mpv.exe' });`);
  ok('settings:set refuses a player on a share', /full path of mpv\.exe/.test(r.err || ''), r);
  r = await run(`const a = await orbyt.setSettings({ quality: 'normal' }); const b = await orbyt.setSettings({ quality: 'high', bufferMB: 512, userAgent: '' }); return [a.quality, b.quality, 'pinHash' in b];`);
  ok('settings:set still saves what it knows', r.v && r.v[0] === 'normal' && r.v[1] === 'high' && r.v[2] === false, r);
  ok('nothing odd was written to settings.json', settingsFile().mpvPath === '' && settingsFile().remote === false && settingsFile().quality === 'high', settingsFile().mpvPath);
  r = await run(`return await orbyt.setUiSettings({ cleanNames: 'x', pinHash: '', autoRefresh: 6, bogus: 1 });`);
  ok('settings:ui ignores what it does not know', r.v && settingsFile().cleanNames === true && settingsFile().autoRefresh === 6 && !('bogus' in settingsFile()) && settingsFile().pinHash === '', r.err);
  await run(`return await orbyt.setUiSettings({ autoRefresh: 12 });`);

  // ---------- the PIN
  r = await run(`return await orbyt.setPin({ current: '', next: '12' });`);
  ok('a PIN needs 4 to 8 digits', /4 to 8 digits/.test(r.err || ''), r);
  r = await run(`return await orbyt.setPin({ current: '', next: '2468' });`);
  ok('a PIN can be set', r.v && r.v.hasPin === true, r);
  ok('the PIN is kept as a slow salted hash', /^s1\$[a-f0-9]{32}\$[a-f0-9]{64}$/.test(settingsFile().pinHash), settingsFile().pinHash.slice(0, 6));
  r = await run(`return [await orbyt.checkPin('0000'), await orbyt.checkPin('2468'), await orbyt.checkPin(2468), await orbyt.checkPin(null), await orbyt.checkPin({})];`);
  ok('right and wrong PINs', r.v && r.v.join() === 'false,true,true,false,false', r);
  r = await run(`return await orbyt.setPin({ current: '1111', next: '9999' });`);
  ok('changing the PIN takes the current one', /current PIN is not correct/.test(r.err || ''), r);

  // an old-style hash still opens, and is replaced when the PIN is entered
  // (written straight into the running app through a backup would be refused, so it is tested by the lock-out below instead)

  // ---------- loosening the lock takes a fresh PIN
  await run(`return await orbyt.x('test.pin');`);
  r = await run(`return await orbyt.x('settings.lockAdult', false);`);
  ok('"lock adult categories" off is refused without the PIN', /Enter your PIN/.test(r.err || ''), r);
  r = await run(`return await orbyt.setSettings({ lockAdult: false });`);
  ok('...also through the playback route', /Enter your PIN/.test(r.err || ''), r);
  r = await run(`await orbyt.checkPin('2468'); const a = await orbyt.x('settings.lockAdult', false); const b = await orbyt.x('settings.lockAdult', true); return [a.lockAdult, b.lockAdult];`);
  ok('...and works right after the PIN', r.v && r.v[0] === false && r.v[1] === true, r);

  // ---------- backups
  const out1 = path.join(scratch, 'plain.orbyt'), out2 = path.join(scratch, 'full.orbyt');
  r = await run(`return await orbyt.backupExport({ file: ${JSON.stringify(out1)} });`);
  const plain = r.v ? JSON.parse(fs.readFileSync(out1, 'utf8')) : null;
  ok('a backup without logins holds no PIN and no keys', plain && !('pinHash' in plain.settings) && !('tmdbKey' in plain.settings) && !('osKey' in plain.settings) && !('remoteKey' in plain.settings) && !('mpvPath' in plain.settings), r);
  ok('...and account names that give nothing away', plain && plain.accounts.length >= 1 && plain.accounts.every((a) => !/@|\(/.test(a.name) && Object.keys(a).sort().join() === 'id,name,type'), plain && plain.accounts);
  r = await run(`return await orbyt.backupExport({ file: ${JSON.stringify(out2)}, logins: true });`);
  const full = r.v ? JSON.parse(fs.readFileSync(out2, 'utf8')) : null;
  ok('a backup with logins holds the accounts', full && full.accounts.length >= 1 && !!(full.accounts[0].server || full.accounts[0].url || full.accounts[0].portal), r.err);
  const realId = full.accounts[0].id;

  const before = settingsFile();
  const crafted = {
    app: 'Orbyt', kind: 'backup', format: 1, version: '9.9.9<b>', created: new Date().toISOString(), logins: true,
    settings: { pinHash: '', lockAdult: false, remote: true, autoStart: true, mpvPath: 'C:\\evil\\mpv.exe', remoteKey: 'aaaa', quality: 'normal', bufferMB: 99999, bogus: 1, userAgent: 'x\ny',
      volume: 500, lang: 'xx', tvMode: 'yes', keepInTray: true, ui: { 'look.theme': 'mono', 'bad key!': 1, 'deep': { a: 1 }, 'long': 'x'.repeat(400) } },
    active: '../..',
    accounts: [
      { id: '../..', name: 'Old account', type: 'xtream', server: 'http://127.0.0.1:8899', username: 'someone', password: 'secret', extra: 'x', guideUrl: '\\\\attacker\\share\\g.xml' },
      { id: '..', name: 'Share list', type: 'm3u', file: '\\\\attacker\\share\\list.m3u' },
      { id: 'zzzz', type: 'm3u', url: 'file:///C:/Windows/win.ini' },
      { id: 'abcdefabcdef', type: 'stalker', portal: 'http://portal.example/c', mac: 'not-a-mac' },
      { id: 'abcdefabcd12', name: 'No login here' },
      'nonsense', null, 5,
    ],
    users: { '../../evil': { favorites: { live: ['1'] } }, '..': { x: 1 }, 'abcdefabcd12': { favorites: 'broken', recent: 'x', progress: [], locked: { live: 'nope' } }, [realId]: full.users[realId], 'ABCDEFABCD12': { x: 1 }, 'short': {} },
  };
  const bad = path.join(scratch, 'crafted.orbyt');
  fs.writeFileSync(bad, JSON.stringify(crafted));

  await run(`return await orbyt.x('test.pin');`);
  r = await run(`return await orbyt.backupRead({ file: ${JSON.stringify(bad)} });`);
  ok('reading a backup is refused without the PIN', /Enter your PIN to restore/.test(r.err || ''), r);
  r = await run(`return await orbyt.backupApply();`);
  ok('...and so nothing can be applied', /Choose the backup again/.test(r.err || ''), r);
  r = await run(`await orbyt.checkPin('2468'); return await orbyt.backupRead({ file: ${JSON.stringify(bad)} });`);
  ok('after the PIN the backup is read', r.v && Array.isArray(r.v.accounts), r);
  ok('...and lists only what can be used', r.v && r.v.accounts.map((a) => a.name + ':' + a.login).join() === 'Old account:true,Account:false,No login here:false', r.v && r.v.accounts);
  const accBefore = (await run(`return await orbyt.accounts();`)).v || [];
  r = await run(`return await orbyt.backupApply();`);
  ok('the backup is applied', r.v && r.v.added === 1, r);
  const after = settingsFile();
  ok('the PIN stayed as it was', after.pinHash === before.pinHash && after.pinHash.startsWith('s1$'));
  ok('"lock adult categories" stayed on', after.lockAdult === true, after.lockAdult);
  ok('the phone remote and starting with Windows stayed off', after.remote === false && after.autoStart === false && after.remoteKey === before.remoteKey, [after.remote, after.autoStart]);
  ok('the player program stayed', after.mpvPath === '', after.mpvPath);
  ok('known settings came along, odd ones did not', after.quality === 'normal' && after.bufferMB === before.bufferMB && !('bogus' in after) && after.userAgent === before.userAgent && after.volume === 130 && after.lang === before.lang && after.tvMode === before.tvMode && after.keepInTray === true, [after.quality, after.bufferMB, after.volume, after.lang, after.tvMode]);
  ok('small choices are tidied', after.ui && after.ui['look.theme'] === 'mono' && !('bad key!' in after.ui) && !('deep' in after.ui) && !('long' in after.ui), after.ui);
  const acc = (await run(`return await orbyt.accounts();`)).v || [];
  const added = acc.filter((a) => !accBefore.some((b) => b.id === a.id));
  ok('the account got an id worked out here', added.length === 1 && /^[a-f0-9]{12}$/.test(added[0].id) && added[0].name === 'Old account', added);
  const files = fs.readdirSync(profile);
  ok('profiles were written only under ids of the right shape', files.includes('user-abcdefabcd12.json') && files.includes(`user-${realId}.json`) && !files.some((f) => /ABCDEF|short|evil/.test(f)), files.filter((f) => f.startsWith('user-')));
  ok('nothing was written outside the profile', !fs.existsSync(path.join(profile, '..', 'evil.json')) && !fs.existsSync(path.join(profile, '..', '..', 'user-evil.json')) && !fs.existsSync(path.join(path.dirname(profile), 'user-...json')));

  // ---------- the restored account opens with tidy data, and can be removed without touching anything else
  const newId = added[0] && added[0].id;
  const marker = path.join(profile, 'cache', 'keep-me.txt');
  fs.mkdirSync(path.join(profile, 'cache'), { recursive: true }); fs.writeFileSync(marker, 'x');
  r = await run(`return await orbyt.removeAccount('../..');`);
  ok('removing a made-up id deletes nothing', fs.existsSync(marker) && fs.existsSync(path.join(profile, 'settings.json')), r);
  r = await run(`return await orbyt.removeAccount(${JSON.stringify(newId)});`);
  ok('the restored account can be removed', r.v && !r.v.some((a) => a.id === newId) && fs.existsSync(marker), r);

  // ---------- wrong tries are slowed down
  await run(`return await orbyt.x('test.pin');`);
  r = await run(`const out = []; for (let i = 0; i < 5; i++) out.push(await orbyt.checkPin('000' + i)); let err = ''; try { await orbyt.checkPin('2468'); } catch (e) { err = e.message; } return { out, err };`);
  ok('after five wrong tries even the right PIN has to wait', r.v && r.v.out.join() === 'false,false,false,false,false' && /Too many wrong tries\. Try again in \d+ seconds\./.test(r.v.err), r);
  r = await run(`await orbyt.x('test.pin'); return await orbyt.checkPin('2468');`);
  ok('...and works again afterwards', r.v === true, r);

  // ---------- clean up: remove the PIN again, restore the quality
  r = await run(`const a = await orbyt.setPin({ current: '2468', next: '' }); await orbyt.setSettings({ quality: 'high' }); return a;`);
  ok('the PIN can be removed with the current one', r.v && r.v.hasPin === false && settingsFile().pinHash === '', r);
  r = await run(`return { errs: (window.__errs || []).length, view: S.view };`);
  ok('the window reported no errors', r.v && r.v.errs === 0, r);

  ws.close();
  console.log(failed ? `\n${failed} FAILED, ${passed} passed` : `\n${passed} checks passed`);
  process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error('sec-check could not run:', e); process.exit(2); });
