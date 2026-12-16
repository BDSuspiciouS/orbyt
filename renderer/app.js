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
const clock = (ms) => new Date(ms).toLocaleTimeString(ORBYT_LOCALE, { hour: '2-digit', minute: '2-digit' });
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
  rec: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.6" fill="currentColor" stroke="none"/></svg>',
  multi: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="8" height="7" rx="1.5"/><rect x="13" y="4" width="8" height="7" rx="1.5"/><rect x="3" y="13" width="8" height="7" rx="1.5"/><rect x="13" y="13" width="8" height="7" rx="1.5"/></svg>',
  listAdd: '<svg viewBox="0 0 24 24"><path d="M4 6h11M4 12h11M4 18h7M18 15v6M15 18h6"/></svg>',
  list: '<svg viewBox="0 0 24 24"><path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  folder: '<svg viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
  stop: '<svg viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none"/></svg>',
  bolt: '<svg viewBox="0 0 24 24"><path d="M13 3 5 14h6l-1 7 8-11h-6z"/></svg>',
  bell: '<svg viewBox="0 0 24 24"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>',
  sliders: '<svg viewBox="0 0 24 24"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>',
  pin: '<svg viewBox="0 0 24 24"><path d="M9 4h6l-1 5 3 3v2H7v-2l3-3z"/><path d="M12 14v6"/></svg>',
  grip: '<svg viewBox="0 0 24 24"><circle cx="9" cy="7" r="1"/><circle cx="15" cy="7" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="17" r="1"/><circle cx="15" cy="17" r="1"/></svg>',
  lock: '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  eyeOff: '<svg viewBox="0 0 24 24"><path d="M3 3l18 18M10.6 6.1A9.8 9.8 0 0 1 12 6c5 0 8.5 4.2 9.5 6-.4.8-1.4 2.2-2.8 3.5M6.6 6.6C4.6 7.9 3.2 9.8 2.5 12c1 1.8 4.5 6 9.5 6 1.6 0 3-.4 4.3-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>',
  rewind: '<svg viewBox="0 0 24 24"><path d="M11 18V6l-8 6zM21 18V6l-8 6z"/></svg>',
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
  account: null, caps: { vod: true, series: true, catchup: true }, par: { hasPin: false, lockAdult: true }, unlocked: false,
  raw: {}, cats: {}, lists: {}, settings: {}, reminders: [], recs: { active: [], scheduled: [], done: [] }, byId: {}, catCount: {}, lockedCount: {}, user: null, playing: null, view: 'home', adding: false,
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
    useAccount(r);
    if (r.offline) toast('Server unreachable right now: using saved lists.', true);
    await loadAll();
  } catch (e) { showLogin(e.message); }
}
function useAccount(r) {
  S.account = r.account; S.caps = r.caps || { vod: true, series: true, catchup: true };
  S.unlocked = false;
  for (const k of ['live', 'vod', 'series']) Object.assign(S[k], { cat: 'all', q: '', sel: null });
  epgCache.clear(); guideCache.clear();
}

let loginSrc = 'xtream', loginFile = '';
function setSrc(t) {
  loginSrc = t;
  $$('.src-tabs button').forEach((b) => b.classList.toggle('active', b.dataset.src === t));
  $$('.src-pane').forEach((p) => p.classList.toggle('hidden', p.dataset.pane !== t));
  const first = $(`.src-pane[data-pane="${t}"] input`); if (first) setTimeout(() => first.focus(), 30);
}
$$('.src-tabs button').forEach((b) => { b.onclick = () => setSrc(b.dataset.src); });
$('#pick-file').onclick = async () => {
  const f = await orbyt.pickPlaylist().catch(() => null);
  if (!f) return;
  loginFile = f;
  const chip = $('#file-chip');
  chip.innerHTML = `<span>${esc(f.split(/[\\/]/).pop())}</span><button type="button" title="Remove">${I.x}</button>`;
  chip.classList.remove('hidden');
  $('button', chip).onclick = () => { loginFile = ''; chip.classList.add('hidden'); };
  $('#login-form [name=url]').value = '';
};
$('#login-cancel').onclick = () => { S.adding = false; show('shell'); };

function showLogin(err, adding) {
  S.adding = !!adding;
  show('login');
  $('#login-cancel').classList.toggle('hidden', !S.adding);
  $('.login-head h1').textContent = S.adding ? 'Add an account' : 'Welcome to Orbyt';
  const box = $('#login-error');
  box.textContent = err || ''; box.classList.toggle('hidden', !err);
  setSrc(loginSrc);
}

$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target, btn = $('button[type=submit]', f);
  btn.disabled = true; btn.firstElementChild.textContent = loginSrc === 'm3u' ? 'Loading playlist…' : 'Connecting…';
  const input = loginSrc === 'xtream' ? { type: 'xtream', server: f.server.value, username: f.username.value, password: f.password.value }
    : loginSrc === 'm3u' ? { type: 'm3u', url: f.url.value, file: loginFile || undefined, epgUrl: f.epgUrl.value }
      : { type: 'stalker', portal: f.portal.value, mac: f.mac.value };
  input.name = f.acctName.value;
  try {
    const r = await orbyt.login(input);
    useAccount(r);
    f.reset(); loginFile = ''; $('#file-chip').classList.add('hidden');
    S.adding = false; S.view = 'home';
    await loadAll();
  } catch (err) {
    showLogin(err.message, S.adding);
  } finally { btn.disabled = false; btn.firstElementChild.textContent = 'Sign in'; }
});

// ---------- parental lock ----------
const ADULT = /\b(adult|adults|xxx|18\+|\+18|porn|erotic|for adults)\b/i;
function catLocked(kind, catId, name) {
  if (S.user.locked[kind].includes(String(catId))) return true;
  return S.par.hasPin && S.par.lockAdult && ADULT.test(name || '');
}
// The same channel in HD, FHD and 4K becomes one entry; the others stay available as qualities and as backups.
function mergeDupes(list) {
  for (const x of list) x.variants = null;
  if (S.settings.mergeDupes === false) return list;
  const first = new Map(), out = [];
  for (const x of list) {
    const key = x.cat + '|' + dupKey(x.name);
    const g = first.get(key);
    if (!g) { first.set(key, x); out.push(x); continue; }
    (g.variants || (g.variants = [g])).push(x);
  }
  for (const x of out) {
    if (!x.variants) continue;
    x.variants.sort((a, b) => (a.backup - b.backup) || (QRANK[b.quality] - QRANK[a.quality]));
    if (x.variants.some((v) => v.archive)) { x.archive = true; x.archiveDays = Math.max(...x.variants.map((v) => v.archiveDays || 0)); }
  }
  return out;
}
const chansOf = (ids) => { const seen = new Set(), out = []; for (const id of ids) { const c = S.byId.live.get(id); if (c && !seen.has(c)) { seen.add(c); out.push(c); } } return out; };
const variantOf = (c) => { const pick = S.user.prefs && S.user.prefs['q:' + c.id]; return (c.variants && c.variants.find((v) => v.id === pick)) || (c.variants ? c.variants[0] : c); };

// Tidy names once after loading: "NL▌ NPO 1 HD 8K ◉ rec" becomes "NPO 1", with NL and HD as small labels.
function prepare() {
  const clean = S.settings.cleanNames !== false;
  for (const k of ['live', 'vod', 'series']) {
    for (const c of S.cats[k] || []) { if (c._raw == null) c._raw = c.name; const t = cleanCategory(c._raw); c.cc = t.cc; c.name = clean ? t.name : c._raw; }
    for (const x of S.raw[k] || []) {
      if (x._raw == null) x._raw = x.name;
      x._k = null;
      if (k === 'live') { const t = cleanChannel(x._raw); x.cc = t.cc; x.quality = t.quality; x.backup = t.backup; x.name = clean ? t.name : x._raw; }
      else { const t = countryOf(x._raw); x.name = clean ? t.rest.trim() || x._raw : x._raw; }
    }
  }
}
const catHidden = (kind, catId) => S.user.hidden[kind].includes(String(catId));
function applyFilters() {
  for (const k of ['live', 'vod', 'series']) {
    const names = new Map((S.cats[k] || []).map((c) => [c.id, c.name]));
    const locked = {};
    S.lists[k] = (S.raw[k] || []).filter((x) => {
      if (catHidden(k, x.cat)) return false;
      if (!S.unlocked && catLocked(k, x.cat, names.get(x.cat))) { locked[x.cat] = (locked[x.cat] || 0) + 1; return false; }
      return true;
    });
    S.lockedCount[k] = locked;
    if (k === 'live') S.lists.live = mergeDupes(S.lists.live);
    S.byId[k] = new Map();
    for (const x of S.lists[k]) { S.byId[k].set(x.id, x); if (x.variants) for (const v of x.variants) S.byId[k].set(v.id, x); }
    const c = {}; for (const x of S.lists[k]) c[x.cat] = (c[x.cat] || 0) + 1;
    S.catCount[k] = c;
  }
}
function pinPrompt(title, sub) {
  return new Promise((resolve) => {
    const card = openModal(`<div class="pin-card"><div class="pin-ic">${I.lock}</div><h2>${esc(title)}</h2><p>${esc(sub || 'Enter your PIN to continue.')}</p>
      <input class="input pin-in" type="password" inputmode="numeric" maxlength="8" autocomplete="off"><div class="form-error hidden"></div>
      <div class="row"><button class="btn" data-x>Cancel</button><button class="btn primary" data-ok>Unlock</button></div></div>`);
    card.classList.add('small');
    const inp = $('.pin-in', card), err = $('.form-error', card);
    const done = (v) => { card.classList.remove('small'); closeModal(); resolve(v); };
    const ok = async () => {
      if (await orbyt.checkPin(inp.value).catch(() => false)) return done(true);
      err.textContent = 'That PIN is not correct.'; err.classList.remove('hidden'); inp.value = ''; inp.focus();
    };
    $('[data-ok]', card).onclick = ok; $('[data-x]', card).onclick = () => done(false);
    inp.onkeydown = (e) => { if (e.key === 'Enter') ok(); if (e.key === 'Escape') done(false); };
    setTimeout(() => inp.focus(), 30);
  });
}
async function unlock() {
  if (S.unlocked) return true;
  if (!S.par.hasPin) return true;
  if (!(await pinPrompt('Locked content', 'Enter your PIN to show locked categories until you close Orbyt.'))) return false;
  S.unlocked = true; applyFilters(); toast('Locked categories are visible until you close Orbyt or lock again.');
  return true;
}
function relock() { S.unlocked = false; applyFilters(); go(S.view); toast('Locked again.'); }

let ctxMenu = null;
function closeCtx() { if (ctxMenu) { ctxMenu.remove(); ctxMenu = null; } }
document.addEventListener('mousedown', (e) => { if (ctxMenu && !e.target.closest('.ctx')) closeCtx(); });
function catMenu(e, kind, cat) {
  e.preventDefault(); closeCtx();
  const locked = S.user.locked[kind].includes(String(cat.id));
  ctxMenu = h(`<div class="ctx" style="left:${e.clientX}px;top:${e.clientY}px">
    <button data-c="lock">${I.lock}<span>${locked ? 'Remove lock' : 'Lock with PIN'}</span></button>
    <button data-c="hide">${I.eyeOff}<span>Hide category</span></button></div>`);
  document.body.appendChild(ctxMenu);
  ctxMenu.onclick = async (ev) => {
    const b = ev.target.closest('[data-c]'); if (!b) return;
    closeCtx();
    if (b.dataset.c === 'lock') {
      if (!S.par.hasPin) { toast('Set a PIN first in Settings → Parental controls.', true); go('settings'); return; }
      if (locked && !(await pinPrompt('Remove lock', `Enter your PIN to unlock “${cat.name}”.`))) return;
      S.user.locked = await orbyt.catFlag(kind, cat.id, 'locked', !locked);
      toast(locked ? `“${cat.name}” is no longer locked.` : `“${cat.name}” is locked.`);
    } else {
      if (S.par.hasPin && !(await pinPrompt('Hide category', `Enter your PIN to hide “${cat.name}”.`))) return;
      S.user.hidden = await orbyt.catFlag(kind, cat.id, 'hidden', true);
      toast(`“${cat.name}” is hidden. Bring it back in Settings.`);
    }
    if (String(S[kind] && S[kind].cat) === String(cat.id)) S[kind].cat = 'all';
    applyFilters(); go(S.view);
  };
}

