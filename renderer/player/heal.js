'use strict';
/* global Player, pl, esc, $ */
/* global slowSaid:writable */
// Orbyt feature: playback that repairs itself (over the video). See DEVELOPMENT.md, "The controls over the video".
// The repair happens in src/features/heal.js; this file says in plain words what is going on: a small pill while
// something is tried, a card in the corner when it does not help, and the part "Connection" of the options sheet.
(() => {
  const el = Player.layer('heal');
  el.dataset.small = '1';
  const IC = {
    warn: '<svg viewBox="0 0 24 24"><path d="M12 4 3 19.5h18z"/><path d="M12 10v4.5M12 17.2h.01"/></svg>',
    net: '<svg viewBox="0 0 24 24"><path d="M3 9.5a13 13 0 0 1 18 0M6.2 13a8.5 8.5 0 0 1 11.6 0M9.3 16.4a4 4 0 0 1 5.4 0M12 19.5h.01"/></svg>',
    lock: '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
    slow: '<svg viewBox="0 0 24 24"><path d="M4 17a8.5 8.5 0 1 1 16 0"/><path d="m12 15-4-4"/></svg>',
    ok: '<svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  };
  let now = null, view = '', timer = null, card = null;
  const NAMES = new Set(['4K', 'FHD', 'HD', 'SD']);
  const version = (name) => (NAMES.has(name) ? `${name} version` : 'other version');
  const mbit = (b) => { const m = b / 1e6; return `${m >= 10 ? Math.round(m) : Math.max(0.1, m).toFixed(1)} Mb/s`; };
  const amount = (s) => (s.needs && s.gets ? `It needs about ${mbit(s.needs)} and gets ${mbit(s.gets)}.` : 'The picture has to wait for it again and again.');

  function clear() {
    clearTimeout(timer); timer = null; view = ''; card = null; el.innerHTML = '';
    if (Player.st.open === 'heal') Player.open(null);
  }
  function pill(icon, text, ms, more) {
    clear(); view = 'pill';
    el.innerHTML = `<div class="heal-pill" role="status">${icon ? `<i class="heal-ok">${icon}</i>` : '<i class="heal-dots"><b></b><b></b><b></b></i>'}<span>${text}</span>${more ? '<button data-do="why">Why?</button>' : ''}</div>`;
    if (ms) timer = setTimeout(clear, ms);
  }
  // ask: the card may take the keyboard (when nothing else is open), so its buttons answer the arrows and Enter.
  function show({ icon, title, text, foot, buttons, ms }) {
    clear(); view = 'card'; card = { foot };
    el.innerHTML = `<div class="heal-card" role="alertdialog" aria-label="${title}"><i>${icon}</i><b>${title}</b><p>${text}</p>${foot ? `<small>${foot}</small>` : ''}
      <div>${buttons.map(([d, t, go]) => `<button data-do="${d}" class="${go ? 'go' : ''}">${t}</button>`).join('')}</div></div>`;
    if (!Player.small() && !Player.st.open) { Player.open('heal'); $('.heal-card .go').focus({ preventScroll: true }); }
    if (ms) timer = setTimeout(clear, ms);
  }

  function verdict(s) {
    const film = !s.live;
    if (s.kind === 'offline') return [IC.net, 'Your internet connection seems to be down', 'Check the cable or the Wi-Fi of this PC.'];
    if (s.kind === 'silent') return [IC.net, 'Your provider does not answer', 'Check your internet connection first. If other things work, the trouble is at your provider.'];
    if (s.kind === 'refuse' && s.dead) return [IC.lock, 'Your subscription is not active any more', 'Your provider can tell you more, or renew it.'];
    if (s.kind === 'refuse') return [IC.lock, 'Your provider refuses the connection', s.use
      ? `Your subscription works on ${s.use.max} ${s.use.max === 1 ? 'device' : 'devices'} at a time, and it is in use right now. Stop watching there first.`
      : 'This often means the subscription is already in use on another device.'];
    if (s.kind === 'slow') return [IC.slow, film ? 'Your connection is slower than this film needs' : 'Your connection is slower than this channel needs', 'Another download or another screen in the house can be the reason.'];
    return film ? [IC.warn, 'This title does not play right now', 'Your provider does not send it. Other titles may work fine.']
      : [IC.warn, 'No picture from this channel', 'This channel is not being broadcast by your provider right now.'];
  }
  function draw(s) {
    now = s;
    if (!s) return clear();
    if (s.phase === 'repair') return pill('', s.asked ? 'Starting the stream again…' : s.first ? (s.live ? 'This channel does not start yet. Trying again…' : 'This does not start yet. Trying again…') : 'The stream stopped. Trying again…');
    if (s.phase === 'switch') return pill('', `Switching to the ${version(s.name)}…`);
    if (s.phase === 'back') return pill(IC.ok, 'Back again', 2200);
    if (s.phase === 'backup') return pill(IC.ok, `Playing the ${version(s.name)} of this channel`, 9000, true);
    if (s.phase === 'slow') {
      return show({ icon: IC.slow, title: s.live ? 'Your connection is slower than this channel needs' : 'Your connection is slower than this film needs', text: amount(s), ms: 25000,
        buttons: s.to >= 0 ? [['no', 'Not now'], ['use:' + s.to, `Switch to the ${version(s.toName)}`, true]] : [['no', 'Close', true]] });
    }
    if (s.phase !== 'card') return;
    const [icon, title, text] = verdict(s);
    // The same card with a new line in it (the tries have ended, the provider answered): the focus stays where it was.
    const was = view === 'card' && document.activeElement && document.activeElement.dataset.do;
    show({ icon, title, text, foot: s.live ? (s.last ? 'Orbyt has stopped trying by itself.' : 'Orbyt keeps trying by itself.') : 'Orbyt keeps your place.',
      buttons: s.live ? [['stop', 'Stop'], ...(s.next ? [['next', 'Next channel']] : []), ['retry', 'Try again now', true]] : [['stop', 'Close'], ['retry', 'Try again', true]] });
    const same = was && el.querySelector(`[data-do="${was}"]`); if (same && Player.st.open === 'heal') same.focus();
  }

  const WHY = { gone: 'Your provider does not have it right now.', refuse: 'Your provider refused it.', busy: 'Your provider is too busy to send it.',
    silent: 'There was no answer to it.', offline: 'There was no answer to it.', slow: 'It needs more than your connection gives.' };
  async function why() {
    const i = await Player.x('heal.info').catch(() => null);
    if (!i || !i.v) return clear();
    const main = version(i.names[0]);
    show({ icon: IC.warn, title: `The ${main} stopped`, text: `${(i.why && WHY[i.why.kind]) || 'No picture came in any more.'} So Orbyt plays the same channel from another stream.`, ms: 30000,
      buttons: [['use:0', `Back to the ${main}`], ['no', 'Stay here', true]] });
  }
  function act(what) {
    if (what === 'why') return why();
    const use = /^use:(\d+)$/.exec(what);
    if (use) Player.x('heal.use', +use[1]).catch(() => {});
    if (what === 'retry') Player.x('heal.retry').catch(() => {});
    if (what === 'next') pl.call('step', 1);
    if (what === 'stop') pl.call('close');
    if (what === 'no') clear();
  }
  el.addEventListener('click', (e) => { const b = e.target.closest('[data-do]'); if (b) { e.stopPropagation(); act(b.dataset.do); } });

  // While the card has the keyboard: left and right walk its buttons, Enter (or A on a gamepad) presses one. Up and down still zap.
  const mine = () => Player.st.open === 'heal' && view === 'card';
  const walk = (d) => { if (!mine()) return false; const b = [...el.querySelectorAll('button')], i = b.indexOf(document.activeElement); b[(i + d + b.length) % b.length].focus(); };
  const press = () => { const b = document.activeElement; if (!mine() || !el.contains(b)) return false; b.click(); };
  Player.key('arrowleft', () => walk(-1));
  Player.key('arrowright', () => walk(1));
  Player.key('enter, space', press);
  // Put away with Esc, or because a menu was opened: a word stays while Orbyt keeps trying.
  Player.on('closed', (n) => { if (n !== 'heal' || view !== 'card') return; if (now && now.phase === 'card' && now.live && !now.last) pill('', 'Orbyt keeps trying by itself.'); else clear(); });
  Player.on('shape', () => { if (now && now.phase === 'card') draw(now); });
  for (const e of ['queue', 'item']) Player.on(e, () => { now = null; clear(); });
  pl.on('pl:x.heal.state', draw);
  Player.on('ready', () => Player.x('heal.state').then((s) => { if (s && !view) draw(s); calm(); }).catch(() => {}));

  // A short wait for live TV is not worth a wheel in the middle of the picture: when it lasts, the pill says so.
  const calm = () => {
    const on = Player.pref('heal.repair', true) !== false;
    document.body.classList.toggle('heal-calm', Player.live() && !Player.st.loading && on);
    // controls.js has an older message for a provider that is slow; the card here says it better, so that one keeps quiet
    if (typeof slowSaid === 'number' && on !== (slowSaid === Infinity)) slowSaid = on ? Infinity : 0;
  };
  for (const e of ['loaded', 'queue', 'item', 'prefs']) Player.on(e, calm);
  Player.on('prop:paused-for-cache', calm);

  // ----- "Connection" in the options sheet -----
  const WORD = { steady: ['ok', 'Steady'], unsteady: ['meh', 'Unsteady'], repair: ['bad', 'Being repaired'], open: ['', 'Starting'] };
  let info = null, tick = null;
  const vname = (n, i, all) => { const base = n || (i ? 'Other' : 'Standard'), same = all.slice(0, i).filter((x) => (x || '') === (n || '')).length; return same ? `${base} ${same + 1}` : base; };
  function state() {
    if (!info) return '<span class="heal-now"><i class="skel"></i></span>';
    const [cls, word] = WORD[info.word], n = Math.round(info.buffer);
    return `<span class="heal-now ${cls}"><i></i><b>${word}</b>${info.word === 'open' || info.word === 'repair' ? '' : `${info.speed != null ? `<span>${mbit(info.speed * 8)} coming in</span>` : ''}<span>${n === 1 ? '1 second' : `${n} seconds`} ready</span>`}</span>`;
  }
  const choices = () => (info && info.names.length > 1 ? `<div class="o-seg">${info.names.map((n, i) => `<button data-o="use" data-v="${i}" class="${i === info.v ? 'sel' : ''}">${vname(n, i, info.names)}</button>`).join('')}</div>` : '')
    + (info && info.v ? `<small>The ${version(info.names[0])} stopped working, so Orbyt switched.</small>` : '');
  async function look() {
    const i = await Player.x('heal.info').catch(() => null);
    if (Player.st.open !== 'opts') return;
    info = i;
    const a = $('#opts-menu [data-sec="heal"] .heal-now'), b = $('#opts-menu .heal-versions');
    if (!a) return;
    a.outerHTML = info ? state() : '<span class="heal-now"></span>';
    if (b.dataset.is !== JSON.stringify([info && info.names, info && info.v])) $('#opts-menu .heal-versions').outerHTML = list();
  }
  const list = () => `<div class="heal-versions" data-is="${esc(JSON.stringify([info && info.names, info && info.v]))}">${choices()}</div>`;
  Player.section('opts', { id: 'heal', order: 85, title: 'Connection', html: () => state() + list(),
    async click(o, v) { if (o === 'use') { await Player.x('heal.use', +v).catch(() => {}); await look(); } } });
  Player.on('opened', (n) => { if (n === 'opts') { look(); clearInterval(tick); tick = setInterval(look, 2000); } });
  Player.on('closed', (n) => { if (n === 'opts') { clearInterval(tick); tick = null; info = null; } });
})();
