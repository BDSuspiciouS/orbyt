'use strict';
// Orbyt feature: picture and sound modes, "What did they say?", subtitles your way (main process).
// Everything here is a property or a labelled filter of the running engine, so nothing restarts and nothing reloads.
// The first part is plain logic (test/av-test.js runs it without the app), register() below uses it.

// ---------- sound ----------
const MODES = ['off', 'night', 'voices', 'phones'];
// With 5.1 sound the voices have a channel of their own; with stereo they have to be found first.
function soundFilter(mode, channels) {
  if (mode === 'night') return 'lavfi=[acompressor=threshold=0.089:ratio=6:attack=20:release=300:makeup=4]';
  if (mode === 'phones') return 'lavfi=[aformat=channel_layouts=stereo,crossfeed=strength=0.4]';
  if (mode === 'voices') {
    return channels >= 6
      ? 'lavfi=[aformat=channel_layouts=5.1,pan=stereo|FL=0.4*FL+0.85*FC+0.3*BL|FR=0.4*FR+0.85*FC+0.3*BR]'
      : 'lavfi=[aformat=channel_layouts=stereo,dialoguenhance=enhance=2,pan=stereo|FL=FL+0.7*FC|FR=FR+0.7*FC,equalizer=f=3000:t=q:w=1:g=4]';
  }
  return '';
}
const EVEN = 'lavfi=[dynaudnorm=f=250:g=15:p=0.95]';

// ---------- picture ----------
const PICTURES = ['standard', 'cinema', 'sport', 'vivid'];
const LOOKS = {
  standard: { brightness: 0, contrast: 0, saturation: 0, gamma: 0, warm: 0, sharp: 0 },
  cinema: { brightness: 0, contrast: 2, saturation: -4, gamma: 0, warm: 1, sharp: 0, deband: true },
  sport: { brightness: 2, contrast: 4, saturation: 6, gamma: 2, warm: 0, sharp: 0.3 },
  vivid: { brightness: 2, contrast: 9, saturation: 20, gamma: 0, warm: 0, sharp: 0.15 },
};
const SHARPEN = [0, 0.45, 0.95];
// Everything the engine is told about the picture. base: what it had when it started; high: the setting "Picture quality".
function pictureProps(mode, { sharpen = 0, glow = true, sd = false, high = true } = {}, base = {}) {
  const l = LOOKS[mode] || LOOKS.standard;
  return {
    brightness: l.brightness, contrast: l.contrast, saturation: l.saturation, gamma: l.gamma,
    deband: !!(l.deband || sd || base.deband),
    scale: sd && !high ? 'spline36' : base.scale || 'lanczos',   // "High" already has the best one
    'border-background': glow ? 'blur' : 'color',
    'background-blur-radius': 48,
    warm: l.warm, sharp: Math.max(l.sharp, SHARPEN[sharpen] || 0),
  };
}
const SPORT = new RegExp('\\b(?:' + ['sports?', 'eurosport', 'bein ?sports?', 'espn', 'dazn', 'football', 'soccer', 'voetbal', 'fussball', 'futbol', 'calcio',
  'formula 1', 'formule 1', 'formel 1', 'f1', 'motogp', 'tennis', 'nba', 'nfl', 'nhl', 'ufc', 'boxing', 'boksen', 'cricket', 'rugby', 'ice hockey', 'ijshockey',
  'wielrennen', 'schaatsen', 'snooker', 'eredivisie', 'premier league', 'champions league', 'europa league', 'la liga', 'bundesliga', 'serie a', 'ligue 1', 'grand prix'].join('|') + ')\\b');
const plain = (s) => String(s || '').slice(0, 300).toLowerCase().replace(/ß/g, 'ss').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[_|:.\-]+/g, ' ');
// what plays -> the mode Automatic chooses
function guess({ live, film, category, channel, programme }) {
  if (film) return 'cinema';
  if (SPORT.test(plain(programme)) || (live && (SPORT.test(plain(channel)) || SPORT.test(plain(category))))) return 'sport';
  return 'standard';
}

