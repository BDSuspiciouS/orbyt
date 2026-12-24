'use strict';
// ---------- LIVE ----------
const listOf = (id) => (S.user.lists || []).find((l) => l.id === String(id).replace(/^list:/, ''));
// A list shows its channels in your order, numbered 1, 2, 3… so number keys in the player follow it.
const listChans = (l) => chansOf(l ? l.ids : []).map((c, i) => Object.assign(Object.create(c), { num: i + 1 }));
function liveItems() {
  const st = S.live; let arr;
  if (String(st.cat).startsWith('list:')) arr = listChans(listOf(st.cat));
  else if (st.cat === 'fav') arr = chansOf(S.user.favorites.live);
  else if (st.cat === 'recent') arr = chansOf(S.user.recent);
  else arr = st.cat === 'all' ? S.lists.live : S.lists.live.filter((c) => c.cat === st.cat);
  if (st.q) { const q = norm(st.q); arr = arr.filter((c) => keyOf(c).includes(q)); }
  return arr;
}

function Live() {
  const st = S.live;
  const root = h('<div class="view panes live"></div>');
  if (String(st.cat).startsWith('list:') && !listOf(st.cat)) st.cat = 'all';
  const catName = () => ({ all: 'All channels', fav: 'Favorite channels', recent: 'Recently watched' })[st.cat] || (listOf(st.cat) || {}).name || (S.cats.live.find((c) => c.id === st.cat) || {}).name || '';
  root.appendChild(catPane('live', 'Live TV', st, () => renderList(), [
    { id: 'fav', name: 'Favorites', n: S.user.favorites.live.length, icon: I.heart },
    { id: 'recent', name: 'Recently watched', n: S.user.recent.length, icon: I.clock },
    ...(S.user.lists || []).map((l) => ({ id: 'list:' + l.id, name: l.name, n: chansOf(l.ids).length, icon: I.list, ctx: (e) => listMenu(e, l) })),
    { id: 'newlist', name: 'New list…', icon: I.plus, action: () => newList(), cls: 'add' },
  ]));
  const mid = h(`<section class="mid">
    <div class="mid-head"><h3></h3><div class="search-field">${I.search}<input placeholder="Search channels…" spellcheck="false"></div></div>
    <div class="ch-list scroll" tabindex="0"></div></section>`);
  const detail = h('<aside class="detail"></aside>');
  root.append(mid, detail);
  const listEl = $('.ch-list', mid);
  const input = $('input', mid); input.value = st.q;
  input.oninput = debounce(() => { st.q = input.value.trim(); renderList(); }, 120);
  let items = [];

  const epgIo = new IntersectionObserver((en) => {
    for (const e of en) {
      if (!e.isIntersecting) continue;
      epgIo.unobserve(e.target);
      const row = e.target, id = +row.dataset.id;
      getEpg(id).then((list) => {
        const now = list.find((p) => p.start <= Date.now() && p.end > Date.now()) || list[0];
        if (!now) return;
        $('.ch-epg', row).textContent = `${clock(now.start)}  ${now.title}`;
        $('.ch-bar', row).innerHTML = `<i style="width:${pct(now)}%"></i>`;
      });
    }
  }, { root: listEl, rootMargin: '200px 0px' });

  function row(c, i) {
    const playing = S.playing && S.playing.key === 'live:' + c.id;
    const fav = isFav('live', c.id);
    const inList = String(st.cat).startsWith('list:') && !st.q;
    const el = h(`<div class="ch ${st.sel === c.id ? 'sel' : ''} ${playing ? 'playing' : ''} ${recOn(c.id) ? 'recording' : ''}" data-id="${c.id}" ${inList ? 'draggable="true"' : ''}>
      <div class="ch-num">${c.num || ''}</div>
      <div class="ch-logo">${logoHtml(c.logo, c.name)}</div>
      <div class="ch-info"><div class="ch-name"><span>${esc(c.name)}</span>${chips(variantOf(c))}</div><div class="ch-epg">&nbsp;</div><div class="ch-bar"></div></div>
      <div class="ch-actions"><button class="fav ${fav ? 'on' : ''}" title="Favorite">${I.heart}</button><button class="pl" title="Play">${I.play}</button></div>
    </div>`);
    el.onclick = (e) => {
      if (e.target.closest('.fav')) { toggleFav('live', c.id).then((on) => e.target.closest('.fav').classList.toggle('on', on)); return; }
      if (e.target.closest('.pl')) return playChannel(items, i);
      select(c.id);
    };
    el.ondblclick = (e) => { if (!e.target.closest('button')) playChannel(items, i); };
    el.oncontextmenu = (e) => channelMenu(e, c, String(st.cat).startsWith('list:') ? listOf(st.cat) : null, () => renderList());
    return el;
  }
  // drag channels into your own order inside a list
  let dragId = null;
  listEl.addEventListener('dragstart', (e) => { const r = e.target.closest('.ch[draggable]'); if (r) { dragId = +r.dataset.id; r.classList.add('drag'); } });
  listEl.addEventListener('dragover', (e) => {
    const r = e.target.closest('.ch[draggable]'); if (!r || dragId == null) return;
    e.preventDefault();
    const over = +r.dataset.id; if (over === dragId) return;
    const dragged = $(`.ch[data-id="${dragId}"]`, listEl);
    const after = [...listEl.children].indexOf(dragged) < [...listEl.children].indexOf(r);
    r.parentNode.insertBefore(dragged, after ? r.nextSibling : r);
  });
  listEl.addEventListener('dragend', async () => {
    if (dragId == null) return;
    dragId = null;
    const l = listOf(st.cat); if (!l) return;
    // keep ids that the current filter doesn't show (hidden categories) at the end
    const shown = [...listEl.querySelectorAll('.ch')].map((x) => +x.dataset.id);
    const rest = l.ids.filter((id) => !shown.includes(id) && !shown.includes((S.byId.live.get(id) || {}).id));
    l.ids = [...shown, ...rest];
    await saveLists();
    renderList();
  });

  function renderList() {
    items = liveItems();
    $('h3', mid).innerHTML = `${esc(catName())}<span class="count">${items.length}</span>`;
    epgIo.disconnect();
    if (!items.length) { listEl.innerHTML = `<div class="empty big"><b>No channels</b>${st.cat === 'fav' ? 'Click the heart on a channel to add it here.' : String(st.cat).startsWith('list:') ? 'Right-click a channel anywhere in Live TV and choose <b>Add to list</b>, or use the list button on the channel page.' : 'Nothing found.'}</div>`; return; }
    chunked(listEl, items, row, { root: listEl, after: (els) => els.forEach((el) => epgIo.observe(el)) });
    if (!st.sel || !items.some((c) => c.id === st.sel)) select(items[0].id, true);
    else renderDetail();
  }

  function select(id, quiet) {
    st.sel = id;
    $$('.ch.sel', listEl).forEach((el) => el.classList.remove('sel'));
    const el = $(`.ch[data-id="${id}"]`, listEl);
    if (el) { el.classList.add('sel'); if (!quiet) el.scrollIntoView({ block: 'nearest' }); }
    renderDetail();
  }

  async function renderDetail() {
    const c = S.byId.live.get(st.sel);
    if (!c) { detail.innerHTML = ''; return; }
    const fav = isFav('live', c.id);
    detail.innerHTML = `<div class="detail-top">
      <div class="logo-box">${logoHtml(c.logo, c.name)}</div>
      <div><h3>${esc(c.name)}</h3><div style="color:var(--muted);font-size:12.5px;margin-top:3px">${c.num ? 'Channel ' + c.num : ''}${c.archive ? ' · Catch-up ' + c.archiveDays + ' days' : ''}</div>
      ${c.variants ? `<div class="qual-pick"><span>Quality</span><div class="seg small">${c.variants.map((v) => `<button data-q="${v.id}" class="${variantOf(c) === v ? 'active' : ''}">${esc(v.quality || 'Standard')}${v.backup ? ' (backup)' : ''}</button>`).join('')}</div></div>` : ''}</div>
      <div class="row"><button class="btn primary" id="d-play">${I.play}<span>Watch</span></button><button class="btn icon ${fav ? 'on' : ''}" id="d-fav" title="Favorite">${I.heart}</button>
        <button class="btn icon ${recOn(c.id) ? 'rec-on' : ''}" id="d-rec" title="${recOn(c.id) ? 'Stop recording' : 'Record what\'s on now'}">${I.rec}</button>
        <button class="btn icon" id="d-list" title="Add to a list">${I.listAdd}</button>
        <button class="btn icon" id="d-speed" title="Test stream speed">${I.bolt}</button>
        <button class="btn icon" id="d-multi" title="Watch in multiview, with up to three more channels">${I.multi}</button></div>
    </div><div class="epg-list scroll"><div class="empty">Loading guide…</div></div>`;
    $$('[data-q]', detail).forEach((b) => { b.onclick = async () => {
      S.user.prefs = await orbyt.setPref('q:' + c.id, +b.dataset.q === c.variants[0].id ? null : +b.dataset.q);
      $$('[data-q]', detail).forEach((x) => x.classList.toggle('active', x === b));
      const r = $(`.ch[data-id="${c.id}"] .ch-name`, listEl); if (r) r.innerHTML = `<span>${esc(c.name)}</span>${chips(variantOf(c))}`;
      const i = items.findIndex((x) => x.id === c.id); playChannel(i >= 0 ? items : [c], Math.max(0, i));
    }; });
    $('#d-play', detail).onclick = () => { const i = items.findIndex((x) => x.id === c.id); playChannel(i >= 0 ? items : [c], Math.max(0, i)); };
    $('#d-rec', detail).onclick = () => recordNow(c);
    $('#d-list', detail).onclick = (e) => { const r = e.currentTarget.getBoundingClientRect(); channelMenu({ preventDefault() {}, clientX: r.left, clientY: r.bottom + 6 }, c, null, () => renderList(), true); };
    $('#d-multi', detail).onclick = () => openMulti([c]);
    $('#d-speed', detail).onclick = () => speedTest(c);
    $('#d-fav', detail).onclick = async (e) => { const on = await toggleFav('live', c.id); e.currentTarget.classList.toggle('on', on); const r = $(`.ch[data-id="${c.id}"] .fav`, listEl); if (r) r.classList.toggle('on', on); };
    let list = await getEpg(c.id, 10);
    if (c.archive) {
      // Channels with catch-up also show what aired earlier, ready to watch back.
      const from = Date.now() - Math.min(c.archiveDays || 1, 2) * 864e5;
      const past = await guideFor([c.id], from, Date.now() + 864e5).then((m) => m[c.id] || []).catch(() => []);
      if (past.length) list = past.filter((p) => p.end > from).slice(-60);
    }
    if (st.sel !== c.id) return;
    const box = $('.epg-list', detail);
    if (!list.length) { box.innerHTML = '<div class="empty">No program guide for this channel.</div>'; return; }
    const now = Date.now();
    let lastDay = '';
    box.innerHTML = list.filter((p) => c.archive || p.end > now).map((p) => {
      const isNow = p.start <= now && p.end > now, past = p.end <= now;
      const day = new Date(p.start).toLocaleDateString(ORBYT_LOCALE, { weekday: 'long', day: 'numeric', month: 'short' });
      const dayHead = c.archive && day !== lastDay ? `<div class="epg-day">${esc(day)}</div>` : '';
      lastDay = day;
      return `${dayHead}<div class="epg-item ${isNow ? 'now' : ''} ${past ? 'past' : ''}" data-s="${p.start}"><div class="epg-time">${clock(p.start)}</div><div>
        <div class="epg-title">${esc(p.title)}${isNow ? '<span class="tag-live">NOW</span>' : ''}${past && c.archive ? `<button class="cu" data-cu="${p.start}">${I.rewind}Watch</button><button class="bell recb" data-arch="${p.start}" title="Record from the archive">${I.rec}</button>` : ''}${p.start > now ? `<button class="bell ${hasReminder(c.id, p.start) ? 'on' : ''}" data-rem="${p.start}" title="Remind me">${I.bell}</button><button class="bell recb ${recScheduled(c.id, p.start) ? 'on' : ''}" data-recs="${p.start}" title="Record">${I.rec}</button>` : ''}</div>
        ${isNow ? `<div class="ch-bar"><i style="width:${pct(p)}%"></i></div>` : ''}
        ${p.desc ? `<div class="epg-desc">${esc(p.desc)}</div>` : ''}</div></div>`;
    }).join('');
    box.onclick = async (e) => {
      const b = e.target.closest('[data-cu]'); if (b) return playCatchup(c, list.find((p) => p.start === +b.dataset.cu));
      const ar = e.target.closest('[data-arch]'); if (ar) return recordArchive(c, list.find((p) => p.start === +ar.dataset.arch));
      const r = e.target.closest('[data-rem]');
      if (r) { await toggleReminder(c, list.find((p) => p.start === +r.dataset.rem)); r.classList.toggle('on', hasReminder(c.id, +r.dataset.rem)); }
      const rs = e.target.closest('[data-recs]');
      if (rs) { await toggleSchedule(c, list.find((p) => p.start === +rs.dataset.recs)); rs.classList.toggle('on', recScheduled(c.id, +rs.dataset.recs)); }
    };
    const cur = $('.epg-item.now', box); if (cur) cur.scrollIntoView({ block: 'center' });
  }

  listEl.addEventListener('keydown', (e) => {
    const i = items.findIndex((c) => c.id === st.sel);
    if (e.key === 'ArrowDown' && i < items.length - 1) { e.preventDefault(); select(items[i + 1].id); }
    else if (e.key === 'ArrowUp' && i > 0) { e.preventDefault(); select(items[i - 1].id); }
    else if (e.key === 'Enter' && i >= 0) playChannel(items, i);
  });

  renderList();
  setTimeout(() => listEl.focus({ preventScroll: true }), 30);
  return root;
}

