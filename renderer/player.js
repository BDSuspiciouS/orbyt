'use strict';
/* global pl */
// Player controls drawn over the video. mpv renders underneath; everything here talks to it via the main process.

// gamepad in the player: A pause, X audio & subtitles, Y channel list, Back closes, Start fullscreen (pad.js)
window.PAD_KEYS = { 0: ' ', 2: 'a', 3: 'l', 8: 'Backspace', 9: 'f' };
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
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
};

const st = {
  queue: null, props: {}, fullscreen: false, loading: true, epg: [], epgFor: null,
  behind: false, drag: false, panelOpen: false, menuOpen: false, optsOpen: false, stats: false,
  lastIndex: null, aspect: 'auto', sleepAt: 0, mini: false, rec: null,
};
const ui = $('#ui');
const live = () => st.queue && st.queue.mode === 'live';
const cur = () => (st.queue ? st.queue.items[st.queue.index] : null);

// ---------- auto-hide ----------
let hideTimer;
function wake() {
  ui.classList.add('show');
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => {
    if (st.props.pause || st.drag || st.panelOpen || st.menuOpen || st.optsOpen || st.loading) return;
    if ($('#bottom').matches(':hover') || $('#top').matches(':hover')) return wake();
    ui.classList.remove('show');
  }, 2800);
}
document.addEventListener('mousemove', wake);
document.addEventListener('mousedown', wake);

// ---------- render ----------
function logoHtml(src, name) {
  const ini = esc(String(name || '?').replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase());
  return src && /^https?:/i.test(src) ? `<img src="${esc(src)}" data-ini="${ini}">` : `<b>${ini}</b>`;
}
document.addEventListener('error', (e) => { const i = e.target; if (i.tagName === 'IMG' && i.dataset.ini !== undefined) i.outerHTML = `<b>${i.dataset.ini}</b>`; }, true);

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
  $('#prev').title = live() ? 'Previous channel (↑)' : 'Previous episode';
  $('#next').title = live() ? 'Next channel (↓)' : 'Next episode';
  $('#list').classList.toggle('hidden', !many);
  $('#list').title = live() ? 'Channels (L)' : 'Episodes (L)';
  $('#seek').classList.toggle('static', live());
}

// How far behind live we are: the end of what has been downloaded minus where we are watching.
function behindBy() {
  const end = st.props['demuxer-cache-time'], pos = st.props['time-pos'];
  return typeof end === 'number' && typeof pos === 'number' ? Math.max(0, end - pos) : 0;
}
function nowProg() { const n = Date.now(); return st.epg.find((p) => p.start <= n && p.end > n); }

function renderSub() {
  const it = cur(); if (!it) return;
  if (live()) {
    const p = nowProg();
    const next = p && st.epg[st.epg.indexOf(p) + 1];
    $('#subtitle').textContent = p ? `${clock(p.start)} – ${clock(p.end)}  ·  ${p.title}${next ? `   ·   Next: ${next.title}` : ''}` : '';
  } else $('#subtitle').textContent = it.sub || '';
}

function renderPlay() {
  $('#pp').innerHTML = st.props.pause ? I.play : I.pause;
}
function renderVol() {
  const v = st.props.volume ?? 100, m = st.props.mute;
  $('#mute').innerHTML = m || v === 0 ? I.muted : v < 50 ? I.volLow : I.vol;
  const r = $('#vol'); r.value = v; r.style.setProperty('--p', `${(v / 150) * 100}%`);
}
function renderFs() { $('#fs').innerHTML = st.fullscreen ? I.fsExit : I.fs; }

function renderTime() {
  const fill = $('.fill'), buf = $('.buf'), knob = $('.knob'), t = $('#time');
  if (live()) {
    const p = nowProg();
    const w = p ? Math.min(100, ((Date.now() - p.start) / (p.end - p.start)) * 100) : 0;
    fill.style.width = w + '%'; buf.style.width = '0'; knob.style.left = w + '%';
    const lag = behindBy();
    t.innerHTML = `<span class="live-pill ${st.behind ? 'behind' : ''}" id="livepill" title="${st.behind ? 'Back to live' : ''}">LIVE</span>${st.behind && lag >= 5 ? `<span class="lag">−${hms(lag)}</span>` : ''}${p ? `<span>${clock(p.start)} – ${clock(p.end)}</span>` : ''}`;
    return;
  }
  if (st.drag) return;
  const pos = st.props['time-pos'] || 0, dur = st.props.duration || 0;
  const w = dur ? (pos / dur) * 100 : 0;
  const cache = st.props['demuxer-cache-duration'] || 0;
  fill.style.width = w + '%'; knob.style.left = w + '%';
  buf.style.width = dur ? Math.min(100, ((pos + cache) / dur) * 100) + '%' : '0';
  t.innerHTML = dur ? `<b>${hms(pos)}</b><span>/ ${hms(dur)}</span>` : `<b>${hms(pos)}</b>`;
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
  $('#badges').innerHTML = b.map((x) => `<span class="badge">${x}</span>`).join('') + (hw && hw !== 'no' ? '<span class="badge accent" title="Hardware decoding active">GPU</span>' : '');
}

