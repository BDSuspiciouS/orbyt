'use strict';
// ---------- phone remote: channel list and commands from the phone ----------
// The page a phone opens (remote.html) gets groups of channels to browse, and as the last group everything you may
// see in a compact form ([id, name, number]) so that its search finds every channel, not only the first few hundred.
function remoteChannels() {
  if (!S.user || !S.lists.live) return [];
  const pack = (c) => ({ id: c.id, name: c.name, num: c.num || null, logo: imgOk(c.logo) || '' });
  const groups = [];
  const fav = chansOf(S.user.favorites.live);
  if (fav.length) groups.push({ name: 'My list', own: true, items: fav.slice(0, 200).map(pack) });
  for (const l of S.user.lists || []) { const ch = listChans(l); if (ch.length) groups.push({ name: l.name, items: ch.slice(0, 300).map(pack) }); }
  const recent = chansOf(S.user.recent);
  if (recent.length) groups.push({ name: 'Recently watched', own: true, items: recent.slice(0, 30).map(pack) });
  const by = new Map();
  for (const c of S.lists.live) { const k = String(c.cat); if (!by.has(k)) by.set(k, []); by.get(k).push(c); }
  for (const cat of orderedCats('live').filter((c) => c.real !== false && by.has(String(c.id))).slice(0, 40)) {
    const items = by.get(String(cat.id));
    groups.push({ name: cat.name, cc: cat.cc || '', total: items.length, items: items.slice(0, 300).map(pack) });
  }
  if (S.lists.live.length) groups.push({ all: true, name: '', items: S.lists.live.slice(0, 40000).map((c) => [c.id, c.name, c.num || 0]) });
  return groups;
}
orbyt.on('remote:play', (id) => {
  const c = id < 0 ? S.lists.live.find((x) => x.num === -id) : S.byId.live.get(id);
  if (!c) return toast('That channel is not in your list.', true);
  playOne(c);
});
orbyt.on('remote:key', (key) => {
  padNav = true;
  const target = document.activeElement && document.activeElement !== document.body ? document.activeElement : document;
  const ev = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'pad', { value: true });
  target.dispatchEvent(ev);
});

// ---------- the QR code: in Settings, and as a dialog from the command bar ----------
function remoteHtml(info) {
  return `<div class="rq"><div class="rq-code"><img src="${esc(info.qr)}" alt="QR code"></div>
    <div class="rq-t"><ol><li><b>Same Wi-Fi</b><span>Your phone and this PC are on the same network.</span></li><li><b>Scan the code</b><span>With the camera of your phone. The remote opens in its browser.</span></li><li><b>Keep it at hand</b><span>Add the page to your home screen and it opens like an app.</span></li></ol>
      <div class="rq-link"><code translate="no" title="${esc(info.url)}">${esc(info.url)}</code><button class="btn small" data-new>New link</button></div>
      <p class="dlg-fine">Phone lost, or shared the link by accident? A new link stops the old one. If Windows asks whether Orbyt may use your network, choose Allow.</p></div></div>`;
}
async function drawRemote(box) {
  const info = await orbyt.remoteInfo().catch(() => ({ on: false }));
  if (!box) return;
  box.innerHTML = info.on ? remoteHtml(info) : '';
  if (info.on) $('[data-new]', box).onclick = async () => {
    try { await orbyt.remoteNewKey(); } catch (e) { return toast(e.message, true); }
    await drawRemote(box);
    toast('New link made. Scan the code again on your phone.');
    const b = $('[data-new]', box); if (b) b.focus({ preventScroll: true });
  };
}
async function openRemote() {
  const card = dlgOpen({ icon: DLG_I.phone, title: 'Your phone as the remote', sub: 'Change channels, set the volume and pick from your lists. It stays on your own Wi-Fi.', cls: 'rq-dlg', body: '<div class="rq-box"><div class="rq"><div class="rq-code skel"></div><div class="rq-t"><div class="skel" style="height:150px"></div></div></div></div>', foot: '<button class="btn ghost hidden" data-off>Turn off</button><span class="grow"></span><button class="btn primary" data-x>Done</button>' });
  const box = $('.rq-box', card), off = $('[data-off]', card);
  $('[data-x]', card).onclick = closeModal;
  const turn = async (v) => {
    try { await orbyt.setRemote(v); } catch (e) { toast(e.message, true); if (v) await orbyt.setRemote(false).catch(() => {}); v = false; } // it could not start: leave it off
    S.settings.remote = v;
    const t = $('#s-remote'), sb = $('#s-remote-box'); if (t) t.classList.toggle('on', v); if (sb) drawRemote(sb); // Settings may be open underneath
    if (card.isConnected) draw();
  };
  const draw = async () => {
    const info = await orbyt.remoteInfo().catch(() => ({ on: false }));
    if (!card.isConnected) return;
    off.classList.toggle('hidden', !info.on);
    $('.dlg-foot', card).classList.toggle('hidden', !info.on);
    if (info.on) return drawRemote(box);
    box.innerHTML = `<div class="dlg-empty"><span class="dlg-ic big">${DLG_I.phone}</span><b>The phone remote is off</b><p>Turn it on and a code appears here to scan with your phone. Only phones that scanned it can control Orbyt.</p><button class="btn primary" data-on>Turn on</button></div>`;
    $('[data-on]', box).onclick = () => turn(true);
    $('[data-on]', box).focus({ preventScroll: true });
  };
  off.onclick = () => turn(false);
  draw();
}
addCommand({ id: 'remote', title: 'Use your phone as the remote', hint: 'Shows a code to scan', icon: DLG_I.phone, keywords: 'phone remote control qr code mobile telefoon afstandsbediening', run: () => openRemote() });
