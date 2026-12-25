'use strict';
// ---------- starting up, the sign-in screen and the loading screen ----------
// Signing in and loading share one picture: the Orbyt mark with what it brings you circling around it (the sky).
// It sits at the left while you sign in, glides to the middle while your lists load, and every planet lights up
// when its list is in.

const LOGIN_ICON = {
  live: '<svg viewBox="0 0 24 24"><rect x="3" y="7" width="18" height="13" rx="2.5"/><path d="m8 3 4 4 4-4"/></svg>',
  guide: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M3 9h18M8 9v11M12.5 13h5M12.5 16.5h3"/></svg>',
  series: '<svg viewBox="0 0 24 24"><rect x="2.5" y="7" width="19" height="13.5" rx="2.5"/><path d="M6.5 3.5h11M10 11l4.5 2.8-4.5 2.8z"/></svg>',
  server: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 7.5h.01M7 16.5h.01"/></svg>',
  eye: '<svg viewBox="0 0 24 24"><path d="M2.5 12C3.5 10.2 7 6 12 6s8.5 4.2 9.5 6c-1 1.8-4.5 6-9.5 6s-8.5-4.2-9.5-6z"/><circle cx="12" cy="12" r="2.8"/></svg>',
  paste: '<svg viewBox="0 0 24 24"><rect x="5" y="5" width="14" height="16" rx="2.5"/><path d="M9 5V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v1zM9 12h6M9 16h4"/></svg>',
  warn: '<svg viewBox="0 0 24 24"><path d="M12 4 2.8 19.5h18.4zM12 10v4.5M12 17v.01"/></svg>',
};

// ---------- the sky ----------
const Sky = {
  el: h(`<div id="sky" aria-hidden="true"><div class="sky-glow"></div><div class="sky-sys">
    <div class="sky-ring r0"><i class="moon"></i></div>
    ${[['r1', 'live', 'channels'], ['r2', 'vod', 'movies'], ['r3', 'series', 'series'], ['r2 b', 'guide', 'TV guide']].map(([r, k, label]) => `<div class="sky-ring ${r}" data-k="${k}"><div class="planet"><span class="ball">${{ live: LOGIN_ICON.live, vod: I.film, series: LOGIN_ICON.series, guide: LOGIN_ICON.guide }[k]}</span><span class="cap"><b translate="no"></b><small>${label}</small></span></div></div>`).join('')}
    <div class="sky-mark"><span class="logo"></span></div>
  </div></div>`),
  deg: 0,
  // A small push: the planets move on to a next place, once.
  turn() { Sky.deg += 38; Sky.el.style.setProperty('--turn', Sky.deg + 'deg'); },
  // To the places where every planet and its label can be read, the short way round.
  home() {
    const drift = parseFloat(getComputedStyle(Sky.el).getPropertyValue('--drift')) || 0, now = Sky.deg + drift;
    Sky.deg = Math.ceil((now - 1) / 360) * 360 - drift;
    Sky.el.style.setProperty('--turn', Sky.deg + 'deg');
  },
  // The drift: one small step twice a second, and only while the sky is on screen. Not a CSS animation: that would work
  // out the whole sky again on every frame, also between two steps.
  drift: 0, timer: 0,
  run() {
    if (Sky.timer) return;
    Sky.timer = setInterval(() => {
      if (!$('#shell').classList.contains('hidden')) { clearInterval(Sky.timer); Sky.timer = 0; return; }
      if (document.hidden || calmMotion()) return;
      Sky.drift = (Sky.drift + .2) % 360; Sky.el.style.setProperty('--drift', Sky.drift.toFixed(1) + 'deg');
    }, 500);
  },
  // state: '' (resting), 'busy', 'done' or 'none' (your provider does not have it); text: how many
  set(kind, state, text) {
    const r = $(`[data-k="${kind}"]`, Sky.el); if (!r) return;
    r.dataset.state = state;
    $('.cap b', r).textContent = text || '';
  },
  reset() { for (const k of ['live', 'vod', 'series', 'guide']) Sky.set(k, ''); },
};
document.body.insertBefore(Sky.el, $('#top'));
Sky.reset();
// The small loader in index.html makes room for the sky: the mark is in the same spot, so nothing jumps.
$('#loading .orbit').replaceChildren();
$('#loading .loader-wrap').append(h('<div id="loading-sub"></div>'), h('<div id="loading-act"></div>'));
$('#loading-text').setAttribute('role', 'status');
// While your lists are fetched again a channel can go on playing in the corner; it steps aside when it would cover the words.
for (const id of ['text', 'sub', 'act']) $('#loading-' + id).dataset.covers = '';

