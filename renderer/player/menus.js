'use strict';
/* global pl, P, st, I, $, esc, call, live, osd, sections, screenshot */
// ---------- the two menus above the bar: audio and subtitles, and picture, sound and sleep ----------
// Both are built from parts. A feature adds its own part with Player.section(menu, { id, order, title, show, html, click }):
// html() gives the inside of the part; a click on anything in it with data-o="..." calls click(o, v, element),
// where v is its data-v. After the click the menu draws itself again.

// ----- audio / subtitles -----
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
P.trackLabel = trackLabel;
let subsPage = null; // the language picked while the online search is open, or null for the normal menu
function buildMenu() {
  if (subsPage !== null) return;
  const box = $('#menu'), keep = $$('.m-list', box).map((l) => l.scrollTop);
  const tracks = st.props['track-list'] || [];
  const aud = tracks.filter((t) => t.type === 'audio'), sub = tracks.filter((t) => t.type === 'sub');
  const subOff = !sub.some((t) => t.selected);
  const extra = sections.tracks.filter((s) => !s.show || s.show());
  box.innerHTML = `
    <div class="m-col"><h4>Audio</h4><div class="m-list">${aud.length ? aud.map((t, i) => `<button class="m-item ${t.selected ? 'sel' : ''}" data-k="aid" data-id="${t.id}">${I.chk}<span>${trackLabel(t, i)}</span></button>`).join('') : '<div class="m-item none">No audio tracks</div>'}</div></div>
    <div class="m-sep"></div>
    <div class="m-col"><h4>Subtitles</h4><div class="m-list">
      <button class="m-item ${subOff ? 'sel' : ''}" data-k="sid" data-id="no">${I.chk}<span>Off</span></button>
      ${sub.map((t, i) => `<button class="m-item ${t.selected ? 'sel' : ''}" data-k="sid" data-id="${t.id}">${I.chk}<span>${trackLabel(t, i)}</span></button>`).join('')}
      ${!live() ? `<button class="m-item online" data-online="1"><span>Search online…<small>${st.onlineSubs ? 'OpenSubtitles' : 'Add a free key in Settings first'}</small></span></button>` : ''}</div></div>
    ${extra.map((s) => `<div class="m-sep"></div><div class="m-col" data-sec="${s.id}">${s.title ? `<h4>${s.title}</h4>` : ''}<div class="m-list">${s.html()}</div></div>`).join('')}`;
  $$('.m-list', box).forEach((l, i) => { l.scrollTop = keep[i] || 0; });
}
// subtitles from OpenSubtitles
const LANGS = [['en', 'English'], ['nl', 'Dutch'], ['de', 'German'], ['fr', 'French'], ['es', 'Spanish'], ['it', 'Italian'], ['pt-PT', 'Portuguese'], ['pl', 'Polish'], ['tr', 'Turkish'], ['ar', 'Arabic'], ['sv', 'Swedish'], ['da', 'Danish'], ['no', 'Norwegian'], ['fi', 'Finnish'], ['ro', 'Romanian'], ['el', 'Greek'], ['ru', 'Russian']];
async function subsOnline(lang) {
  if (!st.onlineSubs) return osd('Add your free OpenSubtitles key in Orbyt: Settings, Film information and subtitles online.', 3500);
  subsPage = lang || '';
  const box = $('#menu');
  box.innerHTML = `<div class="m-col wide"><h4>Subtitles online</h4><div class="os-head"><select id="os-lang" aria-label="Language">${LANGS.map(([v, n]) => `<option value="${v}" ${lang === v ? 'selected' : ''}>${n}</option>`).join('')}</select><button class="m-item back" id="os-back">Back</button></div>
    <div class="m-list os-list"><div class="m-item none">Searching…</div></div></div>`;
  $('#os-back').onclick = () => { subsPage = null; buildMenu(); };
  $('#os-lang').onchange = (e) => subsOnline(e.target.value);
  const r = await pl.call('subSearch', lang ? { lang } : {}).catch((e) => ({ error: e.message }));
  const list = $('.os-list'); if (!list || subsPage === null) return;
  if (!lang && r.langs && $('#os-lang')) $('#os-lang').value = (LANGS.find(([v]) => v === r.langs.split(',')[0]) || ['en'])[0];
  if (r.error) { list.innerHTML = `<div class="m-item none">${esc(r.error)}</div>`; return; }
  if (!r.items.length) { list.innerHTML = `<div class="m-item none">Nothing found for ${esc(r.query)}.</div>`; return; }
  list.innerHTML = r.items.map((x) => `<button class="m-item" data-file="${x.fileId}" data-lang="${esc(x.lang)}" data-name="${esc(x.name)}"><span>${esc(x.name)}<small>${esc(x.lang.toUpperCase())} · ${x.downloads.toLocaleString('en')} downloads${x.hi ? ' · Hearing impaired' : ''}${x.ai ? ' · Machine translated' : ''}</small></span></button>`).join('');
}
$('#menu').addEventListener('click', async (e) => {
  e.stopPropagation();
  if (e.target.closest('[data-online]')) return subsOnline();
  const f = e.target.closest('[data-file]');
  if (f) {
    f.classList.add('busy'); osd('Downloading subtitle…', 1500);
    const r = await pl.call('subGet', { fileId: f.dataset.file, lang: f.dataset.lang, name: f.dataset.name }).catch((err) => ({ error: err.message }));
    if (r && r.error) { f.classList.remove('busy'); return osd(r.error, 4000); }
    osd(r && r.remaining != null ? `Subtitle added. ${r.remaining} downloads left today.` : 'Subtitle added.', 2500);
    subsPage = null; buildMenu();
    return;
  }
  const k = e.target.closest('[data-k]');
  if (k) return call('track', { kind: k.dataset.k, id: k.dataset.id === 'no' ? 'no' : +k.dataset.id });
  const o = e.target.closest('[data-o]'), col = o && o.closest('[data-sec]');
  const s = col && sections.tracks.find((x) => x.id === col.dataset.sec);
  if (s && s.click) { await s.click(o.dataset.o, o.dataset.v, o); if (st.open === 'tracks') buildMenu(); }
});
P.on('opened', (n) => { if (n === 'tracks') { subsPage = null; buildMenu(); $('#menu').classList.remove('hidden'); } });
P.on('closed', (n) => { if (n === 'tracks') $('#menu').classList.add('hidden'); });
P.on('prop:track-list', () => { if (st.open === 'tracks') buildMenu(); });
P.on('sections', (m) => { if (m === 'tracks' && st.open === 'tracks') buildMenu(); if (m === 'opts' && st.open === 'opts') buildOpts(); });

