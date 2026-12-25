'use strict';
// ---------- own channel lists ----------
async function saveLists() { S.user.lists = await orbyt.saveLists(S.user.lists || []); }
async function newList(addChannel) {
  const name = await askText('New list', 'Give your list a name, like “Sport” or “Kids”. Your channels keep their own order and numbers in it.', '', 'Create');
  if (!name) return null;
  const l = { id: Date.now().toString(36), name, ids: addChannel ? [addChannel.id] : [] };
  S.user.lists = [...(S.user.lists || []), l];
  await saveLists();
  toast(addChannel ? `${addChannel.name} is in “${name}”.` : `“${name}” is ready. Right-click channels to add them.`);
  if (S.view === 'live') { if (!addChannel) S.live.cat = 'list:' + l.id; go('live'); }
  return l;
}
function listMenu(e, l) {
  menuOpen(e, [
    { head: l.name, raw: true },
    { label: 'Rename', icon: DLG_I.pen, run: async () => {
      const name = await askText('Rename list', 'A new name for this list.', l.name);
      if (!name || name === l.name) return;
      const mine = (S.user.lists || []).find((x) => x.id === l.id); if (!mine) return;
      mine.name = name;
      await saveLists(); go(S.view);
    } },
    { sep: true },
    { label: 'Delete list', icon: I.trash, danger: true, run: async () => {
      if (!(await askConfirm(`Delete the list “${l.name}”?`, 'The channels themselves stay where they are.', { ok: 'Delete list', danger: true, icon: I.trash }))) return;
      S.user.lists = (S.user.lists || []).filter((x) => x.id !== l.id);
      if (S.live.cat === 'list:' + l.id) S.live.cat = 'all';
      if (typeof G === 'object' && G.cat === 'list:' + l.id) G.cat = 'all';
      await saveLists(); go(S.view);
    } },
  ]);
}

// ---------- one channel you never want to see ----------
// applyFilters() (features/parental.js) takes a single hidden channel out everywhere: lists, guide, search, numbers.
// The ids live in S.user.prefs.hiddenChannels; the category manager brings them back.
async function setHiddenChans(ids) {
  S.user.prefs = await orbyt.setPref('hiddenChannels', ids.length ? ids : null);
  applyFilters();
}
async function hideChannel(c, refresh) {
  const ids = (c.variants && c.variants.length ? c.variants : [c]).map((v) => v.id);
  await setHiddenChans([...new Set([...hiddenChans(), ...ids])]);
  const redraw = () => { if (!pageOpen()) go(S.view); else if (refresh) refresh(); }; // the counts of the categories change too
  redraw();
  showBanner({ id: 'hidden', icon: I.eyeOff, ttl: 9000, html: `<b translate="no">${esc(c.name)}</b> <span>is hidden. You can bring it back when you choose your categories.</span>`,
    actions: [{ label: 'Undo', run: async () => { await setHiddenChans(hiddenChans().filter((id) => !ids.includes(id))); redraw(); } }] });
}

