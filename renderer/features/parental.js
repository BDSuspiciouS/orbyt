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
// Channels hidden one by one (the ids of every quality of that channel).
const hiddenChans = () => { const v = S.user && S.user.prefs && S.user.prefs.hiddenChannels; return Array.isArray(v) ? v : []; };
function applyFilters() {
  const gone = new Set(hiddenChans().map(String));
  for (const k of ['live', 'vod', 'series']) {
    const names = new Map((S.cats[k] || []).map((c) => [c.id, c.name]));
    const locked = {};
    S.lists[k] = (S.raw[k] || []).filter((x) => {
      if (catHidden(k, x.cat) || (k === 'live' && gone.has(String(x.id)))) return false;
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
// Asks for the PIN: number keys, the keypad on screen (mouse, TV mode, gamepad) or both. Once Orbyt knows how long your
// PIN is (only that, on this PC) it opens by itself after the last digit. Every check counts as a try, and after a few
// wrong ones you have to wait, so nothing is tried before you are done.
const pinLen = () => +localStorage.getItem('orbyt-pin-len') || 8;
let pinAt = 0; // when the PIN was last entered right, so that one step never asks twice
function pinPrompt(title, sub) {
  return new Promise((resolve) => {
    let val = '', right = false, show = false, peek = null, typed = false, busy = false;
    const key = (n) => `<button class="pin-k" data-n="${n}" translate="no">${n}</button>`;
    const card = dlgOpen({ icon: I.lock, title, sub: esc(sub || 'Enter your PIN to continue.'), size: 'small', cls: 'pin',
      body: `<div class="pin-out" role="status"></div><div class="pin-msg"></div>
        <div class="pin-pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(key).join('')}
          <button class="pin-k soft" data-eye title="Show the digits" aria-label="Show the digits">${DLG_I.eye}</button>${key(0)}<button class="pin-k soft" data-back title="Erase the last digit" aria-label="Erase the last digit">${DLG_I.erase}</button></div>`,
      foot: '<button class="btn" data-x>Cancel</button><button class="btn primary" data-ok>Unlock</button>',
      onClose: () => { clearTimeout(peek); resolve(right); } });
    const out = $('.pin-out', card), msg = $('.pin-msg', card), okBtn = $('[data-ok]', card), eye = $('[data-eye]', card);
    // What you typed is a row of dots; the newest digit is readable for a moment, the eye shows them all.
    const draw = (fresh) => {
      clearTimeout(peek);
      const slots = Math.max(4, val.length);
      out.innerHTML = Array.from({ length: slots }, (_, i) => (i >= val.length ? '<i></i>' : show || (fresh && i === val.length - 1) ? `<b translate="no">${val[i]}</b>` : '<i class="on"></i>')).join('');
      out.classList.toggle('many', slots > 6);
      out.setAttribute('aria-label', `${val.length} digits`);
      okBtn.disabled = val.length < 4;
      if (fresh && !show) peek = setTimeout(() => draw(false), 650);
    };
    const check = async () => {
      const now = val;
      if (now.length < 4 || busy) return;
      busy = true;
      let good = false, why = 'That is not the right PIN. Try again.';
      try { good = await orbyt.checkPin(now); } catch (e) { why = e.message; } // too many tries: it says how long to wait
      busy = false;
      if (!card.isConnected || right) return;
      if (good) { right = true; pinAt = Date.now(); localStorage.setItem('orbyt-pin-len', now.length); closeModal(); return; }
      localStorage.removeItem('orbyt-pin-len'); // the PIN may have become longer: from now on you say when you are done
      val = ''; draw();
      msg.textContent = why;
      out.classList.remove('no'); void out.offsetWidth; out.classList.add('no');
    };
    const add = (n) => { if (busy || val.length >= 8) return; val += n; msg.textContent = ''; draw(true); if (val.length === pinLen()) check(); };
    const back = () => { if (busy) return; val = val.slice(0, -1); draw(); };
    card.addEventListener('click', (e) => {
      const k = e.target.closest('[data-n]');
      if (k) add(k.dataset.n);
      else if (e.target.closest('[data-back]')) back();
      else if (e.target.closest('[data-eye]')) { show = !show; eye.innerHTML = show ? I.eyeOff : DLG_I.eye; eye.title = show ? 'Hide the digits' : 'Show the digits'; eye.setAttribute('aria-label', eye.title); draw(); }
      else if (e.target.closest('[data-x]')) closeModal();
      else if (e.target.closest('[data-ok]')) check();
    });
    card.addEventListener('keydown', (e) => {
      if (/^\d$/.test(e.key)) { typed = true; card.focus({ preventScroll: true }); add(e.key); }
      else if (e.key === 'Backspace' && val) back();
      else if (e.key === 'Enter' && typed && val && !e.target.closest('[data-x]')) check(); // typed with the number keys: Enter means "done"
      else { if (/^Arrow|^Tab$/.test(e.key)) typed = false; return; }
      e.preventDefault(); e.stopPropagation();
    }, true);
    draw();
    $('[data-n="1"]', card).focus({ preventScroll: true });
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

// Hides a category; the banner takes it back right away.
async function hideCategory(kind, cat) {
  if (S.par.hasPin && !(await pinPrompt('Hide category', `Enter your PIN to hide “${cat.name}”.`))) return;
  S.user.hidden = await orbyt.catFlag(kind, cat.id, 'hidden', true);
  leaveCat(kind, cat); applyFilters(); go(S.view);
  showBanner({ id: 'hidden', icon: I.eyeOff, ttl: 9000, html: `<b translate="no">${esc(cat.name)}</b> <span>is hidden. You can bring it back when you choose your categories.</span>`,
    actions: [{ label: 'Undo', run: async () => { S.user.hidden = await orbyt.catFlag(kind, cat.id, 'hidden', false); applyFilters(); go(S.view); } }] });
}
function leaveCat(kind, cat) {
  if (String(S[kind] && S[kind].cat) === String(cat.id)) S[kind].cat = 'all';
  if (kind === 'live' && String(G.cat) === String(cat.id)) G.cat = 'all';
}
function catMenu(e, kind, cat) {
  const id = String(cat.id), locked = S.user.locked[kind].includes(id);
  const order = (S.user.catOrder[kind] || []).map(String), pinned = order.includes(id);
  menuOpen(e, [
    { head: cat.name, raw: true },
    { label: pinned ? 'Unpin' : 'Pin to the top', icon: I.pin, on: pinned, run: async () => {
      const r = await orbyt.setCats(kind, { order: pinned ? order.filter((x) => x !== id) : [...order, id] });
      S.user.catOrder = r.catOrder; go(S.view);
    } },
    { label: 'Hide category', icon: I.eyeOff, run: () => hideCategory(kind, cat) },
    { label: locked ? 'Remove lock' : 'Lock with PIN', icon: I.lock, run: async () => {
      if (!S.par.hasPin) {
        if (await askConfirm('Set a PIN first', 'A locked category only opens with your PIN. You set one in Settings, under Parental controls.', { ok: 'Open Settings', cancel: 'Not now', icon: I.lock })) go('settings');
        return;
      }
      if (locked && !(await pinPrompt('Remove lock', `Enter your PIN to unlock “${cat.name}”.`))) return;
      S.user.locked = await orbyt.catFlag(kind, cat.id, 'locked', !locked);
      toast(locked ? `“${cat.name}” is no longer locked.` : S.unlocked ? `“${cat.name}” is locked. You see it until you close Orbyt or lock again.` : `“${cat.name}” is locked.`);
      if (!locked && !S.unlocked) leaveCat(kind, cat);
      applyFilters(); go(S.view);
    } },
    { sep: true },
    { label: 'Choose categories…', icon: I.sliders, run: () => openCatManager(kind) },
  ]);
}
