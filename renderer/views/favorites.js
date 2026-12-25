'use strict';
// ---------- MY LIST ----------
// Everything you marked with the heart, your own channel lists and what you are still watching, in the order you like.
S.mylist = { kind: 'all', edit: false };
const ML_ICON = {
  order: '<svg viewBox="0 0 24 24"><path d="M12 3v18M3 12h18M12 3 9.5 5.5M12 3l2.5 2.5M12 21l-2.5-2.5M12 21l2.5-2.5M3 12l2.5-2.5M3 12l2.5 2.5M21 12l-2.5-2.5M21 12l-2.5 2.5"/></svg>',
  up: '<svg viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6"/></svg>',
  down: '<svg viewBox="0 0 24 24"><path d="M12 5v14M6 13l6 6 6-6"/></svg>',
  pen: '<svg viewBox="0 0 24 24"><path d="m4 20 1-4.5L16.5 4a2 2 0 0 1 2.8 0l.7.7a2 2 0 0 1 0 2.8L8.5 19z"/></svg>',
};

// All of it, newest first: Home stops at twenty, this screen does not. Titles behind the PIN stay out.
function mlWatching() {
  const out = [], seen = new Set(), recs = new Map((S.recs.done || []).map((r) => [String(r.id), r]));
  const entries = Object.entries(S.user.progress).filter(([, p]) => p && !p.done && p.pos > 30 && p.dur > 0).sort((a, b) => b[1].t - a[1].t);
  for (const [key, p] of entries) {
    if (p.kind === 'vod') { if (!S.byId.vod.has(p.id)) continue; }
    else if (p.kind === 'ep') { if (!S.byId.series.has(p.seriesId) || seen.has(p.seriesId)) continue; seen.add(p.seriesId); }
    else if (p.kind === 'rec') { const r = recs.get(String(p.id)); if (!r || recSecret(r)) continue; }
    else continue;
    out.push({ key, ...p });
  }
  return out;
}
const mlThing = (kind, id) => S.byId[kind === 'live' ? 'live' : kind].get(id) || null;
// What is stored can hold things you cannot see now (a locked channel, a channel the provider dropped) and several
// streams of one channel. The visible ones trade places among themselves; everything else keeps its own place.
function mlReorder(ids, thing, order) {
  const groups = [], of = new Map();
  for (const id of ids) {
    const t = thing(id);
    if (t && of.has(t)) of.get(t).ids.push(id);
    else { const g = { t, ids: [id] }; groups.push(g); if (t) of.set(t, g); }
  }
  const queue = order.map((t) => of.get(t)).filter(Boolean), moving = new Set(queue);
  return groups.map((g) => (moving.has(g) ? queue.shift() : g)).flatMap((g) => g.ids);
}
// What My list was built from; when this changes while a film page or a dialog is open, the screen draws itself again.
const mlSig = () => JSON.stringify([S.user.favorites, S.user.lists, mlWatching().map((p) => [p.key, Math.round(p.pos)])]);
// The small marks on the channels: what plays now, what is being recorded.
function mlMarks() {
  const on = S.playing && S.playing.mode === 'live' ? S.playing.key.slice(5) : null;
  $$('.mylist .tile[data-id]').forEach((t) => {
    t.classList.toggle('playing', t.dataset.id === on);
    const id = isNaN(t.dataset.id) ? t.dataset.id : +t.dataset.id;
    t.classList.toggle('recording', !!recOn(id));
  });
}

// ---------- choose channels from a dialog ----------
// Pick as many as you like; they are saved when the dialog closes, however it closes.
function pickChannels({ title, sub, has, save }) {
  const before = new Set(S.lists.live.filter(has)), now = new Set(before);
  const cats = new Map(S.cats.live.map((c) => [String(c.id), c.name]));
  const card = openModal(`<div class="ml-pick"><header><h2 translate="no"></h2><p></p><div class="search-field">${I.search}<input placeholder="Search channels" spellcheck="false" aria-label="Search channels"></div></header>
    <div class="ml-pick-list"></div><footer><span></span><button class="btn primary" data-ok>Done</button></footer></div>`, {
    onClose: () => {
      const added = [...now].filter((c) => !before.has(c)), gone = [...before].filter((c) => !now.has(c));
      if (added.length || gone.length) save(added, gone);
    } });
  card.classList.add('ml-pick-card');
  const h2 = $('h2', card); if (title.tr) h2.removeAttribute('translate'); h2.textContent = title.text;
  $('p', card).textContent = sub;
  const list = $('.ml-pick-list', card), input = $('input', card);
  const count = () => { $('footer span', card).textContent = now.size === 1 ? '1 channel chosen' : `${now.size} channels chosen`; };
  const draw = () => {
    const q = norm(input.value.trim());
    const hits = S.lists.live.filter((c) => !q || keyOf(c).includes(q) || String(c.num || '') === q);
    if (!q) hits.sort((a, b) => before.has(b) - before.has(a)); // what is in the list already comes first
    list.scrollTop = 0;
    if (!hits.length) { if (list._io) list._io.disconnect(); list.innerHTML = '<div class="empty"><b>Nothing found</b>No channel has that name.</div>'; return; }
    chunked(list, hits, (c) => {
      const el = h(`<button class="ml-row" role="checkbox" aria-checked="${now.has(c)}"><span class="t-logo">${logoHtml(c.logo, c.name)}</span><span class="n"><b translate="no">${esc(c.name)}</b><small translate="no">${esc([c.cc, cats.get(String(c.cat))].filter(Boolean).join(' · '))}</small></span><i>${I.check}</i></button>`);
      el.onclick = () => { if (now.has(c)) now.delete(c); else now.add(c); el.setAttribute('aria-checked', now.has(c)); count(); };
      return el;
    }, { root: list, size: 60 });
  };
  input.oninput = debounce(draw, 90);
  input.onkeydown = (e) => { if (e.key === 'ArrowDown' && !navOn()) { e.preventDefault(); const f = $('.ml-row', list); if (f) f.focus(); } };
  list.addEventListener('keydown', (e) => {
    if (navOn() || !['ArrowDown', 'ArrowUp'].includes(e.key)) return;
    const el = document.activeElement.closest('.ml-row'); if (!el) return;
    e.preventDefault();
    const to = e.key === 'ArrowDown' ? el.nextElementSibling : el.previousElementSibling;
    if (to && to.matches('.ml-row')) to.focus(); else if (e.key === 'ArrowUp') input.focus();
  });
  $('[data-ok]', card).onclick = closeModal;
  draw(); count();
}

