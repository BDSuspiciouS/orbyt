'use strict';
// ---------- refresh lists in the background ----------
let lastInput = Date.now();
for (const ev of ['keydown', 'mousedown', 'wheel']) document.addEventListener(ev, () => { lastInput = Date.now(); }, true);
// Fresh lists that came in while somebody was in the middle of something. They go in at the next change of screen,
// so nothing is redrawn under anybody's hands and no screen is left showing one list while Orbyt holds another.
let waitingLists = null;
const givenName = (x) => (x._raw != null ? x._raw : x.name); // prepare() tidies names and keeps what the provider sent
function sameItems(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i], y = b[i];
    if (x.id !== y.id || givenName(x) !== givenName(y) || x.cat !== y.cat || x.num !== y.num || (x.logo || x.poster || '') !== (y.logo || y.poster || '')
      || (!x.variants && !!x.archive !== !!y.archive) || (x.added || 0) !== (y.added || 0) || (x.rating || 0) !== (y.rating || 0)) return false; // a channel with more than one quality carries the catch-up of all of them (mergeDupes)
  }
  return true;
}
const sameCats = (a, b) => a.length === b.length && a.every((c, i) => c.id === b[i].id && givenName(c) === givenName(b[i]));
function takeLists(next) {
  const had = {};
  for (const k of Object.keys(next)) {
    had[k] = S.raw[k].length ? new Set(S.raw[k].map((x) => x.id)) : null;
    S.cats[k] = next[k].cats; S.raw[k] = next[k].list;
  }
  prepare(); applyFilters();
  return had;
}
beforeView(() => {
  const w = waitingLists; waitingLists = null;
  if (!w || w.who !== S.user) return;
  const had = takeLists(w.next);
  setTimeout(() => { if (w.who === S.user) tellNew(had); }, 600);
});
// start: Orbyt has just opened with lists saved on an earlier day, and somebody may already be finding their way.
async function quietRefresh(start) {
  if (S.refreshing || $('#shell').classList.contains('hidden')) return; // lists are being loaded anyway, or nobody is signed in
  S.refreshing = true;
  const who = S.user, run = loadRun, shown = S.shownAt || 0, from = S.loadedAt;
  try {
    const kinds = ['live', 'vod', 'series'].filter((k) => k === 'live' || (S.raw[k] || []).length);
    let got;
    try { got = await Promise.all(kinds.map((k) => Promise.all([orbyt.categories(k, true), orbyt.list(k, true)]))); }
    catch {
      if (S.user !== who || run !== loadRun) return;
      S.refreshFailed = Date.now();
      if (start) {
        // A playlist is its own sign-in: when it cannot be fetched, that is the first sign that there is no connection.
        if ((S.account || {}).type === 'm3u' && !S.offline) { S.offline = 'away'; drawOffline(); }
        toast('Your provider cannot be reached right now. You see the lists saved on ' + shortDay(from) + '.');
      }
      return;
    }
    if (S.user !== who || run !== loadRun) return; // another account was opened meanwhile, or the lists are being loaded again
    const next = {};
    kinds.forEach((k, i) => {
      const [cats, list] = got[i], old = S.raw[k];
      // A provider with trouble sometimes answers with nothing, or a fraction. Then what you have is better.
      if (!Array.isArray(list) || !Array.isArray(cats) || (old.length && (!cats.length || list.length < old.length * .2))) return;
      if (k === 'live') list.sort((a, b) => (a.num || 1e9) - (b.num || 1e9));
      if (sameItems(old, list) && sameCats(S.cats[k], cats)) return; // nothing changed: nothing to draw again
      next[k] = { cats, list };
    });
    S.loadedAt = Date.now(); S.refreshFailed = 0;
    if (!Object.keys(next).length) return;
    // Lists go in at once only when nobody is in the middle of something: a dialog, a film page, a docked picture,
    // or a first look around right after Orbyt opened.
    const busy = modalOpen() || !$('#search').classList.contains('hidden') || (ctxMenu && ctxMenu.isConnected) || pageOpen() || Stage.docked
      || S.view === 'settings' || (start && lastInput > shown);
    if (busy) { waitingLists = { who, next: { ...(waitingLists && waitingLists.who === who ? waitingLists.next : {}), ...next } }; return; }
    waitingLists = null;
    const had = takeLists(next);
    go(S.view);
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
  if (S.offline || Date.now() - (S.refreshFailed || 0) < 30 * 60e3) return; // no connection, or it just failed: not again every five minutes
  if (Date.now() - S.loadedAt > hrs * 3600e3 && Date.now() - lastInput > 3 * 60e3) quietRefresh();
}, 5 * 60e3);
