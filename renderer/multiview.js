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
  trade: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="7" height="6" rx="1.5"/><rect x="14" y="13" width="7" height="6" rx="1.5"/><path d="M14 6h4a2 2 0 0 1 2 2v2M10 18H6a2 2 0 0 1-2-2v-2"/></svg>',
  big: '<svg viewBox="0 0 24 24"><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
};

let state = { layout: 4, audio: 0, rects: [], slots: [] };
const epg = {}; // channel id -> { title, end }
const osdText = {};
let sel = 0;        // where the arrow keys are; on an empty place that is "Add a channel"
let trade = -1;     // the picture that is changing places, while the other one is being picked

function logoHtml(src, name) {
  const ini = esc(String(name || '?').replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase());
  return src && /^https?:/i.test(src) ? `<img src="${esc(src)}" data-ini="${ini}">` : `<b>${ini}</b>`;
}
document.addEventListener('error', (e) => { const i = e.target; if (i.tagName === 'IMG' && i.dataset.ini !== undefined) i.outerHTML = `<b>${i.dataset.ini}</b>`; }, true);

// What a place shows, as text: a place whose text is the same is left alone, so moving the window or a message
// on one picture does not draw the other three again.
function tileHtml(s, i) {
  if (!s) return `<button class="add" data-a="add" aria-label="Add a channel">${I.plus}<span>Add a channel</span></button>`;
  const c = s.ch, p = epg[c.liveId || c.id], on = state.audio === i, many = state.slots.filter(Boolean).length > 1;
  return `<div class="lbl"><span class="key">${i + 1}</span><div class="logo">${logoHtml(c.logo, c.name)}</div><div class="t"><b translate="no">${esc(c.name)}</b><span translate="no">${p ? esc(p.title) : ''}</span></div>
      <span class="snd">${on ? I.vol : I.muted}${on ? '<em>Sound</em>' : ''}</span></div>
    ${s.loading && trade < 0 ? '<div class="spin"></div>' : ''}${s.error ? '<div class="err"><b>This channel does not answer</b><button data-a="swap">Pick another channel</button></div>' : ''}
    ${osdText[i] ? `<div class="tosd">${esc(osdText[i])}</div>` : ''}
    ${trade >= 0 && trade !== i ? '<div class="here">Change places with this one</div>' : ''}
    <div class="acts">
      <button data-a="single" title="Watch this one big (Enter)" aria-label="Watch this one big (Enter)">${I.big}</button>
      <button data-a="swap" title="Another channel (C)" aria-label="Another channel (C)">${I.swap}</button>
      ${many ? `<button data-a="trade" class="${trade === i ? 'on' : ''}" title="Change places (S)" aria-label="Change places (S)">${I.trade}</button>` : ''}
      <button data-a="remove" title="Remove (Delete)" aria-label="Remove (Delete)">${I.x}</button>
    </div>`;
}
function render() {
  const box = $('#tiles');
  $('#bar .seg').querySelectorAll('button').forEach((b) => { const on = +b.dataset.l === state.layout; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  const fits = state.rects.slice(0, state.layout);
  while (box.children.length > fits.length) box.lastChild.remove();
  fits.forEach((r, i) => {
    let el = box.children[i];
    if (!el) { el = document.createElement('div'); el.dataset.i = i; box.appendChild(el); }
    const s = state.slots[i];
    el.className = `tile ${s ? 'full' : 'empty'} ${s && state.audio === i ? 'audio' : ''} ${trade === i ? 'moving' : ''}`;
    el.style.cssText = `left:${r.x}px;top:${r.y}px;width:${r.width}px;height:${r.height}px`;
    const html = tileHtml(s, i);
    if (el._html !== html) { const f = el.contains(document.activeElement) && document.activeElement.dataset.a; el._html = html; el.innerHTML = html; if (f) { const b = $(`[data-a="${f}"]`, el); if (b) b.focus(); } }
  });
  const hint = trade >= 0 ? 'Pick the picture to change places with' : 'Click a picture to hear it';
  if ($('#hint').dataset.t !== hint) { $('#hint').dataset.t = hint; $('#hint').textContent = hint; }
}

// Two pictures change places, and the sound stays with the picture you were listening to.
let trading = false;
async function changePlaces(a, b) {
  trade = -1;
  const x = state.slots[a], y = state.slots[b];
  if (trading || a === b || !x || !y) return render();
  trading = true;
  const chA = x.ch, chB = y.ch, heard = state.audio;
  if (heard === a) await call('audio', b); else if (heard === b) await call('audio', a);
  await call('set', { slot: a, ch: chB });
  await call('set', { slot: b, ch: chA });
  trading = false;
  render();
}
function startTrade(i) {
  if (trade === i) { trade = -1; return render(); }
  const other = state.slots.map((x, n) => (x && n !== i ? n : -1)).filter((n) => n >= 0);
  if (!state.slots[i] || !other.length) return;
  if (other.length === 1) return changePlaces(i, other[0]);
  trade = i; render(); wake();
}

$('#tiles').addEventListener('click', (e) => {
  const b = e.target.closest('[data-a]');
  const tile = e.target.closest('.tile');
  if (b) {
    e.stopPropagation();
    const i = +tile.dataset.i, a = b.dataset.a;
    if (a === 'trade') return startTrade(i);
    if (a === 'add' || a === 'swap') return openPicker(i);
    if (a === 'remove') return call('remove', i);
    if (a === 'single') return call('single', i);
  }
  if (!tile || !tile.classList.contains('full')) return;
  if (trade >= 0) return changePlaces(trade, +tile.dataset.i);
  sel = +tile.dataset.i; call('audio', sel);
});
$('#tiles').addEventListener('dblclick', (e) => { const t = e.target.closest('.tile.full'); if (t && trade < 0 && !e.target.closest('[data-a]')) call('single', +t.dataset.i); });
$('#bar .seg').addEventListener('click', (e) => { const b = e.target.closest('[data-l]'); if (b) call('layout', +b.dataset.l); });
$('#fs').onclick = () => call('fullscreen');
$('#close').onclick = () => call('close');

// what's on now, per tile
const asking = new Set();
async function loadEpg() {
  for (const s of state.slots) {
    if (!s) continue;
    const id = s.ch.liveId || s.ch.id;
    const cached = epg[id];
    if ((cached && cached.end > Date.now()) || asking.has(id)) continue;
    asking.add(id);
    const list = (await call('epg', id)) || [];
    asking.delete(id);
    const n = Date.now(), p = list.find((x) => x.start <= n && x.end > n);
    epg[id] = p ? { title: p.title, end: p.end } : { title: '', end: n + 5 * 60000 };
  }
  render();
}
setInterval(loadEpg, 60000);

// ---------- channel picker ----------
let pickSlot = 0, chans = null, cats = [];
async function openPicker(i) {
  pickSlot = i; trade = -1; render();
  const title = state.slots[i] ? 'Pick another channel' : 'Add a channel';
  if ($('#pk-title').textContent !== title) $('#pk-title').textContent = title;
  $('#picker').classList.remove('hidden');
  $('#pk-q').value = '';
  $('#pk-q').focus();
  if (!chans) {
    $('#pk-list').innerHTML = '<div class="skel"></div>'.repeat(8);
    const d = await call('channels');
    if (!d) { $('#pk-list').innerHTML = '<div class="empty">Your provider did not send the channels. Try again in a moment.</div>'; return; }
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
  $('#pk-list').innerHTML = list.length ? list.map((c) => `<button class="pk-ch" data-id="${esc(c.id)}"><div class="logo">${logoHtml(c.logo, c.name)}</div><b translate="no">${esc(c.name)}</b>${c.quality ? `<span class="q">${esc(c.quality)}</span>` : ''}<span class="n">${esc(c.num || '')}</span></button>`).join('')
    : '<div class="empty">No channels found.</div>';
}
function closePicker() { autoPick = false; $('#picker').classList.add('hidden'); }
$('#pk-q').addEventListener('input', drawPicker);
$('#pk-cat').addEventListener('change', drawPicker);
$('#pk-close').onclick = closePicker;
$('#picker').addEventListener('mousedown', (e) => { if (e.target.id === 'picker') closePicker(); });
$('#pk-list').addEventListener('click', (e) => {
  const b = e.target.closest('.pk-ch'); if (!b) return;
  const c = chans.find((x) => String(x.id) === b.dataset.id); if (!c) return;
  closePicker();
  call('set', { slot: pickSlot, ch: { id: c.id, name: c.name, logo: c.logo, num: c.num, liveId: c.id, alts: c.alts } });
});

// ---------- keys, mouse ----------
let hideT;
function wake() { document.body.classList.add('show'); clearTimeout(hideT); hideT = setTimeout(() => { if (!$('#bar').matches(':hover')) document.body.classList.remove('show'); }, 2600); }
document.addEventListener('mousemove', wake);
// The volume starts where the main window says the player's volume is, and a picture that comes in later gets the same.
let vol = null, wheel = 0;
const known = () => { const s = state.slots.find((x) => x && x.ch.vol >= 0); return s ? +s.ch.vol : 100; };
document.addEventListener('wheel', (e) => {
  if (!e.target.closest || e.target.closest('#picker') || !e.deltaY) return;
  wheel += e.deltaY; if (Math.abs(wheel) < 60) return; // a trackpad sends many small steps
  vol = Math.max(0, Math.min(150, (vol ?? known()) + (wheel < 0 ? 5 : -5))); wheel = 0;
  call('volume', vol);
}, { passive: true });
document.addEventListener('keydown', (e) => {
  const picking = !$('#picker').classList.contains('hidden');
  const k = e.key.toLowerCase();
  if (e.key === 'Escape') {
    if (picking) return closePicker();
    if (trade >= 0) { trade = -1; return render(); }
    if (state.fullscreen) return call('fullscreen');
    return call('close');
  }
  const at = document.activeElement;
  if (picking) {
    // up and down walk the list from wherever you are, Enter takes the channel you are on (the first one while you type)
    const rows = [...$('#pk-list').querySelectorAll('.pk-ch')], n = rows.indexOf(at);
    if (k === 'arrowdown' || k === 'arrowup') {
      if (at.id === 'pk-cat' && !e.pad) return;
      e.preventDefault();
      const to = k === 'arrowdown' ? n + 1 : n - 1;
      if (to < 0) $('#pk-q').focus(); else if (rows[to]) { rows[to].focus(); rows[to].scrollIntoView({ block: 'nearest' }); }
    } else if (k === 'enter' && (n < 0 ? at.id === 'pk-q' : e.pad || !e.isTrusted)) { e.preventDefault(); if (rows[Math.max(0, n)]) rows[Math.max(0, n)].click(); }
    else if (k === 'enter' && at.id === 'pk-close' && !e.isTrusted) closePicker();
    return;
  }
  wake();
  // a button that has the focus (Tab, or the arrows on an empty place) answers Enter itself
  if ((k === 'enter' || k === ' ') && at && at.closest('button')) { if (!e.isTrusted) at.click(); return; }
  if (/^[1-4]$/.test(k) && state.slots[+k - 1]) { sel = +k - 1; if (trade >= 0) changePlaces(trade, sel); else call('audio', sel); }
  else if (k === 'f') call('fullscreen');
  // arrows (or a gamepad / the phone) walk the pictures and take the sound along; Enter watches it big
  else if (k.startsWith('arrow')) {
    e.preventDefault();
    const col = sel % 2, row = sel >> 1, rows = state.layout === 4 ? 2 : 1;
    const c = k === 'arrowright' ? 1 : k === 'arrowleft' ? 0 : col, r = k === 'arrowdown' ? rows - 1 : k === 'arrowup' ? 0 : row;
    const to = r * 2 + c;
    if (to === sel && (state.slots[to] || at.closest('.empty'))) return;
    sel = to;
    if (at && at !== document.body) at.blur();
    if (!state.slots[to]) { const b = $('#tiles').children[to] && $('.add', $('#tiles').children[to]); if (b) b.focus(); } else if (trade < 0) call('audio', to); else document.querySelectorAll('.tile').forEach((t, i) => t.classList.toggle('at', i === to));
  } else if (k === 'enter' && state.slots[sel]) { if (trade >= 0) changePlaces(trade, sel); else call('single', sel); }
  else if ((k === 'c' || k === 'contextmenu') && !e.ctrlKey) openPicker(sel);
  else if (k === 's' && !e.ctrlKey) startTrade(sel);
  else if (k === 'delete' && state.slots[sel]) call('remove', sel);
  else if (k === 'backspace') call('close');
});
mv.on('mv:key', (key) => document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })));