// ---------- accounts ----------
const SRC_LABEL = { xtream: 'Xtream', m3u: 'M3U', stalker: 'Portal' };
async function openAccounts() {
  const list = await orbyt.accounts().catch(() => []);
  const card = openModal(`<button class="m-close">${I.x}</button><div class="acc-modal"><h2>Accounts</h2><p class="sub">Switch between providers and playlists. Favourites and progress are kept per account.</p>
    <div class="acc-list">${list.map((a) => `<div class="acc-item ${a.active ? 'on' : ''}" data-id="${esc(a.id)}">
      <span class="src-badge ${a.type}">${SRC_LABEL[a.type] || a.type}</span><b>${esc(a.name)}</b>${a.active ? '<span class="cur">In use</span>' : ''}
      <div class="grow"></div>
      ${a.active ? '' : '<button class="btn small primary" data-a="use">Switch</button>'}
      <button class="btn small ghost" data-a="ren">Rename</button><button class="btn small ghost danger" data-a="del">Remove</button></div>`).join('')}</div>
    <button class="btn primary" data-a="add">+ Add account</button></div>`);
  $('.m-close', card).onclick = closeModal;
  card.onclick = async (e) => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const it = b.closest('.acc-item'), id = it && it.dataset.id;
    if (b.dataset.a === 'add') { closeModal(); showLogin('', true); return; }
    if (b.dataset.a === 'use') { closeModal(); await switchTo(id); return; }
    if (b.dataset.a === 'ren') {
      const nameEl = $('b', it); const cur = nameEl.textContent;
      nameEl.outerHTML = `<input class="input small ren" value="${esc(cur)}">`;
      const inp = $('.ren', it); inp.focus(); inp.select();
      const save = async () => { await orbyt.renameAccount(id, inp.value); openAccounts(); if (it.classList.contains('on')) S.account.name = inp.value; };
      inp.onkeydown = (ev) => { if (ev.key === 'Enter') save(); if (ev.key === 'Escape') openAccounts(); };
      inp.onblur = save;
      return;
    }
    if (b.dataset.a === 'del') {
      if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Click again to remove'; return; }
      const wasActive = it.classList.contains('on');
      const left = await orbyt.removeAccount(id);
      if (wasActive) { closeModal(); if (left.length) await switchTo(left[0].id); else { S.user = null; showLogin(); } }
      else openAccounts();
    }
  };
}
async function switchTo(id) {
  show('loading'); $('#loading-text').textContent = 'Switching account…';
  try { const r = await orbyt.switchAccount(id); useAccount(r); S.view = 'home'; if (r.offline) toast('Server unreachable right now: using saved lists.', true); await loadAll(); }
  catch (e) { toast(e.message, true); show('shell'); }
}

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
      if (k !== 'live' && S.caps[k] === false) { S.cats[k] = []; S.raw[k] = []; done.add(k); update(); return; }
      const [cats, list] = await Promise.all([orbyt.categories(k, force), orbyt.list(k, force)]);
      S.cats[k] = cats; S.raw[k] = list;
    } catch (e) {
      S.cats[k] = []; S.raw[k] = [];
      toast(`Failed to load ${names[k]}: ${e.message}`, true);
    }
    done.add(k); update();
  }));
  S.raw.live.sort((a, b) => (a.num || 1e9) - (b.num || 1e9));
  const [user, par, caps, st, rem] = await Promise.all([orbyt.user(), orbyt.parental().catch(() => S.par), orbyt.caps().catch(() => null),
    orbyt.getSettings().catch(() => null), orbyt.reminders().catch(() => [])]);
  S.user = user; S.par = par; if (caps) S.caps = caps; if (st) S.settings = st.settings || st; S.reminders = rem || [];
  if ((S.settings.lang || 'en') !== (window.ORBYT_LANG || 'en')) { localStorage.setItem('orbyt-lang', S.settings.lang || 'en'); location.reload(); return; }
  for (const k of ['hidden', 'locked', 'catOrder']) S.user[k] = { live: [], vod: [], series: [], ...(S.user[k] || {}) };
  prepare();
  applyFilters();
  // Playlists without movies or series simply don't show those sections.
  for (const k of ['vod', 'series']) $(`#sidebar [data-view="${k}"]`).classList.toggle('hidden', !S.raw[k].length);
  $('#sidebar [data-view="guide"]').classList.toggle('hidden', !S.raw.live.length);
  if ((S.view === 'vod' || S.view === 'series') && !S.raw[S.view].length) S.view = 'home';
  show('shell');
  go(S.view || 'home');
  S.loadedAt = Date.now();
  checkExpiry();
  loadRecs();
  // Optionally pick up where you left off: the last channel starts as soon as Orbyt opens.
  if (!S.startedOnce) {
    S.startedOnce = true;
    const c = S.settings.startLast && S.user.recent.length ? S.byId.live.get(S.user.recent[0]) : null;
    if (c) { const list = S.lists.live.filter((x) => x.cat === c.cat); setTimeout(() => playChannel(list, Math.max(0, list.indexOf(c))), 300); }
  }
  // First time with a big list from many countries: let people pick what they want to see.
  const countries = new Set(S.cats.live.map((c) => c.cc).filter(Boolean));
  if (!S.user.catSetup && (countries.size >= 3 || S.cats.live.length > 60)) setTimeout(() => openCatManager('live', true), 400);
}

// ---------- navigation ----------
$('#sidebar').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'search-btn') return openSearch();
  if (b.id === 'acct-btn') return openAccounts();
  go(b.dataset.view);
});

