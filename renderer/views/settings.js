'use strict';
// ---------- SETTINGS ----------
function Settings() {
  const root = h('<div class="view scroll"><div class="page-head"><h2>Settings</h2></div><div class="settings"></div></div>');
  const wrap = $('.settings', root);
  (async () => {
    const { settings: s, mpvFound } = await orbyt.getSettings();
    const a = S.account || {};
    const exp = a.expires ? new Date(a.expires) : null;
    const days = exp ? Math.ceil((exp - Date.now()) / 864e5) : null;
    const expCls = days == null ? '' : days < 0 ? 'bad-text' : days < 14 ? 'warn-text' : 'ok-text';
    wrap.innerHTML = `
      <div class="set-card"><h3>Account</h3>
        <div class="acc-grid">
          <div><span>Status</span><b class="${String(a.status).toLowerCase() === 'active' ? 'ok-text' : 'warn-text'}">${a.status === 'Active' ? 'Active' : esc(a.status || 'Unknown')}${a.trial ? ' (trial)' : ''}</b></div>
          <div><span>Expires</span><b class="${expCls}">${exp ? exp.toLocaleDateString(ORBYT_LOCALE, { day: 'numeric', month: 'short', year: 'numeric' }) : 'Unlimited'}</b></div>
          <div><span>Connections</span><b>${a.activeConnections ?? 0} / ${a.maxConnections || '∞'}</b></div>
          <div><span>User</span><b>${esc(a.username || '')}</b></div>
        </div>
        <div class="set-row"><div class="lbl"><b>${esc(a.name || 'Server')}</b><span>${esc(a.server || '')}</span></div><button class="btn small" id="s-accounts">Accounts</button><button class="btn small" id="s-refresh">Refresh lists</button><button class="btn small" id="s-logout">Remove</button></div>
        <div class="set-row"><div class="lbl"><b>Your own TV guide</b><span id="s-guide-st">Missing or wrong programmes? Paste an XMLTV link (or a .xml / .xml.gz file). Orbyt matches channels by guide id and by name, and keeps your provider's guide for channels it doesn't find.</span></div>
          <input class="input key" id="s-guide" placeholder="https://…/guide.xml.gz" spellcheck="false"><button class="btn small" id="s-guide-save">Use</button></div>
      </div>
      <div class="set-card"><h3>Language</h3>
        <div class="set-row"><div class="lbl"><b>Language / Taal</b><span>The language of Orbyt itself. Channel names and programmes stay as your provider sends them.</span></div>
          <div class="seg" id="s-lang" translate="no">${[['en', 'English'], ['nl', 'Nederlands']].map(([v, t]) => `<button data-v="${v}" class="${(S.settings.lang || 'en') === v ? 'active' : ''}">${t}</button>`).join('')}</div></div>
      </div>
      <div class="set-card"><h3>Lists</h3>
        <div class="set-row"><div class="lbl"><b>Categories</b><span>Choose which countries and categories you see, and pin favourites to the top.</span></div><button class="btn small primary" id="s-cats">Choose categories</button></div>
        <div class="set-row"><div class="lbl"><b>Tidy channel names</b><span>Shows “NPO 1” instead of “NL▌ NPO 1 HD 8K ◉ rec”, with the quality as a small label.</span></div><button class="toggle ${S.settings.cleanNames !== false ? 'on' : ''}" data-ui="cleanNames"></button></div>
        <div class="set-row"><div class="lbl"><b>Combine duplicate channels</b><span>One entry for the same channel in SD, HD, FHD and 4K. Pick the quality on the channel page; if a stream stops, Orbyt switches to another one.</span></div><button class="toggle ${S.settings.mergeDupes !== false ? 'on' : ''}" data-ui="mergeDupes"></button></div>
        <div class="set-row"><div class="lbl"><b>Refresh lists automatically</b><span>New channels, movies and series show up by themselves while Orbyt stays open. It waits until you're not using the app.</span></div>
          <div class="seg" id="s-auto">${[[0, 'Off'], [6, '6 h'], [12, '12 h'], [24, 'Daily']].map(([v, t]) => `<button data-v="${v}" class="${(+S.settings.autoRefresh || 0) === v ? 'active' : ''}">${t}</button>`).join('')}</div></div>
        <div class="set-row"><div class="lbl"><b>Start on the last channel</b><span>Orbyt opens straight on the channel you watched last, like a TV.</span></div><button class="toggle ${S.settings.startLast ? 'on' : ''}" data-ui="startLast"></button></div>
        <div class="set-row"><div class="lbl"><b>Reminders</b><span>${S.reminders.length ? S.reminders.length + ' programme' + (S.reminders.length > 1 ? 's' : '') + ' coming up.' : 'Set them from the TV guide or a channel page.'}</span></div><button class="btn small" id="s-rem">Show reminders</button></div>
      </div>
      <div class="set-card"><h3>Parental controls</h3>
        <div class="set-row"><div class="lbl"><b>PIN</b><span>${S.par.hasPin ? 'A PIN protects locked categories.' : 'Set a 4 to 8 digit PIN to lock categories.'}</span></div>
          <button class="btn small ${S.par.hasPin ? '' : 'primary'}" id="s-pin">${S.par.hasPin ? 'Change PIN' : 'Set PIN'}</button>${S.par.hasPin ? '<button class="btn small ghost" id="s-pin-off">Remove PIN</button>' : ''}</div>
        ${tg('lockAdult', 'Lock adult categories', 'Categories named Adult, XXX or 18+ need the PIN. Works once a PIN is set.', S.par.lockAdult)}
        <div class="set-row"><div class="lbl"><b>Lock or hide a category</b><span>Right-click any category in Live TV, Movies or Series.</span></div>${S.unlocked ? '<button class="btn small" id="s-relock">Lock again now</button>' : ''}</div>
        <div id="s-hidden"></div>
      </div>
      <div class="set-card"><h3>TV, phone and backup</h3>
        <div class="set-row"><div class="lbl"><b>TV mode</b><span>Big text, full screen, and you move through everything with the arrow keys, a remote or a gamepad. Handy for a PC under the TV. <kbd>F10</kbd> switches it on and off.</span></div><button class="btn small primary" id="s-tv">${S.settings.tvMode ? 'Leave TV mode' : 'Start TV mode'}</button></div>
        <div class="set-row"><div class="lbl"><b>Start with Windows</b><span>Orbyt starts quietly in the tray when you turn on your PC, so planned recordings always happen.</span></div><button class="toggle ${s.autoStart ? 'on' : ''}" id="s-auto-start"></button></div>
        <div class="set-row"><div class="lbl"><b>Keep running in the tray</b><span>Closing the window hides Orbyt next to the clock instead of quitting. Right-click the icon to quit.</span></div><button class="toggle ${s.keepInTray || s.autoStart ? 'on' : ''}" id="s-tray"></button></div>
        <div class="set-row"><div class="lbl"><b>Phone remote</b><span>Use your phone as a remote control, over your own Wi-Fi. Nothing goes through the internet.</span></div><button class="toggle ${s.remote ? 'on' : ''}" id="s-remote"></button></div>
        <div id="s-remote-box"></div>
        <div class="set-row"><div class="lbl"><b>Backup</b><span>Your favourites, lists, progress and settings in one file. Restore it after a reinstall or on another PC.</span></div><button class="btn small" id="s-backup">Make a backup</button><button class="btn small ghost" id="s-restore">Restore</button></div>
      </div>
      <div class="set-card"><h3>Online extras</h3>
        <p class="set-note">Optional. With a free key of your own, Orbyt can fill in missing movie details and find subtitles. The keys stay on this PC and are only sent to these services.</p>
        <div class="set-row"><div class="lbl"><b>Movie and series details</b><span>Posters, plot, cast and rating from TMDB when your provider has none. Get a free key at themoviedb.org → Settings → API.</span></div><input class="input key" id="s-tmdb" value="${esc(s.tmdbKey || '')}" placeholder="TMDB API key" spellcheck="false" type="password"></div>
        <div class="set-row"><div class="lbl"><b>Subtitles</b><span>Search OpenSubtitles from the player (<kbd>A</kbd> → Search online). Get a free key at opensubtitles.com → API consumers.</span></div><input class="input key" id="s-os" value="${esc(s.osKey || '')}" placeholder="OpenSubtitles API key" spellcheck="false" type="password"></div>
      </div>
      <div class="set-card"><h3>Playback</h3>
        ${mpvFound ? '' : '<div class="set-row"><div class="lbl"><b class="bad-text">mpv not found</b><span>Install mpv or enter the path to mpv.exe below.</span></div></div>'}
        ${tg('hwdec', 'Hardware decoding', 'Let your graphics card decode video (HEVC, 4K, HDR). Efficient and smooth.', s.hwdec)}
        ${tg('smooth', 'Smooth motion', 'Syncs video with your display: no judder on pans and sports.', s.smooth)}
        ${tg('deinterlace', 'Automatic deinterlacing', 'Keeps 1080i/576i channels sharp, without combing artifacts.', s.deinterlace)}
        ${tg('fullscreen', 'Start in fullscreen', 'The player opens fullscreen right away.', s.fullscreen)}
        ${seg('quality', 'Picture quality', 'High uses better scaling; Normal is for older PCs.', s.quality, [['high', 'High'], ['normal', 'Normal']])}
        ${seg('liveFormat', 'Live format', 'MPEG-TS is usually the most stable. Choose HLS if channels stutter.', s.liveFormat, [['ts', 'MPEG-TS'], ['m3u8', 'HLS']])}
        ${seg('bufferMB', 'Buffer', 'A larger buffer copes better with an unstable connection.', String(s.bufferMB), [['256', '256 MB'], ['512', '512 MB'], ['1024', '1 GB']])}
        ${txt('audioLang', 'Audio language', 'Preferred languages, in order (e.g. eng,en).', s.audioLang)}
        ${txt('subLang', 'Subtitle language', 'Leave empty to keep subtitles off.', s.subLang)}
        ${txt('userAgent', 'User agent', 'Only fill this in if your provider asks for it.', s.userAgent)}
        ${txt('mpvPath', 'Path to mpv.exe', 'Leave empty to detect automatically.', s.mpvPath)}
      </div>
      <div class="set-card"><h3>Player shortcuts</h3>
        <div class="keys">
          <kbd>Space</kbd><span>Play / pause</span><kbd>F</kbd><span>Fullscreen (or double-click)</span>
          <kbd>↑ / ↓</kbd><span>Previous / next channel (live) · volume (movies)</span>
          <kbd>← / →</kbd><span>Back / forward 10 sec (Shift: 1 min)</span>
          <kbd>PgUp / PgDn</kbd><span>Previous / next channel or episode</span>
          <kbd>L</kbd><span>Channel or episode list</span><kbd>A</kbd><span>Audio &amp; subtitles</span>
          <kbd>M</kbd><span>Mute</span><kbd>Esc</kbd><span>Back / exit player</span>
          <kbd>0–9</kbd><span>Type a channel number</span><kbd>R</kbd><span>Back to the previous channel</span>
          <kbd>P</kbd><span>Picture, speed, sync and sleep timer</span><kbd>I</kbd><span>Stream info</span>
          <kbd>S</kbd><span>Screenshot (saved to Pictures\\Orbyt)</span><kbd>[ / ]</kbd><span>Slower / faster (movies)</span>
        </div>
        <div class="keys" style="padding-top:0"><kbd>Ctrl+K</kbd><span>Search the app</span><kbd>Ctrl+R</kbd><span>Record</span><kbd>N</kbd><span>Mini player</span><kbd>V</kbd><span>Multiview</span><kbd>F10</kbd><span>TV mode</span></div>
        <div class="keys" style="padding-top:0"><kbd>Gamepad</kbd><span>D-pad or stick to move, A to choose, B to go back, X pause, Y menu, LB / RB channel, Start for TV mode</span></div>
      </div>
      <div class="set-card about-card"><h3>About Orbyt</h3>
        <div class="about-head"><span class="about-logo"></span><div><b>Orbyt <span id="s-ver"></span></b><span>Free and open source. Made with care, kept alive by people like you.</span></div></div>
        <div class="set-row"><div class="lbl"><b>Updates</b><span id="s-upd">Orbyt checks for new versions automatically.</span></div><button class="btn small" id="s-upd-btn">Check now</button></div>
        <div class="about-actions">
          <button class="btn sponsor" id="s-sponsor"><svg viewBox="0 0 24 24" width="16" height="16"><path fill="currentColor" d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 4.5 6.7 4.5c2.1 0 3.6 1.2 4.3 2.4h2c.7-1.2 2.2-2.4 4.3-2.4 3.7 0 5.8 3.9 4.3 7.3C19.5 16.4 12 21 12 21z"/></svg>Sponsor Orbyt</button>
          <button class="btn small ghost" id="s-repo">GitHub</button>
          <button class="btn small ghost" id="s-issue">Report a problem</button>
        </div>
      </div>`;
    const save = async (patch) => { await orbyt.setSettings(patch); toast('Saved. Applies from the next playback.'); };
    $$('.toggle[data-k]', wrap).forEach((t) => { t.onclick = async () => {
      if (t.dataset.k === 'lockAdult' && S.par.hasPin && t.classList.contains('on') && !(await pinPrompt('Parental controls', 'Enter your PIN to change this.'))) return;
      t.classList.toggle('on'); await save({ [t.dataset.k]: t.classList.contains('on') });
      if (t.dataset.k === 'lockAdult') { S.par.lockAdult = t.classList.contains('on'); applyFilters(); }
    }; });
    $$('.seg[data-k]', wrap).forEach((g) => g.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      $$('button', g).forEach((x) => x.classList.toggle('active', x === b));
      save({ [g.dataset.k]: g.dataset.k === 'bufferMB' ? +b.dataset.v : b.dataset.v });
    }));
    $$('input[data-k]', wrap).forEach((i) => { i.onchange = () => save({ [i.dataset.k]: i.value.trim() }); });
    $('#s-refresh', wrap).onclick = () => loadAll(true);
    $('#s-accounts', wrap).onclick = openAccounts;
    $('#s-cats', wrap).onclick = () => openCatManager('live');
    $('#s-rem', wrap).onclick = openReminders;
    $('#s-auto', wrap).onclick = async (e) => {
      const b = e.target.closest('button'); if (!b) return;
      $$('button', e.currentTarget).forEach((x) => x.classList.toggle('active', x === b));
      S.settings = await orbyt.setUiSettings({ autoRefresh: +b.dataset.v }); toast('Saved.');
    };
    $('#s-tv', wrap).onclick = () => setTvMode(!S.settings.tvMode);
    $('#s-remote', wrap).onclick = async (e) => {
      const t = e.currentTarget, on = !t.classList.contains('on');
      try { await orbyt.setRemote(on); t.classList.toggle('on', on); } catch (err) { toast(err.message, true); }
      drawRemote($('#s-remote-box', wrap));
    };
    drawRemote($('#s-remote-box', wrap));
    $('#s-backup', wrap).onclick = backupNow;
    $('#s-lang', wrap).onclick = async (e) => {
      const b = e.target.closest('button'); if (!b || b.classList.contains('active')) return;
      localStorage.setItem('orbyt-lang', b.dataset.v);
      await orbyt.setLang(b.dataset.v);
    };
    for (const [id, k] of [['#s-auto-start', 'autoStart'], ['#s-tray', 'keepInTray']]) $(id, wrap).onclick = async (e) => {
      const t = e.currentTarget, on = !t.classList.contains('on');
      const r = await orbyt.setStartup({ [k]: on }); t.classList.toggle('on', on);
      S.settings[k] = on;
      if (k === 'autoStart' && on) $('#s-tray', wrap).classList.add('on');
      toast(k === 'autoStart' ? (on ? (r.packaged ? 'Orbyt now starts with Windows, in the tray.' : 'Saved. (Starting with Windows only works in the installed app.)') : 'Orbyt no longer starts with Windows.') : on ? 'Closing the window now keeps Orbyt in the tray.' : 'Closing the window quits Orbyt again.');
    };
    orbyt.guideStatus().then((g) => {
      if (!$('#s-guide', wrap)) return;
      $('#s-guide', wrap).value = g.url || '';
      if (g.on) $('#s-guide-st', wrap).textContent = g.loading ? 'Your own guide is loading…' : `Your own guide covers ${g.matched} of ${g.total} channels. The rest use your provider's guide.`;
    }).catch(() => {});
    $('#s-guide-save', wrap).onclick = async (e) => {
      const b = e.currentTarget, url = $('#s-guide', wrap).value.trim();
      b.disabled = true; $('#s-guide-st', wrap).textContent = url ? 'Loading your guide and matching channels… this can take a minute for a big guide.' : 'Back to your provider\'s guide.';
      try {
        const r = await orbyt.setGuide(url);
        epgCache.clear(); guideCache.clear();
        $('#s-guide-st', wrap).textContent = !r.on ? 'Using your provider\'s guide.' : r.error ? `That guide didn't load: ${r.error}` : `Your own guide covers ${r.matched} of ${r.total} channels. The rest use your provider's guide.`;
        if (r.on && !r.error) toast('Your own TV guide is in use.');
      } catch (err) { toast(err.message, true); $('#s-guide-st', wrap).textContent = err.message; }
      b.disabled = false;
    };
    $('#s-restore', wrap).onclick = restoreBackup;
    for (const [id, k] of [['#s-tmdb', 'tmdbKey'], ['#s-os', 'osKey']]) $(id, wrap).onchange = async (e) => { S.settings = await orbyt.setUiSettings({ [k]: e.target.value.trim() }); toast(e.target.value.trim() ? 'Key saved.' : 'Key removed.'); };
    $$('.toggle[data-ui]', wrap).forEach((t) => { t.onclick = async () => {
      t.classList.toggle('on');
      S.settings = await orbyt.setUiSettings({ [t.dataset.ui]: t.classList.contains('on') });
      prepare(); applyFilters(); toast('Saved.');
    }; });
    $('#s-pin', wrap).onclick = () => pinSetup();
    if ($('#s-pin-off', wrap)) $('#s-pin-off', wrap).onclick = () => pinSetup(true);
    if ($('#s-relock', wrap)) $('#s-relock', wrap).onclick = () => relock();
    renderHidden($('#s-hidden', wrap));
    const info = await orbyt.appInfo();
    $('#s-ver', wrap).textContent = 'v' + info.version;
    $('#s-sponsor', wrap).onclick = () => orbyt.openExternal(info.sponsor);
    $('#s-repo', wrap).onclick = () => orbyt.openExternal(info.repo);
    $('#s-issue', wrap).onclick = () => orbyt.openExternal(info.repo + '/issues/new/choose');
    renderUpdateRow(info.update);
    $('#s-upd-btn', wrap).onclick = async () => {
      if (S.update && S.update.status === 'ready') return orbyt.installUpdate();
      renderUpdateRow({ status: 'checking' });
      renderUpdateRow(await orbyt.checkUpdate());
    };
    $('#s-logout', wrap).onclick = async (e) => {
      const b = e.currentTarget;
      if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Click again to remove this account'; return; }
      const left = await orbyt.logout(); S.view = 'home';
      if (left && left.length) await switchTo(left[0].id); else { S.user = null; showLogin(); }
    };
  })();
  return root;
}
function renderHidden(box) {
  const items = [];
  for (const [k, label] of [['live', 'Live TV'], ['vod', 'Movies'], ['series', 'Series']]) {
    // A long list of hidden categories is managed in the category picker; only a few are listed here.
    if (S.user.hidden[k].length <= 5) for (const id of S.user.hidden[k]) { const c = (S.cats[k] || []).find((x) => String(x.id) === String(id)); items.push({ k, id, name: c ? c.name : 'Category ' + id, label }); }
    for (const id of S.user.locked[k]) { const c = (S.cats[k] || []).find((x) => String(x.id) === String(id)); items.push({ k, id, name: c ? c.name : 'Category ' + id, label, locked: true }); }
  }
  const many = [['live', 'Live TV'], ['vod', 'Movies'], ['series', 'Series']].filter(([k]) => S.user.hidden[k].length > 5);
  const manyHtml = many.map(([k, label]) => `<div class="hid"><span class="src-badge">${label}</span>${I.eyeOff}<b>${S.user.hidden[k].length} categories turned off</b><div class="grow"></div><button class="btn small ghost" data-cm="${k}">Choose categories</button></div>`).join('');
  box.innerHTML = items.length || many.length ? `<div class="hid-list">${manyHtml}${items.map((it, i) => `<div class="hid"><span class="src-badge">${it.label}</span>${it.locked ? I.lock : I.eyeOff}<b>${esc(it.name)}</b><div class="grow"></div><button class="btn small ghost" data-i="${i}">${it.locked ? 'Unlock' : 'Show again'}</button></div>`).join('')}</div>` : '';
  box.onclick = async (e) => {
    const cm = e.target.closest('[data-cm]'); if (cm) return openCatManager(cm.dataset.cm);
    const b = e.target.closest('[data-i]'); if (!b) return;
    const it = items[+b.dataset.i];
    if (S.par.hasPin && !(await pinPrompt('Parental controls', `Enter your PIN to ${it.locked ? 'unlock' : 'show'} “${it.name}”.`))) return;
    const flag = it.locked ? 'locked' : 'hidden';
    S.user[flag] = await orbyt.catFlag(it.k, it.id, flag, false);
    applyFilters(); renderHidden(box);
  };
}
function pinSetup(remove) {
  const has = S.par.hasPin;
  const card = openModal(`<div class="pin-card"><div class="pin-ic">${I.lock}</div><h2>${remove ? 'Remove PIN' : has ? 'Change PIN' : 'Set a PIN'}</h2>
    <p>${remove ? 'Locked categories will be open to everyone.' : 'Use 4 to 8 digits. You need it to open locked categories.'}</p>
    ${has ? '<input class="input pin-in" data-f="cur" type="password" inputmode="numeric" maxlength="8" placeholder="Current PIN">' : ''}
    ${remove ? '' : '<input class="input pin-in" data-f="n1" type="password" inputmode="numeric" maxlength="8" placeholder="New PIN"><input class="input pin-in" data-f="n2" type="password" inputmode="numeric" maxlength="8" placeholder="Repeat new PIN">'}
    <div class="form-error hidden"></div><div class="row"><button class="btn" data-x>Cancel</button><button class="btn primary" data-ok>${remove ? 'Remove' : 'Save'}</button></div></div>`);
  card.classList.add('small');
  const v = (f) => { const i = $(`[data-f="${f}"]`, card); return i ? i.value : ''; };
  const err = $('.form-error', card);
  const done = () => { card.classList.remove('small'); closeModal(); };
  $('[data-x]', card).onclick = done;
  $('[data-ok]', card).onclick = async () => {
    if (!remove && v('n1') !== v('n2')) { err.textContent = 'The two PINs are not the same.'; err.classList.remove('hidden'); return; }
    try {
      const r = await orbyt.setPin({ current: v('cur'), next: remove ? '' : v('n1') });
      S.par.hasPin = r.hasPin; S.unlocked = false; applyFilters(); done();
      toast(remove ? 'PIN removed.' : 'PIN saved.'); go('settings');
    } catch (e) { err.textContent = e.message; err.classList.remove('hidden'); }
  };
  setTimeout(() => { const i = $('.pin-in', card); if (i) i.focus(); }, 30);
}
const row = (label, desc, ctrl) => `<div class="set-row"><div class="lbl"><b>${label}</b><span>${desc}</span></div>${ctrl}</div>`;
const tg = (k, l, d, on) => row(l, d, `<button class="toggle ${on ? 'on' : ''}" data-k="${k}"></button>`);
const seg = (k, l, d, v, opts) => row(l, d, `<div class="seg" data-k="${k}">${opts.map(([val, t]) => `<button data-v="${val}" class="${String(v) === val ? 'active' : ''}">${t}</button>`).join('')}</div>`);
const txt = (k, l, d, v) => row(l, d, `<input class="input" data-k="${k}" value="${esc(v)}" spellcheck="false">`);