// ---------- the screen ----------
function Favorites() {
  const st = S.mylist;
  st.edit = false;
  const root = h('<div class="view scroll mylist"><div class="ml-body"></div><div class="ml-say" role="status" aria-live="polite"></div></div>');
  const body = $('.ml-body', root), say = $('.ml-say', root);
  let io = null, sig = '', held = null, drag = null, pill = null, first = true, noClick = false, undo = [], litBy = null;
  const tiles = new Set();

  // ----- the light of the room follows what you point at -----
  const light = debounce((it) => {
    if (!it || !it._tint || litBy === it.dataset.key || !root.isConnected || pageOpen()) return;
    litBy = it.dataset.key;
    tintOf(...it._tint).then((t) => { if (root.isConnected && litBy === it.dataset.key && !pageOpen()) ambientFrom(t); });
  }, 220);
  root.addEventListener('pointerover', (e) => { if (!drag) light(e.target.closest('.ml-item')); });
  root.addEventListener('focusin', (e) => light(e.target.closest('.ml-item')));

  // ----- one thing on the list -----
  function item(kind, x, list) {
    const cont = kind === 'cont', live = kind === 'live';
    const card = cont ? contCard(x) : live ? liveTile(x, list.chans) : posterCard(kind, x);
    const key = `${list ? list.key : kind}:${cont ? x.key : x.id}`;
    const el = h(`<div class="ml-item ${cont ? 'is-cont' : live ? 'is-tile' : 'is-poster'}" data-key="${esc(key)}"></div>`);
    el.append(card);
    if (cont) { const b = $('.x', card), drop = b.onclick; b.setAttribute('aria-label', 'Remove from Continue watching'); b.onclick = () => unwatch(el, drop); }
    else {
      el.dataset.move = '1';
      el.append(h(`<button class="ml-more" title="More" aria-label="More">${I.dots}</button>`), h(`<button class="ml-rm" tabindex="-1" title="Remove" aria-label="Remove">${I.x}</button>`));
    }
    const name = x.name, art = live ? x.logo : x.poster;
    Object.assign(el, { _kind: kind, _x: x, _list: list, _tint: [art, name] });
    if (live) { card.append(h(`<span class="ml-mark"></span>`)); tiles.add(card); card._c = x; io.observe(card); }
    return el;
  }
  const plusTile = (label, run) => { const b = h(`<button class="ml-plus">${I.plus}<span>${esc(label)}</span></button>`); b.onclick = run; return b; };

  // ----- drawing -----
  const lists = () => (S.user.lists || []).map((l) => ({ key: 'list-' + l.id, id: l.id, l, chans: chansOf(l.ids || []) }));
  const favs = () => ({ key: 'live', chans: chansOf(S.user.favorites.live) });
  const listById = (id) => (S.user.lists || []).find((l) => l.id === id);

  function draw() {
    if (held) putDown(false);
    const keepTop = root.scrollTop, strips = {}, act = document.activeElement, focusKey = body.contains(act) && act.closest('[data-key]') ? act.closest('[data-key]').dataset.key : null;
    const focusAct = body.contains(act) && act.dataset ? act.dataset.f : null;
    $$('.shelf[data-sec]', body).forEach((s) => { const strip = $('.strip', s); if (strip) strips[s.dataset.sec] = strip.scrollLeft; });
    if (io) io.disconnect();
    tiles.clear();
    $$('.grid', body).forEach((g) => g._io && g._io.disconnect());
    io = new IntersectionObserver((en) => { for (const e of en) if (e.isIntersecting) { io.unobserve(e.target); fillNow(e.target); } }, { rootMargin: '300px 500px' });
    sig = mlSig();
    body.innerHTML = '';

    const has = { live: S.raw.live.length > 0, vod: S.raw.vod.length > 0, series: S.raw.series.length > 0 };
    const chans = favs(), mine = lists();
    const vod = S.user.favorites.vod.map((id) => S.byId.vod.get(id)).filter(Boolean);
    const series = S.user.favorites.series.map((id) => S.byId.series.get(id)).filter(Boolean);
    const watching = mlWatching();
    const nLive = new Set([...chans.chans, ...mine.flatMap((l) => l.chans)]).size;
    const total = nLive + vod.length + series.length;
    if (!total && !mine.length && !watching.length) { st.edit = false; root.classList.remove('edit'); body.append(emptyAll(has)); first = false; return; }

    // ----- the top: what this is, and a hand of cards from your own list -----
    const facts = [nLive && [nLive, nLive === 1 ? 'channel' : 'channels'], vod.length && [vod.length, vod.length === 1 ? 'movie' : 'movies'], series.length && [series.length, 'series'], watching.length && [watching.length, 'to finish']].filter(Boolean);
    const head = h(`<header class="ml-head"><div><h2>My list</h2><p class="ml-facts">${facts.map(([n, w]) => `<span>${n} ${w}</span>`).join('')}</p></div><div class="ml-fan" aria-hidden="true"></div></header>`);
    const hand = [], pools = [vod.filter((m) => imgOk(m.poster)), series.filter((m) => imgOk(m.poster)), (chans.chans.length ? chans.chans : mine.flatMap((l) => l.chans)).filter((c) => imgOk(c.logo))];
    for (let i = 0; hand.length < 7 && pools.some((p) => p[i]); i++) for (const p of pools) if (p[i] && hand.length < 7) hand.push(p[i]);
    const fan = $('.ml-fan', head);
    if (hand.length > 2) hand.forEach((x, i) => {
      const c = h(`<i style="--k:${i - (hand.length - 1) / 2};--z:${i}">${x.poster ? `<img src="${esc(x.poster)}" alt="">` : `<span>${logoHtml(x.logo, x.name)}</span>`}</i>`);
      tintEl(c, x.poster || x.logo, x.name); fan.append(c);
    });
    body.append(head);
    const lead = hand[0] || chans.chans[0] || vod[0] || series[0];
    if (lead && !litBy) { litBy = 'lead'; tintOf(lead.poster || lead.logo, lead.name).then((t) => { if (root.isConnected && litBy === 'lead') ambientFrom(t); }); }

    // ----- the switch and the tools; they stay in view while you scroll -----
    const kinds = [['all', 'All', 0], ['live', 'Channels', nLive], ['vod', 'Movies', vod.length], ['series', 'Series', series.length]].filter(([k]) => k === 'all' || has[k]);
    if (!kinds.some(([k]) => k === st.kind)) st.kind = 'all';
    const canMove = total > 0;
    if (!canMove) st.edit = false;
    const bar = h(`<div class="ml-bar"><div class="seg" role="group" aria-label="Show">${kinds.length > 2 ? kinds.map(([k, label, n]) => `<button data-kind="${k}" data-f="k-${k}" aria-pressed="${k === st.kind}" class="${k === st.kind ? 'active' : ''}"><span>${label}</span>${n ? `<i translate="no">${n}</i>` : ''}</button>`).join('') : ''}</div>
      <div class="ml-tip">Drag to move, or press Enter and use the arrow keys.</div><div class="grow"></div>
      ${canMove ? `<button class="btn small ${st.edit ? 'primary' : ''}" data-f="edit" data-edit>${st.edit ? I.check : ML_ICON.order}<span>${st.edit ? 'Done' : 'Change order'}</span></button>` : ''}
      ${has.live ? `<button class="btn small" data-f="new" data-new>${I.plus}<span>New list</span></button>` : ''}</div>`);
    if (kinds.length <= 2) $('.seg', bar).remove();
    $$('[data-kind]', bar).forEach((b) => { b.onclick = () => { if (st.kind === b.dataset.kind) return; st.kind = b.dataset.kind; undoOff(); draw(); root.scrollTop = Math.min(root.scrollTop, bar.offsetTop - 14); }; });
    if (canMove) $('[data-edit]', bar).onclick = () => setEdit(!st.edit);
    if (has.live) $('[data-new]', bar).onclick = addList;
    body.append(bar);
    root.classList.toggle('edit', st.edit);

    const all = st.kind === 'all', width = root.clientWidth - 60;
    const add = (el, key) => { if (!el) return null; el.dataset.sec = key; body.append(el); return el; };
    const see = (kind, key) => () => { st.kind = kind; draw(); const s = key && $(`[data-sec="${CSS.escape(key)}"]`, body); root.scrollTop = 0; if (s) s.scrollIntoView({ block: 'start' }); };
    const contFor = watching.filter((p) => all || (st.kind === 'vod' && p.kind === 'vod') || (st.kind === 'series' && p.kind === 'ep'));
    if (contFor.length) {
      const row = rowEl('Continue watching', contFor.slice(0, 40).map((p) => item('cont', p)));
      add(row, 'cont');
    }

    if (all || st.kind === 'live') {
      if (has.live) add(channelBlock(chans, { title: 'Channels', all, width, see: see('live', 'live') }), 'live');
      for (const l of mine) add(channelBlock(l, { title: l.l.name, own: true, all, width, see: see('live', l.key) }), l.key);
      if (has.live && !mine.length && st.kind === 'live') body.append(hintLists());
    }
    for (const [kind, title, arr] of [['vod', 'Movies', vod], ['series', 'Series', series]]) {
      if (!has[kind] || !(all || st.kind === kind)) continue;
      if (!arr.length) { if (!all) body.append(emptyKind(kind)); continue; }
      const make = (m) => item(kind, m, { key: kind });
      if (all) add(rowEl(title, arr.slice(0, 40).map(make), { hint: '', more: arr.length > 6 ? see(kind) : null, moreLabel: 'See all' }), kind);
      else {
        const s = h(`<section class="shelf"><header><h2>${title}</h2></header><div class="grid"></div></section>`);
        chunked($('.grid', s), arr, make, { root, size: 60 });
        add(s, kind);
      }
    }
    if (first && !calmNow()) { body.classList.add('arrive'); $$('.ml-item', body).slice(0, 24).forEach((el, i) => el.style.setProperty('--i', i)); setTimeout(() => body.classList.remove('arrive'), 900); }
    first = false;
    // only what can be moved takes part while you change the order; the arrow keys skip the rest
    if (st.edit) $$('.ml-item:not([data-move]), .ml-plus', body).forEach((el) => { el.inert = true; el.setAttribute('aria-hidden', 'true'); });
    // back to where you were
    $$('.shelf[data-sec]', body).forEach((s) => { const strip = $('.strip', s); if (strip && strips[s.dataset.sec]) { strip.style.scrollBehavior = 'auto'; strip.scrollLeft = strips[s.dataset.sec]; strip.style.scrollBehavior = ''; } });
    root.scrollTop = keepTop;
    if (focusAct) focusOn($(`[data-f="${focusAct}"]`, body));
    else if (focusKey) { const el = $(`[data-key="${CSS.escape(focusKey)}"]`, body); focusOn(el ? el.firstElementChild : $('.ml-item > :first-child', body)); }
    mlMarks();
  }

  // Your favourite channels, or one of your own lists.
  function channelBlock(set, { title, own, all, width, see }) {
    const n = set.chans.length;
    const addTo = () => choose(own ? set.id : null);
    let sec;
    const make = (c) => item('live', c, set);
    if (all && own) {
      sec = rowEl(title, [...set.chans.slice(0, 40).map(make), plusTile('Add channels', addTo)], { more: n > 5 ? see : null, moreLabel: 'See all' });
    } else {
      const cols = Math.max(1, Math.floor((width + 14) / (240 + 14))), max = all ? Math.max(cols * 2 - 1, 5) : Infinity;
      sec = h(`<section class="shelf"><header><h2>${esc(title)}</h2>${all && n > max ? `<button class="see" data-f="see-live"><span>See all</span>${I.chevR}</button>` : ''}</header><div class="grid ml-tiles"></div></section>`);
      const g = $('.grid', sec);
      if (all) { set.chans.slice(0, max).forEach((c) => g.append(make(c))); g.append(plusTile('Add channels', addTo)); if (n > max) $('.see', sec).onclick = see; }
      else { chunked(g, set.chans, make, { root, size: 60 }); g.append(plusTile('Add channels', addTo)); }
    }
    const head = $('header', sec), h2 = $('h2', head);
    if (own) {
      h2.setAttribute('translate', 'no'); h2.title = title;
      const more = h(`<button class="btn small ghost icon ml-lmenu" data-f="m-${esc(set.id)}" title="Options for this list">${I.dots}</button>`);
      more.onclick = (e) => ownMenu(more, e, set.id);
      h2.after(h(`<span class="ml-n" translate="no">${n}</span>`), more);
    } else if (n) h2.after(h(`<span class="ml-n" translate="no">${n}</span>`));
    return sec;
  }
  function fillNow(card) {
    const c = card._c;
    getEpg(c.id).then((list) => { if (!card.isConnected) return; card._epg = list; fillTile(card, list); });
  }

  // ----- nothing here -----
  function emptyAll(has) {
    const el = h(`<section class="ml-empty"><div class="ml-heart" aria-hidden="true"><i></i><i></i><i></i><i></i><b>${I.heart}</b></div>
      <h2>Your own corner of Orbyt</h2><p>Press the heart on a channel, a movie or a series and it waits for you here, one click away.</p>
      <div class="rc-go-row">${has.live ? `<button class="btn primary big" data-go="live">${I.tv}<span>Go to Live TV</span></button>` : ''}${has.vod ? `<button class="btn big ${has.live ? '' : 'primary'}" data-go="vod">${I.film}<span>Browse movies</span></button>` : ''}</div>
      ${has.live ? `<button class="btn ghost" data-pick>${I.plus}<span>Or choose your favourite channels right now</span></button>` : ''}</section>`);
    $$('[data-go]', el).forEach((b) => { b.onclick = () => go(b.dataset.go); });
    if (has.live) $('[data-pick]', el).onclick = () => choose(null);
    return el;
  }
  function emptyKind(kind) {
    const el = h(`<div class="ml-none"><span>${I.heart}</span><b>${kind === 'vod' ? 'No movies on your list yet' : 'No series on your list yet'}</b><p>${kind === 'vod' ? 'Press the heart on a movie you want to see and it is kept here.' : 'Press the heart on a series you want to follow and it is kept here.'}</p><button class="btn">${kind === 'vod' ? 'Browse movies' : 'Browse series'}</button></div>`);
    $('button', el).onclick = () => go(kind);
    return el;
  }
  function hintLists() {
    const el = h(`<div class="ml-hint"><span>${I.list}</span><div><b>Make a list of your own</b><p>Put your sports channels together, or the ones for the kids. Zapping then stays inside that list.</p></div><button class="btn">${I.plus}<span>New list</span></button></div>`);
    $('button', el).onclick = addList;
    return el;
  }

  // ----- your own lists -----
  // The Enter that confirms the name must not also press the button that gets the focus back when the dialog closes.
  const eatEnter = () => { const inp = $('#modal-card input'); if (inp) inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); }, true); };
  async function addList() {
    const asked = newList(); eatEnter();
    const l = await asked; if (!l) return;
    if (st.kind !== 'all') st.kind = 'live';
    draw();
    const sec = $(`[data-sec="list-${CSS.escape(l.id)}"]`, body); if (sec) sec.scrollIntoView({ block: 'center' });
    choose(l.id);
  }
  function choose(listId) {
    const l = listId && listById(listId);
    const inList = l ? new Set(chansOf(l.ids)) : new Set(chansOf(S.user.favorites.live));
    pickChannels({
      title: l ? { text: l.name } : { text: 'Favourite channels', tr: true },
      sub: l ? 'Choose the channels for this list.' : 'Choose the channels you watch most.',
      has: (c) => inList.has(c),
      save: async (added, gone) => {
        if (listId) {
          const now = listById(listId); if (!now) return;
          const out = new Set(gone);
          now.ids = [...now.ids.filter((id) => !out.has(S.byId.live.get(id))), ...added.map((c) => c.id)];
          await run(saveLists());
        } else {
          for (const c of gone) await dropFav('live', c);
          for (const c of [...added].reverse()) S.user.favorites.live = (await run(orbyt.toggleFav('live', c.id))) || S.user.favorites.live;
        }
        refresh();
      },
    });
  }
  function ownMenu(at, e, id) {
    const all = S.user.lists, i = all.findIndex((l) => l.id === id), l = all[i]; if (!l) return;
    const swap = async (d) => { const a = [...S.user.lists]; [a[i], a[i + d]] = [a[i + d], a[i]]; S.user.lists = a; await run(saveLists()); refresh(); const sec = $(`[data-sec="list-${CSS.escape(id)}"]`, body); if (sec) sec.scrollIntoView({ block: 'nearest' }); };
    menuFor(at, e, [
      { head: l.name },
      { label: 'Add or remove channels', icon: I.listAdd, run: () => choose(id) },
      { label: 'Rename', icon: ML_ICON.pen, run: async () => { const asked = askText('Rename list', 'A new name for this list.', l.name); eatEnter(); const name = await asked, now = listById(id); if (!name || !now) return; now.name = name; await run(saveLists()); refresh(); } },
      i > 0 && { label: 'Move this list up', icon: ML_ICON.up, run: () => swap(-1) },
      i < all.length - 1 && { label: 'Move this list down', icon: ML_ICON.down, run: () => swap(1) },
      { sep: true },
      { label: 'Delete list', icon: I.trash, danger: true, run: async () => {
        if (!(await askConfirm(`Delete the list “${l.name}”?`, 'The channels themselves stay where they are.', { ok: 'Delete', danger: true }))) return;
        S.user.lists = S.user.lists.filter((x) => x.id !== id);
        if (S.live.cat === 'list:' + id) S.live.cat = 'all';
        await run(saveLists()); refresh();
        focusOn($(`[data-sec="list-${CSS.escape((S.user.lists[i] || S.user.lists[i - 1] || {}).id || '')}"] .ml-lmenu`, body) || $('[data-new]', body));
      } },
    ]);
  }

  // ----- taking something off the list -----
  async function dropFav(kind, x) {
    for (const id of S.user.favorites[kind].filter((i) => mlThing(kind, i) === x)) S.user.favorites[kind] = (await run(orbyt.toggleFav(kind, id))) || S.user.favorites[kind];
  }
  // Off Continue watching: the place where you were goes too, so this one can be taken back as well.
  async function unwatch(el, drop) {
    if (el._leaving) return;
    el._leaving = true;
    const x = el._x, was = { ...S.user.progress }, next = neighbour(el), had = el.contains(document.activeElement);
    await drop();
    const gone = Object.fromEntries(Object.entries(was).filter(([k]) => !S.user.progress[k]));
    undo.push({ name: x.name, fn: async () => { Object.assign(S.user.progress, (await run(orbyt.x('mylist.resumeAgain', gone))) || {}); } });
    gonePill(el, next, had);
  }
  const neighbour = (el) => { const n = [el.nextElementSibling, el.previousElementSibling].find((x) => x && x.matches('.ml-item')); return n && n.dataset.key; };
  function gonePill(el, nextKey, had) {
    refresh();
    if (had) focusOn((nextKey && $(`[data-key="${CSS.escape(nextKey)}"] > :first-child`, body)) || $('.ml-item > :first-child', body) || $('button', body));
    undoPill();
  }
  // Undo goes back one step at a time, for as long as the message is there.
  function undoPill() {
    showPill(`<span translate="no">${esc(undo[undo.length - 1].name)}</span><span>removed</span><button class="btn small" data-undo>Undo</button>`, 7000);
    $('[data-undo]', pill).onclick = takeBack;
  }
  async function remove(el) {
    if (el._leaving) return; // a key that is held down asks again and again
    el._leaving = true;
    const { _kind: kind, _x: x, _list: list } = el;
    const nearKey = neighbour(el), had = el.contains(document.activeElement);
    if (list && list.id) {
      const l = listById(list.id); if (!l) return;
      const ids = [...l.ids];
      l.ids = l.ids.filter((id) => S.byId.live.get(id) !== x);
      await run(saveLists());
      undo.push({ name: x.name, fn: async () => { const now = listById(list.id); if (now) { now.ids = ids; await run(saveLists()); } } });
    } else {
      const ids = [...S.user.favorites[kind]];
      await dropFav(kind, x);
      undo.push({ name: x.name, fn: async () => {
        for (const id of ids.filter((i) => !S.user.favorites[kind].includes(i))) await run(orbyt.toggleFav(kind, id));
        S.user.favorites[kind] = (await run(orbyt.x('mylist.order', kind, ids))) || S.user.favorites[kind];
      } });
    }
    gonePill(el, nearKey, had);
  }
  async function takeBack() {
    const last = undo.pop(); if (!last) return;
    const onPill = !!pill && pill.contains(document.activeElement);
    if (undo.length) undoPill(); else undoOff();
    await last.fn(); refresh();
    if (onPill) focusOn((undo.length && pill && $('[data-undo]', pill)) || $('.ml-item > :first-child', body));
  }
  function undoOff() { undo = []; if (pill && !held) hidePill(); }
  function showPill(html, ms) {
    hidePill();
    pill = h(`<div class="ml-pill" data-covers>${html}</div>`);
    root.append(pill);
    if (ms) pill._t = setTimeout(undoOff, ms);
  }
  function hidePill() { if (pill) { clearTimeout(pill._t); pill.remove(); pill = null; } }

  // ----- the menu of one thing -----
  function menu(el, e) {
    const { _kind: kind, _x: x, _list: list } = el, card = el.firstElementChild;
    const move = { label: 'Move', icon: ML_ICON.order, run: () => { if (!st.edit) setEdit(true); const now = $(`[data-key="${CSS.escape(el.dataset.key)}"]`, body); if (now) pickUp(now); } };
    if (kind === 'live') return menuFor(card, e, [
      { head: x.name },
      { label: 'Watch', icon: I.play, run: () => card.onclick() },
      { label: 'Watch in multiview', icon: I.multi, run: () => openMulti([x]) },
      { label: recOn(x.id) ? 'Stop recording' : 'Record now', icon: I.rec, run: () => recordNow(x) },
      { sep: true },
      { label: 'Put in a list…', icon: I.listAdd, run: () => { const r = card.getBoundingClientRect(); channelMenu({ preventDefault() {}, clientX: r.left + 20, clientY: r.top + 60 }, x, null, () => refresh(), true); if (ctxMenu) focusOn($('button', ctxMenu)); } },
      move,
      { label: list.id ? `Remove from “${list.l.name}”` : 'Remove from My list', icon: I.x, danger: true, run: () => remove(el) },
    ]);
    if (kind === 'cont') return menuFor(card, e, [
      { head: x.name },
      { label: 'Resume', icon: I.play, run: () => resumeItem(x) },
      x.kind === 'vod' && { label: 'Play from the start', icon: I.startOver, run: () => { const m = S.byId.vod.get(x.id); if (m) playMovie(m, true); } },
      x.kind !== 'rec' && { label: 'Details', icon: I.info, run: () => { const m = x.kind === 'vod' ? S.byId.vod.get(x.id) : S.byId.series.get(x.seriesId); if (m) (x.kind === 'vod' ? openMovie : openSeries)(m); } },
      { sep: true },
      { label: 'Remove from Continue watching', icon: I.x, danger: true, run: () => $('.x', card).onclick() },
    ]);
    const p = kind === 'vod' ? S.user.progress['vod:' + x.id] : null, part = p && !p.done && p.pos > 30;
    return menuFor(card, e, [
      { head: x.name },
      kind === 'vod' ? { label: part ? 'Resume' : 'Play', icon: I.play, run: () => playMovie(x, false) } : { label: 'Continue the series', icon: I.play, run: () => openSeries(x, true) },
      part && { label: 'Play from the start', icon: I.startOver, run: () => playMovie(x, true) },
      { label: 'Details', icon: I.info, run: () => card.onclick() },
      { sep: true }, move,
      { label: 'Remove from My list', icon: I.x, danger: true, run: () => remove(el) },
    ]);
  }

  // ----- changing the order -----
  const calm = calmNow;
  const mates = (el) => [...el.parentElement.children].filter((x) => x.matches('.ml-item[data-move]'));
  // The others glide out of the way.
  function shift(box, change) {
    const els = [...box.children].filter((x) => x.matches('.ml-item')), was = new Map(els.map((x) => [x, [x.offsetLeft, x.offsetTop]]));
    change();
    if (calm()) return;
    for (const x of els) {
      const [l, t] = was.get(x), dx = l - x.offsetLeft, dy = t - x.offsetTop;
      if ((dx || dy) && Math.abs(dy) < 1200) x.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.16, 1, .3, 1)' });
    }
  }
  // Back to its old place. Only this one moved, so the things beside it (also those that were loaded since) can stay.
  function putBack(el, was) {
    const i = was.indexOf(el);
    shift(el.parentElement, () => (was[i + 1] ? was[i + 1].before(el) : was[i - 1].after(el)));
  }
  function placeAt(el, i) {
    const list = mates(el), from = list.indexOf(el), to = Math.max(0, Math.min(list.length - 1, i));
    if (to === from) return false;
    shift(el.parentElement, () => (to > from ? list[to].after(el) : list[to].before(el)));
    return true;
  }
  async function saveOrder(el) {
    const order = mates(el).map((x) => x._x), { _kind: kind, _list: list } = el;
    if (list && list.id) {
      const l = listById(list.id); if (!l) return;
      l.ids = mlReorder(l.ids, (id) => S.byId.live.get(id), order);
      list.chans.splice(0, list.chans.length, ...chansOf(l.ids)); // zapping follows the new order right away
      await run(saveLists());
    } else {
      const ids = mlReorder(S.user.favorites[kind], (id) => mlThing(kind, id), order);
      S.user.favorites[kind] = ids;
      if (kind === 'live') list.chans.splice(0, list.chans.length, ...chansOf(ids));
      const got = await run(orbyt.x('mylist.order', kind, ids));
      if (got) S.user.favorites[kind] = got;
    }
    sig = mlSig();
  }
  function setEdit(on) {
    if (held) putDown(true);
    st.edit = on; undoOff(); draw();
  }
  function pickUp(el) {
    if (held) putDown(true);
    undoOff();
    held = { el, was: mates(el) };
    el.classList.add('held');
    focusOn(el.firstElementChild);
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    showPill(`<b translate="no">${esc(el._x.name)}</b><span class="ml-keys"><kbd>←</kbd><kbd>→</kbd> <span>move</span> <kbd>Enter</kbd> <span>put down</span> <kbd>Esc</kbd> <span>put back</span></span>`);
    say.textContent = 'Picked up. Move it with the arrow keys, Enter puts it down, Esc puts it back.';
  }
  function putDown(keep) {
    const { el, was } = held; held = null;
    el.classList.remove('held');
    hidePill();
    if (!el.isConnected) return;
    const now = mates(el), moved = now.some((x, i) => x !== was[i]);
    if (!keep && moved) putBack(el, was);
    if (keep && moved) saveOrder(el);
    say.textContent = keep ? 'Put down.' : 'Put back.';
    focusOn(el.firstElementChild);
  }
  function step(key) {
    const el = held.el, list = mates(el), i = list.indexOf(el);
    const cols = Math.max(1, list.filter((x) => x.offsetTop === list[0].offsetTop).length), grid = cols < list.length;
    const to = key === 'ArrowLeft' ? i - 1 : key === 'ArrowRight' ? i + 1 : key === 'Home' ? 0 : key === 'End' ? list.length - 1 : !grid ? i : key === 'ArrowUp' ? (i - cols < 0 ? i : i - cols) : Math.min(list.length - 1, i + cols);
    if (!placeAt(el, to)) return;
    focusOn(el.firstElementChild); // moving an element in the page takes its focus away
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    say.textContent = `Place ${mates(el).indexOf(el) + 1} of ${list.length}`;
  }
  root.addEventListener('keydown', (e) => {
    const it = e.target.closest && e.target.closest('.ml-item');
    if (held) {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) { e.preventDefault(); e.stopPropagation(); step(e.key); }
      else if (e.key === 'Escape' || e.key === 'Backspace') { e.preventDefault(); e.stopPropagation(); putDown(false); }
      else if (e.key === 'Tab') putDown(true);
      return;
    }
    if (e.key === 'Escape' && st.edit && !ctxMenu) { e.preventDefault(); e.stopPropagation(); setEdit(false); return; }
    if (e.ctrlKey && e.key.toLowerCase() === 'z' && undo.length) { e.preventDefault(); takeBack(); return; }
    if (it && it.dataset.move && e.target === it.firstElementChild) {
      if ((e.key === 'm' || e.key === 'M') && !e.ctrlKey && !e.altKey) { e.preventDefault(); e.stopPropagation(); pickUp(it); }
      if (e.key === 'Delete') { e.preventDefault(); if (!e.repeat) remove(it); }
    }
    if (it && it._kind === 'cont' && e.key === 'Delete' && !e.repeat) { e.preventDefault(); $('.x', it).onclick(); }
  });
  // While you change the order a click picks something up or puts it down, instead of playing it.
  root.addEventListener('click', (e) => {
    if (noClick) { e.stopPropagation(); e.preventDefault(); return; }
    const it = e.target.closest('.ml-item'); if (!it) { if (held && !e.target.closest('.ml-pill')) putDown(true); return; }
    const stop = () => { e.stopPropagation(); e.preventDefault(); };
    if (e.target.closest('.ml-more')) { stop(); return menu(it, e); }
    if (e.target.closest('.ml-rm')) { stop(); if (held) putDown(true); return remove(it); }
    if (held && held.el === it) { stop(); return putDown(true); }
    if (held) { stop(); return pickUp(it); }
    if (st.edit && it.dataset.move) { stop(); return pickUp(it); }
  }, true);
  root.addEventListener('contextmenu', (e) => { const it = e.target.closest('.ml-item'); if (!it) return; e.preventDefault(); e.stopPropagation(); if (held) return; menu(it, e); }, true);
  root.addEventListener('dragstart', (e) => e.preventDefault());

  // With the mouse: just drag it.
  root.addEventListener('pointerdown', (e) => {
    const it = e.target.closest('.ml-item[data-move]');
    if (!it || e.button || !e.isPrimary || drag || e.target.closest('.ml-more, .ml-rm') || (e.pointerType === 'touch' && !st.edit)) return;
    if (held && held.el !== it) putDown(true);
    drag = { it, x: e.clientX, y: e.clientY, px: e.clientX, py: e.clientY, on: false };
    window.addEventListener('pointermove', onMove); window.addEventListener('pointerup', onUp); window.addEventListener('pointercancel', onUp); window.addEventListener('keydown', onDragKey, true);
  });
  function lift() {
    if (held) putDown(true);
    undoOff();
    const { it } = drag, r = it.getBoundingClientRect();
    drag.on = true; drag.was = mates(it); drag.r = r;
    const g = drag.ghost = it.cloneNode(true);
    g.className = it.className.replace('held', '') + ' ml-ghost'; g.dataset.covers = '';
    g.style.width = r.width + 'px'; g.style.height = r.height + 'px'; g.style.left = r.left + 'px'; g.style.top = r.top + 'px';
    document.body.append(g); document.body.classList.add('ml-dragging');
    it.classList.add('gap'); it.parentElement.classList.add('sorting');
    requestAnimationFrame(glide);
  }
  // Runs only while something is in your hand: near an edge the row or the page scrolls along.
  function glide() {
    if (!drag || !drag.on) return;
    const { it, px, py } = drag, strip = it.closest('.strip'), v = root.getBoundingClientRect();
    if (strip) { const b = strip.getBoundingClientRect(), d = px < b.left + 70 ? -1 : px > b.right - 70 ? 1 : 0; if (d) { strip.scrollLeft += d * 9; aim(); } }
    else { const d = py < v.top + 80 ? -1 : py > v.bottom - 80 ? 1 : 0; if (d) { root.scrollTop += d * 10; aim(); } }
    requestAnimationFrame(glide);
  }
  // Which place is under the pointer? Measured from the layout, so things that are still gliding do not confuse it.
  function aim() {
    const { it, px, py } = drag, box = it.parentElement, b = box.getBoundingClientRect();
    const x = px - b.left + box.scrollLeft, y = py - b.top + box.scrollTop, row = !!it.closest('.strip'), list = mates(it);
    const i = list.findIndex((m) => x >= m.offsetLeft && x <= m.offsetLeft + m.offsetWidth && (row || (y >= m.offsetTop && y <= m.offsetTop + m.offsetHeight)));
    const last = list[list.length - 1];
    if (i >= 0) placeAt(it, i);
    else if (row ? x > last.offsetLeft + last.offsetWidth : y > last.offsetTop + last.offsetHeight || (y > last.offsetTop && x > last.offsetLeft + last.offsetWidth)) placeAt(it, list.length - 1);
  }
  function onMove(e) {
    if (!drag) return;
    drag.px = e.clientX; drag.py = e.clientY;
    if (!drag.on) { if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 7) return; lift(); }
    drag.ghost.style.transform = `translate(${e.clientX - drag.x}px, ${e.clientY - drag.y}px) rotate(${Math.max(-4, Math.min(4, (e.clientX - drag.x) / 60))}deg) scale(1.04)`;
    aim();
  }
  function onUp(e) { dropIt(e.type !== 'pointercancel'); }
  function onDragKey(e) { if (e.key === 'Escape' && drag && drag.on) { e.preventDefault(); e.stopPropagation(); dropIt(false); } }
  function dropIt(keep) {
    window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); window.removeEventListener('pointercancel', onUp); window.removeEventListener('keydown', onDragKey, true);
    const d = drag; drag = null;
    if (!d || !d.on) return;
    noClick = true; setTimeout(() => { noClick = false; }, 0); // letting go is not a click
    document.body.classList.remove('ml-dragging');
    const { it, ghost, was } = d, box = it.parentElement;
    const land = () => { ghost.remove(); it.classList.remove('gap'); };
    if (!it.isConnected || !box) return land();
    box.classList.remove('sorting');
    const now = mates(it), moved = now.some((x, i) => x !== was[i]);
    if (!keep && moved) putBack(it, was);
    if (keep && moved) saveOrder(it);
    if (calm()) return land();
    const r = it.getBoundingClientRect();
    ghost.animate([{ transform: ghost.style.transform }, { transform: `translate(${r.left - d.r.left}px, ${r.top - d.r.top}px)` }], { duration: 220, easing: 'cubic-bezier(.16, 1, .3, 1)' }).onfinish = land;
    setTimeout(land, 400);
  }

  // ----- staying up to date -----
  const refresh = () => { if (root.isConnected) draw(); };
  const check = () => { if (root.isConnected && !drag && !held && mlSig() !== sig) refresh(); };
  // A heart pressed on a film's page or in a dialog shows here as soon as you are back.
  const watch = new MutationObserver(() => { if (!modalOpen() && !pageOpen()) setTimeout(check, 30); });
  for (const id of ['modal', 'page']) watch.observe($('#' + id), { attributes: true, attributeFilter: ['class'] });
  onPlayer((now) => { mlMarks(); if (!now) setTimeout(check, 200); });
  const tick = setInterval(() => {
    if (document.hidden || drag || !root.isConnected) return;
    for (const t of tiles) {
      if (!t._epg || !t.isConnected) continue;
      if (nowOf(t._epg)) fillTile(t, t._epg); else { t._epg = null; fillNow(t); }
    }
  }, 30000);
  onLeave(() => { if (held) putDown(true); if (drag) dropIt(false); clearInterval(tick); watch.disconnect(); if (io) io.disconnect(); $$('.ml-ghost').forEach((g) => g.remove()); });
  setTimeout(() => { if (root.isConnected) draw(); }, 0); // widths are known once the screen is in the page
  return root;
}
