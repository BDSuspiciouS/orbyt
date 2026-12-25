'use strict';
/* global pl, ORBYT_LOCALE */
// Orbyt's own controls, drawn over the video. mpv renders the picture underneath; everything here talks to it
// through the main process (window.pl, see player-preload.js).
//
// This file is the heart: what plays, what the player is told, and the places where the other files in this
// folder (and every feature) plug in without touching each other:
//   Player.button({ id, order, icon, title, show, on, run })     a button in the bar
//   Player.key('ctrl+r, r', fn)                                   a key; return false to let the next one have it
//   Player.section('opts' | 'tracks', { id, order, title, show, html, click })   a part of a menu
//   Player.layer('name')                                          an element of your own over the video
//   Player.open('name') / Player.toggle('name')                   one thing open at a time (a menu, the list)
//   Player.on(event, fn)   queue, item, loaded, prop, prop:<name>, shape, epg, rec, opened, closed, show, hide, ready
// The full list with examples is in DEVELOPMENT.md.

// gamepad in the player: A pause, X audio & subtitles, Y channel list, Back closes, Start fullscreen (pad.js)
window.PAD_KEYS = { 0: ' ', 2: 'a', 3: 'l', 8: 'Backspace', 9: 'f' };
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const hms = (s) => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${m}:${String(x).padStart(2, '0')}`; };
const clock = (ms) => new Date(ms).toLocaleTimeString(ORBYT_LOCALE, { hour: '2-digit', minute: '2-digit' });
const call = (t, a) => pl.call(t, a).catch(() => {});

const I = {
  play: '<svg viewBox="0 0 24 24" class="f"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" class="f"><rect x="6" y="4.5" width="4" height="15" rx="1.2"/><rect x="14" y="4.5" width="4" height="15" rx="1.2"/></svg>',
  vol: '<svg viewBox="0 0 24 24"><path d="M4 9.5h3.5L12 5v14l-4.5-4.5H4z" class="f"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/></svg>',
  volLow: '<svg viewBox="0 0 24 24"><path d="M4 9.5h3.5L12 5v14l-4.5-4.5H4z" class="f"/><path d="M15.5 9a4 4 0 0 1 0 6"/></svg>',
  muted: '<svg viewBox="0 0 24 24"><path d="M4 9.5h3.5L12 5v14l-4.5-4.5H4z" class="f"/><path d="m16 9.5 5 5M21 9.5l-5 5"/></svg>',
  fs: '<svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
  fsExit: '<svg viewBox="0 0 24 24"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg>',
  chk: '<svg viewBox="0 0 24 24" class="chk"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  rec: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.6" class="f"/></svg>',
  multi: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="8" height="7" rx="1.5"/><rect x="13" y="4" width="8" height="7" rx="1.5"/><rect x="3" y="13" width="8" height="7" rx="1.5"/><rect x="13" y="13" width="8" height="7" rx="1.5"/></svg>',
  dock: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2.5"/><rect x="12" y="12" width="7" height="5.5" rx="1.2" class="f"/></svg>',
  float: '<svg viewBox="0 0 24 24"><path d="M11 5H6.5A2.5 2.5 0 0 0 4 7.5v10A2.5 2.5 0 0 0 6.5 20h10a2.5 2.5 0 0 0 2.5-2.5V13"/><path d="M14 4h6v6M20 4l-8 8"/></svg>',
  sliders: '<svg viewBox="0 0 24 24"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>',
  subs: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M7 13h4M13 13h4M7 16h7"/></svg>',
  list: '<svg viewBox="0 0 24 24"><path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/></svg>',
  expand: '<svg viewBox="0 0 24 24"><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  shot: '<svg viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="14" rx="2"/><circle cx="12" cy="13" r="3.5"/><path d="M8 6l1.5-2h5L16 6"/></svg>',
};

const st = {
  queue: null, props: {}, shape: 'full', fullscreen: false, loading: true, epg: [], epgFor: null,
  behind: false, drag: false, open: null, stats: false, remain: true,
  lastIndex: null, aspect: 'auto', sleepAt: 0, rec: null, onlineSubs: false,
};
const ui = $('#ui');
const live = () => !!st.queue && st.queue.mode === 'live';
const cur = () => (st.queue ? st.queue.items[st.queue.index] : null);
const small = () => st.shape !== 'full';

// ---------- the plug-in points ----------
const bus = {}, buttons = [], keys = {}, sections = { opts: [], tracks: [] }, holds = new Set();
const P = window.Player = {
  st, I, live, cur, small, call, hms, clock, esc,
  x: (name, ...args) => pl.x(name, ...args),
  // The same small choices the main window keeps with pref/setPref: Player.pref('av.mode', 'off'), Player.setPref('av.mode', 'night').
  pref: (key, fallback) => (st.prefs && key in st.prefs ? st.prefs[key] : fallback),
  setPref: (key, value) => { st.prefs = { ...(st.prefs || {}), [key]: value }; return pl.x('prefs.set', { [key]: value }).catch(() => {}); },
  on(name, fn) { (bus[name] || (bus[name] = [])).push(fn); },
  emit(name, ...a) { for (const fn of bus[name] || []) { try { fn(...a); } catch (e) { console.error(e); } } },
  button(def) {
    const b = { order: 50, ...def }, i = buttons.findIndex((x) => x.id === b.id);
    if (i >= 0) buttons[i] = b; else buttons.push(b);
    buttons.sort((a, c) => a.order - c.order);
    refresh();
  },
  // 'ctrl+r', 'shift+arrowleft', 'space', 'a, b' for two keys. The key registered last is asked first.
  key(combos, fn) { for (const c of combos.split(',')) { const k = c.trim().toLowerCase(); if (k) (keys[k] || (keys[k] = [])).unshift(fn); } },
  section(menu, def) {
    const list = sections[menu] || (sections[menu] = []), s = { order: 50, ...def }, i = list.findIndex((x) => x.id === s.id);
    if (i >= 0) list[i] = s; else list.push(s);
    list.sort((a, b) => a.order - b.order);
    P.emit('sections', menu);
  },
  layer(id) {
    let el = $(`#layers > [data-layer="${id}"]`);
    if (!el) { el = document.createElement('div'); el.className = 'layer'; el.dataset.layer = id; $('#layers').appendChild(el); }
    return el;
  },
  // Keeps the controls on screen while something of yours needs them (a menu, a drag).
  hold(name, on) { if (on) holds.add(name); else holds.delete(name); wake(); },
  open(name) {
    name = name || null;
    if (st.open === name) return;
    const was = st.open;
    st.open = name;
    if (was) P.emit('closed', was);
    if (name) P.emit('opened', name);
    P.hold('open', !!name);
    refresh();
  },
  toggle(name) { P.open(st.open === name ? null : name); },
};

