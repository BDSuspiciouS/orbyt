'use strict';
// ---------- recordings: what every part of Orbyt uses ----------
async function loadRecs() {
  S.recs = await orbyt.recordings().catch(() => S.recs);
  return S.recs;
}
// One channel can stand for several streams (HD, FHD, a backup); a recording belongs to all of them.
const recIds = (chId) => { const c = S.byId.live.get(chId); return c ? [c.id, ...(c.variants || []).map((v) => v.id)] : [chId]; };
const recOn = (chId) => { const ids = recIds(chId); return S.recs.active.find((r) => !r.archive && ids.includes(r.channelId)); };
const recPlanned = (chId, start) => { const ids = recIds(chId); return S.recs.scheduled.find((r) => r.start === start && ids.includes(r.channelId)); };
const recScheduled = (chId, start) => !!recPlanned(chId, start);
async function recordNow(c) {
  const on = recOn(c.id);
  if (on) { await run(orbyt.stopRecording(on.id)); toast('Recording stopped. It\'s under Recordings.'); return; }
  // The guide only gives the title and the end. When it is slow to answer the recording does not wait for it.
  const list = await Promise.race([getEpg(c.id, 4).catch(() => []), new Promise((r) => setTimeout(() => r([]), 2500))]);
  const p = nowOf(list);
  try {
    await orbyt.recordNow({ channelId: variantOf(c).id, channelName: c.name, title: p ? p.title : c.name, end: p ? p.end : 0 });
    toast(p ? `Recording “${p.title}” until ${clock(p.end + 120000)}.` : `Recording ${c.name} for the next 3 hours. Stop it any time.`);
  } catch (e) { toast(e.message, true); }
}
async function toggleSchedule(c, p) {
  if (!p) return;
  if (p.start <= Date.now()) return recordNow(c);
  const was = recPlanned(c.id, p.start);
  if (!(await run(orbyt.scheduleRecording(was || { channelId: variantOf(c).id, channelName: c.name, title: p.title, start: p.start, end: p.end })))) return;
  await loadRecs();
  const clash = was ? null : recClashes().get(recPlanned(c.id, p.start)), other = clash && clash.find((r) => !recSecret(r));
  if (clash) toast(!other ? `Planned, but your account can only play ${S.account.maxConnections} at once and it overlaps with other recordings.` : `Planned, but it overlaps with “${other.title}” and your account can only play ${S.account.maxConnections} at once. See Recordings.`, true);
  else toast(was ? 'Recording cancelled.' : `“${p.title}” will be recorded. Keep Orbyt open (it can be minimised).`);
  if (S.view === 'guide') { const el = $(`.g-row[data-id="${c.id}"] .g-prog[data-s="${p.start}"]`); if (el) el.classList.toggle('recs', !was); }
}
// Which planned recordings ask for more connections than the account has. Map: planned recording -> what it overlaps with.
// A recording starts a minute early and runs two minutes over; recordings of one channel share a connection.
function recClashes() {
  const out = new Map(), max = (S.account && +S.account.maxConnections) || 0;
  if (!max) return out;
  const spans = [...S.recs.active.map((r) => ({ r, a: r.start, b: r.end })), ...S.recs.scheduled.map((r) => ({ r, a: r.start - 60000, b: r.end + 120000 }))];
  for (const x of spans) {
    // at the moment it starts: how many different channels are being recorded?
    const others = spans.filter((y) => y !== x && y.r.channelId !== x.r.channelId && y.a <= x.a && y.b > x.a);
    if (new Set(others.map((y) => y.r.channelId)).size + 1 <= max) continue;
    for (const y of [x, ...others]) {
      if (!S.recs.scheduled.includes(y.r)) continue;
      const rest = [x, ...others].filter((z) => z !== y).map((z) => z.r);
      out.set(y.r, [...new Set([...(out.get(y.r) || []), ...rest])]);
    }
  }
  return out;
}
// Records a past programme from the catch-up archive, from the stream that has one.
async function recordArchive(c, p) {
  if (!p) return;
  if (!c.archive) return toast('This channel does not offer catch-up.', true);
  const from = (c.variants && c.variants.find((v) => v.archive)) || c;
  try {
    await orbyt.recordArchive({ channelId: from.id, channelName: c.name, title: p.title, start: p.start, end: p.end });
    toast(`Recording “${p.title}” from the archive. It takes as long as the programme; you can keep watching other things.`);
    loadRecs();
  } catch (e) { toast(e.message, true); }
}
// A recording from a channel that is locked or hidden: its title stays out of sight, like the channel itself.
const recRaw = new WeakMap();
function recSecret(r) {
  if (!r) return null;
  if (!S.byId.live || !S.raw.live) return 'locked'; // the channels are still loading: say nothing until we know
  if (S.byId.live.has(r.channelId)) return null;
  let raw = recRaw.get(S.raw.live);
  if (!raw) recRaw.set(S.raw.live, raw = new Map(S.raw.live.map((c) => [c.id, c.cat])));
  if (!raw.has(r.channelId)) return null; // the provider no longer has this channel; the recording is still yours
  return catHidden('live', raw.get(r.channelId)) || hiddenChans().map(String).includes(String(r.channelId)) ? 'hidden' : 'locked';
}