// ---------- subtitles ----------
const SIZE = { small: 0.8, normal: 1, large: 1.3, xl: 1.65 };
const COLOR = { white: '#FFFFFF', yellow: '#FFE45C', grey: '#C9CCD6' };
const BACK = {
  outline: { 'sub-border-style': 'outline-and-shadow', 'sub-outline-size': 2.4, 'sub-shadow-offset': 1, 'sub-back-color': '#AF000000' },
  shadow: { 'sub-border-style': 'outline-and-shadow', 'sub-outline-size': 0.6, 'sub-shadow-offset': 3, 'sub-back-color': '#E6000000' },
  box: { 'sub-border-style': 'background-box', 'sub-outline-size': 0, 'sub-shadow-offset': 8, 'sub-back-color': '#C8000000' },
};
const PLACE = { bottom: 100, higher: 88, top: 12 };
const own = (map, key, fallback) => (Object.hasOwn(map, key) ? key : fallback);
function subProps(look) {
  const size = own(SIZE, look.size, 'normal'), color = own(COLOR, look.color, 'white'), back = own(BACK, look.back, 'outline'), place = own(PLACE, look.place, 'bottom');
  const same = size === 'normal' && color === 'white' && back === 'outline';
  return {
    'sub-scale': SIZE[size], 'secondary-sub-scale': SIZE[size], 'sub-color': COLOR[color], ...BACK[back],
    'sub-pos': PLACE[place], 'secondary-sub-pos': place === 'top' ? 100 : 0,
    'sub-ass-override': same ? 'scale' : 'force',   // subtitles with a style of their own follow a choice, and keep theirs without one
  };
}
const LANG3 = { dut: 'nl', nld: 'nl', ger: 'de', deu: 'de', fre: 'fr', fra: 'fr', spa: 'es', por: 'pt', pol: 'pl', tur: 'tr', swe: 'sv', gre: 'el', ell: 'el', cze: 'cs', ces: 'cs', rum: 'ro', ron: 'ro' };
const lang2 = (l) => { const s = String(l || '').trim().toLowerCase().split(/[-_]/)[0]; return LANG3[s] || s.slice(0, 2); };
// the subtitle track for "What did they say?": the one that is on, else the user's language, else the first
function pickSub(tracks, wanted) {
  const subs = (Array.isArray(tracks) ? tracks : []).filter((t) => t.type === 'sub');
  const on = subs.find((t) => t.selected && t['main-selection'] !== 1);
  if (on) return on;
  for (const w of String(wanted || '').split(',').map(lang2).filter(Boolean)) { const hit = subs.find((t) => lang2(t.lang) === w); if (hit) return hit; }
  return subs[0] || null;
}
// ten seconds back, or as far as the buffer goes; null when there is nothing to go back to
function backTo(pos, start, by = 10) {
  if (!Number.isFinite(pos)) return null;
  const to = Math.max(Number.isFinite(start) ? start : 0, pos - by);
  return pos - to >= 1 ? to : null;
}

exports.logic = { soundFilter, pictureProps, guess, subProps, pickSub, backTo, lang2, PICTURES, MODES };

// A small sharpening pass on the graphics card, with a touch of warmth for Cinema. (The engine's own --sharpen does nothing.)
const SHADER = `//!PARAM av_sharp
//!TYPE float
//!MINIMUM 0.0
//!MAXIMUM 2.0
0.0

//!PARAM av_warm
//!TYPE float
//!MINIMUM 0.0
//!MAXIMUM 1.0
0.0

//!HOOK MAIN
//!BIND HOOKED
//!DESC Orbyt sharpen and warmth
vec4 hook() {
  vec4 c = HOOKED_tex(HOOKED_pos);
  vec3 n = HOOKED_texOff(vec2(0.0, -1.0)).rgb, s = HOOKED_texOff(vec2(0.0, 1.0)).rgb;
  vec3 w = HOOKED_texOff(vec2(-1.0, 0.0)).rgb, e = HOOKED_texOff(vec2(1.0, 0.0)).rgb;
  vec3 lo = min(c.rgb, min(min(n, s), min(w, e))), hi = max(c.rgb, max(max(n, s), max(w, e)));
  vec3 d = c.rgb - (n + s + w + e) * 0.25;
  vec3 room = (hi - lo) * 0.25;
  c.rgb = clamp(c.rgb + d * av_sharp, lo - room, hi + room);
  c.rgb *= mix(vec3(1.0), vec3(1.015, 1.0, 0.93), av_warm);
  return c;
}
`;