let drawQueued = false;
function refresh() { if (!drawQueued) { drawQueued = true; requestAnimationFrame(() => { drawQueued = false; drawButtons(); }); } }
function drawButtons() {
  const box = $('#extra');
  for (const b of buttons) {
    let el = box.querySelector(`[data-btn="${b.id}"]`);
    if (!el) {
      el = document.createElement('button'); el.dataset.btn = b.id;
      el.onclick = (e) => { e.stopPropagation(); const d = buttons.find((x) => x.id === el.dataset.btn); if (d && d.run) d.run(e, el); refresh(); };
    }
    box.appendChild(el);
    const val = (v) => (typeof v === 'function' ? v() : v);
    const icon = val(b.icon), title = val(b.title) || '';
    if (el._icon !== icon) { el.innerHTML = icon; el._icon = icon; }
    if (el.title !== title) { el.title = title; el.setAttribute('aria-label', title); }
    el.className = 'ctl' + (b.cls ? ' ' + b.cls : '') + (b.show && !b.show() ? ' hidden' : '') + (b.on && b.on() ? ' on' : '');
  }
  for (const el of $$('[data-btn]', box)) if (!buttons.some((b) => b.id === el.dataset.btn)) el.remove();
}
P.refresh = refresh;

// ---------- auto-hide ----------
let hideTimer;
function wake() {
  if (!ui.classList.contains('show')) { ui.classList.add('show'); P.emit('show'); }
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => {
    if (st.drag || holds.size) return;
    if (!small() && (st.props.pause || st.loading)) return;
    if (!small() && ($('#bottom').matches(':hover') || $('#top').matches(':hover'))) return wake();
    ui.classList.remove('show'); P.emit('hide');
  }, small() ? 1800 : 2800);
}
P.wake = wake;
document.addEventListener('mousemove', wake);
document.addEventListener('mousedown', wake);
// the small picture: the controls leave with the mouse
document.documentElement.addEventListener('mouseleave', () => { if (small() && !holds.size) { clearTimeout(hideTimer); ui.classList.remove('show'); P.emit('hide'); } });

