'use strict';
// ---------- HOME ----------
// What you were watching and can still watch. Titles behind the PIN or in a hidden category stay out,
// and so does anything your provider or your disk no longer has.
function continueList() {
  const out = [], seen = new Set();
  const recs = new Map((S.recs.done || []).map((r) => [String(r.id), r]));
  const entries = Object.entries(S.user.progress).filter(([, p]) => p && !p.done && p.pos > 30 && p.dur > 0).sort((a, b) => b[1].t - a[1].t);
  for (const [key, p] of entries) {
    if (p.kind === 'vod') { if (!S.byId.vod.has(p.id)) continue; }
    else if (p.kind === 'ep') { if (!S.byId.series.has(p.seriesId) || seen.has(p.seriesId)) continue; seen.add(p.seriesId); }
    else if (p.kind === 'rec') { const r = recs.get(String(p.id)); if (!r || recSecret(r)) continue; }
    else continue;
    out.push({ key, ...p });
    if (out.length >= 20) break;
  }
  return out;
}
function resumeItem(p) {
  if (p.kind === 'vod') { const m = S.byId.vod.get(p.id); if (m) playMovie(m, false); }
  else if (p.kind === 'rec') run(orbyt.playRecording(p.id));
  else { const s = S.byId.series.get(p.seriesId); if (s) openSeries(s, true); }
}
// The channels that are yours: the ones you just watched first, then your favourites.
function yourChannels() {
  const recent = chansOf(S.user.recent), fav = chansOf(S.user.favorites.live);
  return [...new Set([...recent.slice(0, 6), ...fav, ...recent.slice(6)])];
}
// Newest and best-rated titles are worked out once per list, not every time Home opens.
const homeMemo = new WeakMap();
function homePicks(kind) {
  const list = S.lists[kind];
  let m = homeMemo.get(list);
  if (!m) {
    const dated = list.filter((x) => x.added > 0);
    m = {
      newest: dated.sort((a, b) => b.added - a.added).slice(0, 24),
      top: list.filter((x) => +x.rating >= 7 && +x.rating <= 10).sort((a, b) => b.rating - a.rating || b.added - a.added).slice(0, 24),
    };
    homeMemo.set(list, m);
  }
  return m;
}
const titleSize = (t) => (t.length > 34 ? ' len-l' : t.length > 17 ? ' len-m' : '');

