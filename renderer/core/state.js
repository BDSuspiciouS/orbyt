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

function show(id) { for (const s of ['login', 'loading', 'shell']) $('#' + s).classList.toggle('hidden', s !== id); }

