'use strict';
// ---------- FAVORITES ----------
function Favorites() {
  const root = h('<div class="view scroll"><div class="page-head"><h2>Favorites</h2></div></div>');
  const favCh = chansOf(S.user.favorites.live);
  const favV = S.user.favorites.vod.map((id) => S.byId.vod.get(id)).filter(Boolean);
  const favS = S.user.favorites.series.map((id) => S.byId.series.get(id)).filter(Boolean);
  if (!favCh.length && !favV.length && !favS.length) {
    root.appendChild(h('<div class="empty big"><b>No favorites yet</b>Click the heart on a channel, movie or series.</div>'));
    return root;
  }
  if (favCh.length) {
    root.appendChild(h('<div class="row-head"><h3>Channels</h3></div>'));
    const row = h('<div class="hrow" style="flex-wrap:wrap"></div>');
    favCh.forEach((c) => { const el = h(`<div class="chan-tile"><div class="ch-logo">${logoHtml(c.logo, c.name)}</div><b>${esc(c.name)}</b></div>`); el.onclick = () => playChannel(favCh, favCh.indexOf(c)); row.appendChild(el); });
    root.appendChild(row);
  }
  for (const [kind, arr, title] of [['vod', favV, 'Movies'], ['series', favS, 'Series']]) {
    if (!arr.length) continue;
    root.appendChild(h(`<div class="row-head"><h3>${title}</h3></div>`));
    const g = h('<div class="grid" style="padding:4px 28px 10px"></div>');
    arr.forEach((it) => g.appendChild(posterCard(kind, it)));
    root.appendChild(g);
  }
  return root;
}

