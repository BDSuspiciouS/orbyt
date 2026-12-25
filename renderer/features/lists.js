'use strict';
// ---------- one anatomy for every dialog, menu and small tool in this folder ----------
// Icons that core/util.js does not have (yet).
const DLG_I = {
  star: '<svg viewBox="0 0 24 24"><path d="M12 4.2l2.3 4.9 5.3.7-3.9 3.7 1 5.3-4.7-2.6-4.7 2.6 1-5.3-3.9-3.7 5.3-.7z"/></svg>',
  eye: '<svg viewBox="0 0 24 24"><path d="M2.5 12C3.5 10.2 7 6 12 6s8.5 4.2 9.5 6c-1 1.8-4.5 6-9.5 6s-8.5-4.2-9.5-6z"/><circle cx="12" cy="12" r="2.8"/></svg>',
  erase: '<svg viewBox="0 0 24 24"><path d="M9 6h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H9l-6-6z"/><path d="m12 9.5 5 5M17 9.5l-5 5"/></svg>',
  up: '<svg viewBox="0 0 24 24"><path d="m6 14.5 6-6 6 6"/></svg>',
  down: '<svg viewBox="0 0 24 24"><path d="m6 9.5 6 6 6-6"/></svg>',
  pen: '<svg viewBox="0 0 24 24"><path d="M5 19l1-4L16.5 4.5a2 2 0 0 1 2.8 0l.2.2a2 2 0 0 1 0 2.8L9 18z"/><path d="m14.5 6.5 3 3"/></svg>',
  save: '<svg viewBox="0 0 24 24"><path d="M12 4v10M8 10.5l4 4 4-4"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/></svg>',
  phone: '<svg viewBox="0 0 24 24"><rect x="6.5" y="2.5" width="11" height="19" rx="2.6"/><path d="M10.5 18.5h3"/></svg>',
  gauge: '<svg viewBox="0 0 24 24"><path d="M4.2 17.5a9 9 0 1 1 15.6 0"/><path d="m12 14 4-5"/><circle cx="12" cy="14" r="1.4" fill="currentColor" stroke="none"/></svg>',
  warn: '<svg viewBox="0 0 24 24"><path d="M12 4 2.8 19.5h18.4z"/><path d="M12 10v4.5M12 17v.01"/></svg>',
  key: '<svg viewBox="0 0 24 24"><circle cx="8" cy="15" r="4"/><path d="m11 12 8-8M16 7l2.5 2.5"/></svg>',
};

