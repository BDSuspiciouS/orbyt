'use strict';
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