orbyt.on('rec:change', async () => {
  await loadRecs();
  if (S.view === 'recordings') { await recInfo(); drawRecordings(); } else recInfo(); // also notes what is planned, see src/features/mylist.js
  if (S.view === 'favorites') mlMarks();
  $$('.ch').forEach((el) => el.classList.toggle('recording', !!recOn(+el.dataset.id)));
  const b = $('#d-rec'); if (b && S.live.sel != null) { const on = recOn(S.live.sel); b.classList.toggle('rec-on', !!on); b.title = on ? 'Stop recording' : 'Record what\'s on now'; }
  const rb = $('#rail [data-view="recordings"]');
  if (rb) { const dot = $('.badge-dot', rb); if (S.recs.active.length && !dot) rb.appendChild(h('<i class="badge-dot"></i>')); else if (!S.recs.active.length && dot) dot.remove(); }
});
orbyt.on('rec:open', () => go('recordings'));
orbyt.on('nav:go', (v) => { if (S.user) go(v); });
orbyt.on('rec:failed', async (r) => {
  const noted = await orbyt.x('mylist.recFailed', { id: r.id, channelId: r.channelId, channelName: r.channelName, title: r.title, start: r.start, end: r.end, error: r.error }).catch(() => true);
  if (noted === false) { toast('Stopped before anything was recorded.'); return; } // your own choice, not a failure
  if (recSecret(r)) toast('A recording didn\'t work. The channel may be offline.', true);
  else toast(`Recording ${r.title || r.channelName} didn't work${r.error ? ': ' + r.error : '. The channel may be offline.'}`, true);
  await recInfo(); drawRecordings();
});

