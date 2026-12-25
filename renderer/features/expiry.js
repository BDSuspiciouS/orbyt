'use strict';
// ---------- the subscription is about to end ----------
let expiryBanner = null;
function checkExpiry() {
  const a = S.account || {};
  if (expiryBanner) { expiryBanner.close(); expiryBanner = null; }
  if (!a.expires) return;
  const day = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const days = a.expires < Date.now() ? -1 : Math.round((day(a.expires) - day(Date.now())) / 864e5);
  if (days > 7) return;
  // What Orbyt remembers about this banner is kept under a mark of the account, never under its login name.
  for (const k of Object.keys(localStorage)) if (/^orbyt-exp-.*@/.test(k)) localStorage.removeItem(k);
  const mark = (s) => { let n = 2166136261; for (let i = 0; i < s.length; i++) n = Math.imul(n ^ s.charCodeAt(i), 16777619); return (n >>> 0).toString(36); };
  const who = mark(`${a.username || ''}@${a.name || ''}`);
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