function renderSpinner() {
  const busy = st.loading || st.props['paused-for-cache'];
  $('#spinner').classList.toggle('hidden', !busy);
  if (busy) {
    const pct = st.props['cache-buffering-state'];
    $('#spin-text').textContent = st.loading ? (live() ? 'Opening channel…' : 'Loading…') : `Buffering${pct != null ? ' ' + pct + '%' : '…'}`;
  }
  if (busy) wake();
}

let osdTimer;
function osd(text, ms = 2500) {
  const o = $('#osd'); o.textContent = text; o.classList.remove('hidden');
  o.style.animation = 'none'; void o.offsetWidth; o.style.animation = '';
  clearTimeout(osdTimer); osdTimer = setTimeout(() => o.classList.add('hidden'), ms);
}
function flash(icon) {
  const f = $('#flash'); f.innerHTML = icon; f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
}

// ---------- EPG for live ----------
async function loadEpg() {
  const it = cur(); if (!live() || !it) return;
  const id = it.liveId; st.epgFor = id; st.epg = [];
  renderSub(); renderTime();
  const list = await pl.call('epg', id).catch(() => []);
  if (st.epgFor !== id) return;
  st.epg = list; renderSub(); renderTime();
}
setInterval(() => { if (live()) { renderSub(); renderTime(); const p = nowProg(); if (st.epg.length && !p) loadEpg(); } }, 15000);

// ---------- events from main ----------
pl.on('pl:queue', (q) => { st.queue = q; st.loading = true; st.behind = false; renderAll(); loadEpg(); buildPanel(); wake(); });
pl.on('pl:state', (s) => {
  if (!s.playing || !st.queue) return;
  const changed = st.queue.index !== s.index;
  if (changed) st.lastIndex = st.queue.index;
  st.queue.index = s.index; st.loading = true; st.behind = false;
  st.props['video-params/h'] = null; st.props['hwdec-current'] = null;
  renderAll();
  if (changed) { loadEpg(); markPanel(); }
  wake();
});
pl.on('pl:loaded', () => { st.loading = false; renderSpinner(); wake(); });
pl.on('pl:error', () => { st.loading = false; renderSpinner(); });
pl.on('pl:osd', (o) => osd(o.text, o.ms));
pl.on('pl:prop', ({ name, value }) => {
  st.props[name] = value;
  switch (name) {
    case 'time-pos': case 'duration': case 'demuxer-cache-duration': case 'demuxer-cache-time': if (live() && name !== 'time-pos') break; renderTime(); break;
    case 'pause': renderPlay(); renderMini(); if (live() && value) { st.behind = true; renderTime(); } wake(); break;
    case 'volume': case 'mute': renderVol(); break;
    case 'paused-for-cache': case 'cache-buffering-state': renderSpinner(); if (name === 'paused-for-cache' && value) slowCheck(); break;
    case 'track-list': case 'video-params/h': case 'video-codec': case 'hwdec-current': renderBadges(); if (st.menuOpen) buildMenu(); break;
    case 'speed': case 'audio-delay': case 'sub-delay': if (st.optsOpen) buildOpts(); break;
  }
  if (st.stats) renderStats();
});

