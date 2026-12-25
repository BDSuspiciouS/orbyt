'use strict';
/* global Player, pl */
// Orbyt feature: picture and sound modes, "What did they say?", subtitles your way (over the video).
// The main process (src/features/av.js) does the work; this file shows the choices and tells it when one changed.
(() => {
  const P = Player, { st } = P;
  const seg = (o, items, cur) => `<div class="o-seg">${items.map(([v, t]) => `<button data-o="${o}" data-v="${v}" class="${v === String(cur) ? 'sel' : ''}" aria-pressed="${v === String(cur)}">${t}</button>`).join('')}</div>`;
  const sw = (o, on, label, text) => `<button class="av-switch" data-o="${o}" role="switch" aria-checked="${!!on}"><span>${label}<small>${text}</small></span><i></i></button>`;
  let now = { choice: 'auto', mode: 'standard' };   // what the main process made of it
  const draw = () => { P.buildOpts(); P.refresh(); };
  pl.on('pl:x.av.state', (s) => { now = s || now; draw(); chip(); });

  // ---------- the choices reach the engine through the shared prefs, whoever changed them ----------
  const avOf = (prefs) => JSON.stringify(Object.entries(prefs || {}).filter(([k]) => k.startsWith('av.')).sort());
  let seen = null;
  P.on('prefs', (prefs) => {
    const s = avOf(prefs); if (s === seen) return;
    seen = s; P.x('av.sync').catch(() => {});
    P.buildOpts(); if (st.open === 'tracks') P.emit('sections', 'tracks');
  });
  P.on('ready', () => { seen = avOf(st.prefs); P.x('av.state').then((s) => { if (s) { now = s; draw(); chip(); } }).catch(() => {}); });

  // ---------- picture ----------
  const PIC = [['auto', 'Automatic'], ['standard', 'Standard'], ['cinema', 'Cinema'], ['sport', 'Sport'], ['vivid', 'Vivid']];
  const CHOSE = { standard: 'Orbyt chose Standard for this.', cinema: 'Orbyt chose Cinema for this.', sport: 'Orbyt chose Sport for this.' };
  const PIC_TEXT = { standard: 'The picture as it was sent.', cinema: 'Calm and warm, with smooth dark skies.', sport: 'A touch brighter and crisper.', vivid: 'More colour and contrast, for a bright room.' };
  P.section('opts', { id: 'av-picture', order: 2, title: 'Picture',
    html: () => `${seg('pic', PIC, now.choice)}<small>${now.choice === 'auto' ? CHOSE[now.mode] : PIC_TEXT[now.mode]}</small>${now.here && now.live ? '<small>Remembered for this channel.</small>' : now.here && now.film ? '<small>Remembered for films and series.</small>' : ''}
      ${now.sd ? `<small class="av-sd">${now.live ? 'This channel is SD: cleaned up.' : 'This picture is SD: cleaned up.'}</small>` : ''}
      <div class="av-line"><span>Sharpen</span>${seg('sharpen', [['0', 'Off'], ['1', 'A little'], ['2', 'More']], P.pref('av.sharpen', 0))}</div>
      ${sw('glow', P.pref('av.glow', true) !== false, 'Glow instead of black bars', 'Empty edges take the colours of the picture.')}`,
    async click(o, v) {
      if (o === 'pic') now = await P.x('av.pick', v).catch(() => now) || now;
      if (o === 'sharpen') await P.setPref('av.sharpen', +v);
      if (o === 'glow') await P.setPref('av.glow', P.pref('av.glow', true) === false);
    } });

  // ---------- sound ----------
  const SND = [['off', 'As broadcast'], ['night', 'Night'], ['voices', 'Clear voices'], ['phones', 'Headphones']];
  const SND_TEXT = { off: 'The sound as it was sent.', night: 'Loud bangs softer, whispers louder.', voices: 'Speech stands out above music and effects.', phones: 'Easier on your ears when you listen for long.' };
  P.section('opts', { id: 'av-sound', order: 4, title: 'Sound',
    html: () => { const m = SND_TEXT[P.pref('av.sound', 'off')] ? P.pref('av.sound', 'off') : 'off';
      return `${seg('snd', SND, m)}<small>${SND_TEXT[m]}</small>${sw('even', P.pref('av.even', false) === true, 'Even volume', 'Every channel and advert about as loud as the last.')}`; },
    async click(o, v) {
      if (o === 'snd') await P.setPref('av.sound', v);
      if (o === 'even') await P.setPref('av.even', P.pref('av.even', false) !== true);
    } });

  // ---------- subtitle look ----------
  const SUB = [['av.subSize', 'Size', 'normal', [['small', 'Small'], ['normal', 'Normal'], ['large', 'Large'], ['xl', 'Extra large']]],
    ['av.subColor', 'Colour', 'white', [['white', 'White'], ['yellow', 'Yellow'], ['grey', 'Light grey']]],
    ['av.subBack', 'Background', 'outline', [['outline', 'Outline'], ['shadow', 'Shadow'], ['box', 'Dark box']]],
    ['av.subPlace', 'Place', 'bottom', [['bottom', 'Bottom'], ['higher', 'A little higher'], ['top', 'Top']]]];
  const PICTURES = /dvb_sub|pgs|dvd_sub|xsub|vobsub/i;
  const subs = () => (st.props['track-list'] || []).filter((t) => t.type === 'sub');
  const isSecond = (t) => t.selected && t['main-selection'] === 1;
  const val = ([key, , fallback, opts]) => { const v = P.pref(key, fallback); return opts.some((x) => x[0] === v) ? v : fallback; };
  P.section('tracks', { id: 'av-subs', order: 50, title: 'Subtitle look',
    html() {
      const all = subs(), first = all.find((t) => t.selected && !isSecond(t)), second = all.find(isSecond), pics = !!first && PICTURES.test(first.codec || '');
      const others = all.filter((t) => t !== first);
      return `<div class="av-subs"><div class="av-demo" data-size="${val(SUB[0])}" data-color="${pics ? 'white' : val(SUB[1])}" data-back="${pics ? 'outline' : val(SUB[2])}" data-place="${val(SUB[3])}"><b>This is how it looks</b></div>
        ${pics ? '<p>These subtitles are pictures: only their size and place can change.</p>' : ''}
        ${SUB.filter((x) => !pics || x[1] === 'Size' || x[1] === 'Place').map((x) => `<h5>${x[1]}</h5>${seg(x[0], x[3], val(x))}`).join('')}
        ${first && others.length ? `<h5>Second language</h5><div class="o-seg"><button data-o="second" data-v="" class="${second ? '' : 'sel'}">Off</button>${others.map((t) => `<button data-o="second" data-v="${+t.id}" class="${t === second ? 'sel' : ''}">${P.trackLabel(t, all.indexOf(t)).replace(/<small>.*<\/small>/, '')}</button>`).join('')}</div>` : ''}</div>`;
    },
    async click(o, v) {
      if (o === 'second') return P.x('av.second', v ? +v : null).catch(() => {});
      if (SUB.some((x) => x[0] === o)) await P.setPref(o, v);
    } });

  // ---------- What did they say? ----------
  const ICON = '<svg viewBox="0 0 24 24"><path d="M4 5h16A1.5 1.5 0 0 1 21.5 6.5v9A1.5 1.5 0 0 1 20 17h-7.5L8 20.5V17H4a1.5 1.5 0 0 1-1.5-1.5v-9A1.5 1.5 0 0 1 4 5z"/><path d="M9.8 9a2.2 2.2 0 1 1 3.2 2c-.7.4-1 .7-1 1.4M12 14.4h.01"/></svg>';
  const layer = P.layer('av');
  const what = () => { if (st.queue && !st.loading) P.x('av.what').catch(() => {}); };
  const end = () => P.x('av.end').catch(() => {});
  function chip() {
    const w = now.what;
    if (!w) { if (layer.firstChild) { layer.innerHTML = ''; P.refresh(); } return; }
    const sub = w.subs === 'none' ? (P.live() ? 'No subtitles on this channel' : 'No subtitles with this film') : w.subs === 'on' ? 'Clear voices and subtitles' : 'Clear voices';
    if (!layer.firstChild) {
      layer.innerHTML = `<div class="av-chip" role="status">${ICON}<div><b>What did they say?</b><small></small><i><u></u></i></div>
        <button data-w="more" title="Another ten seconds back (W)" aria-label="Another ten seconds back (W)">−10 s</button><button data-w="end" title="Done (Esc)" aria-label="Done (Esc)">${P.I.close}</button></div>`;
      P.refresh();
    }
    layer.querySelector('small').textContent = sub;
    bar();
  }
  layer.addEventListener('click', (e) => { const b = e.target.closest('[data-w]'); if (!b) return; e.stopPropagation(); if (b.dataset.w === 'more') what(); else end(); });
  // the bar shrinks once a second, with the picture (so it stands still while paused)
  function bar() {
    const w = now.what, u = layer.querySelector('u'); if (!w || !u) return;
    const left = Math.min(1, Math.max(0, Math.ceil(w.end - (st.props['time-pos'] ?? w.from)) / Math.max(1, Math.ceil(w.end - w.from))));
    const s = `scaleX(${left.toFixed(3)})`; if (u.style.transform !== s) u.style.transform = s;
  }
  P.on('prop:time-pos', () => { if (now.what) bar(); });
  P.button({ id: 'av-what', order: 50, icon: ICON, title: 'What did they say? (W)', on: () => !!now.what, run: what });
  P.key('w', () => { if (st.open || P.small()) return false; what(); });
  P.key('escape', () => { if (st.open || !now.what) return false; end(); });

  // Automatic wants to know what is on: tell the title now, and again when the next programme starts.
  let progTimer = null;
  function programme() {
    clearTimeout(progTimer);
    const it = P.cur(), p = P.nowProg();
    if (!P.live() || !it) return;
    P.x('av.programme', it.chId, p ? String(p.title || '').slice(0, 300) : '').catch(() => {});
    if (p) progTimer = setTimeout(programme, Math.min(p.end - Date.now() + 1000, 6 * 3600000));
  }
  P.on('epg', programme);
  P.on('item', () => clearTimeout(progTimer)); P.on('queue', () => clearTimeout(progTimer));
})();
