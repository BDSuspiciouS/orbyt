'use strict';
// ---------- MOVIES / SERIES ----------
// One screen with two faces. With "All" chosen and nothing typed you browse: a featured title on top and
// shelves under it. A category, a search or "See all" gives the grid: every title, sorted and filtered.
//
// Where you are is kept in S[kind] while Orbyt runs:
//   cat, q   the category and what you typed (other parts set these too)
//   order    how the grid is sorted: added | name | rating | year
//   filter   all | new (not watched yet) | top (highly rated)
//   all      "All" as a grid for now, because you chose "See all"
//   back     you came to this grid from a shelf, so Back returns to that shelf
// S[kind].sort stays empty. A part that fills it in before it opens this screen (Home's "See all" does)
// is asking for the whole list in that order.
// pref 'library.layout': 'shelves' (default) or 'grid', how "All" opens.
const LIB_SORTS = [['added', 'Recently added'], ['name', 'A to Z'], ['rating', 'Rating'], ['year', 'Year']];
const LIB_FILTERS = [['all', 'Everything'], ['new', 'Not watched yet'], ['top', 'Highly rated']];
const LIB_I = {
  rows: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="6.5" rx="1.8"/><rect x="3" y="13.5" width="18" height="6.5" rx="1.8"/></svg>',
  sort: '<svg viewBox="0 0 24 24"><path d="M7 5v14M3.5 15.5 7 19l3.5-3.5M17 19V5M13.5 8.5 17 5l3.5 3.5"/></svg>',
  down: '<svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>',
  circle: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/></svg>',
  done: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.5" fill="currentColor" stroke="none"/><path d="m7.6 12.4 3 3 5.8-6.2" style="stroke:var(--bg)" stroke-width="2.2"/></svg>',
  none: '<svg viewBox="0 0 24 24"></svg>',
};
for (const k of ['vod', 'series']) Object.assign(S[k], { order: 'added', sort: '', filter: 'all', all: false, back: false, pick: 0 });

// ---------- small helpers ----------
// Providers send text fields as text, as lists and now and then as numbers.
const libText = (v) => (v == null ? '' : Array.isArray(v) ? v.filter((x) => x != null && typeof x !== 'object').join(', ') : typeof v === 'object' ? '' : String(v));
const libNum = (n) => Number(n).toLocaleString(ORBYT_LOCALE);
const libTitleSize = (t) => (String(t).length > 34 ? ' len-l' : String(t).length > 17 ? ' len-m' : '');
const libResumable = (p) => !!p && !p.done && p.pos > 30 && p.dur > 0;
// "Watched" set by hand is not the same as having played it (see nextEpisode).
const libByHand = (p) => !!p && (!!p.manual || (!!p.done && p.dur <= 1));
const libAccount = () => { const a = S.account || {}; return [a.type, a.server, a.username, a.name].join('|'); };
// Puts the keyboard (or the TV remote) on something.
// A screen that comes back from under a page can still count as hidden for one frame (with reduced motion on it
// does): then it is asked once more a moment later, unless you moved on in the meantime.
const libFocus = (el, tries = 3) => {
  if (!el || !el.isConnected || el === document.body) return;
  if (navOn()) navFocus(el); else el.focus({ preventScroll: true });
  if (tries && document.activeElement !== el) setTimeout(() => {
    const a = document.activeElement;
    if (!a || a === document.body || a.closest('.page.out')) libFocus(el, tries - 1);
  }, 40);
};
// What you may see of this kind. Empty, never missing, also while the lists are still on their way.
const libList = (kind) => (S.lists && S.lists[kind]) || [];
const libIds = (kind) => (S.byId && S.byId[kind]) || new Map();
const libFavs = (kind) => ((S.user && S.user.favorites && S.user.favorites[kind]) || []).map((id) => libIds(kind).get(id)).filter(Boolean);
const libCatCount = (kind, cat) => ((S.catCount && S.catCount[kind]) || {})[cat] || 0;
// A title from the id in a card's data-id.
const libFromId = (kind, id) => libIds(kind).get(id) || libIds(kind).get(+id) || libIds(kind).get(String(id));
// A poster card; a genre that is not text must not break it.
const libCard = (kind, it) => {
  const el = posterCard(kind, it.genre == null || typeof it.genre === 'string' ? it : { ...it, genre: libText(it.genre) });
  if (kind === 'vod') libSeenMark(el, it.id);
  return el;
};
function libSeenMark(card, id) {
  const p = S.user.progress['vod:' + id], poster = card.firstElementChild, had = $('.lib-seen', card);
  if (p && p.done && !had && poster) poster.appendChild(h(`<div class="lib-seen" title="Watched">${I.check}</div>`));
  else if (!(p && p.done) && had) had.remove();
}

