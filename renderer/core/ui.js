'use strict';
// ---------- the frame: screens, the rail, dialogs, pages, menus and the room's light ----------

// Screens and commands register themselves here, so a new part of Orbyt never has to edit a shared list.
const VIEWS = {};     // name -> () => element
const RAIL = [];      // { view, label, icon, order, bottom, show }
const COMMANDS = [];  // { id, title, hint, icon, keywords, when, run }
function addView(name, render, rail) { VIEWS[name] = render; if (rail) RAIL.push({ view: name, order: 50, ...rail }); }
function addCommand(c) { COMMANDS.push(c); }
// Settings are built from sections, so a feature brings its own: { id, title, icon, order, keywords, render(box) }.
const SETTINGS = [];
function addSettings(section) { SETTINGS.push({ order: 50, ...section }); }
// Home is built from rows, so a feature brings its own: { id, order, build() }. build returns an element (rowEl from
// core/shared.js makes a shelf), nothing, or a promise of either. Lower order comes first; Home's own rows are
// continue watching 10, on now 20, starting soon 30, new 40 and 50, your list 60 and 70, highly rated 80 and 90.
const HOME_ROWS = [];
function addHomeRow(row) { HOME_ROWS.push({ order: 55, ...row }); }
// A feature can forbid things (a child's profile does): addGuard((what, id) => false) refuses. what is 'view',
// 'command' or 'settings'; id is the name of the screen, the command or the settings section. Ask with may(what, id).
const GUARDS = [];
function addGuard(fn) { GUARDS.push(fn); }
function may(what, id) { for (const g of GUARDS) { try { if (g(what, id) === false) return false; } catch {} } return true; }
// More places where a feature adds something of its own without editing the screen that shows it.
//   addSettingsRows('playback', (ui) => [ui.group(ui.switchRow('Label', 'One sentence.', { on, save }))], { order: 60 })
//     rows inside an existing section of Settings; ui holds the row builders of views/settings.js
//   addProgAction({ id, order, label: (prog, channel) => 'Record every episode', icon, show: (prog, channel) => true, run: (prog, channel) => {} })
//     one more thing to do with a programme (the programme dialog and the guide show them)
//   addChannelAction({ id, order, label: (channel) => 'Follow this channel', icon, show: (channel) => true, run: (channel) => {} })
//     one more line in the menu of a channel
//   addSlot('recordings', (box) => { box.append(el); })   a block of your own on a screen that offers the place; the
//     screen calls fillSlot(name, box). Places: 'recordings' (above the lists on Recordings).
// The place for a feature's button in the top bar is the element #top-extras.
const SETTINGS_ROWS = [], PROG_ACTIONS = [], CHANNEL_ACTIONS = [], SLOTS = {};
function addSettingsRows(section, build, opts = {}) { SETTINGS_ROWS.push({ section, build, order: opts.order ?? 50 }); }
function addProgAction(a) { PROG_ACTIONS.push({ order: 50, ...a }); }
function addChannelAction(a) { CHANNEL_ACTIONS.push({ order: 50, ...a }); }
function addSlot(name, build) { (SLOTS[name] || (SLOTS[name] = [])).push(build); }
function fillSlot(name, box) { for (const build of SLOTS[name] || []) { try { build(box); } catch (e) { console.error('slot ' + name, e); } } return box; }
// What a programme or a channel offers from features, ready for a menu: [{ label, icon, run }]
function progActions(prog, channel) {
  return PROG_ACTIONS.filter((a) => { try { return !a.show || a.show(prog, channel); } catch { return false; } }).sort((a, b) => a.order - b.order)
    .map((a) => ({ id: a.id, label: typeof a.label === 'function' ? a.label(prog, channel) : a.label, icon: a.icon || '', run: () => a.run(prog, channel) }));
}
function channelActions(channel) {
  return CHANNEL_ACTIONS.filter((a) => { try { return !a.show || a.show(channel); } catch { return false; } }).sort((a, b) => a.order - b.order)
    .map((a) => ({ id: a.id, label: typeof a.label === 'function' ? a.label(channel) : a.label, icon: a.icon || '', run: () => a.run(channel) }));
}
// A screen calls onLeave() for anything it starts (timers, observers); it runs when you go somewhere else.
const leaveFns = [];
function onLeave(fn) { leaveFns.push(fn); }

