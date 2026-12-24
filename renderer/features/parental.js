'use strict';
// ---------- parental lock ----------
const ADULT = /(^|[^a-z0-9])(adults?|xxx|porn|erotic|for adults)(?![a-z0-9])|(^|[^0-9])(18\s?\+|\+\s?18)(?![0-9])/i;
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
    card._onClose = () => resolve(false);
    const inp = $('.pin-in', card), err = $('.form-error', card);
    const done = (v) => { card._onClose = null; closeModal(); resolve(v); };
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