function Home() {
  const root = h('<div class="view scroll home"></div>');
  const cont = continueList();
  const mine = yourChannels();
  const yours = mine.length ? mine : S.lists.live.slice(0, 14);
  const nv = S.lists.vod.length ? homePicks('vod') : { newest: [], top: [] };
  const ns = S.lists.series.length ? homePicks('series') : { newest: [], top: [] };

  // ----- the stage: up to four things you most likely want right now -----
  const picks = yours.slice(0, 3).map((c) => ({ type: 'live', c }));
  if (cont[0]) picks.splice(Math.min(1, picks.length), 0, { type: 'cont', p: cont[0] });
  for (const [kind, arr] of [['vod', nv.newest.length ? nv.newest : nv.top], ['series', ns.newest.length ? ns.newest : ns.top]]) {
    if (picks.length < 4 && arr[0]) picks.push({ type: 'title', kind, it: arr[0], fresh: arr === nv.newest || arr === ns.newest });
  }
  picks.length = Math.min(picks.length, 4);

  if (!picks.length) {
    root.appendChild(h(`<div class="home-empty"><b>Nothing here yet</b>This list has no channels, movies or series that Orbyt can show. Check the list in Settings, or add another one from the account button at the top right.</div>`));
    return root;
  }

  const hero = h('<section class="hero"><div class="hero-info"></div><div class="stage-col"><div class="stage"><div class="stage-box"></div></div><div class="picks"></div></div></section>');
  const info = $('.hero-info', hero), box = $('.stage-box', hero), picksEl = $('.picks', hero);
  root.appendChild(hero);
  let cur = -1, manual = false, slot = null;
  const autoRun = () => picks.length > 1 && !manual && !S.playing && !document.documentElement.dataset.lite && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  // The live picture docks in the stage while the hero is about the channel that plays (core/stage.js).
  // Look at something else here and the picture waits in the corner.
  const playingId = () => (S.playing && S.playing.mode === 'live' ? S.playing.key.slice(5) : null);
  function offerStage() {
    const k = picks[cur];
    const want = !!k && k.type === 'live' && (!S.playing || String(k.c.id) === playingId());
    if (want && !slot) slot = Stage.mount(box);
    else if (!want && slot) { slot.unmount(); slot = null; }
  }

  const pickLabel = (k) => (k.type === 'live' ? [k.c.name, 'Live'] : k.type === 'cont' ? [k.p.name, 'Continue'] : [k.it.name, k.kind === 'vod' ? 'Movie' : 'Series']);
  const pickArt = (k) => (k.type === 'live' ? `<span class="p-logo">${logoHtml(k.c.logo, k.c.name)}</span>`
    : `<span class="p-logo tall">${imgOk(k.type === 'cont' ? k.p.poster : k.it.poster) ? `<img src="${esc(k.type === 'cont' ? k.p.poster : k.it.poster)}" alt="">` : I.film}</span>`);
  function drawPicks() {
    picksEl.innerHTML = '';
    picksEl.classList.toggle('hidden', picks.length < 2);
    if (picks.length > 1) picks.forEach((k, i) => {
      const [name, kind] = pickLabel(k);
      const b = h(`<button class="pick">${pickArt(k)}<div><b translate="no">${esc(name)}</b><small>${kind}</small></div></button>`);
      b.onclick = () => { manual = true; show(i); };
      picksEl.appendChild(b);
    });
  }
  drawPicks();

  const tintFor = (k) => (k.type === 'live' ? [k.c.logo, k.c.name] : k.type === 'cont' ? [k.p.poster, k.p.name] : [k.it.poster, k.it.name]);
  function light(k) {
    const [url, name] = tintFor(k);
    const set = (t) => { if (picks[cur] !== k || !root.isConnected) return; hero.style.setProperty('--c', css3(t)); if (!pageOpen()) ambientFrom(t); };
    set(tintNow(url, name));
    tintOf(url, name).then(set);
  }

  function liveInfo(k, still) {
    const c = k.c, list = k.epg || [], p = nowOf(list), next = p ? list.find((x) => x.start >= p.end) : list.find((x) => x.start > Date.now());
    const title = p ? p.title : c.name;
    info.classList.toggle('still', !!still);
    info.innerHTML = `<div class="eyebrow"><span class="e-logo">${logoHtml(c.logo, c.name)}</span><span class="t" translate="no">${esc(c.name)}</span><i>·</i><span>On now</span></div>
      <h1 class="${titleSize(title).trim()}" translate="no">${esc(title)}</h1>
      <div class="meta">${p ? `<span>${clock(p.start)} – ${clock(p.end)}</span><span class="sep"></span><span data-left>${minsLeft(p.end - Date.now())}</span>` : '<span>Live channel</span>'}${next ? `<span class="sep"></span><span>Next at ${clock(next.start)}: <span translate="no">${esc(next.title)}</span></span>` : ''}</div>
      ${p && p.desc ? `<p class="desc" translate="no">${esc(p.desc)}</p>` : ''}
      ${p ? `<div class="hero-prog"><span>${clock(p.start)}</span><div class="bar"><i style="width:${pct(p).toFixed(1)}%"></i></div><span>${clock(p.end)}</span></div>` : ''}
      <div class="hero-actions"><button class="btn primary big" data-a="watch">${I.play}<span>Watch</span></button>
        ${p && c.archive ? `<button class="btn big" data-a="over">${I.startOver}<span>Start over</span></button>` : ''}
        <button class="btn big icon ${recOn(c.id) ? 'rec-on' : ''}" data-a="rec" title="${recOn(c.id) ? 'Stop recording' : 'Record this'}">${I.rec}</button>
        <button class="btn big icon ${isFav('live', c.id) ? 'on' : ''}" data-a="fav" title="${isFav('live', c.id) ? 'Remove from My list' : 'Add to My list'}">${I.heart}</button></div>`;
    k.now = p;
  }
  function contInfo(k) {
    const p = k.p;
    info.classList.remove('still');
    info.innerHTML = `<div class="eyebrow"><span>Continue watching</span></div>
      <h1 class="${titleSize(p.name).trim()}" translate="no">${esc(p.name)}</h1>
      <div class="meta">${p.kind === 'ep' && p.label ? `<span translate="no">${esc(p.label)}${p.epTitle ? ' · ' + esc(p.epTitle) : ''}</span><span class="sep"></span>` : ''}${p.kind === 'rec' ? '<span>Recording</span><span class="sep"></span>' : ''}<span>${dur(Math.max(60, p.dur - p.pos))} left</span></div>
      <div class="hero-prog"><span>${hms(p.pos)}</span><div class="bar"><i style="width:${Math.min(100, (p.pos / p.dur) * 100).toFixed(1)}%"></i></div><span>${hms(p.dur)}</span></div>
      <div class="hero-actions"><button class="btn primary big" data-a="resume">${I.play}<span>Resume</span></button>
        ${p.kind === 'vod' ? `<button class="btn big" data-a="start">${I.startOver}<span>Start over</span></button>` : ''}
        ${p.kind !== 'rec' ? `<button class="btn big" data-a="info">${I.info}<span>Details</span></button>` : ''}</div>`;
  }
  function titleInfo(k) {
    const it = k.it, kind = k.kind;
    info.classList.remove('still');
    const genre = it.genre ? String(it.genre).split(/[,/]/)[0].trim() : '';
    info.innerHTML = `<div class="eyebrow"><span>${k.fresh ? 'Just added' : 'Highly rated'}</span><i>·</i><span>${kind === 'vod' ? 'Movie' : 'Series'}</span></div>
      <h1 class="${titleSize(it.name).trim()}" translate="no">${esc(it.name)}</h1>
      <div class="meta">${[it.year ? `<span>${esc(it.year)}</span>` : '', +it.rating ? `<span class="rate">${I.star}${(+it.rating).toFixed(1)}</span>` : '', genre ? `<span translate="no">${esc(genre)}</span>` : ''].filter(Boolean).join('<span class="sep"></span>') || '<span>&nbsp;</span>'}</div>
      <div class="hero-actions">${kind === 'vod' ? `<button class="btn primary big" data-a="play">${I.play}<span>Play</span></button><button class="btn big" data-a="info">${I.info}<span>Details</span></button>`
        : `<button class="btn primary big" data-a="info">${I.play}<span>Episodes</span></button>`}
        <button class="btn big icon ${isFav(kind, it.id) ? 'on' : ''}" data-a="fav" title="${isFav(kind, it.id) ? 'Remove from My list' : 'Add to My list'}">${I.heart}</button></div>`;
  }
  function stageFor(k) {
    const poster = k.type === 'cont' ? k.p.poster : k.type === 'title' ? k.it.poster : '';
    const art = k.type === 'live' ? `<div class="art"><div class="big-logo">${logoHtml(k.c.logo, k.c.name)}</div></div>`
      : imgOk(poster) ? `<div class="art poster-art" style="background-image:url('${esc(poster)}')"><img src="${esc(poster)}" alt=""></div>`
        : `<div class="art"><div class="big-logo">${k.type === 'cont' && k.p.kind === 'rec' ? I.rec : I.film}</div></div>`;
    const still = $(':scope > .stage-still', box);
    box.innerHTML = `<button class="stage-art" data-a="${k.type === 'live' ? 'watch' : k.type === 'cont' ? 'resume' : k.kind === 'vod' ? 'play' : 'info'}" aria-label="Play">${art}${k.type === 'live' ? '<span class="chip live">LIVE</span>' : ''}<span class="go">${I.play}</span></button>`;
    if (still) box.prepend(still);
  }
  function show(i) {
    cur = i;
    const k = picks[i];
    $$('.pick', picksEl).forEach((b, n) => { b.classList.remove('run'); b.classList.toggle('on', n === i); if (n === i && autoRun()) { void b.offsetWidth; b.classList.add('run'); } });
    stageFor(k);
    offerStage();
    light(k);
    if (k.type === 'cont') return contInfo(k);
    if (k.type === 'title') return titleInfo(k);
    liveInfo(k);
    getEpg(k.c.id, 3).then((list) => {
      const had = k.now ? k.now.start : 0;
      k.epg = list;
      if (picks[cur] === k && root.isConnected && (nowOf(list) || {}).start !== had) liveInfo(k, true);
    });
  }
  picksEl.addEventListener('animationend', (e) => { if (e.animationName === 'pick-run' && autoRun() && root.isConnected && !pageOpen() && !modalOpen()) show((cur + 1) % picks.length); });
  hero.addEventListener('mouseenter', () => root.classList.add('hold'));
  hero.addEventListener('mouseleave', () => root.classList.remove('hold'));
  hero.addEventListener('focusin', () => root.classList.add('hold'));
  hero.addEventListener('focusout', () => { if (!hero.matches(':hover')) root.classList.remove('hold'); });

  hero.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const k = picks[cur], a = b.dataset.a;
    if (k.type === 'live') {
      const c = k.c;
      if (a === 'watch') playChannel(yours, Math.max(0, yours.indexOf(c)));
      if (a === 'over') playCatchup(c, k.now);
      if (a === 'rec') { await recordNow(c); }
      if (a === 'fav') { const on = await toggleFav('live', c.id); b.classList.toggle('on', on); b.title = on ? 'Remove from My list' : 'Add to My list'; }
    } else if (k.type === 'cont') {
      const p = k.p;
      if (a === 'resume') resumeItem(p);
      if (a === 'start') { const m = S.byId.vod.get(p.id); if (m) playMovie(m, true); }
      if (a === 'info') { if (p.kind === 'vod') { const m = S.byId.vod.get(p.id); if (m) openMovie(m); } else { const s = S.byId.series.get(p.seriesId); if (s) openSeries(s); } }
    } else {
      if (a === 'play') playMovie(k.it, false);
      if (a === 'info') (k.kind === 'vod' ? openMovie : openSeries)(k.it);
      if (a === 'fav') { const on = await toggleFav(k.kind, k.it.id); b.classList.toggle('on', on); b.title = on ? 'Remove from My list' : 'Add to My list'; }
    }
  });
  // What plays decides what the hero is about: come back from the player and the picture is here, with its programme.
  function followPlayer() {
    const id = playingId();
    if (id == null) return offerStage();
    let i = picks.findIndex((k) => k.type === 'live' && String(k.c.id) === id);
    if (i < 0) {
      const c = S.byId.live.get(isNaN(id) ? id : +id) || S.byId.live.get(id);
      if (!c) return offerStage();
      picks.unshift({ type: 'live', c });
      if (picks.length > 4) picks.pop();
      drawPicks();
      i = 0; cur = -1;
    }
    manual = true;
    if (i !== cur) show(i); else offerStage();
  }
  onPlayer(followPlayer);
  if (playingId() != null) followPlayer(); else show(0);

  // ----- rows -----
  // Every row has a place in the order; rows that features bring (addHomeRow) slot in between Home's own.
  const add = (el, order = 99) => {
    if (!el) return el;
    el.dataset.order = order;
    const after = [...root.children].find((x) => x.dataset.order && +x.dataset.order > order);
    if (after) root.insertBefore(el, after); else root.appendChild(el);
    return el;
  };
  const contRow = add(rowEl('Continue watching', cont.map((p) => contCard(p, () => { if (contRow && !$('.cont', contRow)) contRow.remove(); }))), 10);

  // what is on now on your channels; each tile asks the guide when it comes into view
  const tiles = yours.slice(0, 16).map((c) => liveTile(c, yours));
  const soon = new Map(); // "channel:start" -> { c, p }
  const soonSlot = h('<div></div>');
  const drawSoon = debounce(() => {
    if (!root.isConnected) return;
    const now = Date.now();
    const items = [...soon.values()].filter((x) => x.p.start > now && x.p.start < now + 3 * 3600e3).sort((a, b) => a.p.start - b.p.start).slice(0, 14);
    const row = rowEl('Starting soon', items.map(({ c, p }) => {
      const mins = Math.max(1, Math.round((p.start - Date.now()) / 60000));
      const el = h(`<button class="soon ${hasReminder(c.id, p.start) ? 'set' : ''}"><span class="when">${clock(p.start)}<small>${mins >= 60 ? 'in ' + Math.floor(mins / 60) + ' h ' + (mins % 60 ? (mins % 60) + ' m' : '') : 'in ' + mins + ' min'}</small></span><div><b translate="no">${esc(p.title)}</b><span translate="no">${esc(c.name)}</span></div></button>`);
      el.onclick = (e) => openMenu({ x: e.clientX || el.getBoundingClientRect().left, y: e.clientY || el.getBoundingClientRect().bottom }, [
        { head: p.title },
        { label: hasReminder(c.id, p.start) ? 'Remove reminder' : 'Remind me', icon: I.bell, run: async () => { await toggleReminder(c, p); el.classList.toggle('set', hasReminder(c.id, p.start)); } },
        { label: recScheduled(c.id, p.start) ? 'Cancel recording' : 'Record it', icon: I.rec, run: () => toggleSchedule(c, p) },
        { sep: true },
        { label: 'Watch this channel now', icon: I.play, run: () => playChannel(yours, Math.max(0, yours.indexOf(c))) },
      ]);
      return el;
    }), { hint: 'On your channels' });
    soonSlot.innerHTML = '';
    if (row) soonSlot.appendChild(row);
  }, 350);
  const io = new IntersectionObserver((en) => {
    for (const e of en) {
      if (!e.isIntersecting) continue;
      io.unobserve(e.target);
      const el = e.target, c = S.byId.live.get(isNaN(el.dataset.id) ? el.dataset.id : +el.dataset.id) || yours.find((x) => String(x.id) === el.dataset.id);
      if (!c) continue;
      getEpg(c.id).then((list) => {
        if (!root.isConnected) return;
        el._epg = list; fillTile(el, list);
        for (const p of list) if (p.start > Date.now()) soon.set(c.id + ':' + p.start, { c, p });
        drawSoon();
      });
    }
  }, { rootMargin: '0px 400px' });
  tiles.forEach((t) => io.observe(t));
  add(rowEl(mine.length ? 'On now on your channels' : 'On now', tiles, { more: () => { S.live.cat = mine.length && S.user.favorites.live.length ? 'fav' : 'all'; go('live'); }, moreLabel: 'All channels' }), 20);
  add(soonSlot, 30);

  add(rowEl('New movies', nv.newest.map((m) => posterCard('vod', m)), { more: () => { S.vod.cat = 'all'; S.vod.sort = 'added'; go('vod'); } }), 40);
  add(rowEl('New series', ns.newest.map((m) => posterCard('series', m)), { more: () => { S.series.cat = 'all'; S.series.sort = 'added'; go('series'); } }), 50);
  const favV = S.user.favorites.vod.map((id) => S.byId.vod.get(id)).filter(Boolean);
  const favS = S.user.favorites.series.map((id) => S.byId.series.get(id)).filter(Boolean);
  add(rowEl('Movies on your list', favV.slice(0, 24).map((m) => posterCard('vod', m)), { more: () => { S.vod.cat = 'fav'; go('vod'); } }), 60);
  add(rowEl('Series on your list', favS.slice(0, 24).map((m) => posterCard('series', m)), { more: () => { S.series.cat = 'fav'; go('series'); } }), 70);
  add(rowEl('Highly rated movies', nv.top.map((m) => posterCard('vod', m)), { more: () => { S.vod.cat = 'all'; S.vod.sort = 'rating'; go('vod'); } }), 80);
  add(rowEl('Highly rated series', ns.top.map((m) => posterCard('series', m)), { more: () => { S.series.cat = 'all'; S.series.sort = 'rating'; go('series'); } }), 90);
  for (const r of HOME_ROWS) {
    Promise.resolve().then(() => r.build()).then((el) => { if (el && root.isConnected) add(el, r.order); }).catch((e) => console.error('home row ' + r.id, e));
  }

  // keep the clock-bound bits honest: time left, progress, and the next programme when one ends
  const tick = setInterval(() => {
    if (!root.isConnected || document.hidden) return;
    const k = picks[cur];
    if (k && k.type === 'live' && !pageOpen()) {
      if (k.now && k.now.end <= Date.now()) show(cur);
      else if (k.now) { const bar = $('.hero-prog .bar i', info), left = $('[data-left]', info); if (bar) bar.style.width = pct(k.now).toFixed(1) + '%'; if (left) left.textContent = minsLeft(k.now.end - Date.now()); }
    }
    for (const t of tiles) {
      if (!t._epg) continue;
      if (nowOf(t._epg)) fillTile(t, t._epg);
      else { const c = yours.find((x) => String(x.id) === t.dataset.id); t._epg = null; if (c) getEpg(c.id).then((list) => { if (root.isConnected) { t._epg = list; fillTile(t, list); } }); }
    }
  }, 30000);
  onLeave(() => { clearInterval(tick); io.disconnect(); });
  return root;
}
