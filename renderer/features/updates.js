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
  if (t) t.textContent = updateText(u);
  if (b) { b.textContent = u && u.status === 'ready' ? 'Restart & update' : 'Check now'; b.disabled = !!u && (u.status === 'checking' || u.status === 'downloading'); b.classList.toggle('primary', !!u && u.status === 'ready'); }
}
orbyt.on('update', (u) => {
  renderUpdateRow(u);
  if (u.status === 'ready' && !$('#upd-banner')) {
    const el = h(`<div id="upd-banner"><span class="dot"></span><span>Orbyt ${esc(u.version)} is ready</span><button class="btn small primary">Restart</button><button class="x" title="Later">✕</button></div>`);
    $('button.primary', el).onclick = () => orbyt.installUpdate();
    $('.x', el).onclick = () => el.remove();
    document.body.appendChild(el);
  }
});
