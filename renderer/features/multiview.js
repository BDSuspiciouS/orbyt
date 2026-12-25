'use strict';
// ---------- multiview ----------
function multiSpec(c) {
  const v = variantOf(c);
  return { id: v.id, name: c.name, logo: c.logo, num: c.num, liveId: c.id, alts: (c.variants || []).filter((o) => o !== v).map((o) => o.id) };
}
// `of` (how many come) and `vol` (how loud the player is) are for the multiview page itself: it lays two out side by side.
function openMulti(chans) { run(orbyt.playMulti(chans.slice(0, 4).map((c) => ({ ...multiSpec(c), of: Math.min(4, chans.length), vol: +S.settings.volume >= 0 ? +S.settings.volume : 100 })))); }