// The picker opens by itself when multiview starts empty. Channels passed in arrive a moment
// later, so close that picker again unless you've started using it.
let autoPick = false;
let paired = false;
mv.on('mv:layout', (s) => {
  const was = state; state = s;
  if (sel >= s.layout) sel = 0;
  if (was.audio !== s.audio && s.slots[s.audio]) sel = s.audio;
  if (trade >= 0 && !s.slots[trade]) trade = -1;
  // a picture that has just come in plays as loud as the others
  if (vol != null && s.slots.some((x, i) => x && !x.loading && was.slots[i] && was.slots[i].loading)) call('volume', vol);
  // Opened with two channels: side by side is the better picture. Only once, and only when both are in.
  if (!paired && s.slots[0] && s.slots[0].ch.of === 2 && s.slots[1] && s.layout === 4 && !s.slots[2] && !s.slots[3]) { paired = true; call('layout', 2); }
  render(); loadEpg();
  if (autoPick && s.slots.some(Boolean)) { autoPick = false; if (!$('#pk-q').value) closePicker(); }
});
mv.on('mv:osd', ({ slot, text }) => { osdText[slot] = text; render(); setTimeout(() => { if (osdText[slot] === text) { delete osdText[slot]; render(); } }, 3000); });
(async () => { const s = await call('snapshot'); if (s) { state = s; render(); loadEpg(); if (!s.slots.some(Boolean)) { autoPick = true; openPicker(0); } } wake(); })();
