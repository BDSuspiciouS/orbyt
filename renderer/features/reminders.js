'use strict';
// ---------- reminders ----------
const hasReminder = (chId, start) => S.reminders.some((r) => r.channelId === chId && r.start === start);
async function toggleReminder(c, p) {
  if (!p) return;
  const was = hasReminder(c.id, p.start);
  S.reminders = await orbyt.toggleReminder({ channelId: c.id, channelName: c.name, title: p.title, start: p.start, end: p.end });
  toast(was ? 'Reminder removed.' : `Orbyt will remind you a minute before ${p.title} starts.`);
  if (S.view === 'guide') {
    markReminders();
    const el = $(`.g-row[data-id="${CSS.escape(String(c.id))}"] .g-prog[data-s="${p.start}"]`); if (el) el.classList.toggle('rem', !was);
  }
}
function markReminders() { const b = $('[data-g="rem"] span'); if (b) b.textContent = `Reminders${S.reminders.length ? ' · ' + S.reminders.length : ''}`; }
// A reminder for something in a locked or hidden category keeps quiet about what it is.
const remSecret = (r) => !S.byId.live.get(r.channelId) && (S.raw.live || []).some((c) => c.id === r.channelId);
const remDay = (t) => {
  const d = (x) => new Date(x).setHours(0, 0, 0, 0), n = Math.round((d(t) - d(Date.now())) / 864e5);
  return n <= 0 ? 'Today' : n === 1 ? 'Tomorrow' : new Date(t).toLocaleDateString(ORBYT_LOCALE, { weekday: 'long', day: 'numeric', month: 'long' });
};
const remIn = (r) => {
  const m = Math.ceil((r.start - Date.now()) / 60000);
  return m <= 0 ? 'On now' : m < 60 ? `in ${m} min` : m < 24 * 60 ? `in ${Math.floor(m / 60)} h${m % 60 && m < 180 ? ` ${m % 60} min` : ''}` : '';
};
function openReminders() {
  const card = dlgOpen({ icon: I.bell, title: 'Reminders', sub: 'Orbyt tells you a minute before these start, also while it is in the background.', cls: 'rem-dlg', body: '<div class="rem-list"></div>', onClose: () => clearInterval(timer) });
  const box = $('.rem-list', card);
  const draw = () => {
    const list = S.reminders.filter((r) => r.end > Date.now()), open = list.filter((r) => !remSecret(r)), secret = list.length - open.length;
    if (!list.length) {
      box.innerHTML = `<div class="dlg-empty"><span class="dlg-ic big">${I.bell}</span><b>No reminders yet</b><p>Pick a programme that still has to start in the TV guide and choose Remind me.</p><button class="btn primary" data-guide>Open the TV guide</button></div>`;
      return;
    }
    let day = '', html = '';
    for (const r of open) {
      const d = remDay(r.start), c = S.byId.live.get(r.channelId), now = r.start <= Date.now();
      if (d !== day) { html += `<h3>${esc(d)}</h3>`; day = d; }
      html += `<div class="rem ${now ? 'now' : ''}" data-id="${esc(r.id)}"><span class="rem-at"><b>${clock(r.start)}</b><small>${esc(remIn(r))}</small></span>
        <span class="t-logo">${logoHtml(c && c.logo, r.channelName)}</span>
        <div class="rem-w"><b translate="no" title="${esc(r.title)}">${esc(r.title)}</b><span${c ? ' translate="no"' : ''}>${c ? esc(c.name) : 'This channel is no longer in your list'}</span></div>
        ${now && c ? `<button class="btn small" data-watch>${I.play}<span>Watch</span></button>` : ''}<button class="btn small icon ghost" data-del title="Remove this reminder" aria-label="Remove this reminder">${I.trash}</button></div>`;
    }
    if (secret) html += `<div class="dlg-note">${I.lock}<span>${!open.length ? "Your reminders are for locked or hidden channels." : secret === 1 ? "One more reminder is for a locked or hidden channel." : `${secret} more reminders are for locked or hidden channels.`}</span></div>`;
    box.innerHTML = html;
  };
  // The times count down while you look; the button you are on keeps the focus.
  const timer = setInterval(() => {
    const at = box.contains(document.activeElement) ? document.activeElement : null, row = at && at.closest('.rem'), del = at && at.matches('[data-del]');
    draw();
    if (!at) return;
    const same = row && $$('.rem', box).find((x) => x.dataset.id === row.dataset.id);
    const next = (same && $(del ? '[data-del]' : '[data-watch]', same)) || $('[data-del], [data-guide]', box) || $('.m-close', card);
    next.focus({ preventScroll: true });
  }, 30000);
  box.onclick = async (e) => {
    if (e.target.closest('[data-guide]')) { closeModal(); go('guide'); return; }
    const row = e.target.closest('.rem'); if (!row) return;
    const r = S.reminders.find((x) => x.id === row.dataset.id); if (!r) return;
    if (e.target.closest('[data-watch]')) { closeModal(); reminderPlay(r); return; }
    if (!e.target.closest('[data-del]')) return;
    const i = $$('.rem', box).indexOf(row);
    S.reminders = await orbyt.toggleReminder(r);
    markReminders();
    const g = S.view === 'guide' && $(`.g-row[data-id="${CSS.escape(String(r.channelId))}"] .g-prog[data-s="${r.start}"]`); if (g) g.classList.remove('rem');
    if (!card.isConnected) return;
    draw();
    const rest = $$('[data-del]', box), next = rest[Math.min(i, rest.length - 1)] || $('[data-guide]', box) || $('.m-close', card);
    next.focus();
  };
  draw();
  const b = $('[data-guide], [data-del]', box); if (b) b.focus({ preventScroll: true });
}
async function reminderPlay(r) {
  if (remSecret(r) && !(await unlock())) return;
  const c = S.byId.live.get(r.channelId);
  if (!c) return toast(`${r.channelName} is not in your current list.`, true);
  playOne(c);
}
// The moment itself. In the app it is a banner; over a film that fills the window the same question appears on the picture.
function remindNow(r) {
  S.reminders = S.reminders.filter((x) => x.end > Date.now());
  const secret = remSecret(r);
  const text = () => {
    const at = r.start - Date.now(), when = at > 5000 ? 'Starts in a minute:' : at > -90000 ? 'Starts now:' : 'Has started:';
    return `<span>${when}</span> ` + (secret ? '<b>a programme on a locked channel</b>' : `<b translate="no">${esc(r.title)}</b> <span>on</span> <b translate="no">${esc(r.channelName)}</b>`);
  };
  let said = text();
  const bn = showBanner({ id: 'reminder:' + r.id, icon: I.bell, tone: 'warn', html: said, actions: [{ label: 'Watch', primary: true, run: () => { done(); reminderPlay(r); } }], onDismiss: () => done() });
  const tick = setInterval(() => { if (!bn.el.isConnected || Date.now() > Math.min(r.end, r.start + 10 * 60000)) { done(); bn.close(); } else if (text() !== said) bn.text(said = text()); }, 15000);
  const done = () => clearInterval(tick);
  if (Stage.shape === 'full') orbyt.x('dialogs.remind', { id: r.id, start: r.start, end: r.end, title: secret ? '' : r.title, channel: secret ? '' : r.channelName }).catch(() => {});
}
orbyt.on('reminder', remindNow);
const remGone = (id) => { const b = $$('#banners .bnr').find((x) => x.dataset.banner === 'reminder:' + id); if (b) b._gone(); };
orbyt.on('reminder:open', (r) => { remGone(r.id); reminderPlay(r); });
// Watch or Dismiss was chosen on the picture.
orbyt.on('x:dialogs.reminded', ({ id, watch }) => { remGone(id); const r = S.reminders.find((x) => x.id === id); if (watch && r) reminderPlay(r); });
