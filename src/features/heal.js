'use strict';
// Orbyt feature: playback that repairs itself (main process). See DEVELOPMENT.md, "Main-process features".
// Follows what the player reports, decides with src/heal.js, loads again through mpv.load() (which checks every
// address), and tells the controls over the video in 'heal.state' what is going on. While a stream plays well nothing
// runs here but two one-shot timers per channel; every timer dies when another item opens or the player closes.
const { net } = require('electron');
const { kindOfLine, judge, openLimit, Dryness, Ladder, Memory, otherFormat, resumeAt } = require('../heal');

exports.register = (ctx) => {
  const { mpv } = ctx;
  const on = () => ctx.pref('heal.repair', true), backupOn = () => ctx.pref('heal.backup', true);
  const T = {};
  const later = (name, ms, fn) => { clearTimeout(T[name]); T[name] = setTimeout(() => { delete T[name]; fn(); }, ms); };
  const drop = (...names) => { for (const n of names.length ? names : Object.keys(T)) { clearTimeout(T[n]); clearInterval(T[n]); delete T[n]; } };

  const ladder = new Ladder();
  let dry = new Dryness();
  let it = null;            // the item that is looked after
  let labels = [];          // the names of its versions ("HD", "SD"), told by the main window
  let labelsFor = '';
  let loaded = false, moving = false, played = false;
  let paused = false, starved = false, idle = false;
  let trouble = false;      // from the moment something is wrong until the picture moves again
  let told = null;          // what the controls were last told
  let line = '';            // why, according to the engine's log since the last load
  let since = 0, seekAt = 0, speeds = [], had = null, need = 0;
  let from = 0;             // where a film continues
  let slowTold = 0, why = null, turn = 0;

  // ---------- which version of a channel ----------
  const live = () => !!mpv.queue && mpv.queue.mode === 'live';
  const versions = () => 1 + ((it && it.fallbacks && it.fallbacks.length) || 0);
  const at = () => (it && it.heal) || { v: 0, fmt: null };
  const isXtream = () => { try { return ctx.source.accountInfo().type === 'xtream'; } catch { return false; } };
  // The other stream format, when this provider says it has both.
  function formats() {
    try {
      const a = ctx.source.accountInfo(), have = a.type === 'xtream' && Array.isArray(a.formats) ? a.formats : [];
      const now = ctx.settings.liveFormat === 'm3u8' ? 'm3u8' : 'ts', other = now === 'ts' ? 'm3u8' : 'ts';
      return have.includes(other) ? [other] : [];
    } catch { return []; }
  }
  function choose(v, fmt) {
    it.heal = { v, fmt: fmt || null };
    const get = v ? it.fallbacks[v - 1] : it.resolve;
    it.pick = v || fmt ? async () => { const u = await get(); return fmt ? otherFormat(u, fmt) : u; } : null;
  }
  const label = (v) => (it && labelsFor === it.key && labels.length === versions() ? labels[v] : null);
  const RANK = { '4K': 4, FHD: 3, HD: 2, '': 1.5, SD: 1 };
  function lighter() {
    const mine = label(at().v); if (mine === null) return -1;
    let best = -1;
    for (let v = 0; v < versions(); v++) if (RANK[label(v)] < RANK[mine] && (best < 0 || RANK[label(v)] > RANK[label(best)])) best = v;
    return best;
  }

  // ---------- what worked before ----------
  let memory = new Memory(), memoryOf = null;
  const fileOf = (id) => ctx.path.join(ctx.DATA, `heal-${id}.json`);
  function recall() {
    const id = ctx.activeId;
    if (id === memoryOf) return;
    memoryOf = id;
    memory = new Memory(id ? ctx.readJson(fileOf(id), []) : []);
  }
  const keep = (changed) => { if (changed && memoryOf) { try { ctx.writeJson(fileOf(memoryOf), memory.toJSON()); } catch {} } };
  ctx.onAccount(recall);

  // ---------- telling the controls ----------
  function tell(phase, more) {
    told = phase ? { phase, live: live(), first: !played, ...more } : null;
    ctx.player.send('heal.state', told);
  }
  function reset() {
    drop(); turn++;
    ladder.reset(); dry = new Dryness();
    loaded = moving = played = starved = trouble = false;
    speeds = []; need = 0; line = ''; why = null; seekAt = 0; slowTold = 0;
    if (told) tell(null);
  }

  mpv.on('opening', (item, again) => {
    drop('watch', 'open', 'good', 'keep');
    loaded = moving = false; line = ''; paused = false;
    if (again) { ladder.attempted(Date.now()); } else {
      reset();
      it = item; from = mpv.from;
      item.heal = null; item.pick = null;
      if (live() && on() && item.resolve) {
        recall();
        const r = backupOn() && memory.get(String(item.chId), versions(), Date.now());
        if (r && (!r.fmt || formats().includes(r.fmt))) choose(r.v, r.fmt);
      }
    }
    if (on()) later('open', openLimit(live(), ladder.tries), () => stopped('hang'));
  });
  mpv.on('loaded', () => { loaded = true; drop('open'); look(); });
  mpv.on('log', (text) => { const k = kindOfLine(text); if (k) line = k; });
  mpv.on('seek', () => { seekAt = Date.now(); if (since) since = seekAt; });
  mpv.on('exit', () => { reset(); it = null; });
  mpv.on('error', () => { drop('open', 'watch', 'again', 'pill'); if (told && told.phase !== 'card') tell(null); });

  mpv.on('prop', (name, value) => {
    if (name === 'time-pos') { if (!moving && loaded && typeof value === 'number' && !idle && !starved) alive(); return; }
    if (name === 'pause') paused = !!value;
    else if (name === 'paused-for-cache') starved = !!value;
    else if (name === 'core-idle') idle = !!value;
    else {
      if (name === 'video-bitrate' && value > 0) need = value;
      return;
    }
    look();
  });

  // ---------- the watchdog ----------
  // Standing still while nobody paused starts a look once a second; moving again ends it.
  function look() {
    const still = on() && loaded && !paused && (starved || idle);
    if (!still) { drop('watch'); since = 0; if (loaded && !paused && !starved && !idle && typeof mpv.pos === 'number' && mpv.placed && !moving) alive(); return; }
    if (T.watch) return;
    if (moving && starved) dry.add(Date.now());
    moving = false; drop('good', 'keep');
    since = Date.now(); speeds = []; had = null;
    T.watch = setInterval(tick, 1000);
  }
  async function tick() {
    // What comes in is read from how the buffer grows: the engine's own speed keeps its last value when nothing comes at all.
    const mine = turn, c = await mpv.get('demuxer-cache-state');
    if (mine !== turn || !T.watch || !it) return;
    const now = Date.now(), size = c && +c['total-bytes'];
    if (size >= 0) {
      if (had && now > had.t) { speeds.push(Math.max(0, size - had.size) / ((now - had.t) / 1000)); if (speeds.length > 60) speeds.shift(); }
      had = { size, t: now };
    }
    const still = now - since, avg = speeds.slice(-4).reduce((a, b) => a + b, 0) / Math.max(1, Math.min(4, speeds.length));
    const grace = now - seekAt < 60000 && seekAt >= since - 1000 ? 8000 : 0;
    if (starved && avg > 2000 && dry.slow(now, still) && now - slowTold > 600000) { slowTold = now; slowly(); }
    if (judge({ still, speed: avg, live: live(), grace }) === 'hang') stopped(avg > 2000 ? 'slow' : 'hang');
  }
  function slowly() {
    const gets = (speeds.reduce((a, b) => a + b, 0) / Math.max(1, speeds.length)) * 8;
    const l = live() ? lighter() : -1;
    tell('slow', { needs: need > gets ? need : 0, gets: need > gets ? gets : 0, to: l, toName: l >= 0 ? label(l) : null });
  }

  // The picture moves (again).
  function alive() {
    line = '';
    moving = true;
    const first = !played, was = trouble;
    played = true; trouble = false;
    drop('watch', 'pill'); since = 0;
    const spoke = told && told.phase !== 'slow';
    if (live() && at().v && was) tell('backup', { v: at().v, name: label(at().v), mainName: label(0) });
    else if (spoke) tell(first || told.phase === 'switch' ? null : 'back');
    if (!on()) return;
    // Fine for a while: the next trouble starts at the first step again. Fine for a minute: remember this version.
    later('good', 20000, () => { ladder.reset(); });
    if (live()) later('keep', 60000, () => { if (it && it.heal) { recall(); keep(memory.good(String(it.chId), at().v, versions(), at().fmt, Date.now())); } });
  }

  // ---------- the repair ----------
  // Something stopped: `kind` is what we saw. Returns true when this feature takes care of it.
  function stopped(kind) {
    if (!it || it !== mpv.current() || !on()) return false;
    if (T.again) return true; // already on its way
    drop('watch', 'open', 'good', 'keep');
    if (kind === 'end' || kind === 'hang') kind = line || kind;
    if (!live()) { if (mpv.placed) from = resumeAt(mpv.pos); mpv.saveProgress(true); }
    const now = Date.now();
    if (moving) dry.add(now);
    const quietly = moving && !trouble; // it played until now: a repair that works at once is not worth a word
    if (!why || !at().v) why = { kind, v: at().v, name: label(at().v), t: now };
    if (live() && it.heal && it.chId) { recall(); if (memory.get(String(it.chId), versions(), now)) keep(memory.bad(String(it.chId))); }
    trouble = true; loaded = moving = false;
    const step = ladder.next(now, kind, at(), { live: live(), versions: versions(), formats: live() ? formats() : [], backup: backupOn() });
    if ((kind === 'hang' || kind === 'slow') && !(step.wait < 1000)) mpv.cmd(['stop']).catch(() => {}); // let go of the line before asking again
    if (step.do === 'card' || step.card) card(step.do === 'card');
    else if (quietly && step.wait < 1000) later('pill', 1800, () => tell('repair'));
    else tell('repair');
    if (step.do === 'load') later('again', step.wait, () => attempt(step.v, step.fmt));
    return true;
  }
  function attempt(v, fmt) {
    if (!it || it !== mpv.current()) return;
    if (live() && it.resolve) choose(v, fmt);
    mpv.load(true, live() ? 0 : from);
  }

  // Nothing helped so far: say what seems to be wrong. For a channel the tries go on quietly behind the card.
  function card(last) {
    let kind = ladder.verdict();
    if ((kind === 'silent' || kind === 'offline') && !net.isOnline()) kind = 'offline';
    const more = { kind, last, name: label(at().v), next: live() && mpv.queue.items.length > 1 };
    if (mpv.loading) { mpv.loading = false; mpv.emit('error'); } // the "Opening channel" wheel has nothing to wait for any more
    if (told && told.phase === 'card' && told.kind === kind && told.last === last) return;
    tell('card', { ...more, ...(told && told.phase === 'card' && told.kind === kind ? { use: told.use, dead: told.dead } : {}) });
    if (kind === 'refuse') ask();
  }
  // The provider refuses. It can say how many screens the subscription allows; the player has let go of the stream by now.
  let asked = 0;
  async function ask() {
    if (!isXtream() || Date.now() - asked < 60000) return;
    asked = Date.now();
    const mine = turn;
    let more = null;
    try { const a = await ctx.source.auth(); if (a.maxConnections > 0 && a.activeConnections >= a.maxConnections) more = { use: { max: a.maxConnections, now: a.activeConnections } }; }
    catch (e) { if (/not active/i.test(e.message)) more = { dead: true }; }
    if (more && mine === turn && told && told.phase === 'card') tell('card', { ...told, ...more });
  }
  mpv.healer = (reason) => stopped(reason === 'error' ? line || 'hang' : 'end');

  // ---------- what the user can ask for ----------
  function retry() {
    if (!mpv.current() || it !== mpv.current()) return false;
    drop('again', 'pill', 'open', 'watch');
    if (!live() && mpv.placed) from = resumeAt(mpv.pos);
    if (T.pressed) return false;   // twice quickly is once
    later('pressed', 1500, () => {});
    trouble = true; ladder.reset();
    tell('repair', { asked: true });
    attempt(at().v, at().fmt);
    return true;
  }
  function use(v) {
    if (!live() || !it || it !== mpv.current() || !it.resolve || !Number.isInteger(v) || v < 0 || v >= versions() || v === at().v || T.pressed) return false;
    later('pressed', 1000, () => {});
    drop('again', 'pill', 'open', 'watch');
    ladder.reset(); why = null; trouble = false; dry = new Dryness();
    recall(); keep(memory.bad(String(it.chId)));
    choose(v, null);
    tell('switch', { name: label(v) });
    mpv.load(true, 0);
    return true;
  }
  async function info() {
    if (!it || !mpv.current()) return null;
    const speed = await mpv.get('cache-speed'), p = ctx.player.props();
    if (!it) return null;
    return { live: live(), speed: typeof speed === 'number' ? speed : null, buffer: +p['demuxer-cache-duration'] || 0,
      word: trouble || (told && told.phase === 'card') ? 'repair' : !loaded ? 'open' : dry.recent(Date.now()) >= 3 ? 'unsteady' : 'steady',
      v: at().v, names: Array.from({ length: live() ? versions() : 0 }, (_, i) => label(i)), why: at().v ? why : null };
  }
  const labelsIn = (key, list) => {
    if (typeof key !== 'string' || key.length > 300 || !Array.isArray(list) || list.length > 50) return false;
    labelsFor = key; labels = list.map((x) => (Object.hasOwn(RANK, String(x)) ? String(x) : ''));
    return true;
  };
  ctx.handle('heal.names', labelsIn);
  ctx.handle('heal.retry', retry);
  ctx.handle('heal.other', () => (it ? use((at().v + 1) % versions()) : false));
  ctx.player.handle('heal.retry', retry);
  ctx.player.handle('heal.use', use);
  ctx.player.handle('heal.info', info);
  ctx.player.handle('heal.state', () => told);
  ctx.onQuit(() => drop());
};
