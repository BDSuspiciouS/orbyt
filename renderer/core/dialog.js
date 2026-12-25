'use strict';
// ---------- dialogs, menus and banners: one anatomy for the whole app ----------
// dlgOpen (a dialog), askConfirm and askText (a question), menuOpen (a menu), showBanner (calm news at the bottom).
// Icons for dialogs and tools that core/util.js does not have.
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

// A yes-or-no question. Resolves true on yes; Esc, Cancel, the cross and a click outside all mean no.
//   if (await askConfirm('Delete this recording?', 'It goes to the Recycle Bin.', { ok: 'Delete', danger: true, icon: I.trash })) ...
function askConfirm(title, text = '', { ok = 'OK', cancel = 'Cancel', danger = false, icon } = {}) {
  return new Promise((resolve) => {
    let answer = false;
    const card = dlgOpen({ icon: icon || (danger ? DLG_I.warn : I.info), tone: danger ? 'bad' : '', title, sub: esc(text), size: 'small', cls: 'ask',
      foot: '<button class="btn" data-no></button><button class="btn" data-yes></button>', onClose: () => resolve(answer) });
    const no = $('[data-no]', card), yes = $('[data-yes]', card);
    no.textContent = cancel; yes.textContent = ok; yes.classList.add(danger ? 'danger' : 'primary');
    no.onclick = closeModal;
    yes.onclick = () => { answer = true; closeModal(); };
    (danger ? no : yes).focus({ preventScroll: true }); // something that cannot be undone is never one Enter away
  });
}
// A short text: a name for a list, a profile, a clip. Resolves the text, or null when it was closed.
//   const name = await askText('New list', 'Give your list a name.', '', 'Create');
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

// ---------- banners: calm news at the bottom of the screen ----------
// showBanner({ id, icon, tone, html, actions: [{ label, primary, run }], ttl, onDismiss }) returns { el, close, text(html) }.
// One line, an icon, at most two actions and a way to dismiss it. A banner with the same id replaces the old one.
// ttl: leaves by itself after so many milliseconds (not while you point at it or it has the focus).
function showBanner({ id = '', icon = I.info, tone = '', html = '', actions = [], ttl = 0, onDismiss } = {}) {
  let stack = $('#banners');
  if (!stack) {
    stack = h('<div id="banners" role="status" aria-live="polite"></div>'); document.body.appendChild(stack);
    // a short word (toast) sits above the banners, however many there are
    new ResizeObserver(() => $('#toasts').style.setProperty('--below', stack.offsetHeight ? stack.offsetHeight + 10 + 'px' : '0px')).observe(stack);
  }
  const same = id && $$('.bnr', stack).find((x) => x.dataset.banner === id);
  if (same) same._gone();
  const el = h(`<div class="bnr ${tone}" data-covers data-banner="${esc(id)}"><span class="bnr-ic">${icon}</span><div class="bnr-t">${html}</div></div>`);
  let timer = null, left = false, from = null;
  el.addEventListener('focusin', (e) => { const t = e.relatedTarget; if (t && !stack.contains(t)) from = t; });
  const close = () => {
    if (left) return; left = true;
    clearTimeout(timer);
    const had = el.contains(document.activeElement);
    el.classList.add('out'); el.removeAttribute('data-covers');
    setTimeout(() => el.remove(), 200);
    if (had) { const v = from && from.isConnected ? from : $('#view button'); if (v) v.focus({ preventScroll: true }); }
  };
  el._gone = () => { left = true; clearTimeout(timer); el.remove(); };
  for (const a of actions.slice(0, 2)) {
    const b = h(`<button class="btn small ${a.primary ? 'primary' : ''}">${esc(a.label)}</button>`);
    b.onclick = () => { close(); a.run(); };
    el.appendChild(b);
  }
  const x = h(`<button class="bnr-x" title="Dismiss" aria-label="Dismiss">${I.x}</button>`);
  x.onclick = () => { close(); if (onDismiss) onDismiss(); };
  el.appendChild(x);
  const arm = () => { clearTimeout(timer); if (ttl) timer = setTimeout(() => { if (el.matches(':hover, :focus-within')) arm(); else close(); }, ttl); };
  arm();
  stack.appendChild(el);
  while (stack.children.length > (innerHeight < 620 ? 2 : 3)) stack.firstElementChild._gone();
  return { el, close, text: (t) => { $('.bnr-t', el).innerHTML = t; } };
}