// ---------- mini player, recording, multiview ----------
function setMini(v) {
  st.mini = !!v;
  document.body.classList.toggle('mini', st.mini);
  if (st.mini) { toggleMenu(false); togglePanel(false); toggleOpts(false); toggleStats(false); }
  renderMini(); wake();
}
function renderMini() {
  const it = cur();
  $('#m-title').textContent = it ? (live() && it.num ? `${it.num}  ${it.title}` : it.title) : '';
  $('#m-pp').innerHTML = st.props.pause ? I.play : I.pause;
}
function renderRec() {
  const on = !!st.rec;
  $('#rec-pill').classList.toggle('hidden', !on);
  $('#rec').classList.toggle('on', on);
  $('#rec').title = on ? 'Stop recording (Ctrl+R)' : 'Record this programme (Ctrl+R)';
  $('#rec').classList.toggle('hidden', !live());
  $('#mvbtn').classList.toggle('hidden', !live());
}
async function record() {
  if (!live()) return;
  const p = nowProg();
  try { st.rec = await pl.call('record', { title: p ? p.title : '', end: p ? p.end : 0 }); }
  catch (e) { osd(e.message, 3500); }
  renderRec();
}
function multiview() { if (live()) call('multiview'); }
pl.on('pl:mini', setMini);
// The player has a few shapes: full, docked in a screen ('stage') and small in the corner ('mini').
pl.on('pl:shape', (sh) => { st.shape = sh; document.body.dataset.shape = sh; });
// While the picture glides from one shape to another the controls stay out of the way.
pl.on('pl:moving', (v) => document.body.classList.toggle('moving', !!v));
// A click on the small picture brings the full player back; the wheel scrolls the page under it.
document.addEventListener('click', (e) => { if (st.mini && !e.target.closest('button')) call('expand'); });
document.addEventListener('wheel', (e) => { if (st.mini) { e.preventDefault(); call('wheel', { x: e.clientX, y: e.clientY, dx: e.deltaX, dy: e.deltaY }); } }, { passive: false });
// Leaving the full player: live TV keeps playing (docked in the screen behind it, or in the corner); a film stops.
function leave() { if (live()) call('dock'); else close(); }
pl.on('pl:rec', (r) => { st.rec = r; renderRec(); });
$('#minibtn').onclick = () => call('mini', true);
$('#m-expand').onclick = () => call('mini', false);
$('#m-pp').onclick = () => togglePause();
$('#m-close').onclick = () => close();
$('#rec').onclick = record;
$('#rec-pill').onclick = record;
$('#mvbtn').onclick = multiview;

function renderAll() { renderMini(); renderRec(); renderHeader(); renderPlay(); renderVol(); renderFs(); renderTime(); renderBadges(); renderSpinner(); }

// ---------- controls ----------
function togglePause() {
  call('pause');
  flash(st.props.pause ? I.play : I.pause);
}
function seek(sec) {
  if (live()) {
    // Live TV keeps a buffer on disk, so you can jump back and forward within it.
    if (sec > 0 && behindBy() - sec < 4) return goLive();
    st.behind = true; call('seek', { sec }); osd(sec < 0 ? `Rewind ${Math.abs(sec)} sec` : `+${sec} sec`, 900); renderTime(); return;
  }
  call('seek', { sec }); osd(`${sec > 0 ? '+' : '−'}${Math.abs(sec)} sec`, 900);
}
function goLive() {
  st.behind = false;
  const end = st.props['demuxer-cache-time'];
  if (typeof end === 'number' && behindBy() < 600) { call('seek', { sec: Math.max(0, end - 3), mode: 'absolute' }); call('setPause', false); }
  else call('reloadLive');
  osd('Back to live', 1000); renderTime();
}
function setVol(v) { v = Math.max(0, Math.min(150, Math.round(v))); st.props.volume = v; st.props.mute = false; renderVol(); call('volume', v); }
function fullscreen() { st.fullscreen = !st.fullscreen; renderFs(); call('fullscreen', st.fullscreen); }
function close() { call('close'); }
function step(d) { call('step', d); }

$('#pp').onclick = togglePause;
$('#prev').onclick = () => step(-1);
$('#next').onclick = () => step(1);
$('#back').onclick = close;
$('#fs').onclick = fullscreen;
$('#mute').onclick = () => call('mute');
$('#vol').oninput = (e) => setVol(+e.target.value);
$('#tracks').onclick = (e) => { e.stopPropagation(); toggleMenu(); };
$('#opts').onclick = (e) => { e.stopPropagation(); toggleOpts(); };
$('#list').onclick = (e) => { e.stopPropagation(); togglePanel(); };
$('#p-close').onclick = () => togglePanel(false);
$('#time').addEventListener('click', (e) => { if (e.target.id === 'livepill' && st.behind) goLive(); });

