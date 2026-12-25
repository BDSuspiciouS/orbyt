'use strict';
// ---------- refresh lists in the background ----------
let lastInput = Date.now();
for (const ev of ['keydown', 'mousedown', 'wheel']) document.addEventListener(ev, () => { lastInput = Date.now(); }, true);
async function quietRefresh() {
  if (S.refreshing || $('#shell').classList.contains('hidden')) return; // lists are being loaded anyway, or nobody is signed in
  S.refreshing = true;
  const who = S.user;
  try {
    const kinds = ['live', 'vod', 'series'].filter((k) => k === 'live' || S.raw[k].length);
    const got = await Promise.all(kinds.map((k) => Promise.all([orbyt.categories(k, true), orbyt.list(k, true)])));
    if (S.user !== who) return; // another account was opened meanwhile
    const had = {};
    let took = 0;
    kinds.forEach((k, i) => {
      const [cats, list] = got[i], old = S.raw[k];
      // A provider with trouble sometimes answers with nothing, or a fraction. Then what you have is better.
      if (!Array.isArray(list) || !Array.isArray(cats) || (old.length && (!cats.length || list.length < old.length * .2))) return;
      had[k] = old.length ? new Set(old.map((x) => x.id)) : null;
      S.cats[k] = cats; S.raw[k] = list; took++;
    });
    S.loadedAt = Date.now();
    if (!took) return;
    S.raw.live.sort((a, b) => (a.num || 1e9) - (b.num || 1e9));
    prepare(); applyFilters();
    // Draw the screen again only when nobody is in the middle of something: a dialog, a film page, a docked picture.
    const busy = modalOpen() || !$('#search').classList.contains('hidden') || (ctxMenu && ctxMenu.isConnected) || pageOpen() || Stage.docked;
    if (!busy && S.view !== 'settings') go(S.view);
    tellNew(had);
  } catch {} finally { S.refreshing = false; }
}
// What came in, in one line. Only things you may see count.
function tellNew(had) {
  const n = {};
  for (const k of ['live', 'vod', 'series']) n[k] = had[k] ? S.lists[k].filter((x) => !had[k].has(x.id)).length : 0;
  const word = { live: ['channel', 'channels'], vod: ['movie', 'movies'], series: ['series', 'series'] };
  const parts = ['vod', 'series', 'live'].filter((k) => n[k]).map((k) => `<b>${n[k].toLocaleString(ORBYT_LOCALE)} new ${word[k][n[k] === 1 ? 0 : 1]}</b>`);
  if (!parts.length) return;
  const first = ['vod', 'series', 'live'].find((k) => n[k]);
  showBanner({ id: 'new', icon: I.sparkle, tone: 'ok', html: `<span>Your provider added</span> ${parts.join('<span>, </span>')}`,
    actions: [{ label: 'Take a look', run: () => { S[first].cat = 'all'; if (first !== 'live') S[first].sort = 'added'; go(first); } }] });
}
setInterval(() => {
  const hrs = +S.settings.autoRefresh || 0;
  if (!hrs || !S.user || !S.loadedAt) return;
  if (Date.now() - S.loadedAt > hrs * 3600e3 && Date.now() - lastInput > 3 * 60e3) quietRefresh();
}, 5 * 60e3);