// ---------- dialogs ----------
// Every dialog gets a card of its own, so a slow answer for a dialog you already closed cannot draw
// into the next one, and its size and click handler leave with it.
let modalReturn = null;
function openModal(html, opts = {}) {
  const m = $('#modal'), old = $('#modal-card');
  const wasOpen = !m.classList.contains('hidden');
  if (wasOpen && old._onClose) { const fn = old._onClose; old._onClose = null; try { fn(); } catch {} } // replacing a dialog closes it
  const card = h('<div class="modal-card" id="modal-card" role="dialog" aria-modal="true" tabindex="-1"></div>');
  if (opts.size) card.classList.add(opts.size);
  card.innerHTML = html;
  card._onClose = opts.onClose || null;
  if (!wasOpen) modalReturn = document.activeElement;
  old.replaceWith(card);
  m.classList.remove('hidden');
  requestAnimationFrame(() => {
    if (!card.isConnected || card.contains(document.activeElement)) return;
    (card.querySelector('[autofocus]') || card.querySelector('input:not([type=hidden]), .btn.primary, button:not(.m-close)') || card).focus({ preventScroll: true });
  });
  return card;
}
function closeModal() {
  const m = $('#modal'), card = $('#modal-card');
  if (m.classList.contains('hidden')) return;
  m.classList.add('hidden');
  const fn = card._onClose; card._onClose = null;
  card.replaceWith(h('<div class="modal-card" id="modal-card"></div>'));
  if (fn) try { fn(); } catch {}
  if (modalReturn && modalReturn.isConnected) modalReturn.focus({ preventScroll: true });
  modalReturn = null;
}
const modalOpen = () => !$('#modal').classList.contains('hidden');
// A yes-or-no question. Resolves true on yes; Esc, Cancel and a click outside all mean no.
//   if (await askConfirm('Delete this recording?', 'It goes to the Recycle Bin.', { ok: 'Delete', danger: true })) ...
function askConfirm(title, text = '', { ok = 'OK', cancel = 'Cancel', danger = false } = {}) {
  return new Promise((resolve) => {
    const card = openModal(`<div class="pin-card ask"><h2></h2><p></p><div class="row"><button class="btn" data-no></button><button class="btn ${danger ? 'danger' : 'primary'}" data-yes></button></div></div>`, { size: 'small' });
    $('h2', card).textContent = title;
    const p = $('p', card); p.textContent = text; if (!text) p.remove();
    const no = $('[data-no]', card), yes = $('[data-yes]', card);
    no.textContent = cancel; yes.textContent = ok;
    let done = false;
    const finish = (v) => { if (done) return; done = true; card._onClose = null; closeModal(); resolve(v); };
    card._onClose = () => { if (!done) { done = true; resolve(false); } };
    no.onclick = () => finish(false);
    yes.onclick = () => finish(true);
    setTimeout(() => (danger ? no : yes).focus(), 30);
  });
}
$('#modal').addEventListener('mousedown', (e) => { if (e.target.id === 'modal') closeModal(); });
// Tab stays inside the dialog that is open.
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Tab') return;
  const box = modalOpen() ? $('#modal-card') : !$('#search').classList.contains('hidden') ? $('.search-box') : null;
  if (!box) return;
  const items = $$('button, input, select, textarea, [tabindex="0"]', box).filter((el) => !el.disabled && el.offsetParent !== null);
  if (!items.length) { e.preventDefault(); return; }
  const first = items[0], last = items[items.length - 1];
  if (!box.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
  else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
});

// ---------- pages ----------
// A page (a film, a series) opens over the screen you came from. That screen keeps its scroll position
// and filters underneath, so Back returns you to exactly where you were.
const pageStack = [];
function openPage(content, opts = {}) {
  const el = h('<div class="page" tabindex="-1"></div>');
  if (typeof content === 'string') el.innerHTML = content; else if (content) el.appendChild(content);
  el._onClose = opts.onClose || null;
  el._return = document.activeElement;
  el._amb = ambNow;
  $('#page').appendChild(el);
  $('#page').classList.remove('hidden');
  document.body.classList.add('has-page');
  pageStack.push(el);
  closeCtx();
  return el;
}
function closePage(el, instant) {
  el = el || pageStack[pageStack.length - 1];
  const i = pageStack.indexOf(el);
  if (i < 0) return;
  pageStack.splice(i, 1);
  const fn = el._onClose; el._onClose = null;
  const done = () => { el.remove(); if (!pageStack.length) $('#page').classList.add('hidden'); };
  if (!pageStack.length) document.body.classList.remove('has-page');
  if (instant) done(); else { el.classList.add('out'); setTimeout(done, 210); }
  if (!instant) { setAmbient(...(el._amb || [])); if (el._return && el._return.isConnected) el._return.focus({ preventScroll: true }); }
  if (fn) try { fn(); } catch {}
}
function closeAllPages() { while (pageStack.length) closePage(pageStack[pageStack.length - 1], true); }
const pageOpen = () => pageStack.length > 0;

