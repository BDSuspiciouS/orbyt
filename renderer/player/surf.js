'use strict';
/* global Player, pl */
// Orbyt feature: browsing channels over the picture, and the channel banner (over the video).
// Arrow up and down open a small guide over the bottom of the picture; nothing switches until Enter. When another
// channel starts, a banner says which one it is and what is on. What the two need to know beyond the list that plays
// comes from src/features/surf.js.

// ---------- the thinking, without a window (test/surf-test.js) ----------
const Surf = {
  // The places in a list of n around place i: { offset: place }. The list goes round, and no channel shows twice.
  around(i, n) {
    const out = {}, seen = new Set();
    for (const d of [0, 1, -1, 2, -2]) { const j = (((i + d) % n) + n) % n; if (n && !seen.has(j)) { seen.add(j); out[d] = j; } }
    return out;
  },
  // Programmes as guides send them: in order, without broken ones and without the same one twice.
  tidy(list) {
    const out = [];
    for (const p of (Array.isArray(list) ? list : []).filter((x) => x && x.end > x.start).sort((a, b) => a.start - b.start)) if (!out.length || p.start > out[out.length - 1].start) out.push(p);
    return out;
  },
  // Where to start in such a list: what is on now, otherwise what comes first after now, otherwise nothing (-1).
  start(list, now) { const i = list.findIndex((p) => p.start <= now && p.end > now); return i >= 0 ? i : list.findIndex((p) => p.start > now); },
  state: (p, now) => (p.end <= now ? 'past' : p.start > now ? 'next' : 'now'),
  // How far back you may walk: only as far as the archive of the channel goes.
  first(list, now, days) { const i = list.findIndex((p) => p.end > now || (days > 0 && p.start >= now - days * 864e5)); return i < 0 ? list.length : i; },
  left(ms) { const m = Math.max(1, Math.round(ms / 60000)), h = Math.floor(m / 60); return h ? `${h} h ${m % 60 ? m % 60 + ' min ' : ''}left` : `${m} min left`; },
  mark: (h) => (!h ? '' : h >= 2000 ? '4K' : h >= 700 ? 'HD' : 'SD'),
};
if (typeof module !== 'undefined') module.exports = Surf;
else (() => {
  const { st, esc, clock, live, small } = Player;
  const layer = Player.layer('surf'), body = document.body;
  const LEAVE = 8000, REST = 180, BANNER = 4000, KEEP = 5 * 60000;
  const REWIND = '<svg viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 0 2.6-5.9L4 8.5"/><path d="M4 4v4.5h4.5M12 8v4.5l3 1.8"/></svg>';
  const BELL = '<svg viewBox="0 0 24 24"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>';
  const is = () => st.open === 'surf';
  const item = (i) => (st.queue ? st.queue.items[i] : null);
  const calm = () => document.documentElement.dataset.lite === '1' || matchMedia('(prefers-reduced-motion: reduce)').matches;
  let tv = false;
  const size = () => (Math.max(1, Math.min(1.7, innerHeight / 900)) * (tv ? 1.2 : 1)).toFixed(3);

  // ----- the controls stay out of the way of the banner and the browser, until somebody reaches for them -----
  let quietOn = false, userAt = -1e9, mouse = '';
  function quiet(on) { if (quietOn !== on) { quietOn = on; body.classList.toggle('surf-quiet', on); } }
  const controlsUp = () => !!st.open || (!quietOn && ui.classList.contains('show') && performance.now() - userAt < 3200);
  const reached = () => { userAt = performance.now(); quiet(false); hideBanner(); };
  document.addEventListener('mousemove', (e) => { const at = e.screenX + ',' + e.screenY; if (at !== mouse) { const first = !mouse; mouse = at; if (!first && !is()) reached(); } }, true);
  document.addEventListener('mousedown', () => { if (!is()) reached(); }, true);
  const SWITCH = /^(PageUp|PageDown|\d|r)$/i;
  document.addEventListener('keydown', (e) => {
    if (is() || !live() || small() || e.ctrlKey || e.altKey) return;
    if (SWITCH.test(e.key) || /^Arrow(Up|Down)$/.test(e.key)) { if (!controlsUp() && !st.props.pause) quiet(true); } else reached();
  }, true);
  Player.on('hide', () => quiet(false));
  Player.on('prop:pause', (v) => { if (v && !is()) reached(); });

  // ----- what is known about channels: the guide for a few minutes, colours and plans for as long as this list plays -----
  const guide = new Map(), info = new Map();   // liveId -> { at, list | null when it did not answer } ; liveId -> { tint, days, rec, reminders, recs }
  let busy = false, listNo = 0;
  const known = (it) => { const g = it && guide.get(it.liveId); return g && Date.now() - g.at < (g.list ? KEEP : 30000) ? g : null; };
  async function learn(places) {
    Player.x('surf.info', places).then((r) => { tv = !!(r && r.tv); if (box) box.style.zoom = size(); }, () => {});
    const need = places.filter((i) => !known(item(i)));
    if (busy || !need.length) return;   // one question at a time; the last place is asked again below
    busy = true;
    const of = listNo, got = await Player.x('surf.guide', need).catch(() => ({}));
    busy = false;
    if (of === listNo) {
      for (const i of need) { const id = item(i).liveId; guide.delete(id); guide.set(id, { at: Date.now(), list: Array.isArray(got[id]) ? Surf.tidy(got[id]) : null }); }
      while (guide.size > 300) guide.delete(guide.keys().next().value);
    }
    if (is()) { if (need.includes(at)) prog = -1; settle(); draw(); if (!restTimer) rest(); }
  }
  pl.on('pl:x.surf.info', (more) => {
    for (const id of Object.keys(more)) info.set(id, more[id]);
    if (is()) draw(); else if (bannerFor) drawBanner();
  });
  const about = (it) => info.get(String(it.liveId)) || {};
  const tint = (el, it) => { const t = about(it).tint; if (t) el.style.setProperty('--c', t); else el.style.removeProperty('--c'); };

  const marks = (it, h) => `${h ? `<span class="surf-mark">${h}</span>` : ''}${it.archive ? `<span class="surf-mark" title="Catch-up">${REWIND}</span>` : ''}${about(it).rec ? '<span class="surf-mark rec"><i></i>REC</span>' : ''}`;
  const name = (it) => `<span class="surf-num" translate="no">${esc(it.num || '')}</span><b translate="no">${esc(it.title)}</b>`;
  const bar = (p, now) => `<span class="surf-bar"><i style="width:${Math.max(0, Math.min(100, ((now - p.start) / (p.end - p.start)) * 100)).toFixed(1)}%"></i></span>`;

  // ---------- the browser ----------
  let at = 0, prog = -1, page = 0, pick = -1;   // the channel, the programme, the first programme in the strip, the button in focus (-1: none yet)
  let leaveTimer = 0, restTimer = 0, box = null, logos = new Map();

  function open(dir) {
    const n = st.queue ? st.queue.items.length : 0;
    if (!n) return;
    hideBanner();
    if (document.activeElement && document.activeElement !== body) document.activeElement.blur();   // Enter belongs to the browser now, not to a button under it
    at = n > 1 ? Surf.around(st.queue.index, n)[dir] ?? 1 - st.queue.index : 0;
    box = document.createElement('div'); box.className = 'surf-box'; box.style.zoom = size();
    box.innerHTML = '<button class="surf-row far" data-d="-2" tabindex="-1"></button><button class="surf-row" data-d="-1" tabindex="-1"></button><section class="surf-card"></section><button class="surf-row" data-d="1" tabindex="-1"></button><button class="surf-row far" data-d="2" tabindex="-1"></button><footer class="surf-keys"></footer>';
    layer.replaceChildren(box);
    Player.open('surf');
    body.classList.add('surf-open');
    land(false);
  }
  function stay() { clearTimeout(leaveTimer); leaveTimer = setTimeout(() => { if (is()) Player.open(null); }, LEAVE); }
  // On another channel: draw what is known at once, ask for the rest when the user stays there for a moment.
  function land(fast) { prog = -1; pick = -1; settle(); draw(fast); rest(fast); stay(); }
  function rest(fast) {
    clearTimeout(restTimer);
    restTimer = setTimeout(() => { restTimer = 0; if (!is()) return; if (fast) draw(); learn(Object.values(Surf.around(at, st.queue.items.length))); }, REST);
  }
  // The guide is in: stand on what is on now.
  function settle() {
    const g = known(item(at));
    if (g && g.list && (prog < 0 || prog >= g.list.length)) { prog = Surf.start(g.list, Date.now()); page = Math.max(0, prog); }
  }
  function walk(d, fast) {
    const n = st.queue.items.length;
    if (n > 1) { at = (((at + d) % n) + n) % n; land(fast); if (!fast) slide('Y', d * 34); } else stay();
  }
  function time(d) {
    stay();
    const g = known(item(at)), it = item(at);
    if (pick >= 0) { pick = Math.max(0, Math.min(1, pick + d)); draw(); return; }
    if (!g) return rest();
    if (!g.list || prog < 0) return;
    const to = prog + d;
    if (to >= g.list.length || to < Surf.first(g.list, Date.now(), it.archive ? about(it).days || 0 : 0)) return;
    show(to);
    slide('X', d * 26);
  }
  function show(i) { prog = i; pick = -1; if (i < page) page = i; if (i > page + 3) page = i - 3; draw(); }
  function slide(axis, by) {
    if (calm() || !box) return;
    const o = { duration: 340, easing: getComputedStyle(document.documentElement).getPropertyValue('--spring').trim() || 'ease-out' };
    const from = [{ transform: `translate${axis}(${by}px)` }, { transform: 'none' }];
    for (const el of axis === 'Y' ? box.querySelectorAll('.surf-row, .surf-card') : box.querySelectorAll('.surf-prog')) { el.getAnimations().forEach((a) => a.cancel()); el.animate(from, o); }
  }
  // Logos keep their element, so a channel that comes by again does not blink. Running through the list loads none.
  function logo(i, fast) {
    const it = item(i);
    let el = logos.get(i);
    if (!el) {
      el = document.createElement('span'); el.className = 'surf-logo'; el.setAttribute('translate', 'no');
      el.innerHTML = Player.logoHtml(fast ? '' : it.logo, it.title);
      if (fast) return el;
      logos.set(i, el);
      if (logos.size > 60) logos.delete(logos.keys().next().value);
    }
    return el;
  }
  function actions(p, state) {
    const it = item(at), a = about(it);
    if (state === 'past') return [{ a: 'archive', icon: REWIND, t: 'Watch from the archive' }];
    if (state === 'next') {
      const rem = (a.reminders || []).includes(p.start), rec = (a.recs || []).includes(p.start);
      return [{ a: 'remind', icon: BELL, on: rem, t: rem ? 'Remove the reminder' : 'Remind me' }, { a: 'record', icon: Player.I.rec, on: rec, t: rec ? 'Cancel recording' : 'Record' }];
    }
    return [{ a: 'go', icon: Player.I.play, t: at === st.queue.index ? 'Keep watching' : 'Watch' }];
  }
  function draw(fast) {
    if (!box || !st.queue || !item(at)) return;
    const now = Date.now(), near = Surf.around(at, st.queue.items.length), it = item(at), g = known(it);
    for (const el of box.querySelectorAll('.surf-row')) {
      const i = near[el.dataset.d], c = i === undefined ? null : item(i);
      el.classList.toggle('none', !c);
      if (!c) { el.replaceChildren(); continue; }
      const k = known(c), p = k && k.list && k.list.find((x) => x.start <= now && x.end > now);
      el.innerHTML = `${name(c)}<span class="surf-on" translate="no">${p ? esc(p.title) : ''}</span>`;
      el.firstElementChild.after(logo(i, fast));
    }
    const card = box.querySelector('.surf-card'), list = g && g.list, p = list && list[prog], state = p ? Surf.state(p, now) : 'now';
    tint(card, it);
    const does = actions(p, state);
    const when = !p ? '' : state === 'now' ? `<span>${clock(p.start)}</span>${bar(p, now)}<span>${clock(p.end)}</span><em>${Surf.left(p.end - now)}</em>`
      : `<span>${clock(p.start)} – ${clock(p.end)}</span><em>${state === 'past' ? 'Has been on' : 'Coming up'}</em>`;
    const chips = list && list.length ? list.slice(page, page + 4).map((x, i) => `<button class="surf-chip${page + i === prog ? ' on' : ''}" data-p="${page + i}" tabindex="-1"><small>${Surf.state(x, now) === 'now' ? 'Now' : clock(x.start)}</small><span translate="no">${esc(x.title)}</span></button>`).join('') : '';
    card.innerHTML = `<div class="surf-main"><div class="surf-who">${name(it)}${marks(it, at === st.queue.index ? Surf.mark(st.props['video-params/h']) : '')}</div>
      <div class="surf-prog">${p ? `<h2 translate="no">${esc(p.title)}</h2><div class="surf-when">${when}</div>` : !g ? '<i class="skel t"></i><i class="skel w"></i>' : `<h2 class="no">${g.list ? 'No guide for this channel' : 'The guide did not answer for this channel.'}</h2>`}</div></div>
      <div class="surf-acts">${does.map((d, i) => `<button class="surf-act${(pick < 0 ? i === 0 : i === pick) ? ' go' : ''}${i === pick ? ' at' : ''}" data-a="${d.a}" tabindex="-1">${d.icon}<span>${d.t}</span></button>`).join('')}</div>
      <div class="surf-strip">${chips || (!g ? '<i class="skel"></i>'.repeat(4) : '')}</div>`;
    card.prepend(logo(at, fast));
    const keys = pick >= 0 ? [['←→', 'Choose'], ['Enter', 'Do it'], ['Esc', 'Back']]
      : [...(st.queue.items.length > 1 ? [['↑↓', 'Channels']] : []), ...(list && list.length ? [['←→', 'Earlier and later']] : []), ['Enter', state === 'next' ? 'Remind or record' : does[0].t], ['Esc', 'Close']];
    const html = keys.map(([k, t]) => `<span><kbd translate="no">${k}</kbd><span>${t}</span></span>`).join(''), foot = box.querySelector('.surf-keys');
    if (foot._html !== html) { foot.innerHTML = html; foot._html = html; }
  }

  // ----- choosing -----
  let missed = 0;
  function act(a) {
    const g = known(item(at)), p = g && g.list && g.list[prog];
    if (a === 'go') { const i = at, same = i === st.queue.index; Player.open(null); if (!same) Player.call('go', i); return; }
    if (!p) return;
    stay();
    const q = st.queue;
    Player.x('surf.do', a, at, { title: p.title, start: p.start, end: p.end }).catch(() => Player.osd('That did not work.'));
    if (a === 'archive') { Player.open(null); clearTimeout(missed); missed = setTimeout(() => { if (st.queue === q && live()) Player.osd('This programme did not open. Your provider may not have it any more.', 5000); }, 9000); }
  }
  function enter() {
    const g = known(item(at)), p = g && g.list && g.list[prog], state = p ? Surf.state(p, Date.now()) : 'now';
    if (state === 'next' && pick < 0) { pick = 0; stay(); draw(); return; }   // two things to choose from
    act(actions(p, state)[Math.max(0, pick)].a);
  }
  pl.on('pl:x.surf.done', (r) => {
    if (r.act === 'archive' && r.ok) return;
    if (r.act === 'archive') clearTimeout(missed);
    Player.osd(!r.ok ? 'That did not work.' : r.act === 'remind' ? (r.on ? 'Orbyt will remind you a minute before it starts.' : 'Reminder removed.')
      : !r.on ? 'Recording cancelled.' : r.clash ? 'Planned, but it overlaps with another recording and your account cannot play that many at once.' : 'This will be recorded. Keep Orbyt open (it can be minimised).', 3500);
    if (is()) Player.x('surf.info', [at]).catch(() => {});
  });

  // ----- keys and mouse -----
  const arrow = (d) => (e) => {
    if (!live() || small()) return false;
    if (is()) return walk(d, e.repeat);
    if (st.open || Player.pref('surf.arrows', true) === false) return false;
    open(d);
  };
  Player.key('arrowup', arrow(-1));
  Player.key('arrowdown', arrow(1));
  Player.key('arrowleft', () => (is() ? time(-1) : false));
  Player.key('arrowright', () => (is() ? time(1) : false));
  Player.key('enter', () => (is() ? enter() : false));
  Player.key('space', (e) => (is() && e.pad ? enter() : false));   // the A button of a gamepad
  Player.key('escape', () => { if (!is() || pick < 0) return false; pick = -1; stay(); draw(); });
  let turned = 0;
  layer.addEventListener('wheel', (e) => {
    if (!is()) return;
    e.preventDefault();
    e.stopPropagation();   // the wheel is the volume elsewhere
    turned += e.deltaY;
    if (Math.abs(turned) >= 60) { const d = Math.sign(turned); turned = 0; walk(d); }
  }, { passive: false });
  layer.addEventListener('mousedown', (e) => e.preventDefault());   // the keyboard stays with the browser
  layer.addEventListener('mousemove', () => { if (is()) stay(); });
  layer.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!is()) return;
    const row = e.target.closest('.surf-row'), chip = e.target.closest('.surf-chip'), b = e.target.closest('.surf-act');
    if (row && !row.classList.contains('none')) { at = Surf.around(at, st.queue.items.length)[row.dataset.d]; act('go'); }
    else if (chip) { stay(); show(+chip.dataset.p); }
    else if (b) act(b.dataset.a);
    else if (e.target.closest('.surf-main, .surf-logo') && Surf.state((known(item(at)) || { list: [] }).list?.[prog] || { start: 0, end: Infinity }, Date.now()) === 'now') act('go');
  });
  Player.on('closed', (n) => {
    if (n !== 'surf') return;
    clearTimeout(leaveTimer); clearTimeout(restTimer); restTimer = 0; turned = 0;
    body.classList.remove('surf-open'); box = null; layer.replaceChildren(); logos.clear();
    if (!st.props.pause) quiet(true);   // what was hidden before stays hidden
  });

  // ---------- the banner ----------
  let bannerFor = null, bannerTimer = 0, bannerEl = null, heard = false;
  function banner() {
    hideBanner();
    if (!live() || small() || Player.pref('surf.banner', true) === false || controlsUp()) return;
    const it = Player.cur(); if (!it) return;
    quiet(true);
    bannerFor = it; heard = st.epgFor === it.liveId && st.epg.length > 0;
    bannerEl = document.createElement('div'); bannerEl.className = 'surf-banner'; bannerEl.style.zoom = size();
    layer.replaceChildren(bannerEl);
    drawBanner();
    Player.x('surf.info', [st.queue.index]).then((r) => { tv = !!(r && r.tv); if (bannerEl) bannerEl.style.zoom = size(); }, () => {});
    const since = performance.now();
    const leave = () => {
      if (st.loading && performance.now() - since < 12000) { bannerTimer = setTimeout(leave, 1000); return; }   // the picture is not there yet
      const el = bannerEl; bannerFor = null; bannerEl = null;
      el.classList.add('out'); bannerTimer = setTimeout(() => el.remove(), 320);
    };
    bannerTimer = setTimeout(leave, BANNER);
  }
  function hideBanner() { clearTimeout(bannerTimer); if (bannerEl || layer.querySelector('.surf-banner')) { bannerFor = null; bannerEl = null; if (!is()) layer.replaceChildren(); } }
  function drawBanner() {
    const it = bannerFor, now = Date.now(), list = Surf.tidy(st.epg), p = list.find((x) => x.start <= now && x.end > now), next = list.find((x) => x.start >= (p ? p.end : now));
    tint(bannerEl, it);
    if (!bannerEl.firstChild) { bannerEl.innerHTML = `<span class="surf-logo" translate="no">${Player.logoHtml(it.logo, it.title)}</span><div class="surf-main"></div>`; }
    bannerEl.lastElementChild.innerHTML = `<div class="surf-who">${name(it)}${marks(it, Surf.mark(st.props['video-params/h']))}</div>${!heard ? '<i class="skel t"></i><i class="skel w"></i><i class="skel n"></i>' : `
      ${p ? `<h2 translate="no">${esc(p.title)}</h2><div class="surf-when"><span>${clock(p.start)}</span>${bar(p, now)}<span>${clock(p.end)}</span><em>${Surf.left(p.end - now)}</em></div>` : ''}
      ${next ? `<div class="surf-next"><span>Next</span><span>${clock(next.start)}</span><b translate="no">${esc(next.title)}</b></div>` : ''}`}`;
  }
  Player.on('epg', () => { if (bannerFor && String(st.epgFor) === String(bannerFor.liveId)) { heard = true; drawBanner(); } });
  Player.on('prop:video-params/h', () => { if (bannerFor) drawBanner(); });

  // ---------- the world changes ----------
  Player.on('queue', () => { listNo++; guide.clear(); info.clear(); clearTimeout(missed); if (is()) Player.open(null); if (!live()) quiet(false); setTimeout(banner); });
  Player.on('item', () => { if (is()) Player.open(null); banner(); });
  Player.on('opened', (n) => { if (n !== 'surf') { hideBanner(); quiet(false); } });
  Player.on('shape', () => { quiet(false); hideBanner(); if (wanted > Date.now() && !small()) { wanted = 0; if (live() && !st.open) open(1); } });
  // asked for from the command bar, while the picture may still be on its way to full
  let wanted = 0;
  pl.on('pl:x.surf.open', () => { if (!live() || is()) return; if (small()) wanted = Date.now() + 4000; else { Player.open(null); open(1); } });
})();