// dlgOpen({ icon, title, sub, body, foot, size, cls, tone, onClose }) returns the card, with the close button wired.
// size: 'small' (a question), 'medium' (a form), 'large' (a tool). title is plain text; sub, body and foot are HTML.
// The focus starts on the first text field, else on the main button, else on the first button.
function dlgOpen({ icon, title, sub, body = '', foot = '', size = 'medium', cls = '', tone = '', onClose }) {
  const card = openModal(`<div class="dlg ${cls}">
    <header class="dlg-head">${icon ? `<span class="dlg-ic ${tone}">${icon}</span>` : ''}<div class="dlg-t"><h2>${esc(title)}</h2>${sub ? `<p>${sub}</p>` : ''}</div></header>
    <div class="dlg-body">${body}</div>${foot ? `<footer class="dlg-foot">${foot}</footer>` : ''}</div>
    <button class="m-close" title="Close" aria-label="Close">${I.x}</button>`, { size, onClose });
  card.setAttribute('aria-label', title);
  $('.m-close', card).onclick = closeModal;
  dlgArrows(card);
  const box = $('.dlg-body', card), more = () => box.classList.toggle('more', box.scrollHeight - box.clientHeight - box.scrollTop > 6);
  box.addEventListener('scroll', more, { passive: true });
  const look = new ResizeObserver(more); look.observe(box); for (const x of box.children) look.observe(x);
  // Only something to read in the body: up and down scroll it, so a remote reaches the end too.
  card.addEventListener('keydown', (e) => {
    const d = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (!d || box.scrollHeight - box.clientHeight < 7 || $('button, input', box)) return;
    e.preventDefault(); e.stopPropagation(); box.scrollBy({ top: d * 90, behavior: 'smooth' });
  }, true);
  const first = $('.dlg input', card) || $('.dlg .btn.primary:not([disabled])', card) || $('.dlg button:not([disabled])', card);
  if (first) first.focus({ preventScroll: true });
  return card;
}
// Arrow keys walk the controls of a dialog, also outside TV mode (there TV mode does it).
function dlgArrows(card) {
  card.addEventListener('keydown', (e) => {
    const dir = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }[e.key];
    if (!dir || e.defaultPrevented || navOn() || e.pad || e.ctrlKey || e.altKey || e.shiftKey) return;
    if (e.target.matches('input, textarea, select') && (dir === 'left' || dir === 'right' || !e.target.matches('input'))) return;
    e.preventDefault();
    if (card.contains(document.activeElement) && document.activeElement !== card) navEl = document.activeElement;
    navMove(dir);
  });
}
// The highlight of TV mode, a gamepad and the phone follows the focus into dialogs and menus and back out again,
// so OK always presses the button you see.
let padNav = false, inDlg = null;
window.addEventListener('padpress', () => { padNav = true; }, true);
document.addEventListener('mousedown', () => { padNav = false; }, true);
document.addEventListener('focusin', (e) => {
  const t = e.target, card = modalOpen() ? $('#modal-card') : null;
  // A screen that is still being built may ask for the focus: while a dialog is open it stays in the dialog.
  if (card && !card.contains(t) && !t.closest('.ctx, #search')) { (inDlg && card.contains(inDlg) ? inDlg : card).focus({ preventScroll: true }); return; }
  if (card && card.contains(t)) inDlg = t;
  if (t === navEl || t.id === 'modal-card') return;
  if (!t.closest('#modal-card, .ctx') && navEl && navEl.isConnected) return;
  if (navEl) navEl.classList.remove('tv-focus');
  navEl = t;
  if (navOn() || padNav) t.classList.add('tv-focus');
});

// menuOpen(event, items) is openMenu() with a little more per item:
//   { raw: true } the label is a name (never translated) · { on: true } a check mark · { sub: 'text', subRaw } a second line
// The first item has the focus, so the arrow keys work at once; afterwards the focus goes back where it was.
// Its real size, not the size it has halfway through its opening animation.
function menuFit(el) {
  el.style.left = Math.max(10, Math.min(el.offsetLeft, innerWidth - 10 - el.offsetWidth)) + 'px';
  el.style.top = Math.max(10, Math.min(el.offsetTop, innerHeight - 10 - el.offsetHeight)) + 'px';
}
function menuOpen(at, items) {
  items = items.filter(Boolean);
  const back = document.activeElement;
  const el = openMenu(at, items);
  const heads = $$('.head', el), btns = $$('button', el);
  const goBack = () => { if (back && back !== document.body && back.isConnected) back.focus({ preventScroll: true }); };
  for (const it of items) {
    if (it.sep) continue;
    if (it.head) { const n = heads.shift(); if (it.raw) { n.setAttribute('translate', 'no'); n.classList.add('name'); } continue; }
    const b = btns.shift();
    if (it.raw) $('span', b).setAttribute('translate', 'no');
    if (it.on != null) { b.setAttribute('role', 'menuitemcheckbox'); b.setAttribute('aria-checked', String(!!it.on)); b.classList.toggle('on', !!it.on); }
    if (it.sub) { b.classList.add('two'); $('span', b).append(h(`<small${it.subRaw ? ' translate="no"' : ''}>${esc(it.sub)}</small>`)); }
    it.el = b;
    b.onclick = () => { closeCtx(); goBack(); it.run(); };
  }
  el.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !el.isConnected) goBack(); });
  menuFit(el);
  requestAnimationFrame(() => { if (el.isConnected) menuFit(el); });
  // TV mode opens the menu itself and then moves onto the first item
  const byTv = at && at.type === 'contextmenu' && at.isTrusted === false;
  const first = $('button', el);
  if (first && !byTv) first.focus({ preventScroll: true });
  return el;
}

