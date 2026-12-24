'use strict';
// ---------- refresh lists in the background ----------
let lastInput = Date.now();
for (const ev of ['keydown', 'mousedown', 'wheel']) document.addEventListener(ev, () => { lastInput = Date.now(); }, true);
async function quietRefresh() {
  if (S.refreshing) return;
  S.refreshing = true;
  try {
    const kinds = ['live', 'vod', 'series'].filter((k) => k === 'live' || S.raw[k].length);
    const got = await Promise.all(kinds.map((k) => Promise.all([orbyt.categories(k, true), orbyt.list(k, true)])));
    kinds.forEach((k, i) => { S.cats[k] = got[i][0]; S.raw[k] = got[i][1]; });
    S.raw.live.sort((a, b) => (a.num || 1e9) - (b.num || 1e9));
    prepare(); applyFilters();
    S.loadedAt = Date.now();
    const busy = !$('#modal').classList.contains('hidden') || !$('#search').classList.contains('hidden') || (ctxMenu && ctxMenu.isConnected);
    if (!busy && S.view !== 'settings') go(S.view);
  } catch {} finally { S.refreshing = false; }
}
setInterval(() => {
  const hrs = +S.settings.autoRefresh || 0;
  if (!hrs || !S.user || !S.loadedAt) return;
  if (Date.now() - S.loadedAt > hrs * 3600e3 && Date.now() - lastInput > 3 * 60e3) quietRefresh();
}, 5 * 60e3);

