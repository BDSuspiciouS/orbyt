'use strict';
// ---------- state ----------
const S = {
  account: null, caps: { vod: true, series: true, catchup: true }, par: { hasPin: false, lockAdult: true }, unlocked: false,
  raw: {}, cats: {}, lists: {}, settings: {}, reminders: [], recs: { active: [], scheduled: [], done: [] }, byId: {}, catCount: {}, lockedCount: {}, user: null, playing: null, view: 'home', adding: false,
  live: { cat: 'all', q: '', sel: null },
  vod: { cat: 'all', q: '', sort: 'added' },
  series: { cat: 'all', q: '', sort: 'added' },
};
const epgCache = new Map();

// Small choices Orbyt remembers (how it looks, how a screen is laid out): pref('live.preview', true) reads one,
// setPref('live.preview', false) saves it. Names are '<part>.<what>'; values are a boolean, a number or a short text.
const pref = (key, fallback) => { const u = (S.settings && S.settings.ui) || {}; return key in u ? u[key] : fallback; };
async function setPref(key, value) {
  S.settings.ui = { ...(S.settings.ui || {}), [key]: value };
  if (key.startsWith('look.')) applyLook();
  try { S.settings.ui = await orbyt.x('prefs.set', { [key]: value }); } catch (e) { toast(e.message, true); }
}

// Another side changed a choice (the controls over the video, a feature in the main process): keep up.
orbyt.on('x:prefs', (ui) => { if (S.settings) S.settings.ui = ui; if (typeof applyLook === 'function' && S.account) applyLook(); });

function show(id) { for (const s of ['login', 'loading', 'shell']) $('#' + s).classList.toggle('hidden', s !== id); }