// ----- picture, sound and sleep -----
function buildOpts() {
  const box = $('#opts-menu'), top = box.scrollTop;
  box.innerHTML = sections.opts.filter((s) => !s.show || s.show()).map((s) => `<div class="o-row" data-sec="${s.id}">${s.title ? `<h4>${s.title}</h4>` : ''}${s.html()}</div>`).join('');
  box.scrollTop = top;
}
$('#opts-menu').addEventListener('click', async (e) => {
  e.stopPropagation();
  const b = e.target.closest('[data-o]'), row = b && b.closest('[data-sec]');
  const s = row && sections.opts.find((x) => x.id === row.dataset.sec);
  if (!s || !s.click) return;
  await s.click(b.dataset.o, b.dataset.v, b);
  if (st.open === 'opts') buildOpts();
});
P.on('opened', (n) => { if (n === 'opts') { buildOpts(); $('#opts-menu').classList.remove('hidden'); } });
P.on('closed', (n) => { if (n === 'opts') $('#opts-menu').classList.add('hidden'); });
P.on('prop', (name) => { if (st.open === 'opts' && (name === 'speed' || name === 'audio-delay' || name === 'sub-delay')) buildOpts(); });
P.buildOpts = () => { if (st.open === 'opts') buildOpts(); };

const ASPECTS = [['auto', 'Original'], ['16:9', '16:9'], ['4:3', '4:3'], ['21:9', '21:9'], ['fill', 'Fill screen']];
const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const SLEEPS = [0, 15, 30, 60, 90, 120];
const delayTxt = (v) => `${v > 0 ? '+' : ''}${(+v || 0).toFixed(1)} s`;
const stepHtml = (o, v) => `<div class="o-step"><button data-o="${o}" data-v="-0.1" aria-label="Earlier">−</button><b>${delayTxt(v)}</b><button data-o="${o}" data-v="0.1" aria-label="Later">+</button><button data-o="${o}" data-v="0" class="lnk">Reset</button></div>`;
P.section('opts', { id: 'aspect', order: 10, title: 'Picture',
  html: () => `<div class="o-seg">${ASPECTS.map(([v, t]) => `<button data-o="aspect" data-v="${v}" class="${st.aspect === v ? 'sel' : ''}">${t}</button>`).join('')}</div>`,
  click(o, v) { st.aspect = v; call('aspect', v === 'auto' ? 'no' : v); osd(`Picture: ${ASPECTS.find((a) => a[0] === v)[1]}`, 1200); } });