// ---------- own channel lists ----------
async function saveLists() { S.user.lists = await orbyt.saveLists(S.user.lists || []); }
function askText(title, sub, value, okText) {
  return new Promise((resolve) => {
    let answer = null;
    const card = dlgOpen({ icon: DLG_I.pen, title, sub: esc(sub || ''), size: 'small', cls: 'ask',
      body: `<input class="input" maxlength="60" spellcheck="false" autocomplete="off" aria-label="${esc(title)}" value="${esc(value || '')}">`,
      foot: `<button class="btn" data-x>Cancel</button><button class="btn primary" data-ok>${esc(okText || 'Save')}</button>`,
      onClose: () => resolve(answer) });
    const inp = $('input', card), ok = $('[data-ok]', card);
    const check = () => { ok.disabled = !inp.value.trim(); };
    inp.oninput = check; check();
    requestAnimationFrame(() => { inp.focus(); inp.select(); });
    ok.onclick = () => { answer = inp.value.trim() || null; closeModal(); };
    $('[data-x]', card).onclick = closeModal;
    inp.onkeydown = (e) => { if (e.key === 'Enter' && !ok.disabled) { e.preventDefault(); e.stopPropagation(); ok.click(); } };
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
  menuOpen(e, [
    { head: l.name, raw: true },
    { label: 'Rename', icon: DLG_I.pen, run: async () => {
      const name = await askText('Rename list', 'A new name for this list.', l.name);
      if (!name || name === l.name) return;
      const mine = (S.user.lists || []).find((x) => x.id === l.id); if (!mine) return;
      mine.name = name;
      await saveLists(); go(S.view);
    } },
    { sep: true },
    { label: 'Delete list', icon: I.trash, danger: true, run: async () => {
      if (!(await askConfirm(`Delete the list “${l.name}”?`, 'The channels themselves stay where they are.', { ok: 'Delete list', danger: true, icon: I.trash }))) return;
      S.user.lists = (S.user.lists || []).filter((x) => x.id !== l.id);
      if (S.live.cat === 'list:' + l.id) S.live.cat = 'all';
      if (typeof G === 'object' && G.cat === 'list:' + l.id) G.cat = 'all';
      await saveLists(); go(S.view);
    } },
  ]);
}

// ---------- one channel you never want to see ----------
// applyFilters() decides per category. A single hidden channel is taken out before it looks, so it is gone everywhere:
// lists, guide, search, numbers. The ids live in S.user.prefs.hiddenChannels; the category manager brings them back.
const hiddenChans = () => { const v = S.user && S.user.prefs && S.user.prefs.hiddenChannels; return Array.isArray(v) ? v : []; };
applyFilters = ((base) => () => {
  const gone = hiddenChans();
  if (!gone.length || !S.raw.live) return base();
  const all = S.raw.live, set = new Set(gone.map(String));
  S.raw.live = all.filter((c) => !set.has(String(c.id)));
  try { return base(); } finally { S.raw.live = all; }
})(applyFilters);
async function setHiddenChans(ids) {
  S.user.prefs = await orbyt.setPref('hiddenChannels', ids.length ? ids : null);
  applyFilters();
}
async function hideChannel(c, refresh) {
  const ids = (c.variants && c.variants.length ? c.variants : [c]).map((v) => v.id);
  await setHiddenChans([...new Set([...hiddenChans(), ...ids])]);
  const redraw = () => { if (!pageOpen()) go(S.view); else if (refresh) refresh(); }; // the counts of the categories change too
  redraw();
  showBanner({ id: 'hidden', icon: I.eyeOff, ttl: 9000, html: `<b translate="no">${esc(c.name)}</b> <span>is hidden. You can bring it back when you choose your categories.</span>`,
    actions: [{ label: 'Undo', run: async () => { await setHiddenChans(hiddenChans().filter((id) => !ids.includes(id))); redraw(); } }] });
}

// Right-click on a channel (or the list button on the channel page)
function channelMenu(e, c, inList, refresh, listsOnly) {
  const base = S.byId.live.get(c.id) || c;
  const lists = S.user.lists || [];
  const at = (l) => chansOf(l.ids).indexOf(base);
  const has = (l) => at(l) >= 0;
  const again = () => { if (refresh) refresh(); };
  const cat = (S.cats.live || []).find((x) => String(x.id) === String(base.cat));
  // Your own list has your own order: a channel moves one place up or down in it.
  const move = async (d) => {
    const chans = chansOf(inList.ids), i = chans.indexOf(base), j = i + d;
    if (i < 0 || j < 0 || j >= chans.length) return;
    chans.splice(i, 1); chans.splice(j, 0, base);
    const known = new Set(chans.map((x) => x.id));
    inList.ids = [...chans.map((x) => x.id), ...inList.ids.filter((id) => !S.byId.live.get(id) && !known.has(id))];
    await saveLists(); again();
  };
  const remind = { label: 'Remind me of the next programme', icon: I.bell, run: async () => {
    const p = await nextUp();
    if (p) await toggleReminder(base, p); else toast(`There is no guide for ${base.name}, so there is nothing to remind you of.`, true);
  } };
  const nextUp = async () => { const n = Date.now(); return ((await getEpg(base.id, 4).catch(() => [])) || []).find((p) => p.start > n) || null; };
  const place = inList ? at(inList) : -1, last = inList ? chansOf(inList.ids).length - 1 : -1;
  const fav = isFav('live', base.id);
  menuOpen(e, [
    { head: base.name, raw: true },
    ...(listsOnly ? [] : [
      { label: 'Watch', icon: I.play, run: () => {
        const list = inList ? listChans(inList) : S.lists.live.filter((x) => x.cat === base.cat);
        const i = list.findIndex((x) => x.id === base.id);
        if (i >= 0) playChannel(list, i); else playChannel([base], 0);
      } },
      { label: 'Watch in multiview', icon: I.multi, run: () => openMulti([base]) },
      { sep: true },
      { label: fav ? 'Remove from My list' : 'Add to My list', icon: I.heart, on: fav, run: async () => { await toggleFav('live', base.id); again(); } },
      remind,
      { label: recOn(base.id) ? 'Stop recording' : 'Record now', icon: I.rec, run: () => recordNow(base) },
      { sep: true },
    ]),
    { head: listsOnly ? 'Add to a list' : 'Your lists' },
    ...lists.map((l) => ({ label: l.name, raw: true, icon: has(l) ? I.check : I.list, on: has(l), run: async () => {
      if (has(l)) { l.ids = l.ids.filter((id) => (S.byId.live.get(id) || {}) !== base); toast(`${base.name} left “${l.name}”.`); }
      else { l.ids.push(base.id); toast(`${base.name} is in “${l.name}”.`); }
      await saveLists(); again();
    } })),
    { label: 'New list…', icon: I.plus, run: async () => { if (await newList(base)) again(); } },
    ...(inList ? [
      { sep: true },
      place > 0 && { label: 'Move up', icon: DLG_I.up, run: () => move(-1) },
      place >= 0 && place < last && { label: 'Move down', icon: DLG_I.down, run: () => move(1) },
      { label: 'Remove from this list', icon: I.x, run: async () => { inList.ids = inList.ids.filter((id) => (S.byId.live.get(id) || {}) !== base); await saveLists(); toast(`${base.name} left “${inList.name}”.`); again(); } },
    ] : []),
    ...(listsOnly ? [] : [
      { sep: true },
      ...(typeof channelActions === 'function' ? channelActions(base) : []), // what features add (core/ui.js: addChannelAction)
      { label: 'Test stream speed', icon: DLG_I.gauge, run: () => speedTest(base) },
      { label: 'Hide this channel', icon: I.eyeOff, run: () => hideChannel(base, refresh) },
      cat && { label: 'Hide the whole category', sub: cat.name, subRaw: true, icon: I.eyeOff, run: () => hideCategory('live', cat) },
    ]),
  ]);
  // Say which programme the reminder is about as soon as the guide answers. The row keeps its size.
  if (!listsOnly) {
    const span = $('span', remind.el), sub = h('<small>Looking in the guide…</small>');
    remind.el.classList.add('two'); span.append(sub);
    if (ctxMenu) menuFit(ctxMenu);
    nextUp().then((p) => {
      if (!sub.isConnected) return;
      if (p) { sub.setAttribute('translate', 'no'); sub.textContent = `${clock(p.start)}  ${p.title}`; if (hasReminder(base.id, p.start)) span.firstChild.nodeValue = 'Remove the reminder'; }
      else { sub.textContent = 'No guide for this channel'; remind.el.disabled = true; }
    });
  }
}
