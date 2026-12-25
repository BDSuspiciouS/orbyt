'use strict';
// ---------- backup ----------
const plural = (n, one, many) => `${n.toLocaleString(ORBYT_LOCALE)} ${n === 1 ? one : many}`;
async function backupNow() {
  const accounts = await orbyt.accounts().catch(() => []);
  const u = S.user || {}, n = (o) => (o ? ['live', 'vod', 'series'].reduce((a, k) => a + ((o[k] || []).length), 0) : 0);
  const favs = n(u.favorites), lists = (u.lists || []).length, seen = Object.keys(u.progress || {}).length, cats = n(u.hidden) + n(u.locked);
  const items = [
    [I.heart, 'My list', favs ? plural(favs, 'favourite', 'favourites') : 'Your favourites'],
    [I.list, 'Your channel lists', lists ? plural(lists, 'list', 'lists') : 'None yet'],
    [I.clock, 'Where you left off', seen ? plural(seen, 'title', 'titles') : 'Films and episodes'],
    [I.bell, 'Reminders', S.reminders.length ? plural(S.reminders.length, 'reminder', 'reminders') : 'None right now'],
    [I.sliders, 'Categories', cats ? `${cats} hidden or locked` : 'Pinned, hidden and locked'],
    [I.settings, 'Settings', S.par.hasPin ? 'Also your PIN' : 'How Orbyt looks and works'],
  ];
  let logins = false;
  const card = dlgOpen({ icon: DLG_I.save, title: 'Make a backup', cls: 'bk',
    sub: accounts.length > 1 ? `One file with everything below, for all ${accounts.length} accounts. Keep it safe, or use it to move Orbyt to another PC.` : 'One file with everything below. Keep it safe, or use it to move Orbyt to another PC.',
    body: `<div class="bk-in">${items.map(([ic, t, s]) => `<div>${ic}<b>${t}</b><span>${s}</span></div>`).join('')}</div>
      <button class="dlg-opt" role="switch" aria-checked="false" data-logins><span class="dlg-ic">${DLG_I.key}</span><span class="t"><b>Include my logins</b><small>Then you don't have to sign in again. The file holds your passwords, so don't share it.</small></span><i class="toggle"></i></button>
      <p class="dlg-fine">Recordings are not in it: they are ordinary files in your recordings folder.</p>`,
    foot: '<button class="btn" data-x>Cancel</button><button class="btn primary" data-ok>Save backup…</button>' });
  const opt = $('[data-logins]', card), ok = $('[data-ok]', card);
  opt.onclick = () => { logins = !logins; opt.setAttribute('aria-checked', logins); opt.classList.toggle('on', logins); $('.toggle', opt).classList.toggle('on', logins); };
  $('[data-x]', card).onclick = closeModal;
  ok.onclick = async () => {
    ok.disabled = true;
    try {
      const r = await orbyt.backupExport({ logins });
      if (r) { if (card.isConnected) closeModal(); toast(`Backup saved: ${r.file.split(/[\\/]/).pop()}`); }
    } catch (e) { toast(e.message, true); }
    ok.disabled = false; // the file window was closed: the question is still here
    if (card.isConnected) ok.focus({ preventScroll: true });
  };
}
async function restoreBackup() {
  // A backup brings its own settings, PIN included. So who has no PIN cannot get past it with an old file.
  if (S.par.hasPin && Date.now() - pinAt > 60000 && !(await pinPrompt('Restore a backup', 'A backup can change your PIN and what is locked. Enter your PIN to go on.'))) return;
  let info;
  try { info = await orbyt.backupRead(); } catch (e) { return toast(e.message, true); }
  if (info) askRestore(info);
}
function askRestore(info) {
  const made = info.created && !isNaN(new Date(info.created)) ? new Date(info.created).toLocaleString(ORBYT_LOCALE, { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
  const what = (a) => (a.has ? ['ok', a.profile ? 'Replaced by the backup' : 'Nothing in the backup, stays as it is'] : a.login ? ['add', 'Added to Orbyt'] : ['no', 'Skipped: sign in to it first']);
  const accounts = info.accounts || [];
  const card = dlgOpen({ icon: I.restart, title: 'Restore this backup?', cls: 'bk',
    sub: `<span>${made ? `Made on ${esc(made)}` : 'It does not say when it was made'}</span>${info.version ? ` <span translate="no">· Orbyt ${esc(info.version)}</span>` : ''}`,
    body: `<div class="bk-two"><div class="bk-box warn"><b>This is replaced</b><ul><li>Favourites and your own lists</li><li>Where you left off</li><li>Reminders</li><li>Pinned, hidden and locked categories</li><li>Settings, and the PIN</li></ul></div>
        <div class="bk-box"><b>This stays</b><ul><li>Accounts you already have</li><li>Recordings</li><li>The link to your phone</li></ul></div></div>
      ${accounts.length ? `<h3>${accounts.length === 1 ? 'Account in this backup' : 'Accounts in this backup'}</h3><div class="bk-acc">${accounts.map((a) => { const [c, t] = what(a); return `<div class="${c}"><i></i><b translate="no" title="${esc(a.name)}">${esc(a.name)}</b><span>${t}</span></div>`; }).join('')}</div>` : ''}`,
    foot: '<button class="btn ghost" data-first>Back up what is here first</button><span class="grow"></span><button class="btn" data-x>Cancel</button><button class="btn primary" data-ok>Restore</button>' });
  const ok = $('[data-ok]', card), first = $('[data-first]', card);
  $('[data-x]', card).onclick = closeModal;
  $('[data-x]', card).focus({ preventScroll: true }); // it replaces things: Enter alone does not say yes
  first.onclick = async () => {
    first.disabled = true;
    try { const r = await orbyt.backupExport({ logins: false }); if (r) { first.innerHTML = `${I.check}<span>Backup saved</span>`; ok.focus(); return; } } catch (e) { toast(e.message, true); }
    first.disabled = false;
    if (card.isConnected) first.focus({ preventScroll: true });
  };
  ok.onclick = async () => {
    ok.disabled = true;
    try {
      const r = await orbyt.backupApply();
      if (card.isConnected) closeModal();
      toast(`Restored.${r.added ? ` ${r.added} account${r.added > 1 ? 's' : ''} added.` : ''}`);
      S.view = 'home'; S.startedOnce = true;
      setTimeout(boot, 600);
    } catch (e) { toast(e.message, true); ok.disabled = false; if (card.isConnected) ok.focus({ preventScroll: true }); }
  };
}
