'use strict';
// ---------- category manager: from the 300 categories a provider sends to the 20 you care about ----------
// Nothing is saved until Done. Countries are on the left (tick one to show or hide all of it, click its name to see
// only that country), the categories on the right, the pinned ones on top in your own order.
async function openCatManager(kind, intro) {
  if (S.par.hasPin && !S.unlocked && !intro && !(await pinPrompt('Categories', 'Enter your PIN to change which categories are shown.'))) return;
  const kinds = [['live', 'Live TV'], ['vod', 'Movies'], ['series', 'Series']].filter(([k]) => S.cats[k] && S.cats[k].length);
  if (!kinds.length) return toast('There are no categories in this account.', true);
  if (!kinds.some(([k]) => k === kind)) kind = kinds[0][0];
  const who = S.user;
  const old = $$('#banners .bnr').find((x) => x.dataset.banner === 'cats'); if (old) old._gone(); // an older set of changes cannot come after this one
  const state = {};
  for (const [k] of kinds) {
    const ids = new Set(S.cats[k].map((c) => String(c.id)));
    const groups = new Map();
    for (const c of S.cats[k]) { const cc = c.cc || ''; if (!groups.has(cc)) groups.set(cc, []); groups.get(cc).push(c); }
    state[k] = {
      hidden: new Set((S.user.hidden[k] || []).map(String)), order: (S.user.catOrder[k] || []).map(String), counts: null, ids,
      by: new Map(S.cats[k].map((c) => [String(c.id), c])),
      groups: [...groups.entries()].sort((a, b) => (a[0] === '') - (b[0] === '') || countryName(a[0]).localeCompare(countryName(b[0]))),
    };
    state[k].was = JSON.stringify([[...state[k].hidden].sort(), state[k].order]);
  }
  const back = new Set();                                    // single channels that come back on Done
  let q = '', only = 'all', country = null, carry = null, finished = false;

  const card = dlgOpen({ icon: I.sliders, title: intro ? 'Pick what you want to see' : 'Your categories', size: 'large', cls: 'cm',
    sub: intro ? 'Your provider sends a lot, often from many countries. Keep what you watch and leave the rest out. You can change it any time.' : 'Choose what you see, and pin the ones you use most to the top.',
    body: `<div class="cm-tools"><div class="search-field">${I.search}<input placeholder="Search categories…" spellcheck="false" aria-label="Search categories"></div>
        <div class="seg small cm-only">${[['all', 'All'], ['on', 'Shown'], ['off', 'Hidden']].map(([v, t]) => `<button data-only="${v}" class="${v === 'all' ? 'active' : ''}">${t}</button>`).join('')}</div>
        <div class="grow"></div><span class="cm-quick"></span><button class="btn small" data-all="off"></button><button class="btn small" data-all="on"></button></div>
      <div class="cm-main"><nav class="cm-nav scroll" aria-label="Countries"></nav><div class="cm-list scroll"></div></div>
      <div class="cm-say" role="status"></div>`,
    foot: `<div class="cm-sum"><b></b><span></span><i><i></i></i></div><button class="btn" data-x>${intro ? 'Skip' : 'Cancel'}</button><button class="btn primary" data-ok>Done</button>`,
    onClose: closed });
  if (kinds.length > 1) $('.dlg-head', card).append(h(`<div class="seg cm-kinds">${kinds.map(([k, t]) => `<button data-k="${k}" class="${k === kind ? 'active' : ''}">${t}</button>`).join('')}</div>`));
  const list = $('.cm-list', card), nav = $('.cm-nav', card), inp = $('.search-field input', card), say = $('.cm-say', card);

  // ----- what is on -----
  const st = () => state[kind];
  const on = (c) => !st().hidden.has(String(c.id));
  const set = (c, v) => { if (v) st().hidden.delete(String(c.id)); else st().hidden.add(String(c.id)); };
  const shown = (cs) => cs.reduce((n, c) => n + on(c), 0);
  const mark = (cs) => { const n = shown(cs); return n === cs.length ? 'on' : n ? 'some' : ''; };
  // How many channels you would see: the same channel in HD and 4K counts once, as it does in the lists.
  const counts = () => {
    if (st().counts) return st().counts;
    const out = {}, seen = new Set(), gone = new Set(kind === 'live' ? hiddenChans().map(String) : []), merge = kind === 'live' && S.settings.mergeDupes !== false;
    for (const x of S.raw[kind] || []) {
      if (gone.size && gone.has(String(x.id))) continue;
      if (merge) { const k = x.cat + '|' + dupKey(x.name); if (seen.has(k)) continue; seen.add(k); }
      out[x.cat] = (out[x.cat] || 0) + 1;
    }
    return (st().counts = out);
  };
  const fits = (c) => (!q || norm(c.name).includes(q) || norm(c._raw || '').includes(q) || (c.cc && norm(countryName(c.cc)).startsWith(q)))
    && (country == null || (c.cc || '') === country) && (only === 'all' || on(c) === (only === 'on'));
  const visible = () => S.cats[kind].filter(fits);
  const aria = (m) => (m === 'on' ? 'true' : m ? 'mixed' : 'false');
  const badge = (cc) => `<span class="cm-cc" translate="no">${esc(cc.slice(0, 5)) || '•'}</span>`;
  const title = (cc) => (cc ? countryName(cc) : st().groups.length > 1 ? 'Other' : 'All categories');

  // ----- drawing: everything once, then only what a click changes -----
  function rowHtml(c, pinRow) {
    const id = String(c.id), pinned = st().order.includes(id), o = on(c);
    return `<div class="cm-row ${o ? '' : 'off'} ${pinRow ? 'pinned' : ''}" data-id="${esc(id)}">${pinRow ? `<button class="cm-grip" title="Drag to move. With keys: Enter, then the arrows." aria-label="Move this category">${I.grip}</button>` : ''}
      <button class="cm-tog" role="switch" aria-checked="${o}"><i class="ck ${o ? 'on' : ''}"></i>${pinRow && c.cc ? badge(c.cc) : ''}<span class="t" translate="no" title="${esc(c.name)}">${esc(c.name)}</span>${S.user.locked[kind].includes(id) ? `<span class="cm-lock" title="Locked with your PIN">${I.lock}</span>` : ''}<span class="n">${(counts()[c.id] || 0).toLocaleString(ORBYT_LOCALE)}</span></button>
      <button class="cm-pin ${pinned ? 'on' : ''}" title="${pinned ? 'Unpin' : 'Pin to the top'}" aria-label="${pinned ? 'Unpin' : 'Pin to the top'}">${I.pin}</button></div>`;
  }
  function drawNav() {
    const gs = st().groups;
    card.classList.toggle('no-nav', gs.length < 2);
    if (gs.length < 2) { nav.innerHTML = ''; return; }
    nav.innerHTML = `<div class="cm-c ${country == null ? 'sel' : ''}"><button class="cm-cn" data-c="*"><span class="cm-cc">${I.grid}</span><span class="t">All countries</span></button></div>`
      + gs.map(([cc, cs]) => `<div class="cm-c ${country === cc ? 'sel' : ''}" data-cc="${esc(cc)}"><button class="ck" role="checkbox"></button><button class="cm-cn" data-c="${esc(cc)}">${badge(cc)}<span class="t">${esc(title(cc))}</span><span class="n"></span></button></div>`).join('');
  }
  function drawList() {
    const gs = st().groups;
    let html = '';
    const pins = st().order.map((id) => st().by.get(id)).filter(Boolean);
    if (pins.length && !q && country == null && only === 'all') {
      html += `<section class="cm-g"><header><span class="cm-cc">${I.pin}</span><h3>Pinned to the top</h3><span class="sub">Drag to change the order</span></header><div class="cm-pins">${pins.map((c) => rowHtml(c, true)).join('')}</div></section>`;
    }
    for (const [cc, cs] of gs) {
      const vis = cs.filter(fits); if (!vis.length) continue;
      html += `<section class="cm-g" data-g="${esc(cc)}"><header>${cc ? badge(cc) : ''}<h3>${esc(title(cc))}</h3><span class="sub"></span><button class="cm-t" data-ga></button></header><div class="cm-rows">${vis.map((c) => rowHtml(c)).join('')}</div></section>`;
    }
    const gone = kind === 'live' && !q && country == null && only !== 'on' ? hiddenHere() : [];
    if (gone.length) html += `<section class="cm-g"><header><span class="cm-cc">${I.eyeOff}</span><h3>Channels you hid</h3></header><div class="cm-rows">${gone.map((c) => `<div class="cm-row chan ${back.has(c.id) ? '' : 'off'}" data-chan="${esc(c.id)}"><button class="cm-tog" role="switch" aria-checked="${back.has(c.id)}"><i class="ck ${back.has(c.id) ? 'on' : ''}"></i><span class="t" translate="no" title="${esc(c.name)}">${esc(c.name)}</span>${c.quality ? `<span class="n" translate="no">${esc(c.quality)}</span>` : ''}</button></div>`).join('')}</div></section>`;
    list.innerHTML = html || `<div class="dlg-empty"><span class="dlg-ic big">${I.search}</span><b>${q ? 'Nothing with that name' : only === 'off' ? 'Nothing is hidden' : 'Nothing is shown here'}</b><button class="btn small" data-clear>Show all categories</button></div>`;
  }
  // hidden channels, but never by name when their category is locked
  // (one line for a channel that was hidden together with its other qualities: { id, name, quality, ids })
  const hiddenHere = () => {
    const s = new Set(hiddenChans().map(String)), one = new Map();
    if (s.size) for (const c of S.raw.live) {
      if (!s.has(String(c.id)) || (!S.unlocked && catLocked('live', c.cat, (st().by.get(String(c.cat)) || {}).name))) continue;
      const k = S.settings.mergeDupes === false ? c.id : c.cat + '|' + dupKey(c.name), g = one.get(k);
      if (g) { g.ids.push(c.id); g.quality = ''; } else one.set(k, { id: c.id, name: c.name, quality: c.quality, ids: [c.id] });
    }
    return [...one.values()];
  };
  function sync() {
    for (const el of $$('.cm-row[data-id]', list)) {
      const c = st().by.get(el.dataset.id), o = on(c), pinned = st().order.includes(el.dataset.id);
      if (el.classList.contains('off') === o) { el.classList.toggle('off', !o); $('.ck', el).classList.toggle('on', o); $('.cm-tog', el).setAttribute('aria-checked', o); }
      const p = $('.cm-pin', el);
      if (p.classList.contains('on') !== pinned) { p.classList.toggle('on', pinned); p.title = pinned ? 'Unpin' : 'Pin to the top'; p.setAttribute('aria-label', p.title); }
    }
    for (const [cc, cs] of st().groups) {
      const n = shown(cs), m = mark(cs);
      const s = $$('.cm-g[data-g]', list).find((x) => x.dataset.g === cc);
      if (s) { $('.sub', s).textContent = `${n} of ${cs.length} shown`; $('.cm-t', s).textContent = m === 'on' ? 'Hide all' : 'Show all'; }
      const c = $$('.cm-c[data-cc]', nav).find((x) => x.dataset.cc === cc);
      if (c) { const k = $('.ck', c); k.className = 'ck ' + m; k.setAttribute('aria-checked', aria(m)); k.setAttribute('aria-label', title(cc)); $('.n', c).textContent = `${n}/${cs.length}`; c.classList.toggle('none', !n); }
    }
    const cs = S.cats[kind], n = shown(cs), items = cs.reduce((a, c) => a + (on(c) ? counts()[c.id] || 0 : 0), 0);
    const fmt = (x) => x.toLocaleString(ORBYT_LOCALE), noun = { live: 'channels', vod: 'movies', series: 'series' }[kind];
    $('.cm-sum b', card).textContent = `Showing ${n} of ${cs.length}`;
    $('.cm-sum span', card).textContent = n ? `${fmt(items)} ${noun}` : 'Nothing is left to watch here';
    $('.cm-sum', card).classList.toggle('none', !n);
    $('.cm-sum i i', card).style.width = `${cs.length ? (n / cs.length) * 100 : 0}%`;
    const part = !!q || country != null;
    $('[data-all="off"]', card).textContent = part ? 'Hide these' : 'Hide all';
    $('[data-all="on"]', card).textContent = part ? 'Show these' : 'Show all';
  }
  // First run: the country Windows is set to is most likely yours.
  function drawQuick() {
    const box = $('.cm-quick', card); box.innerHTML = '';
    if (!intro) return;
    const lands = (navigator.languages || []).flatMap((l) => { const [a, b] = l.toUpperCase().split('-'); return [b, a === 'EN' ? 'UK' : a]; }).filter(Boolean).map((x) => (x === 'GB' ? 'UK' : x));
    const cc = lands.find((x) => st().groups.some(([k]) => k === x));
    if (cc && st().groups.length > 2) { const b = h(`<button class="btn small">Only ${esc(countryName(cc))}</button>`); b.onclick = () => { for (const c of S.cats[kind]) set(c, (c.cc || '') === cc); sync(); }; box.append(b); }
  }
  const drawAll = () => { drawNav(); drawList(); drawQuick(); sync(); };
  const redraw = () => { drawList(); sync(); list.scrollTop = 0; };

  // ----- clicks -----
  card.addEventListener('click', (e) => {
    const t = e.target, at = (s) => t.closest(s);
    let b;
    if ((b = at('[data-k]'))) { kind = b.dataset.k; country = null; $$('.cm-kinds button', card).forEach((x) => x.classList.toggle('active', x === b)); drawAll(); list.scrollTop = 0; return; }
    if ((b = at('[data-only]'))) { only = b.dataset.only; $$('.cm-only button', card).forEach((x) => x.classList.toggle('active', x === b)); redraw(); return; }
    if ((b = at('[data-all]'))) { const v = b.dataset.all === 'on'; const part = q || country != null; for (const c of part ? S.cats[kind].filter((x) => { const o = only; only = 'all'; const f = fits(x); only = o; return f; }) : S.cats[kind]) set(c, v); sync(); return; }
    if (at('[data-clear]')) { q = ''; inp.value = ''; only = 'all'; country = null; $$('.cm-only button', card).forEach((x) => x.classList.toggle('active', x.dataset.only === 'all')); drawAll(); inp.focus(); return; }
    if ((b = at('.cm-c > .ck'))) { const cs = st().groups.find(([cc]) => cc === b.parentNode.dataset.cc)[1], v = mark(cs) !== 'on'; cs.forEach((c) => set(c, v)); sync(); return; }
    if ((b = at('.cm-cn'))) { country = b.dataset.c === '*' ? null : b.dataset.c; $$('.cm-c', nav).forEach((x) => x.classList.toggle('sel', x === b.parentNode)); redraw(); return; }
    if ((b = at('[data-ga]'))) { const cc = at('.cm-g').dataset.g, cs = st().groups.find(([k]) => k === cc)[1], v = mark(cs) !== 'on'; cs.forEach((c) => set(c, v)); sync(); return; }
    if (at('[data-x]')) { closeModal(); return; }
    if (at('[data-ok]')) { save(); return; }
    const row = at('.cm-row'); if (!row) return;
    if (row.dataset.chan) { const c = hiddenHere().find((x) => String(x.id) === row.dataset.chan); if (!c) return; const v = !back.has(c.id); for (const id of c.ids) if (v) back.add(id); else back.delete(id); row.classList.toggle('off', !v); $('.ck', row).classList.toggle('on', v); $('.cm-tog', row).setAttribute('aria-checked', v); return; }
    const c = st().by.get(row.dataset.id); if (!c) return;
    if (at('.cm-pin')) {
      const o = st().order, i = o.indexOf(row.dataset.id), top = list.scrollTop, inPins = row.classList.contains('pinned'), was = list.scrollHeight;
      if (i >= 0) o.splice(i, 1); else { o.push(row.dataset.id); set(c, true); }
      drawList(); sync();
      list.scrollTop = inPins ? top : top + list.scrollHeight - was; // what you were looking at stays where it was
      const again = $$('.cm-row', list).filter((x) => x.dataset.id === row.dataset.id).pop(); if (again) $('.cm-pin', again).focus({ preventScroll: true });
      return;
    }
    if (at('.cm-grip')) { if (e.detail === 0) pickUp(row); return; }
    if (at('.cm-tog')) { set(c, !on(c)); sync(); }
  });
  inp.oninput = debounce(() => { q = norm(inp.value.trim()); redraw(); }, 90);

  // ----- your own order: drag, or Enter on the handle and the arrow keys -----
  const pinRows = () => $$('.cm-pins .cm-row', list);
  const calm = () => document.documentElement.dataset.lite || matchMedia('(prefers-reduced-motion: reduce)').matches;
  function place(row, i) {
    const rows = pinRows(), from = rows.indexOf(row); if (i < 0 || i >= rows.length || i === from) return false;
    const before = new Map(rows.map((r) => [r, r.offsetTop]));
    row.parentNode.insertBefore(row, i > from ? rows[i].nextSibling : rows[i]);
    if (!calm()) for (const r of rows) { const d = before.get(r) - r.offsetTop; if (d && r !== row) r.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 180, easing: 'cubic-bezier(.2,.8,.2,1)' }); }
    const ids = pinRows().map((r) => r.dataset.id);
    st().order = [...ids, ...st().order.filter((id) => !ids.includes(id))];
    say.textContent = `Place ${i + 1} of ${rows.length}`;
    return true;
  }
  list.addEventListener('pointerdown', (e) => {
    const g = e.target.closest('.cm-grip'); if (!g || e.button) return;
    const row = g.closest('.cm-row');
    e.preventDefault(); drop();
    row.classList.add('drag');
    let y = e.clientY, edge = null;
    const look = () => {
      const rows = pinRows(), others = rows.filter((r) => r !== row);
      let i = 0; for (const r of others) { const b = r.getBoundingClientRect(); if (y > b.top + b.height / 2) i++; }
      place(row, i);
    };
    const move = (ev) => { y = ev.clientY; look(); };
    // near the edge the list scrolls along
    edge = setInterval(() => { const b = list.getBoundingClientRect(), d = y < b.top + 36 ? -14 : y > b.bottom - 36 ? 14 : 0; if (d) { list.scrollTop += d; look(); } }, 40);
    const up = () => { clearInterval(edge); row.classList.remove('drag'); say.textContent = ''; removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  });
  function pickUp(row) { carry = { row, order: [...st().order] }; row.classList.add('drag'); say.textContent = 'Move it with the arrow keys, then press Enter'; }
  function drop() { if (carry) { carry.row.classList.remove('drag'); carry = null; say.textContent = ''; } }
  card.addEventListener('keydown', (e) => {
    if (!carry) return;
    const { row } = carry, rows = pinRows(), i = rows.indexOf(row);
    if (e.key === 'Tab') return drop();
    e.preventDefault(); e.stopPropagation();
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { if (place(row, i + (e.key === 'ArrowUp' ? -1 : 1))) { $('.cm-grip', row).focus({ preventScroll: true }); row.scrollIntoView({ block: 'nearest' }); } }
    else if (e.key === 'Escape') { st().order = carry.order; const id = row.dataset.id; drop(); drawList(); sync(); const r = pinRows().find((x) => x.dataset.id === id); if (r) $('.cm-grip', r).focus(); }
    else if (e.key === 'Enter' || e.key === ' ') drop();
  }, true);

  // ----- saving -----
  const changed = () => back.size > 0 || kinds.some(([k]) => JSON.stringify([[...state[k].hidden].sort(), state[k].order]) !== state[k].was);
  async function save() {
    finished = true;
    const dirty = changed();
    if (card.isConnected) closeModal();
    if (S.user !== who) return; // another account was opened meanwhile
    try {
      for (const [k] of kinds) {
        const r = await orbyt.setCats(k, { hidden: [...state[k].hidden], order: state[k].order, setup: true });
        S.user.hidden = r.hidden; S.user.catOrder = r.catOrder; S.user.catSetup = r.catSetup;
      }
      if (back.size) await setHiddenChans(hiddenChans().filter((id) => !back.has(id)));
    } catch (e) { return toast(e.message, true); }
    if (!dirty) return;
    const undo = $$('#banners .bnr').find((x) => x.dataset.banner === 'hidden'); if (undo) undo._gone(); // it would take back something you just chose
    for (const k of ['live', 'vod', 'series']) if (S.user.hidden[k].includes(String(S[k].cat))) S[k].cat = 'all';
    if (S.user.hidden.live.includes(String(G.cat))) G.cat = 'all';
    applyFilters(); go(S.view);
    toast('Categories updated.');
  }
  // Closed without Done: nothing is saved, but a slip of the hand costs nothing either.
  function closed() {
    if (finished) return;
    if (intro) orbyt.setCats('live', { setup: true }).then((r) => { if (S.user === who) S.user.catSetup = r.catSetup; }).catch(() => {});
    if (changed()) showBanner({ id: 'cats', icon: I.sliders, ttl: 12000, html: '<span>Your changes to the categories were not saved.</span>', actions: [{ label: 'Save them', run: save }] });
  }
  drawAll();
}
