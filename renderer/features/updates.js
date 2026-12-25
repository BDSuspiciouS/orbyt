'use strict';
// ---------- updates ----------
function updateText(u) {
  switch (u && u.status) {
    case 'checking': return 'Checking for updates…';
    case 'downloading': return `Downloading v${u.version || ''}… ${u.percent || 0}%`;
    case 'ready': return `Version ${u.version} is ready. Restart to update.`;
    case 'latest': return 'You have the latest version.';
    case 'dev': return 'Updates only work in the installed app.';
    case 'error': return 'Could not check for updates right now.';
    default: return 'Orbyt checks for new versions automatically.';
  }
}
function renderUpdateRow(u) {
  S.update = u;
  const t = $('#s-upd'), b = $('#s-upd-btn');
  if (t) {
    t.textContent = updateText(u);
    if (u && u.status === 'downloading') t.append(h(`<i class="upd-bar"><i style="width:${Math.max(2, Math.min(100, +u.percent || 0))}%"></i></i>`));
  }
  if (b) { b.textContent = u && u.status === 'ready' ? 'Restart & update' : 'Check now'; b.disabled = !!u && (u.status === 'checking' || u.status === 'downloading'); b.classList.toggle('primary', !!u && u.status === 'ready'); }
}
async function restartToUpdate() {
  if (S.recs.active.length && !(await askConfirm('Stop recording and update?', 'Orbyt is recording right now. Restarting ends the recording; what is recorded so far is kept.', { ok: 'Restart now', cancel: 'Later' }))) return;
  orbyt.installUpdate().catch((e) => toast(e.message, true));
}
let updateTold = '';
orbyt.on('update', (u) => {
  renderUpdateRow(u);
  if (u.status !== 'ready' || updateTold === u.version) return;
  updateTold = u.version; // once per version; Settings keeps the button
  showBanner({ id: 'update', icon: I.sparkle, tone: 'ok', html: `<b>Orbyt ${esc(u.version)} is ready.</b> <span>Restarting takes a few seconds.</span>`,
    actions: [{ label: 'Restart now', primary: true, run: restartToUpdate }] });
});