// ---------- render ----------
function logoHtml(src, name) {
  const ini = esc(String(name || '?').replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase());
  return src && /^https?:/i.test(src) ? `<img src="${esc(src)}" data-ini="${ini}" alt="">` : `<b>${ini}</b>`;
}
document.addEventListener('error', (e) => { const i = e.target; if (i.tagName === 'IMG' && i.dataset.ini !== undefined) i.outerHTML = `<b>${i.dataset.ini}</b>`; }, true);
P.logoHtml = logoHtml;

function renderHeader() {
  const it = cur(); if (!it) return;
  $('#title').textContent = live() && it.num ? `${it.num}  ${it.title}` : it.title;
  const logo = $('#logo');
  logo.classList.toggle('hidden', !live());
  if (live()) logo.innerHTML = logoHtml(it.logo, it.title);
  renderSub();
  const many = st.queue.items.length > 1;
  $('#prev').disabled = !many || (!live() && st.queue.index === 0);
  $('#next').disabled = !many || (!live() && st.queue.index >= st.queue.items.length - 1);
  $('#prev').title = live() ? 'Previous channel (PgUp)' : 'Previous episode';
  $('#next').title = live() ? 'Next channel (PgDn)' : 'Next episode';
  $('#seek').classList.toggle('static', live());
  refresh();
}

// How far behind live we are: the end of what has been downloaded minus where we are watching.
function behindBy() {
  const end = st.props['demuxer-cache-time'], pos = st.props['time-pos'];
  return typeof end === 'number' && typeof pos === 'number' ? Math.max(0, end - pos) : 0;
}
function nowProg() { const n = Date.now(); return st.epg.find((p) => p.start <= n && p.end > n); }
P.nowProg = nowProg; P.behindBy = behindBy;

function renderSub() {
  const it = cur(); if (!it) return;
  if (live()) {
    const p = nowProg();
    const next = p && st.epg[st.epg.indexOf(p) + 1];
    $('#subtitle').textContent = p ? `${p.title}${next ? `   ·   Next: ${next.title}` : ''}` : '';
  } else $('#subtitle').textContent = it.sub || '';
}

function renderPlay() {
  $('#pp').innerHTML = st.props.pause ? I.play : I.pause;
  renderSmall();
}
function renderVol() {
  const v = st.props.volume ?? 100, m = st.props.mute;
  $('#mute').innerHTML = m || v === 0 ? I.muted : v < 50 ? I.volLow : I.vol;
  const r = $('#vol'); r.value = v; r.style.setProperty('--p', `${(v / 150) * 100}%`);
  renderSmall();
}
function renderFs() { document.body.classList.toggle('fs', !!st.fullscreen); refresh(); }