// click on the video: pause, double click: fullscreen
let clickTimer;
$('#hit').addEventListener('click', () => {
  if (st.menuOpen || st.panelOpen || st.optsOpen) { toggleMenu(false); togglePanel(false); toggleOpts(false); return; }
  clearTimeout(clickTimer); clickTimer = setTimeout(togglePause, 220);
});
$('#hit').addEventListener('dblclick', () => { clearTimeout(clickTimer); if (st.mini) call('mini', false); else fullscreen(); });
document.addEventListener('wheel', (e) => {
  if (e.target.closest('#panel, #menu, #opts-menu')) return;
  setVol((st.props.volume ?? 100) + (e.deltaY < 0 ? 5 : -5)); osd(`Volume ${st.props.volume}%`, 900);
}, { passive: true });

// seek bar (movies/series)
const seekEl = $('#seek');
function seekFrac(e) { const r = $('.track').getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); }
seekEl.addEventListener('mousemove', (e) => {
  if (live() || !st.props.duration) return;
  const f = seekFrac(e), tip = $('#tip');
  tip.textContent = hms(f * st.props.duration); tip.style.left = `${f * 100}%`; tip.classList.remove('hidden');
});
seekEl.addEventListener('mouseleave', () => { if (!st.drag) $('#tip').classList.add('hidden'); });
seekEl.addEventListener('pointerdown', (e) => {
  if (live() || !st.props.duration) return;
  st.drag = true; seekEl.classList.add('drag'); seekEl.setPointerCapture(e.pointerId);
  const move = (ev) => {
    const f = seekFrac(ev);
    $('.fill').style.width = $('.knob').style.left = `${f * 100}%`;
    $('#tip').textContent = hms(f * st.props.duration); $('#tip').style.left = `${f * 100}%`; $('#tip').classList.remove('hidden');
  };
  move(e);
  const up = (ev) => {
    seekEl.removeEventListener('pointermove', move); seekEl.removeEventListener('pointerup', up);
    st.drag = false; seekEl.classList.remove('drag'); $('#tip').classList.add('hidden');
    call('seek', { sec: seekFrac(ev) * st.props.duration, mode: 'absolute' });
  };
  seekEl.addEventListener('pointermove', move); seekEl.addEventListener('pointerup', up);
});

// ---------- audio / subtitles menu ----------
const LANG = { dut: 'Dutch', nld: 'Dutch', nl: 'Dutch', eng: 'English', en: 'English', ger: 'German', deu: 'German', de: 'German',
  fre: 'French', fra: 'French', fr: 'French', spa: 'Spanish', es: 'Spanish', ita: 'Italian', it: 'Italian', tur: 'Turkish', tr: 'Turkish',
  ara: 'Arabic', ar: 'Arabic', por: 'Portuguese', pt: 'Portuguese', pol: 'Polish', pl: 'Polish', rus: 'Russian', ru: 'Russian', jpn: 'Japanese', ja: 'Japanese' };
