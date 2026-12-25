'use strict';
// Orbyt feature: the Sport screen and the kick-off guard (main window). The main process reads the guide
// (src/features/sport.js); this file shows what it found, on this screen, on Home, in Settings and in a banner.
const SPORT_KIND = {
  football: ['Football', I.ball],
  motorsport: ['Motorsport', '<svg viewBox="0 0 24 24"><path d="M5 21V4M5 4h14v10H5M9.7 4v10M14.4 4v10M5 9h14"/></svg>'],
  tennis: ['Tennis', '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M5.5 5.8c3.6 3.4 3.6 9 0 12.4M18.5 5.8c-3.6 3.4-3.6 9 0 12.4"/></svg>'],
  basketball: ['Basketball', '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 3v18M3 12h18M5.8 5.5c3.4 3.7 3.4 9.3 0 13M18.2 5.5c-3.4 3.7-3.4 9.3 0 13"/></svg>'],
  cycling: ['Cycling', '<svg viewBox="0 0 24 24"><circle cx="6" cy="16" r="3.7"/><circle cx="18" cy="16" r="3.7"/><path d="m6 16 3.5-7h6L18 16M9.5 9l3 7L15.5 9M8 9h3M15.5 9l-.7-3H17"/></svg>'],
  darts: ['Darts', '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/></svg>'],
  combat: ['Fighting', '<svg viewBox="0 0 24 24"><path d="M7 15V8a4 4 0 0 1 4-4h3a4 4 0 0 1 4 4v3.500a5 5 0 0 1-2 4V20H8v-3.500M7 12.500a2.5 2.5 0 0 1 0-5M11 10h7"/></svg>'],
  american: ['American sports', '<svg viewBox="0 0 24 24"><path d="M4 20C2.5 11 11 2.5 20 4c1.5 9-7 17.5-16 16zM9 15l6-6M10 11.500l2.5 2.500M11.5 10l2.5 2.5"/></svg>'],
  other: ['Other', '<svg viewBox="0 0 24 24"><path d="M8 4h8v5a4 4 0 0 1-8 0zM8 5.500H4.500c0 3 1.3 4.5 3.7 4.700M16 5.500h3.500c0 3-1.3 4.5-3.7 4.700M12 13v4M8.5 20h7M10 17h4"/></svg>'],
};
const sportName = (k) => (SPORT_KIND[k] || SPORT_KIND.other)[0], sportIcon = (k) => (SPORT_KIND[k] || SPORT_KIND.other)[1];
const SPORT_CH = /(^|[^a-z])(sport\w*|deportes?|esportes?|spor|eurosports?|supersports?|espn ?\d*|dazn ?\d*|bein|viaplay|laliga|bundesliga|nba|nfl|tennis|golf|football|voetbal|futbol|motorsport)(?![a-z])/;
const sportMemo = new WeakMap();
// Does this provider have sport at all? Looked up once per list.
function hasSport() {
  const list = S.lists.live; if (!list || !list.length) return false;
  if (!sportMemo.has(list)) {
    const cats = new Set((S.cats.live || []).filter((c) => SPORT_CH.test(norm(c._raw || c.name))).map((c) => String(c.id)));
    sportMemo.set(list, list.some((c) => cats.has(String(c.cat)) || SPORT_CH.test(norm(c.name))));
  }
  return sportMemo.get(list);
}
const sportState = { chip: 'all', sel: '', more: new Set() };

