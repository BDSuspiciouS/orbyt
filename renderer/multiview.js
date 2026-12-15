'use strict';
// Multiview overlay: draws the labels and buttons on top of up to four video tiles.
// The videos themselves are separate native windows that main.js lines up under these boxes.
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const call = (t, a) => mv.call(t, a).catch((e) => { console.warn(e); return null; });

const I = {
  vol: '<svg viewBox="0 0 24 24"><path d="M4 9.5h3.5L12 5v14l-4.5-4.5H4z" class="f"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/></svg>',
  muted: '<svg viewBox="0 0 24 24"><path d="M4 9.5h3.5L12 5v14l-4.5-4.5H4z" class="f"/><path d="m16 9.5 5 5M21 9.5l-5 5"/></svg>',
  swap: '<svg viewBox="0 0 24 24"><path d="M4 8h13l-3-3M20 16H7l3 3"/></svg>',
  big: '<svg viewBox="0 0 24 24"><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
};

let state = { layout: 4, audio: 0, rects: [], slots: [] };
const epg = {}; // channel id -> { title, end }
const osdText = {};

function logoHtml(src, name) {
  const ini = esc(String(name || '?').replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase());
  return src && /^https?:/i.test(src) ? `<img src="${esc(src)}" data-ini="${ini}">` : `<b>${ini}</b>`;
}
document.addEventListener('error', (e) => { const i = e.target; if (i.tagName === 'IMG' && i.dataset.ini !== undefined) i.outerHTML = `<b>${i.dataset.ini}</b>`; }, true);