// ---------- the lists behind the screen ----------
// Sorting a hundred thousand titles is done once per list and order, not on every visit.
const libMemo = new WeakMap();
function libIndex(kind) {
  const list = libList(kind);
  let m = libMemo.get(list);
  if (!m) libMemo.set(list, (m = { sorted: {}, cats: null, picks: null }));
  return m;
}
const libCmp = {
  added: (a, b) => (+b.added || 0) - (+a.added || 0),
  name: (a, b) => { const x = keyOf(a), y = keyOf(b); return x < y ? -1 : x > y ? 1 : 0; },
  rating: (a, b) => (+b.rating || 0) - (+a.rating || 0) || (+b.added || 0) - (+a.added || 0),
  year: (a, b) => (+b.year || 0) - (+a.year || 0) || (+b.added || 0) - (+a.added || 0),
};
function libSorted(kind, order) {
  const m = libIndex(kind);
  return m.sorted[order] || (m.sorted[order] = libList(kind).slice().sort(libCmp[order] || libCmp.added));
}
function libByCat(kind) {
  const m = libIndex(kind);
  if (!m.cats) {
    m.cats = new Map();
    for (const x of libList(kind)) { const a = m.cats.get(x.cat); if (a) a.push(x); else m.cats.set(x.cat, [x]); }
  }
  return m.cats;
}
const libCatItems = (kind, cat) => libByCat(kind).get(cat) || libByCat(kind).get(String(cat)) || [];
// Series you have started: one pass over what you watched.
function libStarted() {
  const out = new Set();
  for (const p of Object.values(S.user.progress)) if (p && p.kind === 'ep' && (p.done || p.pos > 30)) out.add(String(p.seriesId));
  return out;
}
// The titles for the category, search, filter and order you are in. Always a list of its own.
function libItems(kind) {
  const st = S[kind];
  const order = libCmp[st.sort] ? st.sort : libCmp[st.order] ? st.order : 'added';
  const whole = st.cat === 'all';
  let arr = whole ? libSorted(kind, order)
    : st.cat === 'fav' ? libFavs(kind)
      : libCatItems(kind, st.cat);
  let own = st.cat === 'fav';
  if (st.q) {
    // every word you type has to be in the name, in any order: "rings lord" finds The Lord of the Rings
    const words = norm(st.q).split(/\s+/).filter(Boolean);
    if (words.length === 1) { const q = words[0]; arr = arr.filter((x) => keyOf(x).includes(q)); }
    else if (words.length) arr = arr.filter((x) => { const k = keyOf(x); for (const w of words) if (!k.includes(w)) return false; return true; });
    own = true;
  }
  if (st.filter === 'top') { arr = arr.filter((x) => +x.rating >= 7 && +x.rating <= 10); own = true; }
  else if (st.filter === 'new') {
    if (kind === 'vod') arr = arr.filter((x) => { const p = S.user.progress['vod:' + x.id]; return !p || (!p.done && !(p.pos > 30)); });
    else { const seen = libStarted(); arr = arr.filter((x) => !seen.has(String(x.id))); }
    own = true;
  }
  if (!own) arr = arr.slice();
  // My list keeps its own order (what you added last comes first) until you ask for another one
  if (!whole && !(st.cat === 'fav' && order === 'added')) arr.sort(libCmp[order]);
  return arr;
}
// The newest and the best rated titles, and the handful that take turns on top of the screen.
function libPicks(kind) {
  const m = libIndex(kind);
  if (m.picks) return m.picks;
  const newest = [], top = [];
  // a film your provider lists in three categories shows once
  const once = (names, x) => { const k = keyOf(x) + '|' + (x.year || ''); if (names.has(k)) return false; names.add(k); return true; };
  let names = new Set();
  for (const x of libSorted(kind, 'added')) { if (!(x.added > 0) || newest.length >= 24) break; if (once(names, x)) newest.push(x); }
  names = new Set();
  for (const x of libSorted(kind, 'rating')) { if (+x.rating > 10) continue; if (!(+x.rating >= 7) || top.length >= 24) break; if (once(names, x)) top.push(x); }
  const feat = [], seen = new Set();
  const art = (a) => a.filter((x) => imgOk(x.poster));
  const a = art(newest), b = art(top);
  for (let i = 0; feat.length < 5 && (i < a.length || i < b.length); i++) {
    for (const [x, fresh] of [[a[i], true], [b[i], false]]) if (x && feat.length < 5 && once(seen, x)) feat.push({ it: x, fresh });
  }
  // a list without dates or ratings still gets a face: the first few titles that have artwork
  if (!feat.length) for (const x of libList(kind).slice(0, 300)) { if (feat.length >= 5) break; if (imgOk(x.poster)) feat.push({ it: x, plain: true }); }
  if (!feat.length && libList(kind)[0]) feat.push({ it: libList(kind)[0], plain: true });
  return (m.picks = { newest, top, feat });
}
// What you were watching of this kind. The episode you played last speaks for its series.
function libContinue(kind) {
  const out = [], seen = new Set();
  const want = kind === 'vod' ? 'vod' : 'ep';
  const entries = Object.entries(S.user.progress).filter(([, p]) => p && p.kind === want && !libByHand(p)).sort((x, y) => y[1].t - x[1].t);
  for (const [key, p] of entries) {
    if (kind === 'vod') { if (!libIds('vod').has(p.id)) continue; }
    else { if (seen.has(p.seriesId)) continue; seen.add(p.seriesId); if (!libIds('series').has(p.seriesId)) continue; }
    if (!libResumable(p)) continue;
    out.push({ key, ...p });
    if (out.length >= 20) break;
  }
  return out;
}