// ---------- small helpers for My list and Recordings ----------
const fmtSize = (b) => (b >= 1e9 ? (b / 1e9).toFixed(b >= 1e11 ? 0 : 1) + ' GB' : Math.max(1, Math.round(b / 1e6)) + ' MB');
const calmNow = () => !!document.documentElement.dataset.lite || matchMedia('(prefers-reduced-motion: reduce)').matches;
const focusOn = (el) => { if (!el || !el.isConnected) return; if (navOn()) navFocus(el); else el.focus({ preventScroll: true }); };
// A menu that belongs to something: at the pointer, or under its button when it was opened with the keyboard.
// From the keyboard the first item has the focus, and Esc brings you back to where you were.
function menuFor(el, e, items) {
  const r = el.getBoundingClientRect(), mouse = e && e.clientX > 0 && (e.type === 'contextmenu' || e.detail > 0) && !navOn();
  const back = items.map((it) => (it && it.run ? { ...it, run: () => { focusOn(el); it.run(); } } : it));
  const menu = openMenu(mouse ? { x: e.clientX, y: e.clientY } : { x: r.left + Math.min(12, r.width / 4), y: Math.max(56, Math.min(r.bottom + 6, r.top + 60)) }, back);
  menu.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') setTimeout(() => focusOn(el), 0); }, true);
  if (!mouse && !(navOn() && e && e.type === 'contextmenu')) focusOn($('button', menu)); // the menu key in TV mode picks the first item by itself
  return menu;
}
// Keeps a list of elements in step with a list of things without building it again, so the focus, a click that is
// halfway and every picture stay where they are.
function keyed(box, items, key, make, update) {
  const had = new Map([...box.children].map((el) => [el.dataset.key, el]));
  let at = box.firstElementChild;
  for (const it of items) {
    const k = String(key(it));
    let el = had.get(k);
    if (el) had.delete(k); else { el = make(it); el.dataset.key = k; }
    if (update) update(el, it);
    if (el === at) at = at.nextElementSibling; else box.insertBefore(el, at);
  }
  for (const el of had.values()) {
    if (el.contains(document.activeElement)) { const n = el.nextElementSibling || el.previousElementSibling; focusOn(n && $('button', n)); }
    el.remove();
  }
}
const setText = (el, t) => { if (el && el._t !== t) { el._t = t; el.textContent = t; } };
function dayName(t, len = 'long') {
  const day = (x) => { const d = new Date(x); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5; };
  const n = day(t) - day(Date.now());
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  return new Date(t).toLocaleDateString(ORBYT_LOCALE, { weekday: len, day: 'numeric', month: len, ...(Math.abs(n) > 300 ? { year: 'numeric' } : {}) });
}

// ---------- the Recordings screen ----------
S.recView = { q: '', limit: 60, info: { free: 0, failed: [] } };
async function recInfo() { S.recView.info = await orbyt.x('mylist.recInfo').catch(() => S.recView.info); return S.recView.info; }
// Draws what changed; safe to call from anywhere, does nothing when another screen is open.
function drawRecordings() { const el = $('.view.recs'); if (el && el._draw) el._draw(); }

// "45 min", "1h 30m", and a whole number of hours simply as "2 h"
const recDur = (s) => { const m = Math.max(1, Math.round(s / 60)); return m >= 60 && m % 60 === 0 ? `${m / 60} h` : dur(m * 60); };
const recSecs = (r) => Math.max(1, ((r.end || 0) - (r.start || 0)) / 1000);
const recSeen = (r) => S.user.progress['rec:' + r.id] || null;
const REC_SORT = {
  new: (a, b) => b.start - a.start,
  name: (a, b) => String(a.title).localeCompare(String(b.title), ORBYT_LOCALE, { numeric: true }) || b.start - a.start,
  size: (a, b) => (b.size || 0) - (a.size || 0),
};
// Why it did not work, in words that help.
function recWhy(f) {
  if (f.reason === 'missed') return 'Orbyt was closed at that time. Leave it open, or switch on “Keep running in the tray” in Settings.';
  if (f.error) return f.error;
  return 'No picture came in. The channel may have been offline, or all the connections of your account were in use.';
}

