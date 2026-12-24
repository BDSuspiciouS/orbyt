'use strict';
// ---------- backup ----------
async function backupNow() {
  const card = openModal(`<div class="pin-card ask"><h2>Make a backup</h2>
    <p>Saves your favourites, lists, watch progress, reminders, hidden categories and settings for every account in one file. Keep it somewhere safe, or use it to move Orbyt to another PC.</p>
    <label class="chk"><input type="checkbox" id="b-logins"><span><b>Include my logins</b><br>Then the file also holds your account passwords, so you don't need to log in again. Don't share it.</span></label>
    <div class="row"><button class="btn" data-x>Cancel</button><button class="btn primary" data-ok>Save backup…</button></div></div>`);
  card.classList.add('small');
  const done = () => { card.classList.remove('small'); closeModal(); };
  $('[data-x]', card).onclick = done;
  $('[data-ok]', card).onclick = async () => {
    try {
      const r = await orbyt.backupExport({ logins: $('#b-logins', card).checked });
      done();
      if (r) toast(`Backup saved: ${r.file.split(/[\\/]/).pop()}`);
    } catch (e) { toast(e.message, true); }
  };
}
async function restoreBackup() {
  let info;
  try { info = await orbyt.backupRead(); } catch (e) { return toast(e.message, true); }
  if (!info) return;
  const created = info.created ? new Date(info.created).toLocaleString(ORBYT_LOCALE, { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'an unknown date';
  const card = openModal(`<div class="pin-card ask"><h2>Restore this backup?</h2>
    <p>Made on ${esc(created)} with Orbyt ${esc(info.version || '')}. Favourites, lists, progress and settings in it replace the ones here${info.logins ? ', and accounts that are missing here are added' : ''}.</p>
    <div class="b-accs">${info.accounts.map((a) => `<div><b>${esc(a.name)}</b><span>${a.has ? 'Already here, data is restored' : a.login ? 'Will be added' : 'Not here, log in to this account first'}</span></div>`).join('')}</div>
    <div class="row"><button class="btn" data-x>Cancel</button><button class="btn primary" data-ok>Restore</button></div></div>`);
  card.classList.add('small');
  const done = () => { card.classList.remove('small'); closeModal(); };
  $('[data-x]', card).onclick = done;
  $('[data-ok]', card).onclick = async () => {
    try {
      const r = await orbyt.backupApply();
      done();
      toast(`Restored.${r.added ? ` ${r.added} account${r.added > 1 ? 's' : ''} added.` : ''}`);
      S.view = 'home'; S.startedOnce = true;
      setTimeout(boot, 600);
    } catch (e) { toast(e.message, true); }
  };
}