// ---------- one title changed ----------
// My list or what you watched changed for a title: every poster of it on screen follows, and so do the
// screens that asked to hear about it (the open Movies or Series screen, an open page).
const libWatchers = new Set();
function libChanged(kind, id) {
  libSyncCards(kind, id);
  for (const fn of [...libWatchers]) { try { fn(kind, id); } catch {} }
}
function libSyncCards(kind, id) {
  for (const card of $$(`.card[data-kind="${kind}"][data-id="${CSS.escape(String(id))}"]`)) {
    const poster = card.firstElementChild; if (!poster) continue;
    const fav = isFav(kind, id), heart = $('.heart', poster);
    if (fav && !heart) poster.insertBefore(h(`<div class="heart">${I.heart}</div>`), $('.play-hover', poster));
    else if (!fav && heart) heart.remove();
    if (kind !== 'vod') continue;
    const p = S.user.progress['vod:' + id], bar = $('.prog', poster);
    const w = p && !p.done && p.dur ? Math.min(100, (p.pos / p.dur) * 100) : 0;
    if (w && bar) bar.firstElementChild.style.width = w + '%';
    else if (w) poster.appendChild(h(`<div class="prog"><i style="width:${w}%"></i></div>`));
    else if (bar) bar.remove();
    libSeenMark(card, id);
  }
}
async function libToggleFav(kind, it) {
  await run(toggleFav(kind, it.id));
  libChanged(kind, it.id);
}
// Marks a film as watched, or forgets that you watched it.
async function libMarkMovie(it, watched) {
  const key = 'vod:' + it.id;
  try {
    if (watched) S.user.progress[key] = await orbyt.markWatched(key, { kind: 'vod', id: it.id, name: it.name, poster: it.poster || '', pos: 1, dur: 1, manual: true });
    else { await orbyt.clearProgress(key); delete S.user.progress[key]; }
  } catch (e) { toast(e.message, true); return; }
  libChanged('vod', it.id);
}
// A menu opens where you pointed; near an edge of the window it moves in, so no entry is cut off.
function libFitMenu(menu, again) {
  if (!menu || !menu.isConnected) return menu;
  if (!again) queueMicrotask(() => libFitMenu(menu, true)); // core/ui.js fits it once more by what is drawn: the last word is ours
  // its layout box, not the drawn one: the menu is still scaling in, so what is drawn now is smaller than where it lands
  const x = menu.offsetLeft, y = menu.offsetTop, w = menu.offsetWidth, tall = menu.offsetHeight, pad = 8;
  if (x + w > innerWidth - pad) menu.style.left = Math.max(pad, innerWidth - pad - w) + 'px';
  if (y + tall > innerHeight - pad) menu.style.top = Math.max(pad, innerHeight - pad - tall) + 'px';
  return menu;
}
// A menu you opened from something gives the keyboard back to it when it closes, unless its choice took you elsewhere.
function libMenuFrom(menu, from) {
  const card = from && from.dataset && from.dataset.kind ? `#view .card[data-kind="${from.dataset.kind}"][data-id="${CSS.escape(from.dataset.id)}"]` : '';
  const back = () => {
    const a = document.activeElement;
    if (menu.isConnected || (a && a !== document.body && a.isConnected) || pageOpen() || modalOpen()) return;
    libFocus(from && from.isConnected ? from : (card && $(card)) || $('.lib-grid:not(.hidden) .card, .lib-none:not(.hidden) .btn')); // the title itself may have left the list
  };
  menu.addEventListener('keydown', (e) => { if (e.key === 'Escape' || e.key === 'Backspace') setTimeout(back, 0); });
  menu.addEventListener('click', () => { setTimeout(back, 0); setTimeout(back, 250); });
  return menu;
}
// The menu of a film or a series: right-click a poster, or the menu key in TV mode.
function libMenu(e, kind, it) {
  const p = kind === 'vod' ? S.user.progress['vod:' + it.id] : null, resume = libResumable(p), done = !!(p && p.done), fav = isFav(kind, it.id);
  const menu = openMenu(e, [
    { head: it.name },
    kind === 'vod' ? { label: resume ? 'Resume' : done ? 'Watch again' : 'Play', icon: I.play, run: () => playMovie(it, false) }
      : { label: 'Play', icon: I.play, run: () => openSeries(it, true) },
    resume ? { label: 'Start over', icon: I.startOver, run: () => playMovie(it, true) } : null,
    { label: 'Details', icon: I.info, run: () => (kind === 'vod' ? openMovie : openSeries)(it) },
    { sep: true },
    { label: fav ? 'Remove from My list' : 'Add to My list', icon: I.heart, run: () => libToggleFav(kind, it) },
    kind === 'vod' ? { label: done ? 'Mark as unwatched' : 'Mark as watched', icon: done ? LIB_I.circle : I.check, run: () => libMarkMovie(it, !done) } : null,
    resume ? { label: 'Remove from Continue watching', icon: I.x, run: () => libMarkMovie(it, false) } : null,
  ]);
  const head = $('.head', menu); if (head) { head.setAttribute('translate', 'no'); head.title = it.name; }
  libMenuFrom(menu, e.target && e.target.closest ? e.target.closest('.card') : null);
  if (e.button !== 2 && !navOn()) $('button', menu).focus({ preventScroll: true }); // opened with the menu key: the arrow keys work at once
  return libFitMenu(menu);
}
// Every poster in the app gets that menu, unless the screen it is on already opened one of its own.
document.addEventListener('contextmenu', (e) => {
  if (e.defaultPrevented || !e.target.closest) return;
  const card = e.target.closest('.card[data-kind][data-id]'); if (!card) return;
  const kind = card.dataset.kind; if (kind !== 'vod' && kind !== 'series') return;
  const it = libFromId(kind, card.dataset.id); if (!it) return;
  libMenu(e, kind, it);
});

// Fills a grid in chunks as you scroll, so a hundred thousand titles stay smooth. `first` builds more at
// once, to get back to where you were.
function libFill(box, items, render, { root, first = 72, size = 72 } = {}) {
  if (box._io) box._io.disconnect();
  box.textContent = '';
  let i = 0;
  const sentinel = h('<div class="sentinel"></div>');
  box.appendChild(sentinel);
  const io = new IntersectionObserver((en) => { if (en[en.length - 1].isIntersecting) more(size); }, { root: root || null, rootMargin: '1400px 0px' });
  function more(n) {
    const frag = document.createDocumentFragment(), end = Math.min(i + n, items.length);
    for (; i < end; i++) frag.appendChild(render(items[i], i));
    box.insertBefore(frag, sentinel);
    box._n = i;
    io.unobserve(sentinel);
    if (i >= items.length) { io.disconnect(); sentinel.remove(); } else io.observe(sentinel); // looks again: a tall window needs the next chunk at once
  }
  box._io = io;
  more(first);
}

