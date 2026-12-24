'use strict';
// ---------- multiview ----------
function multiSpec(c) {
  const v = variantOf(c);
  return { id: v.id, name: c.name, logo: c.logo, num: c.num, liveId: c.id, alts: (c.variants || []).filter((o) => o !== v).map((o) => o.id) };
}
function openMulti(chans) { run(orbyt.playMulti(chans.map(multiSpec))); }

