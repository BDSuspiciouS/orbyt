'use strict';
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

