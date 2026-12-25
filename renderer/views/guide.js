'use strict';
// ---------- TV GUIDE ----------
// A timeline of what is on. Channels run down the left, time runs along the top and programmes are blocks.
// Above it sits a panel with the programme in focus and the place for the live picture.
//
// Only the rows near the window and the stretch of time near the window exist in the page, and guide data is
// asked for just those (guideFor), so a list of thousands of channels scrolls like a short one.
//
// Other files rely on these, so keep them: Guide(), progModal(c, p, chans), the globals guideTimer and G.cat,
// the button [data-g="rem"] with its <span>, and .g-row[data-id] .g-prog[data-s] with the classes rem and recs.

let guideTimer = null; // go() in core/nav.js stops it when you leave the screen
// G.cat: the channels the guide shows ('all', 'fav', 'list:<id>' or a category id). G.ppm: pixels per minute.
const G = { cat: 'all', ppm: 5.4, acct: null, keep: null, extent: null, live: null };
const G_DAY = 864e5, G_HOUR = 3600e3, G_MIN = 60000;
// Icons this screen needs that core/util.js does not have (see "needs from core" in the hand-over).
const G_ICON = {
  down: '<svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>',
  up: '<svg viewBox="0 0 24 24"><path d="m6 15 6-6 6 6"/></svg>',
};

// clock() from core/util.js builds a formatter on every call; a grid full of times wants one that is made once.
let guideFmt = null;
const guideClock = (t) => (guideFmt || (guideFmt = new Intl.DateTimeFormat(ORBYT_LOCALE, { hour: '2-digit', minute: '2-digit' }))).format(t);
const guideMidnight = (t, add = 0) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + add).getTime(); };
// "Today", "Tomorrow" and "Yesterday" are words the language layer translates; a date is already in your language.
function guideDay(t, short) {
  const diff = Math.round((guideMidnight(t) - guideMidnight(Date.now())) / G_DAY);
  if (diff >= -1 && diff <= 1) return { word: ['Yesterday', 'Today', 'Tomorrow'][diff + 1] };
  return { date: new Date(t).toLocaleDateString(ORBYT_LOCALE, short ? { weekday: 'short', day: 'numeric' } : { weekday: 'long', day: 'numeric', month: 'long' }) };
}
// How long something takes or how far away it is, the way minsLeft() in core/util.js writes it: "45 min", "2 h", "1 h 30 min".
function guideSpan(ms) {
  const m = Math.max(1, Math.round(ms / G_MIN)), hours = Math.floor(m / 60);
  return hours ? (m % 60 ? `${hours} h ${m % 60} min` : `${hours} h`) : `${m} min`;
}
// A name from your provider inside a tooltip. The language layer also translates the tooltips it knows, and a channel called
// "Movies" or a programme called "Today" must stay what it is: a zero-width space makes it a text no dictionary has.
const guideTip = (s) => (s ? esc(s) + '\u200b' : '');
const guideDayHtml = (t, short) => { const d = guideDay(t, short); return d.word ? `<span>${d.word}</span>` : `<span translate="no">${esc(d.date)}</span>`; };
// A list of your own hands out copies of its channels (with their number in that list). Actions want the channel itself.
const guideBase = (c) => S.byId.live.get(c.id) || c;
// Can this programme still be played from the archive? What providers say per programme cannot be trusted,
// so the channel's archive length decides.
const guideCatchUp = (c, p, now = Date.now()) => !!(c && p && c.archive && p.end <= now && p.start >= now - Math.max(1, +c.archiveDays || 1) * G_DAY);
// A short name for the signed-in account that says nothing about it: keeps a remembered choice with its account.
function guideAcct() {
  const a = S.account || {};
  let n = 7;
  for (const ch of `${a.type}|${a.server}|${a.username}|${a.name}`) n = (n * 31 + ch.codePointAt(0)) >>> 0;
  return n.toString(36);
}

// What you can do with a programme (p is null where the guide has nothing). The first one is the main action.
function guideActs(c, p, now = Date.now()) {
  const rec = recOn(c.id);
  const record = { a: 'rec', label: rec ? 'Stop recording' : 'Record', icon: rec ? I.stop : I.rec, on: rec ? 'rec' : '' };
  if (!p) return [{ a: 'watch', label: 'Watch', icon: I.play }, record];
  if (p.end <= now) {
    const out = guideCatchUp(c, p, now) ? [{ a: 'cu', label: 'Play from the archive', icon: I.rewind }, { a: 'arch', label: 'Record', icon: I.rec, tip: 'Record from the archive' }] : [];
    out.push({ a: 'watch', label: 'Watch channel now', icon: I.play });
    return out;
  }
  if (p.start <= now) return [{ a: 'watch', label: 'Watch', icon: I.play }, c.archive ? { a: 'over', label: 'Start over', icon: I.startOver } : null, record].filter(Boolean);
  const rem = hasReminder(c.id, p.start), plan = recScheduled(c.id, p.start);
  return [
    { a: 'rem', label: rem ? 'Reminder set' : 'Remind me', icon: rem ? I.check : I.bell, on: rem ? 'rem' : '', tip: rem ? 'Remove reminder' : '' },
    { a: 'plan', label: plan ? 'Recording planned' : 'Record', icon: I.rec, on: plan ? 'plan' : '', tip: plan ? 'Cancel recording' : '' },
    { a: 'watch', label: 'Watch channel now', icon: I.play },
  ];
}
// tips: the buttons may shrink to their icon (the panel in a narrow window), so each one names itself on hover too
const guideActHtml = (acts, tips) => acts.map((x, i) => `<button class="btn${i === 0 && !x.on ? ' primary' : ''}${x.on === 'rec' ? ' rec-on' : x.on ? ' g-set ' + x.on : ''}" data-a="${x.a}"${x.tip || (tips && i) ? ` title="${x.tip || x.label}"` : ''}${x.on ? ' aria-pressed="true"' : ''}>${x.icon}<span>${x.label}</span></button>`).join('');
// Runs one of those actions. list is the list the channel was picked from, so the player zaps through the same one.
async function guideDo(a, c, p, list) {
  c = guideBase(c);
  const where = () => {
    const l = list && list.length ? list : S.lists.live.filter((x) => x.cat === c.cat);
    const i = l.findIndex((x) => x.id === c.id);
    return i >= 0 ? [l, i] : [[c], 0];
  };
  if (a === 'watch') playChannel(...where());
  else if (a === 'tune') tune(...where());
  else if (a === 'over' || a === 'cu') playCatchup(c, p);
  else if (a === 'arch') await recordArchive(c, p);
  else if (a === 'rec') await recordNow(c);
  else if (a === 'plan') await toggleSchedule(c, p);
  else if (a === 'rem') await toggleReminder(c, p);
  else if (a === 'info') progModal(c, p, list);
}
// Recordings start and stop outside this screen too; the guide that is open (if any) redraws its marks.
orbyt.on('rec:change', async () => {
  const g = G.live;
  if (!g) return;
  await loadRecs();
  if (G.live === g) g.changed();
});

