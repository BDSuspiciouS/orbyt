'use strict';
// ---------- playing things, and knowing what plays ----------
async function run(p) { try { return await p; } catch (e) { toast(e.message, true); } }

function playChannel(list, index, opts = {}) {
  const ch = list[index];
  if (!ch) return;
  // Already on this channel (docked in a screen or in the corner): asking to watch it only makes the picture big.
  if (S.playing && S.playing.mode === 'live' && S.playing.key === 'live:' + ch.id) { if (!opts.dock) Stage.expand(); return; }
  S.user.recent = [ch.id, ...S.user.recent.filter((x) => x !== ch.id)].slice(0, 30);
  run(orbyt.playLive({ channels: list.map((c) => {
    const v = variantOf(c);
    const alts = (c.variants || []).filter((o) => o !== v).map((o) => o.id);
    return { id: v.id, rid: c.id, epgId: c.id, name: c.name, num: c.num, logo: c.logo, archive: !!c.archive, quality: v.quality, alts };
  }), index, dock: !!opts.dock && Stage.ready() }));
}
// Tunes a channel where you are: in the stage of this screen when it has one (see core/stage.js), full otherwise.
// Use it for "pick a channel while browsing"; use playChannel for "watch this now".
function tune(list, index) { return playChannel(list, index, { dock: true }); }
// Plays a channel inside the list you would expect it in: its own category.
function playOne(c) {
  const list = S.lists.live.filter((x) => x.cat === c.cat);
  const i = list.findIndex((x) => x.id === c.id);
  if (i >= 0) playChannel(list, i); else playChannel([c], 0);
}
function playCatchupOrAsk(c, p) { if (c.archive) playCatchup(c, p); else toast('This channel does not offer catch-up.'); }
function playCatchup(c, p) {
  if (!p) return;
  if (c.variants) c = { ...c, id: (c.variants.find((v) => v.archive) || c).id };
  run(orbyt.playCatchup({ channel: { id: c.id, name: c.name, logo: c.logo }, prog: { title: p.title, start: p.start, end: p.end } }));
}
function playMovie(m, fromStart) {
  run(orbyt.playVod({ id: m.id, name: m.name, ext: m.ext, poster: m.poster, year: m.year, fromStart }));
}
function flatEpisodes(info) { return info.seasons.flatMap((s) => s.episodes); }
function playEpisode(info, ep, fromStart) {
  const eps = flatEpisodes(info);
  run(orbyt.playSeries({ series: { id: info.id, name: info.name, poster: info.poster }, episodes: eps, index: Math.max(0, eps.findIndex((e) => e.id === ep.id)), fromStart }));
}

const isFav = (kind, id) => S.user.favorites[kind].includes(id);
async function toggleFav(kind, id) {
  S.user.favorites[kind] = await orbyt.toggleFav(kind, id);
  // channels are "favorites" everywhere, films and series are on "My list": the message uses the same word as the button
  toast(kind === 'live' ? (isFav(kind, id) ? 'Added to your favorites' : 'Removed from your favorites') : isFav(kind, id) ? 'Added to My list' : 'Removed from My list');
  return isFav(kind, id);
}

// The picture can also leave the app: a small window of its own that stays above other programs.
addCommand({ id: 'float', title: 'Float the picture above other programs', hint: 'Keeps playing in a small window on top of everything',
  keywords: 'pip picture in picture pop out mini window always on top float', when: () => !!S.playing && S.playing.mode !== 'multi',
  run: () => orbyt.x('stage.float').catch(() => {}) });

// What the player is doing. Screens that care listen with onPlayer(fn); the listener leaves with the screen.
const playerFns = new Set();
function onPlayer(fn) { playerFns.add(fn); onLeave(() => playerFns.delete(fn)); }
orbyt.on('player:state', (s) => {
  const before = S.playing;
  S.playing = s.playing ? s : null;
  const np = $('#now-playing');
  if (!s.playing) np.classList.add('hidden');
  else {
    np.classList.remove('hidden');
    np.innerHTML = `<span class="dot"></span><b translate="no">${esc(s.title)}</b><button id="np-stop">Stop</button>`;
    $('#np-stop').onclick = () => orbyt.stop();
  }
  $$('.ch.playing').forEach((el) => el.classList.remove('playing'));
  if (s.playing && s.mode === 'live') $$(`.ch[data-id="${CSS.escape(s.key.split(':')[1])}"]`).forEach((el) => el.classList.add('playing'));
  for (const fn of [...playerFns]) { try { fn(S.playing, before); } catch {} }
});
orbyt.on('progress', ({ key, entry }) => { if (S.user) S.user.progress[key] = entry; });
