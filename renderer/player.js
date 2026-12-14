'use strict';
/* global pl */
// Player controls drawn over the video. mpv renders underneath; everything here talks to it via the main process.

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const hms = (s) => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${m}:${String(x).padStart(2, '0')}`; };
const clock = (ms) => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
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
  behind: false, drag: false, panelOpen: false, menuOpen: false,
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
    if (st.props.pause || st.drag || st.panelOpen || st.menuOpen || st.loading) return;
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
    t.innerHTML = `<span class="live-pill ${st.behind ? 'behind' : ''}" id="livepill" title="${st.behind ? 'Back to live' : ''}">LIVE</span>${p ? `<span>${clock(p.start)} – ${clock(p.end)}</span>` : ''}`;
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
    case 'time-pos': case 'duration': case 'demuxer-cache-duration': renderTime(); break;
    case 'pause': renderPlay(); if (live() && value) { st.behind = true; renderTime(); } wake(); break;
    case 'volume': case 'mute': renderVol(); break;
    case 'paused-for-cache': case 'cache-buffering-state': renderSpinner(); break;
    case 'track-list': case 'video-params/h': case 'video-codec': case 'hwdec-current': renderBadges(); if (st.menuOpen) buildMenu(); break;
  }
});

function renderAll() { renderHeader(); renderPlay(); renderVol(); renderFs(); renderTime(); renderBadges(); renderSpinner(); }

// ---------- controls ----------
function togglePause() {
  call('pause');
  flash(st.props.pause ? I.play : I.pause);
}
function seek(sec) { if (!live()) { call('seek', { sec }); osd(`${sec > 0 ? '+' : '−'}${Math.abs(sec)} sec`, 900); } }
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
$('#list').onclick = (e) => { e.stopPropagation(); togglePanel(); };
$('#p-close').onclick = () => togglePanel(false);
$('#time').addEventListener('click', (e) => { if (e.target.id === 'livepill' && st.behind) { st.behind = false; call('reloadLive'); } });

// click on the video: pause, double click: fullscreen
let clickTimer;
$('#hit').addEventListener('click', () => {
  if (st.menuOpen || st.panelOpen) { toggleMenu(false); togglePanel(false); return; }
  clearTimeout(clickTimer); clickTimer = setTimeout(togglePause, 220);
});
$('#hit').addEventListener('dblclick', () => { clearTimeout(clickTimer); fullscreen(); });
document.addEventListener('wheel', (e) => {
  if (e.target.closest('#panel, #menu')) return;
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
      ${sub.map((t, i) => `<button class="m-item ${t.selected ? 'sel' : ''}" data-k="sid" data-id="${t.id}">${I.chk}<span>${trackLabel(t, i)}</span></button>`).join('')}</div></div>`;
}
$('#menu').addEventListener('click', (e) => {
  const b = e.target.closest('[data-k]'); if (!b) return;
  const id = b.dataset.id === 'no' ? 'no' : +b.dataset.id;
  call('track', { kind: b.dataset.k, id });
});
function toggleMenu(force) {
  st.menuOpen = force ?? !st.menuOpen;
  if (st.menuOpen) { togglePanel(false); buildMenu(); }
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
  if (st.panelOpen) { toggleMenu(false); buildPanel(); }
  $('#panel').classList.toggle('hidden', !st.panelOpen);
  $('#list').classList.toggle('on', st.panelOpen);
  if (st.panelOpen) { const r = document.querySelector('.p-row.cur'); if (r) r.scrollIntoView({ block: 'center' }); if (live()) $('#p-q').focus(); }
  wake();
}

// ---------- keyboard ----------
document.addEventListener('keydown', (e) => {
  wake();
  const typing = e.target.tagName === 'INPUT' && e.target.type !== 'range';
  if (e.key === 'Escape') {
    e.preventDefault();
    if (typing) { e.target.blur(); return; }
    if (st.menuOpen) return toggleMenu(false);
    if (st.panelOpen) return togglePanel(false);
    if (st.fullscreen) return fullscreen();
    return close();
  }
  if (typing) {
    if (e.key === 'Enter' && panelItems[0]) call('go', panelItems[0].i);
    return;
  }
  const k = e.key.toLowerCase();
  if (k === ' ' || k === 'k') { e.preventDefault(); togglePause(); }
  else if (k === 'f' || k === 'enter') fullscreen();
  else if (k === 'm') call('mute');
  else if (k === 'l' || k === 'c') togglePanel();
  else if (k === 'a') toggleMenu();
  else if (k === 'backspace') close();
  else if (k === 'arrowleft') seek(e.shiftKey ? -60 : -10);
  else if (k === 'arrowright') seek(e.shiftKey ? 60 : 10);
  else if (k === 'arrowup') { e.preventDefault(); live() ? step(-1) : (setVol((st.props.volume ?? 100) + 5), osd(`Volume ${st.props.volume}%`, 900)); }
  else if (k === 'arrowdown') { e.preventDefault(); live() ? step(1) : (setVol((st.props.volume ?? 100) - 5), osd(`Volume ${st.props.volume}%`, 900)); }
  else if (k === 'pageup') step(-1);
  else if (k === 'pagedown') step(1);
});

// ---------- start ----------
(async () => {
  const s = await pl.call('snapshot').catch(() => null);
  if (s) { st.props = s.props || {}; st.fullscreen = s.fullscreen; st.loading = s.loading; if (s.queue) { st.queue = s.queue; buildPanel(); loadEpg(); } }
  renderAll(); wake();
})();
window.addEventListener('resize', () => { pl.call('snapshot').then((s) => { if (s) { st.fullscreen = s.fullscreen; renderFs(); } }).catch(() => {}); });
