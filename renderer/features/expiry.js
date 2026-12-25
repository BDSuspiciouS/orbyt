'use strict';
// ---------- banners: calm news at the bottom of the screen ----------
// showBanner({ id, icon, tone, html, actions: [{ label, primary, run }], ttl, onDismiss }) returns { el, close, text(html) }.
// One line, an icon, at most two actions and a way to dismiss it. A banner with the same id replaces the old one.
// ttl: leaves by itself after so many milliseconds (not while you point at it or it has the focus).
function showBanner({ id = '', icon = I.info, tone = '', html = '', actions = [], ttl = 0, onDismiss } = {}) {
  let stack = $('#banners');
  if (!stack) { stack = h('<div id="banners" role="status" aria-live="polite"></div>'); document.body.appendChild(stack); }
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

// ---------- the subscription is about to end ----------
let expiryBanner = null;
function checkExpiry() {
  const a = S.account || {};
  if (expiryBanner) { expiryBanner.close(); expiryBanner = null; }
  if (!a.expires) return;
  const day = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const days = a.expires < Date.now() ? -1 : Math.round((day(a.expires) - day(Date.now())) / 864e5);
  if (days > 7) return;
  const who = `${a.username || ''}@${a.name || ''}`;
  const today = `orbyt-exp-${who}-${new Date().toDateString()}`, never = `orbyt-exp-off-${who}-${day(a.expires)}-${days < 0 ? 'ended' : 'soon'}`;
  if (localStorage.getItem(today) || localStorage.getItem(never)) return;
  const when = new Date(a.expires).toLocaleDateString(ORBYT_LOCALE, { weekday: 'long', day: 'numeric', month: 'long' });
  const html = days < 0 ? '<b>Your subscription has ended.</b> <span>Channels stop working until you renew it with your provider.</span>'
    : days === 0 ? '<b>Your subscription ends today.</b> <span>Renew it with your provider to keep watching.</span>'
      : days === 1 ? '<b>Your subscription ends tomorrow.</b> <span>Renew it with your provider to keep watching.</span>'
        : `<b>Your subscription ends in ${days} days,</b> <span>on ${esc(when)}. Renew it with your provider.</span>`;
  expiryBanner = showBanner({ id: 'expiry', icon: days < 0 ? DLG_I.warn : I.calendar, tone: days < 0 ? 'bad' : 'warn', html,
    actions: [{ label: "Don't show again", run: () => localStorage.setItem(never, '1') }],
    onDismiss: () => localStorage.setItem(today, '1') });
}