// ---------- what did your provider give you? ----------
// Reads whatever was pasted (a link, an address, a whole message) and says what it is:
//   { kind: 'xtream' | 'm3u' | 'stalker' | null, server, username, password, url, epgUrl, portal, mac, file, why }
// kind is null when it cannot be told; why then says what it looks like ('guide', 'content', 'unclear').
function readAccess(text) {
  const raw = String(text || '').trim();
  if (!raw) return null;
  if (/^#EXT(M3U|INF)/i.test(raw)) return { kind: null, why: 'content' };
  const file = /^"?(?:file:\/{2,3})?([a-z]:[\\/][^"\n]+|\\\\[^"\n]+)"?$/i.exec(raw);
  if (file && !/\n/.test(raw)) return { kind: 'm3u', file: decodeSafe(file[1]) };
  const out = { kind: null };
  const mac = /(?:^|[^0-9a-f:])((?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2})(?![0-9a-f:])/i.exec(raw) || /\bmac\b[^0-9a-f\n]*([0-9a-f]{12})\b/i.exec(raw) || /\b(001a79[0-9a-f]{6})\b/i.exec(raw);
  if (mac) out.mac = mac[1].replace(/[^0-9a-f]/gi, '').toUpperCase().match(/../g).join(':');
  // "Username: abc", "wachtwoord = 123", also with the value on the next line, and "User abc" alone on its line.
  // The value runs to the next space: a password may hold any sign. Only what clearly belongs to the message around it goes.
  const USER = 'user\\s?-?_?name|user|login|gebruikers?naam|gebruiker|usuario|benutzername|utilisateur', PASS = 'pass\\s?word|passwort|pass|pwd|pw|wachtwoord|contraseña|mot de passe';
  const nextLabel = new RegExp(`^(?:${USER}|${PASS}|server|host|url|port|portal|link|mac)\\s*[:=]`, 'i'), glued = new RegExp(`[,;|](?:${USER}|${PASS}|server|host|url|port)\\s*[:=].*$`, 'i');
  const label = (names) => {
    for (const m of [...raw.matchAll(new RegExp(`(?:^|[\\s,;|*•(])(?:${names})[*_]*\\s*(?:[:=]|->|→)[*_]*\\s*(\\S+)`, 'gi')), ...raw.matchAll(new RegExp(`^[ \\t]*(?:${names})[ \\t]+(\\S+)[ \\t]*$`, 'gim'))]) {
      if (/^https?:/i.test(m[1]) || nextLabel.test(m[1])) continue;
      const more = /^[ \t]*\S/.test(raw.slice(m.index + m[0].length)); // "user: abc, pass: def" on one line
      const v = m[1].replace(glued, '').replace(more ? /[,;|]$/ : /$^/, '').replace(/^(["'`]|\*\*)(.+)\1$/, '$2');
      if (v) return v;
    }
    return '';
  };
  let user = label(USER), pass = label(PASS);
  // links first; without any, something that looks like an address
  let links = (raw.match(/https?:\/\/[^\s"'<>|]+/gi) || []).map((l) => l.replace(/[),.;]+$/, ''));
  if (!links.length) {
    const rest = raw.replace(mac ? mac[1] : '\u0000', ' ').replace(/\S+@\S+/g, ' '); // an e-mail address is not a server
    const bare = rest.match(/(?:^|[\s:=])((?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]+(?::\d{2,5})?(?:\/[^\s"'<>]*)?|(?:\d{1,3}\.){3}\d{1,3}(?::\d{2,5})?(?:\/[^\s"'<>]*)?|localhost(?::\d{2,5})(?:\/[^\s"'<>]*)?)(?=$|[\s,;])/i);
    if (bare) links = ['http://' + bare[1]];
  }
  const urls = links.map((l) => { try { return new URL(l); } catch { return null; } }).filter(Boolean);
  const isGuide = (u) => /\.xml(\.gz)?$/i.test(u.pathname) || /\/(xmltv|epg)(\.php)?$/i.test(u.pathname);
  const origin = (u) => `${u.protocol}//${u.host}`;

  // a link that carries its own user name and password
  for (const u of urls) {
    const q = (n) => u.searchParams.get(n);
    let who = q('username') && q('password') ? [q('username'), q('password')] : null;
    const p = /^\/(?:live|movie|series|playlist|get)\/([^/]+)\/([^/]+)(?:\/|$)/i.exec(u.pathname) || /^\/([^/]+)\/([^/]+)\/\d+(?:\.\w+)?$/.exec(u.pathname);
    if (!who && p) who = [decodeSafe(p[1]), decodeSafe(p[2])];
    if (who) return { ...out, kind: 'xtream', server: origin(u), username: who[0], password: who[1], full: true, list: /\/get\.php$|\.m3u8?$/i.test(u.pathname) ? u.href : '' };
  }
  const guide = urls.find(isGuide), main = urls.find((u) => !isGuide(u));
  if (!main && guide) return { ...out, why: 'guide', epgUrl: guide.href };
  if (!main) {
    if (out.mac) return { ...out, kind: 'stalker', portal: '' };
    if (user || pass) return { ...out, kind: 'xtream', server: '', username: user, password: pass };
    return { ...out, why: 'unclear' };
  }
  // "Port: 8080" on a line of its own
  const port = !main.port && /(?:^|[\s,;|])(?:port|poort|puerto)\s*[:=]?\s*(\d{2,5})(?!\S)/i.exec(raw);
  if (port) main.port = port[1];
  const path = main.pathname.replace(/\/+$/, '');
  // the address with a user name and a password behind or below it, without any words
  if (!user && !pass && !out.mac && !path && !main.search) {
    const loose = raw.split(/\s+/).filter(Boolean);
    if (loose.length === 3 && loose[0].toLowerCase().includes(main.hostname)) [, user, pass] = loose;
  }
  if (user && pass && !out.mac) return { ...out, kind: 'xtream', server: origin(main), username: user, password: pass, full: true };
  if (out.mac || /(^|\/)c(\/index\.html?)?$/i.test(path) || /stalker_portal|\/(portal|load)\.php$/i.test(path)) return { ...out, kind: 'stalker', portal: main.href.replace(/^(https?:\/\/[^/]+)\/$/, '$1') };
  if (/\.m3u8?$/i.test(path) || /[?&](type|output)=(m3u|ts|hls)/i.test(main.search) || path || main.search) return { ...out, kind: 'm3u', url: main.href, epgUrl: guide ? guide.href : '' };
  return { ...out, kind: 'xtream', server: origin(main), username: user, password: pass };
}
function decodeSafe(s) { try { return decodeURIComponent(s); } catch { return s; } }
const hostIn = (link) => { try { return new URL(/^https?:\/\//i.test(link) ? link : 'http://' + link).host; } catch { return String(link || ''); } };

// ---------- the sign-in screen ----------
const KINDS = {
  xtream: { tab: 'Xtream', name: 'an Xtream account', icon: LOGIN_ICON.server, amb: ['#7c6cff', '#2fd6f0', '#ff4d8c'],
    about: 'The most common kind. Your provider gave you a server address, a user name and a password.' },
  m3u: { tab: 'Playlist', name: 'a playlist', icon: I.list, amb: ['#22b8d8', '#4f8bff', '#35d79b'],
    about: 'One link or file with all your channels in it. It often ends in .m3u or .m3u8.' },
  stalker: { tab: 'Portal', name: 'a portal', icon: LOGIN_ICON.live, amb: ['#e58a3c', '#ff4d8c', '#7c6cff'],
    about: 'Made for set-top boxes. Your provider gave you an address and uses a MAC address to recognise you.' },
};
const field = (name, label, attrs, extra = '') => `<div class="si-f hidden" data-f="${name}"><label for="si-${name}">${label}</label><div class="si-in"><input class="input" id="si-${name}" name="${name}" spellcheck="false" autocomplete="off" autocapitalize="off" aria-describedby="si-${name}-e" ${attrs}>${extra}</div><p class="si-err hidden" id="si-${name}-e"></p></div>`;
$('#login').innerHTML = `
<div class="si-lang" role="group" aria-label="Language" translate="no"><button type="button" data-lang="en">English</button><button type="button" data-lang="nl">Nederlands</button></div>
<form id="login-form" class="si" autocomplete="off" novalidate data-covers>
  <header class="si-head"><h1></h1><p></p></header>

  <div class="si-smart">
    <div class="si-f" data-f="paste"><label for="si-paste">Paste what your provider gave you</label>
      <div class="si-in big"><textarea class="input" id="si-paste" name="paste" rows="1" spellcheck="false" autocomplete="off" aria-describedby="si-paste-e si-read"></textarea><button type="button" class="btn small" id="si-paste-btn">${LOGIN_ICON.paste}<span>Paste</span></button></div>
      <p class="si-err hidden" id="si-paste-e"></p></div>
    <div id="si-read" aria-live="polite"></div>
  </div>

  <div class="si-hand hidden">
    <div class="si-kinds" role="tablist" aria-label="What kind of account is it?">${Object.entries(KINDS).map(([k, v]) => `<button type="button" role="tab" data-kind="${k}">${v.tab}</button>`).join('')}</div>
    <p class="si-about"></p>
  </div>

  <div class="si-fields">
    ${field('server', 'Server address', 'placeholder="http://example.com:8080"')}
    ${field('username', 'User name', '')}
    ${field('password', 'Password', 'type="password"', `<button type="button" class="si-eye" title="Show the password" aria-pressed="false">${LOGIN_ICON.eye}</button>`)}
    ${field('url', 'Playlist link', 'placeholder="https://example.com/channels.m3u"', `<button type="button" class="btn" data-pick>${I.folder}<span>Choose a file</span></button>`)}
    <div class="si-f hidden" data-f="file"><span class="si-lab">Playlist file</span><div class="si-chip">${I.list}<span translate="no"></span><button type="button" title="Remove this file">${I.x}</button></div><p class="si-err hidden" id="si-file-e"></p></div>
    ${field('epgUrl', 'TV guide link <em>optional</em>', 'placeholder="Leave empty to use the guide in the playlist"')}
    ${field('portal', 'Portal address', 'placeholder="http://example.com:8080/c/"')}
    ${field('mac', 'MAC address', 'placeholder="00:1A:79:00:00:00" maxlength="40"')}
    ${field('acctName', 'Name for this account <em>optional</em>', 'placeholder="For example: Living room" maxlength="60"')}
  </div>

  <div id="login-error" class="si-problem hidden" role="alert"></div>
  <div class="si-go">
    <button class="btn primary big" type="submit"><span>Sign in</span></button>
    <button class="btn big ghost hidden" type="button" id="login-cancel">Cancel</button>
  </div>
  <footer class="si-foot">
    <button type="button" class="si-link" id="si-mode"></button><button type="button" class="si-link" data-pick>Use a playlist file from this PC</button>
    <p>${I.lock}<span>Your details stay on this PC, encrypted.</span></p>
  </footer>
</form>`;

const SignIn = {
  form: $('#login-form'), hand: false, kind: 'xtream', got: null, file: '', shown: '', extra: new Set(),
  turn: 0, busy: '', back: null, words: [], later: 0,

  val(n) { return SignIn.form.elements[n].value.trim(); },
  box(n) { return $(`[data-f="${n}"]`, SignIn.form); },
  // The kind of account the form is about right now, or null while that is not known yet.
  now() { return SignIn.file ? 'm3u' : SignIn.hand ? SignIn.kind : SignIn.got && SignIn.got.kind; },

  // Which fields are needed: everything by hand, otherwise only what was not in the pasted text.
  fields() {
    const k = SignIn.now(), g = SignIn.got || {}, need = new Set(SignIn.extra);
    if (!k) return need;
    if (SignIn.file) { need.add('file'); if (SignIn.hand) need.add('epgUrl'); }
    else if (SignIn.hand) ({ xtream: ['server', 'username', 'password'], m3u: ['url', 'epgUrl'], stalker: ['portal', 'mac'] }[k]).forEach((f) => need.add(f));
    else if (k === 'xtream') { if (!g.server) need.add('server'); if (!g.full) { need.add('username'); need.add('password'); } }
    else if (k === 'stalker') { if (!g.portal) need.add('portal'); if (!g.mac) need.add('mac'); }
    if (!SignIn.extra.size) need.add('acctName');
    return need;
  },
  draw() {
    const f = SignIn.form, k = SignIn.now(), need = SignIn.fields();
    $('.si-smart', f).classList.toggle('hidden', SignIn.hand || !!SignIn.file);
    $('.si-hand', f).classList.toggle('hidden', !SignIn.hand);
    for (const el of $$('.si-fields > .si-f', f)) {
      const on = need.has(el.dataset.f), was = !el.classList.contains('hidden');
      el.classList.toggle('hidden', !on);
      if (on && !was) { el.classList.remove('in'); void el.offsetWidth; el.classList.add('in'); }
    }
    $$('.si-kinds button', f).forEach((b) => { const on = b.dataset.kind === SignIn.kind; b.classList.toggle('active', on); b.setAttribute('aria-selected', on); });
    $('.si-about', f).textContent = KINDS[SignIn.kind].about;
    $('.si-chip span', f).textContent = SignIn.file.split(/[\\/]/).pop(); $('.si-chip', f).title = SignIn.file;
    $('#si-mode').textContent = SignIn.hand || SignIn.file ? 'Paste it instead' : 'Fill it in myself';
    $('.si-foot [data-pick]', f).classList.toggle('hidden', SignIn.hand || !!SignIn.file);
    if (!SignIn.busy) $('button[type=submit] span', f).textContent = k === 'm3u' ? 'Open playlist' : 'Sign in';
    SignIn.drawRead();
    if (k !== SignIn.shown) { // the room and the planets answer when Orbyt knows what it is
      if (k || SignIn.shown) Sky.turn();
      SignIn.shown = k;
      if (k) setAmbient(...KINDS[k].amb); else setAmbient();
    }
  },
  // What Orbyt made of the pasted text, before anything is sent.
  drawRead() {
    const box = $('#si-read'), g = SignIn.hand || SignIn.file ? null : SignIn.got;
    let html = '';
    if (g && g.kind) {
      const k = KINDS[g.kind], rows = [];
      if (g.kind === 'xtream') {
        if (g.server) rows.push(['Server', hostIn(g.server)]);
        if (g.full) rows.push(['User name', g.username], ['Password', '•'.repeat(Math.min(12, Math.max(6, g.password.length)))]);
      } else if (g.kind === 'm3u') { rows.push(['Link', hostIn(g.url)]); if (g.epgUrl) rows.push(['TV guide', hostIn(g.epgUrl)]); }
      else { if (g.portal) rows.push(['Portal', hostIn(g.portal)]); if (g.mac) rows.push(['MAC address', g.mac]); }
      const missing = SignIn.extra.size ? 'Correct what is marked below and try again.' : g.kind === 'xtream' ? (g.server ? (g.full ? '' : 'Now fill in the user name and password that came with it.') : 'Now fill in the server address that came with it.')
        : g.kind === 'stalker' ? (!g.portal ? 'Now fill in the portal address that came with it.' : !g.mac ? 'Now fill in the MAC address your provider has for you.' : '') : '';
      html = `<div class="si-found"><span class="ic">${missing ? k.icon : I.check}</span><div><b>${`This is ${k.name}.`}</b><p>${missing || 'Orbyt has everything it needs.'}</p>
        ${rows.length && !SignIn.extra.size ? `<dl>${rows.map(([a, b]) => `<div><dt>${a}</dt><dd translate="no" title="${esc(b)}">${esc(b)}</dd></div>`).join('')}</dl>` : ''}</div></div>`;
    } else if (g) {
      const [t, p] = g.why === 'guide' ? ['This is only a TV guide.', 'Paste the link with your channels too. The guide can stay next to it.']
        : g.why === 'content' ? ['This is the inside of a playlist.', 'Save it as a file first, then choose “Use a playlist file from this PC” below.']
          : ['Orbyt does not recognise this yet.', 'Look for a link or an address that starts with http. Or choose “Fill it in myself” below.'];
      html = `<div class="si-found unsure"><span class="ic">${I.info}</span><div><b>${t}</b><p>${p}</p></div></div>`;
    }
    // "not recognised" waits until you stop typing; an address is only an address once it is finished
    clearTimeout(SignIn.later);
    const put = () => { if (box._html !== html) { box._html = html; box.innerHTML = html; } };
    if (g && g.why === 'unclear') { if (!/unsure/.test(box._html || '')) { box.innerHTML = box._html = ''; } SignIn.later = setTimeout(put, 700); } else put();
  },
  // Follows the paste field while you type.
  read() {
    const t = $('#si-paste'), f = SignIn.form.elements, before = SignIn.got || {};
    t.style.height = 'auto'; t.style.height = Math.min(118, t.scrollHeight + 2) + 'px';
    const g = SignIn.got = readAccess(t.value);
    SignIn.extra.clear(); SignIn.clear();
    // What was found goes into the fields, so "Fill it in myself" shows it, ready to correct.
    for (const n of ['server', 'username', 'password', 'url', 'epgUrl', 'portal', 'mac']) {
      const v = (g && g[n]) || '';
      if (v || f[n].value === (before[n] || '')) f[n].value = v;
    }
    if (g && g.kind && !g.file) SignIn.kind = g.kind;
    if (g && g.file) { SignIn.setFile(g.file); return; }
    SignIn.draw();
  },
  setFile(path) {
    SignIn.file = path || '';
    if (path) { SignIn.kind = 'm3u'; SignIn.form.url.value = ''; }
    SignIn.clear(); SignIn.draw();
    if (path) $('button[type=submit]', SignIn.form).focus();
  },
  async pick() {
    const f = await orbyt.pickPlaylist().catch(() => null);
    if (f) SignIn.setFile(f);
  },
  setHand(on, kind) {
    SignIn.hand = on; if (kind) SignIn.kind = kind;
    if (!on) SignIn.file = '';
    SignIn.extra.clear(); SignIn.clear();
    if (on) SignIn.draw(); else SignIn.read();
    SignIn.focus();
  },
  focus() {
    const el = $$('textarea, .si-fields input', SignIn.form).find((x) => x.offsetParent && x.name !== 'acctName' && !x.value) || $('button[type=submit]', SignIn.form);
    setTimeout(() => { if (!$('#login').classList.contains('hidden') && !modalOpen()) el.focus(); }, 40);
  },

  // ----- problems, in plain words, next to where they matter -----
  clear(name) {
    for (const el of $$('.si-f', SignIn.form)) {
      if (name && el.dataset.f !== name) continue;
      el.classList.remove('bad');
      const e = $('.si-err', el), i = $('input, textarea', el);
      if (e) { e.textContent = ''; e.classList.add('hidden'); } if (i) i.removeAttribute('aria-invalid');
    }
    $('#login-error').classList.add('hidden');
  },
  problem(text, name) {
    if (name && !SignIn.box(name).offsetParent) { // the field was filled from the pasted text: show it, so it can be corrected
      if (name === 'paste') name = '';
      else { SignIn.extra.add(name); if (name === 'password') SignIn.extra.add('username'); SignIn.draw(); }
    }
    if (!name) { const b = $('#login-error'); b.innerHTML = LOGIN_ICON.warn + '<span></span>'; b.lastElementChild.textContent = text; b.classList.remove('hidden'); b.scrollIntoView({ block: 'nearest' }); $('button[type=submit]', SignIn.form).focus({ preventScroll: true }); return; }
    const el = SignIn.box(name), e = $('.si-err', el), i = $('input, textarea', el);
    el.classList.add('bad'); e.textContent = text; e.classList.remove('hidden');
    if (i) { i.setAttribute('aria-invalid', 'true'); i.focus(); if (i.tagName === 'INPUT') i.select(); }
    el.scrollIntoView({ block: 'nearest' });
  },
  // Everything that is missing is marked at once; the first one gets the focus.
  check() {
    const k = SignIn.now(), miss = [];
    if (!k) { miss.push(['paste', SignIn.val('paste') ? 'Orbyt needs a link or an address to continue.' : 'Paste the link or the message from your provider here first.']); }
    else if (k === 'xtream') {
      if (!SignIn.val('server')) miss.push(['server', 'Fill in the server address.']);
      if (!SignIn.val('username')) miss.push(['username', 'Fill in your user name.']);
      if (!SignIn.form.password.value) miss.push(['password', 'Fill in your password.']);
    } else if (k === 'm3u') { if (!SignIn.file && !SignIn.val('url')) miss.push(['url', 'Paste the link to your playlist, or choose a file.']); }
    else {
      if (!SignIn.val('portal')) miss.push(['portal', 'Fill in the portal address.']);
      const mac = SignIn.val('mac');
      if (!mac) miss.push(['mac', 'Fill in the MAC address.']);
      else if (mac.replace(/[^0-9a-f]/gi, '').length !== 12 || /[^0-9a-f:.\-\s]/i.test(mac)) miss.push(['mac', 'A MAC address has 12 letters and numbers, like 00:1A:79:12:34:56.']);
    }
    for (const [n, t] of miss.reverse()) SignIn.problem(t, n);
    return !miss.length;
  },
  explain(c, k) {
    const at = SignIn.file ? 'file' : { xtream: 'server', m3u: 'url', stalker: 'portal' }[k];
    const host = SignIn.file ? '' : hostIn(SignIn.val(at));
    const day = c.expires ? new Date(c.expires).toLocaleDateString(ORBYT_LOCALE, { day: 'numeric', month: 'long', year: 'numeric' }) : '';
    switch (c.code) {
      case 'offline': return ['This PC is not connected to the internet. Check your connection and try again.'];
      case 'unreachable': return [`Orbyt cannot reach ${host}. Check the address for a typing mistake. If it is right, your provider may be down for a moment.`, at];
      case 'timeout': return [`${host} does not answer. Your provider may be down for a moment: try again in a few minutes.`, at];
      case 'address': return ['This is not an address Orbyt can use. It looks like http://example.com:8080.', at];
      case 'wrong': return ['The user name or password is not right. Check capital letters and make sure no space was copied along.', 'password'];
      case 'refused': return k === 'xtream' ? ['Your provider refused these details. Check the user name and password.', 'password'] : ['Your provider refused this link. It may have been replaced: ask for a new one.', at];
      case 'expired': return [day ? `This account ended on ${day}. Renew it with your provider, then sign in again.` : 'This account has ended. Renew it with your provider, then sign in again.'];
      case 'inactive': return ['Your provider has switched this account off. Contact your provider to have it switched on again.'];
      case 'busy': return ['This account is already playing on as many devices as your provider allows. Stop one of them and try again.'];
      case 'notfound': return k === 'm3u' ? ['There is no playlist at this link any more. Check it, or ask your provider for a new one.', at] : ['There is a server at this address, but it does not work with these details. Check the address, or ask your provider which one to use.', at];
      case 'server': return [`Your provider has a problem right now (error ${+c.status}). Try again in a few minutes.`];
      case 'notplaylist': return SignIn.file ? ['This file is not a playlist. A playlist file often ends in .m3u or .m3u8.', 'file'] : ['This link does not lead to a playlist. Check that you copied all of it.', at];
      case 'empty': return ['This playlist is empty. Ask your provider for a new one.', at];
      case 'file': return ['Orbyt cannot open this file. Is it still in the same place?', 'file'];
      case 'mac': return ['The portal does not know this MAC address. Check it, or ask your provider to add it.', 'mac'];
      case 'macform': return ['A MAC address has 12 letters and numbers, like 00:1A:79:12:34:56.', 'mac'];
      case 'notportal': return ['There is no portal at this address. Check it, or try one of the other kinds.', at];
      default: return [c.message || 'Signing in did not work. Try again.'];
    }
  },

  // ----- signing in -----
  setBusy(state) { // '', 'try' (can still be stopped) or 'in' (accepted, the lists come next)
    SignIn.busy = state;
    const f = SignIn.form, b = $('button[type=submit]', f), c = $('#login-cancel');
    f.classList.toggle('busy', !!state); f.setAttribute('aria-busy', !!state);
    for (const el of $$('input, textarea, button', f)) if (el !== c && el !== b) el.disabled = !!state;
    b.setAttribute('aria-disabled', !!state);
    c.textContent = state ? 'Stop' : 'Cancel';
    c.classList.toggle('hidden', state === 'in' || !(state || S.adding));
    SignIn.words.splice(0).forEach(clearTimeout);
    Sky.el.dataset.busy = state;
    if (state === 'try') b.focus({ preventScroll: true });
    if (!state) SignIn.draw();
  },
  say(t) { $('button[type=submit] span', SignIn.form).textContent = t; },
  async submit() {
    if (SignIn.busy) return;
    SignIn.clear();
    if (!SignIn.check()) return;
    let k = SignIn.now();
    const v = SignIn.val;
    let input = k === 'xtream' ? { type: k, server: v('server'), username: v('username'), password: SignIn.form.password.value }
      : k === 'm3u' ? { type: k, url: SignIn.file ? '' : v('url'), file: SignIn.file || undefined, epgUrl: v('epgUrl') }
        : { type: k, portal: v('portal'), mac: v('mac') };
    // a whole link typed into the server field works too
    const inLink = k === 'xtream' ? readAccess(input.server) : null;
    if (inLink && inLink.kind === 'xtream' && inLink.full) Object.assign(input, { server: inLink.server, username: inLink.username, password: inLink.password });
    input.name = v('acctName');
    const turn = ++SignIn.turn;
    SignIn.setBusy('try');
    SignIn.say(k === 'm3u' ? 'Reading your playlist…' : 'Looking for your provider…');
    SignIn.words = [setTimeout(() => SignIn.say(k === 'm3u' ? 'A big list takes a moment…' : 'Waiting for an answer…'), 2500), setTimeout(() => SignIn.say('Still waiting…'), 9000)];
    let c;
    try { c = await orbyt.x('login.check', input); } catch (e) { c = { ok: false, code: 'other', message: e.message }; }
    if (turn !== SignIn.turn) return; // stopped meanwhile
    // Some providers only have the playlist behind such a link, and nothing else: then that is what Orbyt opens.
    const g = SignIn.hand ? null : SignIn.got;
    if (!c.ok && c.code === 'notfound' && k === 'xtream' && g && g.list && input.username === g.username && input.password === g.password) {
      const list = { type: 'm3u', url: g.list, epgUrl: '', name: input.name };
      SignIn.say('Reading your playlist…');
      const c2 = await orbyt.x('login.check', list).catch(() => ({ ok: false }));
      if (turn !== SignIn.turn) return;
      if (c2.ok) { c = c2; k = 'm3u'; input = list; }
    }
    if (!c.ok) { SignIn.setBusy(''); SignIn.problem(...SignIn.explain(c, k)); return; }
    SignIn.setBusy('in');
    Loading.open('You are in. One moment…'); Loading.keep = true; // the form waits underneath, in case it is needed after all
    try {
      if (S.playing) await orbyt.stop().catch(() => {});
      if (k === 'm3u') await orbyt.x('login.keep').catch(() => {});
      const r = await orbyt.login(input);
      SignIn.restorePages(); SignIn.back = null;
      useAccount(r);
      S.adding = false; S.fresh = true; S.view = 'home';
      SignIn.reset();
      if (c.full) setTimeout(() => toast(c.full > 1 ? `This account is already playing on ${c.full} devices, the most it allows. Stop one of them if a channel does not start.` : 'This account is already playing on another device. Stop it there if a channel does not start.'), 1500);
      await loadAll();
    } catch (e) {
      show('login'); showChrome(false); // a slip at the last step: back to the form, with everything still filled in
      SignIn.setBusy(''); SignIn.problem(e.message);
    }
  },
  stop() { SignIn.turn++; SignIn.setBusy(''); SignIn.focus(); },
  reset() {
    SignIn.form.reset(); $('#si-paste').style.height = '';
    Object.assign(SignIn, { hand: false, kind: 'xtream', got: null, file: '', shown: '' });
    SignIn.extra.clear(); SignIn.clear(); SignIn.showPass(false); SignIn.setBusy('');
  },
  showPass(on) {
    const b = $('.si-eye', SignIn.form);
    SignIn.form.password.type = on ? 'text' : 'password';
    b.innerHTML = on ? I.eyeOff : LOGIN_ICON.eye; b.title = on ? 'Hide the password' : 'Show the password'; b.setAttribute('aria-pressed', on);
  },

  // ----- adding an account: what you were looking at waits underneath -----
  restorePages() { if (SignIn.back) for (const p of SignIn.back.pages) if (p.isConnected) pageStack.push(p); },
  cancel() {
    if (SignIn.busy === 'try') return SignIn.stop();
    if (SignIn.busy || !S.adding) return;
    const back = SignIn.back;
    SignIn.restorePages(); SignIn.back = null; S.adding = false;
    SignIn.reset();
    setAmbient(...((back && back.amb) || []));
    show('shell'); showChrome(true); Stage.run();
    if (S.wantView) return go(S.wantView); // something asked for another screen meanwhile
    if (back && back.focus && back.focus.isConnected) back.focus.focus({ preventScroll: true });
  },
};
// A playlist file can simply be dropped on the sign-in screen.
{
  const scr = $('#login');
  const withFile = (e) => !!e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  scr.addEventListener('dragover', (e) => { if (!withFile(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = SignIn.busy ? 'none' : 'copy'; scr.classList.toggle('si-drop', !SignIn.busy); });
  scr.addEventListener('dragleave', (e) => { if (!scr.contains(e.relatedTarget)) scr.classList.remove('si-drop'); });
  scr.addEventListener('drop', (e) => {
    scr.classList.remove('si-drop');
    if (!withFile(e)) return;
    e.preventDefault();
    if (SignIn.busy) return;
    const file = e.dataTransfer.files[0], where = file ? orbyt.fileOf(file) : '';
    if (!where) return;
    if (!/\.(m3u8?|txt)$/i.test(where)) return SignIn.problem('That is not a playlist. A playlist file ends in .m3u or .m3u8.');
    SignIn.setFile(where);
  });
}
{
  const f = SignIn.form;
  f.onsubmit = (e) => { e.preventDefault(); SignIn.submit(); };
  $('#si-paste').oninput = () => SignIn.read();
  $('#si-paste').placeholder = window.T('A link, an address or the whole message');
  $('#si-paste-btn').onclick = async () => {
    let t = ''; try { t = await navigator.clipboard.readText(); } catch {}
    if (!t.trim()) { SignIn.clear(); SignIn.problem('There is no text to paste. Copy the link or message from your provider first.', 'paste'); return; }
    $('#si-paste').value = t.slice(0, 4000); SignIn.read(); SignIn.focus();
  };
  $$('.si-kinds button', f).forEach((b) => { b.onclick = () => { SignIn.file = ''; SignIn.setHand(true, b.dataset.kind); }; });
  $('.si-kinds', f).addEventListener('keydown', (e) => { // left and right walk the kinds, as tabs do
    const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!d || navOn() || e.pad) return;
    e.preventDefault();
    const all = $$('.si-kinds button', f), to = all[(all.indexOf(e.target) + d + all.length) % all.length];
    SignIn.file = ''; SignIn.kind = to.dataset.kind; SignIn.extra.clear(); SignIn.clear(); SignIn.draw(); to.focus();
  });
  $('#si-mode').onclick = () => SignIn.setHand(!(SignIn.hand || SignIn.file));
  $$('[data-pick]', f).forEach((b) => { b.onclick = () => SignIn.pick(); });
  $('.si-chip button', f).onclick = () => { SignIn.file = ''; SignIn.clear(); if (!SignIn.hand) { $('#si-paste').value = ''; SignIn.read(); } else SignIn.draw(); SignIn.focus(); };
  $('.si-eye', f).onclick = () => { SignIn.showPass(f.password.type === 'password'); };
  $('#login-cancel').onclick = () => SignIn.cancel();
  $$('.si-fields input', f).forEach((i) => i.addEventListener('input', () => SignIn.clear(i.name)));
  // 001a79123456 becomes 00:1A:79:12:34:56 while you type
  f.mac.addEventListener('input', () => {
    const hex = f.mac.value.replace(/[^0-9a-f]/gi, '').slice(0, 12).toUpperCase();
    if (f.mac.selectionStart === f.mac.value.length && !/[^0-9a-f:.\-\s]/i.test(f.mac.value)) f.mac.value = (hex.match(/.{1,2}/g) || []).join(':');
  });
  f.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing) return;
    if (e.target.id === 'si-paste' ? !e.shiftKey : e.pad && e.target.tagName === 'INPUT') { e.preventDefault(); e.stopPropagation(); SignIn.submit(); }
  });
  $$('.si-lang button').forEach((b) => {
    b.classList.toggle('active', b.dataset.lang === ORBYT_LANG); b.setAttribute('aria-pressed', b.dataset.lang === ORBYT_LANG);
    b.onclick = () => { if (b.dataset.lang === ORBYT_LANG) return; localStorage.setItem('orbyt-lang', b.dataset.lang); orbyt.setLang(b.dataset.lang).catch(() => {}); };
  });
  // While you sign in or the lists load, the keys of the app underneath rest. Esc goes back one step.
  window.addEventListener('keydown', (e) => {
    const login = !$('#login').classList.contains('hidden');
    if ((!login && $('#loading').classList.contains('hidden')) || modalOpen()) return;
    const typing = /^(INPUT|TEXTAREA)$/.test(e.target.tagName || '');
    const go = !login && $('#loading-act button');
    if (go && !document.activeElement.closest('#loading') && /^(Enter|Tab|Arrow)/.test(e.key)) { e.preventDefault(); e.stopImmediatePropagation(); go.focus(); return; }
    if (e.key === 'Escape' || (e.key === 'Backspace' && !typing)) { e.preventDefault(); e.stopImmediatePropagation(); if (login) SignIn.cancel(); else if (go && Sky.el.dataset.end === 'good') go.click(); } // the optional step: Esc skips it
    else if (e.ctrlKey && /^[kf]$/i.test(e.key)) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
}

// The sign-in screen. err: something that went wrong before; adding: there is an account already, so there is a way back.
function showLogin(err, adding) {
  S.adding = !!adding;
  closeModal();
  if (adding) {
    if (!SignIn.back) SignIn.back = { pages: pageStack.splice(0), amb: ambNow, focus: document.activeElement };
  } else { SignIn.back = null; leaveScreens(); }
  closeCtx(); setAmbient(); SignIn.reset();
  $('.si-head h1').textContent = adding ? 'Add an account' : 'Welcome to Orbyt';
  $('.si-head p').textContent = adding ? 'Your other accounts stay as they are. You can switch at any time.' : 'Your channels, movies and series in one beautiful place.';
  $('.si-lang').classList.toggle('hidden', !!adding);
  Sky.reset(); delete Sky.el.dataset.end;
  show('login'); showChrome(false); Sky.run();
  if (err) SignIn.problem(err);
  SignIn.focus();
}
// Everything the screens of the last account were doing stops here.
function leaveScreens() {
  closeAllPages();
  for (const fn of leaveFns.splice(0)) { try { fn(); } catch {} }
  $('#view').innerHTML = '';
  delete document.body.dataset.view;
}

// With arrow keys or a gamepad, moving starts from the marked element. On these screens Orbyt puts the focus somewhere
// itself (a wrong field, the account in use), so the mark goes along with it.
document.addEventListener('focusin', (e) => {
  if (!e.target.closest('#login, #loading, .ac-card') || navEl === e.target) return;
  if (navEl) navEl.classList.remove('tv-focus');
  navEl = e.target;
});

// ---------- starting ----------
// The page was drawn in another language than the one that was chosen (after restoring a backup, or on a new profile):
// load it again in the right one. The main process does that; the window itself is not allowed to navigate.
async function otherLanguage() {
  const want = S.settings.lang || 'en';
  if (want === (window.ORBYT_LANG || 'en')) return false;
  localStorage.setItem('orbyt-lang', want);
  await orbyt.setLang(want);
  return true;
}
async function boot() {
  show('loading');
  try {
    const st = await orbyt.getSettings();
    S.settings = st.settings || st;
    if (await otherLanguage()) return;
    applyLook();
  } catch {}
  try {
    const r = await orbyt.restore();
    if (!r) return showLogin(await orbyt.x('accounts.trouble').catch(() => false) ? 'Orbyt could not read your saved accounts. Sign in again and your favourites and lists are back.' : '');
    useAccount(r);
    await loadAll();
  } catch (e) { showLogin(e.message); }
}
function useAccount(r) {
  leaveScreens();
  S.account = r.account; S.caps = r.caps || { vod: true, series: true, catchup: true };
  S.unlocked = false; S.raw = {}; S.cats = {};
  // null: connected; 'away': the provider cannot be reached; 'refused': it answers, but does not let this account in
  S.offline = !r.offline ? null : /incorrect username|not active|refused/i.test(r.error || '') ? 'refused' : 'away';
  for (const k of ['live', 'vod', 'series']) Object.assign(S[k], { cat: 'all', q: '', sel: null });
  epgCache.clear(); guideCache.clear();
}