function Guide() {
  const again = G.keep && performance.now() - G.keep.at < 60 ? G.keep : null; // go(S.view) redraws this screen in place (it leaves and comes back in one go): stay where you were
  G.keep = null;
  const acct = guideAcct();
  if (G.acct !== acct) {
    G.acct = acct; G.extent = null;
    const saved = String(pref('guide.filter', ''));
    G.cat = saved.startsWith(acct + ':') ? saved.slice(acct.length + 1) : 'all';
  }
  { const v = String(G.cat); if (v.startsWith('list:') ? !listOf(v) : v !== 'all' && v !== 'fav' && !S.catCount.live[v]) G.cat = 'all'; }
  setRoom('calm');

  // ----- time: from the first day catch-up reaches back to, up to as far as the guide is known to go -----
  let today = guideMidnight(Date.now());
  let back = 0;
  for (const c of S.lists.live) if (c.archive) { const d = Math.min(7, Math.max(1, Math.ceil(+c.archiveDays || 1))); if (d > back) back = d; }
  const T0 = guideMidnight(today, -back);
  const CAP = guideMidnight(today, 8); // a week ahead at most
  if (G.extent && G.extent.end < Date.now() + 12 * G_HOUR) G.extent = null; // what was learned earlier is too old to say anything
  // The timeline runs to the end of the last day the guide knows about. A guide that stops shortly after midnight does not get
  // a whole empty day for it: the timeline then simply runs a little past midnight.
  const endOf = (e) => Math.min(CAP, Math.max(guideMidnight(e - 6 * G_HOUR, 1), Math.ceil(e / (30 * G_MIN)) * 30 * G_MIN));
  let T1 = Math.max(guideMidnight(today, 2), G.extent ? endOf(G.extent.end) : 0);
  let maxEnd = G.extent ? G.extent.end : 0;

  const root = h(`<div class="view guide">
    <section class="g-top"><div class="g-info"></div><div class="g-stage"><button class="g-art" data-a="tune" aria-label="Watch"></button></div></section>
    <div class="g-bar">
      <button class="btn small g-now" data-g="now"><i class="g-dot"></i><span>Now</span></button>
      <button class="btn small" data-g="tonight" title="Tonight from 20:00">${I.moon}<span>Tonight</span></button>
      <div class="g-days" role="group" aria-label="Day"></div>
      <div class="grow"></div>
      <button class="btn small g-filter" data-g="filter" aria-haspopup="menu" title="Choose which channels you see">${I.sliders}<span class="t"></span>${G_ICON.down}</button>
      <div class="search-field g-find">${I.search}<input class="g-q" placeholder="Find a programme…" spellcheck="false" aria-label="Find a programme">
        <div class="g-found"><span class="n" aria-live="polite"></span><button data-f="prev" title="Previous match">${G_ICON.up}</button><button data-f="next" title="Next match">${G_ICON.down}</button><button data-f="clear" title="Clear">${I.x}</button></div></div>
      <button class="btn small g-rem${S.reminders.length ? ' has' : ''}" data-g="rem" title="Reminders">${I.bell}<span>Reminders${S.reminders.length ? ' · ' + S.reminders.length : ''}</span></button>
    </div>
    <div class="g-scroll"><div class="g-canvas">
      <div class="g-ruler"><div class="g-corner"></div><div class="g-ticks" translate="no"></div><div class="g-flag" translate="no"></div></div>
      <div class="g-rows"></div>
    </div></div>
    <div class="g-empty hidden"></div>
  </div>`);
  const topEl = $('.g-top', root), info = $('.g-info', root), stageEl = $('.g-stage', root), art = $('.g-art', root);
  const sc = $('.g-scroll', root), canvas = $('.g-canvas', root), rowsEl = $('.g-rows', root), ticksEl = $('.g-ticks', root);
  const corner = $('.g-corner', root), flag = $('.g-flag', root), daysEl = $('.g-days', root), emptyEl = $('.g-empty', root);
  const qIn = $('.g-q', root), findEl = $('.g-find', root), foundEl = $('.g-found .n', root), nowBtn = $('[data-g="now"]', root);
  Stage.mount(stageEl);

  // ----- sizes: decided here, read by the style sheet as --ch-w, --row-h and --ruler-h -----
  const M = { chW: 212, rowH: 64, rulerH: 34, ppm: G.ppm, vw: 0, vh: 0 };
  const GAP = 3, HALF = 30 * G_MIN, NOW_AT = 0.2;
  const x = (t) => ((t - T0) / G_MIN) * M.ppm;
  const tAt = (px) => T0 + (px / M.ppm) * G_MIN;
  const lanesW = () => Math.max(120, M.vw - M.chW), lanesH = () => Math.max(M.rowH, M.vh - M.rulerH);
  function measure() {
    const vw = sc.clientWidth, vh = sc.clientHeight;
    if (!vw || !vh) return null;
    const chW = vw < 860 ? 168 : 212, rowH = vh < 330 ? 56 : 64, ppm = vw - chW < 620 ? 4.3 : 5.4;
    const changed = chW !== M.chW || rowH !== M.rowH || ppm !== M.ppm;
    Object.assign(M, { chW, rowH, ppm, vw, vh });
    G.ppm = ppm;
    qIn.placeholder = T(root.clientWidth < 860 ? 'Programme…' : 'Find a programme…'); // the short one fits the narrow field
    root.style.setProperty('--ch-w', chW + 'px'); root.style.setProperty('--row-h', rowH + 'px'); root.style.setProperty('--ruler-h', M.rulerH + 'px');
    return changed;
  }
  function sizeCanvas() {
    canvas.style.width = Math.ceil(M.chW + x(T1)) + 'px';
    canvas.style.height = (M.rulerH + chans.length * M.rowH + 14) + 'px';
  }
  const calm = () => document.documentElement.dataset.lite === '1' || matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ----- the channels in the filter -----
  let chans = [];
  function pickChans() {
    const v = String(G.cat);
    chans = v.startsWith('list:') ? listChans(listOf(v)) : v === 'fav' ? chansOf(S.user.favorites.live) : v === 'all' ? S.lists.live : S.lists.live.filter((c) => String(c.cat) === v);
    const name = v === 'all' ? 'All channels' : v === 'fav' ? 'Favorites' : v.startsWith('list:') ? (listOf(v) || {}).name : (S.cats.live.find((c) => String(c.id) === v) || {}).name;
    const t = $('.g-filter .t', root);
    t.textContent = name || 'All channels';
    if (v === 'all' || v === 'fav') t.removeAttribute('translate'); else t.setAttribute('translate', 'no');
    t.title = v === 'all' || v === 'fav' || !name ? '' : name + '\u200b';
  }
  const inList = () => (String(G.cat).startsWith('list:') ? listOf(G.cat) : null);

  // ----- what is known about the guide: per channel its programmes, and the stretches of time that were asked for -----
  const store = new Map(); // id -> { list: [programme], segs: [[from, to]], due, misses, err }
  function keep(id, f, t, progs) {
    let e = store.get(id);
    if (e) store.delete(id); else e = { list: [], segs: [], due: 0, misses: 0, err: false };
    store.set(id, e); // the one used last sits at the end
    const fresh = (progs || []).filter((p) => p && p.end > p.start);
    // A provider that is away for a moment also answers "nothing": that never wipes what is already on the screen, and it is
    // asked again soon (after 3 minutes, then 6, 12 ... up to the usual half hour).
    if (fresh.length) {
      const list = e.list.filter((p) => p.end <= f || p.start >= t).concat(fresh).sort((a, b) => a.start - b.start);
      e.list = list.filter((p, i) => !i || p.start !== list[i - 1].start);
      e.misses = 0; e.due = Date.now() + STALE;
    } else e.due = Date.now() + Math.min(STALE, EMPTY * 2 ** e.misses++);
    const segs = [...e.segs, [f, t]].sort((a, b) => a[0] - b[0]), out = [];
    for (const s of segs) { const last = out[out.length - 1]; if (last && s[0] <= last[1]) last[1] = Math.max(last[1], s[1]); else out.push([s[0], s[1]]); }
    e.segs = out;
    while (store.size > 900) store.delete(store.keys().next().value);
    return e;
  }
  const covered = (e, f, t) => !!e && e.segs.some((s) => s[0] <= f && s[1] >= t);

  // ----- the stretch of time that is drawn (a few screens wide) and the stretch you can see -----
  let winF = 0, winT = 0, visF = 0, visT = 0;
  let curT = Date.now(); // the moment the keyboard is "at": moving up and down stays in this column of time
  // A row as a list of things from left to right: programmes, holes in the guide, and stretches that are still loading.
  function laneItems(e) {
    if (!e) return [{ k: 'wait', s: winF, e: winT }];
    const items = [];
    let cur = winF, lastEnd = 0;
    for (const [sf, st] of e.segs) {
      if (st <= winF || sf >= winT) continue;
      const a = Math.max(sf, winF), b = Math.min(st, winT);
      const progs = [];
      for (const p of e.list) { if (p.start >= b) break; if (p.end > a) progs.push(p); }
      const known = progs.length ? Math.min(a, Math.max(cur, progs[0].start)) : a; // a programme can start before the stretch it came with
      if (known > cur) { items.push({ k: 'wait', s: cur, e: known }); cur = known; }
      for (const p of progs) {
        const s = Math.max(p.start, lastEnd, winF - 12 * G_HOUR);
        if (p.end - s < G_MIN) continue; // swallowed by the one before it
        if (s > cur + 2 * G_MIN) items.push({ k: 'none', s: cur, e: s });
        items.push({ k: 'p', s, e: p.end, p });
        lastEnd = p.end; cur = Math.max(cur, p.end);
      }
      if (b > cur + 2 * G_MIN) { items.push({ k: 'none', s: cur, e: b }); cur = b; } else cur = Math.max(cur, b);
    }
    if (winT > cur + G_MIN) items.push({ k: 'wait', s: cur, e: winT });
    return items;
  }
  const ikey = (it) => (it.k === 'p' ? String(it.p.start) : it.k[0] + it.s);
  const laneOf = (row) => row.children[1];
  const itemOf = (row, cell) => row._items[Array.prototype.indexOf.call(laneOf(row).children, cell)] || null;
  const cellOf = (row, it) => (it ? laneOf(row).children[row._items.indexOf(it)] || null : null);
  function itemAt(row, t) {
    const items = row._items;
    if (!items || !items.length || t < items[0].s) return null;
    for (const it of items) if (t < it.e) return it;
    return null; // that moment is not drawn right now
  }
  // The block to start from in a row: where the keyboard was if you can see that moment, else the first one you can see.
  const itemSeen = (row) => itemAt(row, curT >= visF && curT < visT ? curT : Math.min(visF + 12 * G_MIN, visT - G_MIN));
  const clampT = (t, it) => Math.max(it.s, Math.min(t, it.e - 1));

  // ----- finding a programme by name -----
  const find = { q: '', hits: [], at: -1, seq: 0, busy: false };
  const titleHit = (p) => (p._n || (p._n = norm(p.title))).includes(find.q);

  // ----- drawing a row -----
  const rows = new Map(), rowById = new Map(); // index -> row, channel id -> row
  let fast = false, arriving = false, firstRow = 0, viewTop = 0;
  const WAIT = [60, 30, 90, 45, 60, 120, 30]; // minutes: loading shapes that look like a schedule
  function waitHtml(it, i) {
    const l = x(it.s), w = Math.max(4, x(it.e) - l - GAP);
    const a = Math.max(it.s, visF - HALF), b = Math.min(it.e, visT + HALF), cycle = 435 * G_MIN, off = (i % 5) * 45 * G_MIN;
    let t = Math.floor((a - off) / cycle) * cycle + off, k = 0, blocks = '';
    while (t < b) {
      const d = WAIT[k++ % WAIT.length] * G_MIN, s = Math.max(t, it.s), e2 = Math.min(t + d, it.e);
      if (e2 > a && e2 - s > 2 * G_MIN) blocks += `<i class="skel" style="left:${(x(s) - l).toFixed(1)}px;width:${Math.max(4, x(e2) - x(s) - GAP).toFixed(1)}px"></i>`;
      t += d;
    }
    return `<button class="g-prog wait" data-s="w${it.s}" tabindex="-1" aria-busy="true" aria-label="Loading the guide" style="left:${l.toFixed(1)}px;width:${w.toFixed(1)}px">${blocks}</button>`;
  }
  function cellHtml(c, it, now, i, selKey) {
    if (it.k === 'wait') return waitHtml(it, i);
    const l = x(it.s), w = Math.max(4, x(it.e) - l - GAP), pos = `left:${l.toFixed(1)}px;width:${w.toFixed(1)}px;--tw:${Math.max(0, w - 22).toFixed(0)}px`;
    if (it.k === 'none') {
      const key = 'n' + it.s;
      return `<button class="g-prog none${w < 40 ? ' sliver' : ''}${selKey === key ? ' cur' : ''}" data-s="${key}" tabindex="-1" style="${pos}"${w < 150 ? ' title="No guide information"' : ''}>${w < 150 ? '' : '<span class="g-lab"><b>No guide information</b></span>'}</button>`;
    }
    const p = it.p, live = p.start <= now && p.end > now, past = p.end <= now;
    let cls = live ? ' now' : past ? ' past' : '', marks = '';
    if (past && guideCatchUp(c, p, now)) { cls += ' cu'; marks = '<i class="g-m cu"></i>'; }
    if (live) marks = '<i class="g-m rec"></i>';
    if (!past && !live) {
      if (hasReminder(c.id, p.start)) cls += ' rem';
      if (recScheduled(c.id, p.start)) cls += ' recs';
      marks = '<i class="g-m rem"></i><i class="g-m rec"></i>';
    }
    if (w < 40) cls += ' sliver'; else if (w < 92) cls += ' tight';
    if (find.q && titleHit(p)) cls += ' hit';
    if (selKey === String(p.start)) cls += ' cur';
    const times = p._t || (p._t = `${guideClock(p.start)} – ${guideClock(p.end)}`);
    const when = w - 22 - (cls.includes(' cu') || cls.includes(' rem') || cls.includes(' recs') ? 19 : 0) < times.length * 5.8 ? guideClock(p.start) : times; // too narrow for both times: the start says enough, never half a time
    const name = p.title ? `<b translate="no">${esc(p.title)}</b>` : '<b>No title</b>';
    return `<button class="g-prog${cls}" data-s="${p.start}" tabindex="-1" style="${pos}" title="${p.title ? esc(p.title) + ' · ' : ''}${times}">${live ? `<i class="g-el" style="width:${Math.max(0, x(now) - l).toFixed(1)}px"></i>` : ''}${w < 40 ? '' : `<span class="g-lab">${name}<small>${when}${marks}</small></span>`}</button>`;
  }
  function paintLane(el, fresh) {
    const c = el._c, lane = laneOf(el), now = Date.now();
    const items = laneItems(store.get(c.id));
    const ae = document.activeElement, had = ae && ae.parentNode === lane ? { t: clampT(curT, itemOf(el, ae) || { s: curT, e: curT + 1 }), tv: ae.classList.contains('tv-focus') } : null;
    const selKey = sel && sel.id === c.id ? sel.key : null;
    let html = '', edge = Infinity;
    for (const it of items) {
      html += cellHtml(c, it, now, el._i, selKey);
      if (it.k === 'p') { const p = it.p; if (p.start > now) edge = Math.min(edge, p.start); else if (p.end > now) edge = Math.min(edge, p.end); }
    }
    el._items = items; el._edge = edge; el._vis = visF;
    el._wait = items.some((it) => it.k === 'wait');
    lane.innerHTML = html;
    lane.classList.toggle('fresh', !!fresh);
    el._fill = lane.querySelector('.g-el');
    if (!moving) {
      if (tight.length > 300) { const live = tight.filter((q) => q.isConnected); tight.length = 0; tight.push(...live); } // forget blocks that are gone
      tighten(el);
    }
    if (had) { const to = cellOf(el, itemAt(el, had.t)); if (to) { focusEl(to, null, had.tv); } }
    if (sel && sel.id === c.id) { const it = itemAt(el, sel.t); if (it) setSel(el, it, sel.t); }
  }
  function makeRow(i) {
    const c = chans[i];
    const el = h(`<div class="g-row${tuned(c) ? ' playing' : ''}${recOn(c.id) ? ' recording' : ''}" data-id="${esc(c.id)}" style="top:${i * M.rowH}px"><button class="g-ch${find.q && keyOf(c).includes(find.q) ? ' hit' : ''}" tabindex="-1" title="${guideTip(c.name + (c.num ? ' · ' + c.num : ''))}"><span class="g-logo">${fast ? `<span class="initials">${initials(c.name)}</span>` : logoHtml(c.logo, c.name)}</span><span class="g-name" translate="no">${esc(c.name)}</span>${c.num ? `<span class="g-num" translate="no">${esc(c.num)}</span>` : ''}</button><div class="g-lane"></div><i class="g-nl"></i></div>`);
    el._i = i; el._c = c; el._lite = fast; el._tint = false;
    el.style.setProperty('--c', css3(tintNow(c.logo, c.name)));
    if (arriving) el.style.setProperty('--n', Math.max(0, Math.min(9, i - firstRow)));
    rows.set(i, el); rowById.set(c.id, el);
    paintLane(el);
    return el;
  }
  function syncRows(top = sc.scrollTop) {
    const n = chans.length;
    if (!n) return;
    viewTop = top;
    const first = Math.max(0, Math.floor(top / M.rowH) - 3), last = Math.min(n - 1, Math.floor((top + lanesH()) / M.rowH) + 3);
    for (const [i, el] of rows) if ((i < first || i > last) && !el.contains(document.activeElement)) { rows.delete(i); if (rowById.get(el._c.id) === el) rowById.delete(el._c.id); el.remove(); }
    let frag = null;
    for (let i = first; i <= last; i++) if (!rows.has(i)) (frag || (frag = document.createDocumentFragment())).appendChild(makeRow(i));
    if (frag) rowsEl.appendChild(frag);
  }
  function dropRows() { for (const el of rows.values()) el.remove(); rows.clear(); rowById.clear(); tabA = tabB = null; }
  function paintRuler() {
    let html = '';
    for (let t = T0 + Math.ceil((winF - T0) / HALF) * HALF; t <= winT; t += HALF) {
      const d = new Date(t), hour = d.getMinutes() === 0, day = hour && d.getHours() === 0;
      html += `<span class="g-tick${hour ? ' h' : ''}${day ? ' d' : ''}" style="left:${x(t).toFixed(1)}px">${day ? esc(d.toLocaleDateString(ORBYT_LOCALE, { weekday: 'short', day: 'numeric' })) + ' · ' : ''}${guideClock(t)}</span>`;
    }
    ticksEl.innerHTML = html;
    flagAt = null;
  }
  // The flag with the time of now sits on the ruler: a mark it covers keeps its line and drops its text.
  let flagAt = null;
  function underFlag(nx) {
    if (flagAt != null && Math.abs(flagAt - nx) < 1.5) return;
    flagAt = nx;
    for (const el of ticksEl.children) {
      const l = parseFloat(el.style.left) + 9, r = l + el.textContent.length * 6.6;
      el.classList.toggle('u', r > nx - 28 && l < nx + 28);
    }
  }
  // Draws the stretch of time around what you see; again only when you get near its edge.
  function syncWindow(force, vl = sc.scrollLeft) {
    const span = lanesW() / M.ppm * G_MIN;
    visF = tAt(vl); visT = visF + span;
    const slack = span * 0.3;
    if (!force && (visF - winF >= slack || winF <= T0) && (winT - visT >= slack || winT >= T1)) return false;
    winF = Math.max(T0, visF - span * 1.2); winT = Math.min(T1, visT + span * 1.2);
    paintRuler(); underFlag(x(Date.now()));
    for (const el of rows.values()) paintLane(el);
    ensureTab();
    return true;
  }
  function placeNow(now = Date.now()) {
    canvas.style.setProperty('--now-x', x(now).toFixed(1) + 'px');
    const t = guideClock(now);
    if (flag.textContent !== t) flag.textContent = t;
    underFlag(x(now));
  }

  // ----- the header follows where you are -----
  let dayOn = null, cornerDay = '';
  const refT = () => visF + (visT - visF) * 0.3; // the day you are "on" is the one a third into what you see
  function drawDays() {
    let html = '';
    for (let d = T0; d + 6 * G_HOUR < T1; d = guideMidnight(d, 1)) { const w = guideDay(d, true); html += `<button class="g-day" data-d="${d}"${w.word ? '' : ' translate="no"'}>${esc(w.word || w.date)}</button>`; }
    daysEl.innerHTML = html;
    dayOn = null; cornerDay = '';
  }
  function fadeDays() {
    const l = daysEl.scrollLeft, more = daysEl.scrollWidth - daysEl.clientWidth;
    daysEl.classList.toggle('more-l', l > 2);
    daysEl.classList.toggle('more-r', l < more - 2);
  }
  daysEl.addEventListener('scroll', fadeDays, { passive: true });
  function centerDay(jump) {
    const on = $('.g-day.on', daysEl);
    if (on) daysEl.scrollTo({ left: on.offsetLeft - (daysEl.clientWidth - on.offsetWidth) / 2, behavior: jump || calm() ? 'auto' : 'smooth' });
    fadeDays();
  }
  const roDays = new ResizeObserver(() => { if (root.isConnected) centerDay(true); }); // the strip gets narrower when the find field opens
  roDays.observe(daysEl);
  function syncHead(jump) {
    const d = guideMidnight(refT());
    if (d !== dayOn) {
      dayOn = d;
      let on = null;
      const chip = Math.min(d, daysEl.lastElementChild ? +daysEl.lastElementChild.dataset.d : d); // past the last day on offer, that day stays lit
      for (const b of daysEl.children) { const a = +b.dataset.d === chip; b.classList.toggle('on', a); if (a) { on = b; b.setAttribute('aria-current', 'date'); } else b.removeAttribute('aria-current'); }
      centerDay(jump);
      const label = new Date(d).toLocaleDateString(ORBYT_LOCALE, { weekday: 'short', day: 'numeric', month: 'short' });
      if (label !== cornerDay) { cornerDay = label; corner.innerHTML = `<span translate="no">${esc(label)}</span>`; }
    }
    const now = Date.now();
    nowBtn.classList.toggle('away', now < visF || now > visT);
  }

  // ----- the panel: the programme in focus, and the picture -----
  let sel = null; // { id, i, c, k, p, s, e, key, t, state }
  let ambT = 0;
  const tuned = (c) => !!(S.playing && S.playing.mode === 'live' && S.playing.key === 'live:' + c.id);
  const sameProg = (a, b) => a === b || (!!a && !!b && a.start === b.start && a.end === b.end && a.title === b.title && a.desc === b.desc);
  function setSel(row, it, t) {
    if (!row || !it) return;
    const c = row._c, key = ikey(it), old = sel;
    const same = !!old && old.id === c.id && old.key === key;
    sel = { id: c.id, i: row._i, c, k: it.k, p: it.p || null, s: it.s, e: it.e, key, t: clampT(t != null ? t : same ? old.t : curT, it), state: same ? old.state : '' };
    if (!same) {
      for (const el of rowsEl.querySelectorAll('.g-prog.cur')) el.classList.remove('cur');
      const cell = cellOf(row, it);
      if (cell) cell.classList.add('cur');
    }
    if (same && sameProg(old.p, sel.p) && old.c === c) return;
    drawPanel();
    if (!old || old.id !== c.id) light(c);
    ensureTab();
  }
  function light(c) {
    topEl.style.setProperty('--c', css3(tintNow(c.logo, c.name)));
    art.innerHTML = `<span class="g-art-logo">${logoHtml(c.logo, c.name)}</span><span class="g-go">${I.play}</span>`;
    clearTimeout(ambT);
    ambT = setTimeout(() => { // the room takes the colour once you rest on a channel, not while you run past it
      if (!root.isConnected || !sel || sel.id !== c.id) return;
      tintOf(c.logo, c.name).then((t) => {
        if (!root.isConnected || !sel || sel.id !== c.id) return;
        topEl.style.setProperty('--c', css3(t));
        if (!pageOpen()) ambientFrom(t);
      });
    }, 260);
  }
  function stateOf(s, now) { return s.k === 'wait' ? 'wait' : !s.p ? 'none' : s.p.end <= now ? 'past' : s.p.start <= now ? 'now' : 'next'; }
  function drawPanel() {
    const ae = document.activeElement, had = ae && info.contains(ae) ? ae.dataset.a : null;
    info.innerHTML = panelHtml();
    if (had) { const b = $(`[data-a="${had}"]`, info) || $('.btn', info); if (b) b.focus({ preventScroll: true }); }
  }
  function panelHtml() {
    if (!sel) return '';
    const c = sel.c, b = guideBase(c), p = sel.p, now = Date.now(), state = stateOf(sel, now);
    sel.state = state;
    const eye = (when) => `<div class="g-eye"><span class="g-eye-logo">${logoHtml(c.logo, c.name)}</span><span class="t" translate="no">${esc(c.name)}</span>${c.num ? `<i>·</i><span class="n" translate="no">${esc(c.num)}</span>` : ''}${when ? `<i>·</i>${when}` : ''}</div>`;
    const watch = tuned(c) && Stage.docked ? `<button class="btn primary" data-a="watch">${I.expand}<span>Full screen</span></button>` : '';
    const acts = (list) => (watch && list[0].a === 'watch' ? watch + guideActHtml(list.slice(1), true).replace(' primary', '') : guideActHtml(list, true));
    if (state === 'wait') {
      return `${eye('')}<h1 class="g-title"><span class="skel">Loading the guide</span></h1><div class="g-meta"><span class="skel">00:00 – 00:00 · 00 min</span></div><p class="g-desc"><span class="skel"></span></p>
        <div class="g-acts">${acts([{ a: 'watch', label: 'Watch', icon: I.play }])}</div>`;
    }
    if (state === 'none') {
      const e = store.get(c.id);
      return `${eye('<span class="w">No guide information</span>')}<h1 class="g-title" translate="no" title="${guideTip(c.name)}">${esc(c.name)}</h1>
        <div class="g-meta"><span>${e && e.err ? 'The guide did not answer for this channel.' : 'Your provider has no guide for this channel around this time.'}</span></div><p class="g-desc"></p>
        <div class="g-acts">${acts(guideActs(b, null, now))}<button class="btn ghost" data-a="retry">${I.restart}<span>Try again</span></button></div>`;
    }
    const d = guideDay(p.start);
    const when = state === 'now' ? '<span class="w live">On now</span>' : d.word === 'Today' ? `<span class="w">${state === 'past' ? 'Earlier today' : 'Later today'}</span>` : `<span class="w">${guideDayHtml(p.start)}</span>`;
    const len = guideSpan(p.end - p.start), sep = '<span class="sep"></span>';
    let meta = `<span class="tm">${clock(p.start)} – ${clock(p.end)}</span>`;
    if (state === 'now') meta += `<div class="bar"><i style="width:${pct(p).toFixed(1)}%"></i></div><span data-left>${minsLeft(p.end - now)}</span>`;
    else {
      if (len) meta += `${sep}<span>${len}</span>`;
      if (state === 'next' && p.start - now < 12 * G_HOUR) meta += `${sep}<span data-in>Starts in ${guideSpan(p.start - now)}</span>`;
      if (state === 'past') meta += guideCatchUp(b, p, now) ? `<span class="g-chip">${I.rewind}<span>Catch-up</span></span>` : `${sep}<span class="q">${b.archive ? 'No longer in the archive' : 'No catch-up on this channel'}</span>`;
    }
    return `${eye(when)}<h1 class="g-title"${p.title ? ` translate="no" title="${guideTip(p.title)}"` : ''}>${esc(p.title) || 'No title'}</h1>
      <div class="g-meta">${meta}</div>
      ${p.desc ? `<p class="g-desc" translate="no" title="${guideTip(p.desc)}">${esc(p.desc)}</p>` : '<p class="g-desc q">No description for this programme.</p>'}
      <div class="g-acts">${acts(guideActs(b, p, now))}<button class="btn icon ghost" data-a="info" title="Details">${I.info}</button></div>`;
  }
  // The clock moved on: only the numbers change, unless the programme started or ended.
  function tickPanel(now) {
    if (!sel) return;
    if (stateOf(sel, now) !== sel.state) return drawPanel();
    if (sel.state === 'now') {
      const bar = $('.g-meta .bar i', info), left = $('[data-left]', info);
      if (bar) bar.style.width = pct(sel.p).toFixed(1) + '%';
      if (left) left.textContent = minsLeft(sel.p.end - now);
    } else if (sel.state === 'next') {
      const el = $('[data-in]', info);
      if (el) el.textContent = `Starts in ${guideSpan(sel.p.start - now)}`;
    }
  }

  // ----- one stop for Tab on the channel and one on the programme; the arrow keys do the rest -----
  let tabA = null, tabB = null;
  function ensureTab() {
    let row = sel ? rowById.get(sel.id) : null;
    if (!row) row = rows.get(Math.ceil(viewTop / M.rowH)) || rows.values().next().value || null;
    const a = row ? row.firstElementChild : null;
    let b = null;
    if (row) b = cellOf(row, (sel && sel.id === row._c.id && row._items.find((it) => ikey(it) === sel.key)) || itemSeen(row));
    if (tabA !== a) { if (tabA) tabA.tabIndex = -1; tabA = a; }
    if (tabB !== b) { if (tabB) tabB.tabIndex = -1; tabB = b; }
    if (a) a.tabIndex = 0;
    if (b) b.tabIndex = 0;
  }
  let selfFocus = false;
  function focusEl(el, e, tv) {
    if (!el) return;
    selfFocus = true;
    el.focus({ preventScroll: true });
    selfFocus = false;
    if (typeof navEl !== 'undefined') { // TV mode keeps its own idea of where you are: keep it in step
      if (navEl && navEl !== el) navEl.classList.remove('tv-focus');
      navEl = el;
      if (tv || document.body.classList.contains('tv') || (e && e.pad)) el.classList.add('tv-focus');
    }
  }

  // ----- asking for guide data: the rows you see first, a few at a time, and never the same one twice at once -----
  const xtream = (S.caps && S.caps.type) === 'xtream'; // Xtream answers per channel; the others have the whole guide at hand
  const BATCH = xtream ? 6 : 48, MAXF = xtream ? 2 : 1, AHEAD = xtream ? 3 : 24, SNAP = 6 * G_HOUR, STALE = 30 * G_MIN, EMPTY = 3 * G_MIN;
  const asking = new Set();
  let inflight = 0, loadT = 0, probed = !!G.extent || (!xtream && (S.caps && S.caps.type) !== 'm3u'); // a portal answers that question slowly: leave it
  function scheduleLoad(ms = 110) { clearTimeout(loadT); loadT = setTimeout(load, ms); }
  function load() {
    clearTimeout(loadT);
    if (!root.isConnected || !started || !chans.length) return;
    settle();
    while (inflight < MAXF) {
      const lo = Math.max(T0, visF - HALF), hi = Math.min(T1, visT + HALF), now = Date.now();
      const first = Math.max(0, Math.floor(sc.scrollTop / M.rowH)), last = Math.min(chans.length - 1, Math.floor((sc.scrollTop + lanesH()) / M.rowH));
      const order = [];
      for (let i = first; i <= last; i++) order.push(i);
      for (let k = 1; k <= AHEAD; k++) { if (last + k < chans.length) order.push(last + k); if (first - k >= 0) order.push(first - k); }
      const ids = [];
      for (const i of order) {
        const id = chans[i].id, e = store.get(id);
        if (asking.has(id)) continue;
        const old = e && now >= e.due;
        if (old && (e.err || e.misses)) guideCache.delete(id); // guideFor remembers an empty answer too: this time really ask
        if (!e || !covered(e, lo, hi) || old) ids.push(id);
        if (ids.length >= BATCH) break;
      }
      if (!ids.length) return;
      ask(ids, Math.max(T0, Math.floor((visF - 3 * G_HOUR) / SNAP) * SNAP), Math.min(CAP + SNAP, Math.ceil((visT + 6 * G_HOUR) / SNAP) * SNAP));
    }
  }
  function ask(ids, f, t, quiet) {
    if (!quiet) { inflight++; for (const id of ids) asking.add(id); }
    let done = false;
    const finish = (data) => {
      if (done) return;
      done = true; clearTimeout(timer);
      if (!quiet) { inflight--; for (const id of ids) asking.delete(id); }
      if (!root.isConnected) return; // the screen is gone: an old answer has nothing to draw into
      if (quiet && !data) return;
      let end = 0;
      for (const id of ids) {
        const e = keep(id, f, t, data ? data[id] : []);
        e.err = !data || guideFailed.has(String(id));
        if (e.err) e.due = Date.now() + 20000;
        if (e.list.length) end = Math.max(end, e.list[e.list.length - 1].end);
        const row = rowById.get(id);
        if (row) paintLane(row, row._wait);
      }
      grow(end);
      ensureTab();
      if (!probed && data) { // once: ask a channel or two how far ahead the guide goes, so the days on offer are real
        const some = ids.filter((id) => store.get(id).list.length).slice(0, 2);
        if (some.length) { probed = true; ask(some, f, CAP, true); }
      }
      load();
    };
    const timer = setTimeout(() => finish(null), 30000);
    guideFor(ids, f, t).then(finish, () => finish(null));
  }
  // The timeline ends where the guide ends (at least tomorrow night, at most a week ahead).
  function grow(end) {
    if (end > maxEnd) { maxEnd = end; G.extent = { end }; }
    const want = endOf(maxEnd);
    if (want <= T1) return;
    const clipped = winT >= T1;
    T1 = want;
    sizeCanvas(); drawDays(); syncHead(true);
    if (clipped) syncWindow(true);
  }
  // "Try again": this channel, and every other one whose request failed.
  function retry(id) {
    const ids = [id];
    for (const [k, e] of store) if (e.err && k !== id) ids.push(k);
    for (const k of ids) {
      if (asking.has(k)) continue;
      store.delete(k); guideCache.delete(k);
      const row = rowById.get(k);
      if (row) paintLane(row);
    }
    load();
  }
  const tight = [];
  let moving = false; // true from the first scroll event until the scrolling has stopped
  // A block that an edge cuts gets its text fitted to what you can see of it, and no text when that is hardly anything.
  function tighten(el) {
    const vl = x(visF), vr = x(visT);
    for (const it of el._items) {
      const l = x(it.s), r = x(it.e) - GAP;
      if (l >= vr) break;
      if (r <= vl || it.k === 'wait' || (l >= vl && r <= vr)) continue;
      const left = Math.min(r, vr) - Math.max(l, vl), cell = cellOf(el, it);
      if (cell) { cell.style.setProperty('--tv', (left < 46 ? 0 : left - 22).toFixed(0) + 'px'); cell.classList.toggle('cut', left < 100); tight.push(cell); } // no room for a whole time: only the title
    }
  }
  // After the scrolling stops: real logos and colours for the rows that stayed, and titles cut to what is visible.
  function settle() {
    moving = false;
    loosen();
    for (const el of rows.values()) {
      const c = el._c;
      if (el._lite) { el._lite = false; el.firstElementChild.firstElementChild.innerHTML = logoHtml(c.logo, c.name); }
      if (!el._tint) { el._tint = true; tintOf(c.logo, c.name).then((t) => { if (el.isConnected) el.style.setProperty('--c', css3(t)); }); }
      if (el._wait && Math.abs(el._vis - visF) > 20 * G_MIN) paintLane(el); else tighten(el);
    }
    ensureTab(); // Tab lands on something you can see
  }
  function loosen() { for (const cell of tight) { cell.style.removeProperty('--tv'); cell.classList.remove('cut'); } tight.length = 0; }

  // ----- scrolling -----
  let raf = 0, lastTop = 0;
  function onFrame() {
    raf = 0;
    if (!root.isConnected || !started) return;
    if (tight.length) loosen();
    const top = sc.scrollTop, left = sc.scrollLeft; // read where we are before anything is written
    fast = Math.abs(top - lastTop) > M.rowH * 7; lastTop = top;
    syncRows(top); fast = false;
    if (!syncWindow(false, left) && !(tabA && tabA.isConnected && tabB && tabB.isConnected)) ensureTab();
    syncHead();
    scheduleLoad();
  }
  sc.addEventListener('scroll', () => { moving = true; if (!raf) raf = requestAnimationFrame(onFrame); }, { passive: true });
  // the mouse wheel over the time ruler moves through time
  $('.g-ruler', root).addEventListener('wheel', (e) => { if (e.shiftKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return; e.preventDefault(); sc.scrollLeft += e.deltaY; }, { passive: false });
  daysEl.addEventListener('wheel', (e) => { if (daysEl.scrollWidth <= daysEl.clientWidth) return; e.preventDefault(); daysEl.scrollLeft += e.deltaY || e.deltaX; }, { passive: false });

  function goTime(t, { lead = NOW_AT, px = null, smooth = true } = {}) {
    const lw = lanesW(), max = Math.max(0, x(T1) - lw);
    const left = Math.max(0, Math.min(max, px != null ? x(t) - px : x(t) - lw * lead));
    const far = tAt(left) < winF || tAt(left + lw) > winT; // glide only over what is already drawn
    sc.scrollTo({ left, behavior: smooth && !far && !calm() ? 'smooth' : 'auto' });
  }
  // After a jump in time the panel follows on the same channel.
  function follow(t) {
    curT = t;
    const row = sel ? rowById.get(sel.id) : null;
    syncWindow();
    if (row) { const it = itemAt(row, t); if (it) setSel(row, it, t); }
    ensureTab(); scheduleLoad(0);
  }

  // ----- acting -----
  let lastTune = { id: null, at: 0 };
  function watchAt(i, c, full) {
    if (chans[i] !== c) { i = chans.findIndex((q) => q.id === c.id); if (i < 0) return; } // find the channel by its id, never by where it used to be
    const on = tuned(c), again2 = lastTune.id === c.id && Date.now() - lastTune.at < 5000;
    if (full || on || again2) { lastTune = { id: null, at: 0 }; if (on && Stage.docked) Stage.expand(); else playChannel(chans, i); }
    else { lastTune = { id: c.id, at: Date.now() }; tune(chans, i); }
  }
  const tOfPointer = (e) => tAt(e.clientX - sc.getBoundingClientRect().left - M.chW + sc.scrollLeft);
  rowsEl.addEventListener('click', (e) => {
    const cell = e.target.closest('.g-prog, .g-ch'), row = cell && cell.closest('.g-row');
    if (!row) return;
    const key = e.detail === 0, now = Date.now(); // Enter, Space, a remote or a gamepad: no pointer involved
    if (cell.classList.contains('g-ch')) { setSel(row, itemAt(row, now), now); watchAt(row._i, row._c, key); return; }
    const it = itemOf(row, cell);
    if (!it) return;
    curT = clampT(key ? curT : tOfPointer(e), it);
    setSel(row, it, curT);
    if (it.k === 'wait') return;
    const c = guideBase(row._c), p = it.p;
    if (!p || (p.start <= now && p.end > now)) return watchAt(row._i, row._c, key);
    if (p.end <= now) {
      if (guideCatchUp(c, p, now)) playCatchup(c, p);
      else toast(c.archive ? 'This programme is no longer in the archive.' : 'This channel does not offer catch-up.');
      return;
    }
    progModal(c, p, chans);
  });
  const afterAct = () => { if (!root.isConnected) return; const row = sel && rowById.get(sel.id); if (row) paintLane(row); drawPanel(); markRem(); };
  const markRem = () => {
    const s = $('[data-g="rem"] span', root);
    if (!s) return;
    s.textContent = `Reminders${S.reminders.length ? ' · ' + S.reminders.length : ''}`;
    s.parentNode.classList.toggle('has', !!S.reminders.length);
  };
  async function runAct(a, s, btn) {
    if (a === 'tune') return watchAt(s.i, s.c, false);
    if (a === 'watch') return watchAt(s.i, s.c, true);
    if (a === 'retry') return retry(s.id);
    if (a === 'info') return progModal(guideBase(s.c), s.p, chans);
    if (btn) btn.disabled = true; // one answer at a time
    try { await guideDo(a, s.c, s.p, chans); } finally { if (btn) btn.disabled = false; afterAct(); }
  }
  topEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-a]');
    if (b && sel) runAct(b.dataset.a, sel, b.classList.contains('btn') ? b : null);
  });
  // A menu opened from the grid takes the focus with it. When it closes and leaves the focus nowhere, the grid gets it back.
  // Opened with the menu key, its first choice gets the focus, so the arrow keys work in it straight away.
  let menuMo = null, menuKey = -1e9;
  sc.addEventListener('keydown', (e) => { if (e.key === 'ContextMenu') menuKey = performance.now(); }, true);
  function enterMenu(e) {
    if (e.isTrusted && performance.now() - menuKey > 900) return; // the mouse opened it
    const b = ctxMenu && ctxMenu.isConnected ? $('button:not([disabled])', ctxMenu) : null;
    if (b) b.focus({ preventScroll: true });
  }
  function watchMenu() {
    const el = ctxMenu;
    if (menuMo) { menuMo.disconnect(); menuMo = null; }
    if (!el) return;
    menuMo = new MutationObserver(() => { if (el.isConnected) return; menuMo.disconnect(); menuMo = null; api.back(); });
    menuMo.observe(document.body, { childList: true });
  }
  rowsEl.addEventListener('contextmenu', (e) => {
    const cell = e.target.closest('.g-prog, .g-ch'), row = cell && cell.closest('.g-row');
    if (!row) return;
    e.preventDefault();
    const c = row._c, b = guideBase(c), r = sc.getBoundingClientRect(), onCh = cell.classList.contains('g-ch');
    const at = { x: Math.max(r.left + (onCh ? 10 : M.chW + 10), Math.min(e.clientX, r.right - 10)), y: Math.max(r.top + M.rulerH, Math.min(e.clientY, r.bottom - 10)) };
    const chMenu = () => { channelMenu({ preventDefault() {}, clientX: at.x, clientY: at.y }, b, inList(), () => { if (root.isConnected && G.cat !== 'all') go('guide'); }); watchMenu(); };
    if (onCh) { chMenu(); return enterMenu(e); }
    const it = itemOf(row, cell);
    if (!it || it.k === 'wait') return;
    setSel(row, it, clampT(e.isTrusted ? tOfPointer(e) : curT, it));
    const s = sel, p = it.p || null;
    const items = guideActs(b, p).map((q) => ({ label: q.tip || q.label, icon: q.icon, run: () => runAct(q.a, s) }));
    if (p) {
      const more = progActions(p, b);
      if (more.length) items.push({ sep: true }, ...more.map((x) => ({ label: x.label, icon: x.icon, run: x.run })));
      items.push({ sep: true }, { label: 'Details', icon: I.info, run: () => progModal(b, p, chans) });
    }
    items.push({ sep: true }, { label: 'More for this channel…', icon: I.dots, run: chMenu });
    const menu = openMenu(at, [{ head: p ? p.title || 'No title' : c.name }, ...items]);
    const head = $('.head', menu);
    if (head) head.setAttribute('translate', 'no'); // a name from your provider is never translated
    watchMenu();
    enterMenu(e);
  });

  // ----- the panel follows the pointer once it rests, and the focus at once -----
  let hoverCell = null, hoverT = 0, lastFocus = null;
  function pickCell(cell, t) {
    const row = cell.closest('.g-row');
    if (!row) return;
    if (cell.classList.contains('g-ch')) { const now = Date.now(); return setSel(row, itemAt(row, now), now); }
    const it = itemOf(row, cell);
    if (it) setSel(row, it, clampT(t, it));
  }
  rowsEl.addEventListener('pointermove', (e) => {
    const cell = e.target.closest('.g-prog, .g-ch');
    if (cell === hoverCell) return;
    hoverCell = cell; clearTimeout(hoverT);
    if (!cell) return;
    const t = tOfPointer(e);
    hoverT = setTimeout(() => { if (hoverCell === cell && cell.isConnected) pickCell(cell, t); }, 130);
  });
  rowsEl.addEventListener('pointerleave', () => { hoverCell = null; clearTimeout(hoverT); });
  rowsEl.addEventListener('focusin', (e) => {
    const cell = e.target.closest('.g-prog, .g-ch'), row = cell && cell.closest('.g-row');
    if (!row) return;
    if (!selfFocus && typeof navEl !== 'undefined' && navEl === cell && cell.classList.contains('g-prog') && !(e.relatedTarget && rowsEl.contains(e.relatedTarget))) {
      // TV mode walks into the grid and picks the nearest block on the screen, often a half hidden one from hours ago. You arrive at
      // the moment you were at instead (at first: now). TV mode scrolls to its own pick next; that would drag the grid away from it.
      cell.scrollIntoView = () => {};
      setTimeout(() => { delete cell.scrollIntoView; }, 0);
      const lo = Math.ceil(sc.scrollTop / M.rowH), hi = Math.max(lo, Math.floor((sc.scrollTop + lanesH()) / M.rowH) - 1);
      const i = Math.min(chans.length - 1, Math.max(lo, Math.min(hi, row._i))), t = curT >= visF && curT < visT ? curT : Math.min(visF + 12 * G_MIN, visT - G_MIN);
      if (i !== row._i || cellOf(row, itemAt(row, t)) !== cell) return focusAt(i, t, { pad: true });
    }
    lastFocus = { id: row._c.id, ch: cell.classList.contains('g-ch') };
    if (!selfFocus && typeof navEl !== 'undefined' && navEl !== cell) { // Tab moved the focus: TV mode should know where you are
      if (navEl) navEl.classList.remove('tv-focus');
      navEl = cell;
      if (document.body.classList.contains('tv')) cell.classList.add('tv-focus');
    }
    if (cell.classList.contains('g-prog')) {
      const it = itemOf(row, cell);
      if (it && !selfFocus) reveal(it); // Tab or a remote brought you here
      if (it && (curT < it.s || curT >= it.e)) curT = clampT(Math.max(it.s, tAt(sc.scrollLeft)) + G_MIN, it);
    }
    pickCell(cell, curT);
  });

  // ----- keys: arrows by programme and channel, PageUp and PageDown a page of channels, Home back to now, End the last channel -----
  // Makes sure enough of a block can be seen to know what it is. Says whether it had to scroll.
  function reveal(it, sideways) {
    const lw = lanesW(), vl = sc.scrollLeft, xs = x(it.s), xe = x(it.e) - GAP, w = xe - xs;
    const seen = Math.min(xe, vl + lw) - Math.max(xs, vl);
    if (seen >= Math.min(w, sideways ? 150 : 96)) return false;
    let to;
    if (xs < vl) to = w <= lw - 16 ? xs - 8 : xe - lw * 0.6; // cut by the left edge: its start if it fits, else a good part of it
    else to = sideways ? xs - lw * 0.25 : xs + Math.min(w, 220) - lw; // beyond the right edge: moving sideways brings it well in, moving up or down just enough
    sc.scrollLeft = Math.max(0, to);
    return true;
  }
  function focusAt(i, t, e, sideways) {
    const top = i * M.rowH, bottom = top + M.rowH, vt = sc.scrollTop;
    if (top < vt) sc.scrollTop = top; else if (bottom > vt + lanesH()) sc.scrollTop = bottom - lanesH();
    syncRows();
    const row = rows.get(i);
    if (!row) return;
    if (t == null) return focusEl(row.firstElementChild, e);
    const lw = lanesW();
    if (t < winF || t >= winT) { sc.scrollLeft = Math.max(0, x(t) - lw * 0.25); syncWindow(true); }
    let it = itemAt(row, t);
    if (!it) return focusEl(row.firstElementChild, e);
    if (reveal(it, sideways)) { syncWindow(); it = itemAt(row, t) || it; }
    visF = tAt(sc.scrollLeft); visT = visF + lw / M.ppm * G_MIN;
    curT = sideways ? clampT(Math.max(it.s + G_MIN, visF + 12 * G_MIN), it) : clampT(t, it);
    focusEl(cellOf(row, it), e);
    scheduleLoad();
  }
  sc.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const cell = e.target.closest ? e.target.closest('.g-prog, .g-ch') : null, row = cell && cell.closest('.g-row');
    if (!row) return;
    const k = e.key, onCh = cell.classList.contains('g-ch');
    let used = false;
    if (k === 'ArrowUp' || k === 'ArrowDown' || k === 'PageUp' || k === 'PageDown') {
      const page = Math.max(1, Math.floor(lanesH() / M.rowH) - 1);
      const step = k === 'ArrowUp' ? -1 : k === 'ArrowDown' ? 1 : k === 'PageUp' ? -page : page;
      const to = Math.max(0, Math.min(chans.length - 1, row._i + step));
      const t = curT < visF + G_MIN || curT > visT - G_MIN ? Math.min(visF + 12 * G_MIN, visT - G_MIN) : curT; // the column you are in is one you can see
      if (to !== row._i) { focusAt(to, onCh ? null : t, e); used = true; } else used = k === 'ArrowDown' || k.startsWith('Page');
    } else if (k === 'ArrowRight' || k === 'ArrowLeft') {
      const right = k === 'ArrowRight';
      if (onCh) {
        if (right) { focusAt(row._i, clampT(curT, { s: visF, e: visT }), e); used = true; }
        else if (!document.body.classList.contains('tv') && !e.pad) e.preventDefault(); // nothing to the left: do not let the key scroll the grid
      }
      else {
        const it = itemOf(row, cell), t = it ? (right ? it.e + 1 : it.s - 1) : curT;
        if (t < T0) focusEl(row.firstElementChild, e); else if (t < T1) focusAt(row._i, t, e, true);
        used = true;
      }
    } else if (k === 'Home') {
      const now = Date.now();
      goTime(now, { smooth: false }); syncWindow();
      focusAt(row._i, onCh ? null : now, e);
      used = true;
    } else if (k === 'End') { // the last channel; the browser's own End would scroll the grid away from where you are
      focusAt(chans.length - 1, onCh ? null : clampT(curT, { s: visF + G_MIN, e: visT - G_MIN }), e);
      used = true;
    }
    if (used) { e.preventDefault(); e.stopPropagation(); }
  });

  // ----- the header -----
  function jumpNow() { const now = Date.now(); goTime(now); follow(now); }
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-g], .g-day, [data-f]');
    if (!b || !root.contains(b)) return;
    if (b.classList.contains('g-day')) {
      const d = +b.dataset.d;
      if (d === today) return jumpNow();
      const days = Math.round((d - guideMidnight(refT())) / G_DAY);
      if (!days) return;
      const same = (t) => { const o = new Date(t); return new Date(o.getFullYear(), o.getMonth(), o.getDate() + days, o.getHours(), o.getMinutes()).getTime(); }; // the same time of day on the day you picked
      const left = Math.max(T0, Math.min(same(visF), T1 - (visT - visF)));
      let t = same(curT);
      if (t < left || t > left + (visT - visF)) t = left + 12 * G_MIN;
      goTime(left, { px: 0 });
      return follow(Math.max(T0, Math.min(T1 - G_MIN, t)));
    }
    if (b.dataset.f) { if (b.dataset.f === 'clear') { qIn.value = ''; runFind(); qIn.focus(); } else stepFind(b.dataset.f === 'next' ? 1 : -1); return; }
    const g = b.dataset.g;
    if (g === 'now') jumpNow();
    else if (g === 'tonight') { const d = new Date(today); d.setHours(20, 0, 0, 0); goTime(d.getTime(), { px: 14 }); follow(d.getTime() + G_MIN); }
    else if (g === 'rem') openReminders();
    else if (g === 'filter') openFilter();
    else if (g === 'all') setFilter('all');
    else if (g === 'cats' && typeof openCatManager === 'function') openCatManager('live');
  });

  // ----- the filter: all channels, your favourites, a list of your own or a category -----
  function setFilter(v) {
    if (String(G.cat) === String(v)) return;
    G.cat = v;
    setPref('guide.filter', acct + ':' + v);
    refill();
  }
  function refill() {
    pickChans();
    dropRows();
    sel = null;
    const none = !chans.length;
    root.classList.toggle('bare', none); // without a grid there is no time to move through
    emptyEl.classList.toggle('hidden', !none); sc.classList.toggle('hidden', none); topEl.classList.toggle('hidden', none);
    if (none) { drawEmpty(); return; }
    if (!started) return;
    sizeCanvas();
    sc.scrollTop = 0; lastTop = 0;
    arrive();
    syncRows(); syncWindow(true); syncHead(true);
    const row = rows.get(0);
    if (row) { const it = itemSeen(row); if (it) setSel(row, it, clampT(curT, it)); }
    if (find.q) localHits();
    load();
  }
  function arrive() {
    arriving = true; firstRow = Math.floor(sc.scrollTop / M.rowH);
    rowsEl.classList.add('arrive');
    setTimeout(() => { arriving = false; rowsEl.classList.remove('arrive'); }, 460);
  }
  function drawEmpty() {
    const v = String(G.cat);
    const [icon, title, text] = v === 'fav' ? [I.heart, 'No favorite channels yet', 'Add a channel with the heart on Live TV and it shows up here.']
      : v.startsWith('list:') ? [I.list, 'This list is empty', 'Right-click a channel and choose this list to add it.']
        : [I.tv, 'No channels', 'Every category is turned off or locked right now.'];
    emptyEl.innerHTML = `<div class="g-empty-in"><span class="ic">${icon}</span><b>${title}</b><p>${text}</p>${v !== 'all' ? '<button class="btn primary" data-g="all">Show all channels</button>' : '<button class="btn primary" data-g="cats">Choose categories</button>'}</div>`;
  }
  function openFilter() {
    const btn = $('.g-filter', root);
    if (ctxMenu && ctxMenu.classList.contains('g-menu')) { closeCtx(); return; }
    closeCtx();
    const cats = orderedCats('live').filter((c) => S.catCount.live[c.id]), lists = S.user.lists || [], cur = String(G.cat);
    const r = btn.getBoundingClientRect();
    const el = h(`<div class="ctx g-menu" role="menu" style="left:${Math.round(r.left)}px;top:${Math.round(r.bottom + 8)}px;max-height:${Math.max(180, Math.round(innerHeight - r.bottom - 24))}px">${cats.length + lists.length > 9 ? `<div class="g-menu-q">${I.search}<input placeholder="Find a category…" spellcheck="false" aria-label="Find a category"></div>` : ''}<div class="g-menu-list"></div></div>`);
    const listEl = $('.g-menu-list', el), input = $('input', el);
    const item = (id, name, n, icon, real, cc) => `<button role="menuitemradio" aria-checked="${cur === String(id)}" class="${cur === String(id) ? 'on' : ''}" data-v="${esc(id)}">${icon}${cc ? `<span class="cc" translate="no">${esc(cc)}</span>` : ''}<span${real ? ' translate="no"' : ''}>${esc(name)}</span><em>${n}</em><i class="g-ck">${cur === String(id) ? I.check : ''}</i></button>`;
    const draw = (q) => {
      const hit = (name) => !q || norm(name).includes(q);
      let html = '';
      if (!q) html += item('all', 'All channels', S.lists.live.length, I.grid) + item('fav', 'Favorites', chansOf(S.user.favorites.live).length, I.heart);
      const ls = lists.filter((l) => hit(l.name)), cs = cats.filter((c) => hit(c.name));
      if (ls.length) html += `<div class="head">Your lists</div>${ls.map((l) => item('list:' + l.id, l.name, chansOf(l.ids).length, I.list, true)).join('')}`;
      if (cs.length) html += `<div class="head">Categories</div>${cs.map((c) => item(c.id, c.name, S.catCount.live[c.id], I.folder, true, c.cc)).join('')}`;
      listEl.innerHTML = html || '<div class="g-menu-none">No category with that name.</div>';
    };
    draw('');
    if (input) input.oninput = () => draw(norm(input.value.trim()));
    el.addEventListener('click', (e) => { const b = e.target.closest('[data-v]'); if (!b) return; closeCtx(); setFilter(b.dataset.v); btn.focus(); });
    el.addEventListener('keydown', (e) => {
      const items = $$('[data-v]', el), i = items.indexOf(document.activeElement);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault(); e.stopPropagation();
        const to = e.key === 'ArrowDown' ? items[i + 1] || (i < 0 ? items[0] : null) : i > 0 ? items[i - 1] : input;
        if (to) to.focus();
      } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeCtx(); btn.focus(); }
      else if (e.key === 'Enter' && e.target === input && items[0]) { e.preventDefault(); items[0].click(); }
    });
    document.body.appendChild(el);
    ctxMenu = el;
    const on = $('.on', el);
    if (on) on.scrollIntoView({ block: 'center' });
    (input || on || $('[data-v]', el)).focus({ preventScroll: true });
  }

  // ----- finding: matches are marked in the grid; Enter walks through them -----
  const idxOf = () => { const m = new Map(); chans.forEach((c, i) => m.set(c.id, i)); return m; };
  const rank = (hit, now) => (hit.start == null ? -1 : hit.start <= now && hit.end > now ? 0 : hit.start > now ? 1 : 2);
  function sortHits() {
    const now = Date.now(), seen = new Set();
    find.hits = find.hits.filter((x2) => { const k = x2.id + ':' + x2.start; if (seen.has(k)) return false; seen.add(k); return true; })
      .sort((a, b) => rank(a, now) - rank(b, now) || (rank(a, now) === 2 ? b.start - a.start : (a.start || 0) - (b.start || 0)) || a.i - b.i);
  }
  function localHits() { // channels by name, and the programmes that are already here
    const q = find.q, idx = idxOf(), out = [];
    for (let i = 0; i < chans.length && out.length < 60; i++) if (keyOf(chans[i]).includes(q)) out.push({ id: chans[i].id, i });
    for (const [id, e] of store) { const i = idx.get(id); if (i == null) continue; for (const p of e.list) if (titleHit(p)) out.push({ id, i, start: p.start, end: p.end }); }
    find.hits = out; find.at = -1;
    sortHits();
  }
  function drawFound() {
    findEl.classList.toggle('has', !!qIn.value);
    findEl.classList.toggle('on', !!find.q);
    const n = find.hits.length;
    root.classList.toggle('finding', n > 0); // the rest only steps back when something was found
    foundEl.textContent = !find.q ? '' : find.at >= 0 ? `${find.at + 1} of ${n}` : n ? (n === 1 ? '1 match' : `${n} matches`) : find.busy ? 'Searching…' : 'No matches';
    for (const b of $$('[data-f="prev"], [data-f="next"]', findEl)) b.disabled = !n;
  }
  function runFind() {
    const raw = norm(qIn.value.trim()), q = raw.length >= 2 ? raw : '';
    if (q === find.q) return drawFound();
    find.q = q; find.hits = []; find.at = -1; find.busy = false;
    const seq = ++find.seq;
    for (const el of rows.values()) { paintLane(el); el.firstElementChild.classList.toggle('hit', !!q && keyOf(el._c).includes(q)); }
    ensureTab();
    if (!q) return drawFound();
    localHits();
    find.busy = true;
    drawFound();
    const idx = idxOf();
    orbyt.epgSearch(q, G.cat === 'all' ? null : chans.map((c) => c.id)).catch(() => []).then((res) => {
      if (seq !== find.seq || !root.isConnected) return; // an answer for words you already changed
      find.busy = false;
      const keepAt = find.at >= 0 ? find.hits[find.at] : null;
      for (const p of res || []) { const i = idx.get(p.id); if (i != null) find.hits.push({ id: p.id, i, start: p.start, end: p.end }); }
      sortHits();
      find.at = keepAt ? find.hits.findIndex((q2) => q2.id === keepAt.id && q2.start === keepAt.start) : -1;
      drawFound();
    });
  }
  function stepFind(dir) {
    const n = find.hits.length;
    if (!n) return;
    find.at = find.at < 0 ? (dir > 0 ? 0 : n - 1) : (find.at + dir + n) % n;
    drawFound();
    const hit = find.hits[find.at], t = hit.start != null ? hit.start + G_MIN : Date.now();
    sc.scrollTop = Math.max(0, hit.i * M.rowH - (lanesH() - M.rowH) / 2);
    goTime(hit.start != null ? hit.start : Date.now(), { lead: hit.start != null ? 0.16 : NOW_AT, smooth: false });
    curT = t;
    syncRows(); syncWindow(); syncHead();
    const row = rows.get(hit.i);
    if (row) { const it = itemAt(row, t); if (it) { setSel(row, it, t); const cell = cellOf(row, it); if (cell) { cell.classList.remove('ping'); void cell.offsetWidth; cell.classList.add('ping'); } } }
    scheduleLoad(0);
  }
  qIn.addEventListener('input', debounce(runFind, 220));
  qIn.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); runFind(); stepFind(e.shiftKey ? -1 : 1); }
    else if (e.key === 'Escape' && qIn.value) { e.preventDefault(); e.stopPropagation(); qIn.value = ''; runFind(); }
  });

  // ----- the clock: the line moves, programmes start and end, the guide grows and gets fresh -----
  let ticked = 0, used = Date.now();
  const REST = 4 * G_MIN;
  for (const ev of ['pointermove', 'pointerdown', 'wheel', 'keydown']) root.addEventListener(ev, () => { used = Date.now(); }, { passive: true, capture: true });
  // A guide that is left open keeps showing what is on: when nobody touched it for a while, the grid moves along with the clock
  // and the panel goes on to the next programme. Somebody who is looking at another moment is left alone.
  function restAt(now, was) {
    if (now - used < REST || find.q || modalOpen() || (ctxMenu && ctxMenu.isConnected) || pageOpen()) return;
    if (now > visF + (visT - visF) * 0.6 && was <= visT && was >= visF) { goTime(now); syncWindow(); }
    if (!sel || sel.state !== 'now' || (sel.p && sel.p.end > now)) return;
    const row = rowById.get(sel.id), it = row ? itemAt(row, now) : null;
    if (!it) return;
    const here = laneOf(row).contains(document.activeElement);
    curT = now;
    setSel(row, it, now);
    if (here) focusEl(cellOf(row, it));
  }
  function tick() {
    if (!root.isConnected || !started) return;
    const now = Date.now();
    if (guideMidnight(now) !== today) { today = guideMidnight(now); drawDays(); syncHead(true); }
    placeNow(now);
    const setBack = now < ticked, was = ticked || now; ticked = now; // the PC's clock was set back: what had ended may be on again
    for (const el of rows.values()) {
      if (setBack || el._edge <= now) paintLane(el);
      else if (el._fill && el._fill.isConnected) el._fill.style.width = Math.max(0, x(now) - parseFloat(el._fill.parentNode.style.left)).toFixed(1) + 'px';
    }
    restAt(now, was);
    tickPanel(now);
    syncHead();
    ensureTab();
    load();
  }
  guideTimer = setInterval(tick, 20000);

  // ----- what plays, what records -----
  const api = {
    changed() {
      if (!root.isConnected) return;
      for (const el of rows.values()) { el.classList.toggle('recording', !!recOn(el._c.id)); paintLane(el); }
      drawPanel(); markRem(); ensureTab();
    },
    // A dialog that was opened from the grid has closed: if the block it came from was redrawn meanwhile, the focus goes back to it.
    back() {
      setTimeout(() => {
        const ae = document.activeElement;
        if (!root.isConnected || !lastFocus || modalOpen() || (ctxMenu && ctxMenu.isConnected) || (ae && ae !== document.body && ae.isConnected)) return;
        const row = rowById.get(lastFocus.id);
        if (row) focusEl(lastFocus.ch ? row.firstElementChild : cellOf(row, itemAt(row, curT) || itemSeen(row)));
      }, 0);
    },
  };
  G.live = api;
  onPlayer(() => {
    for (const el of rows.values()) el.classList.toggle('playing', tuned(el._c));
    drawPanel();
  });

  // ----- start: once the screen has a size -----
  let started = false;
  function start() {
    if (measure() === null) return;
    started = true;
    sizeCanvas();
    const now = Date.now();
    let top = 0, pick = 0;
    if (again) {
      curT = again.curT || now;
      sc.scrollLeft = Math.max(0, x(again.t));
      const i = again.topId != null ? chans.findIndex((c) => c.id === again.topId) : -1;
      if (i >= 0) top = i * M.rowH + again.off;
      const si = again.selId != null ? chans.findIndex((c) => c.id === again.selId) : -1;
      pick = si >= 0 ? si : Math.max(0, i);
    } else {
      sc.scrollLeft = Math.max(0, x(now) - lanesW() * NOW_AT);
      const play = S.playing && S.playing.mode === 'live' ? chans.findIndex((c) => 'live:' + c.id === S.playing.key) : -1;
      if (play > 0) { pick = play; top = Math.max(0, play * M.rowH - Math.floor((lanesH() / M.rowH - 1) / 2) * M.rowH); }
    }
    sc.scrollTop = top; lastTop = sc.scrollTop;
    if (!again) arrive();
    syncRows(); syncWindow(true); syncHead(true); placeNow(now);
    const row = rows.get(pick) || rows.get(Math.floor(sc.scrollTop / M.rowH));
    if (row) {
      const t = again && again.selT != null ? again.selT : curT;
      const it = itemAt(row, t) || itemSeen(row);
      if (it) setSel(row, it, clampT(t, it));
      if (again && again.focus) focusEl(again.focus === 'ch' ? row.firstElementChild : cellOf(row, itemAt(row, t)));
    }
    load();
  }
  const ro = new ResizeObserver(() => {
    if (!root.isConnected) return;
    if (!started) return start();
    const leftT = tAt(sc.scrollLeft), topRows = sc.scrollTop / M.rowH;
    const changed = measure();
    if (changed === null) return;
    if (changed) { // the window crossed a size where rows or minutes get another width: lay it out again around the same spot
      const f = rowsEl.contains(document.activeElement) ? lastFocus : null;
      sizeCanvas(); dropRows();
      sc.scrollLeft = x(leftT); sc.scrollTop = topRows * M.rowH;
      syncRows(); syncWindow(true); syncHead(true); placeNow();
      const row = f ? rowById.get(f.id) : null; // the keyboard stays where it was
      if (row) focusEl(f.ch ? row.firstElementChild : cellOf(row, itemAt(row, curT) || itemSeen(row)));
    } else {
      const ae = document.activeElement, row = ae && ae.classList.contains('g-prog') && rowsEl.contains(ae) ? ae.closest('.g-row') : null, it = row && itemOf(row, ae);
      if (it) { syncWindow(); reveal(it); } // a smaller window does not push the block you are on out of sight
      syncRows(); if (!syncWindow()) ensureTab(); syncHead();
    }
    scheduleLoad();
  });
  ro.observe(sc);

  onLeave(() => {
    if (started && chans.length) {
      const first = Math.max(0, Math.floor(sc.scrollTop / M.rowH)), ae = document.activeElement;
      G.keep = { at: performance.now(), t: tAt(sc.scrollLeft), topId: chans[first] ? chans[first].id : null, off: sc.scrollTop - first * M.rowH,
        selId: sel ? sel.id : null, selT: sel ? sel.t : null, curT, focus: ae && rowsEl.contains(ae) ? (ae.classList.contains('g-ch') ? 'ch' : 'cell') : null };
    }
    clearInterval(guideTimer); guideTimer = null;
    clearTimeout(loadT); clearTimeout(hoverT); clearTimeout(ambT); cancelAnimationFrame(raf);
    ro.disconnect(); roDays.disconnect();
    if (G.live === api) G.live = null;
    if (ctxMenu && ctxMenu.classList.contains('g-menu')) closeCtx();
    if (menuMo) menuMo.disconnect();
  });

  drawDays();
  refill();
  return root;
}