// Right-click on a channel (or the list button on the channel page)
function channelMenu(e, c, inList, refresh, listsOnly) {
  const base = S.byId.live.get(c.id) || c;
  const lists = S.user.lists || [];
  const at = (l) => chansOf(l.ids).indexOf(base);
  const has = (l) => at(l) >= 0;
  const again = () => { if (refresh) refresh(); };
  const cat = (S.cats.live || []).find((x) => String(x.id) === String(base.cat));
  // Your own list has your own order: a channel moves one place up or down in it.
  const move = async (d) => {
    const chans = chansOf(inList.ids), i = chans.indexOf(base), j = i + d;
    if (i < 0 || j < 0 || j >= chans.length) return;
    chans.splice(i, 1); chans.splice(j, 0, base);
    const known = new Set(chans.map((x) => x.id));
    inList.ids = [...chans.map((x) => x.id), ...inList.ids.filter((id) => !S.byId.live.get(id) && !known.has(id))];
    await saveLists(); again();
  };
  const remind = { label: 'Remind me of the next programme', icon: I.bell, run: async () => {
    const p = await nextUp();
    if (p) await toggleReminder(base, p); else toast(`There is no guide for ${base.name}, so there is nothing to remind you of.`, true);
  } };
  const nextUp = async () => { const n = Date.now(); return ((await getEpg(base.id, 4).catch(() => [])) || []).find((p) => p.start > n) || null; };
  const place = inList ? at(inList) : -1, last = inList ? chansOf(inList.ids).length - 1 : -1;
  const fav = isFav('live', base.id);
  menuOpen(e, [
    { head: base.name, raw: true },
    ...(listsOnly ? [] : [
      { label: 'Watch', icon: I.play, run: () => {
        const list = inList ? listChans(inList) : S.lists.live.filter((x) => x.cat === base.cat);
        const i = list.findIndex((x) => x.id === base.id);
        if (i >= 0) playChannel(list, i); else playChannel([base], 0);
      } },
      { label: 'Watch in multiview', icon: I.multi, run: () => openMulti([base]) },
      { sep: true },
      { label: fav ? 'Remove from My list' : 'Add to My list', icon: I.heart, on: fav, run: async () => { await toggleFav('live', base.id); again(); } },
      remind,
      { label: recOn(base.id) ? 'Stop recording' : 'Record now', icon: I.rec, run: () => recordNow(base) },
      { sep: true },
    ]),
    { head: listsOnly ? 'Add to a list' : 'Your lists' },
    ...lists.map((l) => ({ label: l.name, raw: true, icon: has(l) ? I.check : I.list, on: has(l), run: async () => {
      if (has(l)) { l.ids = l.ids.filter((id) => (S.byId.live.get(id) || {}) !== base); toast(`${base.name} left “${l.name}”.`); }
      else { l.ids.push(base.id); toast(`${base.name} is in “${l.name}”.`); }
      await saveLists(); again();
    } })),
    { label: 'New list…', icon: I.plus, run: async () => { if (await newList(base)) again(); } },
    ...(inList ? [
      { sep: true },
      place > 0 && { label: 'Move up', icon: DLG_I.up, run: () => move(-1) },
      place >= 0 && place < last && { label: 'Move down', icon: DLG_I.down, run: () => move(1) },
      { label: 'Remove from this list', icon: I.x, run: async () => { inList.ids = inList.ids.filter((id) => (S.byId.live.get(id) || {}) !== base); await saveLists(); toast(`${base.name} left “${inList.name}”.`); again(); } },
    ] : []),
    ...(listsOnly ? [] : [
      { sep: true },
      ...(typeof channelActions === 'function' ? channelActions(base) : []), // what features add (core/ui.js: addChannelAction)
      { label: 'Test stream speed', icon: DLG_I.gauge, run: () => speedTest(base) },
      { label: 'Hide this channel', icon: I.eyeOff, run: () => hideChannel(base, refresh) },
      cat && { label: 'Hide the whole category', sub: cat.name, subRaw: true, icon: I.eyeOff, run: () => hideCategory('live', cat) },
    ]),
  ]);
  // Say which programme the reminder is about as soon as the guide answers. The row keeps its size.
  if (!listsOnly) {
    const span = $('span', remind.el), sub = h('<small>Looking in the guide…</small>');
    remind.el.classList.add('two'); span.append(sub);
    if (ctxMenu) menuFit(ctxMenu);
    nextUp().then((p) => {
      if (!sub.isConnected) return;
      if (p) { sub.setAttribute('translate', 'no'); sub.textContent = `${clock(p.start)}  ${p.title}`; if (hasReminder(base.id, p.start)) span.firstChild.nodeValue = 'Remove the reminder'; }
      else { sub.textContent = 'No guide for this channel'; remind.el.disabled = true; }
    });
  }
}