function trackLabel(t, i) {
  const lang = LANG[String(t.lang || '').toLowerCase()] || (t.lang ? t.lang.toUpperCase() : '');
  const name = lang || t.title || `Track ${i + 1}`;
  const extra = [t.title && lang ? t.title : '', t.codec ? String(t.codec).toUpperCase() : '',
    t.type === 'audio' && t['demux-channel-count'] ? (t['demux-channel-count'] >= 6 ? (t['demux-channel-count'] >= 8 ? '7.1' : '5.1') : 'Stereo') : '',
    t.forced ? 'Forced' : '', t.external ? 'External' : ''].filter(Boolean).join(' · ');
  return `${esc(name)}${extra ? `<small>${esc(extra)}</small>` : ''}`;
}
function buildMenu() {
  const tracks = st.props['track-list'] || [];
  const aud = tracks.filter((t) => t.type === 'audio'), sub = tracks.filter((t) => t.type === 'sub');
  const subOff = !sub.some((t) => t.selected);
  $('#menu').innerHTML = `
    <div class="m-col"><h4>Audio</h4><div class="m-list">${aud.length ? aud.map((t, i) => `<button class="m-item ${t.selected ? 'sel' : ''}" data-k="aid" data-id="${t.id}">${I.chk}<span>${trackLabel(t, i)}</span></button>`).join('') : '<div class="m-item">No audio tracks</div>'}</div></div>
    <div class="m-sep"></div>
    <div class="m-col"><h4>Subtitles</h4><div class="m-list">
      <button class="m-item ${subOff ? 'sel' : ''}" data-k="sid" data-id="no">${I.chk}<span>Off</span></button>
      ${sub.map((t, i) => `<button class="m-item ${t.selected ? 'sel' : ''}" data-k="sid" data-id="${t.id}">${I.chk}<span>${trackLabel(t, i)}</span></button>`).join('')}
      ${!live() ? `<button class="m-item online" data-online="1"><span>Search online…<small>${st.onlineSubs ? 'OpenSubtitles' : 'Add a free key in Settings first'}</small></span></button>` : ''}</div></div>`;
}
// ---------- subtitles from OpenSubtitles ----------
const LANGS = [['en', 'English'], ['nl', 'Dutch'], ['de', 'German'], ['fr', 'French'], ['es', 'Spanish'], ['it', 'Italian'], ['pt-PT', 'Portuguese'], ['pl', 'Polish'], ['tr', 'Turkish'], ['ar', 'Arabic'], ['sv', 'Swedish'], ['da', 'Danish'], ['no', 'Norwegian'], ['fi', 'Finnish'], ['ro', 'Romanian'], ['el', 'Greek'], ['ru', 'Russian']];
async function subsOnline(lang) {
  if (!st.onlineSubs) return osd('Add your free OpenSubtitles key in Orbyt: Settings, Online extras.', 3500);
  const box = $('#menu');
  box.innerHTML = `<div class="m-col wide"><h4>Subtitles online</h4><div class="os-head"><select id="os-lang">${LANGS.map(([v, n]) => `<option value="${v}" ${lang === v ? 'selected' : ''}>${n}</option>`).join('')}</select><button class="m-item back" id="os-back">Back</button></div>
    <div class="m-list os-list"><div class="m-item">Searching…</div></div></div>`;
  $('#os-back').onclick = () => buildMenu();
  $('#os-lang').onchange = (e) => subsOnline(e.target.value);
  const r = await pl.call('subSearch', lang ? { lang } : {}).catch((e) => ({ error: e.message }));
  const list = $('.os-list'); if (!list) return;
  if (!lang && r.langs && $('#os-lang')) $('#os-lang').value = (LANGS.find(([v]) => v === r.langs.split(',')[0]) || ['en'])[0];
  if (r.error) { list.innerHTML = `<div class="m-item">${esc(r.error)}</div>`; return; }
  if (!r.items.length) { list.innerHTML = `<div class="m-item">Nothing found for ${esc(r.query)}.</div>`; return; }
  list.innerHTML = r.items.map((x) => `<button class="m-item" data-file="${x.fileId}" data-lang="${esc(x.lang)}" data-name="${esc(x.name)}"><span>${esc(x.name)}<small>${esc(x.lang.toUpperCase())} · ${x.downloads.toLocaleString('en')} downloads${x.hi ? ' · Hearing impaired' : ''}${x.ai ? ' · Machine translated' : ''}</small></span></button>`).join('');
}
$('#menu').addEventListener('click', async (e) => {
  if (e.target.closest('[data-online]')) { e.stopPropagation(); return subsOnline(); }
  const f = e.target.closest('[data-file]'); if (!f) return;
  e.stopPropagation();
  f.classList.add('busy'); osd('Downloading subtitle…', 1500);
  const r = await pl.call('subGet', { fileId: f.dataset.file, lang: f.dataset.lang, name: f.dataset.name }).catch((err) => ({ error: err.message }));
  if (r && r.error) { f.classList.remove('busy'); return osd(r.error, 4000); }
  osd(r && r.remaining != null ? `Subtitle added. ${r.remaining} downloads left today.` : 'Subtitle added.', 2500);
  buildMenu();
});
$('#menu').addEventListener('click', (e) => {
  const b = e.target.closest('[data-k]'); if (!b) return;
  const id = b.dataset.id === 'no' ? 'no' : +b.dataset.id;
  call('track', { kind: b.dataset.k, id });
});
function toggleMenu(force) {
  st.menuOpen = force ?? !st.menuOpen;
  if (st.menuOpen) { togglePanel(false); toggleOpts(false); buildMenu(); }
  $('#menu').classList.toggle('hidden', !st.menuOpen);
  $('#tracks').classList.toggle('on', st.menuOpen);
  wake();
}