// ---------- the featured title ----------
// A handful of new and highly rated titles take turns. It stops while you point at it or have the keyboard
// in it, while it is out of sight, with quiet effects and with reduced motion, and after two rounds.
function libHero(kind, feat, st) {
  const el = h(`<section class="lh" aria-label="Featured"><div class="lh-bg" aria-hidden="true"></div><div class="lh-deck" aria-hidden="true"></div><div class="lh-info"></div><div class="lh-dots"></div></section>`);
  const bg = $('.lh-bg', el), deck = $('.lh-deck', el), info = $('.lh-info', el), dots = $('.lh-dots', el);
  let cur = -1, manual = false, turns = feat.length * 2, awake = true;
  const calm = () => !!document.documentElement.dataset.lite || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const auto = () => feat.length > 1 && !manual && turns > 0 && !calm();

  feat.forEach((f, i) => {
    deck.appendChild(h(`<button class="lh-card" tabindex="-1" data-i="${i}">${imgOk(f.it.poster) ? `<img src="${esc(f.it.poster)}" alt="" decoding="async">` : `<span class="ph" translate="no">${esc(f.it.name)}</span>`}</button>`));
    if (feat.length > 1) dots.appendChild(h(`<button class="lh-dot" data-i="${i}" translate="no" title="${esc(f.it.name)}" aria-label="${esc(f.it.name)}"><i></i></button>`));
  });
  if (feat.length < 2) dots.remove();

  function light(f) {
    const set = (t) => { if (feat[cur] !== f || !el.isConnected) return; el.style.setProperty('--c', css3(t)); if (awake && !pageOpen()) ambientFrom(t); };
    set(tintNow(f.it.poster, f.it.name));
    tintOf(f.it.poster, f.it.name).then(set);
  }
  // year, rating, genre, length and the plot: what the list knows now, the rest when the provider answers
  function fill(f) {
    const it = f.it, d = f.info || {};
    const genre = libText(d.genre || it.genre).split(/[,/|]/)[0].trim();
    const year = libText(d.year || it.year), rating = +it.rating || +d.rating || 0, len = +d.duration || 0;
    $('.lh-meta', info).innerHTML = [year ? `<span>${esc(year)}</span>` : '', rating ? `<span class="rate">${I.star}${rating.toFixed(1)}</span>` : '',
      genre ? `<span translate="no">${esc(genre)}</span>` : '', len ? `<span>${dur(len)}</span>` : ''].filter(Boolean).join('<span class="sep"></span>') || '<span>&nbsp;</span>';
    const plot = $('.lh-plot', info), text = libText(d.plot).trim(), loading = !f.info && !f.miss;
    plot.classList.toggle('hidden', !loading && !text);
    if (loading) plot.innerHTML = '<span class="skel"></span><span class="skel"></span><span class="skel short"></span>';
    else if (text) { plot.innerHTML = '<p translate="no"></p>'; plot.firstChild.textContent = text; plot.firstChild.title = text; }
    else plot.textContent = '';
  }
  function actions(f) {
    const it = f.it, fav = isFav(kind, it.id), p = kind === 'vod' ? S.user.progress['vod:' + it.id] : null;
    const box = $('.lh-actions', info), had = box.contains(document.activeElement) ? document.activeElement.dataset.a : '';
    box.innerHTML = `<button class="btn primary big" data-a="play">${I.play}<span>${libResumable(p) ? 'Resume' : 'Play'}</span></button>
      <button class="btn big" data-a="info">${I.info}<span>Details</span></button>
      <button class="btn big ${fav ? 'on' : ''}" data-a="fav" aria-pressed="${fav}" title="${fav ? 'Remove from My list' : 'Add to My list'}">${I.heart}<span>My list</span></button>`;
    if (had) libFocus($(`[data-a="${had}"]`, box));
  }
  function draw(f) {
    const it = f.it;
    info.innerHTML = `<div class="lh-eyebrow"><span>${f.plain ? 'Featured' : f.fresh ? 'Just added' : 'Highly rated'}</span><i>·</i><span>${kind === 'vod' ? 'Movie' : 'TV series'}</span></div>
      <h1 class="lh-title${libTitleSize(it.name)}" translate="no" title="${esc(it.name)}">${esc(it.name)}</h1>
      <div class="lh-meta"></div><div class="lh-plot"></div><div class="lh-actions"></div>`;
    fill(f); actions(f);
  }
  // a wide picture, when the provider or TMDB has one: it takes over from the poster's glow
  function wide(f) {
    const layer = bg.lastElementChild, src = imgOk(libText(f.info && f.info.backdrop));
    if (feat[cur] !== f || !layer || !src || src === f.it.poster || $('.wide', layer)) return;
    const img = h(`<img class="wide" src="${esc(src)}" alt="" decoding="async">`);
    img.addEventListener('load', () => { if (img.naturalWidth >= img.naturalHeight * 1.25) layer.classList.add('has-wide'); else img.remove(); });
    layer.appendChild(img);
  }
  // the plot, the length and the wide picture come from the provider (and from TMDB when you use it)
  function more(f) {
    if (f.info) return wide(f);
    if (f.asked) return;
    f.asked = true;
    const land = () => { if (feat[cur] === f && el.isConnected) { fill(f); wide(f); } };
    dtInfo(kind, f.it).then((d) => {
      f.info = d;
      land();
      dtTmdb(kind === 'vod' ? 'movie' : 'series', d).then((changed) => { if (changed) land(); }, () => {});
    }, () => {
      f.miss = (f.miss || 0) + 1; f.asked = f.miss > 1; // no answer: asked once more the next time this title comes round
      land();
    });
  }
  function show(i) {
    const f = feat[i];
    cur = i; st.pick = i;
    $$('.lh-card', deck).forEach((c, n) => {
      const pos = (n - i + feat.length) % feat.length;
      c.dataset.pos = pos <= 2 ? pos : pos === feat.length - 1 ? 'gone' : 'wait';
    });
    $$('.lh-dot', dots).forEach((d, n) => {
      d.classList.remove('run'); d.classList.toggle('on', n === i);
      if (n === i && auto()) { void d.offsetWidth; d.classList.add('run'); }
    });
    for (const old of [...bg.children]) { old.classList.add('out'); setTimeout(() => old.remove(), 950); }
    const layer = h(`<div class="lh-layer">${imgOk(f.it.poster) ? `<img class="glow" src="${esc(f.it.poster)}" alt="">` : ''}</div>`);
    bg.appendChild(layer);
    light(f); draw(f); more(f);
  }
  const rearm = () => { const d = $('.lh-dot.on', dots); if (d && auto()) { d.classList.remove('run'); void d.offsetWidth; d.classList.add('run'); } };
  dots.addEventListener('animationend', (e) => {
    if (e.animationName !== 'lh-run' || !el.isConnected || !auto()) return;
    if (!awake || pageOpen() || modalOpen() || document.hidden) return rearm();
    turns--;
    show((cur + 1) % feat.length);
  });
  dots.addEventListener('click', (e) => { const d = e.target.closest('.lh-dot'); if (!d) return; manual = true; show(+d.dataset.i); libFocus($(`.lh-dot[data-i="${cur}"]`, dots)); });
  deck.addEventListener('click', (e) => {
    const c = e.target.closest('.lh-card'); if (!c) return;
    if (+c.dataset.i === cur) (kind === 'vod' ? openMovie : openSeries)(feat[cur].it);
    else { manual = true; show(+c.dataset.i); }
  });
  info.addEventListener('click', (e) => {
    const b = e.target.closest('[data-a]'); if (!b || cur < 0) return;
    const it = feat[cur].it, a = b.dataset.a;
    if (a === 'play') { if (kind === 'vod') playMovie(it, false); else openSeries(it, true); }
    if (a === 'info') (kind === 'vod' ? openMovie : openSeries)(it);
    if (a === 'fav') libToggleFav(kind, it);
  });
  el.addEventListener('pointerenter', () => el.classList.add('hold'));
  el.addEventListener('pointerleave', () => { if (!el.contains(document.activeElement)) el.classList.remove('hold'); });
  el.addEventListener('focusin', () => el.classList.add('hold'));
  el.addEventListener('focusout', (e) => { if (!el.contains(e.relatedTarget) && !el.matches(':hover')) el.classList.remove('hold'); });
  const io = new IntersectionObserver((en) => el.classList.toggle('away', !en[en.length - 1].isIntersecting), { threshold: 0.2 });
  io.observe(el);
  show(Math.min(Math.max(0, st.pick | 0), feat.length - 1));

  return {
    el,
    sleep() { awake = false; },
    wake() { awake = true; if (cur >= 0) light(feat[cur]); },
    refresh() { if (cur >= 0 && $('.lh-actions', info)) actions(feat[cur]); },
    stop() { io.disconnect(); },
  };
}