function go(view) {
  S.view = view;
  $$('#sidebar [data-view]').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
  const v = $('#view');
  v.innerHTML = '';
  closeCtx();
  if (guideTimer) { clearInterval(guideTimer); guideTimer = null; }
  const page = ({ home: Home, live: Live, guide: Guide, vod: () => Library('vod'), series: () => Library('series'), favorites: Favorites, recordings: Recordings, settings: Settings })[view]();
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
  run(orbyt.playLive({ channels: list.map((c) => {
    const v = variantOf(c);
    const alts = (c.variants || []).filter((o) => o !== v).map((o) => o.id);
    return { id: v.id, rid: c.id, epgId: c.id, name: c.name, num: c.num, logo: c.logo, archive: !!c.archive, quality: v.quality, alts };
  }), index }));
}
function playCatchupOrAsk(c, p) { if (c.archive) playCatchup(c, p); else toast('This channel does not offer catch-up.'); }
function playCatchup(c, p) {
  if (!p) return;
  if (c.variants) c = { ...c, id: (c.variants.find((v) => v.archive) || c).id };
  run(orbyt.playCatchup({ channel: { id: c.id, name: c.name, logo: c.logo }, prog: { title: p.title, start: p.start, end: p.end } }));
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
// Guide data for a time range, cached per channel for 10 minutes.
const guideCache = new Map();
async function guideFor(ids, from, to) {
  const out = {}, need = [];
  for (const id of ids) { const c = guideCache.get(id); if (c && c.until > Date.now() && c.from <= from && c.to >= to) out[id] = c.list; else need.push(id); }
  if (need.length) {
    const r = await orbyt.epgRange(need, from, to).catch(() => ({}));
    for (const id of need) { const list = r[id] || []; guideCache.set(id, { list, from, to, until: Date.now() + 10 * 60000 }); out[id] = list; }
  }
  return out;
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

// Pinned categories first (in your order), then the rest as the provider lists them.
function orderedCats(kind) {
  const pin = new Map((S.user.catOrder[kind] || []).map((id, i) => [String(id), i]));
  return S.cats[kind].map((c, i) => ({ c, i }))
    .sort((a, b) => (pin.has(String(a.c.id)) ? pin.get(String(a.c.id)) : 1e6 + a.i) - (pin.has(String(b.c.id)) ? pin.get(String(b.c.id)) : 1e6 + b.i))
    .map((x) => x.c);
}
const chips = (c) => `${c.quality ? `<span class="chip-q q${c.quality.toLowerCase()}">${c.quality}</span>` : ''}${c.archive ? `<span class="chip-q cu" title="Catch-up">${I.rewind}</span>` : ''}`;

function catPane(kind, title, state, onPick, extra = []) {
  const cats = orderedCats(kind);
  const counts = S.catCount[kind];
  const pane = h(`<aside class="cats"><div class="cats-head"><div class="cats-title"><h2>${title}</h2><button class="cm-open" title="Choose which categories you see">${I.sliders}<span>Edit</span></button></div><input placeholder="Search categories…" spellcheck="false"></div><div class="cat-list scroll"></div></aside>`);
  const list = $('.cat-list', pane);
  $('.cm-open', pane).onclick = () => openCatManager(kind);
  const render = (q) => {
    list.innerHTML = '';
    const items = [
      { id: 'all', name: 'All', n: S.lists[kind].length, icon: I.grid },
      ...extra,
      { sep: true },
      ...cats.filter((c) => (counts[c.id] || S.lockedCount[kind][c.id]) && (!q || norm(c.name).includes(q)))
        .map((c) => ({ id: c.id, name: c.name, cc: c.cc, n: counts[c.id] || S.lockedCount[kind][c.id], real: true, locked: !counts[c.id] })),
    ];
    for (const c of items) {
      if (c.sep) { if (!q) list.appendChild(h('<div class="cat-sep"></div>')); continue; }
      if (q && !c.n && c.id !== state.cat) continue;
      if (q && c.action) continue;
      const b = h(`<button class="cat ${state.cat === c.id ? 'active' : ''} ${c.locked ? 'locked' : ''} ${c.cls || ''}">${c.locked ? I.lock : c.icon || ''}${c.cc ? `<span class="cc">${esc(c.cc)}</span>` : ''}<span class="t">${esc(c.name)}</span><span class="n">${c.n ?? ''}</span></button>`);
      b.onclick = async () => {
        if (c.action) return c.action();
        if (c.locked) { if (!(await unlock())) return; state.cat = c.id; go(S.view); return; }
        state.cat = c.id; $$('.cat', list).forEach((x) => x.classList.remove('active')); b.classList.add('active'); onPick();
      };
      if (c.real) b.oncontextmenu = (e) => catMenu(e, kind, c);
      else if (c.ctx) b.oncontextmenu = c.ctx;
      list.appendChild(b);
    }
  };
  $('input', pane).oninput = debounce((e) => render(norm(e.target.value.trim())), 100);
  render('');
  return pane;
}

// ---------- LIVE ----------
const listOf = (id) => (S.user.lists || []).find((l) => l.id === String(id).replace(/^list:/, ''));
// A list shows its channels in your order, numbered 1, 2, 3… so number keys in the player follow it.
const listChans = (l) => chansOf(l ? l.ids : []).map((c, i) => Object.assign(Object.create(c), { num: i + 1 }));
function liveItems() {
  const st = S.live; let arr;
  if (String(st.cat).startsWith('list:')) arr = listChans(listOf(st.cat));
  else if (st.cat === 'fav') arr = chansOf(S.user.favorites.live);
  else if (st.cat === 'recent') arr = chansOf(S.user.recent);
  else arr = st.cat === 'all' ? S.lists.live : S.lists.live.filter((c) => c.cat === st.cat);
  if (st.q) { const q = norm(st.q); arr = arr.filter((c) => keyOf(c).includes(q)); }
  return arr;
}

function Live() {
  const st = S.live;
  const root = h('<div class="view panes live"></div>');
  if (String(st.cat).startsWith('list:') && !listOf(st.cat)) st.cat = 'all';
  const catName = () => ({ all: 'All channels', fav: 'Favorite channels', recent: 'Recently watched' })[st.cat] || (listOf(st.cat) || {}).name || (S.cats.live.find((c) => c.id === st.cat) || {}).name || '';
  root.appendChild(catPane('live', 'Live TV', st, () => renderList(), [
    { id: 'fav', name: 'Favorites', n: S.user.favorites.live.length, icon: I.heart },
    { id: 'recent', name: 'Recently watched', n: S.user.recent.length, icon: I.clock },
    ...(S.user.lists || []).map((l) => ({ id: 'list:' + l.id, name: l.name, n: chansOf(l.ids).length, icon: I.list, ctx: (e) => listMenu(e, l) })),
    { id: 'newlist', name: 'New list…', icon: I.plus, action: () => newList(), cls: 'add' },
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
    const inList = String(st.cat).startsWith('list:') && !st.q;
    const el = h(`<div class="ch ${st.sel === c.id ? 'sel' : ''} ${playing ? 'playing' : ''} ${recOn(c.id) ? 'recording' : ''}" data-id="${c.id}" ${inList ? 'draggable="true"' : ''}>
      <div class="ch-num">${c.num || ''}</div>
      <div class="ch-logo">${logoHtml(c.logo, c.name)}</div>
      <div class="ch-info"><div class="ch-name"><span>${esc(c.name)}</span>${chips(variantOf(c))}</div><div class="ch-epg">&nbsp;</div><div class="ch-bar"></div></div>
      <div class="ch-actions"><button class="fav ${fav ? 'on' : ''}" title="Favorite">${I.heart}</button><button class="pl" title="Play">${I.play}</button></div>
    </div>`);
    el.onclick = (e) => {
      if (e.target.closest('.fav')) { toggleFav('live', c.id).then((on) => e.target.closest('.fav').classList.toggle('on', on)); return; }
      if (e.target.closest('.pl')) return playChannel(items, i);
      select(c.id);
    };
    el.ondblclick = (e) => { if (!e.target.closest('button')) playChannel(items, i); };
    el.oncontextmenu = (e) => channelMenu(e, c, String(st.cat).startsWith('list:') ? listOf(st.cat) : null, () => renderList());
    return el;
  }
  // drag channels into your own order inside a list
  let dragId = null;
  listEl.addEventListener('dragstart', (e) => { const r = e.target.closest('.ch[draggable]'); if (r) { dragId = +r.dataset.id; r.classList.add('drag'); } });
  listEl.addEventListener('dragover', (e) => {
    const r = e.target.closest('.ch[draggable]'); if (!r || dragId == null) return;
    e.preventDefault();
    const over = +r.dataset.id; if (over === dragId) return;
    const dragged = $(`.ch[data-id="${dragId}"]`, listEl);
    const after = [...listEl.children].indexOf(dragged) < [...listEl.children].indexOf(r);
    r.parentNode.insertBefore(dragged, after ? r.nextSibling : r);
  });
  listEl.addEventListener('dragend', async () => {
    if (dragId == null) return;
    dragId = null;
    const l = listOf(st.cat); if (!l) return;
    // keep ids that the current filter doesn't show (hidden categories) at the end
    const shown = [...listEl.querySelectorAll('.ch')].map((x) => +x.dataset.id);
    const rest = l.ids.filter((id) => !shown.includes(id) && !shown.includes((S.byId.live.get(id) || {}).id));
    l.ids = [...shown, ...rest];
    await saveLists();
    renderList();
  });

  function renderList() {
    items = liveItems();
    $('h3', mid).innerHTML = `${esc(catName())}<span class="count">${items.length}</span>`;
    epgIo.disconnect();
    if (!items.length) { listEl.innerHTML = `<div class="empty big"><b>No channels</b>${st.cat === 'fav' ? 'Click the heart on a channel to add it here.' : String(st.cat).startsWith('list:') ? 'Right-click a channel anywhere in Live TV and choose <b>Add to list</b>, or use the list button on the channel page.' : 'Nothing found.'}</div>`; return; }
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
      <div><h3>${esc(c.name)}</h3><div style="color:var(--muted);font-size:12.5px;margin-top:3px">${c.num ? 'Channel ' + c.num : ''}${c.archive ? ' · Catch-up ' + c.archiveDays + ' days' : ''}</div>
      ${c.variants ? `<div class="qual-pick"><span>Quality</span><div class="seg small">${c.variants.map((v) => `<button data-q="${v.id}" class="${variantOf(c) === v ? 'active' : ''}">${esc(v.quality || 'Standard')}${v.backup ? ' (backup)' : ''}</button>`).join('')}</div></div>` : ''}</div>
      <div class="row"><button class="btn primary" id="d-play">${I.play}<span>Watch</span></button><button class="btn icon ${fav ? 'on' : ''}" id="d-fav" title="Favorite">${I.heart}</button>
        <button class="btn icon ${recOn(c.id) ? 'rec-on' : ''}" id="d-rec" title="${recOn(c.id) ? 'Stop recording' : 'Record what\'s on now'}">${I.rec}</button>
        <button class="btn icon" id="d-list" title="Add to a list">${I.listAdd}</button>
        <button class="btn icon" id="d-speed" title="Test stream speed">${I.bolt}</button>
        <button class="btn icon" id="d-multi" title="Watch in multiview, with up to three more channels">${I.multi}</button></div>
    </div><div class="epg-list scroll"><div class="empty">Loading guide…</div></div>`;
    $$('[data-q]', detail).forEach((b) => { b.onclick = async () => {
      S.user.prefs = await orbyt.setPref('q:' + c.id, +b.dataset.q === c.variants[0].id ? null : +b.dataset.q);
      $$('[data-q]', detail).forEach((x) => x.classList.toggle('active', x === b));
      const r = $(`.ch[data-id="${c.id}"] .ch-name`, listEl); if (r) r.innerHTML = `<span>${esc(c.name)}</span>${chips(variantOf(c))}`;
      const i = items.findIndex((x) => x.id === c.id); playChannel(i >= 0 ? items : [c], Math.max(0, i));
    }; });
    $('#d-play', detail).onclick = () => { const i = items.findIndex((x) => x.id === c.id); playChannel(i >= 0 ? items : [c], Math.max(0, i)); };
    $('#d-rec', detail).onclick = () => recordNow(c);
    $('#d-list', detail).onclick = (e) => { const r = e.currentTarget.getBoundingClientRect(); channelMenu({ preventDefault() {}, clientX: r.left, clientY: r.bottom + 6 }, c, null, () => renderList(), true); };
    $('#d-multi', detail).onclick = () => openMulti([c]);
    $('#d-speed', detail).onclick = () => speedTest(c);
    $('#d-fav', detail).onclick = async (e) => { const on = await toggleFav('live', c.id); e.currentTarget.classList.toggle('on', on); const r = $(`.ch[data-id="${c.id}"] .fav`, listEl); if (r) r.classList.toggle('on', on); };
    let list = await getEpg(c.id, 10);
    if (c.archive) {
      // Channels with catch-up also show what aired earlier, ready to watch back.
      const from = Date.now() - Math.min(c.archiveDays || 1, 2) * 864e5;
      const past = await guideFor([c.id], from, Date.now() + 864e5).then((m) => m[c.id] || []).catch(() => []);
      if (past.length) list = past.filter((p) => p.end > from).slice(-60);
    }
    if (st.sel !== c.id) return;
    const box = $('.epg-list', detail);
    if (!list.length) { box.innerHTML = '<div class="empty">No program guide for this channel.</div>'; return; }
    const now = Date.now();
    let lastDay = '';
    box.innerHTML = list.filter((p) => c.archive || p.end > now).map((p) => {
      const isNow = p.start <= now && p.end > now, past = p.end <= now;
      const day = new Date(p.start).toLocaleDateString(ORBYT_LOCALE, { weekday: 'long', day: 'numeric', month: 'short' });
      const dayHead = c.archive && day !== lastDay ? `<div class="epg-day">${esc(day)}</div>` : '';
      lastDay = day;
      return `${dayHead}<div class="epg-item ${isNow ? 'now' : ''} ${past ? 'past' : ''}" data-s="${p.start}"><div class="epg-time">${clock(p.start)}</div><div>
        <div class="epg-title">${esc(p.title)}${isNow ? '<span class="tag-live">NOW</span>' : ''}${past && c.archive ? `<button class="cu" data-cu="${p.start}">${I.rewind}Watch</button><button class="bell recb" data-arch="${p.start}" title="Record from the archive">${I.rec}</button>` : ''}${p.start > now ? `<button class="bell ${hasReminder(c.id, p.start) ? 'on' : ''}" data-rem="${p.start}" title="Remind me">${I.bell}</button><button class="bell recb ${recScheduled(c.id, p.start) ? 'on' : ''}" data-recs="${p.start}" title="Record">${I.rec}</button>` : ''}</div>
        ${isNow ? `<div class="ch-bar"><i style="width:${pct(p)}%"></i></div>` : ''}
        ${p.desc ? `<div class="epg-desc">${esc(p.desc)}</div>` : ''}</div></div>`;
    }).join('');
    box.onclick = async (e) => {
      const b = e.target.closest('[data-cu]'); if (b) return playCatchup(c, list.find((p) => p.start === +b.dataset.cu));
      const ar = e.target.closest('[data-arch]'); if (ar) return recordArchive(c, list.find((p) => p.start === +ar.dataset.arch));
      const r = e.target.closest('[data-rem]');
      if (r) { await toggleReminder(c, list.find((p) => p.start === +r.dataset.rem)); r.classList.toggle('on', hasReminder(c.id, +r.dataset.rem)); }
      const rs = e.target.closest('[data-recs]');
      if (rs) { await toggleSchedule(c, list.find((p) => p.start === +rs.dataset.recs)); rs.classList.toggle('on', recScheduled(c.id, +rs.dataset.recs)); }
    };
    const cur = $('.epg-item.now', box); if (cur) cur.scrollIntoView({ block: 'center' });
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

// ---------- TV GUIDE ----------
let guideTimer = null;
const G = { cat: 'all', ppm: 5.4 }; // pixels per minute
function Guide() {
  const now = Date.now();
  const hasArchive = S.lists.live.some((c) => c.archive);
  const from = Math.floor((now - (hasArchive ? 24 : 2) * 3600e3) / 1800e3) * 1800e3;
  const to = from + (hasArchive ? 24 + 12 : 14) * 3600e3;
  const width = ((to - from) / 60000) * G.ppm;
  const x = (t) => ((t - from) / 60000) * G.ppm;
  const cats = S.cats.live.filter((c) => S.catCount.live[c.id]);
  const root = h(`<div class="view guide">
    <div class="g-head"><h2>TV guide</h2>
      <select class="input g-cat"><option value="all">All channels</option><option value="fav">Favorites</option>${(S.user.lists || []).map((l) => `<option value="list:${esc(l.id)}">${esc(l.name)}</option>`).join('')}${cats.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select>
      <div class="search-field">${I.search}<input class="g-q" placeholder="Find a channel…" spellcheck="false"></div>
      <div class="grow"></div>
      <span class="g-legend">${hasArchive ? `<i class="cu-dot"></i>Catch-up available` : ''}</span>
      <button class="btn small" data-g="find">${I.search}<span>Search TV</span></button>
      <button class="btn small" data-g="rem">${I.bell}<span>Reminders${S.reminders.length ? ' · ' + S.reminders.length : ''}</span></button>
      <button class="btn small" data-g="now">Now</button>
    </div>
    <div class="g-scroll scroll">
      <div class="g-inner" style="width:${width + 230}px">
        <div class="g-times"><div class="g-corner"></div><div class="g-axis" style="width:${width}px"></div></div>
        <div class="g-rows"></div>
        <div class="g-nowline"></div>
      </div>
    </div></div>`);
  const sc = $('.g-scroll', root), rowsEl = $('.g-rows', root), axis = $('.g-axis', root), nowLine = $('.g-nowline', root);
  const sel = $('.g-cat', root); sel.value = G.cat;
  let ticks = '';
  for (let t = from; t < to; t += 1800e3) {
    const d = new Date(t), day = d.getHours() === 0 && d.getMinutes() === 0;
    ticks += `<span style="left:${x(t)}px" class="${day ? 'day' : ''}">${day ? d.toLocaleDateString(ORBYT_LOCALE, { weekday: 'short', day: 'numeric' }) + ' ' : ''}${clock(t)}</span>`;
  }
  axis.innerHTML = ticks;
  const placeNow = () => { nowLine.style.left = `${230 + x(Date.now())}px`; };
  placeNow();
  guideTimer = setInterval(placeNow, 30000);

  let chans = [];
  const pending = new Set(); let flushT = null;
  const flush = async () => {
    flushT = null;
    const ids = [...pending]; pending.clear();
    const data = await guideFor(ids, from, to);
    for (const id of ids) fillRow(id, data[id] || []);
  };
  const io = new IntersectionObserver((en) => {
    for (const e of en) if (e.isIntersecting) { io.unobserve(e.target); pending.add(+e.target.dataset.id); }
    if (pending.size && !flushT) flushT = setTimeout(flush, 60);
  }, { root: sc, rootMargin: '400px 0px' });

  function fillRow(id, progs) {
    const lane = $(`.g-row[data-id="${id}"] .g-lane`, rowsEl); if (!lane) return;
    const c = S.byId.live.get(id); const n = Date.now();
    if (!progs.length) { lane.innerHTML = `<div class="g-none" style="left:${Math.max(0, x(n) - 200)}px">No guide information</div>`; return; }
    lane.innerHTML = progs.filter((p) => p.end > from && p.start < to).map((p, i) => {
      const l = Math.max(0, x(p.start)), w = Math.max(8, x(Math.min(p.end, to)) - l - 3);
      const isNow = p.start <= n && p.end > n, past = p.end <= n;
      const cu = past && c && c.archive;
      const rem = !past && !isNow && hasReminder(id, p.start);
      const rs = !past && recScheduled(id, p.start);
      return `<button class="g-prog ${isNow ? 'now' : ''} ${past ? 'past' : ''} ${cu ? 'cu' : ''} ${rem ? 'rem' : ''} ${rs ? 'recs' : ''}" data-s="${p.start}" style="left:${l}px;width:${w}px" data-i="${i}" title="${esc(p.title)} · ${clock(p.start)}–${clock(p.end)}">
        <b>${esc(p.title)}</b><span>${clock(p.start)} – ${clock(p.end)}</span>${isNow ? `<i style="width:${pct(p)}%"></i>` : ''}</button>`;
    }).join('');
    lane._progs = progs.filter((p) => p.end > from && p.start < to);
  }

  function render() {
    const q = norm($('.g-q', root).value.trim());
    if (String(G.cat).startsWith('list:') && !listOf(G.cat)) G.cat = 'all';
    chans = String(G.cat).startsWith('list:') ? listChans(listOf(G.cat)) : G.cat === 'fav' ? chansOf(S.user.favorites.live) : G.cat === 'all' ? S.lists.live : S.lists.live.filter((c) => c.cat === G.cat);
    if (q) chans = chans.filter((c) => keyOf(c).includes(q));
    io.disconnect();
    if (!chans.length) { rowsEl.innerHTML = '<div class="empty big"><b>No channels</b>Pick another category.</div>'; return; }
    chunked(rowsEl, chans, (c) => h(`<div class="g-row" data-id="${c.id}">
      <div class="g-ch"><span class="n">${c.num || ''}</span><div class="ch-logo">${logoHtml(c.logo, c.name)}</div><b>${esc(c.name)}</b>${c.archive ? `<i class="cu-dot" title="Catch-up ${c.archiveDays} days"></i>` : ''}</div>
      <div class="g-lane" style="width:${width}px"></div></div>`), { root: sc, size: 40, after: (els) => els.forEach((el) => io.observe(el)) });
  }
  const toNow = (smooth) => sc.scrollTo({ left: Math.max(0, x(Date.now()) - 160), behavior: smooth ? 'smooth' : 'auto' });
  sel.onchange = () => { G.cat = sel.value; render(); };
  $('.g-q', root).oninput = debounce(render, 140);
  $('[data-g="now"]', root).onclick = () => toNow(true);
  $('[data-g="find"]', root).onclick = () => openSearch('', true);
  $('[data-g="rem"]', root).onclick = () => openReminders();
  rowsEl.addEventListener('click', (e) => {
    const row = e.target.closest('.g-row'); if (!row) return;
    const id = +row.dataset.id, c = S.byId.live.get(id), i = chans.indexOf(c);
    const pb = e.target.closest('.g-prog');
    if (!pb) { if (e.target.closest('.g-ch')) playChannel(chans, i); return; }
    const p = $('.g-lane', row)._progs[+pb.dataset.i], n = Date.now();
    if (p.start <= n && p.end > n) return playChannel(chans, i);
    if (p.end <= n) { if (c.archive) return playCatchup(c, p); return toast('This channel does not offer catch-up.'); }
    progModal(c, p, chans);
  });
  rowsEl.addEventListener('contextmenu', (e) => {
    const pb = e.target.closest('.g-prog'), row = e.target.closest('.g-row'); if (!pb || !row) return;
    e.preventDefault(); closeCtx();
    const c = S.byId.live.get(+row.dataset.id), i = chans.indexOf(c);
    const p = $('.g-lane', row)._progs[+pb.dataset.i], n = Date.now();
    const past = p.end <= n, live = p.start <= n && !past;
    ctxMenu = h(`<div class="ctx" style="left:${e.clientX}px;top:${e.clientY}px">
      ${past ? (c.archive ? `<button data-c="cu">${I.rewind}<span>Watch from the archive</span></button><button data-c="arch">${I.rec}<span>Record from the archive</span></button>` : `<div class="ctx-lbl">No catch-up on this channel</div>`)
        : live ? `<button data-c="play">${I.play}<span>Watch</span></button><button data-c="rec">${I.rec}<span>${recOn(c.id) ? 'Stop recording' : 'Record now'}</span></button>`
        : `<button data-c="plan">${I.rec}<span>${recScheduled(c.id, p.start) ? 'Cancel recording' : 'Record'}</span></button><button data-c="rem">${I.bell}<span>${hasReminder(c.id, p.start) ? 'Remove reminder' : 'Remind me'}</span></button>`}</div>`);
    document.body.appendChild(ctxMenu);
    ctxMenu.onclick = async (ev) => {
      const b = ev.target.closest('[data-c]'); if (!b) return; closeCtx();
      const a = b.dataset.c;
      if (a === 'cu') playCatchup(c, p);
      if (a === 'arch') recordArchive(c, p);
      if (a === 'play') playChannel(chans, i);
      if (a === 'rec') recordNow(c);
      if (a === 'plan') toggleSchedule(c, p);
      if (a === 'rem') { await toggleReminder(c, p); pb.classList.toggle('rem', hasReminder(c.id, p.start)); }
    };
  });
  render();
  requestAnimationFrame(() => toNow(false));
  return root;
}

// A programme that hasn't started yet: details, remind me, or watch the channel now.
function progModal(c, p, chans) {
  const card = openModal(`<button class="m-close">${I.x}</button><div class="prog-modal"><div class="ch-logo">${logoHtml(c.logo, c.name)}</div><div>
    <span class="sub">${esc(c.name)} · ${new Date(p.start).toLocaleDateString(ORBYT_LOCALE, { weekday: 'long', day: 'numeric', month: 'long' })} · ${clock(p.start)} – ${clock(p.end)}</span>
    <h2>${esc(p.title)}</h2>${p.desc ? `<p>${esc(p.desc)}</p>` : ''}<p class="sub">Starts in ${dur(Math.round((p.start - Date.now()) / 1000)) || 'a moment'}.</p>
    <div class="row"><button class="btn" data-a="rem"></button><button class="btn" data-a="rec"></button><button class="btn" data-a="w">${I.play}<span>Watch channel now</span></button></div></div></div>`);
  card.classList.add('small');
  const done = () => { card.classList.remove('small'); closeModal(); };
  const drawBtn = () => {
    const on = hasReminder(c.id, p.start), b = $('[data-a="rem"]', card);
    b.innerHTML = `${on ? I.check : I.bell}<span>${on ? 'Reminder set' : 'Remind me'}</span>`;
    b.classList.toggle('primary', !on);
  };
  const drawRec = () => { const on = recScheduled(c.id, p.start), b = $('[data-a="rec"]', card); b.innerHTML = `${I.rec}<span>${on ? 'Recording planned' : 'Record'}</span>`; b.classList.toggle('rec-on', on); };
  drawBtn(); drawRec();
  $('[data-a="rec"]', card).onclick = async () => { await toggleSchedule(c, p); drawRec(); };
  $('.m-close', card).onclick = done;
  $('[data-a="rem"]', card).onclick = async () => { await toggleReminder(c, p); drawBtn(); };
  $('[data-a="w"]', card).onclick = () => { done(); const list = chans || S.lists.live.filter((x) => x.cat === c.cat); playChannel(list, Math.max(0, list.indexOf(c))); };
}

// ---------- reminders ----------
const hasReminder = (chId, start) => S.reminders.some((r) => r.channelId === chId && r.start === start);
async function toggleReminder(c, p) {
  if (!p) return;
  const was = hasReminder(c.id, p.start);
  S.reminders = await orbyt.toggleReminder({ channelId: c.id, channelName: c.name, title: p.title, start: p.start, end: p.end });
  toast(was ? 'Reminder removed.' : `Orbyt will remind you a minute before ${p.title} starts.`);
  if (S.view === 'guide') {
    const b = $('[data-g="rem"] span'); if (b) b.textContent = `Reminders${S.reminders.length ? ' · ' + S.reminders.length : ''}`;
    const el = $(`.g-row[data-id="${c.id}"] .g-prog[data-s="${p.start}"]`); if (el) el.classList.toggle('rem', !was);
  }
}
function openReminders() {
  const card = openModal('');
  const draw = () => {
    const day = (t) => new Date(t).toLocaleDateString(ORBYT_LOCALE, { weekday: 'short', day: 'numeric', month: 'short' });
    card.innerHTML = `<button class="m-close">${I.x}</button><div class="acc-modal"><h2>Reminders</h2>
      <p class="sub">Orbyt lets you know a minute before these start, also when it's in the background.</p>
      <div class="acc-list">${S.reminders.length ? S.reminders.map((r, i) => `<div class="acc-item"><span class="src-badge">${esc(day(r.start))} ${clock(r.start)}</span><b>${esc(r.title)}</b><span class="cur">${esc(r.channelName)}</span><div class="grow"></div><button class="btn small ghost" data-i="${i}">Remove</button></div>`).join('')
        : '<div class="empty">No reminders yet. Click a programme that hasn\'t started in the TV guide and choose <b>Remind me</b>.</div>'}</div></div>`;
    $('.m-close', card).onclick = closeModal;
  };
  card.onclick = async (e) => {
    const b = e.target.closest('[data-i]'); if (!b) return;
    S.reminders = await orbyt.toggleReminder(S.reminders[+b.dataset.i]);
    draw();
    if (S.view === 'guide') go('guide');
  };
  draw();
}
function reminderPlay(r) {
  const c = S.byId.live.get(r.channelId);
  if (!c) return toast(`${r.channelName} is not in your current list.`, true);
  const list = S.lists.live.filter((x) => x.cat === c.cat);
  playChannel(list, Math.max(0, list.indexOf(c)));
}
orbyt.on('reminder', (r) => {
  S.reminders = S.reminders.filter((x) => x.end > Date.now());
  $$('.rem-banner').forEach((el) => el.remove());
  const el = h(`<div class="rem-banner"><span class="bell-ic">${I.bell}</span><span><b>${esc(r.title)}</b> ${r.start > Date.now() ? 'starts in a minute' : 'has started'} on ${esc(r.channelName)}</span><button class="btn small primary">Watch</button><button class="x" title="Close">✕</button></div>`);
  $('button.primary', el).onclick = () => { el.remove(); reminderPlay(r); };
  $('.x', el).onclick = () => el.remove();
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 5 * 60000);
});
orbyt.on('reminder:open', (r) => { $$('.rem-banner').forEach((el) => el.remove()); reminderPlay(r); });

// ---------- own channel lists ----------
async function saveLists() { S.user.lists = await orbyt.saveLists(S.user.lists || []); }
function askText(title, sub, value, okText) {
  return new Promise((resolve) => {
    const card = openModal(`<div class="pin-card ask"><h2>${esc(title)}</h2><p>${esc(sub)}</p>
      <input class="input" maxlength="60" spellcheck="false" value="${esc(value || '')}">
      <div class="row"><button class="btn" data-x>Cancel</button><button class="btn primary" data-ok>${esc(okText || 'Save')}</button></div></div>`);
    card.classList.add('small');
    const inp = $('input', card); setTimeout(() => { inp.focus(); inp.select(); }, 30);
    const done = (v) => { card.classList.remove('small'); closeModal(); resolve(v); };
    $('[data-x]', card).onclick = () => done(null);
    $('[data-ok]', card).onclick = () => done(inp.value.trim() || null);
    inp.onkeydown = (e) => { if (e.key === 'Enter') done(inp.value.trim() || null); if (e.key === 'Escape') { e.stopPropagation(); done(null); } };
  });
}
async function newList(addChannel) {
  const name = await askText('New list', 'Give your list a name, like “Sport” or “Kids”. Your channels keep their own order and numbers in it.', '', 'Create');
  if (!name) return null;
  const l = { id: Date.now().toString(36), name, ids: addChannel ? [addChannel.id] : [] };
  S.user.lists = [...(S.user.lists || []), l];
  await saveLists();
  toast(addChannel ? `${addChannel.name} is in “${name}”.` : `“${name}” is ready. Right-click channels to add them.`);
  if (S.view === 'live') { if (!addChannel) S.live.cat = 'list:' + l.id; go('live'); }
  return l;
}
function listMenu(e, l) {
  e.preventDefault(); closeCtx();
  ctxMenu = h(`<div class="ctx" style="left:${e.clientX}px;top:${e.clientY}px">
    <button data-c="rename">${I.list}<span>Rename</span></button>
    <button data-c="delete">${I.trash}<span>Delete list</span></button></div>`);
  document.body.appendChild(ctxMenu);
  ctxMenu.onclick = async (ev) => {
    const b = ev.target.closest('[data-c]'); if (!b) return;
    closeCtx();
    if (b.dataset.c === 'rename') {
      const name = await askText('Rename list', 'A new name for this list.', l.name);
      if (!name) return;
      l.name = name;
    } else {
      if (!confirm(`Delete the list “${l.name}”? The channels themselves stay where they are.`)) return;
      S.user.lists = S.user.lists.filter((x) => x !== l);
      if (S.live.cat === 'list:' + l.id) S.live.cat = 'all';
    }
    await saveLists(); go(S.view);
  };
}
// Right-click on a channel (or the list button on the channel page)
function channelMenu(e, c, inList, refresh, listsOnly) {
  e.preventDefault(); closeCtx();
  const lists = S.user.lists || [];
  const has = (l) => chansOf(l.ids).includes(S.byId.live.get(c.id) || c);
  ctxMenu = h(`<div class="ctx" style="left:${e.clientX}px;top:${e.clientY}px">
    ${listsOnly ? '' : `<button data-c="play">${I.play}<span>Watch</span></button>
    <button data-c="multi">${I.multi}<span>Watch in multiview</span></button>
    <button data-c="rec">${I.rec}<span>${recOn(c.id) ? 'Stop recording' : 'Record now'}</span></button>
    <button data-c="speed">${I.bolt || I.play}<span>Test stream speed</span></button><div class="ctx-sep"></div>`}
    <div class="ctx-lbl">Lists</div>
    ${lists.map((l, i) => `<button data-l="${i}">${has(l) ? I.check : I.list}<span>${esc(l.name)}</span></button>`).join('')}
    <button data-c="new">${I.plus}<span>New list…</span></button>
    ${inList ? `<div class="ctx-sep"></div><button data-c="out">${I.x}<span>Remove from “${esc(inList.name)}”</span></button>` : ''}</div>`);
  document.body.appendChild(ctxMenu);
  const r = ctxMenu.getBoundingClientRect();
  if (r.bottom > innerHeight - 8) ctxMenu.style.top = Math.max(8, innerHeight - r.height - 8) + 'px';
  if (r.right > innerWidth - 8) ctxMenu.style.left = Math.max(8, innerWidth - r.width - 8) + 'px';
  ctxMenu.onclick = async (ev) => {
    const b = ev.target.closest('[data-c],[data-l]'); if (!b) return;
    closeCtx();
    const base = S.byId.live.get(c.id) || c;
    if (b.dataset.l != null) {
      const l = lists[+b.dataset.l];
      if (has(l)) { l.ids = l.ids.filter((id) => (S.byId.live.get(id) || {}) !== base); toast(`${c.name} left “${l.name}”.`); }
      else { l.ids.push(base.id); toast(`${c.name} is in “${l.name}”.`); }
      await saveLists(); refresh && refresh(); return;
    }
    const a = b.dataset.c;
    if (a === 'play') { const list = S.lists.live.filter((x) => x.cat === base.cat); playChannel(list, Math.max(0, list.indexOf(base))); }
    if (a === 'multi') openMulti([base]);
    if (a === 'rec') recordNow(base);
    if (a === 'speed') speedTest(base);
    if (a === 'new') { await newList(base); refresh && refresh(); }
    if (a === 'out') { inList.ids = inList.ids.filter((id) => (S.byId.live.get(id) || {}) !== base); await saveLists(); refresh && refresh(); }
  };
}

// ---------- multiview ----------
function multiSpec(c) {
  const v = variantOf(c);
  return { id: v.id, name: c.name, logo: c.logo, num: c.num, liveId: c.id, alts: (c.variants || []).filter((o) => o !== v).map((o) => o.id) };
}
function openMulti(chans) { run(orbyt.playMulti(chans.map(multiSpec))); }

// ---------- recordings ----------
async function loadRecs() {
  S.recs = await orbyt.recordings().catch(() => S.recs);
  return S.recs;
}
const recOn = (chId) => { const c = S.byId.live.get(chId); const ids = c ? [c.id, ...(c.variants || []).map((v) => v.id)] : [chId]; return S.recs.active.find((r) => ids.includes(r.channelId)); };
const recScheduled = (chId, start) => S.recs.scheduled.some((r) => r.channelId === chId && r.start === start);
async function recordNow(c) {
  const on = recOn(c.id);
  if (on) { await orbyt.stopRecording(on.id); toast('Recording stopped. It\'s under Recordings.'); return; }
  const list = await getEpg(c.id, 4).catch(() => []);
  const n = Date.now(), p = list.find((x) => x.start <= n && x.end > n);
  try {
    await orbyt.recordNow({ channelId: variantOf(c).id, channelName: c.name, title: p ? p.title : c.name, end: p ? p.end : 0 });
    toast(p ? `Recording “${p.title}” until ${clock(p.end + 120000)}.` : `Recording ${c.name} for the next 3 hours. Stop it any time.`);
  } catch (e) { toast(e.message, true); }
}
async function toggleSchedule(c, p) {
  if (!p) return;
  if (p.start <= Date.now()) return recordNow(c);
  const was = recScheduled(c.id, p.start);
  await orbyt.scheduleRecording({ channelId: c.id, channelName: c.name, title: p.title, start: p.start, end: p.end });
  await loadRecs();
  toast(was ? 'Recording cancelled.' : `“${p.title}” will be recorded. Keep Orbyt open (it can be minimised).`);
  if (S.view === 'guide') { const el = $(`.g-row[data-id="${c.id}"] .g-prog[data-s="${p.start}"]`); if (el) el.classList.toggle('recs', !was); }
}
orbyt.on('rec:change', async () => {
  await loadRecs();
  if (S.view === 'recordings') drawRecordings();
  $$('.ch').forEach((el) => el.classList.toggle('recording', !!recOn(+el.dataset.id)));
  const b = $('#d-rec'); if (b && S.live.sel != null) { const on = recOn(S.live.sel); b.classList.toggle('rec-on', !!on); b.title = on ? 'Stop recording' : 'Record what\'s on now'; }
  $('#sidebar [data-view="recordings"]').classList.toggle('live-dot', S.recs.active.length > 0);
});
orbyt.on('rec:open', () => go('recordings'));
orbyt.on('nav:go', (v) => { if (S.user) go(v); });
orbyt.on('rec:failed', (r) => toast(`Recording ${r.title || r.channelName} didn't work${r.error ? ': ' + r.error : '. The channel may be offline.'}`, true));

const fmtSize = (b) => (b >= 1e9 ? (b / 1e9).toFixed(1) + ' GB' : Math.max(1, Math.round(b / 1e6)) + ' MB');
const fmtWhen = (t) => new Date(t).toLocaleString(ORBYT_LOCALE, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
function Recordings() {
  const root = h(`<div class="view recs scroll"><div class="recs-wrap">
    <div class="recs-head"><div><h2>Recordings</h2><p class="sub">Record what's on now from a channel page or the player (<kbd>Ctrl</kbd>+<kbd>R</kbd>), or plan a recording in the TV guide.</p></div>
      <button class="btn small" id="r-folder">${I.folder}<span>Open folder</span></button></div>
    <div class="recs-body"></div></div></div>`);
  $('#r-folder', root).onclick = () => orbyt.openRecordings();
  setTimeout(drawRecordings, 0);
  loadRecs().then(drawRecordings);
  return root;
}
let recTick = null;
function drawRecordings() {
  const body = $('.recs-body'); if (!body) return;
  const { active, scheduled, done } = S.recs;
  const logoFor = (id) => { const c = S.byId.live.get(id); return c ? logoHtml(c.logo, c.name) : `<b>${I.rec}</b>`; };
  let html = '';
  if (active.length) html += `<h3 class="recs-h"><i class="rec-dot"></i>Recording now</h3><div class="recs-list">${active.map((r) => `
    <div class="rec-item live"><div class="ch-logo">${logoFor(r.channelId)}</div><div class="ri"><b>${esc(r.title)}</b><span>${esc(r.channelName)} · since ${clock(r.start)} · until ${clock(r.end)} · ${fmtSize(r.size || 0)}</span>
      <div class="ch-bar"><i style="width:${Math.min(100, ((Date.now() - r.start) / (r.end - r.start)) * 100)}%"></i></div></div>
      <button class="btn small primary" data-watch="${esc(r.id)}" title="Watch from the start while Orbyt keeps recording">${I.play}<span>Watch</span></button>
      <button class="btn small" data-stop="${esc(r.id)}">${I.stop}<span>Stop</span></button></div>`).join('')}</div>`;
  if (scheduled.length) html += `<h3 class="recs-h">Planned</h3><div class="recs-list">${scheduled.map((r, i) => `
    <div class="rec-item"><div class="ch-logo">${logoFor(r.channelId)}</div><div class="ri"><b>${esc(r.title)}</b><span>${esc(r.channelName)} · ${fmtWhen(r.start)} – ${clock(r.end)}</span></div>
      <button class="btn small ghost" data-unplan="${i}">Cancel</button></div>`).join('')}</div>
      <p class="sub recs-note">Planned recordings start a minute early and run two minutes over. Orbyt needs to be open for them, minimised is fine.</p>`;
  html += `<h3 class="recs-h">Recorded</h3>`;
  html += done.length ? `<div class="recs-list">${done.map((r) => {
    const mins = Math.max(1, Math.round((r.end - r.start) / 60000));
    const p = S.user.progress['rec:' + r.id];
    return `<div class="rec-item"><div class="ch-logo">${logoFor(r.channelId)}</div><div class="ri"><b>${esc(r.title)}</b><span>${esc(r.channelName)} · ${fmtWhen(r.start)} · ${dur(mins * 60)} · ${fmtSize(r.size)}</span>
      ${p && !p.done && p.dur ? `<div class="ch-bar"><i style="width:${(p.pos / p.dur) * 100}%"></i></div>` : ''}</div>
      <button class="btn small primary" data-play="${esc(r.id)}">${I.play}<span>${p && !p.done && p.pos ? 'Resume' : 'Watch'}</span></button>
      <button class="btn small ghost icon-only" data-del="${esc(r.id)}" title="Delete (goes to the Recycle Bin)">${I.trash}</button></div>`;
  }).join('')}</div>` : `<div class="empty big"><b>Nothing recorded yet</b>Open a channel and press the record button, or click a programme in the TV guide and choose <b>Record</b>.</div>`;
  body.innerHTML = html;
  body.onclick = async (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.stop) await orbyt.stopRecording(t.dataset.stop);
    if (t.dataset.watch) run(orbyt.watchRecording(t.dataset.watch));
    if (t.dataset.unplan != null) { const r = S.recs.scheduled[+t.dataset.unplan]; await orbyt.scheduleRecording(r); await loadRecs(); drawRecordings(); }
    if (t.dataset.play) run(orbyt.playRecording(t.dataset.play));
    if (t.dataset.del) {
      const r = S.recs.done.find((x) => x.id === t.dataset.del);
      if (!confirm(`Delete “${r.title}”? It goes to the Recycle Bin, so you can still get it back there.`)) return;
      await orbyt.deleteRecording(r.id); await loadRecs(); drawRecordings(); toast('Moved to the Recycle Bin.');
    }
  };
  clearInterval(recTick);
  if (active.length) recTick = setInterval(async () => { if (S.view !== 'recordings') return clearInterval(recTick); await loadRecs(); drawRecordings(); }, 5000);
}

// ---------- TV mode: move through the app with arrow keys, a remote or a gamepad ----------
const NAV_SEL = 'button:not([disabled]), a[href], input:not([type=hidden]), select, textarea, [tabindex]:not([tabindex="-1"]), .ch, .card, .wide-card, .chan-tile, .g-prog, .toggle';
let navEl = null;
function navScope() {
  if (ctxMenu && ctxMenu.isConnected) return ctxMenu;
  if (!$('#search').classList.contains('hidden')) return $('#search');
  if (!$('#modal').classList.contains('hidden')) return $('#modal-card');
  return document.body;
}
function navCands(scope) {
  return [...scope.querySelectorAll(NAV_SEL)].filter((el) => {
    if (el.closest('.hidden') || el.closest('[aria-hidden="true"]')) return false;
    if (el.matches('.ch button, .card button, .g-prog *')) return false; // the row itself is the stop
    const r = el.getBoundingClientRect();
    return r.width > 4 && r.height > 4 && getComputedStyle(el).visibility !== 'hidden';
  });
}
function navFocus(el) {
  if (!el) return;
  if (navEl) navEl.classList.remove('tv-focus');
  navEl = el;
  el.classList.add('tv-focus');
  if (!el.matches('button, a, input, select, textarea, [tabindex]')) el.tabIndex = -1;
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  // on the channel list, moving to a channel shows its programme guide, like a TV
  clearTimeout(navFocus.t);
  if (el.classList.contains('ch')) navFocus.t = setTimeout(() => { if (navEl === el && !el.classList.contains('sel')) { const id = el.dataset.id; el.click(); const again = $(`.ch[data-id="${id}"]`); if (again && again !== el) navFocus(again); } }, 260);
}
function navMove(dir) {
  const scope = navScope();
  const all = navCands(scope);
  if (!navEl || !navEl.isConnected || !scope.contains(navEl)) return navFocus(all.find((el) => el.closest('#view')) || all[0]);
  const a = navEl.getBoundingClientRect();
  const ac = { x: a.left + a.width / 2, y: a.top + a.height / 2 };
  let best = null, bestScore = Infinity;
  for (const el of all) {
    if (el === navEl || el.contains(navEl) || navEl.contains(el)) continue;
    const b = el.getBoundingClientRect();
    const bc = { x: b.left + b.width / 2, y: b.top + b.height / 2 };
    let main, side;
    if (dir === 'down') { main = b.top - a.bottom; side = Math.max(0, b.left - a.right, a.left - b.right); if (bc.y <= ac.y + 2) continue; }
    if (dir === 'up') { main = a.top - b.bottom; side = Math.max(0, b.left - a.right, a.left - b.right); if (bc.y >= ac.y - 2) continue; }
    if (dir === 'right') { main = b.left - a.right; side = Math.max(0, b.top - a.bottom, a.top - b.bottom); if (bc.x <= ac.x + 2) continue; }
    if (dir === 'left') { main = a.left - b.right; side = Math.max(0, b.top - a.bottom, a.top - b.bottom); if (bc.x >= ac.x - 2) continue; }
    const score = Math.max(-8, main) + side * 4 + Math.abs(dir === 'up' || dir === 'down' ? bc.x - ac.x : bc.y - ac.y) * 0.05;
    if (score < bestScore) { bestScore = score; best = el; }
  }
  if (best) navFocus(best);
}
const navOn = () => document.body.classList.contains('tv');
document.addEventListener('keydown', (e) => {
  if (e.key === 'F10') { e.preventDefault(); setTvMode(!navOn()); return; }
  if (!navOn() && !e.pad) return;
  const t = e.target, typing = t && (t.tagName === 'INPUT' && !['checkbox', 'range', 'button'].includes(t.type) || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');
  const dirs = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
  if (dirs[e.key] && !e.defaultPrevented) {
    if (typing && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !e.pad) return;
    if (!$('#search').classList.contains('hidden') && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.pad) return;
    e.preventDefault(); navMove(dirs[e.key]); return;
  }
  if (e.key === 'Enter' && !typing && navEl && navEl.isConnected && document.activeElement === navEl) {
    e.preventDefault();
    if (navEl.classList.contains('ch')) navEl.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    else navEl.click();
    return;
  }
  if (e.key === 'ContextMenu' && navEl && navEl.isConnected) {
    e.preventDefault();
    const r = navEl.getBoundingClientRect();
    navEl.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + Math.min(r.width / 2, 160), clientY: r.top + r.height / 2 }));
    setTimeout(() => navMove('down'), 30);
    return;
  }
  if ((e.key === 'Escape' || e.key === 'Backspace') && !typing) {
    if (ctxMenu && ctxMenu.isConnected) { e.preventDefault(); closeCtx(); return; }
    if (e.key === 'Escape' && (!$('#modal').classList.contains('hidden') || !$('#search').classList.contains('hidden'))) return; // closes as usual
    if (!$('#modal').classList.contains('hidden')) { e.preventDefault(); closeModal(); return; }
    // back to the menu on the left
    e.preventDefault();
    navFocus($(`#sidebar [data-view="${S.view}"]`) || $('#sidebar button'));
  }
}, false);
document.addEventListener('mousedown', () => { if (navEl) navEl.classList.remove('tv-focus'); });
async function setTvMode(on) {
  await orbyt.setTv(on);
  if (on) toast('TV mode: use the arrow keys, a remote or a gamepad. Enter chooses, Esc goes back, F10 leaves TV mode.');
}
orbyt.on('tv:mode', (on) => {
  document.body.classList.toggle('tv', !!on);
  S.settings.tvMode = !!on;
  if (on && !navEl) setTimeout(() => navFocus($(`#sidebar [data-view="${S.view || 'home'}"]`)), 300);
  const b = $('#s-tv'); if (b) b.textContent = on ? 'Leave TV mode' : 'Start TV mode';
});
// a gamepad press switches the app into keyboard-style focus right away
window.addEventListener('padpress', () => { if (!navEl || !navEl.isConnected) navMove('down'); });

// ---------- phone remote: channel list and commands from the phone ----------
function remoteChannels() {
  const pack = (c) => ({ id: c.id, name: c.name, num: c.num || null, logo: imgOk(c.logo) || '' });
  const groups = [];
  const fav = chansOf(S.user.favorites.live);
  if (fav.length) groups.push({ name: 'Favorites', items: fav.slice(0, 200).map(pack) });
  for (const l of S.user.lists || []) { const ch = listChans(l); if (ch.length) groups.push({ name: l.name, items: ch.slice(0, 300).map(pack) }); }
  const recent = chansOf(S.user.recent);
  if (recent.length) groups.push({ name: 'Recently watched', items: recent.slice(0, 30).map(pack) });
  for (const cat of orderedCats('live').filter((c) => c.real !== false).slice(0, 40)) {
    const items = S.lists.live.filter((c) => c.cat === cat.id);
    if (items.length) groups.push({ name: cat.name, items: items.slice(0, 300).map(pack) });
  }
  return groups;
}
orbyt.on('remote:play', (id) => {
  let c = null, list = null;
  if (id < 0) { c = S.lists.live.find((x) => x.num === -id); } else c = S.byId.live.get(id);
  if (!c) return toast('That channel is not in your list.', true);
  const base = S.byId.live.get(c.id) || c;
  list = S.lists.live.filter((x) => x.cat === base.cat);
  playChannel(list.length ? list : [base], Math.max(0, list.indexOf(base)));
});
orbyt.on('remote:key', (key) => {
  const target = document.activeElement && document.activeElement !== document.body ? document.activeElement : document;
  const ev = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'pad', { value: true });
  target.dispatchEvent(ev);
});

// ---------- expiry warning ----------
function checkExpiry() {
  const a = S.account || {};
  $('#notice') && $('#notice').remove();
  if (!a.expires) return;
  const day = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const days = a.expires < Date.now() ? -1 : Math.round((day(a.expires) - day(Date.now())) / 864e5);
  if (days > 7) return;
  const key = `orbyt-exp-${a.username}-${new Date().toDateString()}`;
  if (localStorage.getItem(key)) return;
  const when = new Date(a.expires).toLocaleDateString(ORBYT_LOCALE, { weekday: 'long', day: 'numeric', month: 'long' });
  const msg = days < 0 ? `Your subscription with ${esc(a.name || 'this provider')} has ended. Channels may stop working until you renew it with your provider.`
    : days === 0 ? `Your subscription ends <b>today</b>. Renew it with your provider to keep watching.`
    : `Your subscription ends in <b>${days} day${days > 1 ? 's' : ''}</b>, on ${when}. Renew it with your provider to keep watching.`;
  const n = h(`<div id="notice" class="${days < 0 ? 'bad' : ''}"><span>${msg}</span><button class="btn small ghost">Got it</button></div>`);
  $('button', n).onclick = () => { localStorage.setItem(key, '1'); n.remove(); };
  $('#shell').appendChild(n);
}

// ---------- refresh lists in the background ----------
let lastInput = Date.now();
for (const ev of ['keydown', 'mousedown', 'wheel']) document.addEventListener(ev, () => { lastInput = Date.now(); }, true);
async function quietRefresh() {
  if (S.refreshing) return;
  S.refreshing = true;
  try {
    const kinds = ['live', 'vod', 'series'].filter((k) => k === 'live' || S.raw[k].length);
    const got = await Promise.all(kinds.map((k) => Promise.all([orbyt.categories(k, true), orbyt.list(k, true)])));
    kinds.forEach((k, i) => { S.cats[k] = got[i][0]; S.raw[k] = got[i][1]; });
    S.raw.live.sort((a, b) => (a.num || 1e9) - (b.num || 1e9));
    prepare(); applyFilters();
    S.loadedAt = Date.now();
    const busy = !$('#modal').classList.contains('hidden') || !$('#search').classList.contains('hidden') || (ctxMenu && ctxMenu.isConnected);
    if (!busy && S.view !== 'settings') go(S.view);
  } catch {} finally { S.refreshing = false; }
}
setInterval(() => {
  const hrs = +S.settings.autoRefresh || 0;
  if (!hrs || !S.user || !S.loadedAt) return;
  if (Date.now() - S.loadedAt > hrs * 3600e3 && Date.now() - lastInput > 3 * 60e3) quietRefresh();
}, 5 * 60e3);

// ---------- backup ----------
async function backupNow() {
  const card = openModal(`<div class="pin-card ask"><h2>Make a backup</h2>
    <p>Saves your favourites, lists, watch progress, reminders, hidden categories and settings for every account in one file. Keep it somewhere safe, or use it to move Orbyt to another PC.</p>
    <label class="chk"><input type="checkbox" id="b-logins"><span><b>Include my logins</b><br>Then the file also holds your account passwords, so you don't need to log in again. Don't share it.</span></label>
    <div class="row"><button class="btn" data-x>Cancel</button><button class="btn primary" data-ok>Save backup…</button></div></div>`);
  card.classList.add('small');
  const done = () => { card.classList.remove('small'); closeModal(); };
  $('[data-x]', card).onclick = done;
  $('[data-ok]', card).onclick = async () => {
    try {
      const r = await orbyt.backupExport({ logins: $('#b-logins', card).checked });
      done();
      if (r) toast(`Backup saved: ${r.file.split(/[\\/]/).pop()}`);
    } catch (e) { toast(e.message, true); }
  };
}
async function restoreBackup() {
  let info;
  try { info = await orbyt.backupRead(); } catch (e) { return toast(e.message, true); }
  if (!info) return;
  const created = info.created ? new Date(info.created).toLocaleString(ORBYT_LOCALE, { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'an unknown date';
  const card = openModal(`<div class="pin-card ask"><h2>Restore this backup?</h2>
    <p>Made on ${esc(created)} with Orbyt ${esc(info.version || '')}. Favourites, lists, progress and settings in it replace the ones here${info.logins ? ', and accounts that are missing here are added' : ''}.</p>
    <div class="b-accs">${info.accounts.map((a) => `<div><b>${esc(a.name)}</b><span>${a.has ? 'Already here, data is restored' : a.login ? 'Will be added' : 'Not here, log in to this account first'}</span></div>`).join('')}</div>
    <div class="row"><button class="btn" data-x>Cancel</button><button class="btn primary" data-ok>Restore</button></div></div>`);
  card.classList.add('small');
  const done = () => { card.classList.remove('small'); closeModal(); };
  $('[data-x]', card).onclick = done;
  $('[data-ok]', card).onclick = async () => {
    try {
      const r = await orbyt.backupApply();
      done();
      toast(`Restored.${r.added ? ` ${r.added} account${r.added > 1 ? 's' : ''} added.` : ''}`);
      S.view = 'home'; S.startedOnce = true;
      setTimeout(boot, 600);
    } catch (e) { toast(e.message, true); }
  };
}

// ---------- phone remote settings ----------
async function drawRemote(box) {
  const info = await orbyt.remoteInfo().catch(() => ({ on: false }));
  box.innerHTML = info.on ? `<div class="remote-qr"><img src="${info.qr}" alt="QR code">
      <div><b>Scan this with your phone's camera</b>
      <p>Your phone opens a remote for Orbyt: zap, volume, pause, type a channel number or pick from your favourites and lists. Phone and PC need to be on the same Wi-Fi.</p>
      <p class="dim">The first time, Windows may ask whether Orbyt may use your network. Choose <b>Allow</b> for private networks.</p>
      <code>${esc(info.url)}</code>
      <div class="row"><button class="btn small ghost" id="r-new">New link</button><span class="dim">Makes the old link stop working.</span></div></div></div>` : '';
  if (info.on) $('#r-new', box).onclick = async () => { await orbyt.remoteNewKey(); drawRemote(box); toast('New link made. Scan the code again on your phone.'); };
}

// ---------- record a past programme from the catch-up archive ----------
async function recordArchive(c, p) {
  if (!p) return;
  if (!c.archive) return toast('This channel does not offer catch-up.', true);
  try {
    await orbyt.recordArchive({ channelId: c.id, channelName: c.name, title: p.title, start: p.start, end: p.end });
    toast(`Recording “${p.title}” from the archive. It takes as long as the programme; you can keep watching other things.`);
    loadRecs();
  } catch (e) { toast(e.message, true); }
}

// ---------- speed test: how well does each stream of a channel come in? ----------
async function speedTest(c) {
  const base = S.byId.live.get(c.id) || c;
  const vars = base.variants && base.variants.length ? base.variants : [base];
  const label = (v) => (v.quality ? v.quality : 'Stream') + (vars.length > 1 && vars.indexOf(v) === 0 ? ' (main)' : '');
  const card = openModal(`<div class="pin-card ask speed"><h2>Stream speed</h2><p>${esc(base.name)}: Orbyt downloads a few seconds of ${vars.length > 1 ? `each of the ${vars.length} streams` : 'the stream'} to see how fast and how steadily it comes in.</p>
    <div class="sp-list">${vars.map((v, i) => `<div class="sp" data-i="${i}"><b>${esc(label(v))}</b><span>Waiting…</span><i></i></div>`).join('')}</div>
    <p class="sp-verdict"></p>
    <div class="row"><button class="btn" data-x>Close</button></div></div>`);
  card.classList.add('small');
  const done = () => { card.classList.remove('small'); closeModal(); };
  $('[data-x]', card).onclick = done;
  const rows = $$('.sp', card);
  rows.forEach((r) => { $('span', r).textContent = 'Testing…'; });
  let res;
  try { res = await orbyt.speedTest({ ids: vars.map((v) => v.id) }); } catch (e) { $('.sp-verdict', card).textContent = e.message; return; }
  if (!card.isConnected) return;
  const grade = (r) => (!r.ok ? 'bad' : r.gap > 2 || r.mbit < 1.5 || r.first > 4000 ? 'bad' : r.gap > 1 || r.mbit < 3 || r.first > 1500 ? 'meh' : 'good');
  res.forEach((r, i) => {
    const row = rows[i]; if (!row) return;
    const g = grade(r);
    row.classList.add(g);
    $('span', row).textContent = r.ok ? `Starts in ${(r.first / 1000).toFixed(1)} s · ${r.mbit} Mbit/s · longest pause ${r.gap} s` : r.error;
    $('i', row).textContent = { good: 'Good', meh: 'So-so', bad: 'Poor' }[g];
  });
  const scored = res.map((r, i) => ({ r, i, g: grade(r) })).filter((x) => x.r.ok);
  const order = { good: 0, meh: 1, bad: 2 };
  scored.sort((a, b) => order[a.g] - order[b.g] || a.i - b.i); // same score: keep the better quality
  const best = scored[0];
  const v = $('.sp-verdict', card);
  if (!best) { v.textContent = 'None of the streams answered. The channel may be offline, or your provider is having trouble right now.'; return; }
  if (best.g === 'bad') v.textContent = 'Your provider is slow on this channel right now. If your own internet is fine, the problem is on their side; try again later or ask them.';
  else v.textContent = best.g === 'good' ? 'This should play smoothly.' : 'This may stutter now and then. A bigger buffer (Settings, Playback) helps.';
  const cur = variantOf(base);
  if (vars.length > 1 && vars[best.i] !== cur && best.g !== 'bad') {
    const b = h(`<button class="btn primary">Use ${esc(label(vars[best.i]).replace(' (main)', ''))}</button>`);
    b.onclick = async () => {
      S.user.prefs = await orbyt.setPref('q:' + base.id, best.i === 0 ? null : vars[best.i].id);
      toast(`${base.name} now plays the ${label(vars[best.i]).replace(' (main)', '')} stream.`); done();
      if (S.view === 'live') go('live');
    };
    $('.row', card).appendChild(b);
  }
}

// ---------- category manager ----------
async function openCatManager(kind, intro) {
  if (S.par.hasPin && !S.unlocked && !intro && !(await pinPrompt('Categories', 'Enter your PIN to change which categories are shown.'))) return;
  const kinds = [['live', 'Live TV'], ['vod', 'Movies'], ['series', 'Series']].filter(([k]) => S.cats[k] && S.cats[k].length);
  if (!kinds.some(([k]) => k === kind)) kind = kinds[0][0];
  const state = {}, allCount = {};
  for (const [k] of kinds) {
    state[k] = { hidden: new Set(S.user.hidden[k].map(String)), order: (S.user.catOrder[k] || []).map(String) };
    const c = {}; for (const x of S.raw[k]) c[x.cat] = (c[x.cat] || 0) + 1; allCount[k] = c;
  }
  let q = '';
  const card = openModal(`<div class="cm">
    <div class="cm-head"><div><h2>${intro ? 'Pick what you want to see' : 'Your categories'}</h2>
      <p class="sub">${intro ? 'Your provider sends a lot of categories, often from many countries. Turn off what you never watch. You can change this any time with <b>Edit</b> above the category list.' : 'Turn categories on or off, and pin the ones you use most to the top.'}</p></div>
      ${kinds.length > 1 ? `<div class="seg cm-kinds">${kinds.map(([k, t]) => `<button data-k="${k}" class="${k === kind ? 'active' : ''}">${t}</button>`).join('')}</div>` : ''}</div>
    <div class="cm-tools"><div class="cm-search">${I.search}<input placeholder="Search categories…" spellcheck="false"></div><div class="grow"></div><span class="cm-count"></span><button class="btn small" data-all="off">All off</button><button class="btn small" data-all="on">All on</button></div>
    <div class="cm-countries"></div>
    <div class="cm-body scroll"></div>
    <div class="cm-foot"><button class="btn" data-x>${intro ? 'Skip' : 'Cancel'}</button><button class="btn primary" data-ok>Done</button></div></div>`);
  card.classList.add('cm-card');
  const body = $('.cm-body', card), ctry = $('.cm-countries', card);
  const cats = () => S.cats[kind];
  const on = (c) => !state[kind].hidden.has(String(c.id));
  const set = (c, v) => { const id = String(c.id); if (v) state[kind].hidden.delete(id); else state[kind].hidden.add(id); };
  const groups = () => { const g = new Map(); for (const c of cats()) { const k = c.cc || ''; if (!g.has(k)) g.set(k, []); g.get(k).push(c); } return [...g.entries()].sort((a, b) => (a[0] === '') - (b[0] === '')); };
  const ckCls = (list) => { const k = list.filter(on).length; return k === list.length ? 'on' : k ? 'some' : ''; };
  function rowHtml(c, pinRow) {
    const pinned = state[kind].order.includes(String(c.id));
    return `<div class="cm-row ${on(c) ? '' : 'off'}" data-id="${esc(c.id)}" ${pinRow ? 'draggable="true"' : ''}>${pinRow ? `<span class="grip">${I.grip}</span>` : ''}<span class="ck ${on(c) ? 'on' : ''}"></span><span class="t">${esc(c.name)}</span><span class="n">${allCount[kind][c.id] || 0}</span><button class="pinb ${pinned ? 'on' : ''}" title="${pinned ? 'Unpin' : 'Pin to the top'}">${I.pin}</button></div>`;
  }
  function draw() {
    const st = state[kind], gs = groups(), n = norm(q);
    $('.cm-count', card).textContent = `${cats().filter(on).length} of ${cats().length} on`;
    ctry.innerHTML = gs.length > 1 ? `<span class="lbl">Countries</span>` + gs.map(([cc, list]) =>
      `<button class="cty ${ckCls(list)}" data-cc="${esc(cc)}" title="${esc(cc ? countryName(cc) : 'Categories without a country')}">${esc(cc || 'Other')}<i>${list.length}</i></button>`).join('') : '';
    let html = '';
    const pinned = st.order.map((id) => cats().find((c) => String(c.id) === id)).filter(Boolean);
    if (pinned.length && !n) html += `<div class="cm-group"><div class="cm-gh"><b>${I.pin} Pinned to the top</b><span class="sub">Drag to change the order</span></div>${pinned.map((c) => rowHtml(c, true)).join('')}</div>`;
    for (const [cc, list] of gs) {
      const vis = list.filter((c) => !n || norm(c.name).includes(n) || norm(c._raw || '').includes(n));
      if (!vis.length) continue;
      const title = cc ? countryName(cc) : gs.length > 1 ? 'Other' : 'All categories';
      html += `<div class="cm-group"><div class="cm-gh"><span class="ck ${ckCls(list)}" data-gcc="${esc(cc)}"></span><b>${esc(title)}</b>${cc ? `<span class="cc">${esc(cc)}</span>` : ''}<span class="sub">${list.filter(on).length} of ${list.length} on</span></div>${vis.map((c) => rowHtml(c)).join('')}</div>`;
    }
    body.innerHTML = html || '<div class="empty">No categories match.</div>';
  }
  card.onclick = (e) => {
    const t = e.target;
    const kb = t.closest('.cm-kinds [data-k]');
    if (kb) { kind = kb.dataset.k; $$('.cm-kinds button', card).forEach((b) => b.classList.toggle('active', b === kb)); draw(); return; }
    const all = t.closest('[data-all]'); if (all) { for (const c of cats()) set(c, all.dataset.all === 'on'); draw(); return; }
    const grp = t.closest('[data-cc],[data-gcc]');
    if (grp) {
      const cc = grp.dataset.cc ?? grp.dataset.gcc;
      const list = cats().filter((c) => (c.cc || '') === cc); const v = !list.every(on);
      list.forEach((c) => set(c, v)); draw(); return;
    }
    const row = t.closest('.cm-row'); if (!row || t.closest('.grip')) return;
    const c = cats().find((x) => String(x.id) === row.dataset.id); if (!c) return;
    if (t.closest('.pinb')) {
      const o = state[kind].order, i = o.indexOf(String(c.id));
      if (i >= 0) o.splice(i, 1); else { o.push(String(c.id)); set(c, true); }
      draw(); return;
    }
    set(c, !on(c)); draw();
  };
  // drag to reorder the pinned categories
  let dragId = null;
  body.addEventListener('dragstart', (e) => { const r = e.target.closest('.cm-row[draggable]'); if (r) { dragId = r.dataset.id; r.classList.add('drag'); } });
  body.addEventListener('dragend', () => { dragId = null; draw(); });
  body.addEventListener('dragover', (e) => {
    const r = e.target.closest('.cm-row[draggable]'); if (!r || !dragId) return;
    e.preventDefault();
    if (r.dataset.id === dragId) return;
    const o = state[kind].order, from = o.indexOf(dragId), to = o.indexOf(r.dataset.id);
    if (from < 0 || to < 0) return;
    o.splice(from, 1); o.splice(to, 0, dragId);
    const dragged = $(`.cm-row[draggable][data-id="${CSS.escape(dragId)}"]`, body);
    if (dragged) r.parentNode.insertBefore(dragged, from < to ? r.nextSibling : r);
  });
  $('.cm-search input', card).oninput = debounce((e) => { q = e.target.value.trim(); draw(); }, 120);
  const finish = () => { card.classList.remove('cm-card'); closeModal(); };
  $('[data-x]', card).onclick = async () => {
    finish();
    if (intro) { const r = await orbyt.setCats('live', { setup: true }); S.user.catSetup = r.catSetup; }
  };
  $('[data-ok]', card).onclick = async () => {
    for (const [k] of kinds) {
      const r = await orbyt.setCats(k, { hidden: [...state[k].hidden], order: state[k].order, setup: true });
      S.user.hidden = r.hidden; S.user.catOrder = r.catOrder; S.user.catSetup = r.catSetup;
    }
    for (const k of ['live', 'vod', 'series']) if (S.user.hidden[k].includes(String(S[k].cat))) S[k].cat = 'all';
    if (S.user.hidden.live.includes(String(G.cat))) G.cat = 'all';
    applyFilters(); finish(); go(S.view);
    toast('Categories updated.');
  };
  draw();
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
    name: (a, b) => a.name.localeCompare(b.name, ORBYT_LOCALE),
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
    $('h3', mid).innerHTML = `${esc(name)}<span class="count">${items.length.toLocaleString(ORBYT_LOCALE)}</span>`;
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
    if (!card.isConnected || $('#modal').classList.contains('hidden')) return;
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
  fillFromTmdb('movie', m, draw);
}
// Missing poster, plot or cast? Ask TMDB, when you've added a key. What your provider has always wins.
async function fillFromTmdb(kind, m, redraw) {
  if (!S.settings.tmdbKey || (m.plot && imgOk(m.backdrop) && m.cast)) return;
  try {
    const t = await orbyt.tmdb({ kind, name: m.name, year: m.year });
    if (!t) return;
    for (const k of ['plot', 'backdrop', 'poster', 'cast', 'director', 'genre', 'year', 'rating', 'duration', 'trailer']) if (t[k] && (!m[k] || ((k === 'backdrop' || k === 'poster') && !imgOk(m[k])))) m[k] = t[k];
    redraw();
  } catch (e) { if (/key/i.test(e.message)) toast(e.message, true); }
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
    if (!card.isConnected || $('#modal').classList.contains('hidden')) return;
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
  fillFromTmdb('series', info, draw);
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
      <div class="stat" data-go="live"><b>${S.lists.live.length.toLocaleString(ORBYT_LOCALE)}</b><span>Live channels</span></div>
      <div class="stat" data-go="vod"><b>${S.lists.vod.length.toLocaleString(ORBYT_LOCALE)}</b><span>Movies</span></div>
      <div class="stat" data-go="series"><b>${S.lists.series.length.toLocaleString(ORBYT_LOCALE)}</b><span>Series</span></div>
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
  const favCh = chansOf(S.user.favorites.live);
  section('Favorite channels', favCh.slice(0, 30).map((c) => tile(c, favCh)), () => { S.live.cat = 'fav'; go('live'); });
  const recent = chansOf(S.user.recent);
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
  const favCh = chansOf(S.user.favorites.live);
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
          <div><span>Expires</span><b class="${expCls}">${exp ? exp.toLocaleDateString(ORBYT_LOCALE, { day: 'numeric', month: 'short', year: 'numeric' }) : 'Unlimited'}</b></div>
          <div><span>Connections</span><b>${a.activeConnections ?? 0} / ${a.maxConnections || '∞'}</b></div>
          <div><span>User</span><b>${esc(a.username || '')}</b></div>
        </div>
        <div class="set-row"><div class="lbl"><b>${esc(a.name || 'Server')}</b><span>${esc(a.server || '')}</span></div><button class="btn small" id="s-accounts">Accounts</button><button class="btn small" id="s-refresh">Refresh lists</button><button class="btn small" id="s-logout">Remove</button></div>
        <div class="set-row"><div class="lbl"><b>Your own TV guide</b><span id="s-guide-st">Missing or wrong programmes? Paste an XMLTV link (or a .xml / .xml.gz file). Orbyt matches channels by guide id and by name, and keeps your provider's guide for channels it doesn't find.</span></div>
          <input class="input key" id="s-guide" placeholder="https://…/guide.xml.gz" spellcheck="false"><button class="btn small" id="s-guide-save">Use</button></div>
      </div>
      <div class="set-card"><h3>Language</h3>
        <div class="set-row"><div class="lbl"><b>Language / Taal</b><span>The language of Orbyt itself. Channel names and programmes stay as your provider sends them.</span></div>
          <div class="seg" id="s-lang" translate="no">${[['en', 'English'], ['nl', 'Nederlands']].map(([v, t]) => `<button data-v="${v}" class="${(S.settings.lang || 'en') === v ? 'active' : ''}">${t}</button>`).join('')}</div></div>
      </div>
      <div class="set-card"><h3>Lists</h3>
        <div class="set-row"><div class="lbl"><b>Categories</b><span>Choose which countries and categories you see, and pin favourites to the top.</span></div><button class="btn small primary" id="s-cats">Choose categories</button></div>
        <div class="set-row"><div class="lbl"><b>Tidy channel names</b><span>Shows “NPO 1” instead of “NL▌ NPO 1 HD 8K ◉ rec”, with the quality as a small label.</span></div><button class="toggle ${S.settings.cleanNames !== false ? 'on' : ''}" data-ui="cleanNames"></button></div>
        <div class="set-row"><div class="lbl"><b>Combine duplicate channels</b><span>One entry for the same channel in SD, HD, FHD and 4K. Pick the quality on the channel page; if a stream stops, Orbyt switches to another one.</span></div><button class="toggle ${S.settings.mergeDupes !== false ? 'on' : ''}" data-ui="mergeDupes"></button></div>
        <div class="set-row"><div class="lbl"><b>Refresh lists automatically</b><span>New channels, movies and series show up by themselves while Orbyt stays open. It waits until you're not using the app.</span></div>
          <div class="seg" id="s-auto">${[[0, 'Off'], [6, '6 h'], [12, '12 h'], [24, 'Daily']].map(([v, t]) => `<button data-v="${v}" class="${(+S.settings.autoRefresh || 0) === v ? 'active' : ''}">${t}</button>`).join('')}</div></div>
        <div class="set-row"><div class="lbl"><b>Start on the last channel</b><span>Orbyt opens straight on the channel you watched last, like a TV.</span></div><button class="toggle ${S.settings.startLast ? 'on' : ''}" data-ui="startLast"></button></div>
        <div class="set-row"><div class="lbl"><b>Reminders</b><span>${S.reminders.length ? S.reminders.length + ' programme' + (S.reminders.length > 1 ? 's' : '') + ' coming up.' : 'Set them from the TV guide or a channel page.'}</span></div><button class="btn small" id="s-rem">Show reminders</button></div>
      </div>
      <div class="set-card"><h3>Parental controls</h3>
        <div class="set-row"><div class="lbl"><b>PIN</b><span>${S.par.hasPin ? 'A PIN protects locked categories.' : 'Set a 4 to 8 digit PIN to lock categories.'}</span></div>
          <button class="btn small ${S.par.hasPin ? '' : 'primary'}" id="s-pin">${S.par.hasPin ? 'Change PIN' : 'Set PIN'}</button>${S.par.hasPin ? '<button class="btn small ghost" id="s-pin-off">Remove PIN</button>' : ''}</div>
        ${tg('lockAdult', 'Lock adult categories', 'Categories named Adult, XXX or 18+ need the PIN. Works once a PIN is set.', S.par.lockAdult)}
        <div class="set-row"><div class="lbl"><b>Lock or hide a category</b><span>Right-click any category in Live TV, Movies or Series.</span></div>${S.unlocked ? '<button class="btn small" id="s-relock">Lock again now</button>' : ''}</div>
        <div id="s-hidden"></div>
      </div>
      <div class="set-card"><h3>TV, phone and backup</h3>
        <div class="set-row"><div class="lbl"><b>TV mode</b><span>Big text, full screen, and you move through everything with the arrow keys, a remote or a gamepad. Handy for a PC under the TV. <kbd>F10</kbd> switches it on and off.</span></div><button class="btn small primary" id="s-tv">${S.settings.tvMode ? 'Leave TV mode' : 'Start TV mode'}</button></div>
        <div class="set-row"><div class="lbl"><b>Start with Windows</b><span>Orbyt starts quietly in the tray when you turn on your PC, so planned recordings always happen.</span></div><button class="toggle ${s.autoStart ? 'on' : ''}" id="s-auto-start"></button></div>
        <div class="set-row"><div class="lbl"><b>Keep running in the tray</b><span>Closing the window hides Orbyt next to the clock instead of quitting. Right-click the icon to quit.</span></div><button class="toggle ${s.keepInTray || s.autoStart ? 'on' : ''}" id="s-tray"></button></div>
        <div class="set-row"><div class="lbl"><b>Phone remote</b><span>Use your phone as a remote control, over your own Wi-Fi. Nothing goes through the internet.</span></div><button class="toggle ${s.remote ? 'on' : ''}" id="s-remote"></button></div>
        <div id="s-remote-box"></div>
        <div class="set-row"><div class="lbl"><b>Backup</b><span>Your favourites, lists, progress and settings in one file. Restore it after a reinstall or on another PC.</span></div><button class="btn small" id="s-backup">Make a backup</button><button class="btn small ghost" id="s-restore">Restore</button></div>
      </div>
      <div class="set-card"><h3>Online extras</h3>
        <p class="set-note">Optional. With a free key of your own, Orbyt can fill in missing movie details and find subtitles. The keys stay on this PC and are only sent to these services.</p>
        <div class="set-row"><div class="lbl"><b>Movie and series details</b><span>Posters, plot, cast and rating from TMDB when your provider has none. Get a free key at themoviedb.org → Settings → API.</span></div><input class="input key" id="s-tmdb" value="${esc(s.tmdbKey || '')}" placeholder="TMDB API key" spellcheck="false" type="password"></div>
        <div class="set-row"><div class="lbl"><b>Subtitles</b><span>Search OpenSubtitles from the player (<kbd>A</kbd> → Search online). Get a free key at opensubtitles.com → API consumers.</span></div><input class="input key" id="s-os" value="${esc(s.osKey || '')}" placeholder="OpenSubtitles API key" spellcheck="false" type="password"></div>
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
          <kbd>0–9</kbd><span>Type a channel number</span><kbd>R</kbd><span>Back to the previous channel</span>
          <kbd>P</kbd><span>Picture, speed, sync and sleep timer</span><kbd>I</kbd><span>Stream info</span>
          <kbd>S</kbd><span>Screenshot (saved to Pictures\\Orbyt)</span><kbd>[ / ]</kbd><span>Slower / faster (movies)</span>
        </div>
        <div class="keys" style="padding-top:0"><kbd>Ctrl+K</kbd><span>Search the app</span><kbd>Ctrl+R</kbd><span>Record</span><kbd>N</kbd><span>Mini player</span><kbd>V</kbd><span>Multiview</span><kbd>F10</kbd><span>TV mode</span></div>
        <div class="keys" style="padding-top:0"><kbd>Gamepad</kbd><span>D-pad or stick to move, A to choose, B to go back, X pause, Y menu, LB / RB channel, Start for TV mode</span></div>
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
    $$('.toggle[data-k]', wrap).forEach((t) => { t.onclick = async () => {
      if (t.dataset.k === 'lockAdult' && S.par.hasPin && t.classList.contains('on') && !(await pinPrompt('Parental controls', 'Enter your PIN to change this.'))) return;
      t.classList.toggle('on'); await save({ [t.dataset.k]: t.classList.contains('on') });
      if (t.dataset.k === 'lockAdult') { S.par.lockAdult = t.classList.contains('on'); applyFilters(); }
    }; });
    $$('.seg[data-k]', wrap).forEach((g) => g.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      $$('button', g).forEach((x) => x.classList.toggle('active', x === b));
      save({ [g.dataset.k]: g.dataset.k === 'bufferMB' ? +b.dataset.v : b.dataset.v });
    }));
    $$('input[data-k]', wrap).forEach((i) => { i.onchange = () => save({ [i.dataset.k]: i.value.trim() }); });
    $('#s-refresh', wrap).onclick = () => loadAll(true);
    $('#s-accounts', wrap).onclick = openAccounts;
    $('#s-cats', wrap).onclick = () => openCatManager('live');
    $('#s-rem', wrap).onclick = openReminders;
    $('#s-auto', wrap).onclick = async (e) => {
      const b = e.target.closest('button'); if (!b) return;
      $$('button', e.currentTarget).forEach((x) => x.classList.toggle('active', x === b));
      S.settings = await orbyt.setUiSettings({ autoRefresh: +b.dataset.v }); toast('Saved.');
    };
    $('#s-tv', wrap).onclick = () => setTvMode(!S.settings.tvMode);
    $('#s-remote', wrap).onclick = async (e) => {
      const t = e.currentTarget, on = !t.classList.contains('on');
      try { await orbyt.setRemote(on); t.classList.toggle('on', on); } catch (err) { toast(err.message, true); }
      drawRemote($('#s-remote-box', wrap));
    };
    drawRemote($('#s-remote-box', wrap));
    $('#s-backup', wrap).onclick = backupNow;
    $('#s-lang', wrap).onclick = async (e) => {
      const b = e.target.closest('button'); if (!b || b.classList.contains('active')) return;
      localStorage.setItem('orbyt-lang', b.dataset.v);
      await orbyt.setLang(b.dataset.v);
    };
    for (const [id, k] of [['#s-auto-start', 'autoStart'], ['#s-tray', 'keepInTray']]) $(id, wrap).onclick = async (e) => {
      const t = e.currentTarget, on = !t.classList.contains('on');
      const r = await orbyt.setStartup({ [k]: on }); t.classList.toggle('on', on);
      S.settings[k] = on;
      if (k === 'autoStart' && on) $('#s-tray', wrap).classList.add('on');
      toast(k === 'autoStart' ? (on ? (r.packaged ? 'Orbyt now starts with Windows, in the tray.' : 'Saved. (Starting with Windows only works in the installed app.)') : 'Orbyt no longer starts with Windows.') : on ? 'Closing the window now keeps Orbyt in the tray.' : 'Closing the window quits Orbyt again.');
    };
    orbyt.guideStatus().then((g) => {
      if (!$('#s-guide', wrap)) return;
      $('#s-guide', wrap).value = g.url || '';
      if (g.on) $('#s-guide-st', wrap).textContent = g.loading ? 'Your own guide is loading…' : `Your own guide covers ${g.matched} of ${g.total} channels. The rest use your provider's guide.`;
    }).catch(() => {});
    $('#s-guide-save', wrap).onclick = async (e) => {
      const b = e.currentTarget, url = $('#s-guide', wrap).value.trim();
      b.disabled = true; $('#s-guide-st', wrap).textContent = url ? 'Loading your guide and matching channels… this can take a minute for a big guide.' : 'Back to your provider\'s guide.';
      try {
        const r = await orbyt.setGuide(url);
        epgCache.clear(); guideCache.clear();
        $('#s-guide-st', wrap).textContent = !r.on ? 'Using your provider\'s guide.' : r.error ? `That guide didn't load: ${r.error}` : `Your own guide covers ${r.matched} of ${r.total} channels. The rest use your provider's guide.`;
        if (r.on && !r.error) toast('Your own TV guide is in use.');
      } catch (err) { toast(err.message, true); $('#s-guide-st', wrap).textContent = err.message; }
      b.disabled = false;
    };
    $('#s-restore', wrap).onclick = restoreBackup;
    for (const [id, k] of [['#s-tmdb', 'tmdbKey'], ['#s-os', 'osKey']]) $(id, wrap).onchange = async (e) => { S.settings = await orbyt.setUiSettings({ [k]: e.target.value.trim() }); toast(e.target.value.trim() ? 'Key saved.' : 'Key removed.'); };
    $$('.toggle[data-ui]', wrap).forEach((t) => { t.onclick = async () => {
      t.classList.toggle('on');
      S.settings = await orbyt.setUiSettings({ [t.dataset.ui]: t.classList.contains('on') });
      prepare(); applyFilters(); toast('Saved.');
    }; });
    $('#s-pin', wrap).onclick = () => pinSetup();
    if ($('#s-pin-off', wrap)) $('#s-pin-off', wrap).onclick = () => pinSetup(true);
    if ($('#s-relock', wrap)) $('#s-relock', wrap).onclick = () => relock();
    renderHidden($('#s-hidden', wrap));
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
    $('#s-logout', wrap).onclick = async (e) => {
      const b = e.currentTarget;
      if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Click again to remove this account'; return; }
      const left = await orbyt.logout(); S.view = 'home';
      if (left && left.length) await switchTo(left[0].id); else { S.user = null; showLogin(); }
    };
  })();
  return root;
}
function renderHidden(box) {
  const items = [];
  for (const [k, label] of [['live', 'Live TV'], ['vod', 'Movies'], ['series', 'Series']]) {
    // A long list of hidden categories is managed in the category picker; only a few are listed here.
    if (S.user.hidden[k].length <= 5) for (const id of S.user.hidden[k]) { const c = (S.cats[k] || []).find((x) => String(x.id) === String(id)); items.push({ k, id, name: c ? c.name : 'Category ' + id, label }); }
    for (const id of S.user.locked[k]) { const c = (S.cats[k] || []).find((x) => String(x.id) === String(id)); items.push({ k, id, name: c ? c.name : 'Category ' + id, label, locked: true }); }
  }
  const many = [['live', 'Live TV'], ['vod', 'Movies'], ['series', 'Series']].filter(([k]) => S.user.hidden[k].length > 5);
  const manyHtml = many.map(([k, label]) => `<div class="hid"><span class="src-badge">${label}</span>${I.eyeOff}<b>${S.user.hidden[k].length} categories turned off</b><div class="grow"></div><button class="btn small ghost" data-cm="${k}">Choose categories</button></div>`).join('');
  box.innerHTML = items.length || many.length ? `<div class="hid-list">${manyHtml}${items.map((it, i) => `<div class="hid"><span class="src-badge">${it.label}</span>${it.locked ? I.lock : I.eyeOff}<b>${esc(it.name)}</b><div class="grow"></div><button class="btn small ghost" data-i="${i}">${it.locked ? 'Unlock' : 'Show again'}</button></div>`).join('')}</div>` : '';
  box.onclick = async (e) => {
    const cm = e.target.closest('[data-cm]'); if (cm) return openCatManager(cm.dataset.cm);
    const b = e.target.closest('[data-i]'); if (!b) return;
    const it = items[+b.dataset.i];
    if (S.par.hasPin && !(await pinPrompt('Parental controls', `Enter your PIN to ${it.locked ? 'unlock' : 'show'} “${it.name}”.`))) return;
    const flag = it.locked ? 'locked' : 'hidden';
    S.user[flag] = await orbyt.catFlag(it.k, it.id, flag, false);
    applyFilters(); renderHidden(box);
  };
}
function pinSetup(remove) {
  const has = S.par.hasPin;
  const card = openModal(`<div class="pin-card"><div class="pin-ic">${I.lock}</div><h2>${remove ? 'Remove PIN' : has ? 'Change PIN' : 'Set a PIN'}</h2>
    <p>${remove ? 'Locked categories will be open to everyone.' : 'Use 4 to 8 digits. You need it to open locked categories.'}</p>
    ${has ? '<input class="input pin-in" data-f="cur" type="password" inputmode="numeric" maxlength="8" placeholder="Current PIN">' : ''}
    ${remove ? '' : '<input class="input pin-in" data-f="n1" type="password" inputmode="numeric" maxlength="8" placeholder="New PIN"><input class="input pin-in" data-f="n2" type="password" inputmode="numeric" maxlength="8" placeholder="Repeat new PIN">'}
    <div class="form-error hidden"></div><div class="row"><button class="btn" data-x>Cancel</button><button class="btn primary" data-ok>${remove ? 'Remove' : 'Save'}</button></div></div>`);
  card.classList.add('small');
  const v = (f) => { const i = $(`[data-f="${f}"]`, card); return i ? i.value : ''; };
  const err = $('.form-error', card);
  const done = () => { card.classList.remove('small'); closeModal(); };
  $('[data-x]', card).onclick = done;
  $('[data-ok]', card).onclick = async () => {
    if (!remove && v('n1') !== v('n2')) { err.textContent = 'The two PINs are not the same.'; err.classList.remove('hidden'); return; }
    try {
      const r = await orbyt.setPin({ current: v('cur'), next: remove ? '' : v('n1') });
      S.par.hasPin = r.hasPin; S.unlocked = false; applyFilters(); done();
      toast(remove ? 'PIN removed.' : 'PIN saved.'); go('settings');
    } catch (e) { err.textContent = e.message; err.classList.remove('hidden'); }
  };
  setTimeout(() => { const i = $('.pin-in', card); if (i) i.focus(); }, 30);
}
const row = (label, desc, ctrl) => `<div class="set-row"><div class="lbl"><b>${label}</b><span>${desc}</span></div>${ctrl}</div>`;
const tg = (k, l, d, on) => row(l, d, `<button class="toggle ${on ? 'on' : ''}" data-k="${k}"></button>`);
const seg = (k, l, d, v, opts) => row(l, d, `<div class="seg" data-k="${k}">${opts.map(([val, t]) => `<button data-v="${val}" class="${String(v) === val ? 'active' : ''}">${t}</button>`).join('')}</div>`);
const txt = (k, l, d, v) => row(l, d, `<input class="input" data-k="${k}" value="${esc(v)}" spellcheck="false">`);

// ---------- SEARCH ----------
let srItems = [], srFocus = -1;
let srTvOnly = false;
function openSearch(_q, tvOnly) {
  if (!S.user) return;
  srTvOnly = tvOnly === true;
  $('#search').classList.remove('hidden');
  const i = $('#search-input'); i.value = ''; i.focus();
  i.placeholder = srTvOnly ? 'Search the TV guide: a show, a team, a film…' : 'Search channels, movies, series and what\'s on TV…';
  $('#search-results').innerHTML = `<div class="empty">${srTvOnly ? 'Find out when and where something is on.' : 'Type to search all channels, movies, series and what\'s on TV.'}</div>`;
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
  const groups = srTvOnly ? [] : [['live', 'Channels', find('live', 8)], ['vod', 'Movies', find('vod', 10)], ['series', 'Series', find('series', 10)]];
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
  if (srItems.length) setFocus(0);
  else if (!srTvOnly) box.insertAdjacentHTML('beforeend', `<div class="empty sr-none">No channels, movies or series for “${esc(q)}”.</div>`);
  searchTv(q, box);
}
// "On TV": programmes from the whole guide that match. On now first, then coming up, then catch-up.
let tvSeq = 0;
function searchTv(q, box) {
  if (!S.lists.live.length) return;
  const seq = ++tvSeq;
  const g = h(`<div class="sr-group tv"><h4>On TV</h4><div class="empty small">Searching the TV guide…</div></div>`);
  box.appendChild(g);
  clearTimeout(searchTv.t);
  searchTv.t = setTimeout(async () => {
    const res = await orbyt.epgSearch(q).catch(() => null);
    if (seq !== tvSeq || !g.isConnected) return;
    const msg = $('.empty', g);
    if (!res) { msg.textContent = 'The TV guide could not be searched right now.'; return; }
    const now = Date.now();
    const rows = res.map((p) => ({ p, c: S.byId.live.get(p.id) })).filter((x) => x.c && (x.p.end > now || x.c.archive));
    const seen = new Set(), uniq = [];
    for (const r of rows) { const live = r.p.start <= now && r.p.end > now; const k = dupKey(r.c.name) + ':' + r.p.title + ':' + (live ? 'now' : r.p.start); if (!seen.has(k)) { seen.add(k); uniq.push(r); } }
    const list = uniq.slice(0, srTvOnly ? 60 : 12);
    if (!list.length) { msg.textContent = `Nothing in the TV guide for “${q}”.`; return; }
    msg.remove(); $$('.sr-none', box).forEach((el) => el.remove());
    const day = (t) => { const d = new Date(t), diff = Math.round((new Date(d.toDateString()) - new Date(new Date().toDateString())) / 864e5); return diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : diff === -1 ? 'Yesterday' : d.toLocaleDateString(ORBYT_LOCALE, { weekday: 'long' }); };
    for (const { p, c } of list) {
      const isNow = p.start <= now && p.end > now, past = p.end <= now;
      const when = isNow ? '<span class="tag-live">NOW</span>' : `${day(p.start)} ${clock(p.start)}`;
      const el = h(`<div class="sr"><div class="thumb logo-t">${logoHtml(c.logo, c.name)}</div><div><b>${esc(p.title)}</b><span>${when} · ${esc(c.name)}${past ? ' · catch-up' : ''}${!past && !isNow && hasReminder(c.id, p.start) ? ' · reminder set' : ''}</span></div></div>`);
      el.onclick = () => {
        closeSearch();
        if (isNow) { const l = S.lists.live.filter((x) => x.cat === c.cat); playChannel(l, Math.max(0, l.indexOf(c))); }
        else if (past) playCatchupOrAsk(c, p);
        else progModal(c, p);
      };
      g.appendChild(el); srItems.push({ el, kind: 'tv', x: el });
    }
    if (srFocus < 0) setFocus(0);
  }, 300);
}
function setFocus(i) { srItems.forEach((s, j) => s.el.classList.toggle('focus', j === i)); srFocus = i; if (srItems[i]) srItems[i].el.scrollIntoView({ block: 'nearest' }); }
function pick(kind, x) {
  if (kind === 'tv') return x.click();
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
