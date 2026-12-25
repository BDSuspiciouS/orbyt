'use strict';
// ---------- Live TV ----------
// Three columns: the categories (views/panes.js), the channels of the chosen category, and the stage: the live
// picture with what is on. One click on a channel tunes it into the stage; Enter, a double click or Watch goes full.
// Other parts use listOf, listChans and liveItems.

const listOf = (id) => (S.user.lists || []).find((l) => l.id === String(id).replace(/^list:/, ''));
// A list shows its channels in your order, numbered 1, 2, 3… so number keys in the player follow it.
const listChans = (l) => chansOf(l ? l.ids : []).map((c, i) => Object.assign(Object.create(c), { num: i + 1 }));
// The channels of the chosen category, before search and sorting.
function liveBase() {
  const cat = S.live.cat;
  if (String(cat).startsWith('list:')) return listChans(listOf(cat));
  if (cat === 'fav') return chansOf(S.user.favorites.live);
  if (cat === 'recent') return chansOf(S.user.recent);
  return cat === 'all' ? S.lists.live : S.lists.live.filter((c) => c.cat === cat);
}
// The same, narrowed to the channel names that match the search field.
function liveItems() {
  const arr = liveBase(), q = norm(S.live.q || '').trim();
  return q ? arr.filter((c) => keyOf(c).includes(q)) : arr;
}

// Sizes of the channel list in CSS pixels; live.css uses the same numbers.
const LV = {
  ROW: 64,        // a row and the gap under it
  ROW_H: 60,
  TILE: 150,      // a tile's height
  TILE_MIN: 204,  // a tile is at least this wide
  GAP: 12,        // between tiles
  PAD: 8,         // left and right of rows and tiles
  TOP: 12,        // above the first row: clear of the fade at the top, and room for a tile that lifts
  END: 30,        // under the last one: the list fades out at the bottom
  REST: 400,      // ms on a row before it tunes, while you move with the arrow keys
  BIG: 1500,      // a longer list goes to the player as a window around the channel
  WIN: 600,
};
const LV_ICON = {
  sort: '<svg viewBox="0 0 24 24"><path d="M7 4v16M3.5 16.5 7 20l3.5-3.5M17 20V4M13.5 7.5 17 4l3.5 3.5"/></svg>',
  none: '<svg viewBox="0 0 24 24"></svg>',
};
// Recordings start and stop outside this screen. Listeners on orbyt cannot be removed, so there is one, and the
// open screen hooks into it.
let liveRecHook = null;
orbyt.on('rec:change', () => { if (liveRecHook) liveRecHook(); });

