'use strict';
// ---------- category manager ----------
async function openCatManager(kind, intro) {
  if (S.par.hasPin && !S.unlocked && !intro && !(await pinPrompt('Categories', 'Enter your PIN to change which categories are shown.'))) return;
  const kinds = [['live', 'Live TV'], ['vod', 'Movies'], ['series', 'Series']].filter(([k]) => S.cats[k] && S.cats[k].length);
  if (!kinds.some(([k]) => k === kind)) kind = kinds[0][0];
  const state = {}, allCount = {};
  for (const [k] of kinds) {
    state[k] = { hidden: new Set(S.user.hidden[k].map(String)), order: (S.user.catOrder[k] || []).map(String) };
    const c = {}; for (const x of S.raw[k]) c[x.cat] = (c[x.cat] || 0) + 1; allCount[k] = c;
  }
  let q = '';
  const card = openModal(`<div class="cm">
    <div class="cm-head"><div><h2>${intro ? 'Pick what you want to see' : 'Your categories'}</h2>
      <p class="sub">${intro ? 'Your provider sends a lot of categories, often from many countries. Turn off what you never watch. You can change this any time with <b>Edit</b> above the category list.' : 'Turn categories on or off, and pin the ones you use most to the top.'}</p></div>
      ${kinds.length > 1 ? `<div class="seg cm-kinds">${kinds.map(([k, t]) => `<button data-k="${k}" class="${k === kind ? 'active' : ''}">${t}</button>`).join('')}</div>` : ''}</div>
    <div class="cm-tools"><div class="cm-search">${I.search}<input placeholder="Search categories…" spellcheck="false"></div><div class="grow"></div><span class="cm-count"></span><button class="btn small" data-all="off">All off</button><button class="btn small" data-all="on">All on</button></div>
    <div class="cm-countries"></div>
    <div class="cm-body scroll"></div>
    <div class="cm-foot"><button class="btn" data-x>${intro ? 'Skip' : 'Cancel'}</button><button class="btn primary" data-ok>Done</button></div></div>`);
  card.classList.add('cm-card');
  const body = $('.cm-body', card), ctry = $('.cm-countries', card);
  const cats = () => S.cats[kind];
  const on = (c) => !state[kind].hidden.has(String(c.id));
  const set = (c, v) => { const id = String(c.id); if (v) state[kind].hidden.delete(id); else state[kind].hidden.add(id); };
  const groups = () => { const g = new Map(); for (const c of cats()) { const k = c.cc || ''; if (!g.has(k)) g.set(k, []); g.get(k).push(c); } return [...g.entries()].sort((a, b) => (a[0] === '') - (b[0] === '')); };
  const ckCls = (list) => { const k = list.filter(on).length; return k === list.length ? 'on' : k ? 'some' : ''; };
  function rowHtml(c, pinRow) {
    const pinned = state[kind].order.includes(String(c.id));
    return `<div class="cm-row ${on(c) ? '' : 'off'}" data-id="${esc(c.id)}" ${pinRow ? 'draggable="true"' : ''}>${pinRow ? `<span class="grip">${I.grip}</span>` : ''}<span class="ck ${on(c) ? 'on' : ''}"></span><span class="t">${esc(c.name)}</span><span class="n">${allCount[kind][c.id] || 0}</span><button class="pinb ${pinned ? 'on' : ''}" title="${pinned ? 'Unpin' : 'Pin to the top'}">${I.pin}</button></div>`;
  }
  function draw() {
    const st = state[kind], gs = groups(), n = norm(q);
    $('.cm-count', card).textContent = `${cats().filter(on).length} of ${cats().length} on`;
    ctry.innerHTML = gs.length > 1 ? `<span class="lbl">Countries</span>` + gs.map(([cc, list]) =>
      `<button class="cty ${ckCls(list)}" data-cc="${esc(cc)}" title="${esc(cc ? countryName(cc) : 'Categories without a country')}">${esc(cc || 'Other')}<i>${list.length}</i></button>`).join('') : '';
    let html = '';
    const pinned = st.order.map((id) => cats().find((c) => String(c.id) === id)).filter(Boolean);
    if (pinned.length && !n) html += `<div class="cm-group"><div class="cm-gh"><b>${I.pin} Pinned to the top</b><span class="sub">Drag to change the order</span></div>${pinned.map((c) => rowHtml(c, true)).join('')}</div>`;
    for (const [cc, list] of gs) {
      const vis = list.filter((c) => !n || norm(c.name).includes(n) || norm(c._raw || '').includes(n));
      if (!vis.length) continue;
      const title = cc ? countryName(cc) : gs.length > 1 ? 'Other' : 'All categories';
      html += `<div class="cm-group"><div class="cm-gh"><span class="ck ${ckCls(list)}" data-gcc="${esc(cc)}"></span><b>${esc(title)}</b>${cc ? `<span class="cc">${esc(cc)}</span>` : ''}<span class="sub">${list.filter(on).length} of ${list.length} on</span></div>${vis.map((c) => rowHtml(c)).join('')}</div>`;
    }
    body.innerHTML = html || '<div class="empty">No categories match.</div>';
  }
  card.onclick = (e) => {
    const t = e.target;
    const kb = t.closest('.cm-kinds [data-k]');
    if (kb) { kind = kb.dataset.k; $$('.cm-kinds button', card).forEach((b) => b.classList.toggle('active', b === kb)); draw(); return; }
    const all = t.closest('[data-all]'); if (all) { for (const c of cats()) set(c, all.dataset.all === 'on'); draw(); return; }
    const grp = t.closest('[data-cc],[data-gcc]');
    if (grp) {
      const cc = grp.dataset.cc ?? grp.dataset.gcc;
      const list = cats().filter((c) => (c.cc || '') === cc); const v = !list.every(on);
      list.forEach((c) => set(c, v)); draw(); return;
    }
    const row = t.closest('.cm-row'); if (!row || t.closest('.grip')) return;
    const c = cats().find((x) => String(x.id) === row.dataset.id); if (!c) return;
    if (t.closest('.pinb')) {
      const o = state[kind].order, i = o.indexOf(String(c.id));
      if (i >= 0) o.splice(i, 1); else { o.push(String(c.id)); set(c, true); }
      draw(); return;
    }
    set(c, !on(c)); draw();
  };
  // drag to reorder the pinned categories
  let dragId = null;
  body.addEventListener('dragstart', (e) => { const r = e.target.closest('.cm-row[draggable]'); if (r) { dragId = r.dataset.id; r.classList.add('drag'); } });
  body.addEventListener('dragend', () => { dragId = null; draw(); });
  body.addEventListener('dragover', (e) => {
    const r = e.target.closest('.cm-row[draggable]'); if (!r || !dragId) return;
    e.preventDefault();
    if (r.dataset.id === dragId) return;
    const o = state[kind].order, from = o.indexOf(dragId), to = o.indexOf(r.dataset.id);
    if (from < 0 || to < 0) return;
    o.splice(from, 1); o.splice(to, 0, dragId);
    const dragged = $(`.cm-row[draggable][data-id="${CSS.escape(dragId)}"]`, body);
    if (dragged) r.parentNode.insertBefore(dragged, from < to ? r.nextSibling : r);
  });
  $('.cm-search input', card).oninput = debounce((e) => { q = e.target.value.trim(); draw(); }, 120);
  const finish = () => { card.classList.remove('cm-card'); closeModal(); };
  $('[data-x]', card).onclick = async () => {
    finish();
    if (intro) { const r = await orbyt.setCats('live', { setup: true }); S.user.catSetup = r.catSetup; }
  };
  $('[data-ok]', card).onclick = async () => {
    for (const [k] of kinds) {
      const r = await orbyt.setCats(k, { hidden: [...state[k].hidden], order: state[k].order, setup: true });
      S.user.hidden = r.hidden; S.user.catOrder = r.catOrder; S.user.catSetup = r.catSetup;
    }
    for (const k of ['live', 'vod', 'series']) if (S.user.hidden[k].includes(String(S[k].cat))) S[k].cat = 'all';
    if (S.user.hidden.live.includes(String(G.cat))) G.cat = 'all';
    applyFilters(); finish(); go(S.view);
    toast('Categories updated.');
  };
  draw();
}

