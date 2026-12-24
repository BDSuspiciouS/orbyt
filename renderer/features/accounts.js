'use strict';
// ---------- accounts ----------
const SRC_LABEL = { xtream: 'Xtream', m3u: 'M3U', stalker: 'Portal' };
async function openAccounts() {
  const list = await orbyt.accounts().catch(() => []);
  const card = openModal(`<button class="m-close">${I.x}</button><div class="acc-modal"><h2>Accounts</h2><p class="sub">Switch between providers and playlists. Favourites and progress are kept per account.</p>
    <div class="acc-list">${list.map((a) => `<div class="acc-item ${a.active ? 'on' : ''}" data-id="${esc(a.id)}">
      <span class="src-badge ${a.type}">${SRC_LABEL[a.type] || a.type}</span><b>${esc(a.name)}</b>${a.active ? '<span class="cur">In use</span>' : ''}
      <div class="grow"></div>
      ${a.active ? '' : '<button class="btn small primary" data-a="use">Switch</button>'}
      <button class="btn small ghost" data-a="ren">Rename</button><button class="btn small ghost danger" data-a="del">Remove</button></div>`).join('')}</div>
    <button class="btn primary" data-a="add">+ Add account</button></div>`);
  $('.m-close', card).onclick = closeModal;
  card.onclick = async (e) => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const it = b.closest('.acc-item'), id = it && it.dataset.id;
    if (b.dataset.a === 'add') { closeModal(); showLogin('', true); return; }
    if (b.dataset.a === 'use') { closeModal(); await switchTo(id); return; }
    if (b.dataset.a === 'ren') {
      const nameEl = $('b', it); const cur = nameEl.textContent;
      nameEl.outerHTML = `<input class="input small ren" value="${esc(cur)}">`;
      const inp = $('.ren', it); inp.focus(); inp.select();
      const save = async () => { await orbyt.renameAccount(id, inp.value); openAccounts(); if (it.classList.contains('on')) S.account.name = inp.value; };
      inp.onkeydown = (ev) => { if (ev.key === 'Enter') save(); if (ev.key === 'Escape') openAccounts(); };
      inp.onblur = save;
      return;
    }
    if (b.dataset.a === 'del') {
      if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Click again to remove'; return; }
      const wasActive = it.classList.contains('on');
      const left = await orbyt.removeAccount(id);
      if (wasActive) { closeModal(); if (left.length) await switchTo(left[0].id); else { S.user = null; showLogin(); } }
      else openAccounts();
    }
  };
}
async function switchTo(id) {
  show('loading'); $('#loading-text').textContent = 'Switching account…';
  try { const r = await orbyt.switchAccount(id); useAccount(r); S.view = 'home'; if (r.offline) toast('Server unreachable right now: using saved lists.', true); await loadAll(); }
  catch (e) { toast(e.message, true); show('shell'); }
}

async function loadAll(force) {
  show('loading');
  const txt = $('#loading-text');
  const kinds = ['live', 'vod', 'series'];
  const names = { live: 'channels', vod: 'movies', series: 'series' };
  const done = new Set();
  const update = () => { txt.textContent = `Loading: ${kinds.filter((k) => !done.has(k)).map((k) => names[k]).join(', ') || 'done'}…`; };
  update();
  await Promise.all(kinds.map(async (k) => {
    try {
      if (k !== 'live' && S.caps[k] === false) { S.cats[k] = []; S.raw[k] = []; done.add(k); update(); return; }
      const [cats, list] = await Promise.all([orbyt.categories(k, force), orbyt.list(k, force)]);
      S.cats[k] = cats; S.raw[k] = list;
    } catch (e) {
      S.cats[k] = []; S.raw[k] = [];
      toast(`Failed to load ${names[k]}: ${e.message}`, true);
    }
    done.add(k); update();
  }));
  S.raw.live.sort((a, b) => (a.num || 1e9) - (b.num || 1e9));
  const [user, par, caps, st, rem] = await Promise.all([orbyt.user(), orbyt.parental().catch(() => S.par), orbyt.caps().catch(() => null),
    orbyt.getSettings().catch(() => null), orbyt.reminders().catch(() => []), loadRecs()]);
  S.user = user; S.par = par; if (caps) S.caps = caps; if (st) S.settings = st.settings || st; S.reminders = rem || [];
  if ((S.settings.lang || 'en') !== (window.ORBYT_LANG || 'en')) { localStorage.setItem('orbyt-lang', S.settings.lang || 'en'); location.reload(); return; }
  for (const k of ['hidden', 'locked', 'catOrder']) S.user[k] = { live: [], vod: [], series: [], ...(S.user[k] || {}) };
  prepare();
  applyFilters();
  // Playlists without movies or series simply don't show those sections.
  applyLook(); drawRail(); drawTop(); showChrome(true);
  if ((S.view === 'vod' || S.view === 'series') && !S.raw[S.view].length) S.view = 'home';
  show('shell');
  go(S.view || 'home');
  S.loadedAt = Date.now();
  checkExpiry();
  // Optionally pick up where you left off: the last channel starts as soon as Orbyt opens.
  if (!S.startedOnce) {
    S.startedOnce = true;
    const c = S.settings.startLast && S.user.recent.length ? S.byId.live.get(S.user.recent[0]) : null;
    if (c) { const list = S.lists.live.filter((x) => x.cat === c.cat); setTimeout(() => playChannel(list, Math.max(0, list.indexOf(c))), 300); }
  }
  // First time with a big list from many countries: let people pick what they want to see.
  const countries = new Set(S.cats.live.map((c) => c.cc).filter(Boolean));
  if (!S.user.catSetup && (countries.size >= 3 || S.cats.live.length > 60)) setTimeout(() => openCatManager('live', true), 400);
}