// ---------- channel / episode panel ----------
let panelItems = [];
function buildPanel() {
  const q = st.queue; if (!q) return;
  $('#p-title').textContent = live() ? 'Channels' : 'Episodes';
  $('.p-search').classList.toggle('hidden', !live());
  const term = norm($('#p-q').value.trim());
  panelItems = q.items.map((it, i) => ({ it, i })).filter(({ it }) => !term || norm(it.title).includes(term));
  $('#p-list').innerHTML = panelItems.map(({ it, i }) => live()
    ? `<div class="p-row ${i === q.index ? 'cur' : ''}" data-i="${i}"><div class="p-num">${it.num || ''}</div><div class="logo-box">${logoHtml(it.logo, it.title)}</div><div style="min-width:0"><div class="p-name">${esc(it.title)}</div><div class="p-sub" data-epg="${it.liveId}"></div></div></div>`
    : `<div class="p-row ep ${i === q.index ? 'cur' : ''}" data-i="${i}"><div style="min-width:0"><div class="p-name">${esc(it.sub || it.title)}</div></div></div>`).join('');
}
function markPanel() {
  document.querySelectorAll('.p-row.cur').forEach((r) => r.classList.remove('cur'));
  const r = document.querySelector(`.p-row[data-i="${st.queue.index}"]`);
  if (r) { r.classList.add('cur'); if (st.panelOpen) r.scrollIntoView({ block: 'nearest' }); }
}
$('#p-list').addEventListener('click', (e) => { const r = e.target.closest('.p-row'); if (r) call('go', +r.dataset.i); });
$('#p-q').addEventListener('input', () => buildPanel());
function togglePanel(force) {
  st.panelOpen = force ?? !st.panelOpen;
  if (st.panelOpen) { toggleMenu(false); toggleOpts(false); buildPanel(); }
  $('#panel').classList.toggle('hidden', !st.panelOpen);
  $('#list').classList.toggle('on', st.panelOpen);
  if (st.panelOpen) { const r = document.querySelector('.p-row.cur'); if (r) r.scrollIntoView({ block: 'center' }); if (live()) $('#p-q').focus(); }
  wake();
}

