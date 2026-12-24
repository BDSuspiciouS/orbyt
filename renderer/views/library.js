'use strict';
// ---------- MOVIES / SERIES ----------
function libItems(kind) {
  const st = S[kind];
  let arr = st.cat === 'all' ? S.lists[kind].slice() : st.cat === 'fav'
    ? S.user.favorites[kind].map((id) => S.byId[kind].get(id)).filter(Boolean)
    : S.lists[kind].filter((x) => x.cat === st.cat);
  if (st.q) { const q = norm(st.q); arr = arr.filter((x) => keyOf(x).includes(q)); }
  const sorts = {
    added: (a, b) => b.added - a.added,
    name: (a, b) => a.name.localeCompare(b.name, ORBYT_LOCALE),
    rating: (a, b) => b.rating - a.rating,
    year: (a, b) => (+b.year || 0) - (+a.year || 0),
  };
  if (st.cat !== 'fav' || st.sort !== 'added') arr.sort(sorts[st.sort]);
  return arr;
}

function Library(kind) {
  const st = S[kind];
  const title = kind === 'vod' ? 'Movies' : 'Series';
  const root = h('<div class="view panes"></div>');
  root.appendChild(catPane(kind, title, st, () => render(), [{ id: 'fav', name: 'Favorites', n: S.user.favorites[kind].length, icon: I.heart }]));
  const mid = h(`<section class="mid">
    <div class="mid-head"><h3></h3>
      <select class="input"><option value="added">Recently added</option><option value="name">A–Z</option><option value="rating">Rating</option><option value="year">Year</option></select>
      <div class="search-field">${I.search}<input placeholder="Search ${title.toLowerCase()}…" spellcheck="false"></div></div>
    <div class="scroll" style="flex:1"><div class="grid"></div></div></section>`);
  root.appendChild(mid);
  const sel = $('select', mid); sel.value = st.sort;
  sel.onchange = () => { st.sort = sel.value; render(); };
  const input = $('input', mid); input.value = st.q;
  input.oninput = debounce(() => { st.q = input.value.trim(); render(); }, 140);
  const scroller = $('.scroll', mid), grid = $('.grid', mid);
  function render() {
    const items = libItems(kind);
    const name = st.cat === 'all' ? `All ${title.toLowerCase()}` : st.cat === 'fav' ? 'Favorites' : (S.cats[kind].find((c) => c.id === st.cat) || {}).name;
    $('h3', mid).innerHTML = `${esc(name)}<span class="count">${items.length.toLocaleString(ORBYT_LOCALE)}</span>`;
    scroller.scrollTop = 0;
    if (!items.length) { grid.innerHTML = `<div class="empty big" style="grid-column:1/-1"><b>Nothing found</b>${st.cat === 'fav' ? 'Add titles with the heart.' : 'Try a different search term or category.'}</div>`; return; }
    chunked(grid, items, (it) => posterCard(kind, it), { root: scroller, size: 72 });
  }
  render();
  return root;
}

