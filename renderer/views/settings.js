'use strict';
// ---------- Settings ----------
// The sections on the left, the chosen section on the right, and one field that searches all of them.
// Every section comes from the SETTINGS registry in core/ui.js: the ones at the end of this file, and any that
// another part of Orbyt adds with addSettings({ id, title, icon, order, keywords, render(box) }).
// To open a section from somewhere else:  S.settingsSection = 'appearance'; go('settings');
//
// A section is a column of groups; a group holds rows; a row is a label, one sentence that says what it does,
// and its control on the right. A section of your own can use the same classes (see DEVELOPMENT.md):
//   <div class="set-group"><div class="set-row"><div class="lbl"><b>Label</b><span>Sentence</span></div><div class="ctl">…</div></div></div>
// Search reads the text of every .set-row (and of anything marked data-find), plus the words in its data-keys.
const settingsParts = (() => {
  // Icons this screen needs that core/util.js does not have yet.
  const IC = {
    palette: '<svg viewBox="0 0 24 24"><path d="M12 3a9 9 0 0 0 0 18c1.1 0 1.8-.8 1.8-1.8 0-.5-.2-.9-.5-1.3-.3-.3-.5-.8-.5-1.2 0-1 .8-1.8 1.8-1.8H17a4 4 0 0 0 4-4c0-4.4-4-7.9-9-7.9z"/><circle cx="7.6" cy="12" r="1.1" fill="currentColor" stroke="none"/><circle cx="9.6" cy="7.9" r="1.1" fill="currentColor" stroke="none"/><circle cx="14.4" cy="7.4" r="1.1" fill="currentColor" stroke="none"/></svg>',
    speech: '<svg viewBox="0 0 24 24"><path d="M4 5.5h16A1.5 1.5 0 0 1 21.5 7v9a1.5 1.5 0 0 1-1.5 1.5h-7.5L8 21v-3.5H4A1.5 1.5 0 0 1 2.5 16V7A1.5 1.5 0 0 1 4 5.5z"/><path d="M7 10h10M7 13.5h6"/></svg>',
    power: '<svg viewBox="0 0 24 24"><path d="M12 3v8"/><path d="M6.3 6.8a8 8 0 1 0 11.4 0"/></svg>',
    globe: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.7 3.9 5.7 3.9 9s-1.3 6.3-3.9 9c-2.6-2.7-3.9-5.7-3.9-9S9.4 5.7 12 3z"/></svg>',
    save: '<svg viewBox="0 0 24 24"><path d="M12 3v11M7.5 9.5 12 14l4.5-4.5"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/></svg>',
    eye: '<svg viewBox="0 0 24 24"><path d="M2.5 12C3.5 10.2 7 6 12 6s8.5 4.2 9.5 6c-1 1.8-4.5 6-9.5 6s-8.5-4.2-9.5-6z"/><circle cx="12" cy="12" r="3"/></svg>',
    down: '<svg viewBox="0 0 24 24"><path d="m5 9 7 7 7-7"/></svg>',
    out: '<svg viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/></svg>',
    warn: '<svg viewBox="0 0 24 24"><path d="M12 4 2.8 19.5h18.4z"/><path d="M12 10v4.5M12 17.2v.01"/></svg>',
    none: '<svg viewBox="0 0 24 24"></svg>',
  };
  const NOTE = 'Changing this stops what is playing.';
  const KINDS = [['live', 'Live TV'], ['vod', 'Movies'], ['series', 'Series']];
  let live = null;   // the Settings screen that is open now: { root, open(id), redraw(id), refilter(), sync(), mpv(found) }
  let uid = 0;

  // ---------- small helpers ----------
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const btn = (text, run, cls) => { const b = el('button', 'btn small' + (cls ? ' ' + cls : ''), text); b.type = 'button'; b.onclick = run; return b; };
  const group = (...rows) => { const g = el('div', 'set-group'); g.append(...rows.filter(Boolean)); return g; };
  const cap = (text) => el('div', 'set-cap', text);
  const note = (text) => el('p', 'set-note', text);
  // Focus that TV mode can follow: its white frame moves along.
  const focusOn = (n) => { if (!n) return; if (navOn()) navFocus(n); else n.focus(); };
  // Words such as "Ocean", "German" or "Space" are in the Dutch dictionary with a prefix ("Theme: Ocean"),
  // because the bare word could just as well be the name of a film or a category from the provider.
  const named = (prefix, word) => { const s = T(prefix + word); return s.slice(s.indexOf(': ') + 2); };

  // ---------- rows ----------
  // row('Label', 'One sentence.', { keys: 'extra words for search', note: true, wide: true })
  // note: the sentence ends with "Changing this stops what is playing."
  function row(label, text, o = {}) {
    const r = h('<div class="set-row"><div class="lbl"><b></b><span></span></div><div class="ctl"></div></div>');
    const n = ++uid;
    r.lbl = $('b', r); r.txt = $('span', r); r.ctl = $('.ctl', r);
    r.lbl.id = 'set-l' + n; r.txt.id = 'set-t' + n;
    r.lbl.textContent = label;
    r.say = (s, tone) => { r.txt.textContent = s || ''; r.txt.className = tone || ''; if (o.note && s && tone !== 'bad') r.txt.append(' ', el('em', '', NOTE)); };
    r.say(text);
    r.more = () => r.box || (r.box = r.appendChild(el('div', 'set-more')));
    if (o.keys) r.dataset.keys = o.keys;
    if (o.wide) r.classList.add('wide');
    return r;
  }
  // A switch acts at once. save(on, row) may return false to refuse (the switch goes back), or throw.
  function switchRow(label, text, o) {
    const r = row(label, text, o);
    const t = h('<button class="toggle" type="button" role="switch"></button>');
    t.setAttribute('aria-labelledby', r.lbl.id); t.setAttribute('aria-describedby', r.txt.id);
    r.set = (v) => { t.classList.toggle('on', !!v); t.setAttribute('aria-checked', v ? 'true' : 'false'); };
    r.enable = (ok) => { t.disabled = !ok; r.classList.toggle('off', !ok); };
    r.set(o.on);
    let busy = false;
    const flip = async () => {
      if (busy || t.disabled) return;
      const want = !t.classList.contains('on');
      busy = true; r.set(want);
      try { if ((await o.save(want, r)) === false) r.set(!want); }
      catch (e) { r.set(!want); toast(e.message, true); }
      busy = false;
    };
    t.onclick = flip;
    // the whole row is the target, not only the small switch
    r.classList.add('tap');
    r.addEventListener('click', (e) => { if (!e.target.closest('button, input, a, .set-more')) flip(); });
    r.ctl.append(t);
    return r;
  }
  // A few choices next to each other. options: [[value, 'Text'], ...]
  function choiceRow(label, text, o) {
    const r = row(label, text, o);
    const g = h('<div class="seg" role="group"></div>');
    g.setAttribute('aria-labelledby', r.lbl.id);
    if (o.raw) g.setAttribute('translate', 'no');
    let cur = o.value, busy = false;
    const paint = () => { for (const b of g.children) { const on = b._v === cur; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); } };
    for (const [v, t] of o.options) { const b = el('button', '', t); b.type = 'button'; b._v = v; g.append(b); }
    paint();
    g.onclick = async (e) => {
      const b = e.target.closest('button');
      if (!b || busy || b._v === cur) return;
      const before = cur; cur = b._v; paint(); busy = true;
      try { if ((await o.save(cur, r)) === false) { cur = before; paint(); } }
      catch (err) { cur = before; paint(); toast(err.message, true); }
      busy = false;
    };
    r.ctl.append(g);
    return r;
  }
  // A text field that saves when you leave it or press Enter. secret: masked, with a button to look at it.
  function textRow(label, text, o) {
    const r = row(label, text, { wide: true, ...o });
    const field = h('<span class="set-field"><input class="input" spellcheck="false" autocomplete="off"><span class="set-ok" role="status"></span></span>');
    const inp = $('input', field), ok = $('.set-ok', field);
    inp.value = o.value || '';
    if (o.placeholder) inp.placeholder = o.placeholder;
    inp.setAttribute('aria-labelledby', r.lbl.id); inp.setAttribute('aria-describedby', r.txt.id);
    let last = inp.value.trim(), timer = 0;
    // what was typed could not be saved: the row says why, until it is put right
    const wrong = (msg) => {
      if (msg) { inp.setAttribute('aria-invalid', 'true'); r.say(msg, 'bad'); }
      else if (inp.hasAttribute('aria-invalid')) { inp.removeAttribute('aria-invalid'); r.say(text); }
    };
    inp.onchange = async () => {
      const v = inp.value.trim();
      if (v === last) return wrong('');
      try {
        const kept = await o.save(v, r);
        last = typeof kept === 'string' ? kept : v;
        if (last !== v) inp.value = last;
        wrong('');
        ok.textContent = last ? 'Saved' : 'Removed'; ok.classList.add('on');
        clearTimeout(timer); timer = setTimeout(() => ok.classList.remove('on'), 2400);
      } catch (e) { wrong(e.message); }
    };
    r.ctl.append(field);
    if (o.secret) {
      inp.type = 'password';
      const eye = h('<button class="btn small icon ghost set-eye" type="button"></button>');
      const paint = () => {
        const shown = inp.type === 'text', t = shown ? 'Hide the key' : 'Show the key';
        eye.innerHTML = shown ? I.eyeOff : IC.eye; eye.title = t; eye.setAttribute('aria-label', t); eye.setAttribute('aria-pressed', shown ? 'true' : 'false');
      };
      eye.onclick = () => { inp.type = inp.type === 'password' ? 'text' : 'password'; paint(); };
      paint();
      r.ctl.append(eye);
    }
    r.input = inp; r.field = field;
    return r;
  }
  // One choice out of a longer list: a button that shows what is chosen and opens a menu. options: [{ v, t }]
  function pickRow(label, text, o) {
    const r = row(label, text, o);
    const b = h(`<button class="btn small set-pick" type="button" aria-haspopup="menu"><span></span>${IC.down}</button>`);
    const name = $('span', b);
    name.id = 'set-p' + uid;
    b.setAttribute('aria-labelledby', r.lbl.id + ' ' + name.id); b.setAttribute('aria-describedby', r.txt.id);
    let cur = o.value;
    const paint = () => { const hit = o.options.find((x) => x.v === cur); name.textContent = hit ? hit.t : String(cur); };
    paint();
    r.pick = (v) => { cur = v; paint(); };
    let menu = null, wasOpen = 0;
    // a press on the button while its menu is open closes the menu, and must not open it again
    b.addEventListener('pointerdown', () => { wasOpen = menu && menu.isConnected ? performance.now() : 0; }, true);
    b.onclick = () => {
      if (wasOpen && performance.now() - wasOpen < 1000) { wasOpen = 0; closeCtx(); return; }
      const at = b.getBoundingClientRect();
      menu = openMenu({ x: at.left, y: at.bottom + 6 }, o.options.map((x) => ({ label: x.t, icon: x.v === cur ? I.check : IC.none, run: async () => {
        focusOn(b);
        if (x.v === cur) return;
        const before = cur; cur = x.v; paint();
        try { if ((await o.save(cur, r)) === false) { cur = before; paint(); } }
        catch (e) { cur = before; paint(); toast(e.message, true); }
      } })));
      // the menu hangs under the button, with its right edge on the button's; above it when there is no room below
      menu.style.transition = 'none';   // with less motion everything has a very short transition, and a place that is still changing is measured wrong
      const w = menu.offsetWidth, hgt = menu.offsetHeight;
      menu.style.left = Math.max(10, Math.min(at.right - w, innerWidth - 10 - w)) + 'px';
      if (at.bottom + 6 + hgt > innerHeight - 10) menu.style.top = (at.top - 6 - hgt >= 10 ? at.top - 6 - hgt : Math.max(10, innerHeight - 10 - hgt)) + 'px';
      const items = $$('button', menu);
      // The menu's own keys do not move TV mode's frame along and cannot be pressed with a gamepad, so this
      // listener goes first and does both.
      menu.addEventListener('keydown', (e) => {
        const i = items.indexOf(document.activeElement);
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); focusOn(items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]); }
        else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); e.stopPropagation(); focusOn(items[e.key === 'Home' ? 0 : items.length - 1]); }
        else if (e.key === 'Escape' || e.key === 'Backspace' || e.key === 'Tab' || e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); closeCtx(); focusOn(b); }
        else if (e.key === 'Enter' && e.pad && i >= 0) { e.preventDefault(); e.stopPropagation(); items[i].click(); }
      }, true);
      focusOn(items[Math.max(0, o.options.findIndex((x) => x.v === cur))]);
    };
    r.ctl.append(b);
    return r;
  }
  // Keys and what they do, as small pairs that search can find one by one. '|' separates two keys of one pair.
  function keyTable(list, keys, cls) {
    const g = h('<div class="set-group set-keybox"><div class="set-keys"></div></div>');
    if (cls) g.classList.add(cls);
    for (const [k, what] of list) {
      const d = h('<div data-find><span class="k" translate="no"></span><span></span></div>');
      d.dataset.keys = keys;
      for (const part of k.split('|')) $('.k', d).append(el('kbd', '', named('Key: ', part)));
      d.lastElementChild.textContent = what;
      $('.set-keys', g).append(d);
    }
    return g;
  }
  function alertBox(title, text, cls) {
    const a = h(`<div class="set-alert" data-find role="alert">${IC.warn}<div><b></b><span></span></div></div>`);
    if (cls) a.classList.add(cls);
    $('b', a).textContent = title; $('span', a).textContent = text;
    return a;
  }

  // ---------- saving ----------
  // Settings the player reads when it starts. The main process stops what is playing when one changes.
  // The key always comes from this list, never from the page, so nothing odd can be written into settings.json.
  const PLAY = { fullscreen: 'on', smooth: 'on', deinterlace: 'on', hwdec: 'on', quality: ['high', 'normal'], liveFormat: ['ts', 'm3u8'], bufferMB: [256, 512, 1024],
    audioLang: 'text', subLang: 'text', userAgent: 'text', mpvPath: 'text' };
  async function savePlay(key, value) {
    const rule = PLAY[key];
    if (!rule) throw new Error('Orbyt does not know this setting.');
    if (rule === 'on') value = !!value;
    else if (rule === 'text') value = String(value == null ? '' : value).trim().slice(0, 500);
    else if (!rule.includes(value)) throw new Error('Orbyt does not know this setting.');
    const playing = !!S.playing;
    S.settings = await orbyt.setSettings({ [key]: value });
    if (playing) toast('Saved. Start playing again to use the new setting.');
  }
  // Settings that only change what you see: saved without touching the player.
  const SHOW = ['cleanNames', 'mergeDupes', 'startLast', 'autoRefresh', 'tmdbKey', 'osKey'];
  async function saveShow(key, value, relist) {
    if (!SHOW.includes(key)) throw new Error('Orbyt does not know this setting.');
    S.settings = await orbyt.setUiSettings({ [key]: value });
    if (relist) { prepare(); applyFilters(); }
  }
  async function saveLockAdult(on) {
    try { await orbyt.x('settings.lockAdult', !!on); }
    catch (e) {
      // without src/features/settings.js the only way in is the playback route, which also stops the player
      if (!/Unknown command/.test(e.message)) throw e;
      S.settings = await orbyt.setSettings({ lockAdult: !!on });
    }
    S.settings.lockAdult = !!on; S.par.lockAdult = !!on;
    applyFilters();
  }

  // ---------- Account ----------
  const GUIDE_HELP = 'Missing or wrong programmes? Paste the link of an XMLTV guide, or the path of an .xml or .xml.gz file on this PC. Channels it does not know keep your provider\'s guide.';
  function accountSection(box) {
    const a = S.account || {};
    const type = ['xtream', 'm3u', 'stalker'].includes(a.type) ? a.type : '';
    const name = String(a.name || a.username || 'Account');
    const card = h(`<div class="set-group set-acct" data-find data-keys="provider subscription abonnement aanbieder server login"><div class="set-acct-top"><span class="set-avatar" translate="no" aria-hidden="true"></span>
      <div class="set-acct-id"><b translate="no"></b><span translate="no"></span></div><span class="src-badge ${type}" translate="no"></span></div><dl class="set-facts"></dl></div>`);
    $('.set-avatar', card).textContent = name.replace(/[^\p{L}\p{N}]/gu, '').slice(0, 1).toUpperCase() || 'O';
    const nm = $('.set-acct-id b', card), sv = $('.set-acct-id span', card);
    nm.textContent = name; nm.title = name;
    sv.textContent = a.server || ''; sv.title = a.server || '';
    $('.src-badge', card).textContent = ACC_KIND[type] || type || '';
    const facts = $('.set-facts', card);
    const fact = (label, value, o = {}) => {
      const d = el('div'), dd = el('dd', o.tone || '', value);
      if (o.raw) { dd.setAttribute('translate', 'no'); dd.title = value; }
      if (o.small) dd.append(el('small', '', o.small));
      d.append(el('dt', '', label), dd); facts.append(d);
    };
    if (type !== 'm3u') {
      const st = String(a.status || '').trim();
      const known = { active: 'Active', expired: 'Expired', banned: 'Banned', disabled: 'Disabled' }[st.toLowerCase()];
      fact('Status', known || st || 'Unknown', { tone: known === 'Active' ? 'ok-text' : st ? 'warn-text' : '', raw: !known && !!st, small: a.trial ? 'Trial account' : '' });
      if (a.expires) {
        const ms = a.expires - Date.now(), days = Math.ceil(ms / 864e5);
        fact('Valid until', new Date(a.expires).toLocaleDateString(ORBYT_LOCALE, { day: 'numeric', month: 'short', year: 'numeric' }),
          { tone: ms < 0 ? 'bad-text' : days < 14 ? 'warn-text' : '', small: ms < 0 ? 'This account has ended' : days <= 1 ? 'Ends within a day' : `${days} days left` });
      } else if (type === 'xtream') fact('Valid until', 'No end date');
      if (type === 'xtream') fact('Connections', a.maxConnections > 0 ? `${a.activeConnections || 0} of ${a.maxConnections} in use` : `${a.activeConnections || 0} in use`);
      if (a.username) fact(type === 'stalker' ? 'MAC address' : 'User name', String(a.username), { raw: true });
    }
    if (!facts.children.length) facts.remove(); else facts.dataset.n = String(facts.children.length);

    const others = row('Other accounts', 'Add another provider or playlist, switch between them, or give one a new name.', { keys: 'switch add provider playlist login sign in rename wisselen aanbieder afspeellijst inloggen toevoegen' });
    others.ctl.append(btn('Manage accounts', () => openAccounts()));

    // your own TV guide
    const guide = row('Your own TV guide', GUIDE_HELP, { wide: true, keys: 'epg xmltv programme guide tv-gids programmagids programma' });
    const field = h('<span class="set-field skel"><input class="input" spellcheck="false" autocomplete="off" translate="no" disabled></span>');
    const inp = $('input', field);
    inp.setAttribute('aria-labelledby', guide.lbl.id); inp.setAttribute('aria-describedby', guide.txt.id);
    let guideOn = false;
    const showGuide = (g) => {
      guideOn = !!(g && g.on);
      stop.classList.toggle('hidden', !guideOn);
      if (!guideOn) guide.say(GUIDE_HELP);
      else if (g.loading) guide.say('Your own guide is loading…');
      else if (g.error) guide.say(`That guide did not load: ${g.error}`, 'bad');
      else guide.say(`Your own guide covers ${g.matched} of ${g.total} channels. The rest use your provider's guide.`);
    };
    const saveGuide = async (url) => {
      if (!url && !guideOn) return;
      use.disabled = stop.disabled = true;
      guide.say(url ? 'Loading your guide and matching channels… this can take a minute for a big guide.' : 'Going back to your provider\'s guide…');
      try {
        const r = await orbyt.setGuide(url);
        epgCache.clear(); guideCache.clear();
        if (guide.isConnected) { showGuide(r); if (r.on && !r.error) toast('Your own TV guide is in use.'); }
      } catch (e) { if (guide.isConnected) guide.say(e.message, 'bad'); }
      use.disabled = stop.disabled = false;
    };
    // Orbyt may still be reading the guide when this screen opens: look again a few times, while the row is there
    let looks = 0;
    const watch = (g) => {
      if (!(g && g.loading) || looks++ >= 8) return;
      setTimeout(async () => {
        if (!guide.isConnected || use.disabled) return;
        const next = await orbyt.guideStatus().catch(() => null);
        if (!next || !guide.isConnected || use.disabled) return;
        showGuide(next); watch(next);
      }, 3000);
    };
    const use = btn('Use', () => saveGuide(inp.value.trim()));
    const stop = btn('Stop using it', () => { inp.value = ''; saveGuide(''); }, 'ghost hidden');
    use.disabled = true;
    inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); use.click(); } };
    guide.ctl.append(field, use, stop);
    const ready = (g) => {
      if (!guide.isConnected) return;
      field.classList.remove('skel'); inp.disabled = false; use.disabled = false;
      inp.placeholder = 'https://…/guide.xml.gz'; inp.value = (g && g.url) || ''; inp.title = inp.value;
      showGuide(g); watch(g);
    };
    orbyt.guideStatus().then(ready, () => ready(null));

    const out = row('Remove this account', 'Takes this account out of Orbyt on this PC. Your favourites and watch progress for it are kept.', { keys: 'log out sign out logout delete uitloggen afmelden verwijderen' });
    out.ctl.append(btn('Remove account…', removeAccount, 'danger'));
    const danger = group(out); danger.classList.add('danger');
    box.append(card, group(others, guide), danger);
  }
  async function removeAccount() {
    const name = String((S.account && (S.account.name || S.account.username)) || '');
    if (!(await askConfirm('Remove this account?', `“${name}” is taken out of Orbyt on this PC. Your favourites and watch progress are kept in case you add it again.`, { ok: 'Remove account', danger: true }))) return;
    try {
      const left = await orbyt.logout();
      S.view = 'home';
      if (left && left.length) await switchTo(left[0].id); else { S.user = null; showLogin(); }
    } catch (e) { toast(e.message, true); }
  }

  // ---------- Appearance ----------
  // The colours of a theme, read from the stylesheet (tokens.css), so a swatch can never show something else.
  function themeColours(id) {
    const want = id === 'aurora' ? ':root' : `:root[data-theme="${id}"]`, out = {};
    for (const sheet of document.styleSheets) {
      let rules;
      try { rules = sheet.cssRules; } catch { continue; }
      for (const r of rules) {
        if (r.selectorText !== want) continue;
        for (const k of ['--accent', '--accent-2', '--accent-3']) { const v = r.style.getPropertyValue(k).trim(); if (v && !out[k]) out[k] = v; }
      }
    }
    return out;
  }
  function appearanceSection(box) {
    const theme = row('Theme', 'The colour of Orbyt and of the light in the room.', { keys: 'colour color accent look skin kleur kleuren uiterlijk ' + THEMES.join(' ') });
    const grid = h('<div class="set-themes" role="group"></div>');
    grid.setAttribute('aria-labelledby', theme.lbl.id);
    const paint = () => { const now = THEMES.includes(pref('look.theme', 'aurora')) ? pref('look.theme', 'aurora') : 'aurora'; for (const b of grid.children) b.setAttribute('aria-pressed', b.dataset.theme === now ? 'true' : 'false'); };
    for (const id of THEMES) {
      const c = themeColours(id);
      const b = h(`<button class="set-theme" type="button"><span class="sw" aria-hidden="true"><i class="p-rail"></i><i class="p-card"></i><i class="p-go"></i><i class="p-tile"></i><i class="p-tile"></i><i class="p-tile"></i><u>${I.check}</u></span><b translate="no"></b></button>`);
      b.dataset.theme = id;
      for (const [k, v] of [['--c1', c['--accent']], ['--c2', c['--accent-2']], ['--c3', c['--accent-3']]]) if (v) b.style.setProperty(k, v);
      $('b', b).textContent = named('Theme: ', id[0].toUpperCase() + id.slice(1));
      b.onclick = () => { setPref('look.theme', id); paint(); };
      grid.append(b);
    }
    paint();
    theme.more().append(grid);

    const tintText = () => {
      const off = pref('look.black', false);
      tint.enable(!off);
      tint.say(off ? 'There is no light to colour while the pure black background is on.' : 'The light in the room takes on the colours of the film or channel you are looking at.');
    };
    const black = switchRow('Pure black background', 'For OLED screens: the background is true black and the coloured light is off.', { on: pref('look.black', false), keys: 'oled amoled dark zwart donker',
      save: (v) => { setPref('look.black', v); tintText(); } });
    const lite = switchRow('Quiet effects', 'No blur and no drifting light: choose this when Orbyt feels slow on this PC.', { on: pref('look.lite', false), keys: 'performance slow fast animation motion blur glass traag snel animatie beweging rustig',
      save: (v) => { setPref('look.lite', v); } });
    const tint = switchRow('Light follows what you look at', '', { on: pref('look.tint', true), keys: 'ambient glow artwork colour sfeerlicht gloed', save: (v) => { setPref('look.tint', v); } });
    tintText();
    // The look can also change from somewhere else while this is open (a command in the search bar): show what is true.
    const eye = new MutationObserver(() => { paint(); black.set(pref('look.black', false)); lite.set(pref('look.lite', false)); tint.set(pref('look.tint', true)); tintText(); });
    eye.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-black', 'data-lite'] });
    onLeave(() => eye.disconnect());
    box.append(group(theme), group(black, lite, tint));
  }

  // ---------- Playback ----------
  const PLAYER_KEYS = [['Space', 'Play or pause'], ['F', 'Full screen on or off (a double-click does the same)'], ['↑|↓', 'Browse the channels on live TV (Enter goes there), volume in a film'], ['W', 'What did they say? Ten seconds back with clear voices and subtitles'],
    ['←|→', 'Back or forward 10 seconds (with Shift: 1 minute)'], ['PgUp|PgDn', 'Previous or next channel or episode'], ['0–9', 'Type a channel number'], ['R', 'Back to the previous channel'],
    ['L', 'Channel or episode list'], ['A', 'Sound and subtitles'], ['M', 'Sound off or on'], ['P', 'Picture, speed, sync and sleep timer'], ['I', 'Details of the stream'],
    ['S', 'Take a screenshot (saved in Pictures\\Orbyt)'], ['[|]', 'Slower or faster (films and series)'], ['Ctrl+R', 'Record'], ['N', 'Keep watching while you browse'], ['O', 'Float above other programs'], ['V', 'Multiview: up to four channels at once'], ['Esc', 'Back, or leave the player']];
  const APP_KEYS = [['Ctrl+K', 'Search everything in Orbyt'], ['F10', 'TV mode on or off'], ['Esc', 'Close what is open']];
  const PAD_KEYS = [['D-pad or stick', 'Move around'], ['A', 'Choose'], ['B', 'Back'], ['X', 'Play or pause'], ['Y', 'Menu for what is in focus'], ['LB|RB', 'Previous or next channel'], ['Start', 'TV mode on or off']];
  function playbackSection(box) {
    const s = S.settings;
    box.append(
      group(
        switchRow('Start in full screen', 'The player fills the whole screen as soon as something starts.', { note: true, on: !!s.fullscreen, keys: 'fullscreen volledig scherm', save: (v) => savePlay('fullscreen', v) }),
        choiceRow('Picture quality', 'High looks sharper; Normal is lighter work for an older PC.', { note: true, value: s.quality === 'normal' ? 'normal' : 'high', options: [['high', 'High'], ['normal', 'Normal']],
          keys: 'scaling sharp upscale beeldkwaliteit scherp', save: (v) => savePlay('quality', v) }),
        switchRow('Smooth motion', 'Matches the picture to your screen, so camera pans and sport do not stutter.', { note: true, on: s.smooth !== false, keys: 'judder sync display hertz vloeiend haperen', save: (v) => savePlay('smooth', v) }),
        switchRow('Remove stripes from TV channels', 'Smooths out the fine stripes some channels show on anything that moves.', { note: true, on: s.deinterlace !== false,
          keys: 'deinterlace deinterlacing interlaced 1080i 576i combing strepen', save: (v) => savePlay('deinterlace', v) }),
        switchRow('Let the graphics card play video', 'Keeps 4K and HDR smooth and your PC quiet; switch it off only when the picture shows errors.', { note: true, on: s.hwdec !== false,
          keys: 'hardware decoding hwdec gpu hevc videokaart grafische kaart', save: (v) => savePlay('hwdec', v) }),
      ),
      group(
        switchRow('Keep the picture when Orbyt is minimised', 'The picture floats in a small window above your other programs while Orbyt sits in the taskbar.', { on: pref('float.onMinimize', true) !== false,
          keys: 'float floating pip picture in picture taskbar minimize always on top zwevend zweven taakbalk klein venster', save: (v) => setPref('float.onMinimize', v) })),
      Object.assign(cap('Keys in the player'), { id: 'set-keys' }), keyTable(PLAYER_KEYS, 'key keys shortcut keyboard hotkey toets toetsen sneltoets toetsenbord'),
      cap('Keys anywhere in Orbyt'), keyTable(APP_KEYS, 'key keys shortcut keyboard hotkey toets toetsen sneltoets toetsenbord'),
    );
  }

  // ---------- Language and subtitles ----------
  // [name, codes for the sound, codes for subtitles]. The player matches these against the languages in a stream.
  // The subtitle codes are also cut to two letters for the online subtitle search, so each has to survive that.
  const LANGS = [['English', 'eng,en', 'eng,en'], ['Dutch', 'nld,dut,nl', 'nld,nl'], ['German', 'deu,ger,de', 'deu,de'], ['French', 'fra,fre,fr', 'fra,fre,fr'], ['Spanish', 'spa,es', 'es'],
    ['Italian', 'ita,it', 'ita,it'], ['Portuguese', 'por,pt', 'pt'], ['Turkish', 'tur,tr', 'tr'], ['Arabic', 'ara,ar', 'ara,ar']];
  const codesOf = (v) => String(v || '').toLowerCase().split(',').map((x) => x.trim()).filter(Boolean);
  const langOf = (v) => { const c = codesOf(v); if (!c.length) return ''; const hit = LANGS.find((l) => c.every((x) => l[1].split(',').includes(x))); return hit ? hit[0] : '*'; };
  function languageSection(box) {
    const s = S.settings;
    const ui = choiceRow('Language / Taal', 'The language of Orbyt itself; channel names and programmes stay as your provider sends them. Switching reloads Orbyt for a moment.', { raw: true,
      value: s.lang === 'nl' ? 'nl' : 'en', options: [['en', 'English'], ['nl', 'Nederlands']], keys: 'english nederlands dutch engels translate vertaling taal',
      save: async (v) => {
        try { localStorage.setItem('orbyt-lang', v); sessionStorage.setItem('orbyt-settings-back', 'language'); } catch {}
        await orbyt.setLang(v);   // the window reloads
      } });
    const options = (none) => [{ v: '', t: none }, ...LANGS.map((l) => ({ v: l[0], t: named('Language: ', l[0]) })), { v: '*', t: 'Other…' }];
    const pair = (key, col, label, text, none, codesLabel, keys) => {
      const codes = textRow(codesLabel, 'The codes as they are in the stream, the one you want most first, with commas between them: for example jpn,ja.', { note: true, value: s[key] || '', placeholder: 'jpn,ja', keys: 'iso code codes taalcode',
        save: async (v) => {
          const list = codesOf(v);
          if (list.some((c) => !/^[a-z]{2,3}(-[a-z0-9]{2,8})?$/.test(c))) throw new Error('Use language codes with commas between them, such as jpn,ja.');
          await savePlay(key, list.join(','));
          pick.pick(langOf(list.join(',')));
          return list.join(',');
        } });
      const pick = pickRow(label, text, { note: true, value: langOf(s[key]), options: options(none), keys,
        save: async (v) => {
          codes.classList.toggle('hidden', v !== '*');
          if (v === '*') { codes.input.value = S.settings[key] || ''; focusOn(codes.input); return; }   // nothing changes until codes are typed
          await savePlay(key, v ? LANGS.find((l) => l[0] === v)[col] : '');
        } });
      codes.classList.toggle('hidden', langOf(s[key]) !== '*');
      return [pick, codes];
    };
    const more = row('More subtitles', 'When a film has no subtitles of its own, Orbyt can look for them on the internet.', { keys: 'opensubtitles online download zoeken' });
    more.ctl.append(btn('Set this up', () => live && live.open('online', { focus: true })));
    box.append(group(ui), cap('When you watch'),
      group(...pair('audioLang', 1, 'Spoken language', 'The sound Orbyt chooses when a film or channel comes in more than one language.', 'No preference', 'Language codes for the sound', 'audio sound dub dubbed track geluid gesproken audiospoor'),
        ...pair('subLang', 2, 'Subtitles', 'Subtitles in this language come on by themselves when a film or channel has them.', 'Off', 'Language codes for subtitles', 'subs captions ondertiteling ondertitels'), more));
  }

  // ---------- Lists and categories ----------
  // Hidden or locked categories, each with a way back. flag: 'hidden' or 'locked'.
  function drawCats(box, flag) {
    const locked = flag === 'locked', items = [], many = [];
    for (const [k, label] of KINDS) {
      const ids = (S.user && S.user[flag] && S.user[flag][k]) || [];
      // a long list of hidden categories is managed in the category picker; only a few are listed here
      if (!locked && ids.length > 5) { many.push({ k, label, n: ids.length }); continue; }
      for (const id of ids) { const c = (S.cats[k] || []).find((x) => String(x.id) === String(id)); items.push({ k, id, label, name: c ? String(c.name) : null }); }
    }
    box.replaceChildren();
    if (!items.length && !many.length) { box.append(note(locked ? 'No category is locked.' : 'No category is hidden.')); return; }
    const g = el('div', 'set-group set-cats');
    const line = (icon, label) => { const r = h(`<div class="set-cat" data-find>${icon}<span class="src-badge"></span><b></b></div>`); $('.src-badge', r).textContent = label; r.dataset.keys = locked ? 'locked lock vergrendeld slot' : 'hidden hide verborgen uit'; g.append(r); return r; };
    for (const m of many) {
      const r = line(I.eyeOff, m.label);
      $('b', r).textContent = `${m.n} categories turned off`;
      r.append(btn('Choose categories', () => openCatManager(m.k), 'ghost'));
    }
    for (const it of items) {
      const r = line(locked ? I.lock : I.eyeOff, it.label), b = $('b', r), name = it.name != null ? it.name : 'Category ' + it.id;
      b.textContent = name;
      if (it.name != null) { b.title = name; b.setAttribute('translate', 'no'); }
      r.append(btn(locked ? 'Unlock' : 'Show again', async () => {
        const at = $$('.set-cat', box).indexOf(r);
        if (S.par.hasPin && !(await pinPrompt('Parental control', `Enter your PIN to ${locked ? 'unlock' : 'show'} “${name}”.`))) return;
        try { S.user[flag] = await orbyt.catFlag(it.k, it.id, flag, false); } catch (e) { toast(e.message, true); return; }
        applyFilters();
        if (!box.isConnected) return;
        drawCats(box, flag);
        if (live) live.refilter();
        // the line is gone and took the focus with it: go to the line that moved up, or back to the list of sections
        const a = document.activeElement;
        if (a && a !== document.body && a.isConnected) return;
        const lines = $$('.set-cat', box), next = lines[Math.min(at, lines.length - 1)];
        focusOn((next && $('button', next)) || (live && $('.set-tab.active', live.root)));
      }, 'ghost'));
    }
    box.append(g);
  }
  function listsSection(box) {
    const s = S.settings;
    const cats = row('Categories', 'Choose which countries and categories you see, and put your favourites at the top.', { keys: 'country countries hide show order sort landen verbergen tonen volgorde vastzetten sorteren' });
    cats.ctl.append(btn('Choose categories', () => openCatManager('live'), 'primary'));
    const fresh = row('Refresh now', '', { keys: 'reload update sync new channels herladen verversen bijwerken nieuwe zenders' });
    const stamp = () => {
      const when = S.loadedAt ? new Date(S.loadedAt) : null;
      fresh.say(!when ? 'Gets the newest lists from your provider.'
        : when.toDateString() === new Date().toDateString() ? `Last refreshed at ${clock(S.loadedAt)}.`
          : `Last refreshed on ${when.toLocaleDateString(ORBYT_LOCALE, { day: 'numeric', month: 'long' })} at ${clock(S.loadedAt)}.`);
    };
    stamp();
    setTimeout(() => { if (fresh.isConnected) stamp(); }, 0);   // a refresh draws this screen a moment before it notes its own time
    // A refresh draws this whole screen again, so the button that had the keyboard is gone: go to the new one.
    const again = btn('Refresh lists', async () => {
      await loadAll(true);
      const lost = !document.activeElement || document.activeElement === document.body;
      if (live && S.view === 'settings' && lost && !modalOpen()) focusOn(live.root.querySelector('#s-refresh'));
    });
    again.id = 's-refresh';
    fresh.ctl.append(again);
    const hidden = el('div');
    drawCats(hidden, 'hidden');
    box.append(
      group(cats,
        switchRow('Tidy channel names', 'Shows “NPO 1” instead of “NL▌ NPO 1 HD 8K ◉ rec”, with the quality as a small label.', { on: s.cleanNames !== false, keys: 'clean rename prefix opschonen namen', save: (v) => saveShow('cleanNames', v, true) }),
        switchRow('Combine duplicate channels', 'One entry for the same channel in SD, HD, FHD and 4K. Pick the quality on the channel page; if a stream stops, Orbyt switches to another one.', { on: s.mergeDupes !== false,
          keys: 'duplicates merge double quality dubbele dubbel samenvoegen kwaliteit', save: (v) => saveShow('mergeDupes', v, true) })),
      cap('Keeping your lists fresh'),
      group(
        choiceRow('Refresh lists automatically', 'New channels, movies and series show up by themselves while Orbyt stays open. It waits until you\'re not using the app.', { value: [0, 6, 12, 24].includes(+s.autoRefresh) ? +s.autoRefresh : 0,
          options: [[0, 'Off'], [6, '6 h'], [12, '12 h'], [24, 'Daily']], keys: 'update sync automatic automatisch bijwerken verversen', save: (v) => saveShow('autoRefresh', v) }),
        fresh),
      cap('Hidden categories'), hidden);
  }

  // ---------- Parental control ----------
  function parentalSection(box) {
    const has = !!S.par.hasPin;
    const pin = row('PIN', has ? 'Locked categories only open with your PIN.' : 'Choose a PIN of 4 to 8 digits; after that you can lock categories.', { keys: 'pincode code password wachtwoord child lock kids kinderslot kinderen' });
    const main = btn(has ? 'Change PIN' : 'Set a PIN', () => pinSetup(), has ? '' : 'primary');
    main.id = 's-pin';
    pin.ctl.append(main);
    if (has) pin.ctl.append(btn('Remove PIN', () => pinSetup(true), 'ghost'));
    const adult = switchRow('Lock adult categories', has ? 'Categories named Adult, XXX or 18+ only open with your PIN.' : 'Categories named Adult, XXX or 18+ only open with a PIN; this starts working once you have set one.', {
      on: S.par.lockAdult !== false, keys: '18+ xxx adult erotic porn volwassenen erotiek',
      save: async (v) => {
        if (!v && S.par.hasPin && !(await pinPrompt('Parental control', 'Enter your PIN to change this.'))) return false;
        await saveLockAdult(v);
      } });
    const how = row('Lock any other category', 'Right-click a category in Live TV, Movies or Series and choose Lock with PIN; with a gamepad, press Y on it.', { keys: 'lock hide category right-click vergrendelen verbergen categorie rechtsklik' });
    const rows = [pin, adult, how];
    if (S.unlocked) {
      const open = row('Locked categories are open now', 'You entered your PIN, so they stay visible until you close Orbyt.', { keys: 'relock lock again opnieuw vergrendelen' });
      open.ctl.append(btn('Lock again now', () => relock()));
      rows.push(open);
    }
    const locked = el('div');
    drawCats(locked, 'locked');
    box.append(group(...rows), cap('Locked categories'), locked);
  }
  // Without a PIN nothing can stay locked: a category that still carried a lock would be greyed out and open empty.
  async function clearLocks() {
    for (const [k] of KINDS) for (const id of [...((S.user && S.user.locked && S.user.locked[k]) || [])]) {
      try { S.user.locked = await orbyt.catFlag(k, id, 'locked', false); } catch {}
    }
  }
  // Set, change or remove the PIN.
  function pinSetup(remove) {
    const has = !!S.par.hasPin;
    if (remove && !has) return;
    const field = (f, label) => `<label><span>${label}</span><input class="input pin-in" data-f="${f}" type="password" inputmode="numeric" maxlength="8" autocomplete="off"></label>`;
    const card = openModal(`<div class="pin-card set-pin"><div class="pin-ic">${I.lock}</div><h2>${remove ? 'Remove PIN' : has ? 'Change PIN' : 'Set a PIN'}</h2>
      <p>${remove ? 'Without a PIN nothing stays locked: every locked category opens for everyone again.' : 'Use 4 to 8 digits. You need the PIN to open locked categories.'}</p>
      ${has ? field('cur', 'Current PIN') : ''}${remove ? '' : `<div class="set-pin-new">${field('n1', 'New PIN')}${field('n2', 'Repeat new PIN')}</div>`}
      <div class="form-error hidden" role="alert"></div>
      <div class="row"><button class="btn" type="button" data-x>Cancel</button><button class="btn ${remove ? 'danger' : 'primary'}" type="button" data-ok>${remove ? 'Remove PIN' : 'Save'}</button></div></div>`, { size: 'small' });
    const inputs = $$('input', card), err = $('.form-error', card), okBtn = $('[data-ok]', card);
    const v = (f) => { const i = $(`[data-f="${f}"]`, card); return i ? i.value.trim() : ''; };
    const fail = (msg, f) => { err.textContent = msg; err.classList.remove('hidden'); const i = $(`[data-f="${f}"]`, card); if (i) { i.focus(); i.select(); } };
    let busy = false;
    const submit = async () => {
      if (busy) return;
      if (has && !v('cur')) return fail('Enter your current PIN.', 'cur');
      if (!remove && !/^\d{4,8}$/.test(v('n1'))) return fail('Use 4 to 8 digits.', 'n1');
      if (!remove && v('n1') !== v('n2')) return fail('The two PINs are not the same.', 'n2');
      busy = true; okBtn.disabled = true;
      try {
        const r = await orbyt.setPin({ current: v('cur'), next: remove ? '' : v('n1') });
        S.par.hasPin = !!r.hasPin; S.unlocked = false;
        if (!r.hasPin) await clearLocks();
        applyFilters();
        if (card.isConnected) closeModal();
        toast(r.hasPin ? 'PIN saved.' : 'PIN removed.');
        if (live) { live.redraw('parental'); focusOn($('#s-pin', live.root)); }
      } catch (e) { busy = false; okBtn.disabled = false; if (card.isConnected) fail(e.message, /current/i.test(e.message) ? 'cur' : 'n1'); }
    };
    $('[data-x]', card).onclick = closeModal;
    okBtn.onclick = submit;
    // Enter walks through the fields and saves from the last one
    card.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
      e.preventDefault();
      const next = inputs.slice(inputs.indexOf(e.target) + 1).find((i) => !i.value);
      if (next) next.focus(); else submit();
    });
  }

  // ---------- Recordings ----------
  function recordingsSection(box) {
    const where = row('Where recordings are saved', 'Recordings are ordinary video files, so other programs can play them too.', { wide: true, keys: 'folder directory path disk drive map opnamemap schijf opslag locatie' });
    const path = h('<code class="set-path skel" translate="no">C:\\Users\\…\\Videos\\Orbyt</code>');   // a line the size of a path while it loads
    where.ctl.append(btn('Open folder', () => orbyt.openRecordings().catch((e) => toast(e.message, true))));
    where.more().append(path);
    orbyt.recordings().then((r) => {
      if (!box.isConnected) return;
      path.classList.remove('skel'); path.textContent = r.dir || ''; path.title = r.dir || '';
    }).catch(() => {
      if (!box.isConnected) return;
      path.remove(); where.say('Orbyt could not find out where recordings are saved just now. Open the folder to see it.', 'bad');
    });
    const rows = [where];
    if (hasKind('live')) {
      const all = row('Your recordings', 'Watch what you recorded, and see what is planned.', { keys: 'recorded planned schedule dvr opgenomen gepland' });
      all.ctl.append(btn('Open Recordings', () => go('recordings')));
      rows.push(all);
    }
    const n = S.reminders.length;
    const rem = row('Reminders', n === 1 ? '1 programme is coming up.' : n ? `${n} programmes are coming up.` : 'Set a reminder in the TV guide or on a channel page, and Orbyt tells you when the programme starts.', { keys: 'remind alarm notification herinnering melding' });
    rem.ctl.append(btn('Show reminders', () => openReminders()));
    const tip = row('Never miss a planned recording', 'A planned recording only happens while Orbyt is running, so let Orbyt start with Windows.', { keys: 'schedule background start planning achtergrond' });
    tip.ctl.append(btn('Start-up settings', () => live && live.open('startup', { focus: true })));
    box.append(group(...rows), group(rem, tip));
  }

  // ---------- TV mode and phone remote ----------
  function tvSection(box) {
    const tv = row('TV mode', 'Bigger text and full screen, and you move through everything with the arrow keys, a remote or a gamepad. F10 switches it on and off.', { keys: 'couch sofa big screen 10-foot remote f10 bank groot scherm afstandsbediening' });
    const start = btn(S.settings.tvMode ? 'Leave TV mode' : 'Start TV mode', () => setTvMode(!S.settings.tvMode).catch((e) => toast(e.message, true)), 'primary');
    start.id = 's-tv';   // features/tvmode.js keeps this button's text right
    tv.ctl.append(start);
    const remote = switchRow('Phone remote', 'Use your phone as a remote control over your own Wi-Fi. Nothing goes through the internet.', { on: !!S.settings.remote, keys: 'qr mobile smartphone wifi telefoon mobiel code',
      save: async (v, r) => {
        try { await orbyt.setRemote(v); }
        catch (e) { if (v) await orbyt.setRemote(false).catch(() => {}); S.settings.remote = false; throw e; }   // it could not start: leave it off
        S.settings.remote = !!v;
        if (!r.isConnected) return;
        if (v) r.more().replaceChildren(el('div', 'set-qr-wait skel'));
        await drawRemote(r.more());
      } });
    const qr = remote.more();
    qr.id = 's-remote-box';
    if (S.settings.remote) { qr.append(el('div', 'set-qr-wait skel')); drawRemote(qr).catch(() => {}); }
    box.append(group(tv), group(remote), cap('With a gamepad'), keyTable(PAD_KEYS, 'gamepad controller xbox playstation joystick buttons knoppen', 'wide'));
  }

  // ---------- Start-up ----------
  function startupSection(box) {
    const s = S.settings;
    // both switches show what the main process says is true, not what was clicked
    const paint = (r) => {
      S.settings.autoStart = !!r.autoStart; S.settings.keepInTray = !!r.keepInTray;
      auto.set(r.autoStart);
      tray.set(r.autoStart || r.keepInTray); tray.enable(!r.autoStart);
      tray.say(r.autoStart ? 'Always on while Orbyt starts with Windows: closing the window hides Orbyt next to the clock.' : 'Closing the window hides Orbyt next to the clock instead of quitting; right-click its icon there to quit.');
    };
    const auto = switchRow('Start with Windows', 'Orbyt starts quietly next to the clock when you turn on your PC, so planned recordings always happen.', { on: !!s.autoStart, keys: 'boot login autostart startup opstarten automatisch starten',
      save: async (v) => { const r = await orbyt.setStartup({ autoStart: v }); paint(r); if (v && !r.packaged) toast('Saved. (Starting with Windows only works in the installed app.)'); } });
    const tray = switchRow('Keep running when you close the window', '', { on: !!(s.autoStart || s.keepInTray), keys: 'tray background minimise minimize quit systeemvak achtergrond afsluiten minimaliseren',
      save: async (v) => { paint(await orbyt.setStartup({ keepInTray: v })); } });
    paint({ autoStart: s.autoStart, keepInTray: s.keepInTray });
    box.append(group(auto, tray), group(
      switchRow('Start on the last channel', 'Orbyt opens straight on the channel you watched last, like a TV.', { on: !!s.startLast, keys: 'resume continue hervatten laatste zender verdergaan', save: (v) => saveShow('startLast', v) })));
  }

  // ---------- Film information and subtitles online ----------
  function onlineSection(box) {
    const key = (label, text, k, placeholder, url, keys) => {
      const r = textRow(label, text, { secret: true, value: S.settings[k] || '', placeholder, keys, save: (v) => saveShow(k, v) });
      const get = btn('Get a free key', () => orbyt.openExternal(url).catch((e) => toast(e.message, true)), 'ghost');
      get.insertAdjacentHTML('beforeend', IC.out);
      get.title = 'Opens in your browser';
      r.ctl.append(get);
      return r;
    };
    box.append(group(
      key('Film and series details', 'Posters, the story, the cast and a rating from TMDB, for films your provider says little about.', 'tmdbKey', 'TMDB key', 'https://www.themoviedb.org/settings/api',
        'tmdb themoviedb poster plot cast rating metadata api key sleutel filminformatie beschrijving'),
      key('Subtitles from the internet', 'Finds subtitles on OpenSubtitles while you watch: press A in the player and choose Search online.', 'osKey', 'OpenSubtitles key', 'https://www.opensubtitles.com/consumers',
        'opensubtitles subs srt download api key sleutel ondertitels ondertiteling')),
      note('Both services are free for personal use and ask you to make an account first.'));
  }

  // ---------- Backup ----------
  function backupSection(box) {
    const make = row('Make a backup', 'Your favourites, lists, watch progress and settings for every account, in one file.', { keys: 'export save copy move new pc exporteren kopie verhuizen' });
    make.ctl.append(btn('Make a backup', () => backupNow(), 'primary'));
    const back = row('Restore a backup', 'Puts back what is in a backup file; it replaces the favourites, lists and settings that are here now.', { keys: 'import restore terugzetten herstellen importeren' });
    back.ctl.append(btn('Restore…', async () => {
      // a backup can carry another PIN, or none: someone who may not change the lock may not replace it either
      if (S.par.hasPin && !(await pinPrompt('Parental control', 'Enter your PIN to restore a backup.'))) return;
      restoreBackup();
    }));
    box.append(group(make, back));
  }

  // ---------- Advanced ----------
  function advancedSection(box) {
    const s = S.settings;
    const missing = alertBox('Orbyt cannot find its video player', 'Nothing can play until it is found. Install Orbyt again, or fill in below where mpv.exe is on this PC.', 'set-mpv');
    missing.dataset.keys = 'mpv player speler error fout';
    missing.classList.toggle('hidden', !live || live.mpvFound !== false);
    const recent = S.user && S.user.recent ? chansOf(S.user.recent)[0] : null;
    const ch = recent || (S.lists.live && S.lists.live[0]) || null;
    const speed = row('Test a stream', ch ? 'Measures how fast and how steadily a channel comes in, so you can tell whether stutter comes from your provider or from your own connection.' : 'There is no live channel in this account to test.',
      { keys: 'speed test slow stutter buffering snelheid traag haperen bufferen' });
    const test = h('<button class="btn small set-test" type="button"><span>Test</span><span class="nm" translate="no"></span></button>');
    if (ch) { const nm = $('.nm', test); nm.textContent = ch.name; nm.title = ch.name; test.onclick = () => speedTest(ch); } else { $('.nm', test).remove(); test.disabled = true; }
    speed.ctl.append(test);
    box.append(missing,
      group(
        choiceRow('Stream format for live TV', 'MPEG-TS works best with most providers; try HLS when channels stutter or will not start.', { note: true, value: s.liveFormat === 'm3u8' ? 'm3u8' : 'ts', options: [['ts', 'MPEG-TS'], ['m3u8', 'HLS']],
          raw: true, keys: 'ts hls m3u8 mpegts container formaat', save: (v) => savePlay('liveFormat', v) }),
        choiceRow('Buffer', 'How much video Orbyt keeps ready: a bigger buffer rides out an unsteady connection and uses more memory.', { note: true, value: +s.bufferMB, options: [[256, '256 MB'], [512, '512 MB'], [1024, '1 GB']],
          raw: true, keys: 'cache memory stutter buffering geheugen haperen', save: (v) => savePlay('bufferMB', v) }),
        speed),
      group(
        textRow('User agent', 'The name Orbyt gives when it asks your provider for a stream; fill it in only when your provider tells you to.', { note: true, value: s.userAgent || '', placeholder: 'Leave empty for the usual one',
          keys: 'useragent header browser identify', save: (v) => savePlay('userAgent', v) }),
        textRow('Where mpv.exe is', 'Orbyt brings its own video player (mpv); give the full path only when you want it to use another one.', { note: true, value: s.mpvPath || '', placeholder: 'C:\\…\\mpv.exe',
          keys: 'mpv path player location pad speler locatie', save: async (v) => {
            await savePlay('mpvPath', v);
            const r = await orbyt.getSettings().catch(() => null);
            if (r && live) live.mpv(r.mpvFound);
          } })));
  }

  // ---------- About and updates ----------
  function aboutSection(box) {
    const info = orbyt.appInfo();
    info.catch(() => {});
    const openAt = (get) => async () => { try { await orbyt.openExternal(get(await info)); } catch (e) { toast(e.message, true); } };
    const card = h('<div class="set-group set-about" data-find data-keys="version versie"><span class="logo big" aria-hidden="true"></span><div><b><span translate="no">Orbyt</span><span class="ver skel" translate="no">0.0.0</span></b><span>Free and open source. Made with care, kept alive by people like you.</span></div></div>');
    const upd = row('Updates', updateText(S.update), { keys: 'update version new release versie nieuw bijwerken' });
    upd.txt.id = 's-upd';   // features/updates.js writes the state of an update into these two
    const check = btn('Check now', async () => {
      if (S.update && S.update.status === 'ready') return orbyt.installUpdate().catch((e) => toast(e.message, true));
      renderUpdateRow({ status: 'checking' });
      try { renderUpdateRow(await orbyt.checkUpdate()); } catch { renderUpdateRow({ status: 'error' }); }
    });
    check.id = 's-upd-btn';
    check.setAttribute('aria-describedby', 's-upd');
    // the same as renderUpdateRow, for when this section is drawn before it is on the page
    const paint = (u) => {
      upd.txt.textContent = updateText(u);
      check.textContent = u && u.status === 'ready' ? 'Restart & update' : 'Check now';
      check.disabled = !!u && (u.status === 'checking' || u.status === 'downloading');
      check.classList.toggle('primary', !!u && u.status === 'ready');
    };
    paint(S.update);
    upd.ctl.append(check);
    const give = row('Support Orbyt', 'Orbyt is free. If you enjoy it, you can help keep it going.', { keys: 'donate sponsor gift money doneren steunen bijdrage' });
    const heart = h('<button class="btn small sponsor" type="button"><svg viewBox="0 0 24 24" width="16" height="16"><path fill="currentColor" stroke="none" d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 4.5 6.7 4.5c2.1 0 3.6 1.2 4.3 2.4h2c.7-1.2 2.2-2.4 4.3-2.4 3.7 0 5.8 3.9 4.3 7.3C19.5 16.4 12 21 12 21z"/></svg><span>Sponsor Orbyt</span></button>');
    heart.onclick = openAt((i) => i.sponsor);
    give.ctl.append(heart);
    const help = row('Help and source code', 'Orbyt is open source. Found a problem, or missing something? Tell us on GitHub.', { keys: 'bug issue feedback github code open source probleem fout melden' });
    const gh = btn('GitHub', openAt((i) => i.repo), 'ghost'), bug = btn('Report a problem', openAt((i) => i.repo + '/issues/new/choose'), 'ghost');
    gh.setAttribute('translate', 'no');
    help.ctl.append(gh, bug);
    box.append(card, group(upd), group(give, help));
    info.then((i) => {
      if (!box.isConnected) return;
      const ver = $('.ver', card);
      ver.classList.remove('skel'); ver.textContent = i.version;
      if (i.update && !(S.update && S.update.status && S.update.status !== 'idle')) { S.update = i.update; paint(i.update); }
    }).catch(() => { const ver = $('.ver', card); if (ver) ver.remove(); });
  }

  // ---------- the screen ----------
  function Settings() {
    const root = h(`<div class="view set">
      <aside class="set-side">
        <div class="set-side-head"><h2>Settings</h2>
          <div class="search-field set-search">${I.search}<input type="text" placeholder="Search settings" aria-label="Search settings" spellcheck="false" autocomplete="off"><button class="set-clear hidden" type="button" title="Clear search" aria-label="Clear search">${I.x}</button></div>
        </div>
        <div class="set-nav scroll" role="tablist" aria-label="Settings" aria-orientation="vertical"></div>
      </aside>
      <div class="set-main scroll fade-top"><div class="set-col">
        <div class="set-none hidden" role="status"><span class="set-none-ic" aria-hidden="true">${I.search}</span><b>Nothing found</b><p></p><button class="btn small" type="button">Clear search</button></div>
      </div></div></div>`);
    const nav = $('.set-nav', root), main = $('.set-main', root), col = $('.set-col', root), none = $('.set-none', root);
    const input = $('.set-search input', root), clear = $('.set-clear', root);
    const stacked = matchMedia('(max-width: 780px)');   // the sections sit above the content, in one row
    let alive = true, cur = null, query = '';

    // one tab and one pane per section, in the order the registry gives
    const seen = new Set();
    const secs = [...SETTINGS].filter((d) => d && d.id && typeof d.render === 'function' && may('settings', d.id) && !seen.has(d.id) && seen.add(d.id))
      .sort((a, b) => (a.order ?? 50) - (b.order ?? 50)).map((def, i) => {
        const icon = def.icon || I.sliders, title = String(def.title || def.id);
        const tab = h(`<button class="set-tab" type="button" role="tab" id="set-tab-${i}" aria-controls="set-sec-${i}" aria-selected="false">${icon}<span class="t"></span><span class="n" aria-hidden="true"></span></button>`);
        tab.dataset.sec = def.id;
        $('.t', tab).textContent = title;
        const pane = h(`<section class="set-sec hidden" role="tabpanel" id="set-sec-${i}" aria-labelledby="set-tab-${i}"><header class="set-head"><span class="set-ic" aria-hidden="true">${icon}</span>
          <div class="set-ttl"><h3></h3><p></p></div><button class="btn small ghost set-go" type="button">Open this section</button></header><div class="set-body"></div></section>`);
        $('h3', pane).textContent = title;
        pane.dataset.sec = def.id;
        const lead = $('.set-ttl p', pane);
        if (def.lead) lead.textContent = def.lead; else lead.remove();
        nav.append(tab); col.insertBefore(pane, none);
        return { def, tab, pane, body: $('.set-body', pane), done: false };
      });
    const find = (id) => secs.find((s) => s.def.id === id);
    // a section is built the first time it is needed
    const draw = (s) => {
      if (s.done) return;
      s.done = true;
      try { s.def.render(s.body); }
      catch (e) {
        console.error(e);
        s.body.replaceChildren(alertBox('This section could not be shown', 'Go to another screen and come back. If it keeps happening, report it under About and updates.'));
      }
      // Rows that features add to this section (addSettingsRows in core/ui.js) come after its own, built with the same parts.
      const ui = { row, switchRow, choiceRow, textRow, pickRow, group, cap, note };
      // In Playback they go above the long lists of keys, which stay at the end.
      const before = s.body.querySelector('#set-keys');
      for (const r of SETTINGS_ROWS.filter((x) => x.section === s.def.id).sort((a, b) => a.order - b.order)) {
        try { for (const part of [].concat(r.build(ui) || [])) if (part) { if (before) before.before(part); else s.body.append(part); } }
        catch (e) { console.error('settings rows for ' + s.def.id, e); }
      }
    };
    // In TV mode every tab can be reached from the rail; with a keyboard, Tab stops once at the list and the arrows do the rest.
    const sync = () => { const tv = navOn(); for (const s of secs) s.tab.tabIndex = tv || s === cur ? 0 : -1; };
    // In a small window the list is longer than the screen: the open section stays in sight, clear of the soft edge.
    const reveal = (t) => {
      const a = t.getBoundingClientRect(), b = nav.getBoundingClientRect();
      if (!b.width || !b.height) return;
      if (stacked.matches) nav.scrollLeft += a.left < b.left + 12 ? a.left - b.left - 12 : a.right > b.right - 44 ? a.right - b.right + 44 : 0;
      else nav.scrollTop += a.top < b.top + 4 ? a.top - b.top - 4 : a.bottom > b.bottom - 32 ? a.bottom - b.bottom + 32 : 0;
    };
    const open = (id, o = {}) => {
      const s = find(id) || secs[0];
      if (!s) return;
      const again = s === cur;
      cur = s; S.settingsSection = s.def.id;
      draw(s);
      for (const x of secs) {
        x.tab.classList.toggle('active', x === s); x.tab.setAttribute('aria-selected', x === s ? 'true' : 'false');
        if (!query) x.pane.classList.toggle('hidden', x !== s);
      }
      sync();
      if (!query && !(again && o.quiet)) { s.pane.classList.remove('in'); void s.pane.offsetWidth; s.pane.classList.add('in'); main.scrollTop = 0; }
      // Appearance shows the room at full strength, so a theme can be judged; everywhere else the light steps back.
      setRoom(s.def.id === 'appearance' ? undefined : 'calm');
      if (o.focus) focusOn(s.tab);
      reveal(s.tab);
    };

    // ---------- search ----------
    const lit = (words) => {
      if (!window.CSS || !CSS.highlights || typeof Highlight !== 'function') return;
      CSS.highlights.delete('set-hit');
      if (!words.length) return;
      const ranges = [];
      for (const n of $$('.set-sec:not(.hidden) .set-row:not(.miss), .set-sec:not(.hidden) [data-find]:not(.miss), .set-sec:not(.hidden) .set-head h3', main)) {
        const walk = document.createTreeWalker(n, NodeFilter.SHOW_TEXT);
        for (let t = walk.nextNode(); t; t = walk.nextNode()) {
          const raw = t.nodeValue;
          if (!raw.trim()) continue;
          // norm() can make a text shorter or longer (accents, ß), so remember where each letter came from
          let flat = '';
          const at = [];
          for (let i = 0; i < raw.length; i++) { const c = norm(raw[i]); for (let j = 0; j < c.length; j++) at.push(i); flat += c; }
          for (const w of words) for (let i = flat.indexOf(w); i >= 0; i = flat.indexOf(w, i + w.length)) {
            const r = new Range();
            r.setStart(t, at[i]); r.setEnd(t, at[i + w.length - 1] + 1);
            ranges.push(r);
          }
        }
      }
      if (ranges.length) CSS.highlights.set('set-hit', new Highlight(...ranges));
    };
    // Shows the rows that match in every section, or everything again when the field is empty.
    const filter = () => {
      const words = norm(query).split(/\s+/).filter(Boolean), on = words.length > 0;
      root.classList.toggle('searching', on);
      let fresh = false;
      if (on) for (const s of secs) if (!s.done) { draw(s); fresh = true; }
      // A word is found when it is anywhere in the text you can see, or starts one of the extra search words.
      const lookIn = (text, keys) => { const t = norm(text || ''), k = norm(keys || '').split(/\s+/).filter(Boolean); return (w) => t.includes(w) || k.some((x) => x.startsWith(w)); };
      // a row that is switched off inside its section (the "Other…" codes, a warning that does not apply) is not there to find
      const shown = (n, top) => { for (let p = n; p && p !== top; p = p.parentElement) if (p.classList.contains('hidden')) return false; return true; };
      let total = 0;
      for (const s of secs) {
        const all = $$('.set-row, [data-find]', s.body), items = all.filter((n) => shown(n, s.body));
        let hits = [], show = false;
        if (on) {
          const title = String(s.def.title || ''), lead = String(s.def.lead || '');
          const own = lookIn([title, T(title), lead, T(lead)].join(' '), s.def.keywords);
          const has = new Map(items.map((n) => [n, lookIn(n.textContent, n.dataset.keys)]));
          hits = items.filter((n) => words.every(has.get(n)));
          // "advanced buffer": some words name the section, the rest the row
          if (!hits.length) hits = items.filter((n) => words.some(has.get(n)) && words.every((w) => has.get(n)(w) || own(w)));
          // the section itself is what was searched for: show all of it
          if (!hits.length && words.every(own)) { hits = items; show = true; }
          show = show || hits.length > 0;
        }
        const keep = new Set(hits);
        for (const n of all) n.classList.toggle('miss', on && items.includes(n) && !keep.has(n));
        for (const g of $$('.set-group', s.body)) if (!g.matches('[data-find]')) g.classList.toggle('miss', on && !hits.some((n) => g.contains(n)));
        // a caption stays only while something under it does
        for (const c of $$('.set-cap', s.body)) {
          let any = false;
          for (let n = c.nextElementSibling; n && !any && !n.classList.contains('set-cap'); n = n.nextElementSibling) any = hits.some((x) => n === x || n.contains(x));
          c.classList.toggle('miss', on && !any);
        }
        s.pane.classList.toggle('hidden', on ? !show : s !== cur);
        s.tab.classList.toggle('dim', on && !show);
        $('.n', s.tab).textContent = on && hits.length ? String(hits.length) : '';
        total += show ? Math.max(1, hits.length) : 0;
      }
      none.classList.toggle('hidden', !on || total > 0);
      if (on && !total) $('p', none).textContent = `No setting matches “${query}”.`;
      lit(on ? words : []);
      const first = on && secs.find((s) => !s.tab.classList.contains('dim'));
      if (first) reveal(first.tab);   // in a short list, the first section with a match is in sight
      // text that was only just drawn is translated a moment later: look again once it has settled
      if (fresh) setTimeout(() => { if (alive && query) filter(); }, 0);
    };
    const endSearch = (id, o) => { input.value = ''; query = ''; clear.classList.add('hidden'); filter(); open(id || (cur && cur.def.id), o); };
    const firstControl = () => $$('button, input, select, textarea, a[href], [tabindex]', query ? main : cur.pane)
      .find((n) => !n.disabled && n.tabIndex !== -1 && n.offsetParent !== null && !n.closest('.set-head')) || null;
    input.addEventListener('input', () => {
      const before = query;
      query = input.value.trim();
      clear.classList.toggle('hidden', !input.value);
      if (query === before) return;
      if (!query) return endSearch(null, { quiet: true });
      filter();
      main.scrollTop = 0;
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && input.value) { e.preventDefault(); e.stopPropagation(); endSearch(null, { quiet: true }); }
      // TV mode: Esc (B on a gamepad) in the empty field goes back to the menu on the left, as it does everywhere else
      else if ((e.key === 'Escape' || (e.key === 'Backspace' && e.pad)) && !input.value && navOn()) { e.preventDefault(); e.stopPropagation(); focusOn($('#rail [data-view="settings"]') || $('#rail button')); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); focusOn((query && secs.find((s) => !s.tab.classList.contains('dim')) || cur).tab); }
      else if (e.key === 'Enter') { e.preventDefault(); const c = firstControl(); if (c) focusOn(c); }
    });
    clear.onclick = () => { endSearch(null, { quiet: true }); focusOn(input); };
    $('button', none).onclick = () => { endSearch(null, { quiet: true }); focusOn(input); };
    col.addEventListener('click', (e) => { const b = e.target.closest('.set-go'); if (b) endSearch(secs.find((s) => s.pane.contains(b)).def.id, { focus: true }); });

    // ---------- the list of sections: mouse, keyboard, remote ----------
    nav.addEventListener('click', (e) => {
      const t = e.target.closest('.set-tab');
      if (!t) return;
      if (query) endSearch(t.dataset.sec, { focus: true }); else open(t.dataset.sec, { quiet: true });
    });
    let pointing = false;
    nav.addEventListener('pointerdown', () => { pointing = true; setTimeout(() => { pointing = false; }, 500); }, true);
    nav.addEventListener('focusin', (e) => {
      const t = e.target.closest('.set-tab');
      if (!t || pointing || query || t === cur.tab) return;
      // Coming from outside the list (the rail, the content), TV mode picks the nearest tab: go to the open one instead.
      if (!nav.contains(e.relatedTarget)) { focusOn(cur.tab); return; }
      open(t.dataset.sec);   // with the keyboard, the section follows the tab in focus
    });
    // In TV mode the arrows stay inside the section. TV mode itself jumps to whatever is nearest on the whole screen,
    // which at the end of a section is the list on the left. Here: Up and Down walk the controls, and where there is
    // nothing left to stop on (the lists of keys) the page scrolls on; Left and Right move inside a row, and Left
    // from the first control goes back to the section's place in the list. Only Up from the very top leaves.
    main.addEventListener('keydown', (e) => {
      const dir = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }[e.key];
      if (!dir || !(navOn() || e.pad) || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey) return;
      const from = document.activeElement;
      if (!from || !main.contains(from)) return;
      const flat = dir === 'left' || dir === 'right';
      if (flat && !e.pad && /^(INPUT|TEXTAREA|SELECT)$/.test(from.tagName)) return;   // the arrows move the text cursor
      const a = from.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
      // the nearest control in that direction, judged as TV mode does, but only among these
      const nearest = (scope) => {
        let best = null, least = Infinity;
        for (const n of navCands(scope)) {
          if (n === from || n.contains(from) || from.contains(n)) continue;
          const b = n.getBoundingClientRect(), bx = b.left + b.width / 2, by = b.top + b.height / 2;
          if (dir === 'down' ? by <= ay + 2 : dir === 'up' ? by >= ay - 2 : dir === 'right' ? bx <= ax + 2 : bx >= ax - 2) continue;
          const ahead = dir === 'down' ? b.top - a.bottom : dir === 'up' ? a.top - b.bottom : dir === 'right' ? b.left - a.right : a.left - b.right;
          const aside = flat ? Math.max(0, b.top - a.bottom, a.top - b.bottom) : Math.max(0, b.left - a.right, a.left - b.right);
          const far = Math.max(-8, ahead) + aside * 4 + Math.abs(flat ? by - ay : bx - ax) * 0.05;
          if (far < least) { least = far; best = n; }
        }
        return best;
      };
      if (flat) {
        const to = nearest(from.closest('.set-row, .set-cat, .set-head') || from.parentElement);
        e.preventDefault();
        if (to) navFocus(to);
        else if (dir === 'left' && !stacked.matches) focusOn((secs.find((s) => s.pane.contains(from)) || cur).tab);
        return;
      }
      const to = nearest(main);
      if (to) { e.preventDefault(); navFocus(to); return; }
      const room = dir === 'down' ? main.scrollHeight - main.clientHeight - main.scrollTop : main.scrollTop;
      if (room > 1) {
        e.preventDefault();
        const calm = document.documentElement.dataset.lite === '1' || matchMedia('(prefers-reduced-motion: reduce)').matches;
        main.scrollBy({ top: (dir === 'down' ? 1 : -1) * Math.round(main.clientHeight * 0.6), behavior: calm ? 'auto' : 'smooth' });
      } else if (dir === 'down') e.preventDefault();   // the end of the section: stay where you are
    });
    nav.addEventListener('keydown', (e) => {
      const tabs = secs.map((s) => s.tab), i = tabs.indexOf(e.target.closest('.set-tab'));
      if (i < 0 || e.ctrlKey || e.altKey || e.metaKey) return;
      const flat = stacked.matches;
      let to;
      if (e.key === (flat ? 'ArrowRight' : 'ArrowDown')) to = tabs[i + 1] || tabs[i];
      else if (e.key === (flat ? 'ArrowLeft' : 'ArrowUp')) to = tabs[i - 1] || (flat ? tabs[i] : input);
      else if (e.key === 'Home') to = tabs[0];
      else if (e.key === 'End') to = tabs[tabs.length - 1];
      else if (e.key === (flat ? 'ArrowDown' : 'ArrowRight')) to = firstControl() || tabs[i];
      else return;
      e.preventDefault();   // TV mode's own arrow keys stay out of this
      if (to !== tabs[i]) focusOn(to);
    });

    const view = {
      root, open, sync,
      mpvFound: undefined,
      // draw one section again after something in it changed
      redraw(id) { const s = find(id); if (!s || !s.done) return; s.done = false; s.body.replaceChildren(); draw(s); if (query) filter(); },
      refilter() { if (query) filter(); },
      // is the video player there? Advanced shows it, and its tab carries a dot
      mpv(found) {
        view.mpvFound = !!found;
        const adv = find('advanced');
        if (adv) { adv.tab.classList.toggle('alert', !found); const a = $('.set-mpv', adv.body); if (a) a.classList.toggle('hidden', !!found); }
        if (query) filter();
      },
    };
    live = view;
    onLeave(() => { alive = false; if (live === view) live = null; if (window.CSS && CSS.highlights) CSS.highlights.delete('set-hit'); });
    open(S.settingsSection);
    requestAnimationFrame(() => { if (alive && cur) reveal(cur.tab); });   // once the screen is on the page and has its size
    orbyt.getSettings().then((r) => { if (alive && r) view.mpv(r.mpvFound); }).catch(() => {});
    return root;
  }

  // ---------- the sections of this file ----------
  const SECTIONS = [
    ['account', 'Account', I.user, 10, accountSection, 'The account that is open now, and the others you have added.', 'provider subscription login server playlist expires aanbieder abonnement inloggen verloopt'],
    ['appearance', 'Appearance', IC.palette, 20, appearanceSection, 'Colours, light and how much moves on the screen.', 'theme colour color look dark black oled effects blur uiterlijk thema kleur donker zwart effecten'],
    ['playback', 'Playback', I.film, 30, playbackSection, 'How the picture is played, and the keys that work while you watch.', 'player video picture quality keys shortcuts speler beeld kwaliteit toetsen sneltoetsen afspelen'],
    ['language', 'Language and subtitles', IC.speech, 40, languageSection, 'The language of Orbyt, and the languages you prefer while watching.', 'language taal english nederlands dutch audio sound subtitles ondertitels ondertiteling geluid'],
    ['lists', 'Lists and categories', I.list, 50, listsSection, 'What shows up in your lists of channels, films and series.', 'channels categories countries hidden refresh names duplicates zenders categorieën landen verborgen vernieuwen namen'],
    ['parental', 'Parental control', I.lock, 60, parentalSection, 'Keep the categories you choose behind a PIN.', 'pin lock adult kids child children ouderlijk toezicht pincode slot vergrendelen kinderen volwassenen'],
    ['recordings', 'Recordings', I.rec, 70, recordingsSection, 'Where recordings go, and the reminders you have set.', 'record recordings folder reminders opnames opnemen map herinneringen'],
    ['tv', 'TV mode and phone remote', I.tv, 80, tvSection, 'Orbyt from the sofa: with a remote, a gamepad or your phone.', 'tv mode remote phone gamepad controller couch tv-modus afstandsbediening telefoon bank'],
    ['startup', 'Start-up', IC.power, 90, startupSection, 'What Orbyt does when your PC starts, and when you close its window.', 'startup start windows boot tray background opstarten achtergrond systeemvak klok'],
    ['online', 'Film information and subtitles online', IC.globe, 100, onlineSection, 'Optional. With a free key of your own, Orbyt fills in missing film details and finds subtitles. Your keys stay on this PC and only go to the service they belong to.',
      'tmdb opensubtitles key keys api poster subtitles online internet sleutel sleutels filminformatie ondertitels'],
    ['backup', 'Backup', IC.save, 110, backupSection, 'Keep your favourites, lists and settings safe, or take them to another PC.', 'backup restore export import move back-up terugzetten verhuizen kopie'],
    ['advanced', 'Advanced', I.sliders, 900, advancedSection, 'Leave these as they are unless something does not play well. Each one says when it helps.', 'advanced technical expert buffer format user agent mpv stream geavanceerd technisch'],
    ['about', 'About and updates', I.info, 1000, aboutSection, '', 'about version update sponsor github help bug over versie bijwerken steunen probleem'],
  ];
  for (const [id, title, icon, order, render, lead, keywords] of SECTIONS) addSettings({ id, title, icon, order, keywords, lead, render });

  // After a change of language Orbyt reloads: come back to where that was done, so you see what it did.
  try {
    const back = sessionStorage.getItem('orbyt-settings-back');
    if (back) { sessionStorage.removeItem('orbyt-settings-back'); S.view = 'settings'; S.settingsSection = back; }
  } catch {}
  // When TV mode goes on or off, the list of sections changes how it is reached.
  orbyt.on('tv:mode', () => { if (live) live.sync(); });

  return {
    Settings, pinSetup,
    // the hidden and the locked categories in one box, as older code expects it
    renderHidden(box) { const a = el('div'), b = el('div'); box.replaceChildren(a, b); drawCats(a, 'hidden'); drawCats(b, 'locked'); },
    view: () => live,
  };
})();
// The names the rest of Orbyt calls.
function Settings() { return settingsParts.Settings(); }
function pinSetup(remove) { return settingsParts.pinSetup(remove); }
function renderHidden(box) { return settingsParts.renderHidden(box); }