// ---------- the programme dialog ----------
// What a programme is, when it is on and what you can do with it. Search and Live TV open it too: progModal(c, p)
// or progModal(c, p, chans) with the list the channel was picked from.
function progModal(c, p, chans) {
  if (!c || !p) return;
  c = guideBase(c);
  let timer = 0, state = '', extra = [];
  const card = openModal(`<button class="m-close" title="Close">${I.x}</button><div class="pm"></div>`, { size: 'prog', onClose: () => { clearInterval(timer); if (G.live) G.live.back(); } });
  const box = $('.pm', card);
  tintEl(box, c.logo, c.name);
  const stateAt = (now) => (p.end <= now ? 'past' : p.start <= now ? 'now' : 'next');
  function draw() {
    const now = Date.now(), len = guideSpan(p.end - p.start);
    state = stateAt(now);
    const cu = state === 'past' && guideCatchUp(c, p, now);
    const note = state === 'now' ? `<div class="pm-prog"><span>${clock(p.start)}</span><div class="bar"><i style="width:${pct(p).toFixed(1)}%"></i></div><span>${clock(p.end)}</span><b data-left>${minsLeft(p.end - now)}</b></div>`
      : state === 'next' ? (p.start - now < 24 * G_HOUR ? `<div class="pm-note">${I.clock}<span data-in>Starts in ${guideSpan(p.start - now)}</span></div>` : '')
        : `<div class="pm-note${cu ? ' cu' : ''}">${cu ? I.rewind : I.info}<span>${cu ? 'You can still watch this from the archive.' : c.archive ? 'This programme is no longer in the archive.' : 'This channel does not offer catch-up.'}</span></div>`;
    box.innerHTML = `<header class="pm-head"><span class="pm-logo">${logoHtml(c.logo, c.name)}</span>
        <div class="pm-ch"><b translate="no" title="${guideTip(c.name)}">${esc(c.name)}</b><span class="pm-when">${state === 'now' ? '<span class="live">On now</span><i>·</i>' : ''}${guideDayHtml(p.start)}<i>·</i><span>${clock(p.start)} – ${clock(p.end)}</span>${len ? `<i>·</i><span>${len}</span>` : ''}</span></div></header>
      <h2 class="pm-title"${p.title ? ' translate="no"' : ''}>${esc(p.title) || 'No title'}</h2>${note}
      ${p.desc ? `<p class="pm-desc" translate="no">${esc(p.desc)}</p>` : '<p class="pm-desc q">No description for this programme.</p>'}
      <div class="pm-acts">${guideActHtml(guideActs(c, p, now))}</div>${(extra = progActions(p, c)).length
        ? `<div class="pm-acts pm-more">${extra.map((x, i) => `<button class="btn" data-x="${i}">${x.icon || ''}<span>${esc(x.label)}</span></button>`).join('')}</div>` : ''}`;
  }
  draw();
  $('.m-close', card).onclick = closeModal;
  box.addEventListener('click', async (e) => {
    const xb = e.target.closest('[data-x]');
    if (xb) { // something a feature added
      const act = extra[+xb.dataset.x], i = xb.dataset.x;
      if (!act) return;
      xb.disabled = true;
      try { await act.run(); } catch (err) { toast(err.message || String(err), true); }
      if (card.isConnected) { draw(); const same = $(`[data-x="${i}"]`, box); if (same) same.focus(); }
      return;
    }
    const b = e.target.closest('[data-a]');
    if (!b) return;
    const a = b.dataset.a;
    if (a === 'watch' || a === 'over' || a === 'cu') { closeModal(); guideDo(a, c, p, chans); return; }
    b.disabled = true; // one answer at a time
    try { await guideDo(a, c, p, chans); } finally {
      if (card.isConnected) { draw(); const same = $(`[data-a="${a}"]`, box); if (same) same.focus(); }
      if (G.live) G.live.changed();
    }
  });
  timer = setInterval(() => {
    if (!card.isConnected) return clearInterval(timer);
    const now = Date.now();
    if (stateAt(now) !== state) { // it started or ended while you were reading: the buttons change, the focus stays in the dialog
      const ae = document.activeElement, had = ae && box.contains(ae) ? ae.dataset.a : null;
      draw();
      if (had) { const to = $(`[data-a="${had}"]`, box) || $('.btn', box); if (to) to.focus(); }
      return;
    }
    const bar = $('.pm-prog .bar i', box), left = $('[data-left]', box), soon = $('[data-in]', box);
    if (bar) bar.style.width = pct(p).toFixed(1) + '%';
    if (left) left.textContent = minsLeft(p.end - now);
    if (soon) soon.textContent = `Starts in ${guideSpan(p.start - now)}`;
  }, 20000);
}