// ---------- picture, sound & sleep ----------
const ASPECTS = [['auto', 'Original'], ['16:9', '16:9'], ['4:3', '4:3'], ['21:9', '21:9'], ['fill', 'Fill screen']];
const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const SLEEPS = [0, 15, 30, 60, 90, 120];
const delayTxt = (v) => `${v > 0 ? '+' : ''}${(+v || 0).toFixed(1)} s`;
function buildOpts() {
  const p = st.props, sp = +p.speed || 1;
  const sleepMin = st.sleepAt ? Math.max(1, Math.round((st.sleepAt - Date.now()) / 60000)) : 0;
  $('#opts-menu').innerHTML = `
    <div class="o-row"><h4>Picture</h4><div class="o-seg">${ASPECTS.map(([v, t]) => `<button data-o="aspect" data-v="${v}" class="${st.aspect === v ? 'sel' : ''}">${t}</button>`).join('')}</div></div>
    ${live() ? '' : `<div class="o-row"><h4>Speed</h4><div class="o-seg">${SPEEDS.map((v) => `<button data-o="speed" data-v="${v}" class="${Math.abs(sp - v) < 0.01 ? 'sel' : ''}">${v}×</button>`).join('')}</div></div>`}
    <div class="o-row"><h4>Audio sync</h4><div class="o-step"><button data-o="ad" data-v="-0.1">−</button><b>${delayTxt(p['audio-delay'])}</b><button data-o="ad" data-v="0.1">+</button><button data-o="ad" data-v="0" class="lnk">Reset</button></div></div>
    <div class="o-row"><h4>Subtitle sync</h4><div class="o-step"><button data-o="sd" data-v="-0.1">−</button><b>${delayTxt(p['sub-delay'])}</b><button data-o="sd" data-v="0.1">+</button><button data-o="sd" data-v="0" class="lnk">Reset</button></div></div>
    <div class="o-row"><h4>Sleep timer</h4><div class="o-seg">${SLEEPS.map((v) => `<button data-o="sleep" data-v="${v}" class="${(v === 0 && !st.sleepAt) ? 'sel' : ''}">${v ? v + ' min' : 'Off'}</button>`).join('')}</div>${st.sleepAt ? `<small>Stops in ${sleepMin} min</small>` : ''}</div>
    <div class="o-row o-actions"><button data-o="shot">Screenshot <kbd>S</kbd></button><button data-o="stats" class="${st.stats ? 'sel' : ''}">Stream info <kbd>I</kbd></button></div>`;
}
$('#opts-menu').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-o]'); if (!b) return;
  const v = b.dataset.v, o = b.dataset.o;
  if (o === 'aspect') { st.aspect = v; call('aspect', v === 'auto' ? 'no' : v); osd(`Picture: ${ASPECTS.find((a) => a[0] === v)[1]}`, 1200); }
  if (o === 'speed') { call('speed', +v); osd(`Speed ${v}×`, 1000); }
  if (o === 'ad') { const n = +v === 0 ? 0 : Math.round(((+st.props['audio-delay'] || 0) + +v) * 10) / 10; call('audioDelay', n); osd(`Audio sync ${delayTxt(n)}`, 1000); }
  if (o === 'sd') { const n = +v === 0 ? 0 : Math.round(((+st.props['sub-delay'] || 0) + +v) * 10) / 10; call('subDelay', n); osd(`Subtitle sync ${delayTxt(n)}`, 1000); }
  if (o === 'sleep') setSleep(+v);
  if (o === 'shot') screenshot();
  if (o === 'stats') toggleStats();
  buildOpts();
});
function toggleOpts(force) {
  st.optsOpen = force ?? !st.optsOpen;
  if (st.optsOpen) { toggleMenu(false); togglePanel(false); buildOpts(); }
  $('#opts-menu').classList.toggle('hidden', !st.optsOpen);
  $('#opts').classList.toggle('on', st.optsOpen);
  wake();
}
async function setSleep(min) {
  st.sleepAt = (await pl.call('sleep', min).catch(() => 0)) || 0;
  osd(min ? `Sleep timer: ${min} min` : 'Sleep timer off', 1400);
  renderSleep();
}
function renderSleep() {
  const el = $('#sleep-pill');
  if (!st.sleepAt) { el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  el.textContent = `Sleep ${Math.max(1, Math.round((st.sleepAt - Date.now()) / 60000))}m`;
}
setInterval(renderSleep, 20000);
function screenshot() { call('screenshot'); flash('<svg viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="14" rx="2"/><circle cx="12" cy="13" r="3.5"/><path d="M8 6l1.5-2h5L16 6"/></svg>'); }

// ---------- stream info ----------
function toggleStats(force) { st.stats = force ?? !st.stats; $('#stats').classList.toggle('hidden', !st.stats); if (st.stats) renderStats(); }
const kbps = (b) => (b ? (b >= 1e6 ? (b / 1e6).toFixed(1) + ' Mb/s' : Math.round(b / 1e3) + ' kb/s') : '–');
function renderStats() {
  const p = st.props;
  const rows = [
    ['Resolution', p['video-params/w'] && p['video-params/h'] ? `${p['video-params/w']} × ${p['video-params/h']}` : '–'],
    ['Video', String(p['video-codec'] || '–').split(' ')[0]],
    ['Frame rate', p['estimated-vf-fps'] ? (+p['estimated-vf-fps']).toFixed(2) + ' fps' : p['container-fps'] ? (+p['container-fps']).toFixed(2) + ' fps' : '–'],
    ['Video bitrate', kbps(p['video-bitrate'])],
    ['Audio', `${p['audio-codec-name'] || '–'} · ${kbps(p['audio-bitrate'])}`],
    ['Decoder', p['hwdec-current'] && p['hwdec-current'] !== 'no' ? `GPU (${p['hwdec-current']})` : 'CPU'],
    ['Buffer', p['demuxer-cache-duration'] != null ? (+p['demuxer-cache-duration']).toFixed(1) + ' s' : '–'],
    ['Dropped frames', `${(p['frame-drop-count'] || 0) + (p['decoder-frame-drop-count'] || 0)}`],
  ];
  $('#stats').innerHTML = `<h4>Stream info</h4>${rows.map(([k, v]) => `<div><span>${k}</span><b>${esc(v)}</b></div>`).join('')}`;
}

// ---------- channel number entry & recall ----------
let numBuf = '', numTimer;
function typeNumber(d) {
  if (!live()) return;
  numBuf = (numBuf + d).slice(-4);
  const el = $('#numbuf'); el.textContent = numBuf; el.classList.remove('hidden');
  clearTimeout(numTimer);
  numTimer = setTimeout(() => {
    el.classList.add('hidden');
    const n = +numBuf; numBuf = '';
    const i = st.queue.items.findIndex((it) => it.num === n);
    const j = i >= 0 ? i : (n >= 1 && n <= st.queue.items.length && !st.queue.items.some((it) => it.num) ? n - 1 : -1);
    if (j >= 0) call('go', j); else osd(`No channel ${n} in this list`, 1600);
  }, 1300);
}
function recall() {
  if (st.lastIndex == null || !st.queue || st.lastIndex >= st.queue.items.length) return osd('No previous channel yet', 1200);
  call('go', st.lastIndex);
}

// ---------- slow provider ----------
// Stalling three times within two minutes on live TV: say so, and point at what can help.
const stalls = []; let slowSaid = 0;
function slowCheck() {
  if (!live() || st.loading) return;
  const n = Date.now();
  stalls.push(n); while (stalls.length && n - stalls[0] > 120000) stalls.shift();
  if (stalls.length >= 3 && n - slowSaid > 10 * 60000) {
    slowSaid = n;
    osd('This channel keeps buffering: your provider is slow right now. Try another quality on the channel page, or the speed test there.', 6000);
  }
}

// ---------- keyboard ----------
document.addEventListener('keydown', (e) => {
  wake();
  const typing = e.target.tagName === 'INPUT' && e.target.type !== 'range';
  if (e.key === 'Escape') {
    e.preventDefault();
    if (typing) { e.target.blur(); return; }
    if (st.menuOpen) return toggleMenu(false);
    if (st.optsOpen) return toggleOpts(false);
    if (st.panelOpen) return togglePanel(false);
    if (st.fullscreen) return fullscreen();
    return leave();
  }
  if (typing) {
    if (e.key === 'Enter' && panelItems[0]) call('go', panelItems[0].i);
    return;
  }
  const k = e.key.toLowerCase();
  if (k === 'r' && e.ctrlKey) { e.preventDefault(); record(); return; }
  if (k === 'n') { call('mini', !st.mini); return; }
  if (k === 'v') { multiview(); return; }
  if (k === ' ' || k === 'k') { e.preventDefault(); togglePause(); }
  else if (k === 'f' || k === 'enter') fullscreen();
  else if (k === 'm') call('mute');
  else if (k === 'l' || k === 'c') togglePanel();
  else if (k === 'a') toggleMenu();
  else if (k === 'p') toggleOpts();
  else if (k === 's') screenshot();
  else if (k === 'i') toggleStats();
  else if (k === 'r') recall();
  else if (/^[0-9]$/.test(e.key)) typeNumber(e.key);
  else if (k === '[' && !live()) { const v = Math.max(0.25, (+st.props.speed || 1) - 0.25); call('speed', v); osd(`Speed ${v}×`, 900); }
  else if (k === ']' && !live()) { const v = Math.min(3, (+st.props.speed || 1) + 0.25); call('speed', v); osd(`Speed ${v}×`, 900); }
  else if (k === 'backspace') leave();
  else if (k === 'arrowleft') seek(e.shiftKey ? -60 : -10);
  else if (k === 'arrowright') seek(e.shiftKey ? 60 : 10);
  else if (k === 'arrowup') { e.preventDefault(); live() ? step(-1) : (setVol((st.props.volume ?? 100) + 5), osd(`Volume ${st.props.volume}%`, 900)); }
  else if (k === 'arrowdown') { e.preventDefault(); live() ? step(1) : (setVol((st.props.volume ?? 100) - 5), osd(`Volume ${st.props.volume}%`, 900)); }
  else if (k === 'pageup') step(-1);
  else if (k === 'pagedown') step(1);
});

// keys from the phone remote arrive as names, e.g. 'ArrowUp', '5' or 'Ctrl+R'
pl.on('pl:key', (k) => {
  const ctrl = /^Ctrl\+/.test(k), key = ctrl ? k.slice(5).toLowerCase() : k;
  document.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey: ctrl, bubbles: true, cancelable: true }));
});

// ---------- start ----------
(async () => {
  const s = await pl.call('snapshot').catch(() => null);
  if (s) { st.props = s.props || {}; st.fullscreen = s.fullscreen; st.loading = s.loading; st.rec = s.recording || null; st.onlineSubs = !!s.onlineSubs; st.shape = s.shape || 'full'; document.body.dataset.shape = st.shape; setMini(s.mini); if (s.queue) { st.queue = s.queue; buildPanel(); loadEpg(); } }
  st.sleepAt = (await pl.call('sleepAt').catch(() => 0)) || 0; renderSleep();
  renderAll(); wake();
})();
window.addEventListener('resize', () => { pl.call('snapshot').then((s) => { if (s) { st.fullscreen = s.fullscreen; renderFs(); } }).catch(() => {}); });
