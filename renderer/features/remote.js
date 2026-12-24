'use strict';
// ---------- phone remote: channel list and commands from the phone ----------
function remoteChannels() {
  const pack = (c) => ({ id: c.id, name: c.name, num: c.num || null, logo: imgOk(c.logo) || '' });
  const groups = [];
  const fav = chansOf(S.user.favorites.live);
  if (fav.length) groups.push({ name: 'Favorites', items: fav.slice(0, 200).map(pack) });
  for (const l of S.user.lists || []) { const ch = listChans(l); if (ch.length) groups.push({ name: l.name, items: ch.slice(0, 300).map(pack) }); }
  const recent = chansOf(S.user.recent);
  if (recent.length) groups.push({ name: 'Recently watched', items: recent.slice(0, 30).map(pack) });
  for (const cat of orderedCats('live').filter((c) => c.real !== false).slice(0, 40)) {
    const items = S.lists.live.filter((c) => c.cat === cat.id);
    if (items.length) groups.push({ name: cat.name, items: items.slice(0, 300).map(pack) });
  }
  return groups;
}
orbyt.on('remote:play', (id) => {
  let c = null, list = null;
  if (id < 0) { c = S.lists.live.find((x) => x.num === -id); } else c = S.byId.live.get(id);
  if (!c) return toast('That channel is not in your list.', true);
  const base = S.byId.live.get(c.id) || c;
  list = S.lists.live.filter((x) => x.cat === base.cat);
  playChannel(list.length ? list : [base], Math.max(0, list.indexOf(base)));
});
orbyt.on('remote:key', (key) => {
  const target = document.activeElement && document.activeElement !== document.body ? document.activeElement : document;
  const ev = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'pad', { value: true });
  target.dispatchEvent(ev);
});

// ---------- phone remote settings ----------
async function drawRemote(box) {
  const info = await orbyt.remoteInfo().catch(() => ({ on: false }));
  box.innerHTML = info.on ? `<div class="remote-qr"><img src="${info.qr}" alt="QR code">
      <div><b>Scan this with your phone's camera</b>
      <p>Your phone opens a remote for Orbyt: zap, volume, pause, type a channel number or pick from your favourites and lists. Phone and PC need to be on the same Wi-Fi.</p>
      <p class="dim">The first time, Windows may ask whether Orbyt may use your network. Choose <b>Allow</b> for private networks.</p>
      <code>${esc(info.url)}</code>
      <div class="row"><button class="btn small ghost" id="r-new">New link</button><span class="dim">Makes the old link stop working.</span></div></div></div>` : '';
  if (info.on) $('#r-new', box).onclick = async () => { await orbyt.remoteNewKey(); drawRemote(box); toast('New link made. Scan the code again on your phone.'); };
}