P.section('opts', { id: 'speed', order: 20, title: 'Speed', show: () => !live(),
  html: () => { const sp = +st.props.speed || 1; return `<div class="o-seg">${SPEEDS.map((v) => `<button data-o="speed" data-v="${v}" class="${Math.abs(sp - v) < 0.01 ? 'sel' : ''}">${v}×</button>`).join('')}</div>`; },
  click(o, v) { call('speed', +v); osd(`Speed ${v}×`, 1000); } });
P.section('opts', { id: 'audio-sync', order: 30, title: 'Audio sync', html: () => stepHtml('ad', st.props['audio-delay']),
  click(o, v) { const n = +v === 0 ? 0 : Math.round(((+st.props['audio-delay'] || 0) + +v) * 10) / 10; st.props['audio-delay'] = n; call('audioDelay', n); osd(`Audio sync ${delayTxt(n)}`, 1000); } });
P.section('opts', { id: 'sub-sync', order: 40, title: 'Subtitle sync', html: () => stepHtml('sd', st.props['sub-delay']),
  click(o, v) { const n = +v === 0 ? 0 : Math.round(((+st.props['sub-delay'] || 0) + +v) * 10) / 10; st.props['sub-delay'] = n; call('subDelay', n); osd(`Subtitle sync ${delayTxt(n)}`, 1000); } });
P.section('opts', { id: 'sleep', order: 80, title: 'Sleep timer',
  html: () => `<div class="o-seg">${SLEEPS.map((v) => `<button data-o="sleep" data-v="${v}" class="${(v === 0 && !st.sleepAt) ? 'sel' : ''}">${v ? v + ' min' : 'Off'}</button>`).join('')}</div>${st.sleepAt ? `<small>Stops in ${Math.max(1, Math.round((st.sleepAt - Date.now()) / 60000))} min</small>` : ''}`,
  click: (o, v) => setSleep(+v) });
P.section('opts', { id: 'tools', order: 90,
  html: () => `<div class="o-actions"><button data-o="shot">Screenshot <kbd>S</kbd></button><button data-o="stats" class="${st.stats ? 'sel' : ''}">Stream info <kbd>I</kbd></button></div>`,
  click(o) { if (o === 'shot') screenshot(); if (o === 'stats') toggleStats(); } });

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
P.setSleep = setSleep;
// Set from somewhere else (the command bar, a feature): the pill and the sheet follow.
pl.on('pl:sleep', (at) => { st.sleepAt = at || 0; renderSleep(); if (st.open === 'opts') P.refresh(); P.emit('sleep', st.sleepAt); });

// ----- stream info -----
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
P.on('prop', () => { if (st.stats) renderStats(); });
P.toggleStats = toggleStats;