exports.register = (ctx) => {
  const { mpv, path, fs } = ctx;
  const shader = path.join(ctx.DATA, 'mpv', 'av-look.glsl');
  let engine = null, shaderOk = false;   // engine: what this running engine was told; a new engine knows nothing
  let programme = '', category = '', sd = false, channels = 2, what = null, saidNone = null, second = null, line = Promise.resolve();

  mpv.observe('audio-params');

  // One change at a time, in order: two quick clicks never cross each other.
  const inLine = (fn) => { const p = line.then(fn); line = p.catch(() => {}); return p; };
  const mine = () => ((ctx.user && ctx.user.mine) || {}).av || {};
  const isFilm = () => !!mpv.queue && (mpv.queue.mode !== 'live') && !!(mpv.current() || {}).key;
  const live = () => !!mpv.queue && mpv.queue.mode === 'live';
  const spot = () => { const it = mpv.current(); return !it ? null : live() ? String(it.key) : isFilm() ? 'films' : 'other'; };

  function picture() {
    const it = mpv.current() || {}, kept = mine().picture || {}, k = spot();
    const auto = guess({ live: live(), film: isFilm(), category, channel: it.title, programme: programme || (live() ? '' : it.title) });
    const here = k && Object.hasOwn(kept, k) ? kept[k] : null, general = ctx.pref('av.picture', 'auto');
    const choice = [here, general].find((x) => x === 'auto' || PICTURES.includes(x)) || 'auto';
    return { choice, here: !!here, mode: choice === 'auto' ? auto : choice };
  }
  const report = () => ctx.player.send('av.state', state());
  function state() {
    const p = picture();
    return { ...p, sd, live: live(), film: isFilm(), what: what ? { from: what.to, end: what.end, subs: what.subs } : null };
  }

  async function tell(props) {
    for (const [k, v] of Object.entries(props)) {
      if (!engine || engine.told[k] === v) continue;
      const e = engine;
      try { await mpv.cmd(['set_property', k, v]); e.told[k] = v; } catch {}
    }
  }
  async function filter(label, want) {
    const e = engine;
    if (!e || (e.told[label] || '') === want) return;
    try { await mpv.cmd(want ? ['af', 'add', '@' + label + ':' + want] : ['af', 'remove', '@' + label]); e.told[label] = want; } catch {}
  }
  async function shade(sharp, warm) {
    const e = engine, on = sharp > 0 || warm > 0;
    if (!e) return;
    if (on && !shaderOk) { try { await fs.promises.mkdir(path.dirname(shader), { recursive: true }); await fs.promises.writeFile(shader, SHADER); shaderOk = true; } catch { return; } }
    try {
      for (const [k, v] of [['av_sharp', sharp], ['av_warm', warm]]) {
        if (on && e.told[k] !== v) { await mpv.cmd(['change-list', 'glsl-shader-opts', 'append', k + '=' + v]); e.told[k] = v; }
      }
      if (!!e.told.shader !== on) { await mpv.cmd(['change-list', 'glsl-shaders', on ? 'append' : 'remove', shader]); e.told.shader = on; }
    } catch {}
  }
  async function apply() {
    if (!mpv.running() || !mpv.current()) return;
    if (!engine) {
      const mark = engine = { told: {}, base: {} };
      const [deband, scale] = [await mpv.get('deband'), await mpv.get('scale')];
      mark.base = { deband, scale };
    }
    const mode = what ? 'voices' : own({ off: 1, night: 1, voices: 1, phones: 1 }, ctx.pref('av.sound', 'off'), 'off');
    await filter('av-mode', soundFilter(mode, channels));
    await filter('av-even', ctx.pref('av.even', false) === true ? EVEN : '');
    if (!engine) return;
    const { warm, sharp, ...props } = pictureProps(picture().mode, { sharpen: ctx.pref('av.sharpen', 0), glow: ctx.pref('av.glow', true) !== false, sd, high: ctx.settings.quality !== 'normal' }, engine.base);
    await tell(props);
    await shade(sharp, warm);
    await tell(subProps({ size: ctx.pref('av.subSize'), color: ctx.pref('av.subColor'), back: ctx.pref('av.subBack'), place: ctx.pref('av.subPlace') }));
    report();
  }
  const sync = () => inLine(apply);

  // The category of a channel, by name. The lists are in memory already; this asks the provider nothing.
  async function findCategory(it) {
    if (!it.chId || !ctx.source) return '';
    try {
      const c = (await ctx.source.list('live')).find((x) => String(x.id) === String(it.chId));
      const g = c && (await ctx.source.categories('live')).find((x) => String(x.id) === String(c.cat));
      return g ? String(g.name) : '';
    } catch { return ''; }
  }
  let lastItem = null;
  mpv.beforeLoad(async (it) => {
    stopWhat();
    if (it !== lastItem) { lastItem = it; programme = ''; second = null; category = live() ? await findCategory(it) : ''; }
    if (mpv.current() === it) await sync();
  });
  mpv.on('loaded', async () => {
    const it = mpv.current();
    await sync();
    // the second language somebody chose comes on wherever it exists
    const want = ctx.pref('av.second', '');
    if (!want || second === it) return;
    second = it;
    const tracks = await mpv.get('track-list');
    if (mpv.current() !== it || !Array.isArray(tracks)) return;
    const subs = tracks.filter((t) => t.type === 'sub'), first = subs.find((t) => t.selected);
    const hit = subs.find((t) => lang2(t.lang) === want && t !== first);
    if (hit && first) setLocal('secondary-sid', hit.id);
  });
  mpv.on('exit', () => { engine = null; lastItem = null; stopWhat(); });
  const hear = (n) => { if (n > 0 && n !== channels) { channels = n; sync(); } };
  mpv.on('prop', (name, value) => {
    if (name === 'video-params/h' && value > 0) { const v = value < 720; if (v !== sd) { sd = v; sync(); } }
    // the track list says how many channels a track has; 'audio-params' alone is not told again when only the input of a filter changed
    if (name === 'track-list' && Array.isArray(value)) { const t = value.find((x) => x.type === 'audio' && x.selected); if (t) hear(t['demux-channel-count']); }
    if (name === 'audio-params' && value) hear(value['channel-count']);
    if (name === 'time-pos' && what && typeof value === 'number') watch(value);
  });

  // ---------- What did they say? ----------
  // Only for the file that plays: the engine itself puts these back when the next one opens.
  const setLocal = (prop, v) => mpv.cmd(['set_property', 'file-local-options/' + prop, v]).catch(() => {});
  function watch(pos) {
    // right after a jump the old position still comes in for a moment
    if (!what.there) { if (pos < what.end - 0.5 && pos >= what.to - 3) what.there = true; else if (Date.now() - what.at > 5000) endWhat(); return; }
    if (pos >= what.end || pos < what.to - 3) endWhat();
  }
  // Forget it at once (another channel, the engine is gone): the subtitle options were for that file only.
  function stopWhat() { if (what) { what = null; ctx.player.send('av.state', state()); } }
  const endWhat = () => inLine(async () => {
    const w = what; if (!w) return;
    what = null;
    if (mpv.current() === w.item && mpv.running()) {
      // what somebody chose by hand in the middle stays
      if (w.sid !== undefined && await mpv.get('sid') === w.track) await setLocal('sid', w.sid === false ? 'no' : w.sid);
      if (w.hidden && await mpv.get('sub-visibility') === true) await setLocal('sub-visibility', false);
      if (w.paused) await mpv.set('pause', true);
    }
    await apply();
  });
  const startWhat = () => inLine(async () => {
    const it = mpv.current();
    if (!it || !mpv.running() || mpv.loading) return false;
    const [pos, cache, seekable, tracks] = [await mpv.get('time-pos'), await mpv.get('demuxer-cache-state'), await mpv.get('seekable'), await mpv.get('track-list')];
    // live TV can only go back in what has been kept
    const ranges = (cache && cache['seekable-ranges']) || [], at = what && Date.now() - what.at < 1500 ? what.to : pos;
    const range = ranges.find((r) => at >= r.start - 1 && at <= r.end + 1);
    const start = live() ? (range ? range.start : at) : 0;
    const to = seekable === false && !range ? null : backTo(at, start);
    if (mpv.current() !== it) return false;
    if (to === null) { if (!what) mpv.osd('There is nothing to go back to yet.', 2500); return !!what; }
    if (!what) {
      const w = { item: it, end: pos, subs: '' }, t = pickSub(tracks, ctx.settings.subLang);
      w.paused = (await mpv.get('pause')) === true;
      if (t) {
        w.subs = 'on';
        const sid = await mpv.get('sid');
        if (sid !== t.id) { w.sid = sid; w.track = t.id; await setLocal('sid', t.id); }
        if (await mpv.get('sub-visibility') === false) { w.hidden = true; await setLocal('sub-visibility', true); }
      } else if (saidNone !== it) { saidNone = it; w.subs = 'none'; }
      if (mpv.current() !== it) return false;
      what = w;
    }
    Object.assign(what, { to, at: Date.now(), there: false });
    const w = what;
    try { await mpv.cmd(['seek', to, 'absolute', 'exact']); } catch { endWhat(); return false; }
    if (what !== w) return false;
    await mpv.set('pause', false);
    await apply();
    return true;
  });

  // ---------- what the windows may ask ----------
  // This choice for what plays now: a channel remembers its own, films and series share one.
  function pick(mode) {
    if (mode !== 'auto' && !PICTURES.includes(mode)) throw new Error('Unknown picture mode.');
    const k = spot();
    if (!k || !ctx.user) throw new Error('Nothing is playing right now.');
    const all = { ...(mine().picture || {}) };
    delete all[k];   // the newest goes last, so the oldest leaves first
    if (mode !== 'auto' || ctx.pref('av.picture', 'auto') !== 'auto') all[k] = mode;
    for (const old of Object.keys(all).slice(0, -300)) delete all[old];
    ctx.user.mine = { ...(ctx.user.mine || {}), av: { ...mine(), picture: all } };
    ctx.saveUser();
    return sync().then(state);
  }
  async function pickSecond(id) {
    const tracks = await mpv.get('track-list');
    const t = (Array.isArray(tracks) ? tracks : []).find((x) => x.type === 'sub' && x.id === id);
    await setLocal('secondary-sid', t ? t.id : 'no');
    ctx.setPrefs({ 'av.second': t ? lang2(t.lang) || null : null });
  }
  for (const on of [ctx, ctx.player]) {
    on.handle('av.what', () => startWhat());
    on.handle('av.pick', (mode) => pick(mode));
  }
  ctx.player.handle('av.end', () => endWhat());
  ctx.player.handle('av.state', () => state());
  ctx.player.handle('av.sync', () => sync());
  ctx.player.handle('av.second', (id) => pickSecond(id));
  // the title of the programme that is on, from the guide the controls already have
  ctx.player.handle('av.programme', (chId, title) => {
    const it = mpv.current();
    if (!it || !live() || String(it.chId) !== String(chId) || typeof title !== 'string') return;
    if (programme !== title.slice(0, 300)) { programme = title.slice(0, 300); return sync(); }
  });
};
