'use strict';
/* global orbyt */

// ---------- helpers ----------
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const keyOf = (it) => it._k || (it._k = norm(it.name));
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const initials = (name) => esc(String(name || '?').replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?');
const clock = (ms) => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const hms = (s) => { s = Math.max(0, Math.floor(s)); const hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60; return hh ? `${hh}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : `${mm}:${String(ss).padStart(2, '0')}`; };
const dur = (s) => { if (!s) return ''; const hh = Math.floor(s / 3600), mm = Math.round((s % 3600) / 60); return hh ? `${hh}h ${mm}m` : `${mm} min`; };
const imgOk = (src) => (src && /^https?:\/\//i.test(src) ? src : '');

const I = {
  play: '<svg viewBox="0 0 24 24" class="fill"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5z"/></svg>',
  heart: '<svg viewBox="0 0 24 24"><path d="M12 20s-7-4.4-9-8.6C1.6 8.2 3.6 5 6.8 5c2 0 3.4 1.1 5.2 3 1.8-1.9 3.2-3 5.2-3 3.2 0 5.2 3.2 3.8 6.4C19 15.6 12 20 12 20z"/></svg>',
  star: '<svg viewBox="0 0 24 24"><path d="m12 2.8 2.8 5.8 6.3.9-4.6 4.4 1.1 6.3L12 17.3l-5.6 2.9 1.1-6.3L2.9 9.5l6.3-.9z"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  restart: '<svg viewBox="0 0 24 24"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>',
  film: '<svg viewBox="0 0 24 24"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="m10 9 5 3-5 3z"/></svg>',
  grid: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>',
  clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>',
  stop: '<svg viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>',
};

function toast(msg, err) {
  const t = h(`<div class="toast ${err ? 'err' : ''}">${esc(msg)}</div>`);
  $('#toasts').appendChild(t);
  setTimeout(() => t.remove(), err ? 5000 : 2800);
}

// Images fade in when loaded and fall back to a placeholder when broken.
document.addEventListener('load', (e) => { if (e.target.tagName === 'IMG') e.target.classList.add('ok'); }, true);
document.addEventListener('error', (e) => {
  const img = e.target; if (img.tagName !== 'IMG') return;
  const fb = img.dataset.fb;
  if (fb) img.replaceWith(h(fb)); else img.remove();
}, true);

// Renders long lists in chunks as you scroll, so 20.000+ items stay smooth.
function chunked(container, items, render, { root, size = 90, after } = {}) {
  if (container._io) container._io.disconnect();
  container.innerHTML = '';
  let i = 0;
  const sentinel = h('<div class="sentinel"></div>');
  container.appendChild(sentinel);
  const more = () => {
    const frag = document.createDocumentFragment();
    const end = Math.min(i + size, items.length);
    const added = [];
    for (; i < end; i++) { const el = render(items[i], i); frag.appendChild(el); added.push(el); }
    container.insertBefore(frag, sentinel);
    if (after) after(added);
    if (i >= items.length) io.disconnect();
  };
  const io = new IntersectionObserver((en) => { if (en[0].isIntersecting) more(); }, { root: root || null, rootMargin: '1200px 0px' });
  container._io = io;
  more();
  io.observe(sentinel);
}

// ---------- state ----------
const S = {
  account: null, cats: {}, lists: {}, byId: {}, catCount: {}, user: null, playing: null, view: 'home',
  live: { cat: 'all', q: '', sel: null },
  vod: { cat: 'all', q: '', sort: 'added' },
  series: { cat: 'all', q: '', sort: 'added' },
};
const epgCache = new Map();

function show(id) { for (const s of ['login', 'loading', 'shell']) $('#' + s).classList.toggle('hidden', s !== id); }

// ---------- boot / login ----------
async function boot() {
  show('loading');
  try {
    const r = await orbyt.restore();
    if (!r) return showLogin();
    S.account = r.account;
    if (r.offline) toast('Server unreachable right now: using saved lists.', true);
    await loadAll();
  } catch (e) { showLogin(e.message); }
}

function showLogin(err) {
  show('login');
  const box = $('#login-error');
  box.textContent = err || ''; box.classList.toggle('hidden', !err);
  setTimeout(() => $('#login-form [name=server]').focus(), 50);
}

$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target, btn = $('button', f);
  btn.disabled = true; btn.firstElementChild.textContent = 'Connecting…';
  try {
    const r = await orbyt.login({ server: f.server.value, username: f.username.value, password: f.password.value });
    S.account = r.account;
    f.reset();
    await loadAll();
  } catch (err) {
    showLogin(err.message);
  } finally { btn.disabled = false; btn.firstElementChild.textContent = 'Sign in'; }
});

async function loadAll(force) {
  show('loading');
  const txt = $('#loading-text');
  const kinds = ['live', 'vod', 'series'];
  const names = { live: 'channels', vod: 'movies', series: 'series' };
  const done = new Set();
  const update = () => { txt.textContent = `Loading: ${kinds.filter((k) => !done.has(k)).map((k) => names[k]).join(', ') || 'done'}…`; };
  update();
  await Promise.all(kinds.map(async (k) => {
    try {
      const [cats, list] = await Promise.all([orbyt.categories(k, force), orbyt.list(k, force)]);
      S.cats[k] = cats; S.lists[k] = list;
    } catch (e) {
      S.cats[k] = S.cats[k] || []; S.lists[k] = S.lists[k] || [];
      toast(`Failed to load ${names[k]}: ${e.message}`, true);
    }
    done.add(k); update();
  }));
  for (const k of kinds) {
    S.byId[k] = new Map(S.lists[k].map((x) => [x.id, x]));
    const c = {}; for (const x of S.lists[k]) c[x.cat] = (c[x.cat] || 0) + 1;
    S.catCount[k] = c;
  }
  S.lists.live.sort((a, b) => (a.num || 1e9) - (b.num || 1e9));
  S.user = await orbyt.user();
  show('shell');
  go(S.view || 'home');
}

// ---------- navigation ----------
$('#sidebar').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'search-btn') return openSearch();
  go(b.dataset.view);
});

function go(view) {
  S.view = view;
  $$('#sidebar [data-view]').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
  const v = $('#view');
  v.innerHTML = '';
  const page = ({ home: Home, live: Live, vod: () => Library('vod'), series: () => Library('series'), favorites: Favorites, settings: Settings })[view]();
  v.appendChild(page);
}

// ---------- player ----------
orbyt.on('player:state', (s) => {
  S.playing = s.playing ? s : null;
  const np = $('#now-playing');
  if (!s.playing) { np.classList.add('hidden'); if (S.view === 'home') go('home'); }
  else {
    np.classList.remove('hidden');
    np.innerHTML = `<span class="dot"></span><span>Now</span><b>${esc(s.title)}</b><button id="np-stop">Stop</button>`;
    $('#np-stop').onclick = () => orbyt.stop();
  }
  $$('.ch.playing').forEach((el) => el.classList.remove('playing'));
  if (s.playing && s.mode === 'live') $$(`.ch[data-id="${s.key.split(':')[1]}"]`).forEach((el) => el.classList.add('playing'));
});
orbyt.on('progress', ({ key, entry }) => { if (S.user) S.user.progress[key] = entry; });

// ---------- updates ----------
function updateText(u) {
  switch (u && u.status) {
    case 'checking': return 'Checking for updates…';
    case 'downloading': return `Downloading v${u.version || ''}… ${u.percent || 0}%`;
    case 'ready': return `Version ${u.version} is ready. Restart to update.`;
    case 'latest': return 'You have the latest version.';
    case 'dev': return 'Updates only work in the installed app.';
    case 'error': return 'Could not check for updates right now.';
    default: return 'Orbyt checks for new versions automatically.';
  }
}
function renderUpdateRow(u) {
  S.update = u;
  const t = $('#s-upd'), b = $('#s-upd-btn');
  if (t) t.textContent = updateText(u);
  if (b) { b.textContent = u && u.status === 'ready' ? 'Restart & update' : 'Check now'; b.disabled = !!u && (u.status === 'checking' || u.status === 'downloading'); b.classList.toggle('primary', !!u && u.status === 'ready'); }
}
orbyt.on('update', (u) => {
  renderUpdateRow(u);
  if (u.status === 'ready' && !$('#upd-banner')) {
    const el = h(`<div id="upd-banner"><span class="dot"></span><span>Orbyt ${esc(u.version)} is ready</span><button class="btn small primary">Restart</button><button class="x" title="Later">✕</button></div>`);
    $('button.primary', el).onclick = () => orbyt.installUpdate();
    $('.x', el).onclick = () => el.remove();
    document.body.appendChild(el);
  }
});

async function run(p) { try { await p; } catch (e) { toast(e.message, true); } }

function playChannel(list, index) {
  const ch = list[index];
  S.user.recent = [ch.id, ...S.user.recent.filter((x) => x !== ch.id)].slice(0, 30);
  run(orbyt.playLive({ channels: list.map((c) => ({ id: c.id, name: c.name, num: c.num, logo: c.logo })), index }));
}
function playMovie(m, fromStart) {
  run(orbyt.playVod({ id: m.id, name: m.name, ext: m.ext, poster: m.poster, year: m.year, fromStart }));
}
function flatEpisodes(info) { return info.seasons.flatMap((s) => s.episodes); }
function playEpisode(info, ep, fromStart) {
  const eps = flatEpisodes(info);
  run(orbyt.playSeries({ series: { id: info.id, name: info.name, poster: info.poster }, episodes: eps, index: Math.max(0, eps.findIndex((e) => e.id === ep.id)), fromStart }));
}

const isFav = (kind, id) => S.user.favorites[kind].includes(id);
async function toggleFav(kind, id) {
  S.user.favorites[kind] = await orbyt.toggleFav(kind, id);
  toast(isFav(kind, id) ? 'Added to favorites' : 'Removed from favorites');
  return isFav(kind, id);
}

// ---------- EPG ----------
const epgQueue = []; let epgActive = 0;
function getEpg(id, limit = 2) {
  const c = epgCache.get(id + ':' + limit);
  if (c && c.until > Date.now()) return Promise.resolve(c.list);
  return new Promise((resolve) => { epgQueue.push({ id, limit, resolve }); pumpEpg(); });
}
function pumpEpg() {
  while (epgActive < 5 && epgQueue.length) {
    const job = epgQueue.shift(); epgActive++;
    orbyt.epg(job.id, job.limit).catch(() => []).then((list) => {
      const until = list[0] ? Math.min(list[0].end, Date.now() + 15 * 60000) : Date.now() + 10 * 60000;
      epgCache.set(job.id + ':' + job.limit, { list, until });
      epgActive--; job.resolve(list); pumpEpg();
    });
  }
}
const pct = (p) => Math.max(0, Math.min(100, ((Date.now() - p.start) / (p.end - p.start)) * 100));

// ---------- shared bits ----------
function logoHtml(src, name) {
  const fb = `<span class="initials">${initials(name)}</span>`;
  return imgOk(src) ? `<img src="${esc(src)}" loading="lazy" decoding="async" data-fb='${fb}'>` : fb;
}

function posterCard(kind, it) {
  const p = kind === 'vod' ? S.user.progress['vod:' + it.id] : null;
  const prog = p && !p.done && p.dur ? `<div class="prog"><i style="width:${(p.pos / p.dur) * 100}%"></i></div>` : '';
  const meta = [it.year, kind === 'series' && it.genre ? it.genre.split(/[,/]/)[0] : ''].filter(Boolean).join(' · ');
  const el = h(`<div class="card" data-id="${it.id}">
    <div class="poster">
      <div class="ph">${esc(it.name)}</div>
      ${imgOk(it.poster) ? `<img src="${esc(it.poster)}" loading="lazy" decoding="async">` : ''}
      ${it.rating ? `<div class="badge">${I.star}${(+it.rating).toFixed(1)}</div>` : ''}
      ${isFav(kind, it.id) ? `<div class="heart">${I.heart}</div>` : ''}
      <div class="play-hover"><span>${I.play}</span></div>
      ${prog}
    </div>
    <div class="card-title">${esc(it.name)}</div>
    <div class="card-meta">${esc(meta) || '&nbsp;'}</div>
  </div>`);
  el.onclick = () => (kind === 'vod' ? openMovie(it) : openSeries(it));
  return el;
}

function catPane(kind, title, state, onPick, extra = []) {
  const cats = S.cats[kind];
  const counts = S.catCount[kind];
  const pane = h(`<aside class="cats"><div class="cats-head"><h2>${title}</h2><input placeholder="Search categories…" spellcheck="false"></div><div class="cat-list scroll"></div></aside>`);
  const list = $('.cat-list', pane);
  const render = (q) => {
    list.innerHTML = '';
    const items = [
      { id: 'all', name: 'All', n: S.lists[kind].length, icon: I.grid },
      ...extra,
      { sep: true },
      ...cats.filter((c) => counts[c.id] && (!q || norm(c.name).includes(q))).map((c) => ({ id: c.id, name: c.name, n: counts[c.id] })),
    ];
    for (const c of items) {
      if (c.sep) { if (!q) list.appendChild(h('<div class="cat-sep"></div>')); continue; }
      if (q && !c.n && c.id !== state.cat) continue;
      const b = h(`<button class="cat ${state.cat === c.id ? 'active' : ''}">${c.icon || ''}<span class="t">${esc(c.name)}</span><span class="n">${c.n ?? ''}</span></button>`);
      b.onclick = () => { state.cat = c.id; $$('.cat', list).forEach((x) => x.classList.remove('active')); b.classList.add('active'); onPick(); };
      list.appendChild(b);
    }
  };
  $('input', pane).oninput = debounce((e) => render(norm(e.target.value.trim())), 100);
  render('');
  return pane;
}

// ---------- LIVE ----------
function liveItems() {
  const st = S.live; let arr;
  if (st.cat === 'fav') arr = S.user.favorites.live.map((id) => S.byId.live.get(id)).filter(Boolean);
  else if (st.cat === 'recent') arr = S.user.recent.map((id) => S.byId.live.get(id)).filter(Boolean);
  else arr = st.cat === 'all' ? S.lists.live : S.lists.live.filter((c) => c.cat === st.cat);
  if (st.q) { const q = norm(st.q); arr = arr.filter((c) => keyOf(c).includes(q)); }
  return arr;
}

function Live() {
  const st = S.live;
  const root = h('<div class="view panes live"></div>');
  const catName = () => ({ all: 'All channels', fav: 'Favorite channels', recent: 'Recently watched' })[st.cat] || (S.cats.live.find((c) => c.id === st.cat) || {}).name || '';
  root.appendChild(catPane('live', 'Live TV', st, () => renderList(), [
    { id: 'fav', name: 'Favorites', n: S.user.favorites.live.length, icon: I.heart },
    { id: 'recent', name: 'Recently watched', n: S.user.recent.length, icon: I.clock },
  ]));
  const mid = h(`<section class="mid">
    <div class="mid-head"><h3></h3><div class="search-field">${I.search}<input placeholder="Search channels…" spellcheck="false"></div></div>
    <div class="ch-list scroll" tabindex="0"></div></section>`);
  const detail = h('<aside class="detail"></aside>');
  root.append(mid, detail);
  const listEl = $('.ch-list', mid);
  const input = $('input', mid); input.value = st.q;
  input.oninput = debounce(() => { st.q = input.value.trim(); renderList(); }, 120);
  let items = [];

  const epgIo = new IntersectionObserver((en) => {
    for (const e of en) {
      if (!e.isIntersecting) continue;
      epgIo.unobserve(e.target);
      const row = e.target, id = +row.dataset.id;
      getEpg(id).then((list) => {
        const now = list.find((p) => p.start <= Date.now() && p.end > Date.now()) || list[0];
        if (!now) return;
        $('.ch-epg', row).textContent = `${clock(now.start)}  ${now.title}`;
        $('.ch-bar', row).innerHTML = `<i style="width:${pct(now)}%"></i>`;
      });
    }
  }, { root: listEl, rootMargin: '200px 0px' });

  function row(c, i) {
    const playing = S.playing && S.playing.key === 'live:' + c.id;
    const fav = isFav('live', c.id);
    const el = h(`<div class="ch ${st.sel === c.id ? 'sel' : ''} ${playing ? 'playing' : ''}" data-id="${c.id}">
      <div class="ch-num">${c.num || ''}</div>
      <div class="ch-logo">${logoHtml(c.logo, c.name)}</div>
      <div class="ch-info"><div class="ch-name">${esc(c.name)}</div><div class="ch-epg">&nbsp;</div><div class="ch-bar"></div></div>
      <div class="ch-actions"><button class="fav ${fav ? 'on' : ''}" title="Favorite">${I.heart}</button><button class="pl" title="Play">${I.play}</button></div>
    </div>`);
    el.onclick = (e) => {
      if (e.target.closest('.fav')) { toggleFav('live', c.id).then((on) => e.target.closest('.fav').classList.toggle('on', on)); return; }
      if (e.target.closest('.pl')) return playChannel(items, i);
      select(c.id);
    };
    el.ondblclick = (e) => { if (!e.target.closest('button')) playChannel(items, i); };
    return el;
  }

  function renderList() {
    items = liveItems();
    $('h3', mid).innerHTML = `${esc(catName())}<span class="count">${items.length}</span>`;
    epgIo.disconnect();
    if (!items.length) { listEl.innerHTML = `<div class="empty big"><b>No channels</b>${st.cat === 'fav' ? 'Click the heart on a channel to add it here.' : 'Nothing found.'}</div>`; return; }
    chunked(listEl, items, row, { root: listEl, after: (els) => els.forEach((el) => epgIo.observe(el)) });
    if (!st.sel || !items.some((c) => c.id === st.sel)) select(items[0].id, true);
    else renderDetail();
  }

  function select(id, quiet) {
    st.sel = id;
    $$('.ch.sel', listEl).forEach((el) => el.classList.remove('sel'));
    const el = $(`.ch[data-id="${id}"]`, listEl);
    if (el) { el.classList.add('sel'); if (!quiet) el.scrollIntoView({ block: 'nearest' }); }
    renderDetail();
  }

  async function renderDetail() {
    const c = S.byId.live.get(st.sel);
    if (!c) { detail.innerHTML = ''; return; }
    const fav = isFav('live', c.id);
    detail.innerHTML = `<div class="detail-top">
      <div class="logo-box">${logoHtml(c.logo, c.name)}</div>
      <div><h3>${esc(c.name)}</h3><div style="color:var(--muted);font-size:12.5px;margin-top:3px">${c.num ? 'Channel ' + c.num : ''}${c.archive ? ' · Catch-up ' + c.archiveDays + ' days' : ''}</div></div>
      <div class="row"><button class="btn primary" id="d-play">${I.play}<span>Watch</span></button><button class="btn icon ${fav ? 'on' : ''}" id="d-fav" title="Favorite">${I.heart}</button></div>
    </div><div class="epg-list scroll"><div class="empty">Loading guide…</div></div>`;
    $('#d-play', detail).onclick = () => { const i = items.findIndex((x) => x.id === c.id); playChannel(i >= 0 ? items : [c], Math.max(0, i)); };
    $('#d-fav', detail).onclick = async (e) => { const on = await toggleFav('live', c.id); e.currentTarget.classList.toggle('on', on); const r = $(`.ch[data-id="${c.id}"] .fav`, listEl); if (r) r.classList.toggle('on', on); };
    const list = await getEpg(c.id, 10);
    if (st.sel !== c.id) return;
    const box = $('.epg-list', detail);
    if (!list.length) { box.innerHTML = '<div class="empty">No program guide for this channel.</div>'; return; }
    box.innerHTML = list.map((p) => {
      const now = p.start <= Date.now() && p.end > Date.now();
      return `<div class="epg-item ${now ? 'now' : ''}"><div class="epg-time">${clock(p.start)}</div><div>
        <div class="epg-title">${esc(p.title)}${now ? '<span class="tag-live">NOW</span>' : ''}</div>
        ${now ? `<div class="ch-bar"><i style="width:${pct(p)}%"></i></div>` : ''}
        ${p.desc ? `<div class="epg-desc">${esc(p.desc)}</div>` : ''}</div></div>`;
    }).join('');
  }

  listEl.addEventListener('keydown', (e) => {
    const i = items.findIndex((c) => c.id === st.sel);
    if (e.key === 'ArrowDown' && i < items.length - 1) { e.preventDefault(); select(items[i + 1].id); }
    else if (e.key === 'ArrowUp' && i > 0) { e.preventDefault(); select(items[i - 1].id); }
    else if (e.key === 'Enter' && i >= 0) playChannel(items, i);
  });

  renderList();
  setTimeout(() => listEl.focus({ preventScroll: true }), 30);
  return root;
}

// ---------- MOVIES / SERIES ----------
function libItems(kind) {
  const st = S[kind];
  let arr = st.cat === 'all' ? S.lists[kind].slice() : st.cat === 'fav'
    ? S.user.favorites[kind].map((id) => S.byId[kind].get(id)).filter(Boolean)
    : S.lists[kind].filter((x) => x.cat === st.cat);
  if (st.q) { const q = norm(st.q); arr = arr.filter((x) => keyOf(x).includes(q)); }
  const sorts = {
    added: (a, b) => b.added - a.added,
    name: (a, b) => a.name.localeCompare(b.name, 'en-GB'),
    rating: (a, b) => b.rating - a.rating,
    year: (a, b) => (+b.year || 0) - (+a.year || 0),
  };
  if (st.cat !== 'fav' || st.sort !== 'added') arr.sort(sorts[st.sort]);
  return arr;
}

function Library(kind) {
  const st = S[kind];
  const title = kind === 'vod' ? 'Movies' : 'Series';
  const root = h('<div class="view panes"></div>');
  root.appendChild(catPane(kind, title, st, () => render(), [{ id: 'fav', name: 'Favorites', n: S.user.favorites[kind].length, icon: I.heart }]));
  const mid = h(`<section class="mid">
    <div class="mid-head"><h3></h3>
      <select class="input"><option value="added">Recently added</option><option value="name">A–Z</option><option value="rating">Rating</option><option value="year">Year</option></select>
      <div class="search-field">${I.search}<input placeholder="Search ${title.toLowerCase()}…" spellcheck="false"></div></div>
    <div class="scroll" style="flex:1"><div class="grid"></div></div></section>`);
  root.appendChild(mid);
  const sel = $('select', mid); sel.value = st.sort;
  sel.onchange = () => { st.sort = sel.value; render(); };
  const input = $('input', mid); input.value = st.q;
  input.oninput = debounce(() => { st.q = input.value.trim(); render(); }, 140);
  const scroller = $('.scroll', mid), grid = $('.grid', mid);
  function render() {
    const items = libItems(kind);
    const name = st.cat === 'all' ? `All ${title.toLowerCase()}` : st.cat === 'fav' ? 'Favorites' : (S.cats[kind].find((c) => c.id === st.cat) || {}).name;
    $('h3', mid).innerHTML = `${esc(name)}<span class="count">${items.length.toLocaleString('en-GB')}</span>`;
    scroller.scrollTop = 0;
    if (!items.length) { grid.innerHTML = `<div class="empty big" style="grid-column:1/-1"><b>Nothing found</b>${st.cat === 'fav' ? 'Add titles with the heart.' : 'Try a different search term or category.'}</div>`; return; }
    chunked(grid, items, (it) => posterCard(kind, it), { root: scroller, size: 72 });
  }
  render();
  return root;
}

// ---------- modals ----------
function openModal(html) {
  const m = $('#modal'), card = $('#modal-card');
  card.innerHTML = html; card.scrollTop = 0;
  m.classList.remove('hidden');
  return card;
}
function closeModal() { $('#modal').classList.add('hidden'); $('#modal-card').innerHTML = ''; }
$('#modal').addEventListener('mousedown', (e) => { if (e.target.id === 'modal') closeModal(); });

function heroHtml({ backdrop, poster, name, meta, plot, credits, actions, extra = '' }) {
  return `<button class="m-close">${I.x}</button>
  <div class="m-hero">
    <div class="m-backdrop" style="background-image:url('${esc(imgOk(backdrop) || imgOk(poster))}')"></div>
    <div class="m-body">
      <div class="poster"><div class="ph">${esc(name)}</div>${imgOk(poster) ? `<img src="${esc(poster)}">` : ''}</div>
      <div><h1 class="m-title">${esc(name)}</h1><div class="m-meta">${meta}</div>
        ${plot ? `<p class="m-plot">${esc(plot)}</p>` : ''}${credits}${extra}<div class="m-actions">${actions}</div></div>
    </div>
  </div>`;
}
const metaHtml = (i, extra = []) => [
  i.rating ? `<span class="rate">${I.star}${(+i.rating).toFixed(1)}</span>` : '',
  i.year ? `<span>${esc(i.year)}</span>` : '', ...extra,
  ...(i.genre ? i.genre.split(/[,/]/).slice(0, 3).map((g) => `<span class="chip">${esc(g.trim())}</span>`) : []),
].filter(Boolean).join('');
const creditsHtml = (i) => `<div class="m-credits">${i.director ? `<div><b>Director</b> ${esc(i.director)}</div>` : ''}${i.cast ? `<div><b>Cast</b> ${esc(i.cast.split(',').slice(0, 6).join(', '))}</div>` : ''}</div>`;

async function openMovie(base) {
  const card = openModal(`<button class="m-close">${I.x}</button><div class="m-loading"><div class="spinner"></div></div>`);
  $('.m-close', card).onclick = closeModal;
  let info;
  try { info = await orbyt.vodInfo(base.id); } catch { info = {}; }
  const m = { ...base, ...Object.fromEntries(Object.entries(info).filter(([, v]) => v)), id: base.id, name: base.name, ext: info.ext || base.ext, poster: base.poster || info.poster };
  const draw = () => {
    const p = S.user.progress['vod:' + m.id];
    const resume = p && !p.done && p.pos > 30;
    const fav = isFav('vod', m.id);
    card.innerHTML = heroHtml({
      backdrop: m.backdrop, poster: m.poster, name: m.name, plot: m.plot, credits: creditsHtml(m),
      meta: metaHtml(m, [m.duration ? `<span>${dur(m.duration)}</span>` : '']),
      extra: resume ? `<div class="m-prog"><div class="bar"><i style="width:${(p.pos / p.dur) * 100}%"></i></div><span>${dur(p.dur - p.pos)} left · stopped at ${hms(p.pos)}</span></div>` : '',
      actions: `<button class="btn primary" data-a="play">${I.play}<span>${resume ? 'Resume' : 'Play'}</span></button>
        ${resume ? `<button class="btn" data-a="start">${I.restart}<span>From start</span></button>` : ''}
        <button class="btn icon ${fav ? 'on' : ''}" data-a="fav" title="Favorite">${I.heart}</button>
        ${m.trailer ? `<button class="btn" data-a="trailer">${I.film}<span>Trailer</span></button>` : ''}`,
    });
    $('.m-close', card).onclick = closeModal;
    card.onclick = async (e) => {
      const a = e.target.closest('[data-a]'); if (!a) return;
      if (a.dataset.a === 'play') { playMovie(m, false); closeModal(); }
      if (a.dataset.a === 'start') { playMovie(m, true); closeModal(); }
      if (a.dataset.a === 'fav') { await toggleFav('vod', m.id); draw(); }
      if (a.dataset.a === 'trailer') orbyt.openExternal('https://www.youtube.com/watch?v=' + encodeURIComponent(m.trailer));
    };
  };
  draw();
}

function nextEpisode(info) {
  const eps = flatEpisodes(info);
  let last = null;
  for (const e of eps) { const p = S.user.progress['ep:' + e.id]; if (p && (!last || p.t > last.p.t)) last = { e, p }; }
  if (!last) return { ep: eps[0], label: 'Play', resume: false };
  if (!last.p.done && last.p.pos > 30) return { ep: last.e, label: `Resume S${last.e.season} E${last.e.episode}`, resume: true };
  const i = eps.indexOf(last.e);
  if (i < eps.length - 1) return { ep: eps[i + 1], label: `Next: S${eps[i + 1].season} E${eps[i + 1].episode}`, resume: false };
  return { ep: eps[0], label: 'Watch again', resume: false };
}

async function openSeries(base, autoplay) {
  const card = openModal(`<button class="m-close">${I.x}</button><div class="m-loading"><div class="spinner"></div></div>`);
  $('.m-close', card).onclick = closeModal;
  let info;
  try { info = await orbyt.seriesInfo(base.id); } catch (e) { toast(e.message, true); closeModal(); return; }
  info = { ...info, id: base.id, name: base.name || info.name, poster: base.poster || info.poster, rating: info.rating || base.rating, year: info.year || base.year, genre: info.genre || base.genre };
  if (!info.seasons.length) { card.innerHTML = `<button class="m-close">${I.x}</button><div class="empty big"><b>${esc(info.name)}</b>No episodes found from your provider.</div>`; $('.m-close', card).onclick = closeModal; return; }
  if (autoplay) { const n = nextEpisode(info); playEpisode(info, n.ep, !n.resume); closeModal(); return; }
  const n0 = nextEpisode(info);
  let season = n0.ep.season;
  const draw = () => {
    const n = nextEpisode(info);
    const fav = isFav('series', info.id);
    const total = flatEpisodes(info).length;
    card.innerHTML = heroHtml({
      backdrop: info.backdrop, poster: info.poster, name: info.name, plot: info.plot, credits: creditsHtml(info),
      meta: metaHtml(info, [`<span>${info.seasons.length} season${info.seasons.length > 1 ? 's' : ''} · ${total} episodes</span>`]),
      actions: `<button class="btn primary" data-a="next">${I.play}<span>${esc(n.label)}</span></button>
        <button class="btn icon ${fav ? 'on' : ''}" data-a="fav" title="Favorite">${I.heart}</button>
        ${info.trailer ? `<button class="btn" data-a="trailer">${I.film}<span>Trailer</span></button>` : ''}`,
    }) + `<div class="seasons">${info.seasons.map((s) => `<button data-s="${s.number}" class="${s.number === season ? 'active' : ''}">${esc(s.name)}</button>`).join('')}</div><div class="episodes"></div>`;
    $('.m-close', card).onclick = closeModal;
    drawEpisodes();
  };
  const drawEpisodes = () => {
    const s = info.seasons.find((x) => x.number === season) || info.seasons[0];
    $('.episodes', card).innerHTML = s.episodes.map((e) => {
      const p = S.user.progress['ep:' + e.id];
      const w = p && p.dur ? (p.done ? 100 : (p.pos / p.dur) * 100) : 0;
      const img = imgOk(e.image) || imgOk(info.backdrop) || '';
      return `<div class="ep" data-ep="${e.id}">
        <div class="ep-n">${e.episode}</div>
        <div class="ep-thumb">${img ? `<img src="${esc(img)}" loading="lazy">` : ''}<div class="pl">${I.play}</div>${w ? `<div class="prog"><i style="width:${w}%"></i></div>` : ''}</div>
        <div><div class="ep-title">${esc(e.title || 'Episode ' + e.episode)}</div>${e.plot ? `<div class="ep-plot">${esc(e.plot)}</div>` : ''}</div>
        <div class="ep-side">${e.duration ? dur(e.duration) : ''}${p && p.done ? `<span class="done" title="Watched">${I.check}</span>` : ''}
          <button data-w="${e.id}" title="${p && p.done ? 'Mark as unwatched' : 'Mark as watched'}">${p && p.done ? I.restart : I.check}</button></div>
      </div>`;
    }).join('');
  };
  card.onclick = async (e) => {
    const a = e.target.closest('[data-a]');
    if (a) {
      if (a.dataset.a === 'next') { const n = nextEpisode(info); playEpisode(info, n.ep, !n.resume); closeModal(); }
      if (a.dataset.a === 'fav') { await toggleFav('series', info.id); draw(); }
      if (a.dataset.a === 'trailer') orbyt.openExternal('https://www.youtube.com/watch?v=' + encodeURIComponent(info.trailer));
      return;
    }
    const sb = e.target.closest('[data-s]');
    if (sb) { season = +sb.dataset.s; $$('.seasons button', card).forEach((b) => b.classList.toggle('active', b === sb)); drawEpisodes(); return; }
    const wb = e.target.closest('[data-w]');
    if (wb) {
      const id = +wb.dataset.w, key = 'ep:' + id, p = S.user.progress[key];
      const ep = flatEpisodes(info).find((x) => x.id === id);
      if (p && p.done) { await orbyt.clearProgress(key); delete S.user.progress[key]; }
      else S.user.progress[key] = await orbyt.markWatched(key, { kind: 'ep', id, seriesId: info.id, name: info.name, poster: info.poster, label: `S${ep.season} E${ep.episode}`, pos: 1, dur: 1 });
      draw(); return;
    }
    const epEl = e.target.closest('[data-ep]');
    if (epEl) {
      const ep = flatEpisodes(info).find((x) => x.id === +epEl.dataset.ep);
      const p = S.user.progress['ep:' + ep.id];
      playEpisode(info, ep, !(p && !p.done));
      closeModal();
    }
  };
  draw();
}

// ---------- HOME ----------
function continueList() {
  const out = []; const seen = new Set();
  const entries = Object.entries(S.user.progress).filter(([, p]) => p && !p.done && p.pos > 30).sort((a, b) => b[1].t - a[1].t);
  for (const [key, p] of entries) {
    if (p.kind === 'ep') { if (seen.has(p.seriesId)) continue; seen.add(p.seriesId); }
    out.push({ key, ...p });
  }
  return out.slice(0, 20);
}

function Home() {
  const root = h('<div class="view scroll home"></div>');
  const hr = new Date().getHours();
  const greet = hr < 6 ? 'Good night' : hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
  root.appendChild(h(`<div class="hero"><h1>${greet}${S.account && S.account.username ? ', ' + esc(S.account.username) : ''}</h1>
    <p>What are you in the mood for tonight?</p>
    <div class="stats">
      <div class="stat" data-go="live"><b>${S.lists.live.length.toLocaleString('en-GB')}</b><span>Live channels</span></div>
      <div class="stat" data-go="vod"><b>${S.lists.vod.length.toLocaleString('en-GB')}</b><span>Movies</span></div>
      <div class="stat" data-go="series"><b>${S.lists.series.length.toLocaleString('en-GB')}</b><span>Series</span></div>
      <div class="stat" data-go="favorites"><b>${S.user.favorites.live.length + S.user.favorites.vod.length + S.user.favorites.series.length}</b><span>Favorites</span></div>
    </div></div>`));
  $$('.stat', root).forEach((s) => { s.onclick = () => go(s.dataset.go); });

  const section = (title, els, more) => {
    if (!els.length) return;
    const head = h(`<div class="row-head"><h3>${title}</h3>${more ? '<button>See all</button>' : ''}</div>`);
    if (more) $('button', head).onclick = more;
    const row = h('<div class="hrow"></div>');
    els.forEach((e) => row.appendChild(e));
    root.append(head, row);
  };

  section('Continue watching', continueList().map((p) => {
    const el = h(`<div class="wide-card"><div class="thumb">${imgOk(p.poster) ? `<img src="${esc(p.poster)}" loading="lazy">` : ''}
      <div class="over"><span class="pl">${I.play}</span><div><b>${esc(p.name)}</b><span>${p.kind === 'ep' ? esc(p.label) + ' · ' : ''}${dur(p.dur - p.pos)} left</span></div></div>
      <div class="prog"><i style="width:${(p.pos / p.dur) * 100}%"></i></div></div></div>`);
    el.onclick = () => {
      if (p.kind === 'vod') { const m = S.byId.vod.get(p.id) || { id: p.id, name: p.name, poster: p.poster, ext: 'mp4' }; playMovie(m, false); }
      else openSeries(S.byId.series.get(p.seriesId) || { id: p.seriesId, name: p.name, poster: p.poster }, true);
    };
    return el;
  }));

  const tile = (c, list) => {
    const el = h(`<div class="chan-tile"><div class="ch-logo">${logoHtml(c.logo, c.name)}</div><b>${esc(c.name)}</b></div>`);
    el.onclick = () => playChannel(list, list.indexOf(c));
    return el;
  };
  const favCh = S.user.favorites.live.map((id) => S.byId.live.get(id)).filter(Boolean);
  section('Favorite channels', favCh.slice(0, 30).map((c) => tile(c, favCh)), () => { S.live.cat = 'fav'; go('live'); });
  const recent = S.user.recent.map((id) => S.byId.live.get(id)).filter(Boolean);
  section('Recently watched channels', recent.slice(0, 20).map((c) => tile(c, recent)), () => { S.live.cat = 'recent'; go('live'); });

  const newest = (kind) => S.lists[kind].slice().sort((a, b) => b.added - a.added).slice(0, 24);
  section('New: movies', newest('vod').map((m) => posterCard('vod', m)), () => { S.vod.cat = 'all'; S.vod.sort = 'added'; go('vod'); });
  section('New: series', newest('series').map((m) => posterCard('series', m)), () => { S.series.cat = 'all'; S.series.sort = 'added'; go('series'); });
  const favV = S.user.favorites.vod.map((id) => S.byId.vod.get(id)).filter(Boolean);
  section('Your movies', favV.slice(0, 24).map((m) => posterCard('vod', m)), () => { S.vod.cat = 'fav'; go('vod'); });
  const favS = S.user.favorites.series.map((id) => S.byId.series.get(id)).filter(Boolean);
  section('Your series', favS.slice(0, 24).map((m) => posterCard('series', m)), () => { S.series.cat = 'fav'; go('series'); });
  return root;
}

// ---------- FAVORITES ----------
function Favorites() {
  const root = h('<div class="view scroll"><div class="page-head"><h2>Favorites</h2></div></div>');
  const favCh = S.user.favorites.live.map((id) => S.byId.live.get(id)).filter(Boolean);
  const favV = S.user.favorites.vod.map((id) => S.byId.vod.get(id)).filter(Boolean);
  const favS = S.user.favorites.series.map((id) => S.byId.series.get(id)).filter(Boolean);
  if (!favCh.length && !favV.length && !favS.length) {
    root.appendChild(h('<div class="empty big"><b>No favorites yet</b>Click the heart on a channel, movie or series.</div>'));
    return root;
  }
  if (favCh.length) {
    root.appendChild(h('<div class="row-head"><h3>Channels</h3></div>'));
    const row = h('<div class="hrow" style="flex-wrap:wrap"></div>');
    favCh.forEach((c) => { const el = h(`<div class="chan-tile"><div class="ch-logo">${logoHtml(c.logo, c.name)}</div><b>${esc(c.name)}</b></div>`); el.onclick = () => playChannel(favCh, favCh.indexOf(c)); row.appendChild(el); });
    root.appendChild(row);
  }
  for (const [kind, arr, title] of [['vod', favV, 'Movies'], ['series', favS, 'Series']]) {
    if (!arr.length) continue;
    root.appendChild(h(`<div class="row-head"><h3>${title}</h3></div>`));
    const g = h('<div class="grid" style="padding:4px 28px 10px"></div>');
    arr.forEach((it) => g.appendChild(posterCard(kind, it)));
    root.appendChild(g);
  }
  return root;
}

// ---------- SETTINGS ----------
function Settings() {
  const root = h('<div class="view scroll"><div class="page-head"><h2>Settings</h2></div><div class="settings"></div></div>');
  const wrap = $('.settings', root);
  (async () => {
    const { settings: s, mpvFound } = await orbyt.getSettings();
    const a = S.account || {};
    const exp = a.expires ? new Date(a.expires) : null;
    const days = exp ? Math.ceil((exp - Date.now()) / 864e5) : null;
    const expCls = days == null ? '' : days < 0 ? 'bad-text' : days < 14 ? 'warn-text' : 'ok-text';
    wrap.innerHTML = `
      <div class="set-card"><h3>Account</h3>
        <div class="acc-grid">
          <div><span>Status</span><b class="${String(a.status).toLowerCase() === 'active' ? 'ok-text' : 'warn-text'}">${a.status === 'Active' ? 'Active' : esc(a.status || 'Unknown')}${a.trial ? ' (trial)' : ''}</b></div>
          <div><span>Expires</span><b class="${expCls}">${exp ? exp.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Unlimited'}</b></div>
          <div><span>Connections</span><b>${a.activeConnections ?? 0} / ${a.maxConnections || '∞'}</b></div>
          <div><span>User</span><b>${esc(a.username || '')}</b></div>
        </div>
        <div class="set-row"><div class="lbl"><b>Server</b><span>${esc(a.server || '')}</span></div><button class="btn small" id="s-refresh">Refresh lists</button><button class="btn small" id="s-logout">Sign out</button></div>
      </div>
      <div class="set-card"><h3>Playback</h3>
        ${mpvFound ? '' : '<div class="set-row"><div class="lbl"><b class="bad-text">mpv not found</b><span>Install mpv or enter the path to mpv.exe below.</span></div></div>'}
        ${tg('hwdec', 'Hardware decoding', 'Let your graphics card decode video (HEVC, 4K, HDR). Efficient and smooth.', s.hwdec)}
        ${tg('smooth', 'Smooth motion', 'Syncs video with your display: no judder on pans and sports.', s.smooth)}
        ${tg('deinterlace', 'Automatic deinterlacing', 'Keeps 1080i/576i channels sharp, without combing artifacts.', s.deinterlace)}
        ${tg('fullscreen', 'Start in fullscreen', 'The player opens fullscreen right away.', s.fullscreen)}
        ${seg('quality', 'Picture quality', 'High uses better scaling; Normal is for older PCs.', s.quality, [['high', 'High'], ['normal', 'Normal']])}
        ${seg('liveFormat', 'Live format', 'MPEG-TS is usually the most stable. Choose HLS if channels stutter.', s.liveFormat, [['ts', 'MPEG-TS'], ['m3u8', 'HLS']])}
        ${seg('bufferMB', 'Buffer', 'A larger buffer copes better with an unstable connection.', String(s.bufferMB), [['256', '256 MB'], ['512', '512 MB'], ['1024', '1 GB']])}
        ${txt('audioLang', 'Audio language', 'Preferred languages, in order (e.g. eng,en).', s.audioLang)}
        ${txt('subLang', 'Subtitle language', 'Leave empty to keep subtitles off.', s.subLang)}
        ${txt('userAgent', 'User agent', 'Only fill this in if your provider asks for it.', s.userAgent)}
        ${txt('mpvPath', 'Path to mpv.exe', 'Leave empty to detect automatically.', s.mpvPath)}
      </div>
      <div class="set-card"><h3>Player shortcuts</h3>
        <div class="keys">
          <kbd>Space</kbd><span>Play / pause</span><kbd>F</kbd><span>Fullscreen (or double-click)</span>
          <kbd>↑ / ↓</kbd><span>Previous / next channel (live) · volume (movies)</span>
          <kbd>← / →</kbd><span>Back / forward 10 sec (Shift: 1 min)</span>
          <kbd>PgUp / PgDn</kbd><span>Previous / next channel or episode</span>
          <kbd>L</kbd><span>Channel or episode list</span><kbd>A</kbd><span>Audio &amp; subtitles</span>
          <kbd>M</kbd><span>Mute</span><kbd>Esc</kbd><span>Back / exit player</span>
        </div>
        <div class="keys" style="padding-top:0"><kbd>Ctrl+K</kbd><span>Search the app</span></div>
      </div>
      <div class="set-card about-card"><h3>About Orbyt</h3>
        <div class="about-head"><span class="about-logo"></span><div><b>Orbyt <span id="s-ver"></span></b><span>Free and open source. Made with care, kept alive by people like you.</span></div></div>
        <div class="set-row"><div class="lbl"><b>Updates</b><span id="s-upd">Orbyt checks for new versions automatically.</span></div><button class="btn small" id="s-upd-btn">Check now</button></div>
        <div class="about-actions">
          <button class="btn sponsor" id="s-sponsor"><svg viewBox="0 0 24 24" width="16" height="16"><path fill="currentColor" d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 4.5 6.7 4.5c2.1 0 3.6 1.2 4.3 2.4h2c.7-1.2 2.2-2.4 4.3-2.4 3.7 0 5.8 3.9 4.3 7.3C19.5 16.4 12 21 12 21z"/></svg>Sponsor Orbyt</button>
          <button class="btn small ghost" id="s-repo">GitHub</button>
          <button class="btn small ghost" id="s-issue">Report a problem</button>
        </div>
      </div>`;
    const save = async (patch) => { await orbyt.setSettings(patch); toast('Saved. Applies from the next playback.'); };
    $$('.toggle', wrap).forEach((t) => { t.onclick = () => { t.classList.toggle('on'); save({ [t.dataset.k]: t.classList.contains('on') }); }; });
    $$('.seg', wrap).forEach((g) => g.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      $$('button', g).forEach((x) => x.classList.toggle('active', x === b));
      save({ [g.dataset.k]: g.dataset.k === 'bufferMB' ? +b.dataset.v : b.dataset.v });
    }));
    $$('input[data-k]', wrap).forEach((i) => { i.onchange = () => save({ [i.dataset.k]: i.value.trim() }); });
    $('#s-refresh', wrap).onclick = () => loadAll(true);
    const info = await orbyt.appInfo();
    $('#s-ver', wrap).textContent = 'v' + info.version;
    $('#s-sponsor', wrap).onclick = () => orbyt.openExternal(info.sponsor);
    $('#s-repo', wrap).onclick = () => orbyt.openExternal(info.repo);
    $('#s-issue', wrap).onclick = () => orbyt.openExternal(info.repo + '/issues/new/choose');
    renderUpdateRow(info.update);
    $('#s-upd-btn', wrap).onclick = async () => {
      if (S.update && S.update.status === 'ready') return orbyt.installUpdate();
      renderUpdateRow({ status: 'checking' });
      renderUpdateRow(await orbyt.checkUpdate());
    };
    $('#s-logout', wrap).onclick = async () => { await orbyt.logout(); S.view = 'home'; S.user = null; showLogin(); };
  })();
  return root;
}
const row = (label, desc, ctrl) => `<div class="set-row"><div class="lbl"><b>${label}</b><span>${desc}</span></div>${ctrl}</div>`;
const tg = (k, l, d, on) => row(l, d, `<button class="toggle ${on ? 'on' : ''}" data-k="${k}"></button>`);
const seg = (k, l, d, v, opts) => row(l, d, `<div class="seg" data-k="${k}">${opts.map(([val, t]) => `<button data-v="${val}" class="${String(v) === val ? 'active' : ''}">${t}</button>`).join('')}</div>`);
const txt = (k, l, d, v) => row(l, d, `<input class="input" data-k="${k}" value="${esc(v)}" spellcheck="false">`);

// ---------- SEARCH ----------
let srItems = [], srFocus = -1;
function openSearch() {
  if (!S.user) return;
  $('#search').classList.remove('hidden');
  const i = $('#search-input'); i.value = ''; i.focus();
  $('#search-results').innerHTML = '<div class="empty">Type to search all channels, movies and series.</div>';
}
function closeSearch() { $('#search').classList.add('hidden'); }
$('#search').addEventListener('mousedown', (e) => { if (e.target.id === 'search') closeSearch(); });
$('#search-input').addEventListener('input', debounce((e) => doSearch(e.target.value.trim()), 110));
function doSearch(q) {
  const box = $('#search-results');
  srItems = []; srFocus = -1;
  if (q.length < 2) { box.innerHTML = '<div class="empty">Type at least 2 letters.</div>'; return; }
  const n = norm(q);
  const find = (kind, max) => {
    const starts = [], has = [];
    for (const x of S.lists[kind]) { const k = keyOf(x); const i = k.indexOf(n); if (i === 0) starts.push(x); else if (i > 0) has.push(x); if (starts.length >= max) break; }
    return starts.concat(has).slice(0, max);
  };
  const groups = [['live', 'Channels', find('live', 8)], ['vod', 'Movies', find('vod', 10)], ['series', 'Series', find('series', 10)]];
  box.innerHTML = '';
  for (const [kind, title, arr] of groups) {
    if (!arr.length) continue;
    const g = h(`<div class="sr-group"><h4>${title}</h4></div>`);
    for (const x of arr) {
      const thumb = kind === 'live' ? `<div class="thumb logo-t">${logoHtml(x.logo, x.name)}</div>` : `<div class="thumb tall">${imgOk(x.poster) ? `<img src="${esc(x.poster)}" loading="lazy">` : ''}</div>`;
      const sub = kind === 'live' ? ((S.cats.live.find((c) => c.id === x.cat) || {}).name || '') : [x.year, x.rating ? '★ ' + (+x.rating).toFixed(1) : ''].filter(Boolean).join(' · ');
      const el = h(`<div class="sr">${thumb}<div><b>${esc(x.name)}</b><span>${esc(sub)}</span></div></div>`);
      el.onclick = () => pick(kind, x);
      g.appendChild(el); srItems.push({ el, kind, x });
    }
    box.appendChild(g);
  }
  if (!srItems.length) box.innerHTML = `<div class="empty">Nothing found for “${esc(q)}”.</div>`;
  else setFocus(0);
}
function setFocus(i) { srItems.forEach((s, j) => s.el.classList.toggle('focus', j === i)); srFocus = i; if (srItems[i]) srItems[i].el.scrollIntoView({ block: 'nearest' }); }
function pick(kind, x) {
  closeSearch();
  if (kind === 'live') { const list = S.lists.live.filter((c) => c.cat === x.cat); S.live.sel = x.id; playChannel(list, list.indexOf(x)); }
  else if (kind === 'vod') openMovie(x);
  else openSeries(x);
}

document.addEventListener('keydown', (e) => {
  const searchOpen = !$('#search').classList.contains('hidden');
  if ((e.ctrlKey && (e.key === 'k' || e.key === 'f'))) { e.preventDefault(); openSearch(); return; }
  if (e.key === 'Escape') { if (searchOpen) closeSearch(); else if (!$('#modal').classList.contains('hidden')) closeModal(); return; }
  if (searchOpen) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setFocus(Math.min(srItems.length - 1, srFocus + 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setFocus(Math.max(0, srFocus - 1)); }
    if (e.key === 'Enter' && srItems[srFocus]) pick(srItems[srFocus].kind, srItems[srFocus].x);
  }
});

boot();