function Live() {
  const st = S.live;
  const root = h('<div class="view panes live"></div>');
  const FIXED = ['all', 'fav', 'recent'];
  const isList = () => String(st.cat).startsWith('list:');
  // a category that is gone (a deleted list, a category you hid) falls back to everything
  const catThere = () => FIXED.includes(st.cat) || (isList() ? !!listOf(st.cat) : !!((S.catCount || {}).live || {})[st.cat]);
  if (!catThere()) st.cat = 'all';
  if (typeof st.q !== 'string') st.q = '';
  if (st.tab !== 'earlier') st.tab = 'next';

  let layout = pref('live.layout', 'list') === 'grid' ? 'grid' : 'list';
  let sort = pref('live.sort', 'provider'); if (!['provider', 'name', 'number'].includes(sort)) sort = 'provider';
  const previewOn = () => pref('live.preview', true) !== false;
  setRoom('calm');

  // ---------- the three columns ----------
  const extras = () => [
    { id: 'fav', name: 'Favorites', n: chansOf(S.user.favorites.live).length, icon: I.heart },
    { id: 'recent', name: 'Recently watched', n: chansOf(S.user.recent).length, icon: I.clock },
    ...(S.user.lists || []).map((l) => ({ id: 'list:' + l.id, name: l.name, n: chansOf(l.ids).length, icon: I.list, own: true, ctx: (e) => listMenu(e, l) })),
    { id: 'newlist', name: 'New list…', icon: I.plus, action: () => newList(), cls: 'add' },
  ];
  // Is the caret at the start (-1) or the end (1) of a text field, with nothing selected?
  const caretAt = (f, side) => f.selectionStart === f.selectionEnd && f.selectionStart === (side < 0 ? 0 : f.value.length);
  const makePane = () => {
    const p = catPane('live', 'Live TV', st, () => load({ fresh: true }), extras());
    p.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' || e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.target.tagName === 'INPUT' && !e.pad && !caretAt(e.target, 1)) return; // the caret moves inside the search field
      e.preventDefault(); e.stopPropagation(); toList(e);
    });
    return p;
  };
  let pane = makePane();
  const mid = h(`<section class="lv-mid">
    <header class="lv-head">
      <div class="lv-title"><h2 class="cut"></h2><span class="lv-count"></span></div>
      <div class="search-field lv-search">${I.search}<input placeholder="Search channels or what's on…" spellcheck="false" maxlength="80"></div>
      <button class="lv-sort" title="Sort and options" aria-haspopup="menu">${LV_ICON.sort}<span></span></button>
      <div class="seg small lv-layout"><button data-l="list" title="List">${I.list}</button><button data-l="grid" title="Grid">${I.grid}</button></div>
    </header>
    <div class="lv-status" hidden></div>
    <div class="lv-list scroll"><div class="lv-rows"></div></div>
    <div class="lv-empty" hidden></div>
    <div class="lv-num" hidden></div>
  </section>`);
  const stage = h(`<aside class="lv-stage">
    <div class="lv-bezel"><div class="lv-screen"><button class="lv-art" tabindex="-1" title="Watch"></button></div></div>
    <div class="lv-below scroll"></div>
  </aside>`);
  root.append(pane, mid, stage);
  const head = $('.lv-head', mid), titleEl = $('.lv-title h2', mid), countEl = $('.lv-count', mid), input = $('.lv-search input', mid);
  const sortBtn = $('.lv-sort', mid), statusEl = $('.lv-status', mid), listEl = $('.lv-list', mid), rowsEl = $('.lv-rows', mid);
  const emptyEl = $('.lv-empty', mid), numEl = $('.lv-num', mid);
  const screen = $('.lv-screen', stage), art = $('.lv-art', stage), below = $('.lv-below', stage);
  Stage.mount(screen);
  input.value = st.q;

  // ---------- small helpers ----------
  const baseOf = (c) => S.byId.live.get(c.id) || c;
  const isPlaying = (c) => !!(c && S.playing && S.playing.mode === 'live' && S.playing.key === 'live:' + c.id);
  const tvish = (e) => navOn() || !!(e && e.pad);
  const focusEl = (el, e) => { if (!el) return; if (tvish(e)) navFocus(el); else { el.focus({ preventScroll: true }); el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } };
  // Text and tooltips are only written when they change (in Dutch every write is translated again).
  const setText = (el, v) => { if (el && el._v !== v) { el._v = v; el.textContent = v; } };
  const setTip = (el, v) => { if (el && el._t !== v) { el._t = v; if (v) el.title = v; else el.removeAttribute('title'); } };
  const startOfDay = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const blocked = () => modalOpen() || pageOpen() || !$('#search').classList.contains('hidden') || !!(ctxMenu && ctxMenu.isConnected);
  const emptyHtml = (icon, text, action) => `<span class="ic">${icon}</span><p>${text}</p>${action ? `<button class="btn small" data-e="${action[0]}">${action[1]}</button>` : ''}`;
  let lastInput = 'key';
  root.addEventListener('keydown', () => { lastInput = 'key'; }, true);
  root.addEventListener('pointerdown', () => { lastInput = 'mouse'; }, true);
  // A name that is cut off shows in full when you point at it.
  root.addEventListener('mouseover', (e) => {
    const t = e.target.closest ? e.target.closest('.cut, .cut2') : null;
    if (!t || !root.contains(t)) return;
    setTip(t, t.scrollWidth > t.clientWidth + 1 || t.scrollHeight > t.clientHeight + 1 ? t.textContent : '');
  });

  // ---------- which channels, in which order ----------
  let base = [], baseKey = null, items = [], idx = new Map(), hasNums = false;
  let onNow = new Map(); // channel id -> the programme on it right now that matches the search
  const coll = new Intl.Collator(ORBYT_LOCALE, { numeric: true, sensitivity: 'base' });
  const numOf = (c) => (+c.num > 0 ? +c.num : Infinity);
  function sorted(arr) {
    if (sort === 'name') return [...arr].sort((a, b) => coll.compare(a.name || '', b.name || ''));
    if (sort === 'number') return [...arr].sort((a, b) => (numOf(a) - numOf(b)) || 0);
    return arr;
  }
  const catName = () => ({ all: 'All channels', fav: 'Favorite channels', recent: 'Recently watched' })[st.cat] || (listOf(st.cat) || {}).name || (S.cats.live.find((c) => c.id === st.cat) || {}).name || '';
  const orderName = () => (st.cat === 'recent' ? 'Most recent first' : isList() || st.cat === 'fav' ? 'Your order' : 'Provider order');
  const sortName = () => (sort === 'name' ? 'A to Z' : sort === 'number' ? 'Channel number' : orderName());
  const canOrder = () => isList() && !st.q && sort === 'provider' && layout === 'list';
  function drawHead() {
    if (FIXED.includes(st.cat)) titleEl.removeAttribute('translate'); else titleEl.setAttribute('translate', 'no');
    setText(titleEl, catName());
    setText(countEl, items.length.toLocaleString(ORBYT_LOCALE));
    setText($('span', sortBtn), sortName());
    $$('.lv-layout button', mid).forEach((b) => { const on = b.dataset.l === layout; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on); });
    fitHead();
    cancelAnimationFrame(fitRaf); fitRaf = requestAnimationFrame(fitHead); // once more when the words are in your language
  }
  // A long category name leaves little room: the sort button gives up its label before the search field gets too
  // narrow to show its own hint in full.
  let fitRaf = 0, hintText = null, hintW = 0;
  function fitHead() {
    if (!head.offsetWidth) return;
    if (input.placeholder !== hintText) {
      const cs = getComputedStyle(input), ctx = document.createElement('canvas').getContext('2d');
      ctx.font = cs.font;
      hintText = input.placeholder;
      hintW = Math.ceil(ctx.measureText(hintText).width) + (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0) + 1;
    }
    head.classList.remove('tight');
    if (input.clientWidth < hintW) head.classList.add('tight');
  }

  // ---------- the list: only the rows on screen exist ----------
  const els = new Map(); // index -> element
  let cols = 1, tileW = 0, pitch = LV.ROW, listH = 0, listW = 0, selI = -1, selEl = null, laidOut = false;
  let bare = false, lastTop = 0;
  const lineOf = (i) => Math.floor(i / cols);
  function measure() {
    listW = rowsEl.clientWidth; listH = listEl.clientHeight;
    if (layout === 'grid') {
      const inner = Math.max(0, listW - 2 * LV.PAD);
      cols = Math.max(1, Math.floor((inner + LV.GAP) / (LV.TILE_MIN + LV.GAP)));
      tileW = Math.floor((inner - (cols - 1) * LV.GAP) / cols);
      pitch = LV.TILE + LV.GAP;
    } else { cols = 1; tileW = 0; pitch = LV.ROW; }
    rowsEl.style.height = (LV.TOP + Math.ceil(items.length / cols) * pitch + LV.END) + 'px';
  }
  function place(el, i) {
    el.style.top = (LV.TOP + lineOf(i) * pitch) + 'px';
    if (layout === 'grid') { el.style.left = (LV.PAD + (i % cols) * (tileW + LV.GAP)) + 'px'; el.style.width = tileW + 'px'; }
  }
  // What is known about a channel's programmes right now, without asking. null: never asked.
  function progsOf(id) {
    const g = guideCache.get(id);
    if (g && g.list.length && nowOf(g.list)) return g.list;
    const e = epgCache.get(id + ':2');
    if (e) return e.list;
    return g ? g.list : null;
  }
  function nowNext(c) {
    const t = Date.now(), list = progsOf(c.id), hit = onNow.get(c.id);
    const cur = hit && hit.start <= t && hit.end > t ? hit : nowOf(list, t);
    let next = null;
    for (const p of list || []) if (p.start > t && (!cur || p.start >= cur.end - 60000) && (!next || p.start < next.start)) next = p;
    return { known: !!list || !!cur, now: cur, next };
  }
  const marksHtml = (c) => {
    const t = Date.now();
    return `${recOn(c.id) ? '<span class="m rec" title="Recording now"><i></i></span>' : ''}${(S.reminders || []).some((r) => r.channelId === c.id && r.start > t) ? `<span class="m rem" title="Reminder set">${I.bell}</span>` : ''}${isFav('live', c.id) ? `<span class="m fav" title="Favorite">${I.heart}</span>` : ''}`;
  };
  const ON_AIR = '<span class="onair" aria-hidden="true"><i></i><i></i><i></i></span>';
  // A list without channel numbers shows the place in the list: that is what typing a number jumps to.
  function rowHtml(c, noLogo, i) {
    return `<button class="ch" data-id="${esc(c.id)}" tabindex="-1">
      <span class="ch-num"><span class="n">${hasNums ? (c.num ? esc(c.num) : '') : i + 1}</span>${ON_AIR}</span>
      <span class="ch-logo">${noLogo ? `<span class="initials">${initials(c.name)}</span>` : logoHtml(c.logo, c.name)}</span>
      <span class="ch-main">
        <span class="ch-name"><span class="cut" translate="no">${esc(c.name)}</span>${chips({ quality: variantOf(c).quality, archive: c.archive })}</span>
        <span class="ch-on"><span class="ch-now cut" translate="no"></span><span class="ch-left"></span></span>
        <span class="ch-none">No guide information</span>
        <span class="ch-bar"><i></i></span>
      </span>
      <span class="ch-next"><span class="lbl"><span>Up next</span><span class="tm"></span></span><span class="tt cut" translate="no"></span></span>
      <span class="ch-marks"></span>
    </button>`;
  }
  function make(i) {
    const c = items[i];
    let el;
    if (layout === 'grid') {
      if (bare) { el = h('<div class="tile skel ghost"></div>'); el._bare = true; }
      else {
        el = liveTile(c, items);
        el.onclick = null; el.oncontextmenu = null; el.tabIndex = -1; // this screen decides what a click does
        const hd = $('.t-head', el);
        hd.insertBefore(h(`<span class="t-extra"><span class="ch-marks"></span>${ON_AIR}</span>`), $('.num', hd));
        $('b', hd).classList.add('cut');
        $('.t-title', el).classList.add('cut2');
      }
    } else {
      el = h(rowHtml(c, bare, i));
      if (bare) el._bare = true;
      if (canOrder()) el.draggable = true;
    }
    place(el, i);
    paint(el, c, i);
    return el;
  }
  function paint(el, c, i) {
    const on = i === selI;
    el.classList.toggle('sel', on);
    if (el.tagName === 'BUTTON') el.tabIndex = on ? 0 : -1;
    if (on) { el.setAttribute('aria-current', 'true'); selEl = el; if (layout !== 'grid') tintEl(el, c.logo, c.name); } else el.removeAttribute('aria-current');
    el.classList.toggle('playing', isPlaying(c));
    marks(el, c); fill(el, c);
  }
  function marks(el, c) {
    const box = $('.ch-marks', el); if (!box) return;
    const html = marksHtml(c);
    if (el._marks !== html) { el._marks = html; box.innerHTML = html; }
  }
  // What is on now (and next) in a row or a tile. Writes only what changed.
  function fill(el, c) {
    if (layout === 'grid' ? el._bare : false) return;
    const t = Date.now(), nn = nowNext(c), p = nn.now, nx = nn.next;
    el._end = p ? p.end : 0;
    const left = p ? minsLeft(p.end - t) : '';
    const key = (nn.known ? (p ? p.start + '|' + p.title : 'none') : 'wait') + '|' + (nx ? nx.start + '|' + nx.title : '') + (onNow.has(c.id) ? '|hit' : '');
    if (layout === 'grid') {
      if (el._key === key && el._left === left) { const bar = p && $('.bar i', el); if (bar) bar.style.width = pct(p).toFixed(1) + '%'; return; }
      el._key = key; el._left = left;
      el.classList.toggle('wait', !nn.known);
      if (p) return fillTile(el, [p]);
      const tt = $('.t-title', el);
      tt.removeAttribute('translate'); tt.classList.add('quiet'); tt.textContent = nn.known ? 'No guide information' : '';
      $('.t-foot', el).innerHTML = '';
      return;
    }
    if (el._key !== key) {
      el._key = key;
      el.classList.toggle('wait', !nn.known); el.classList.toggle('noepg', nn.known && !p); el.classList.toggle('nonext', !nx); el.classList.toggle('hit', onNow.has(c.id));
      $('.ch-now', el).textContent = p ? p.title : '';
      $('.ch-next .tm', el).textContent = nx ? clock(nx.start) : '';
      $('.ch-next .tt', el).textContent = nx ? nx.title : '';
    }
    setText($('.ch-left', el), left);
    if (p) $('.ch-bar i', el).style.width = pct(p).toFixed(1) + '%';
  }
  function draw() {
    if (!listH || !items.length) return;
    const top = listEl.scrollTop, over = layout === 'grid' ? 1 : 4;
    const a = Math.max(0, Math.floor((top - LV.TOP) / pitch) - over) * cols;
    const b = Math.min(items.length, (Math.floor((top + listH - LV.TOP) / pitch) + 1 + over) * cols) - 1;
    const active = document.activeElement;
    for (const [i, el] of els) if ((i < a || i > b) && el !== active) { el.remove(); els.delete(i); if (el === selEl) selEl = null; }
    let frag = null;
    for (let i = a; i <= b; i++) {
      if (els.has(i)) continue;
      const el = make(i);
      els.set(i, el); (frag || (frag = document.createDocumentFragment())).appendChild(el);
    }
    if (frag) rowsEl.appendChild(frag);
    settle();
  }
  // After the list has been still for a moment: pictures for rows that were drawn in a hurry, and guide data
  // for the rows that are on screen (and only those).
  const pending = new Set(), askedAt = new Map();
  function ask() {
    if (!items.length || !listH || !root.isConnected) return;
    const top = listEl.scrollTop, t = Date.now();
    const a = Math.max(0, Math.floor((top - LV.TOP) / pitch)) * cols, b = Math.min(items.length, (Math.floor((top + listH - LV.TOP) / pitch) + 1) * cols) - 1;
    for (const id of pending) if ((askedAt.get(id) || 0) <= t - 60000) pending.delete(id); // an answer that never came does not block the rest
    for (let i = a; i <= b; i++) {
      const c = items[i]; if (!c) continue;
      const e = epgCache.get(c.id + ':2');
      if ((e && e.until > t) || pending.has(c.id) || (askedAt.get(c.id) || 0) > t - 60000) continue;
      if (pending.size >= 40) break; // the queue is shared with the rest of the app: never flood it
      pending.add(c.id); askedAt.set(c.id, t);
      getEpg(c.id).then(() => {
        pending.delete(c.id);
        if (!root.isConnected) return;
        const j = idx.get(String(c.id)), el = j != null ? els.get(j) : null;
        if (el) fill(el, items[j]);
        if (stageC && stageC.id === c.id) tickStage();
        settle();
      });
    }
  }
  const settle = debounce(() => {
    if (!root.isConnected) return;
    if (bare) {
      bare = false;
      for (const [i, el] of [...els]) {
        if (!el._bare) continue;
        if (layout === 'grid') { const fresh = make(i); el.replaceWith(fresh); els.set(i, fresh); }
        else { el._bare = false; $('.ch-logo', el).innerHTML = logoHtml(items[i].logo, items[i].name); }
      }
    }
    ask();
  }, 110);
  listEl.addEventListener('scroll', () => {
    const top = listEl.scrollTop;
    if (Math.abs(top - lastTop) > listH * 2) bare = true; // flying through the list: draw light rows, fill them in when it stops
    lastTop = top; st.top = top;
    draw();
  }, { passive: true });

  // What is on now stays true: every half minute, and when a programme on screen ends.
  let tickT = 0;
  function tick() {
    clearTimeout(tickT);
    if (!root.isConnected) return;
    const t = Date.now(); let soon = t + 30000;
    for (const [i, el] of els) {
      const c = items[i]; if (!c || el._bare) continue;
      fill(el, c); marks(el, c);
      if (el._end > t && el._end < soon) soon = el._end;
    }
    const end = tickStage();
    if (end > t && end < soon) soon = end;
    ask();
    tickT = setTimeout(tick, Math.max(1000, soon - t + 400));
  }

  // ---------- selecting, tuning, watching ----------
  function reveal(i, center) {
    if (i < 0 || !listH) return;
    const y = LV.TOP + lineOf(i) * pitch, hgt = layout === 'grid' ? LV.TILE : LV.ROW_H, top = listEl.scrollTop;
    let to = top;
    if (center) to = y - (listH - hgt) / 2;
    else if (y < top + 6) to = y - 10;
    else if (y + hgt > top + listH - LV.END + 2) to = y + hgt - listH + LV.END;
    to = Math.max(0, Math.min(to, rowsEl.offsetHeight - listH));
    if (Math.abs(to - top) > .5) { listEl.scrollTop = to; lastTop = listEl.scrollTop; st.top = lastTop; }
    draw();
  }
  function select(i, o = {}) {
    const c = items[i]; if (!c) return;
    const changed = st.sel !== c.id || selI !== i;
    const was = selEl;
    st.sel = c.id; selI = i;
    if (o.reveal !== false) reveal(i, o.center);
    const el = els.get(i);
    if (was && was !== el) { was.classList.remove('sel'); was.removeAttribute('aria-current'); if (was.tagName === 'BUTTON') was.tabIndex = -1; selEl = null; }
    if (el) paint(el, c, i);
    if (changed || o.force) { if (!stageC || stageC.id !== c.id) st.tab = 'next'; showChannel(); }
  }
  function focusRow(i, e) {
    if (i < 0 || i >= items.length) return;
    reveal(i);
    const el = els.get(i); if (!el || el._bare) return;
    if (tvish(e)) navFocus(el); else el.focus({ preventScroll: true });
  }
  // The player gets the channels around the one you start, so zapping there follows this list.
  // A very long list goes as a window: sending 30,000 channels on every zap is slow.
  function around(i) {
    if (items.length <= LV.BIG) return { list: items, index: i };
    const a = Math.max(0, i - LV.WIN);
    return { list: items.slice(a, i + LV.WIN + 1), index: i - a };
  }
  let lastTune = null, wantFull = null, restT = 0;
  // The counts on the left that change while you are here: favourites, and what you watched.
  function syncCounts() {
    const put = (id, n) => { const el = $(`.cat[data-id="${id}"] .n`, pane); if (el) setText(el, n.toLocaleString(ORBYT_LOCALE)); };
    put('fav', chansOf(S.user.favorites.live).length); put('recent', chansOf(S.user.recent).length);
  }
  function tuneNow(i) {
    const c = items[i]; if (!c || isPlaying(c)) return;
    lastTune = { id: c.id, t: Date.now() };
    const w = around(i);
    tune(w.list, w.index);
    syncCounts();
  }
  // Full picture. Never starts a channel twice: when it is already on its way, it grows as soon as it plays.
  function watch(i) {
    const c = items[i]; if (!c) return;
    clearTimeout(restT);
    if (isPlaying(c)) return Stage.expand();
    if (lastTune && lastTune.id === c.id && Date.now() - lastTune.t < 2500) { wantFull = { id: c.id, t: Date.now() }; return; }
    lastTune = { id: c.id, t: Date.now() }; wantFull = null;
    const w = around(i);
    playChannel(w.list, w.index);
    syncCounts();
  }
  function watchCur() {
    if (selI >= 0 && stageC && items[selI] && items[selI].id === stageC.id) return watch(selI);
    if (!stageC) return;
    if (isPlaying(stageC)) return Stage.expand();
    playOne(baseOf(stageC));
  }
  rowsEl.addEventListener('click', (e) => {
    const el = e.target.closest('.ch, .tile'), i = el ? idx.get(el.dataset.id) : null;
    if (i == null) return;
    clearTimeout(restT);
    select(i, { reveal: false });
    if (e.detail > 1) return; // the second click of a double click: dblclick takes over
    if (previewOn()) tuneNow(i);
  });
  rowsEl.addEventListener('dblclick', (e) => {
    const el = e.target.closest('.ch, .tile'), i = el ? idx.get(el.dataset.id) : null;
    if (i == null) return;
    e.preventDefault();
    select(i, { reveal: false });
    watch(i);
  });
  // Focus and selection are one thing here: the row you are on is the row the stage shows.
  rowsEl.addEventListener('focusin', (e) => {
    const el = e.target.closest('.ch, .tile'), i = el ? idx.get(el.dataset.id) : null;
    if (i != null && i !== selI) select(i, { reveal: false });
  });
  art.onclick = () => watchCur();

  // ---------- the stage: the picture, the channel, what is on ----------
  let stageC = null, guideSeq = 0, guideAsked = null, guideSig = '';
  const dayRange = (c) => {
    const d0 = startOfDay(Date.now());
    return { d0, from: d0 - (c.archive ? Math.min(Math.max(1, +c.archiveDays || 1), 2) : 0) * 864e5, to: d0 + 2 * 864e5 };
  };
  // The programmes of the stage's channel as far as they are known now. null: still loading.
  function guideList(c) {
    const g = guideCache.get(c.id), e12 = epgCache.get(c.id + ':12'), e2 = epgCache.get(c.id + ':2');
    if (g && g.list.length && nowOf(g.list)) return g.list;
    if (e12 && e12.list.length) return e12.list;
    if (g && g.list.length) return g.list;
    if (e2 && e2.list.length) return e2.list;
    return guideAsked === c.id || (g && e12) ? [] : null;
  }
  const nextOf = (c) => { const t = Date.now(); let n = null; for (const p of guideList(c) || []) if (p.start > t && (!n || p.start < n.start)) n = p; return n; };
  const dayLabel = (t, d0) => {
    const d = Math.round((startOfDay(t) - d0) / 864e5);
    if (d === 0) return '<span>Today</span>';
    if (d === 1) return '<span>Tomorrow</span>';
    if (d === -1) return '<span>Yesterday</span>';
    return `<span translate="no">${esc(new Date(t).toLocaleDateString(ORBYT_LOCALE, { weekday: 'long', day: 'numeric', month: 'long' }))}</span>`;
  };
  function progHtml(c, p, t) {
    const future = p.start > t;
    if (!future) return `<div class="prog past" data-s="${p.start}">
      <button class="prog-main" data-g="play" title="Watch from the archive"><span class="tm">${clock(p.start)}</span><span class="tt cut2" translate="no">${esc(p.title)}</span><span class="go">${I.play}</span></button>
      <button class="prog-btn" data-g="arch" title="Record from the archive">${I.rec}</button></div>`;
    const rem = hasReminder(c.id, p.start), rec = recScheduled(c.id, p.start);
    return `<div class="prog" data-s="${p.start}">
      <button class="prog-main" data-g="info"><span class="tm">${clock(p.start)}</span><span class="tt cut2" translate="no">${esc(p.title)}</span></button>
      <button class="prog-btn rem${rem ? ' on' : ''}" data-g="rem" aria-pressed="${rem}" title="${rem ? 'Remove reminder' : 'Remind me'}">${I.bell}</button>
      <button class="prog-btn rec${rec ? ' on' : ''}" data-g="rec" aria-pressed="${rec}" title="${rec ? 'Cancel recording' : 'Record'}">${I.rec}</button></div>`;
  }
  function drawGuide() {
    const c = stageC, box = $('.lv-guide', below); if (!c || !box) return;
    const list = guideList(c), t = Date.now(), { d0 } = dayRange(c);
    if (list == null) {
      guideSig = 'wait';
      box.innerHTML = `<div class="lv-skel" aria-hidden="true"><i class="skel a"></i><i class="skel b"></i><i class="skel c"></i><i class="skel d"></i><i class="skel e"></i><i class="skel e"></i><i class="skel e"></i></div>`;
      return;
    }
    if (!list.length) {
      guideSig = 'none';
      box.innerHTML = `<div class="lv-empty in-stage">${emptyHtml(I.calendar, guideFailed.has(String(c.id)) ? 'The guide did not answer for this channel.' : 'There is no guide information for this channel.', ['retry', 'Try again'])}</div>`;
      return;
    }
    const cur = nowOf(list, t);
    const later = list.filter((p) => p.start > t).sort((a, b) => a.start - b.start);
    const tab = c.archive && st.tab === 'earlier' ? 'earlier' : 'next';
    let html = cur ? `<section class="lv-now" data-s="${cur.start}">
        <div class="top"><span class="chip live">Now</span><span class="tm">${clock(cur.start)} – ${clock(cur.end)}</span><span class="left"></span></div>
        <h3 class="cut2" translate="no">${esc(cur.title)}</h3>
        <div class="bar"><i style="width:${pct(cur).toFixed(1)}%"></i></div>
        ${cur.desc ? `<button class="lv-desc" data-g="desc" aria-expanded="false"><span class="cut3" translate="no">${esc(cur.desc)}</span></button>` : ''}
        ${c.archive ? `<div class="acts"><button class="btn small" data-g="restart" title="Watch this programme from the start">${I.startOver}<span>Start over</span></button></div>` : ''}
      </section>` : `<section class="lv-now none"><div class="top"><span class="chip">Now</span></div><p>The guide has nothing for this moment.</p></section>`;
    if (c.archive) html += `<div class="seg small lv-tabs"><button data-g="tab" data-tab="next" class="${tab === 'next' ? 'active' : ''}" aria-pressed="${tab === 'next'}">Coming up</button><button data-g="tab" data-tab="earlier" class="${tab === 'earlier' ? 'active' : ''}" aria-pressed="${tab === 'earlier'}">Earlier</button></div>`;
    if (tab === 'next') {
      if (later.length) html += `<h4 class="lv-day"><span>Up next</span></h4>${progHtml(c, later[0], t)}`;
      let day = null;
      for (const p of later.slice(1, 80)) {
        const d = startOfDay(p.start);
        if (d !== day) { day = d; html += `<h4 class="lv-day">${dayLabel(p.start, d0)}</h4>`; }
        html += progHtml(c, p, t);
      }
      if (!later.length) html += '<p class="lv-quiet">The guide does not say what comes after this.</p>';
    } else {
      const since = t - Math.max(1, +c.archiveDays || 1) * 864e5;
      const past = list.filter((p) => p.end <= t && p.start >= since).sort((a, b) => b.start - a.start).slice(0, 80);
      let day = null;
      for (const p of past) {
        const d = startOfDay(p.start);
        if (d !== day) { day = d; html += `<h4 class="lv-day">${dayLabel(p.start, d0)}</h4>`; }
        html += progHtml(c, p, t);
      }
      if (!past.length) html += '<p class="lv-quiet">The guide has nothing earlier for this channel.</p>';
    }
    guideSig = (cur ? cur.start : 0) + '|' + list.length + '|' + (list[0] ? list[0].start : 0) + '|' + tab;
    box.innerHTML = html;
    const desc = $('.lv-desc', box);
    if (desc) requestAnimationFrame(() => { const s = desc.firstElementChild; if (s && desc.isConnected && s.scrollHeight <= s.clientHeight + 1) { desc.tabIndex = -1; desc.classList.add('fits'); } });
    tickStage();
  }
  // Draws the guide again without losing your place in it.
  function redrawGuide() {
    const a = document.activeElement, row = a && below.contains(a) ? a.closest('.prog') : null;
    const key = a && below.contains(a) && a.dataset.g ? [row ? row.dataset.s : '', a.dataset.g, a.dataset.tab || ''] : null;
    const top = below.scrollTop;
    drawGuide();
    below.scrollTop = top;
    if (!key) return;
    const scope = key[0] ? $(`.prog[data-s="${key[0]}"]`, below) : below;
    const el = scope && $(`[data-g="${key[1]}"]${key[2] ? `[data-tab="${key[2]}"]` : ''}`, scope);
    if (el) { if (navOn()) navFocus(el); else el.focus({ preventScroll: true }); }
  }
  async function loadGuide(c) {
    const seq = ++guideSeq, { from, to } = dayRange(c);
    let list = [];
    try { list = (await guideFor([c.id], from, to))[c.id] || []; } catch {}
    if (seq !== guideSeq || !root.isConnected) return;
    if (!nowOf(list)) { // the big guide knows nothing about this moment: ask the channel itself
      try { await getEpg(c.id, 12); } catch {}
      if (seq !== guideSeq || !root.isConnected) return;
    }
    if (!stageC || stageC.id !== c.id) return;
    guideAsked = c.id;
    const before = guideSig, lst = guideList(c) || [], cur = nowOf(lst);
    const sig = !lst.length ? 'none' : (cur ? cur.start : 0) + '|' + lst.length + '|' + (lst[0] ? lst[0].start : 0) + '|' + (c.archive && st.tab === 'earlier' ? 'earlier' : 'next');
    if (sig !== before) redrawGuide();
    paintActs();
    const i = idx.get(String(c.id)), el = i != null ? els.get(i) : null;
    if (el) fill(el, items[i]); // the row says the same as the stage
  }
  // The slow part of showing a channel waits until you rest on it: its colour, the room's light, its guide.
  const stageSettle = debounce(() => {
    const c = stageC; if (!c || !root.isConnected) return;
    tintOf(c.logo, c.name).then((t) => {
      if (stageC !== c || !root.isConnected) return;
      stage.style.setProperty('--c', css3(t));
      if (!pageOpen()) ambientFrom(t);
    });
    loadGuide(c);
  }, 220);
  function showChannel() {
    const c = (selI >= 0 && items[selI]) || (st.sel != null ? S.byId.live.get(st.sel) : null) || null;
    const same = stageC && c && stageC.id === c.id;
    stageC = c;
    stage.classList.toggle('none', !c);
    if (!c) {
      art.innerHTML = ''; art.disabled = true;
      below.innerHTML = `<div class="lv-empty in-stage">${emptyHtml(I.tv, 'Pick a channel to see what is on.')}</div>`;
      return;
    }
    if (same && $('.lv-info', below)) { paintPlaying(); paintActs(); return; }
    guideAsked = null; guideSig = '';
    art.disabled = false;
    stage.style.setProperty('--c', css3(tintNow(c.logo, c.name)));
    art.innerHTML = `<span class="lv-art-logo">${logoHtml(c.logo, c.name)}</span><span class="lv-art-play">${I.play}</span>`;
    const v = variantOf(c), q = (x) => `${x.quality || 'Standard'}${x.backup ? ' (backup)' : ''}`;
    const days = +c.archiveDays || 0;
    below.innerHTML = `<button class="lv-other" hidden></button>
      <div class="lv-info">
        <div class="lv-name">${ON_AIR}<h2 class="cut2" translate="no">${esc(c.name)}</h2></div>
        <div class="lv-meta">${baseOf(c).num ? `<span class="mi">Channel ${esc(baseOf(c).num)}</span>` : ''}${c.archive ? `<span class="mi">${days ? `Catch-up ${days} day${days === 1 ? '' : 's'}` : 'Catch-up'}</span>` : ''}${c.variants && c.variants.length > 1 ? `<button class="lv-q" title="Quality" aria-haspopup="menu"><span>${esc(q(v))}</span>${I.chevR}</button>` : chips({ quality: v.quality })}</div>
      </div>
      <div class="lv-actions">
        <button class="btn primary big lv-watch"></button>
        <div class="lv-acts">
          <button class="lv-act" data-a="fav" aria-pressed="false" title="Favorite">${I.heart}<span>Favorite</span></button>
          <button class="lv-act" data-a="rec" aria-pressed="false">${I.rec}<span>Record</span></button>
          <button class="lv-act" data-a="rem" aria-pressed="false">${I.bell}<span>Remind</span></button>
          <button class="lv-act" data-a="multi" title="Watch in multiview, with up to three more channels">${I.multi}<span>Multiview</span></button>
          <button class="lv-act" data-a="more" title="More for this channel" aria-haspopup="menu">${I.dots}<span>More</span></button>
        </div>
      </div>
      <div class="lv-guide"></div>`;
    below.scrollTop = 0;
    paintPlaying(); drawGuide(); paintActs();
    stageSettle();
  }
  // Which channel plays: the marks in the list, the Watch button, and a way back to it when you look at another one.
  function paintPlaying() {
    for (const [i, el] of els) { const c = items[i]; if (c) el.classList.toggle('playing', isPlaying(c)); }
    const c = stageC; if (!c) return;
    const on = isPlaying(c), w = $('.lv-watch', below);
    stage.classList.toggle('playing', on);
    if (w && w._on !== on) { w._on = on; w.innerHTML = on ? `${I.expand}<span>Full screen</span>` : `${I.play}<span>Watch</span>`; }
    const o = $('.lv-other', below); if (!o) return;
    // another channel is playing: say which, unless it sits in a category that is locked or hidden now
    let p = S.playing && S.playing.mode === 'live' && !on ? S.playing : null;
    if (p) { const id = String(p.key).slice(5); if (!S.byId.live.has(id) && !S.byId.live.has(+id)) p = null; }
    o.hidden = !p;
    if (p && o._k !== p.key) { o._k = p.key; o.innerHTML = `<span class="live-dot"></span><span class="l">Playing now</span><b class="cut" translate="no">${esc(p.title || '')}</b>${I.chevR}`; }
  }
  function paintActs() {
    const c = stageC, fav = c && $('[data-a="fav"]', below); if (!fav) return;
    const rec = $('[data-a="rec"]', below), rem = $('[data-a="rem"]', below);
    const f = isFav('live', c.id), r = !!recOn(c.id), nx = nextOf(c), set = !!(nx && hasReminder(c.id, nx.start));
    fav.classList.toggle('on', f); fav.setAttribute('aria-pressed', f);
    rec.classList.toggle('on', r); rec.setAttribute('aria-pressed', r);
    setText($('span', rec), r ? 'Recording' : 'Record'); setTip(rec, r ? 'Stop recording' : 'Record what\'s on now');
    rem.disabled = !nx; rem.classList.toggle('on', set); rem.setAttribute('aria-pressed', set);
    setTip(rem, !nx ? 'The next programme is not known yet' : set ? 'Remove reminder' : 'Remind me when the next programme starts');
  }
  // Keeps the Now card true. Returns when the programme on it ends.
  function tickStage() {
    const c = stageC; if (!c) return 0;
    const list = guideList(c), t = Date.now(), cur = nowOf(list, t), card = $('.lv-now', below);
    const g = guideCache.get(c.id);
    if (guideAsked === c.id && (!g || g.until <= t)) stageSettle(); // the guide got old: ask again, quietly
    if (!card) return 0;
    if (String(cur ? cur.start : '') !== (card.dataset.s || '')) { redrawGuide(); paintActs(); return cur ? cur.end : 0; }
    if (!cur) return 0;
    setText($('.left', card), minsLeft(cur.end - t));
    $('.bar i', card).style.width = pct(cur).toFixed(1) + '%';
    return cur.end;
  }
  // Marks that can change from a dialog or a menu: reminders, recordings, favourites.
  function syncMarks() {
    for (const [i, el] of els) { const c = items[i]; if (c && !el._bare) marks(el, c); }
    const c = stageC; if (!c) return;
    paintActs();
    for (const row of $$('.prog:not(.past)', below)) {
      const s = +row.dataset.s, rem = hasReminder(c.id, s), rec = recScheduled(c.id, s);
      const b1 = $('[data-g="rem"]', row), b2 = $('[data-g="rec"]', row);
      if (b1) { b1.classList.toggle('on', rem); b1.setAttribute('aria-pressed', rem); b1.title = rem ? 'Remove reminder' : 'Remind me'; }
      if (b2) { b2.classList.toggle('on', rec); b2.setAttribute('aria-pressed', rec); b2.title = rec ? 'Cancel recording' : 'Record'; }
    }
  }

  // ---------- menus ----------
  // A menu takes the focus when it was opened with the keyboard and gives it back when it closes.
  function tendMenu(back, how) {
    const m = ctxMenu; if (!m || !m.isConnected) return;
    const btns = () => $$('button:not([disabled])', m);
    const first = btns()[0];
    if (first && how === 'button' && lastInput === 'key') { if (navOn()) navFocus(first); else first.focus(); }
    else if (first && how === 'key' && !navOn()) first.focus(); // in TV mode the app moves into the menu itself
    if (!m.getAttribute('role')) m.addEventListener('keydown', (e) => { // a menu built elsewhere has no keys of its own
      if (navOn()) return;
      const all = btns(), i = all.indexOf(document.activeElement);
      const to = e.key === 'ArrowDown' ? all[i + 1] || all[0] : e.key === 'ArrowUp' ? all[i - 1] || all[all.length - 1] : e.key === 'Home' ? all[0] : e.key === 'End' ? all[all.length - 1] : null;
      if (to) { e.preventDefault(); e.stopPropagation(); to.focus(); }
      else if (e.key === 'Tab') { e.preventDefault(); closeCtx(); }
    });
    const mo = new MutationObserver(() => {
      if (m.isConnected) return;
      mo.disconnect();
      if (!root.isConnected || modalOpen() || pageOpen()) return;
      const a = document.activeElement;
      if (a && a !== document.body && a.isConnected) return;
      const to = back && back.isConnected ? back : selEl;
      if (to && to.isConnected) { if (navOn()) navFocus(to); else to.focus({ preventScroll: true }); }
    });
    mo.observe(document.body, { childList: true });
  }
  // After a change to your lists: the counts on the left and the list itself, without leaving your place.
  function refresh() {
    if (!root.isConnected) return;
    if (!catThere()) st.cat = 'all';
    const p = makePane(); pane.replaceWith(p); pane = p;
    load({ fresh: true, keep: true });
  }
  function channelMenuAt(c, x, y, how, back) {
    channelMenu({ preventDefault() {}, clientX: x, clientY: y }, baseOf(c), isList() ? listOf(st.cat) : null, refresh);
    tendMenu(back || document.activeElement, how);
  }
  rowsEl.addEventListener('contextmenu', (e) => {
    const el = e.target.closest('.ch, .tile'), i = el ? idx.get(el.dataset.id) : null;
    if (i == null) return;
    e.preventDefault();
    select(i, { reveal: false });
    const r = el.getBoundingClientRect(), key = lastInput === 'key';
    const at = e.clientX || e.clientY ? [e.clientX, e.clientY] : [r.left + Math.min(r.width / 2, 160), r.top + r.height / 2];
    channelMenuAt(items[i], at[0], at[1], key ? 'key' : 'mouse', el);
  });
  function pickMenu(btn, list) {
    const r = btn.getBoundingClientRect();
    openMenu({ x: r.left, y: r.bottom + 6 }, list);
    const m = ctxMenu.getBoundingClientRect(); // a menu near an edge stays inside the window
    if (m.right > innerWidth - 8) ctxMenu.style.left = Math.max(8, innerWidth - m.width - 8) + 'px';
    if (m.bottom > innerHeight - 8) ctxMenu.style.top = Math.max(8, r.top - 6 - m.height >= 8 ? r.top - 6 - m.height : innerHeight - m.height - 8) + 'px';
    tendMenu(btn, 'button');
  }
  sortBtn.onclick = () => {
    const opt = (id, label) => ({ label, icon: sort === id ? I.check : LV_ICON.none, run: () => { sort = id; setPref('live.sort', id); load({ fresh: true }); } });
    pickMenu(sortBtn, [{ head: 'Sort' }, opt('provider', orderName()), opt('name', 'A to Z'), opt('number', 'Channel number'), { sep: true },
      { label: 'Play a channel when you select it', icon: previewOn() ? I.check : LV_ICON.none, run: () => setPref('live.preview', !previewOn()) }]);
  };
  $$('.lv-layout button', mid).forEach((b) => { b.onclick = () => {
    if (layout === b.dataset.l) return;
    layout = b.dataset.l; setPref('live.layout', layout);
    rowsEl.dataset.layout = layout;
    clearRows(); drawHead(); measure(); reveal(selI, true); draw();
  }; });

  // ---------- what the buttons on the stage side do ----------
  const progAt = (el) => { const row = el.closest('.prog, .lv-now'), s = row ? +row.dataset.s : 0; return (guideList(stageC) || []).find((p) => p.start === s) || null; };
  below.addEventListener('click', async (e) => {
    const c = stageC, b = e.target.closest('button'); if (!c || !b || !below.contains(b)) return;
    if (b.dataset.e === 'retry') { guideCache.delete(c.id); epgCache.delete(c.id + ':12'); epgCache.delete(c.id + ':2'); askedAt.delete(c.id); guideAsked = null; drawGuide(); loadGuide(c); return; }
    if (b.classList.contains('lv-watch')) return watchCur();
    if (b.classList.contains('lv-other')) return toPlaying();
    if (b.classList.contains('lv-q')) return qualityMenu(c, b);
    const a = b.dataset.a, g = b.dataset.g;
    if (a === 'fav') {
      await toggleFav('live', c.id);
      if (!root.isConnected) return;
      syncCounts();
      // in Favorites a channel you just added shows up at once; one you removed stays until you leave, so you can undo it
      if (st.cat === 'fav' && isFav('live', c.id) && idx.get(String(c.id)) == null) { st.sel = c.id; load({ fresh: true, keep: true }); }
      syncMarks();
    } else if (a === 'rec') { await recordNow(baseOf(c)); await loadRecs(); if (root.isConnected) syncMarks(); }
    else if (a === 'rem') { const nx = nextOf(c); if (nx) { await toggleReminder(c, nx); if (root.isConnected) syncMarks(); } }
    else if (a === 'multi') openMulti([baseOf(c)]);
    else if (a === 'more') { const r = b.getBoundingClientRect(); channelMenuAt(c, r.left, r.bottom + 6, 'button', b); }
    else if (g === 'tab') { st.tab = b.dataset.tab === 'earlier' ? 'earlier' : 'next'; redrawGuide(); }
    else if (g === 'desc') { const open = b.classList.toggle('open'); b.setAttribute('aria-expanded', open); }
    else if (g) {
      const p = progAt(b); if (!p) return;
      if (g === 'restart' || g === 'play') playCatchup(baseOf(c), p); // the channel itself, not the numbered copy a list shows
      else if (g === 'info') progModal(c, p, selI >= 0 && items[selI] === c ? around(selI).list : undefined);
      else if (g === 'arch') recordArchive(c, p);
      else if (g === 'rem') { await toggleReminder(c, p); if (root.isConnected) syncMarks(); }
      else if (g === 'rec') { await toggleSchedule(c, p); if (root.isConnected) syncMarks(); }
    }
  });
  function qualityMenu(c, btn) {
    const cur = variantOf(c);
    pickMenu(btn, [{ head: 'Quality' }, ...c.variants.map((v) => ({
      label: `${v.quality || 'Standard'}${v.backup ? ' (backup)' : ''}`, icon: v === cur ? I.check : LV_ICON.none,
      run: async () => {
        S.user.prefs = await orbyt.setPref('q:' + c.id, v.id === c.variants[0].id ? null : v.id);
        if (!root.isConnected) return;
        const i = idx.get(String(c.id)), el = i != null ? els.get(i) : null;
        if (el && layout !== 'grid') { const nm = $('.ch-name', el); if (nm) nm.innerHTML = `<span class="cut" translate="no">${esc(c.name)}</span>${chips({ quality: variantOf(c).quality, archive: c.archive })}`; }
        const was = isPlaying(c);
        if (stageC && stageC.id === c.id) { stageC = null; showChannel(); }
        const back = $('.lv-q', below); if (back && lastInput === 'key') focusEl(back);
        // the picture follows the choice when this channel is the one you are watching
        if (was && i != null) { const w = around(i); lastTune = { id: c.id, t: Date.now() }; (Stage.docked ? tune : playChannel)(w.list, w.index); }
      },
    }))]);
  }
  // "Playing now" on the stage brings you back to the channel that plays.
  function toPlaying() {
    const id = S.playing && S.playing.mode === 'live' ? String(S.playing.key).slice(5) : null; if (id == null) return;
    let i = idx.get(id);
    if (i == null) {
      const c = S.lists.live.find((x) => String(x.id) === id); if (!c) return;
      st.cat = 'all'; st.q = ''; input.value = ''; st.sel = c.id; refresh(); i = idx.get(id);
    }
    if (i != null) { select(i, { center: true }); focusRow(i); }
  }

  // ---------- keys: one mechanism for the keyboard, TV mode, a remote and a gamepad ----------
  const toPane = (e) => focusEl($('.cat.active', pane) || $('.cat', pane), e);
  const toStage = (e) => focusEl($('.lv-watch', below) || $('button:not([disabled]):not([tabindex="-1"])', below), e);
  const toList = (e) => { if (selI >= 0) focusRow(selI, e); else focusEl($('.lv-empty:not([hidden]) button', mid) || input, e); };
  // Moving through channels: the row you land on is selected at once and tunes when you rest on it.
  function moveTo(i, e) {
    focusRow(i, e);
    clearTimeout(restT);
    if (previewOn()) restT = setTimeout(() => { if (root.isConnected && selI === i && els.get(i) === document.activeElement && !blocked()) tuneNow(i); }, LV.REST);
  }
  listEl.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey) return;
    const el = e.target.closest ? e.target.closest('.ch, .tile') : null, i = el ? idx.get(el.dataset.id) : null;
    if (i == null) return;
    const k = e.key, n = items.length, page = Math.max(1, Math.floor(listH / pitch)) * cols;
    const mine = () => { e.preventDefault(); e.stopPropagation(); };
    if (e.altKey) { if ((k === 'ArrowUp' || k === 'ArrowDown') && canOrder()) { mine(); nudge(i, k === 'ArrowUp' ? -1 : 1); } return; }
    let to = -1;
    if (k === 'Enter') { mine(); watch(i); return; }
    if (k === 'ArrowDown') { mine(); to = i + cols < n ? i + cols : lineOf(i) < lineOf(n - 1) ? n - 1 : -1; }
    else if (k === 'ArrowUp') { mine(); if (i - cols >= 0) to = i - cols; else { focusEl(input, e); return; } }
    else if (k === 'ArrowLeft') { mine(); if (cols > 1 && i % cols) to = i - 1; else { toPane(e); return; } }
    else if (k === 'ArrowRight') { mine(); if (cols > 1 && i % cols < cols - 1 && i + 1 < n) to = i + 1; else { toStage(e); return; } }
    else if (k === 'Home') { mine(); to = 0; }
    else if (k === 'End') { mine(); to = n - 1; }
    else if (k === 'PageDown') { mine(); to = Math.min(n - 1, i + page); }
    else if (k === 'PageUp') { mine(); to = Math.max(0, i - page); }
    if (to >= 0 && to !== i) moveTo(to, e);
  });
  // The nearest control in a direction, inside one part of the screen.
  function nearest(scope, from, dir) {
    const a = from.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2, flat = dir === 'left' || dir === 'right';
    let best = null, score = Infinity;
    for (const el of scope.querySelectorAll('button:not([disabled]):not([tabindex="-1"]):not([hidden]), input')) {
      if (el === from) continue;
      const b = el.getBoundingClientRect(); if (b.width < 4 || b.height < 4) continue;
      const bx = b.left + b.width / 2, by = b.top + b.height / 2;
      if (dir === 'down' ? by <= ay + 2 : dir === 'up' ? by >= ay - 2 : dir === 'right' ? bx <= ax + 2 : bx >= ax - 2) continue;
      const main = dir === 'down' ? b.top - a.bottom : dir === 'up' ? a.top - b.bottom : dir === 'right' ? b.left - a.right : a.left - b.right;
      const side = flat ? Math.max(0, b.top - a.bottom, a.top - b.bottom) : Math.max(0, b.left - a.right, a.left - b.right);
      if (flat && side > 6) continue; // sideways stays on the same line
      const s = Math.max(-8, main) + side * 4 + Math.abs(flat ? b.top - a.top : b.left - a.left) * .05; // of equals, the one that lines up
      if (s < score) { score = s; best = el; }
    }
    return best;
  }
  const DIRS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
  stage.addEventListener('keydown', (e) => {
    const dir = DIRS[e.key], from = document.activeElement;
    if (!dir || e.ctrlKey || e.altKey || e.metaKey || !stage.contains(from)) return;
    const to = nearest(stage, from, dir);
    if (to) { e.preventDefault(); e.stopPropagation(); focusEl(to, e); }
    else if (dir === 'left') { e.preventDefault(); e.stopPropagation(); toList(e); }
  });
  head.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const k = e.key, mine = () => { e.preventDefault(); e.stopPropagation(); };
    if (e.target === input) {
      if (k === 'Escape' && input.value) { mine(); input.value = ''; setQuery(''); }
      else if (k === 'ArrowDown' || k === 'Enter') { mine(); setQuery(input.value.trim()); toList(e); }
      else if (k === 'ArrowLeft' && (e.pad || caretAt(input, -1))) { mine(); toPane(e); }
      else if (k === 'ArrowRight' && (e.pad || caretAt(input, 1))) { mine(); focusEl(sortBtn, e); }
      return;
    }
    const dir = DIRS[k]; if (!dir || dir === 'up') return;
    if (dir === 'down') { mine(); toList(e); return; }
    const to = nearest(head, e.target, dir);
    mine();
    if (to) focusEl(to, e); else if (dir === 'left') toPane(e); else toStage(e);
  });
  emptyEl.addEventListener('keydown', (e) => {
    const dir = DIRS[e.key]; if (!dir || e.ctrlKey || e.altKey || e.metaKey) return;
    e.preventDefault(); e.stopPropagation();
    if (dir === 'left') toPane(e); else if (dir === 'right') toStage(e); else if (dir === 'up') focusEl(input, e);
  });

  // Typing a channel number jumps to that channel; "/" goes to the search field.
  let numBuf = '', numT = 0;
  function numFind(n) {
    let i = hasNums ? items.findIndex((c) => +c.num === n) : n - 1;
    if (i >= 0 && i < items.length) return { i, c: items[i] };
    const c = S.lists.live.find((x) => +x.num === n);
    return c ? { c, all: true } : null;
  }
  const numHide = () => { numBuf = ''; numEl.hidden = true; numEl.classList.remove('miss'); };
  // While you type: the number, and the channel it would be. Only when you stop does it say there is none.
  function numShow(done) {
    const hit = numFind(+numBuf);
    numEl.hidden = false; numEl.classList.toggle('miss', !!done && !hit);
    numEl.innerHTML = `<b>${esc(numBuf)}</b>${hit ? `<span class="cut" translate="no">${esc(hit.c.name)}</span>` : done ? `<span>There is no channel ${esc(+numBuf)}</span>` : ''}`;
  }
  function numGo() {
    clearTimeout(numT);
    const hit = numBuf ? numFind(+numBuf) : null;
    if (!hit) { if (numBuf) numShow(true); numBuf = ''; numT = setTimeout(numHide, 1500); return; }
    numHide();
    if (hit.all) { st.cat = 'all'; st.q = ''; input.value = ''; st.sel = hit.c.id; refresh(); }
    const i = idx.get(String(hit.c.id)); if (i == null) return;
    select(i, { center: true }); focusRow(i);
    if (previewOn()) tuneNow(i);
  }
  function onKey(e) {
    if (!root.isConnected || e.ctrlKey || e.altKey || e.metaKey || blocked()) return;
    const t = e.target, typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
    if (typing) return;
    const mine = () => { e.preventDefault(); e.stopPropagation(); };
    if (e.key === '/') { mine(); numHide(); input.focus(); input.select(); return; }
    if (/^[0-9]$/.test(e.key)) {
      mine();
      if (numBuf.length >= 5 || (!numBuf && e.key === '0')) return;
      numBuf += e.key; numShow();
      clearTimeout(numT); numT = setTimeout(numGo, 1100);
      return;
    }
    if (!numBuf) return;
    if (e.key === 'Enter') { mine(); numGo(); }
    else if (e.key === 'Backspace') { mine(); numBuf = numBuf.slice(0, -1); clearTimeout(numT); if (numBuf) { numShow(); numT = setTimeout(numGo, 1100); } else numHide(); }
    else if (e.key === 'Escape') { mine(); clearTimeout(numT); numHide(); }
  }
  window.addEventListener('keydown', onKey, true);

  // ---------- your own order inside a list: drag a row, or Alt with up and down ----------
  async function reorder(from, to) {
    const l = listOf(st.cat); if (!l || from === to || from < 0 || to < 0) return;
    const shown = items.map((c) => c.id), moved = shown.splice(from, 1)[0];
    shown.splice(to, 0, moved);
    const seen = new Set(shown);
    // ids the list holds but you cannot see now (a hidden category) keep their place at the end
    l.ids = [...shown, ...l.ids.filter((id) => !seen.has(id) && !seen.has((S.byId.live.get(id) || {}).id))];
    st.sel = moved;
    const hadFocus = rowsEl.contains(document.activeElement);
    await saveLists();
    if (!root.isConnected) return;
    load({ fresh: true, keep: true });
    if (hadFocus && selI >= 0) focusRow(selI);
  }
  const nudge = (i, d) => { const to = i + d; if (to >= 0 && to < items.length) reorder(i, to); };
  let dragI = -1;
  const dropLine = h('<i class="lv-drop" hidden></i>');
  rowsEl.appendChild(dropLine);
  const dropAt = (e) => Math.max(0, Math.min(items.length, Math.round((e.clientY - rowsEl.getBoundingClientRect().top - LV.TOP) / pitch)));
  rowsEl.addEventListener('dragstart', (e) => {
    const el = e.target.closest ? e.target.closest('.ch[draggable="true"]') : null, i = el ? idx.get(el.dataset.id) : null;
    if (i == null || !canOrder()) { e.preventDefault(); return; }
    dragI = i; el.classList.add('drag');
    e.dataTransfer.effectAllowed = 'move';
    try { e.dataTransfer.setData('text/plain', String(items[i].name || '')); } catch {}
  });
  rowsEl.addEventListener('dragover', (e) => {
    if (dragI < 0) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'move';
    dropLine.hidden = false; dropLine.style.top = (LV.TOP + dropAt(e) * pitch - 3) + 'px';
  });
  rowsEl.addEventListener('drop', (e) => {
    if (dragI < 0) return;
    e.preventDefault();
    const at = dropAt(e), from = dragI;
    reorder(from, at > from ? at - 1 : at);
  });
  rowsEl.addEventListener('dragend', () => { dragI = -1; dropLine.hidden = true; $$('.ch.drag', rowsEl).forEach((x) => x.classList.remove('drag')); });

  // ---------- search: channel names at once, what is on now a moment later ----------
  let searchSeq = 0, searchT = 0, queryT = 0, searching = false;
  function setStatus(text) { statusEl.hidden = !text; setText(statusEl, text || ''); }
  // What the rows already say is on now counts at once; the whole guide answers a moment later.
  function knownHits(q) {
    const m = new Map(), t = Date.now(), nq = norm(q).trim();
    if (nq) for (const c of base) { const p = nowOf(progsOf(c.id), t); if (p && norm(p.title || '').includes(nq)) m.set(c.id, p); }
    return m;
  }
  function searchNow() {
    clearTimeout(searchT);
    const q = st.q.trim(), seq = ++searchSeq;
    onNow = new Map(); searching = false; setStatus('');
    if (q.length < 2) return;
    onNow = knownHits(q); searching = true;
    searchT = setTimeout(async () => {
      let res = null;
      try { res = await orbyt.epgSearch(q); } catch { res = null; }
      if (seq !== searchSeq || !root.isConnected) return;
      searching = false;
      if (!items.length) drawEmpty();
      if (!Array.isArray(res)) return setStatus('The TV guide could not be searched just now, so this shows channel names only.');
      const t = Date.now(), inBase = new Set(base.map((c) => c.id)), m = new Map(onNow), had = m.size;
      for (const p of res) {
        if (!(p.start <= t && p.end > t)) continue;
        const c = S.byId.live.get(p.id);
        if (c && inBase.has(c.id) && !m.has(c.id)) m.set(c.id, p);
      }
      if (m.size === had) return;
      onNow = m;
      load({ keep: true });
    }, 280);
  }
  function setQuery(v) {
    clearTimeout(queryT);
    if (v === st.q) return;
    st.q = v;
    searchNow();
    load({ top: true });
  }
  input.addEventListener('input', () => { clearTimeout(queryT); queryT = setTimeout(() => setQuery(input.value.trim()), 140); });

  // ---------- empty states ----------
  function drawEmpty() {
    const q = st.q.trim();
    let html;
    if (q && searching) html = emptyHtml(I.search, 'Looking through the TV guide…');
    else if (q) html = emptyHtml(I.search, `Nothing found for “${esc(q)}”.`, ['clear', 'Clear search']);
    else if (st.cat === 'fav') html = emptyHtml(I.heart, 'Channels you mark as a favorite show up here.', ['all', 'Show all channels']);
    else if (st.cat === 'recent') html = emptyHtml(I.clock, 'Channels you have watched show up here.', ['all', 'Show all channels']);
    else if (isList()) html = emptyHtml(I.listAdd, 'This list is empty: right-click a channel, or press More, to add it.', ['all', 'Show all channels']);
    else if (st.cat === 'all') html = emptyHtml(I.tv, 'There are no channels to show.', ['cats', 'Choose categories']);
    else html = emptyHtml(I.tv, 'There are no channels in this category.', ['all', 'Show all channels']);
    emptyEl.innerHTML = html;
  }
  emptyEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-e]'); if (!b) return;
    if (b.dataset.e === 'clear') { input.value = ''; setQuery(''); toList(); }
    else if (b.dataset.e === 'cats') openCatManager('live');
    else { st.cat = 'all'; st.q = ''; input.value = ''; onNow = new Map(); refresh(); toList(); }
  });

  // ---------- putting the list on screen ----------
  function clearRows() { for (const el of els.values()) el.remove(); els.clear(); selEl = null; }
  // o.fresh: the category or the order changed. o.keep: stay where you are. o.top: start at the top.
  function load(o = {}) {
    const key = st.cat + '|' + sort;
    if (o.fresh || baseKey !== key) {
      const moved = baseKey !== key;
      base = sorted(liveBase()); baseKey = key;
      if (moved) searchNow(); // the same words, now in this category
      hasNums = base.some((c) => +c.num > 0);
    }
    const q = norm(st.q).trim();
    if (!q) { searchSeq++; searching = false; onNow = new Map(); setStatus(''); }
    items = q ? base.filter((c) => keyOf(c).includes(q) || onNow.has(c.id)) : base;
    idx = new Map(); for (let i = 0; i < items.length; i++) idx.set(String(items[i].id), i);
    const hadFocus = rowsEl.contains(document.activeElement);
    clearRows();
    rowsEl.dataset.layout = layout;
    drawHead();
    const n = items.length;
    let digits = String(n).length; // room for the longest number in the list
    if (hasNums) { digits = 1; for (const c of items) { const d = c.num == null ? 0 : String(c.num).length; if (d > digits) digits = d; } }
    rowsEl.style.setProperty('--numw', Math.max(26, Math.min(digits, 7) * 8 + 4) + 'px');
    listEl.hidden = !n; emptyEl.hidden = !!n;
    if (!n) { selI = -1; drawEmpty(); showChannel(); return; }
    let i = st.sel != null ? idx.get(String(st.sel)) : null;
    const found = i != null;
    if (!found) i = 0;
    const changed = st.sel !== items[i].id;
    st.sel = items[i].id; selI = i;
    if (laidOut) {
      measure();
      if (o.top || (!o.keep && !found)) { listEl.scrollTop = 0; lastTop = 0; st.top = 0; draw(); }
      else if (o.keep) { lastTop = listEl.scrollTop; draw(); }
      else reveal(i, true);
      if (hadFocus) focusRow(selI);
    }
    if (changed || !stageC || stageC.id !== st.sel) { st.tab = 'next'; showChannel(); } else { paintPlaying(); }
  }
  const takeFocus = !blocked();
  const ro = new ResizeObserver(() => {
    if (!root.isConnected) return;
    const before = cols;
    fitHead();
    measure();
    if (!listH) return;
    if (!laidOut) {
      laidOut = true;
      const key = st.cat + '|' + st.q + '|' + sort + '|' + layout;
      if (st.topKey === key && st.top > 0) { listEl.scrollTop = st.top; lastTop = listEl.scrollTop; draw(); }
      else reveal(selI, true);
      const firstRow = Math.floor(listEl.scrollTop / pitch);
      for (const [i, el] of els) el.style.setProperty('--i', Math.max(0, Math.min(14, lineOf(i) - firstRow)));
      rowsEl.classList.add('arrive'); setTimeout(() => rowsEl.classList.remove('arrive'), 480);
      // you arrive on the channel you were on, when it is in sight (and you are not busy elsewhere on this screen already)
      if (takeFocus && !root.contains(document.activeElement) && selI >= 0 && els.has(selI)) { const y = LV.TOP + lineOf(selI) * pitch - listEl.scrollTop; if (y > -LV.ROW_H && y < listH) focusRow(selI); }
      return;
    }
    for (const [i, el] of els) place(el, i);
    if (cols !== before) reveal(selI); else draw();
  });
  ro.observe(listEl); ro.observe(head);

  // ---------- the player, recordings and dialogs change things while this screen is open ----------
  onPlayer((nowP, before) => {
    if (!root.isConnected) return;
    // a channel picked somewhere else while this screen is open (the search box): the list follows when it has it
    if (selI >= 0 && items[selI] && st.sel !== items[selI].id) {
      const j = idx.get(String(st.sel)), inList = listEl.contains(document.activeElement);
      if (j != null) { select(j, { center: true }); if (inList) focusRow(j); } else st.sel = items[selI].id;
    }
    if (wantFull && nowP && nowP.mode === 'live') { const w = wantFull; wantFull = null; if (nowP.key === 'live:' + w.id && Date.now() - w.t < 8000) Stage.expand(); }
    // zapping in the player moves the selection along, as long as you were on the channel it left
    if (nowP && nowP.mode === 'live' && before && before.mode === 'live' && nowP.key !== before.key && before.key === 'live:' + st.sel) {
      const j = idx.get(String(nowP.key).slice(5));
      if (j != null) { const inList = listEl.contains(document.activeElement); select(j); if (inList) focusRow(j); }
    }
    paintPlaying();
  });
  liveRecHook = async () => { await loadRecs(); if (root.isConnected) syncMarks(); };
  const modalWatch = new MutationObserver(() => { if (!modalOpen() && root.isConnected) syncMarks(); });
  modalWatch.observe($('#modal'), { attributes: true, attributeFilter: ['class'] });
  onLeave(() => {
    st.top = listEl.scrollTop; st.topKey = st.cat + '|' + st.q + '|' + sort + '|' + layout;
    clearTimeout(tickT); clearTimeout(restT); clearTimeout(numT); clearTimeout(searchT); clearTimeout(queryT);
    cancelAnimationFrame(fitRaf);
    ro.disconnect(); modalWatch.disconnect();
    window.removeEventListener('keydown', onKey, true);
    liveRecHook = null; searchSeq++; guideSeq++;
  });

  load({ fresh: true });
  tickT = setTimeout(tick, 2000);
  return root;
}
