'use strict';
// ---------- own channel lists ----------
async function saveLists() { S.user.lists = await orbyt.saveLists(S.user.lists || []); }
function askText(title, sub, value, okText) {
  return new Promise((resolve) => {
    const card = openModal(`<div class="pin-card ask"><h2>${esc(title)}</h2><p>${esc(sub)}</p>
      <input class="input" maxlength="60" spellcheck="false" value="${esc(value || '')}">
      <div class="row"><button class="btn" data-x>Cancel</button><button class="btn primary" data-ok>${esc(okText || 'Save')}</button></div></div>`);
    card.classList.add('small');
    card._onClose = () => resolve(null);
    const inp = $('input', card); setTimeout(() => { inp.focus(); inp.select(); }, 30);
    const done = (v) => { card._onClose = null; closeModal(); resolve(v); };
    $('[data-x]', card).onclick = () => done(null);
    $('[data-ok]', card).onclick = () => done(inp.value.trim() || null);
    inp.onkeydown = (e) => { if (e.key === 'Enter') done(inp.value.trim() || null); if (e.key === 'Escape') { e.stopPropagation(); done(null); } };
  });
}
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
  e.preventDefault(); closeCtx();
  ctxMenu = h(`<div class="ctx" style="left:${e.clientX}px;top:${e.clientY}px">
    <button data-c="rename">${I.list}<span>Rename</span></button>
    <button data-c="delete">${I.trash}<span>Delete list</span></button></div>`);
  document.body.appendChild(ctxMenu);
  ctxMenu.onclick = async (ev) => {
    const b = ev.target.closest('[data-c]'); if (!b) return;
    closeCtx();
    if (b.dataset.c === 'rename') {
      const name = await askText('Rename list', 'A new name for this list.', l.name);
      if (!name) return;
      l.name = name;
    } else {
      if (!confirm(`Delete the list “${l.name}”? The channels themselves stay where they are.`)) return;
      S.user.lists = S.user.lists.filter((x) => x !== l);
      if (S.live.cat === 'list:' + l.id) S.live.cat = 'all';
    }
    await saveLists(); go(S.view);
  };
}
// Right-click on a channel (or the list button on the channel page)
function channelMenu(e, c, inList, refresh, listsOnly) {
  e.preventDefault(); closeCtx();
  const lists = S.user.lists || [];
  const has = (l) => chansOf(l.ids).includes(S.byId.live.get(c.id) || c);
  ctxMenu = h(`<div class="ctx" style="left:${e.clientX}px;top:${e.clientY}px">
    ${listsOnly ? '' : `<button data-c="play">${I.play}<span>Watch</span></button>
    <button data-c="multi">${I.multi}<span>Watch in multiview</span></button>
    <button data-c="rec">${I.rec}<span>${recOn(c.id) ? 'Stop recording' : 'Record now'}</span></button>
    <button data-c="speed">${I.bolt || I.play}<span>Test stream speed</span></button><div class="ctx-sep"></div>`}
    <div class="ctx-lbl">Lists</div>
    ${lists.map((l, i) => `<button data-l="${i}">${has(l) ? I.check : I.list}<span>${esc(l.name)}</span></button>`).join('')}
    <button data-c="new">${I.plus}<span>New list…</span></button>
    ${inList ? `<div class="ctx-sep"></div><button data-c="out">${I.x}<span>Remove from “${esc(inList.name)}”</span></button>` : ''}</div>`);
  document.body.appendChild(ctxMenu);
  const r = ctxMenu.getBoundingClientRect();
  if (r.bottom > innerHeight - 8) ctxMenu.style.top = Math.max(8, innerHeight - r.height - 8) + 'px';
  if (r.right > innerWidth - 8) ctxMenu.style.left = Math.max(8, innerWidth - r.width - 8) + 'px';
  ctxMenu.onclick = async (ev) => {
    const b = ev.target.closest('[data-c],[data-l]'); if (!b) return;
    closeCtx();
    const base = S.byId.live.get(c.id) || c;
    if (b.dataset.l != null) {
      const l = lists[+b.dataset.l];
      if (has(l)) { l.ids = l.ids.filter((id) => (S.byId.live.get(id) || {}) !== base); toast(`${c.name} left “${l.name}”.`); }
      else { l.ids.push(base.id); toast(`${c.name} is in “${l.name}”.`); }
      await saveLists(); refresh && refresh(); return;
    }
    const a = b.dataset.c;
    if (a === 'play') { const list = S.lists.live.filter((x) => x.cat === base.cat); playChannel(list, Math.max(0, list.indexOf(base))); }
    if (a === 'multi') openMulti([base]);
    if (a === 'rec') recordNow(base);
    if (a === 'speed') speedTest(base);
    if (a === 'new') { await newList(base); refresh && refresh(); }
    if (a === 'out') { inList.ids = inList.ids.filter((id) => (S.byId.live.get(id) || {}) !== base); await saveLists(); refresh && refresh(); }
  };
}