function render() {
  const box = $('#tiles');
  box.innerHTML = '';
  $('#bar .seg').querySelectorAll('button').forEach((b) => b.classList.toggle('on', +b.dataset.l === state.layout));
  state.slots.forEach((s, i) => {
    const r = state.rects[i]; if (!r) return;
    const el = document.createElement('div');
    el.className = `tile ${s ? 'full' : 'empty'} ${s && state.audio === i ? 'audio' : ''}`;
    el.style.cssText = `left:${r.x}px;top:${r.y}px;width:${r.width}px;height:${r.height}px`;
    if (!s) {
      el.innerHTML = `<button class="add" data-a="add" data-i="${i}">${I.plus}<span>Add a channel</span></button>`;
    } else {
      const c = s.ch, p = epg[c.liveId || c.id];
      el.innerHTML = `
        <div class="lbl"><div class="logo">${logoHtml(c.logo, c.name)}</div><div class="t"><b>${c.num ? `<i>${c.num}</i>` : ''}${esc(c.name)}</b><span>${p ? esc(p.title) : ''}</span></div>
          <span class="snd">${state.audio === i ? I.vol : I.muted}</span></div>
        ${s.loading ? '<div class="spin"></div>' : ''}${s.error ? `<div class="err">This channel isn't responding.<button data-a="swap" data-i="${i}">Pick another</button></div>` : ''}
        ${osdText[i] ? `<div class="tosd">${esc(osdText[i])}</div>` : ''}
        <div class="acts">
          <button data-a="swap" data-i="${i}" title="Another channel">${I.swap}</button>
          <button data-a="single" data-i="${i}" title="Watch this one big">${I.big}</button>
          <button data-a="remove" data-i="${i}" title="Remove">${I.x}</button>
        </div>
        <span class="key">${i + 1}</span>`;
    }
    el.dataset.i = i;
    box.appendChild(el);
  });
}

$('#tiles').addEventListener('click', (e) => {
  const b = e.target.closest('[data-a]');
  const tile = e.target.closest('.tile');
  if (b) {
    e.stopPropagation();
    const i = +b.dataset.i, a = b.dataset.a;
    if (a === 'add' || a === 'swap') return openPicker(i);
    if (a === 'remove') return call('remove', i);
    if (a === 'single') return call('single', i);
  }
  if (tile && tile.classList.contains('full')) call('audio', +tile.dataset.i);
});
$('#tiles').addEventListener('dblclick', (e) => { const t = e.target.closest('.tile.full'); if (t && !e.target.closest('[data-a]')) call('single', +t.dataset.i); });
$('#bar .seg').addEventListener('click', (e) => { const b = e.target.closest('[data-l]'); if (b) call('layout', +b.dataset.l); });
$('#fs').onclick = () => call('fullscreen');
$('#close').onclick = () => call('close');

// what's on now, per tile
async function loadEpg() {
  for (const s of state.slots) {
    if (!s) continue;
    const id = s.ch.liveId || s.ch.id;
    const cached = epg[id];
    if (cached && cached.end > Date.now()) continue;
    const list = (await call('epg', id)) || [];
    const n = Date.now(), p = list.find((x) => x.start <= n && x.end > n);
    epg[id] = p ? { title: p.title, end: p.end } : { title: '', end: n + 5 * 60000 };
  }
  render();
}
setInterval(loadEpg, 60000);

// ---------- channel picker ----------
let pickSlot = 0, chans = null, cats = [];
async function openPicker(i) {
  pickSlot = i;
  $('#picker').classList.remove('hidden');
  $('#pk-q').value = '';
  $('#pk-q').focus();
  if (!chans) {
    $('#pk-list').innerHTML = '<div class="empty">Loading channels…</div>';
    const d = await call('channels');
    if (!d) { $('#pk-list').innerHTML = '<div class="empty">Could not load the channel list.</div>'; return; }
    cats = d.cats.map((c) => ({ ...c, label: cleanCategory(c.name) }));
    // same tidy names and one entry per channel, like in the app
    const groups = new Map();
    for (const c of d.list) {
      const t = cleanChannel(c.name);
      const key = c.cat + '|' + dupKey(t.name);
      const x = { ...c, raw: c.name, name: t.name, quality: t.quality, backup: t.backup };
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(x);
    }
    chans = [...groups.values()].map((g) => {
      g.sort((a, b) => (a.backup - b.backup) || (QRANK[b.quality] - QRANK[a.quality]));
      return { ...g[0], alts: g.slice(1).map((x) => x.id), k: norm(g[0].name) };
    });
    $('#pk-cat').innerHTML = `<option value="">All categories</option>` + cats.map((c) => `<option value="${esc(c.id)}">${esc((c.label.cc ? c.label.cc + ' · ' : '') + c.label.name)}</option>`).join('');
  }
  drawPicker();
}
function drawPicker() {
  const q = norm($('#pk-q').value.trim()), cat = $('#pk-cat').value;
  const list = chans.filter((c) => (!cat || String(c.cat) === cat) && (!q || c.k.includes(q))).slice(0, 300);
  $('#pk-list').innerHTML = list.length ? list.map((c) => `<button class="pk-ch" data-id="${c.id}"><div class="logo">${logoHtml(c.logo, c.name)}</div><b>${esc(c.name)}</b>${c.quality ? `<span class="q">${c.quality}</span>` : ''}<span class="n">${c.num || ''}</span></button>`).join('')
    : '<div class="empty">No channels found.</div>';
}
function closePicker() { autoPick = false; $('#picker').classList.add('hidden'); }
$('#pk-q').addEventListener('input', drawPicker);
$('#pk-cat').addEventListener('change', drawPicker);
$('#pk-close').onclick = closePicker;
$('#picker').addEventListener('mousedown', (e) => { if (e.target.id === 'picker') closePicker(); });
$('#pk-list').addEventListener('click', (e) => {
  const b = e.target.closest('.pk-ch'); if (!b) return;
  const c = chans.find((x) => String(x.id) === b.dataset.id);
  closePicker();
  call('set', { slot: pickSlot, ch: { id: c.id, name: c.name, logo: c.logo, num: c.num, liveId: c.id, alts: c.alts } });
});

// ---------- keys, mouse ----------
let hideT;
function wake() { document.body.classList.add('show'); clearTimeout(hideT); hideT = setTimeout(() => { if (!$('#bar').matches(':hover')) document.body.classList.remove('show'); }, 2600); }
document.addEventListener('mousemove', wake);
let vol = 100;
document.addEventListener('wheel', (e) => { if (e.target.closest('#picker')) return; vol = Math.max(0, Math.min(150, vol + (e.deltaY < 0 ? 5 : -5))); call('volume', vol); }, { passive: true });
document.addEventListener('keydown', (e) => {
  const picking = !$('#picker').classList.contains('hidden');
  if (e.key === 'Escape') {
    if (picking) return closePicker();
    if (state.fullscreen) return call('fullscreen');
    return call('close');
  }
  if (picking) { if (e.key === 'Enter') { const b = $('.pk-ch'); if (b) b.click(); } return; }
  const k = e.key.toLowerCase();
  if (/^[1-4]$/.test(k) && state.slots[+k - 1]) call('audio', +k - 1);
  else if (k === 'f') call('fullscreen');
  // arrows (or a gamepad / the phone) move the sound between pictures, Enter watches it big
  else if (k.startsWith('arrow')) {
    const filled = state.slots.map((x, i) => (x ? i : -1)).filter((i) => i >= 0);
    if (!filled.length) return;
    const at = Math.max(0, filled.indexOf(state.audio));
    const cols = 2;
    let to = state.audio;
    if (k === 'arrowright') to = filled[(at + 1) % filled.length];
    if (k === 'arrowleft') to = filled[(at - 1 + filled.length) % filled.length];
    if (k === 'arrowdown' && state.layout === 4) to = state.slots[(state.audio + cols) % 4] ? (state.audio + cols) % 4 : state.audio;
    if (k === 'arrowup' && state.layout === 4) to = state.slots[(state.audio + 4 - cols) % 4] ? (state.audio + 4 - cols) % 4 : state.audio;
    if (to !== state.audio) call('audio', to);
  } else if (k === 'enter' && state.slots[state.audio]) call('single', state.audio);
  else if (k === 'backspace') call('close');
});
mv.on('mv:key', (key) => document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })));

// The picker opens by itself when multiview starts empty. Channels passed in arrive a moment
// later, so close that picker again unless you've started using it.
let autoPick = false;
mv.on('mv:layout', (s) => {
  state = s; render(); loadEpg();
  if (autoPick && s.slots.some(Boolean)) { autoPick = false; if (!$('#pk-q').value) closePicker(); }
});
mv.on('mv:osd', ({ slot, text }) => { osdText[slot] = text; render(); setTimeout(() => { if (osdText[slot] === text) { delete osdText[slot]; render(); } }, 3000); });
(async () => { const s = await call('snapshot'); if (s) { state = s; render(); loadEpg(); if (!s.slots.some(Boolean)) { autoPick = true; openPicker(0); } } wake(); })();
