'use strict';
// ---------- the category pane: the column on the left of Live TV, Movies and Series ----------
// catPane(kind, title, state, onPick, extra) returns the pane. state.cat holds the chosen category id;
// onPick runs after the user picks another one. extra adds entries above the provider's categories:
// { id, name, n, icon, cls, action, ctx }. Movies and Series use the same pane, so keep this signature.
function catPane(kind, title, state, onPick, extra = []) {
  const cats = orderedCats(kind);
  const counts = S.catCount[kind];
  const pane = h(`<aside class="cats"><div class="cats-head"><div class="cats-title"><h2>${title}</h2><button class="cm-open" title="Choose which categories you see">${I.sliders}<span>Edit</span></button></div><input placeholder="Search categories…" spellcheck="false"></div><div class="cat-list scroll"></div></aside>`);
  const list = $('.cat-list', pane);
  $('.cm-open', pane).onclick = () => openCatManager(kind);
  const render = (q) => {
    list.innerHTML = '';
    const items = [
      { id: 'all', name: 'All', n: S.lists[kind].length, icon: I.grid },
      ...extra,
      { sep: true },
      ...cats.filter((c) => (counts[c.id] || S.lockedCount[kind][c.id]) && (!q || norm(c.name).includes(q)))
        .map((c) => ({ id: c.id, name: c.name, cc: c.cc, n: counts[c.id] || S.lockedCount[kind][c.id], real: true, locked: !counts[c.id] })),
    ];
    for (const c of items) {
      if (c.sep) { if (!q) list.appendChild(h('<div class="cat-sep"></div>')); continue; }
      if (q && !c.n && c.id !== state.cat) continue;
      if (q && c.action) continue;
      const b = h(`<button class="cat ${state.cat === c.id ? 'active' : ''} ${c.locked ? 'locked' : ''} ${c.cls || ''}">${c.locked ? I.lock : c.icon || ''}${c.cc ? `<span class="cc">${esc(c.cc)}</span>` : ''}<span class="t"${c.real ? ' translate="no"' : ''}>${esc(c.name)}</span><span class="n">${c.n ?? ''}</span></button>`);
      b.onclick = async () => {
        if (c.action) return c.action();
        if (c.locked) { if (!(await unlock())) return; state.cat = c.id; go(S.view); return; }
        state.cat = c.id; $$('.cat', list).forEach((x) => x.classList.remove('active')); b.classList.add('active'); onPick();
      };
      if (c.real) b.oncontextmenu = (e) => catMenu(e, kind, c);
      else if (c.ctx) b.oncontextmenu = c.ctx;
      list.appendChild(b);
    }
  };
  $('input', pane).oninput = debounce((e) => render(norm(e.target.value.trim())), 100);
  render('');
  return pane;
}