// ---------- the screen ----------
let libAgain = null; // set for a moment while this very screen is rebuilt, so it can return to the same spot
function Library(kind) {
  const st = S[kind];
  const Title = kind === 'vod' ? 'Movies' : 'Series', words = kind === 'vod' ? 'movies' : 'series';
  let again = libAgain && libAgain.kind === kind ? libAgain : null;
  libAgain = null;
  const lend = () => { if (!st.lent) st.lent = { order: st.order, filter: st.filter }; };
  const giveBack = () => { if (st.lent) { st.order = st.lent.order; st.filter = st.lent.filter; st.lent = null; } };

  if (st.acc !== libAccount()) { Object.assign(st, { acc: libAccount(), order: 'added', filter: 'all', all: false, back: false, pick: 0, lent: null }); again = null; }
  const ev = window.event;
  const onRail = !!(ev && ev.type === 'click' && ev.target && ev.target.closest && ev.target.closest('#rail'));
  if (st.sort) {
    // another part asks for the whole list in this order
    lend();
    if (libCmp[st.sort]) st.order = st.sort;
    st.filter = st.order === 'rating' ? 'top' : 'all';
    if (st.cat === 'all') { st.all = true; st.back = false; st.q = ''; }
    st.sort = ''; again = null;
  } else if (!again) { st.all = false; st.back = false; giveBack(); }       // coming from somewhere else: "See all" does not stick
  else if (onRail) { Object.assign(st, { cat: 'all', q: '', all: false, back: false }); giveBack(); again = null; } // its own button in the rail again: back to the start
  if (st.cat !== 'all' && st.cat !== 'fav' && !libCatCount(kind, st.cat)) st.cat = 'all'; // a category that is gone, hidden or locked again
  if (!LIB_FILTERS.some(([v]) => v === st.filter)) st.filter = 'all';
  if (!libCmp[st.order]) st.order = 'added';

  const has = libList(kind).length > 0;
  const layout = () => (pref('library.layout', 'shelves') === 'grid' ? 'grid' : 'shelves');
  const browsing = () => has && st.cat === 'all' && !st.q && !st.all && layout() === 'shelves';
  const favN = () => libFavs(kind).length;
  let favShown = 0;

  const root = h('<div class="view panes lib"></div>');
  const makePane = () => catPane(kind, Title, st, picked, [{ id: 'fav', name: 'My list', n: (favShown = favN()), icon: I.heart }]);
  let pane = makePane();
  root.appendChild(pane);
  const mid = h(`<section class="mid lib-mid">
    <header class="lib-head">
      <button class="btn small icon lib-back hidden" title="Back to all ${words}">${I.back}</button>
      <h3 class="lib-title"><span class="t"></span><span class="count"></span></h3>
      <div class="grow"></div>
      <div class="seg small lib-layout" role="group" aria-label="Layout"><button data-l="shelves" title="Shelves">${LIB_I.rows}</button><button data-l="grid" title="Grid">${I.grid}</button></div>
      <div class="search-field lib-search">${I.search}<input placeholder="Search ${words}…" spellcheck="false"><button class="lib-clear hidden" title="Clear search">${I.x}</button></div>
    </header>
    <div class="lib-tools">
      <div class="seg lib-filters" role="group" aria-label="Show">${LIB_FILTERS.map(([v, t]) => `<button data-f="${v}">${t}</button>`).join('')}</div>
      <div class="grow"></div>
      <button class="btn small lib-sort" aria-haspopup="menu" title="Sort">${LIB_I.sort}<span></span>${LIB_I.down}</button>
    </div>
    <div class="lib-body lib-shelves scroll fade-top"></div>
    <div class="lib-body lib-grid scroll fade-top"><div class="grid"></div><div class="lib-none hidden"></div></div>
  </section>`);
  root.appendChild(mid);
  const $m = (s) => $(s, mid);
  const shelves = $m('.lib-shelves'), gridBox = $m('.lib-grid'), grid = $m('.grid'), none = $m('.lib-none');
  const input = $m('.lib-search input'), clearBtn = $m('.lib-clear'), backBtn = $m('.lib-back'), sortBtn = $m('.lib-sort');
  let mode = '', shelfTop = 0, shelvesBuilt = false, hero = null, lazy = null, contSlot = null, mineSlot = null, cameFrom = null, contSig = '';

  // ----- the header: where you are, how many, and what you can do here -----
  function head(count) {
    const cat = st.cat, c = cat === 'all' || cat === 'fav' ? null : (S.cats[kind] || []).find((x) => x.id === cat);
    const t = $m('.lib-title .t');
    if (c) { t.setAttribute('translate', 'no'); t.title = c.name; } else { t.removeAttribute('translate'); t.removeAttribute('title'); }
    t.textContent = c ? c.name : cat === 'fav' ? 'My list' : `All ${words}`;
    $m('.count').textContent = libNum(count);
    backBtn.classList.toggle('hidden', !(st.back && mode === 'grid'));
    $m('.lib-layout').classList.toggle('hidden', !(has && cat === 'all' && !st.q && !st.back)); // after "See all" the way back does that job
    $$('.lib-layout button', mid).forEach((b) => { const on = b.dataset.l === (mode === 'grid' ? 'grid' : 'shelves'); b.classList.toggle('active', on); b.setAttribute('aria-pressed', on); });
    $$('.lib-filters button', mid).forEach((b) => { const on = b.dataset.f === st.filter; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on); });
    $('span', sortBtn).textContent = (LIB_SORTS.find(([v]) => v === st.order) || LIB_SORTS[0])[1];
    input.placeholder = cat === 'all' ? `Search ${words}…` : cat === 'fav' ? 'Search My list…' : 'Search this category…';
    clearBtn.classList.toggle('hidden', !input.value);
  }
  function render(o = {}) {
    const next = browsing() ? 'shelves' : 'grid';
    if (mode === 'shelves' && next !== 'shelves') shelfTop = shelves.scrollTop;
    const turned = mode !== next;
    mode = next;
    root.dataset.mode = mode;
    shelves.classList.toggle('hidden', mode !== 'shelves');
    gridBox.classList.toggle('hidden', mode !== 'grid');
    $m('.lib-tools').classList.toggle('hidden', mode !== 'grid' || !has);
    if (mode === 'shelves') {
      head(libList(kind).length);
      setRoom();
      if (!shelvesBuilt) buildShelves();
      if (turned) shelves.scrollTop = shelfTop;
      if (hero) hero.wake(); else setAmbient();
    } else {
      if (hero) hero.sleep();
      setRoom('calm'); setAmbient();
      drawGrid(o);
    }
  }

  // ----- the grid -----
  function drawGrid({ keep, quiet, upTo } = {}) {
    const items = libItems(kind);
    head(items.length);
    $m('.lib-tools').classList.toggle('hidden', !has || (!items.length && !st.q && st.filter === 'all'));
    if (!items.length) {
      if (grid._io) grid._io.disconnect();
      grid.textContent = ''; grid.classList.add('hidden'); none.classList.remove('hidden');
      return drawNone();
    }
    none.classList.add('hidden'); grid.classList.remove('hidden');
    const spot = keep ? gridSpot() : null;
    const first = Math.min(Math.max(72, upTo || (keep ? grid._n || 0 : 0)), 2400);
    const arrive = !keep && !quiet;
    libFill(grid, items, (it, i) => {
      const el = libCard(kind, it);
      if (arrive && i < 14) { el.classList.add('in'); el.style.setProperty('--i', i); }
      return el;
    }, { root: gridBox, first });
    gridBox.scrollTop = 0;
    if (spot) gridReturn(spot);
  }
  // nothing to show: say why, and offer the one thing that helps
  function drawNone() {
    const one = kind === 'vod' ? 'movie' : 'series';
    let icon = I.search, title = 'Nothing here', text = 'This category has no titles right now.', label = `Show all ${words}`, act = () => { st.cat = 'all'; st.back = false; swapPane(); render(); };
    if (!has) { icon = kind === 'vod' ? I.film : I.tv; title = `No ${words} to show`; text = 'Your provider sent none, or every category is hidden or locked.'; label = 'Choose categories'; act = () => openCatManager(kind); }
    else if (st.q && st.filter !== 'all') { title = `Nothing found for “${st.q}”`; text = 'Nothing with this filter matches. Try it without the filter.'; label = 'Show everything'; act = () => { st.filter = 'all'; st.lent = null; render(); }; }
    else if (st.q && st.cat !== 'all') { title = `Nothing found for “${st.q}”`; text = st.cat === 'fav' ? 'Nothing on your list matches.' : 'Nothing in this category matches.'; label = `Search all ${words}`; act = () => { st.cat = 'all'; st.back = false; swapPane(); render(); }; }
    else if (st.q) { title = `Nothing found for “${st.q}”`; text = 'Check the spelling, or try fewer letters.'; label = 'Clear search'; act = () => { clearSearch(); input.focus(); }; }
    else if (st.filter === 'new') { icon = I.check; title = 'Nothing new here'; text = kind === 'vod' ? 'You have started or watched every movie here.' : 'You have started every series here.'; label = 'Show everything'; act = () => { st.filter = 'all'; st.lent = null; render(); }; }
    else if (st.filter === 'top') { icon = I.star; title = 'Nothing highly rated here'; text = 'No title here is rated 7 or higher.'; label = 'Show everything'; act = () => { st.filter = 'all'; st.lent = null; render(); }; }
    else if (st.cat === 'fav') { icon = I.heart; title = 'Your list is empty'; text = `Choose “My list” on a ${one} to keep it here.`; label = `Browse ${words}`; }
    none.innerHTML = `<span class="ic">${icon}</span><b></b><p></p><button class="btn"></button>`;
    $('b', none).textContent = title; $('p', none).textContent = text;
    const b = $('button', none); b.textContent = label;
    b.onclick = () => { act(); if (!none.classList.contains('hidden')) return; libFocus($('.card', grid) || $('.lh-actions .btn', shelves)); };
  }
  // the first card you can see, so a rebuilt grid can come back to it
  function gridSpot() {
    const top = gridBox.scrollTop, kids = grid.children;
    if (top < 40 || !kids.length || grid.classList.contains('hidden')) return null;
    let lo = 0, hi = kids.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (kids[m].offsetTop + kids[m].offsetHeight <= top) lo = m + 1; else hi = m; }
    return { i: lo, d: kids[lo].offsetTop - top, n: grid._n || 0 };
  }

  // Rows that were never on screen have an estimated height, so the spot moves a little as they are measured:
  // it is set again for a few frames, unless you scroll in the meantime.
  function gridReturn(spot) {
    let last = -1, turns = 0;
    const set = () => {
      const el = grid.children[Math.min(spot.i, (grid._n || 1) - 1)];
      if (!root.isConnected || mode !== 'grid' || !el || !el.classList.contains('card') || (last >= 0 && Math.abs(gridBox.scrollTop - last) > 200)) return;
      gridBox.scrollTop = el.offsetTop - spot.d; last = gridBox.scrollTop;
      if (++turns < 5) requestAnimationFrame(set);
    };
    set();
  }

  // ----- the shelves -----
  function drawCont() {
    const list = libContinue(kind), sig = list.map((p) => p.key + ':' + p.pos).join(',');
    if (sig === contSig) return;
    contSig = sig;
    const had = contSlot.contains(document.activeElement);
    const row = rowEl('Continue watching', list.map((p) => contCard(p, () => {
      contSig = '';
      if (!$('.cont', contSlot)) contSlot.textContent = '';
      if (p.kind === 'vod') libSyncCards('vod', p.id);
      if (hero) hero.refresh();
      libFocus($('.cont', contSlot) || $('.lh-actions .btn', shelves) || $('.card', shelves));
    })));
    contSlot.textContent = '';
    if (row) contSlot.appendChild(row);
    if (had) libFocus($('.cont', contSlot) || $('.lh-actions .btn', shelves) || $('.card', shelves));
  }
  function drawMine() {
    const list = libFavs(kind);
    const had = mineSlot.contains(document.activeElement);
    // one or two posters would leave a row of mostly nothing: until there are three, My list on the left is enough
    const row = rowEl('My list', (list.length < 3 ? [] : list.slice(0, 24)).map((x) => libCard(kind, x)), { hint: list.length > 24 ? libNum(list.length) : '', more: (e) => seeAll({ cat: 'fav' }, e) });
    mineSlot.textContent = '';
    if (row) mineSlot.appendChild(row);
    if (had) libFocus($('.card', mineSlot) || $('.card', shelves));
  }
  function buildShelves() {
    shelvesBuilt = true;
    const picks = libPicks(kind);
    if (picks.feat.length) { hero = libHero(kind, picks.feat, st); shelves.appendChild(hero.el); }
    contSlot = h('<div class="lib-slot"></div>'); mineSlot = h('<div class="lib-slot"></div>');
    shelves.append(contSlot);
    const add = (el) => { if (el) shelves.appendChild(el); };
    add(rowEl('Recently added', picks.newest.map((x) => libCard(kind, x)), { more: (e) => seeAll({ order: 'added' }, e) }));
    shelves.append(mineSlot);
    drawCont(); drawMine();
    add(rowEl('Highly rated', picks.top.map((x) => libCard(kind, x)), { more: (e) => seeAll({ order: 'rating', filter: 'top' }, e) }));
    // one shelf per category, each built when it comes near the screen
    lazy = new IntersectionObserver((en) => { for (const e of en) if (e.isIntersecting) { lazy.unobserve(e.target); buildShelf(e.target); } }, { root: shelves, rootMargin: '600px 0px' });
    for (const c of orderedCats(kind)) {
      if (!libCatCount(kind, c.id)) continue;
      const ph = h(`<section class="shelf lib-wait" aria-hidden="true"><header><h2 class="skel">&nbsp;</h2></header><div class="strip">${'<div class="lib-ph skel"></div>'.repeat(7)}</div></section>`);
      ph._cat = c;
      shelves.appendChild(ph);
      lazy.observe(ph);
    }
  }
  function buildShelf(ph) {
    const c = ph._cat, all = libCatItems(kind, c.id);
    const row = rowEl(c.name, all.slice().sort(libCmp.added).slice(0, 24).map((x) => libCard(kind, x)), { hint: libNum(all.length), more: (e) => seeAll({ cat: c.id }, e) });
    if (!row) return ph.remove();
    const t = $('h2', row); t.setAttribute('translate', 'no'); t.title = c.name;
    row.classList.add('lib-in');
    ph.replaceWith(row);
  }
  // "See all" on a shelf: the grid for it, with a way back to the shelf
  function seeAll(o, e) {
    cameFrom = e && e.currentTarget ? e.currentTarget : null;
    st.back = true; st.q = ''; input.value = '';
    if (o.cat != null) st.cat = o.cat;
    else { lend(); st.cat = 'all'; st.all = true; st.order = o.order; st.filter = o.filter || 'all'; }
    swapPane(); render();
    libFocus($('.card', grid) || backBtn);
  }
  function goBack() {
    if (!st.back) return;
    Object.assign(st, { back: false, all: false, cat: 'all', q: '' });
    input.value = ''; giveBack();
    swapPane(); render();
    libFocus(cameFrom && cameFrom.isConnected ? cameFrom : $('.lh-actions .btn', shelves) || $('.card', shelves));
    cameFrom = null;
  }

  // ----- the category pane -----
  function picked() {
    const wasBack = st.back;
    st.back = false; st.all = false;
    if (st.cat === 'all' && !wasBack) shelfTop = 0;
    render();
  }
  // the pane does not know about choices made on this side of the screen: build it again for them
  function swapPane() {
    const old = pane, top = $('.cat-list', old).scrollTop;
    pane = makePane();
    old.replaceWith(pane);
    $('.cat-list', pane).scrollTop = top;
    const on = $('.cat.active', pane); if (on) on.scrollIntoView({ block: 'nearest' });
  }

  // ----- controls -----
  backBtn.onclick = goBack;
  $m('.lib-layout').onclick = (e) => {
    const b = e.target.closest('[data-l]'); if (!b) return;
    setPref('library.layout', b.dataset.l === 'grid' ? 'grid' : 'shelves');
    st.all = false; st.back = false; giveBack();
    render();
    libFocus($(`.lib-layout [data-l="${b.dataset.l}"]`, mid));
  };
  $m('.lib-filters').onclick = (e) => {
    const b = e.target.closest('[data-f]'); if (!b || b.dataset.f === st.filter) return;
    st.filter = b.dataset.f; st.lent = null;
    render();
  };
  sortBtn.onclick = () => {
    // under the button: hanging from its right edge, or from its left edge when the row wrapped and the button sits at the left
    const r = sortBtn.getBoundingClientRect(), edge = sortBtn.parentElement.getBoundingClientRect().left;
    const menu = openMenu({ x: r.right - 218 < edge ? r.left : r.right - 218, y: r.bottom + 6 }, LIB_SORTS.map(([v, label]) => ({ label, icon: v === st.order ? I.check : LIB_I.none, run: () => { st.order = v; st.lent = null; render(); libFocus(sortBtn); } })));
    libFitMenu(libMenuFrom(menu, sortBtn));
    libFocus($$('button', menu)[Math.max(0, LIB_SORTS.findIndex(([v]) => v === st.order))]);
  };
  input.value = st.q;
  const typed = debounce(() => { const q = input.value.trim(); if (q === st.q || !root.isConnected) return; st.q = q; render({ quiet: true }); }, 140);
  function clearSearch() { input.value = ''; if (st.q) { st.q = ''; render({ quiet: true }); } else head(mode === 'shelves' ? libList(kind).length : libItems(kind).length); }
  input.oninput = () => { clearBtn.classList.toggle('hidden', !input.value); typed(); };
  input.onkeydown = (e) => { if (e.key === 'Escape' && input.value) { e.preventDefault(); e.stopPropagation(); clearSearch(); } };
  clearBtn.onclick = () => { clearSearch(); input.focus(); };

  // Back out of a "See all" grid: Esc, Backspace, Alt+Left and the mouse's back button
  const free = () => st.back && mode === 'grid' && root.isConnected && !pageOpen() && !modalOpen() && !ctxMenu && $('#search').classList.contains('hidden');
  const onKey = (e) => {
    if (e.defaultPrevented || !free()) return;
    const t = e.target, typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');
    if (!((e.key === 'Escape' || e.key === 'Backspace') && !typing) && !(e.altKey && e.key === 'ArrowLeft')) return;
    e.preventDefault(); e.stopPropagation();
    goBack();
  };
  const onMouse = (e) => { if (e.button !== 3 || e.defaultPrevented || !free()) return; e.preventDefault(); goBack(); };
  // TV mode steps to whatever lies nearest in a straight line. Between the three columns of this screen that lands on
  // odd spots (a search field, which then keeps the arrows for itself), so left and right have fixed stops here:
  // the rail, the category you are in, what the screen is about.
  const onNav = (e) => {
    if (e.key === 'ArrowDown') return onNavDown(e);
    if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || (!navOn() && !e.pad) || e.defaultPrevented || e.altKey) return;
    if (!root.isConnected || pageOpen() || modalOpen() || ctxMenu || !$('#search').classList.contains('hidden')) return;
    const t = navEl && navEl.isConnected ? navEl : document.activeElement, right = e.key === 'ArrowRight';
    if (!t || !t.closest) return;
    if (t.tagName === 'INPUT' && (t.selectionStart !== t.selectionEnd || t.selectionEnd !== (right ? t.value.length : 0))) return; // moving through what you typed
    let to = null;
    if (t.closest('#rail')) to = right ? $('.cat.active', pane) : null;
    else if (pane.contains(t)) {
      if (!right) to = t.classList.contains('cm-open') ? null : $(`#rail [data-view="${kind}"]`);
      else if (t.tagName === 'INPUT' || t.classList.contains('cat')) {
        const top = mid.getBoundingClientRect().top + 60;
        const inView = (el) => { const r = el.getBoundingClientRect(); return r.top >= top && r.top < innerHeight - 60; };
        const play = $('.lh-actions .btn', shelves);
        to = mode === 'shelves' ? (play && inView(play) ? play : $$('.shelf:not(.lib-wait)', shelves).map((s) => $('.card, .cont', s)).find((c) => c && inView(c)))
          : grid.classList.contains('hidden') ? $('.btn', none) : $$('.card', grid).find(inView);
      }
    } else if (mid.contains(t) && !right) {
      const r = t.getBoundingClientRect();
      const more = navCands(mid).some((el) => { const b = el.getBoundingClientRect(); return el !== t && !el.contains(t) && b.left < r.left - 4 && Math.min(b.bottom, r.bottom) - Math.max(b.top, r.top) > 4; });
      if (!more) to = $('.cat.active', pane);
    }
    if (!to) return;
    e.preventDefault(); e.stopPropagation();
    navFocus(to);
  };
  // A Continue watching card that has the focus is lifted, so its neighbours count as lying lower: down would walk
  // sideways through the row. From there it goes to the nearest poster of the row below.
  function onNavDown(e) {
    if ((!navOn() && !e.pad) || e.defaultPrevented || e.altKey || !root.isConnected || pageOpen() || modalOpen() || ctxMenu || !$('#search').classList.contains('hidden')) return;
    const t = navEl && navEl.isConnected ? navEl : document.activeElement;
    if (!t || !contSlot || !contSlot.contains(t)) return;
    const rows = $$('.shelf:not(.lib-wait)', shelves), row = rows[rows.indexOf(t.closest('.shelf')) + 1]; if (!row) return;
    const center = (el) => { const r = el.getBoundingClientRect(); return r.left + r.width / 2; }, x = center(t);
    const to = $$('.card', row).reduce((a, b) => (!a || Math.abs(center(b) - x) < Math.abs(center(a) - x) ? b : a), null);
    if (!to) return;
    e.preventDefault(); e.stopPropagation();
    navFocus(to);
  }
  document.addEventListener('keydown', onNav, true);
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('mouseup', onMouse);

  // ----- what happens elsewhere -----
  // the player stopped: where you are in a film, and what there is to continue, has moved on
  const afterPlay = (key) => {
    if (!root.isConnected) return;
    if (shelvesBuilt) { drawCont(); if (hero) hero.refresh(); }
    const [k, id] = String(key || '').split(':');
    const it = k === 'vod' && kind === 'vod' ? libFromId('vod', id) : null;
    if (it) libChanged('vod', it.id);
  };
  onPlayer((now, before) => { if (now || !before) return; afterPlay(before.key); setTimeout(() => afterPlay(before.key), 600); });
  const onChange = (k) => {
    if (k !== kind || !root.isConnected) return;
    if (hero) hero.refresh();
    if (shelvesBuilt) { drawMine(); drawCont(); }
    if (favN() !== favShown) swapPane();
    if (mode === 'grid' && (st.cat === 'fav' || st.filter === 'new')) drawGrid({ keep: true });
  };
  libWatchers.add(onChange);

  onLeave(() => {
    libAgain = { kind, mode, top: mode === 'shelves' ? shelves.scrollTop : shelfTop, spot: mode === 'grid' ? gridSpot() : null };
    queueMicrotask(() => { libAgain = null; });
    if (hero) hero.stop();
    if (lazy) lazy.disconnect();
    if (grid._io) grid._io.disconnect();
    libWatchers.delete(onChange);
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('keydown', onNav, true);
    document.removeEventListener('mouseup', onMouse);
  });

  render({ upTo: again && again.spot ? again.spot.n : 0 });
  // rebuilt in place (a refresh, a category unlocked): back to the same spot
  if (again) {
    queueMicrotask(() => {
      if (!root.isConnected) return;
      if (mode === 'shelves') shelves.scrollTop = again.top;
      else if (again.spot) gridReturn(again.spot);
    });
    if (mode !== 'shelves') shelfTop = again.top;
  }
  return root;
}