function setHtml(el, html) { if (el._html !== html) { el.innerHTML = html; el._html = html; } }
function renderTime() {
  const fill = $('.fill'), buf = $('.buf'), knob = $('.knob'), t = $('#time'), L = $('#t-left'), R = $('#t-right'), row = $('#seek-row');
  if (live()) {
    const p = nowProg();
    row.classList.toggle('none', !p);
    const w = p ? Math.min(100, ((Date.now() - p.start) / (p.end - p.start)) * 100) : 0;
    fill.style.width = w + '%'; buf.style.width = '0'; knob.style.left = w + '%';
    L.textContent = p ? clock(p.start) : ''; R.textContent = p ? clock(p.end) : '';
    const lag = behindBy();
    setHtml(t, `<button class="live-pill ${st.behind ? 'behind' : ''}" id="livepill" title="${st.behind ? 'Back to live' : ''}">LIVE</button>${st.behind && lag >= 5 ? `<span class="lag">−${hms(lag)}</span>` : ''}`);
    $('#s-line').classList.add('hidden');
    return;
  }
  row.classList.remove('none');
  if (st.drag) return;
  const pos = st.props['time-pos'] || 0, dur = st.props.duration || 0;
  const w = dur ? (pos / dur) * 100 : 0;
  const cache = st.props['demuxer-cache-duration'] || 0;
  fill.style.width = w + '%'; knob.style.left = w + '%';
  buf.style.width = dur ? Math.min(100, ((pos + cache) / dur) * 100) + '%' : '0';
  L.textContent = hms(pos);
  R.textContent = dur ? (st.remain ? '−' + hms(dur - pos) : hms(dur)) : '';
  setHtml(t, '');
  $('#s-line').classList.toggle('hidden', !dur);
  $('#s-line i').style.width = w + '%';
}

function renderBadges() {
  const p = st.props, b = [];
  const h = p['video-params/h'];
  if (h) b.push(h >= 2000 ? '4K' : h >= 1400 ? '1440p' : h >= 1000 ? '1080p' : h >= 700 ? '720p' : 'SD');
  const c = String(p['video-codec'] || '');
  if (/hevc|h\.265/i.test(c)) b.push('HEVC'); else if (/av1/i.test(c)) b.push('AV1'); else if (/h\.264|avc/i.test(c)) b.push('H.264');
  const tracks = p['track-list'] || [];
  const a = tracks.find((t) => t.type === 'audio' && t.selected);
  if (a) { const ch = a['demux-channel-count']; if (ch >= 6) b.push(ch >= 8 ? '7.1' : '5.1'); }
  const hw = p['hwdec-current'];
  setHtml($('#badges'), b.map((x) => `<span class="badge">${x}</span>`).join('') + (hw && hw !== 'no' ? '<span class="badge accent" title="Hardware decoding active">GPU</span>' : ''));
}

function renderSpinner() {
  const busy = st.loading || st.props['paused-for-cache'];
  $('#spinner').classList.toggle('hidden', !busy);
  if (busy) {
    const pct = st.props['cache-buffering-state'];
    $('#spin-text').textContent = st.loading ? (live() ? 'Opening channel…' : 'Loading…') : `Buffering${pct != null ? ' ' + pct + '%' : '…'}`;
    if (!small()) wake();
  }
}

// the small picture (docked in a screen, or in the corner): a few buttons that show when the mouse is over it
function renderSmall() {
  const it = cur();
  $('#s-title').textContent = it ? (live() && it.num ? `${it.num}  ${it.title}` : it.title) : '';
  const pp = $('#s-pp'), mu = $('#s-mute'), muted = !!st.props.mute || st.props.volume === 0;
  setHtml(pp, st.props.pause ? I.play : I.pause);
  pp.classList.toggle('keep', !!st.props.pause);
  setHtml(mu, muted ? I.muted : I.vol);
  mu.classList.toggle('keep', muted);
  mu.title = muted ? 'Sound on' : 'Sound off';
}

function renderRec() { $('#rec-pill').classList.toggle('hidden', !st.rec); refresh(); }