// ---------- menus ----------
// openMenu(event or {x, y}, [{ label, icon, run, danger } | { sep: true } | { head: 'Title' }])
let ctxMenu = null, ctxBack = null;
function closeCtx() {
  if (!ctxMenu) return;
  const inside = ctxMenu.contains(document.activeElement);
  ctxMenu.remove(); ctxMenu = null;
  // a menu that was used with the keyboard hands the focus back to where it came from
  if (inside && ctxBack && ctxBack.isConnected) ctxBack.focus({ preventScroll: true });
  ctxBack = null;
}
document.addEventListener('mousedown', (e) => { if (ctxMenu && !e.target.closest('.ctx')) closeCtx(); });
window.addEventListener('blur', closeCtx);
// Was the last thing the user touched a key? Then what opens takes the focus, so the arrows work at once.
let keysLast = false;
document.addEventListener('keydown', (e) => { if (!['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) keysLast = true; }, true);
document.addEventListener('pointerdown', () => { keysLast = false; }, true);
const usedKeys = () => keysLast;
function fitMenu(el) {
  // The size the menu will have and the place it was given: while it opens it is still drawn smaller, so its
  // drawn box is not the one to measure.
  const pad = 10, w = el.offsetWidth, hgt = el.offsetHeight, r = el.getBoundingClientRect();
  const left = el.style.left ? parseFloat(el.style.left) : r.left, top = el.style.top ? parseFloat(el.style.top) : r.top;
  if (left + w > innerWidth - pad) el.style.left = Math.max(pad, innerWidth - pad - w) + 'px';
  if (top + hgt > innerHeight - pad) el.style.top = Math.max(pad, innerHeight - pad - hgt) + 'px';
  if (hgt > innerHeight - 2 * pad) { el.style.maxHeight = (innerHeight - 2 * pad) + 'px'; el.style.overflowY = 'auto'; }
}
// Menus made anywhere in the app stay inside the window.
new MutationObserver((muts) => { for (const m of muts) for (const n of m.addedNodes) if (n.nodeType === 1 && n.classList.contains('ctx')) fitMenu(n); })
  .observe(document.body, { childList: true });
function openMenu(at, items) {
  if (at && at.preventDefault) at.preventDefault();
  closeCtx();
  const x = at.clientX ?? at.x ?? 0, y = at.clientY ?? at.y ?? 0;
  const el = h(`<div class="ctx" role="menu" style="left:${x}px;top:${y}px"></div>`);
  const runs = [];
  for (const it of items.filter(Boolean)) {
    if (it.sep) { el.appendChild(h('<div class="sep"></div>')); continue; }
    if (it.head) { el.appendChild(h(`<div class="head">${esc(it.head)}</div>`)); continue; }
    const b = h(`<button role="menuitem" class="${it.danger ? 'danger' : ''}">${it.icon || ''}<span>${esc(it.label)}</span></button>`);
    b.onclick = () => { closeCtx(); it.run(); };
    el.appendChild(b); runs.push(b);
  }
  el.addEventListener('keydown', (e) => {
    const i = runs.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); e.stopPropagation(); (runs[i + 1] || runs[0]).focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); (runs[i - 1] || runs[runs.length - 1]).focus(); }
    else if (e.key === 'Home') { e.preventDefault(); e.stopPropagation(); if (runs[0]) runs[0].focus(); }
    else if (e.key === 'End') { e.preventDefault(); e.stopPropagation(); if (runs.length) runs[runs.length - 1].focus(); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeCtx(); }
    else if (e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); closeCtx(); }
  });
  const back = document.activeElement;
  document.body.appendChild(el);
  ctxMenu = el; ctxBack = back && back !== document.body ? back : null;
  if (usedKeys() && runs[0]) runs[0].focus({ preventScroll: true });
  return el;
}

// ---------- the room's light ----------
// setAmbient('#c1', '#c2', '#c3') tints the aurora; setAmbient() returns to the theme's own light.
let ambNow = null;
function setAmbient(c1, c2, c3) {
  const st = document.documentElement.style;
  ambNow = c1 ? [c1, c2, c3] : null;
  for (const [k, v] of [['--amb-1', c1], ['--amb-2', c2], ['--amb-3', c3]]) { if (v) st.setProperty(k, v); else st.removeProperty(k); }
}
// "calm" dims the light on screens that are mostly lists.
function setRoom(mode) { if (mode) document.body.dataset.room = mode; else delete document.body.dataset.room; }

// ---------- look and feel settings ----------
// look.theme: aurora (default), ocean, ember, forest, rose, mono · look.black: pure black canvas, no light
// look.lite: quiet effects (no blur, no drifting light) · look.tint: the light follows the artwork in focus (default on)
const THEMES = ['aurora', 'ocean', 'ember', 'forest', 'rose', 'mono'];
function applyLook() {
  const d = document.documentElement.dataset, theme = pref('look.theme', 'aurora');
  if (theme !== 'aurora' && THEMES.includes(theme)) d.theme = theme; else delete d.theme;
  if (pref('look.black', false)) d.black = '1'; else delete d.black;
  if (pref('look.lite', false)) d.lite = '1'; else delete d.lite;
  if (!pref('look.tint', true)) setAmbient();
}