// Asks for what is on and makes channels of the ids: the best picture first, one entry per channel.
async function sportLoad() {
  const d = await orbyt.x('sport.today', [...S.byId.live.keys()], ORBYT_LANG);
  d.events = d.events.map(sportEvent).filter(Boolean);
  return d;
}
function sportEvent(ev) {
  const seen = new Map();
  for (const x of ev.ch) { const c = S.byId.live.get(x.id); if (c && !seen.has(c)) seen.set(c, x); }
  if (!seen.size) return null;
  const rank = (c) => (isFav('live', c.id) ? 10 : 0) + (QRANK[c.quality || ''] || 0) - (c.backup ? 5 : 0);
  ev.on = [...seen].map(([c, x]) => ({ c, p: { title: ev.title, start: x.start, end: x.end } })).sort((a, b) => rank(b.c) - rank(a.c));
  ev.pick = 0;
  return ev;
}
const sportNow = (ev) => ev.on.some((x) => x.p.start <= Date.now() && x.p.end > Date.now()) && ev.start <= Date.now();
const sportPct = (ev) => Math.max(0, Math.min(100, ((Date.now() - ev.start) / (ev.end - ev.start)) * 100)).toFixed(1);
const sportIn = (t) => { const m = Math.max(1, Math.round((t - Date.now()) / 60000)); return m < 60 ? `in ${m} min` : `in ${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; };
// Up and down in the player go from match to match: every live match with the channel you chose for it.
function sportPlay(ev, live, big) {
  const list = [...new Set((live.includes(ev) ? live : [ev]).map((x) => x.on[x.pick].c))], c = ev.on[ev.pick].c;
  const here = sportPlaying(ev);
  if (here && here === c) { if (big) Stage.expand(); return; }
  (big ? playChannel : tune)(list, list.indexOf(c));
}
function sportPlaying(ev) {
  if (!S.playing || S.playing.mode !== 'live') return null;
  const id = S.playing.key.slice(5), c = S.byId.live.get(isNaN(id) ? id : +id) || S.byId.live.get(id);
  return ev.on.some((x) => x.c === c) ? c : null;
}

// ----- following -----
async function sportFollow(t, name, on) {
  try {
    await orbyt.x('sport.follow', t, name, on);
    toast(on ? `Orbyt tells you when ${name} is about to start.` : `You no longer follow ${name}.`);
    return true;
  } catch (e) { toast(e.message, true); return false; }
}
const sportKey = (s) => norm(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
async function sportFollowMenu(e, ev, done) {
  const at = e.clientX ? e : (() => { const r = e.currentTarget.getBoundingClientRect(); return { x: r.left, y: r.bottom + 6 }; })();
  const list = await orbyt.x('sport.follows').catch(() => []);
  const item = (t, name, sub) => { const f = list.find((x) => x.t === t && (x.n === name || sportKey(x.n) === sportKey(name))); return { label: name, raw: true, on: !!f, sub, run: async () => { if (await sportFollow(t, f ? f.n : name, !f)) done(); } }; };
  const items = [...(ev.kind === 'match' ? [item('team', ev.a, sportName(ev.sport)), item('team', ev.b, sportName(ev.sport))] : []), ...(ev.comp ? [item('comp', ev.comp, 'Every match and race')] : [])];
  if (!items.length) return toast('The guide does not say which competition this is, so there is nothing to follow.');
  menuOpen(at, [{ head: 'Follow' }, ...items]);
}

// ----- four at once -----
function sportRoom() {
  const max = (S.account && +S.account.maxConnections) || 0;
  return max ? Math.max(0, max - new Set(S.recs.active.map((r) => r.channelId)).size) : 4;
}
// Up to four different channels: the teams you follow first, then matches, then the rest.
function sportTogether(live) {
  const list = [...live].sort((a, b) => !!b.mine - !!a.mine || (b.kind === 'match') - (a.kind === 'match')), out = [];
  for (const ev of list) { const x = [ev.on[ev.pick], ...ev.on].find((y) => !out.includes(y.c)); if (x) out.push(x.c); }
  return out.slice(0, 4);
}
async function sportWatchTogether(live) {
  live = live || (await sportLoad()).events.filter(sportNow);
  const chans = sportTogether(live), n = Math.min(chans.length, sportRoom());
  if (chans.length < 2) return toast('There are no two matches on right now.');
  if (n < 2) return toast('Your subscription has room for one picture right now, so matches cannot play next to each other.', true);
  openMulti(chans.slice(0, n));
}

// ----- cards -----
const sportCrest = (name) => `<i class="sport-crest" style="--c:${css3(nameTint(name))}" translate="no" aria-hidden="true">${initials(name)}</i>`;
const sportWho = (ev) => (ev.kind === 'match' ? `<span class="sport-side">${sportCrest(ev.a)}<b translate="no">${esc(ev.a)}</b></span><span class="sport-side">${sportCrest(ev.b)}<b translate="no">${esc(ev.b)}</b></span>`
  : `<span class="sport-side solo"><i class="sport-crest">${sportIcon(ev.sport)}</i><b translate="no">${esc(ev.title)}</b></span>`);
const sportLine = (ev) => (ev.comp ? `<span translate="no">${esc(ev.comp)}</span>` : `<span>${sportName(ev.sport)}</span>`);
const sportOn = (ev) => `<span class="sport-ch" translate="no">${esc(ev.on[ev.pick].c.name)}</span>${ev.on.length > 1 ? `<small>+${ev.on.length - 1}</small>` : ''}`;
function sportCard(ev, run) {
  const el = h(`<button class="sport-card" data-id="${esc(ev.id)}"><span class="sport-top">${sportLine(ev)}${ev.mine ? `<span class="sport-mine" title="You follow this">${I.star}</span>` : ''}<em class="chip live">LIVE</em></span>
    <span class="sport-who">${sportWho(ev)}</span><span class="sport-foot">${sportOn(ev)}<span class="bar"><i style="width:${sportPct(ev)}%"></i></span></span></button>`);
  sportTint(el, ev);
  el.onclick = run;
  return el;
}
function sportTint(el, ev) {
  el.style.setProperty('--c', css3(nameTint(ev.kind === 'match' ? ev.a : ev.comp || ev.title)));
  el.style.setProperty('--sport-b', css3(nameTint(ev.kind === 'match' ? ev.b : ev.title)));
}

// ----- the screen -----
addView('sport', () => Sport(), { label: 'Sport', icon: I.ball, order: 35, show: hasSport });
function Sport() {
  const root = h(`<div class="view scroll sport"><header class="sport-head"><h1>Sport</h1><div class="sport-chips" role="group" aria-label="Sport"></div></header>
    <section class="sport-hero"><div class="sport-info"><div class="skel sport-sk1"></div><div class="skel sport-sk2"></div><div class="skel sport-sk3"></div></div><div class="sport-stage"><div class="sport-box"></div></div></section>
    <div class="sport-rest"></div></div>`);
  const hero = $('.sport-hero', root), info = $('.sport-info', root), box = $('.sport-box', root), rest = $('.sport-rest', root), chips = $('.sport-chips', root);
  let data = null, live = [], cur = null, slot = null, failed = false, drawn = '';
  const find = (id) => data && data.events.find((x) => x.id === id);
  const mineFirst = (a, b) => !!b.mine - !!a.mine || a.start - b.start;

  // The picture has its place here while it shows the match the screen is about (or while nothing plays).
  function offer() {
    const want = !!cur && sportNow(cur) && (!S.playing || !!sportPlaying(cur));
    if (want && !slot) slot = Stage.mount(box); else if (!want && slot) { slot.unmount(); slot = null; }
  }
  function drawHero() {
    if (!cur) { hero.classList.add('hidden'); offer(); return; }
    hero.classList.remove('hidden');
    const ev = cur, on = sportNow(ev), x = ev.on[ev.pick], c = x.c, playing = sportPlaying(ev);
    sportTint(hero, ev);
    if (!pageOpen()) ambientFrom(nameTint(ev.kind === 'match' ? ev.a : ev.comp || ev.title));
    const long = Math.max(ev.a.length, ev.b.length, ev.kind === 'match' ? 0 : ev.title.length * .7);
    info.innerHTML = `<div class="sport-eye">${on ? '<em class="chip live">LIVE</em>' : `<span>${esc(sportIn(ev.start))}</span>`}<span class="sport-ic">${sportIcon(ev.sport)}</span>${sportLine(ev)}</div>
      <h2 class="${long > 26 ? 'len-l' : long > 13 ? 'len-m' : ''}">${ev.kind === 'match' ? `<span translate="no">${esc(ev.a)}</span><span translate="no">${esc(ev.b)}</span>` : `<span translate="no">${esc(ev.title)}</span>`}</h2>
      <div class="sport-meta">${on ? `<span>Since ${clock(ev.start)}</span><div class="bar"><i style="width:${sportPct(ev)}%"></i></div><span data-left>${minsLeft(ev.end - Date.now())}</span>` : `<span>${sportDay(ev.start)}</span><span>${clock(ev.start)} – ${clock(ev.end)}</span>`}</div>
      <div class="sport-pick" role="group" aria-label="Channel">${ev.on.slice(0, 6).map((y, i) => `<button data-ch="${i}" class="${i === ev.pick ? 'on' : ''}" aria-pressed="${i === ev.pick}"><span class="t-logo">${logoHtml(y.c.logo, y.c.name)}</span><b translate="no">${esc(y.c.name)}</b>${y.c.cc ? `<small translate="no">${esc(y.c.cc)}</small>` : ''}${y.c.quality ? `<span class="chip-q q${esc(y.c.quality.toLowerCase())}">${esc(y.c.quality)}</span>` : ''}</button>`).join('')}</div>
      <div class="sport-acts">${on ? `<button class="btn primary big" data-a="watch">${playing === c ? I.expand : I.play}<span>${playing === c ? 'Full screen' : 'Watch'}</span></button>`
        : `<button class="btn primary big" data-a="remind">${I.bell}<span>${hasReminder(c.id, x.p.start) ? 'Remove reminder' : 'Remind me'}</span></button>`}
        <button class="btn big ${on ? recOn(c.id) ? 'rec-on' : '' : recScheduled(c.id, x.p.start) ? 'rec-on' : ''}" data-a="rec">${I.rec}<span>${on ? recOn(c.id) ? 'Stop recording' : 'Record' : recScheduled(c.id, x.p.start) ? 'Cancel recording' : 'Record'}</span></button>
        <button class="btn big icon sport-star ${ev.mine ? 'on' : ''}" data-a="follow" title="Follow" aria-label="Follow">${I.star}</button></div>`;
    const still = $(':scope > .stage-still', box), away = $(':scope > .stage-away', box);
    box.innerHTML = `<button class="sport-art" data-a="${on ? 'watch' : 'remind'}" aria-label="${on ? 'Watch' : 'Remind me'}">${ev.kind === 'match' ? sportCrest(ev.a) + '<span class="sport-vs">v</span>' + sportCrest(ev.b) : `<i class="sport-crest">${sportIcon(ev.sport)}</i>`}${on ? `<span class="sport-go">${I.play}</span>` : ''}</button>`;
    if (still) box.prepend(still); if (away) box.append(away);
    offer();
    $$('.sport-card', rest).forEach((el) => el.classList.toggle('on', el.dataset.id === ev.id));
  }
  function choose(ev, play) {
    const same = cur === ev;
    cur = ev; sportState.sel = ev.id;
    if (play) sportPlay(ev, live, same && !!sportPlaying(ev));
    drawHero();
    if (!same) root.scrollTo({ top: 0, behavior: 'smooth' });
  }
  hero.onclick = async (e) => {
    const ch = e.target.closest('[data-ch]'), b = e.target.closest('[data-a]'), ev = cur;
    if (!ev || (!ch && !b)) return;
    if (ch) {
      ev.pick = +ch.dataset.ch;
      if (sportPlaying(ev)) sportPlay(ev, live, false);
      drawHero(); const f = $(`[data-ch="${ev.pick}"]`, info); if (f) f.focus({ preventScroll: true });
      return;
    }
    const a = b.dataset.a, { c, p } = ev.on[ev.pick];
    if (a === 'watch') return sportPlay(ev, live, !!sportPlaying(ev));
    if (a === 'follow') return sportFollowMenu({ clientX: e.clientX, clientY: e.clientY, x: e.clientX, y: e.clientY, currentTarget: b }, ev, load);
    if (a === 'remind') await toggleReminder(c, p);
    if (a === 'rec') await (sportNow(ev) ? recordNow(c) : toggleSchedule(c, p));
    if (root.isConnected && cur === ev) { drawHero(); drawRest(true); const f = $(`.sport-acts [data-a="${a}"]`, info); if (f) f.focus({ preventScroll: true }); }
  };

  function drawChips() {
    const n = {}; for (const ev of data.events) n[ev.sport] = (n[ev.sport] || 0) + 1;
    if (sportState.chip !== 'all' && !n[sportState.chip]) sportState.chip = 'all';
    const kinds = Object.keys(SPORT_KIND).filter((k) => n[k]);
    chips.innerHTML = kinds.length < 2 ? '' : [['all', 'All', data.events.length], ...kinds.map((k) => [k, sportName(k), n[k]])]
      .map(([k, name, c]) => `<button data-k="${k}" class="${sportState.chip === k ? 'on' : ''}" aria-pressed="${sportState.chip === k}">${k === 'all' ? '' : sportIcon(k)}<span>${name}</span><small>${c}</small></button>`).join('');
  }
  chips.onclick = (e) => { const b = e.target.closest('[data-k]'); if (!b) return; sportState.chip = b.dataset.k; cur = null; drawAll(); const f = $(`[data-k="${sportState.chip}"]`, chips); if (f) f.focus({ preventScroll: true }); };

  function item(ev) {
    const x = ev.on[0], rem = hasReminder(x.c.id, x.p.start), rec = recScheduled(x.c.id, x.p.start);
    const el = h(`<div class="sport-item ${ev.mine ? 'mine' : ''}" data-id="${esc(ev.id)}"><button class="sport-main"><span class="sport-top"><span class="sport-ic">${sportIcon(ev.sport)}</span>${sportLine(ev)}</span><span class="sport-who">${sportWho(ev)}</span><span class="sport-foot">${sportOn(ev)}</span></button>
      <span class="sport-do"><button data-a="follow" class="${ev.mine ? 'on star' : ''}" title="Follow" aria-label="Follow">${I.star}</button><button data-a="remind" class="${rem ? 'on' : ''}" title="${rem ? 'Remove reminder' : 'Remind me'}" aria-label="${rem ? 'Remove reminder' : 'Remind me'}" aria-pressed="${rem}">${I.bell}</button><button data-a="rec" class="${rec ? 'on rec' : ''}" title="${rec ? 'Cancel recording' : 'Record'}" aria-label="${rec ? 'Cancel recording' : 'Record'}" aria-pressed="${!!rec}">${I.rec}</button></span></div>`);
    sportTint(el, ev);
    return el;
  }
  const again = (id, a) => { const el = $$('.sport-item', rest).find((x) => x.dataset.id === id), b = el && $(a ? `[data-a="${a}"]` : '.sport-main', el); if (b) b.focus({ preventScroll: true }); };
  rest.addEventListener('click', async (e) => {
    const el = e.target.closest('.sport-item'); if (!el) return;
    const ev = find(el.dataset.id), b = e.target.closest('[data-a]'); if (!ev) return;
    if (!b) return choose(ev, false);
    const a = b.dataset.a, { c, p } = ev.on[0];
    if (a === 'follow') return sportFollowMenu({ clientX: e.clientX, clientY: e.clientY, x: e.clientX, y: e.clientY, currentTarget: b }, ev, async () => { await load(); again(ev.id, a); });
    b.disabled = true;
    if (a === 'remind') await toggleReminder(c, p); else await toggleSchedule(c, p);
    if (root.isConnected) { drawRest(true); if (cur === ev) drawHero(); again(ev.id, a); }
  });

  // One start time, one node on the line, everything that starts then next to it.
  function timeline(key, title, list) {
    if (!list.length) return null;
    const all = sportState.more.has(key) ? list : list.slice(0, 40);
    const sec = h(`<section class="sport-sec"><header><h3>${title}</h3><small>${list.length}</small></header><div class="sport-line"></div></section>`);
    const line = $('.sport-line', sec), at = new Map();
    for (const ev of all) { const k = clock(ev.start); if (!at.has(k)) at.set(k, []); at.get(k).push(ev); }
    for (const [k, evs] of at) {
      const near = evs[0].start - Date.now() < 3 * 3600e3;
      const n = h(`<div class="sport-node"><div class="sport-time"><b>${k}</b>${near ? `<small>${sportIn(evs[0].start)}</small>` : ''}</div><div class="sport-items"></div></div>`);
      evs.sort(mineFirst).forEach((ev) => $('.sport-items', n).append(item(ev)));
      line.append(n);
    }
    if (all.length < list.length) { const b = h(`<button class="btn sport-more">Show ${list.length - all.length} more</button>`); b.onclick = () => { sportState.more.add(key); drawRest(true); }; sec.append(b); }
    return sec;
  }
  function drawRest(force) {
    const evs = data.events.filter((x) => x.end > Date.now() && (sportState.chip === 'all' || x.sport === sportState.chip));
    live = evs.filter(sportNow).sort(mineFirst);
    const soon = [], later = [], next = [], after = [], now = Date.now(), mid = new Date().setHours(24, 0, 0, 0), mid2 = new Date(mid).setHours(24, 0, 0, 0);
    for (const ev of evs) if (!live.includes(ev)) (ev.start < now + 3 * 3600e3 ? soon : ev.start < mid ? later : ev.start < mid2 ? next : after).push(ev);
    // nothing changed since the last look: leave the page alone, only the minutes move
    const sig = JSON.stringify([sportState.chip, live.map((x) => x.id), evs.length, soon.length, later.length, next.length, evs.map((x) => (x.mine ? 1 : 0)).join('')]);
    if (!cur || !evs.includes(cur)) { cur = evs.find((x) => x.id === sportState.sel && (sportNow(x) || sportPlaying(x))) || live.find(sportPlaying) || live[0] || evs[0] || null; force = true; drawHero(); }
    if (!force && sig === drawn) return false;
    drawn = sig;
    const keep = root.scrollTop;
    rest.innerHTML = '';
    if (live.length > 1 || (live.length && cur !== live[0])) {
      const max = S.account && +S.account.maxConnections, n = Math.min(sportTogether(live).length, sportRoom());
      const sec = h(`<section class="sport-sec"><header><h3>On now</h3><small>${live.length}</small>${n >= 2 ? `<span class="sport-fit">${n < Math.min(4, live.length) && max ? `<span>${S.recs.active.length ? 'There is room for' : 'Your subscription allows'} ${n} at once</span>` : ''}<button class="btn" data-multi><svg viewBox="0 0 24 24"><rect x="3" y="4" width="8" height="7" rx="1.5"/><rect x="13" y="4" width="8" height="7" rx="1.5"/><rect x="3" y="13" width="8" height="7" rx="1.5"/><rect x="13" y="13" width="8" height="7" rx="1.5"/></svg><span>Watch ${n} together</span></button></span>` : ''}</header><div class="sport-live"></div></section>`);
      const show = sportState.more.has('live') ? live : live.slice(0, 12);
      show.forEach((ev) => { const el = sportCard(ev, () => choose(ev, true)); el.classList.toggle('on', ev === cur); $('.sport-live', sec).append(el); });
      if (show.length < live.length) { const b = h(`<button class="btn sport-more">Show ${live.length - show.length} more</button>`); b.onclick = () => { sportState.more.add('live'); drawRest(true); }; sec.append(b); }
      const m = $('[data-multi]', sec); if (m) m.onclick = () => sportWatchTogether(live);
      rest.append(sec);
    }
    if (!evs.length) rest.append(h(`<div class="sport-empty"><span>${I.ball}</span><b>${data.empty ? 'Your provider sends no TV guide for these channels' : 'No matches in the guide today'}</b><p>${data.empty ? 'Orbyt finds matches by reading the guide. You can still watch the sports channels below.' : 'It is a quiet day. This is what the sports channels have on anyway.'}</p></div>`));
    for (const s of [timeline('soon', 'Starting soon', soon), timeline('later', 'Later today', later), timeline('next', 'Tomorrow', next), timeline('after', 'After that', after)]) if (s) rest.append(s);
    // with little to choose from, the sports channels themselves
    if (evs.length < 6 && sportState.chip === 'all') {
      const chans = [...new Set(data.sport.map((id) => S.byId.live.get(id)).filter(Boolean))].slice(0, 12);
      const tiles = chans.map((c) => { const t = liveTile(c, chans); getEpg(c.id).then((l) => { if (t.isConnected) fillTile(t, l); }); return t; });
      const row = rowEl('On the sports channels now', tiles); if (row) rest.append(row);
    }
    root.scrollTop = keep;
    return true;
  }
  function drawAll() { drawChips(); drawn = ''; drawRest(true); drawHero(); }
  async function load() {
    try {
      const d = await sportLoad(); if (!root.isConnected && root.dataset.gone) return;
      const was = cur && cur.id, pick = cur && cur.on[cur.pick].c;
      data = d; failed = false; cur = (was && find(was)) || null;
      if (cur) cur.pick = Math.max(0, cur.on.findIndex((x) => x.c === pick));
      drawAll();
    } catch {
      if (data) return; // what is on screen is still good
      failed = true; hero.classList.add('hidden');
      rest.innerHTML = '';
      const el = h(`<div class="sport-empty"><span>${I.ball}</span><b>The TV guide did not answer</b><p>Orbyt finds matches by reading the guide of your provider. Try again in a moment.</p><button class="btn primary">Try again</button></div>`);
      $('button', el).onclick = () => { rest.innerHTML = ''; hero.classList.remove('hidden'); load(); };
      rest.append(el);
    }
  }
  load();
  onPlayer(() => {
    if (!data) return;
    const ev = live.find((x) => sportPlaying(x) && (x === cur || !sportPlaying(cur || x)));
    if (ev && ev !== cur && !(cur && sportPlaying(cur))) { cur = ev; sportState.sel = ev.id; }
    if (ev) { const i = ev.on.findIndex((x) => x.c === sportPlaying(ev)); if (i >= 0) ev.pick = i; }
    if (cur) drawHero();
  });
  let turns = 0;
  const tick = setInterval(() => {
    if (document.hidden || !data) return;
    if (++turns % 20 === 0) { load(); return; }
    if (!drawRest(false)) {
      if (cur) { const b = $('.sport-meta .bar i', info), l = $('[data-left]', info); if (b) b.style.width = sportPct(cur) + '%'; if (l) l.textContent = minsLeft(cur.end - Date.now()); }
      for (const el of $$('.sport-card', rest)) { const ev = find(el.dataset.id), b = $('.bar i', el); if (ev && b) b.style.width = sportPct(ev) + '%'; }
    } else if (cur) drawHero();
  }, 30000);
  const person = () => load();
  document.addEventListener('orbyt:person', person);
  onLeave(() => { root.dataset.gone = '1'; clearInterval(tick); document.removeEventListener('orbyt:person', person); });
  return root;
}
const sportDay = (t) => { const d = Math.round((new Date(t).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 864e5); return d <= 0 ? 'Today' : d === 1 ? 'Tomorrow' : new Date(t).toLocaleDateString(ORBYT_LOCALE, { weekday: 'long' }); };

// ----- Home -----
addHomeRow({ id: 'sport', order: 25, build: async () => {
  if (!hasSport() || !may('view', 'sport')) return null;
  // Reading a whole guide is work: right after the start Orbyt lets Home settle first.
  if (!sportState.warm) await new Promise((r) => setTimeout(r, 5000));
  sportState.warm = true;
  if (S.view !== 'home') return null;
  const live = (await sportLoad()).events.filter(sportNow).sort((a, b) => !!b.mine - !!a.mine || a.start - b.start).slice(0, 8);
  return rowEl('Sport on now', live.map((ev) => sportCard(ev, () => sportPlay(ev, live, true))), { more: () => go('sport'), moreLabel: 'All sport' });
} });

// ----- commands -----
const sportOk = () => hasSport() && may('view', 'sport');
addCommand({ id: 'sport.now', title: 'Sport on now', hint: 'Matches and races that are live, and what starts soon', icon: I.ball, act: 'Open', keywords: 'match football live score wedstrijd voetbal sport nu bezig kick-off', when: sportOk, run: () => go('sport') });
addCommand({ id: 'sport.together', title: 'Watch matches together', hint: 'Up to four live matches next to each other', icon: I.ball, act: 'Open', keywords: 'multiview four split wedstrijden samen naast elkaar vier', when: sportOk, run: () => run(sportWatchTogether()) });
addCommand({ id: 'sport.follow', title: 'Follow a team', hint: 'Orbyt tells you when they are about to play', icon: I.star, act: 'Follow', keywords: 'follow team club competition volg volgen favoriete', when: sportOk, run: () => sportAsk(),
  arg: (text) => { const m = /^(?:follow|volg)\s+(.{2,60})$/i.exec(text.trim()); return m ? { title: `Follow ${m[1]}`, hint: 'Orbyt tells you when they are about to play', run: () => sportFollow('team', m[1], true) } : undefined; } });
async function sportAsk() {
  const n = await askText('Follow a team', 'Type the name the way the TV guide writes it, like “Ajax” or “Arsenal”.', '', 'Follow');
  return n ? sportFollow('team', n, true) : false;
}

// ----- Settings -----
addSettings({ id: 'sport', title: 'Sport', icon: I.ball, order: 55, lead: 'Orbyt finds matches by reading the TV guide of your provider. Nothing leaves this PC.', keywords: 'match football kick-off follow team wedstrijd voetbal volgen', render() {} });
addSettingsRows('sport', (ui) => {
  const list = h('<div class="set-group sport-follows"></div>');
  const draw = async () => {
    const f = await orbyt.x('sport.follows').catch(() => []);
    list.innerHTML = '';
    if (!f.length) list.append(h('<div class="set-row"><div class="lbl"><b>You follow nobody yet</b><span>Press the star at a match, or add a team here.</span></div></div>'));
    for (const x of f) {
      const r = h(`<div class="set-row"><div class="lbl"><b translate="no">${esc(x.n)}</b><span>${x.t === 'comp' ? 'Competition' : 'Team'}</span></div><div class="ctl"><button class="btn small">Stop following</button></div></div>`);
      $('button', r).onclick = async () => { const i = [...list.children].indexOf(r); if (await sportFollow(x.t, x.n, false)) { await draw(); const b = $$('button', list); if (b.length) b[Math.min(i, b.length - 1)].focus(); } };
      list.append(r);
    }
    const add = h(`<div class="set-row"><div class="lbl"><b>Add a team</b><span>Also when they do not play in the next two days.</span></div><div class="ctl"><button class="btn small">${I.plus || ''}<span>Follow a team</span></button></div></div>`);
    $('button', add).onclick = async () => { if (await sportAsk()) draw(); };
    list.append(add);
  };
  draw();
  const replan = () => orbyt.x('sport.replan').catch(() => {});
  const before = ui.choiceRow('How long before the start', 'Enough time to get a drink, or just in time.', { value: pref('sport.before', 5), options: [[2, '2 min'], [5, '5 min'], [10, '10 min'], [30, '30 min']], keys: 'minutes kick-off minuten aftrap', save: async (v) => { await setPref('sport.before', v); replan(); } });
  return [ui.cap('Kick-off'), ui.group(ui.switchRow('Tell me when a match I follow starts', 'In Orbyt, over the picture, and as a Windows notification when Orbyt is in the background.', { on: pref('sport.tell', true), keys: 'notification reminder melding aftrap', save: async (on) => { await setPref('sport.tell', on); replan(); } }), before), ui.cap('Who you follow'), list];
});
document.addEventListener('orbyt:person', () => orbyt.x('sport.replan').catch(() => {}));

// ----- a match you follow is about to start -----
const sportSoon = new Map(); // id -> { ev, banner, tick }
function sportStarts(raw) {
  const ev = sportEvent({ ...raw }); // only channels this window may show
  if (!ev) return;
  const c = ev.on[0].c;
  const text = () => { const m = Math.round((ev.start - Date.now()) / 60000); return `<b translate="no">${esc(ev.title)}</b> <span>${m > 1 ? `starts in ${m} minutes on` : m === 1 ? 'starts in 1 minute on' : Date.now() - ev.start < 60000 ? 'starts now on' : 'has started on'}</span> <b translate="no">${esc(c.name)}</b>`; };
  sportGone(ev.id);
  const bn = showBanner({ id: 'sport:' + ev.id, icon: I.ball, tone: 'ok', html: text(), actions: [{ label: 'Watch', primary: true, run: () => { sportGone(ev.id); sportWatch(ev); } }], onDismiss: () => sportGone(ev.id) });
  const tick = setInterval(() => { if (!bn.el.isConnected || Date.now() > Math.min(ev.end, ev.start + 10 * 60000)) sportGone(ev.id); else bn.text(text()); }, 20000);
  sportSoon.set(ev.id, { ev, bn, tick });
  if (Stage.shape === 'full') orbyt.x('sport.card', { id: ev.id, title: ev.title, channel: c.name, start: ev.start, end: ev.end }).catch(() => {});
}
function sportGone(id) { const x = sportSoon.get(id); if (!x) return; sportSoon.delete(id); clearInterval(x.tick); x.bn.close(); }
function sportWatch(ev) { const list = ev.on.map((x) => x.c); playChannel(list, 0); }
orbyt.on('x:sport.soon', sportStarts);
orbyt.on('x:sport.watch', (raw) => { sportGone(raw.id); const ev = sportEvent({ ...raw }); if (ev) sportWatch(ev); });
orbyt.on('x:sport.answered', ({ id, watch }) => { const x = sportSoon.get(id); if (!x) return; sportGone(id); if (watch) sportWatch(x.ev); });