function Recordings() {
  const st = S.recView;
  st.q = ''; st.limit = 60;
  setRoom('calm');
  const root = h(`<div class="view scroll recs">
    <header class="rc-head"><div class="rc-hello"><h2>Recordings</h2><p class="rc-sum"></p></div>
      <div class="rc-disk hidden"><div class="rc-disk-t"><div class="rc-disk-n"><b data-used></b><span data-free></span></div><div class="bar"><i></i></div><small translate="no" data-dir></small></div>
        <button class="btn" data-a="folder">${I.folder}<span>Open folder</span></button></div></header>
    <section class="rc-sec hidden" data-s="live"><div class="rc-lives"></div></section>
    <section class="rc-sec hidden" data-s="plan"><header><h3>Planned</h3><span class="rc-note">Starts a minute early and runs two minutes over. Orbyt has to be open; minimised is fine.</span></header><div class="rc-days"></div></section>
    <div class="rc-slot"></div>
    <section class="rc-sec hidden" data-s="fail"><header><h3>Did not work</h3><button class="btn small ghost" data-a="dismiss-all">Clear</button></header><div class="rc-fails"></div></section>
    <section class="rc-sec hidden" data-s="done"><header><h3>Finished</h3><span class="rc-count" translate="no"></span><div class="grow"></div>
      <div class="rc-tools"><div class="search-field">${I.search}<input placeholder="Search recordings" spellcheck="false" aria-label="Search recordings"></div>
        <div class="seg" role="group" aria-label="Sort"><button data-sort="new">Newest</button><button data-sort="name">Name</button><button data-sort="size">Size</button></div></div></header>
      <div class="rc-grid"></div><div class="rc-none hidden"><b>Nothing found</b><span>No recording or channel has that name.</span></div><div class="sentinel"></div></section>
    <div class="rc-secret hidden">${I.lock}<span></span><button class="btn small"></button></div>
    <section class="rc-empty hidden"><div class="rc-orb" aria-hidden="true"><i></i><i></i><i></i><b></b></div>
      <h2>Record it now, watch it later</h2><p>Orbyt saves live TV on this PC, so you can watch it when it suits you.</p>
      <div class="rc-ways"><div><span>${I.rec}</span><b>While you watch</b><small>Press the record button in the player, or Ctrl+R. It stops by itself when the programme ends.</small></div>
        <div><span>${I.calendar}</span><b>Ahead of time</b><small>Choose a programme in the guide and press Record. Orbyt starts it for you.</small></div></div>
      <div class="rc-go-row"><button class="btn primary big" data-a="guide">${I.calendar}<span>Open the guide</span></button><button class="btn big" data-a="livetv">${I.tv}<span>Go to Live TV</span></button></div></section>
    </div>`);
  const sec = (s) => $(`[data-s="${s}"]`, root), show = (el, on) => el.classList.toggle('hidden', !on);
  fillSlot('recordings', $('.rc-slot', root)); // what features add to this screen (rules for series, for example)
  const input = $('.search-field input', root);
  let loaded = false, lit = '';

  const chan = (r) => S.byId.live.get(r.channelId);
  const logo = (r) => { const c = chan(r); return logoHtml(c && c.logo, r.channelName); };
  const tint = (el, r) => { const c = chan(r); tintEl(el, c && c.logo, r.channelName); };
  const light = (r) => { // the room takes the colour of what records now, or of the last recording
    const key = r ? r.channelName : ''; if (!r || key === lit) return; lit = key;
    const c = chan(r); tintOf(c && c.logo, r.channelName).then((t) => { if (root.isConnected && lit === key) ambientFrom(t); });
  };

  // ----- recording now -----
  function makeLive(r) {
    const secret = !!recSecret(r);
    const el = h(`<article class="rc-live"><span class="rc-logo">${secret ? I.lock : logo(r)}</span>
      <div class="rc-main"><div class="rc-eye"><i class="rc-dot"></i><span>${r.archive ? 'Recording from the archive' : 'Recording now'}</span></div>
        <h3 ${secret ? '' : 'translate="no"'}>${secret ? 'A locked channel' : esc(r.title)}</h3>
        <div class="rc-ch" translate="no">${secret ? '' : esc(r.channelName)}</div>
        <div class="rc-line"><span>${clock(r.start)}</span><div class="bar"><i></i></div><span>${clock(r.end)}</span></div>
        <div class="rc-facts"><span data-f="time"></span><span data-f="size"></span><span data-f="left"></span></div></div>
      <div class="rc-acts">${secret ? '' : `<button class="btn primary" data-a="watch" title="Watch from the start while Orbyt keeps recording">${I.play}<span>Watch</span></button>`}
        <button class="btn" data-a="stop" title="Stop and keep what has been recorded">${I.stop}<span>Stop</span></button></div></article>`);
    if (!secret) tint(el, r);
    return el;
  }
  function updateLive(el, r) {
    const now = Date.now();
    $('.bar i', el).style.width = Math.min(100, ((now - r.start) / (r.end - r.start)) * 100).toFixed(2) + '%';
    const secs = (now - r.start) / 1000;
    setText($('[data-f="time"]', el), secs < 60 ? 'Just started' : `${recDur(secs)} recorded`);
    setText($('[data-f="size"]', el), r.size ? fmtSize(r.size) : 'Waiting for the first picture');
    setText($('[data-f="left"]', el), `${recDur((r.end - now) / 1000)} to go`);
  }

  // ----- planned -----
  function makePlan(r) {
    const el = h(`<article class="rc-plan"><div class="rc-when"><b>${clock(r.start)}</b><small>${clock(r.end)}</small></div><span class="rc-logo">${logo(r)}</span>
      <div class="rc-main"><h4 translate="no" title="${esc(r.title)}">${esc(r.title)}</h4><div class="rc-facts"><span translate="no">${esc(r.channelName)}</span><span>${recDur(recSecs(r))}</span><span data-in></span></div>
        <div class="rc-clash hidden"></div></div>
      <button class="btn small" data-a="unplan" title="Do not record this">Cancel</button></article>`);
    tint(el, r);
    return el;
  }
  function updatePlan(el, r, clashes) {
    const mins = Math.max(0, Math.round((r.start - Date.now()) / 60000));
    setText($('[data-in]', el), mins < 1 ? 'starts now' : mins < 60 ? `in ${mins} min` : mins < 24 * 60 ? `in ${Math.floor(mins / 60)} h${mins % 60 ? ` ${mins % 60} min` : ''}` : '');
    const c = clashes.get(r), box = $('.rc-clash', el), n = S.account.maxConnections;
    el.classList.toggle('clash', !!c); show(box, !!c);
    if (!c) return;
    const with_ = c.filter((x) => !recSecret(x)).map((x) => x.title);
    const key = with_.join('|') + n;
    if (box._k === key) return; box._k = key;
    box.innerHTML = `<div class="rc-clash-with" title="${esc(with_.join(', '))}"><span>Overlaps with</span>${with_.length ? `<b translate="no">${esc(with_[0])}</b>` : '<b>a recording from a locked category</b>'}${with_.length > 1 ? `<span>and ${with_.length - 1} more</span>` : ''}</div><span class="rc-clash-why">${n === 1 ? 'Your account plays one channel at a time, so one of them will probably fail.' : `Your account plays ${n} channels at a time, so one of them will probably fail.`}</span>`;
  }

  // ----- did not work -----
  function makeFail(f) {
    const c = S.byId.live.get(f.channelId), now = Date.now();
    const again = c && f.end > now ? 'again' : c && c.archive && f.end && f.end < now && now - f.start < (c.archiveDays || 1) * 864e5 ? 'arch' : '';
    const el = h(`<article class="rc-fail"><span class="rc-logo">${logo(f)}</span><div class="rc-main"><h4 translate="no">${esc(f.title || f.channelName)}</h4>
      <div class="rc-facts"><span translate="no">${esc(f.channelName)}</span><span>${dayName(f.start)}</span><span>${clock(f.start)}</span></div><p>${esc(recWhy(f))}</p></div>
      ${again ? `<button class="btn small" data-a="${again}">${again === 'again' ? 'Try again' : 'Record from the archive'}</button>` : ''}
      <button class="btn small ghost icon" data-a="dismiss" title="Remove this message">${I.x}</button></article>`);
    tint(el, f);
    return el;
  }

  // ----- finished -----
  function makeDone(r) {
    const el = h(`<article class="rc-item"><button class="rc-card" data-a="play"><span class="rc-art"><span class="rc-logo">${logo(r)}</span><b class="rc-title" translate="no">${esc(r.title)}</b>
        <span class="rc-len">${recDur(recSecs(r))}</span><span class="rc-play">${I.play}</span><span class="bar"><i></i></span></span></button>
      <div class="rc-under"><div class="rc-by"><b translate="no">${esc(r.channelName)}</b><span class="rc-facts"><span>${dayName(r.start, 'short')}</span><span>${clock(r.start)}</span><span>${fmtSize(r.size || 0)}</span></span><span class="rc-state"></span></div>
        <button class="btn small ghost icon rc-more" data-a="more" title="More">${I.dots}</button></div></article>`);
    $('.rc-card', el).title = r.title;
    tint(el, r);
    return el;
  }
  function updateDone(el, r) {
    const p = recSeen(r), part = p && !p.done && p.dur > 0 && p.pos > 5;
    const state = p && p.done ? 'Watched' : part ? `${recDur(p.dur - p.pos)} left` : r.cut ? '' : 'Not watched yet';
    setText($('.rc-state', el), r.cut && !p ? `Cut off: the channel stopped before ${clock(r.cut)}` : state);
    $('.rc-state', el).classList.toggle('warn', !!r.cut && !p);
    $('.rc-state', el).classList.toggle('fresh', !p && !r.cut);
    $('.rc-art .bar', el).classList.toggle('hidden', !part);
    if (part) $('.rc-art .bar i', el).style.width = Math.min(100, (p.pos / p.dur) * 100).toFixed(1) + '%';
    el.classList.toggle('seen', !!(p && p.done));
  }

  // When the button you were on goes away with its recording, the focus moves to the nearest thing that is left.
  function draw() {
    if (!root.isConnected && loaded) return;
    const was = root.contains(document.activeElement) && document.activeElement.closest('[data-s]');
    paint();
    if (!was || root.contains(document.activeElement)) return;
    const all = [...root.children], from = all.indexOf(was);
    for (const s of [...all.slice(from), ...all.slice(0, from).reverse()]) { const b = $$('button', s).find((x) => x.offsetParent !== null); if (b) return focusOn(b); }
  }
  function paint() {
    const { active, scheduled, done } = S.recs, failed = st.info.failed || [];
    const open = (list) => list.filter((r) => !recSecret(r));
    const lives = [...active].sort((a, b) => a.start - b.start), plan = open(scheduled), fin = open(done), bad = open(failed);
    const nothing = !lives.length && !scheduled.length && !done.length && !bad.length;

    // how much there is and how much room is left
    const size = done.reduce((n, r) => n + (r.size || 0), 0) + active.reduce((n, r) => n + (r.size || 0), 0);
    setText($('.rc-sum', root), !loaded || nothing ? '' : lives.length ? (lives.length === 1 ? 'One recording is running right now.' : `${lives.length} recordings are running right now.`)
      : plan.length ? `Next: ${dayName(plan[0].start).replace(/^T/, 't')} at ${clock(plan[0].start)}` : fin.length === 1 ? 'One recording, ready to watch.' : fin.length ? `${fin.length} recordings, ready to watch.` : '');
    show($('.rc-disk', root), loaded && !nothing && !!S.recs.dir);
    setText($('[data-used]', root), `${size ? fmtSize(size) : '0 MB'} used`);
    // an hour of TV in the size your own recordings have; without any there is nothing to go by
    const long = done.filter((r) => recSecs(r) > 60 && r.size), rate = long.length ? long.reduce((n, r) => n + r.size, 0) / long.reduce((n, r) => n + recSecs(r), 0) : 0;
    const hours = rate ? Math.floor(st.info.free / rate / 3600) : 0;
    setText($('[data-free]', root), !st.info.free ? '' : hours && hours < 5000 ? `${fmtSize(st.info.free)} free, about ${hours} hours` : `${fmtSize(st.info.free)} free on this disk`);
    $('.rc-disk', root).classList.toggle('low', st.info.free > 0 && st.info.free < 5e9);
    $('.rc-disk .bar i', root).style.width = st.info.free ? Math.max(size ? 1.5 : 0, (size / (size + st.info.free)) * 100).toFixed(1) + '%' : '0';
    const dir = $('[data-dir]', root); setText(dir, S.recs.dir || ''); dir.title = S.recs.dir || '';

    show(sec('live'), lives.length);
    $('.rc-lives', root).classList.toggle('many', lives.length > 1);
    keyed($('.rc-lives', root), lives, (r) => r.id, makeLive, updateLive);
    $$('.rc-live [data-a="watch"]', root).forEach((b, i) => b.classList.toggle('primary', i === 0)); // one primary button per screen

    show(sec('plan'), plan.length);
    const clashes = recClashes(), days = new Map();
    for (const r of plan) { const d = dayName(r.start); if (!days.has(d)) days.set(d, []); days.get(d).push(r); }
    keyed($('.rc-days', root), [...days], ([d]) => d, ([d]) => h(`<div class="rc-day"><h5>${esc(d)}</h5><div></div></div>`),
      (el, [, list]) => keyed(el.lastElementChild, list, (r) => r.id, makePlan, (e, r) => updatePlan(e, r, clashes)));

    show(sec('fail'), bad.length);
    show($('[data-a="dismiss-all"]', root), bad.length > 1);
    keyed($('.rc-fails', root), bad.slice(0, 12), (f) => f.id, makeFail);

    show(sec('done'), fin.length);
    setText($('.rc-count', root), String(fin.length));
    show($('.rc-tools', root), fin.length > 1);
    const sort = REC_SORT[pref('recordings.sort', 'new')] ? pref('recordings.sort', 'new') : 'new';
    $$('[data-sort]', root).forEach((b) => { b.classList.toggle('active', b.dataset.sort === sort); b.setAttribute('aria-pressed', b.dataset.sort === sort); });
    const q = norm(st.q), hits = fin.filter((r) => !q || norm(r.title + ' ' + r.channelName).includes(q)).sort(REC_SORT[sort]);
    st.more = hits.length > st.limit;
    keyed($('.rc-grid', root), hits.slice(0, st.limit), (r) => r.id, makeDone, updateDone);
    show($('.rc-none', root), !!q && !hits.length);

    // what stays behind the PIN or in a hidden category: say that it is there, not what it is
    const locked = [...scheduled, ...done].map(recSecret), nl = locked.filter((x) => x === 'locked').length, nh = locked.filter((x) => x === 'hidden').length;
    const sb = $('.rc-secret', root); show(sb, loaded && (nl || nh));
    if (nl || nh) {
      setText($('span', sb), nl ? (nl === 1 ? 'One recording is from a locked category.' : `${nl} recordings are from locked categories.`) : nh === 1 ? 'One recording is from a category you have hidden.' : `${nh} recordings are from categories you have hidden.`);
      setText($('button', sb), nl ? 'Unlock' : 'Choose categories'); $('button', sb).dataset.a = nl ? 'unlock' : 'cats';
    }
    show($('.rc-empty', root), loaded && nothing);
    light(lives.find((r) => !recSecret(r)) || plan[0] || hits[0]);
  }
  root._draw = draw;

  const byKey = (b, list) => { const el = b.closest('[data-key]'); return el && list.find((r) => String(r.id) === el.dataset.key); };
  async function del(r) {
    if (!(await askConfirm(`Delete “${r.title}”?`, 'It goes to the Recycle Bin, so you can still get it back there.', { ok: 'Delete', danger: true }))) return;
    try { await orbyt.x('mylist.recDelete', r.id); } catch (e) { return toast(e.message, true); }
    delete S.user.progress['rec:' + r.id];
    await loadRecs(); await recInfo(); draw(); toast('Moved to the Recycle Bin.');
  }
  function doneMenu(el, e, r) {
    const p = recSeen(r), part = p && !p.done && p.pos > 5;
    menuFor(el, e, [
      { label: part ? 'Resume' : 'Play', icon: I.play, run: () => run(orbyt.playRecording(r.id)) },
      p && { label: 'Play from the start', icon: I.startOver, run: async () => { await orbyt.clearProgress('rec:' + r.id).catch(() => {}); delete S.user.progress['rec:' + r.id]; run(orbyt.playRecording(r.id)); } },
      { sep: true },
      { label: 'Show in folder', icon: I.folder, run: () => run(orbyt.x('mylist.recShow', r.id)) },
      { label: 'Delete', icon: I.trash, danger: true, run: () => del(r) },
    ]);
  }
  root.addEventListener('contextmenu', (e) => {
    const el = e.target.closest('.rc-item'); if (!el) return;
    e.preventDefault(); const r = byKey(el, S.recs.done); if (r) doneMenu($('.rc-card', el), e, r);
  });
  root.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.sort) { setPref('recordings.sort', b.dataset.sort); st.limit = 60; draw(); return; }
    const a = b.dataset.a; if (!a) return;
    if (a === 'folder') return run(orbyt.openRecordings());
    if (a === 'guide') return go('guide');
    if (a === 'livetv') return go('live');
    if (a === 'unlock') { if (await unlock()) go('recordings'); return; }
    if (a === 'cats') return openCatManager('live');
    if (a === 'watch') { const r = byKey(b, S.recs.active); if (r) run(orbyt.watchRecording(r.id)); }
    if (a === 'stop') { const r = byKey(b, S.recs.active); if (r && !b._busy) { b._busy = true; await run(orbyt.stopRecording(r.id)); toast('Recording stopped. What was recorded is kept.'); } }
    if (a === 'unplan') { const r = byKey(b, S.recs.scheduled); if (r && !b._busy) { b._busy = true; await run(orbyt.scheduleRecording(r)); await loadRecs(); draw(); toast('Recording cancelled.'); } }
    if (a === 'play') { const r = byKey(b, S.recs.done); if (r) run(orbyt.playRecording(r.id)); }
    if (a === 'more') { const r = byKey(b, S.recs.done); if (r) doneMenu(b, e, r); }
    if (a === 'dismiss-all') { for (const f of [...st.info.failed]) if (!recSecret(f)) await orbyt.x('mylist.recDismiss', f.id).catch(() => {}); await recInfo(); draw(); }
    if (a === 'dismiss' || a === 'again' || a === 'arch') {
      const f = byKey(b, st.info.failed), c = f && S.byId.live.get(f.channelId); if (!f) return;
      if (a === 'again' && c && !recOn(c.id)) { if (f.start > Date.now()) await toggleSchedule(c, f); else await recordNow(c); }
      if (a === 'arch' && c) await recordArchive(c, f);
      await orbyt.x('mylist.recDismiss', f.id).catch(() => {}); await recInfo(); draw();
    }
  });
  input.addEventListener('input', debounce(() => { st.q = input.value; st.limit = 60; draw(); }, 90));
  input.addEventListener('keydown', (e) => { if (e.key === 'Escape' && input.value) { e.stopPropagation(); input.value = ''; st.q = ''; draw(); } });
  const io = new IntersectionObserver((en) => { if (en[0].isIntersecting && st.more) { st.limit += 60; draw(); } }, { root, rootMargin: '900px 0px' });
  io.observe($('.sentinel', root));

  draw(); // what is known already, so the screen is never blank
  Promise.all([loadRecs(), recInfo()]).then(() => { loaded = true; if (root.isConnected) draw(); });
  // While something records its size and time move along; otherwise only the clock-bound words change.
  let n = 0, busy = false;
  const tick = setInterval(async () => {
    if (!root.isConnected || document.hidden || busy || (!S.recs.active.length && ++n % 10)) return;
    busy = true;
    if (S.recs.active.length) await loadRecs();
    busy = false;
    if (root.isConnected) draw();
  }, 3000);
  onPlayer(() => draw());
  onLeave(() => { clearInterval(tick); io.disconnect(); });
  return root;
}