let osdTimer;
function osd(text, ms = 2500) {
  const o = $('#osd'); o.textContent = text; o.classList.remove('hidden');
  o.style.animation = 'none'; void o.offsetWidth; o.style.animation = '';
  clearTimeout(osdTimer); osdTimer = setTimeout(() => o.classList.add('hidden'), ms);
}
function flash(icon) {
  const f = $('#flash'); f.innerHTML = icon; f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
}
P.osd = osd; P.flash = flash;

function renderAll() { renderRec(); renderHeader(); renderPlay(); renderVol(); renderFs(); renderTime(); renderBadges(); renderSpinner(); renderSmall(); }

// ---------- EPG for live ----------
async function loadEpg() {
  const it = cur(); if (!live() || !it) return;
  const id = it.liveId; st.epgFor = id; st.epg = [];
  renderSub(); renderTime();
  const list = await pl.call('epg', id).catch(() => []);
  if (st.epgFor !== id) return;
  st.epg = list || []; renderSub(); renderTime();
  P.emit('epg', st.epg);
}
setInterval(() => { if (live()) { renderSub(); renderTime(); const p = nowProg(); if (st.epg.length && !p) loadEpg(); } }, 15000);

// ---------- the shape of the player: full, docked in a screen ('stage') or small in the corner ('mini') ----------
function setShape(sh) {
  sh = sh || 'full';
  const was = st.shape;
  st.shape = sh;
  document.body.dataset.shape = sh;
  if (was !== sh) {
    if (sh !== 'full') P.open(null);
    P.emit('shape', sh, was);
    wake();
  }
}
function applyLook(l) {
  const r = document.documentElement.dataset;
  if (l && l.theme && l.theme !== 'aurora') r.theme = l.theme; else delete r.theme;
  if (l && l.black) r.black = '1'; else delete r.black;
  if (l && l.lite) r.lite = '1'; else delete r.lite;
}

// ---------- told by the main process ----------
pl.on('pl:queue', (q) => { st.queue = q; st.loading = true; st.behind = false; P.emit('queue', q); renderAll(); loadEpg(); wake(); });
pl.on('pl:state', (s) => {
  if (!s.playing || !st.queue) return;
  const changed = st.queue.index !== s.index;
  if (changed) st.lastIndex = st.queue.index;
  st.queue.index = s.index; st.loading = true; st.behind = false;
  st.props['video-params/h'] = null; st.props['hwdec-current'] = null;
  renderAll();
  if (changed) { loadEpg(); P.emit('item', s.index); }
  wake();
});
pl.on('pl:loaded', () => { st.loading = false; renderSpinner(); P.emit('loaded'); wake(); });
pl.on('pl:error', () => { st.loading = false; renderSpinner(); });
pl.on('pl:osd', (o) => osd(o.text, o.ms));
pl.on('pl:prop', ({ name, value }) => {
  st.props[name] = value;
  switch (name) {
    case 'time-pos': case 'duration': case 'demuxer-cache-duration': case 'demuxer-cache-time': if (live() && name !== 'time-pos') break; renderTime(); break;
    case 'pause': renderPlay(); if (live() && value) { st.behind = true; renderTime(); } wake(); break;
    case 'volume': case 'mute': renderVol(); break;
    case 'paused-for-cache': case 'cache-buffering-state': renderSpinner(); break;
    case 'track-list': case 'video-params/h': case 'video-codec': case 'hwdec-current': renderBadges(); break;
  }
  P.emit('prop', name, value);
  P.emit('prop:' + name, value);
});
pl.on('pl:shape', setShape);
// While the picture glides from one shape to another the controls stay out of the way.
pl.on('pl:moving', (v) => document.body.classList.toggle('moving', !!v));
pl.on('pl:rec', (r) => { st.rec = r; renderRec(); P.emit('rec', r); });
pl.on('pl:x.look', applyLook);
pl.on('pl:x.prefs', (ui) => { st.prefs = ui || {}; P.emit('prefs', st.prefs); });
