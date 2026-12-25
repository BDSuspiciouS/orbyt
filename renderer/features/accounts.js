'use strict';
// ---------- your accounts ----------
const ACC_ICON = {
  edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19.5 8.5a2.1 2.1 0 0 0-3-3L5 17zM14 8l3 3"/></svg>',
  cloudOff: '<svg viewBox="0 0 24 24"><path d="M4 4l16 16M8.5 8.2A5.5 5.5 0 0 0 7 19h10M19.8 17.6A4 4 0 0 0 17.5 11 6 6 0 0 0 12 6.5"/></svg>',
};
const ACC_KIND = { xtream: 'Xtream account', m3u: 'Playlist', stalker: 'Portal' };
const shortDay = (t) => new Date(t).toLocaleDateString(ORBYT_LOCALE, { day: 'numeric', month: 'long', year: 'numeric' });

async function openAccounts() {
  const [list, more] = await Promise.all([orbyt.accounts().catch(() => []), orbyt.x('login.accounts').catch(() => [])]);
  const info = new Map(more.map((m) => [m.id, m]));
  const ends = (m, a) => {
    if (!m.expires) return '';
    const days = Math.ceil((m.expires - Date.now()) / 864e5);
    return days <= 0 ? `<span class="bad-text">${`Ended on ${shortDay(m.expires)}`}</span>` : `<span class="${days < 14 ? 'warn-text' : ''}">${`Until ${shortDay(m.expires)}`}</span>`;
  };
  const card = openModal(`<button class="m-close" title="Close">${I.x}</button><div class="ac">
    <h2>Your accounts</h2><p class="sub">Each account keeps its own favourites and remembers where you were.</p>
    <div class="ac-list">${list.map((a) => {
      const m = info.get(a.id) || { at: '' };
      return `<div class="ac-row ${a.active ? 'on' : ''}" data-id="${esc(a.id)}">
        <button class="ac-main" data-a="use" ${a.active ? 'aria-current="true"' : ''}>
          <span class="ac-i" translate="no">${initials(a.name).slice(0, 1) || 'O'}</span>
          <span class="ac-t"><b translate="no" title="${esc(a.name)}">${esc(a.name)}</b>
            <span class="ac-m"><span>${ACC_KIND[a.type] || ''}</span>${m.at ? `<span class="at" translate="no" title="${esc(m.at)}">${esc(m.at)}</span>` : ''}${ends(m, a)}</span></span>
          <span class="ac-s">${a.active ? (S.offline ? 'Saved lists' : 'In use') : 'Switch'}</span></button>
        <button class="ac-b" data-a="ren" title="Rename">${ACC_ICON.edit}</button><button class="ac-b del" data-a="del" title="Remove">${I.trash}</button></div>`;
    }).join('')}
    <button class="ac-add" data-a="add"><span class="ac-i">${I.plus}</span><span>Add an account</span></button></div></div>`, { size: 'ac-card' });
  const now = $('.ac-row.on .ac-main', card);
  if (now) now.focus({ preventScroll: true }); // the account in use, not the first one
  for (const a of list) $(`.ac-row[data-id="${CSS.escape(a.id)}"]`, card).style.setProperty('--c', css3(nameTint(a.name)));
  $('.m-close', card).onclick = closeModal;
  card.onclick = async (e) => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const row = b.closest('.ac-row'), a = row && list.find((x) => x.id === row.dataset.id);
    if (b.dataset.a === 'add') { closeModal(); showLogin('', true); return; }
    if (b.dataset.a === 'use') { closeModal(); if (!a.active) await switchTo(a.id, a.name); return; }
    if (b.dataset.a === 'ren') return renameRow(row, a);
    if (b.dataset.a === 'del') await removeAccount(a, list);
  };
  return card;
}
// The name becomes a field in the same place. Enter or leaving it saves, Esc keeps the old name.
function renameRow(row, a) {
  const main = $('.ac-main', row);
  const f = h(`<div class="ac-main edit">${$('.ac-i', main).outerHTML}<input class="input" maxlength="60" spellcheck="false" aria-label="Name for this account"><button class="btn small">Save</button></div>`);
  const inp = $('input', f); inp.value = a.name;
  main.replaceWith(f); row.classList.add('editing'); inp.focus(); inp.select();
  let over = false;
  const done = async (save) => {
    if (over) return; over = true;
    const name = inp.value.trim();
    if (save && name !== a.name) {
      try { const l = await orbyt.renameAccount(a.id, name); if (a.active) { S.account.name = (l.find((x) => x.id === a.id) || {}).name || name; drawTop(); } } catch (e) { toast(e.message, true); }
    }
    if (!f.isConnected) return; // the dialog was closed meanwhile
    const card = await openAccounts(), again = $(`.ac-row[data-id="${CSS.escape(a.id)}"] [data-a=ren]`, card);
    if (again) again.focus();
  };
  inp.onkeydown = (e) => {
    if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); done(true); }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); }
  };
  $('button', f).onclick = () => done(true);
  f.addEventListener('focusout', (e) => { if (!f.contains(e.relatedTarget)) done(true); });
}
async function removeAccount(a, list) {
  const next = list.find((x) => x.id !== a.id);
  const text = 'Your favourites and progress stay on this PC. Add the account again and they are back.' + (!a.active ? '' : next ? ' Orbyt continues with your other account.' : ' You return to the sign-in screen.');
  if (!(await askConfirm(`Remove ${a.name}?`, text, { ok: 'Remove', danger: true }))) return void openAccounts();
  let left;
  try { left = await orbyt.removeAccount(a.id); } catch (e) { toast(e.message, true); return; }
  if (!a.active) { await openAccounts(); toast('Account removed.'); return; }
  S.raw = {}; // its lists are gone: nothing to fall back on
  if (left.length) await switchTo(left[0].id, left[0].name); else { S.user = null; S.account = null; S.view = 'home'; showLogin(); }
}
let switching = false;
async function switchTo(id, name) {
  if (switching) return;
  switching = true;
  Loading.open(name ? `Switching to ${name}…` : 'Switching account…'); Loading.keep = true;
  try { const r = await orbyt.switchAccount(id); useAccount(r); S.view = 'home'; switching = false; await loadAll(); }
  catch (e) { toast(e.message, true); if (S.raw.live) show('shell'); else showLogin(e.message); }
  finally { switching = false; }
}

// ---------- loading ----------
const countOf = (n) => n.toLocaleString(ORBYT_LOCALE);
const Loading = {
  slow: 0, keep: false,
  open(text) {
    clearTimeout(Loading.slow);
    delete Sky.el.dataset.end; Sky.reset(); if ($('#loading').classList.contains('hidden')) Sky.home();
    $('#loading-act').replaceChildren(); $('#loading-sub').textContent = ''; $('#loading-text').textContent = text || 'Getting your channels…';
    show('loading'); Sky.run();
    // a big list can take a while the first time: say so before anybody wonders
    Loading.slow = setTimeout(() => { $('#loading-sub').textContent = 'A big list can take a minute the first time. After that it goes fast.'; }, 6000);
  },
  // Ends in a question or a problem instead of in the app. Resolves with the button that was pressed.
  ask(text, sub, buttons, end) {
    clearTimeout(Loading.slow);
    Sky.el.dataset.end = end;
    $('#loading-text').textContent = text; $('#loading-sub').textContent = sub;
    return new Promise((resolve) => {
      const box = $('#loading-act'); box.replaceChildren();
      for (const [id, label, primary] of buttons) {
        const b = h(`<button class="btn big ${primary ? 'primary' : 'ghost'}">${esc(label)}</button>`);
        b.onclick = () => resolve(id);
        box.append(b);
      }
      box.firstElementChild.focus();
    });
  },
};
const calmMotion = () => pref('look.lite', false) || matchMedia('(prefers-reduced-motion: reduce)').matches;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const LISTS_OLD = 6 * 3600e3; // saved lists older than this are fetched again, behind what you are looking at

let loadRun = 0;
async function loadAll(force) {
  const turn = ++loadRun, t0 = Date.now(), fresh = !!S.fresh, kept = force ? { raw: S.raw, cats: S.cats } : null;
  S.fresh = false;
  Loading.open(Loading.keep ? $('#loading-text').textContent : ''); Loading.keep = false;
  const kinds = ['live', 'vod', 'series'], words = { live: 'channels', vod: 'movies', series: 'series' };
  const waiting = new Set(kinds), failed = [];
  const headline = () => {
    const k = kinds.find((x) => waiting.has(x));
    $('#loading-text').textContent = k ? { live: 'Getting your channels…', vod: 'Getting your movies…', series: 'Getting your series…' }[k] : 'Almost there…';
  };
  let savedAt = 0, oldest = 0, answered = false;
  const raw = {}, cats = {};
  const useSaved = async (k) => {
    const s = await orbyt.x('login.saved', k).catch(() => null);
    if (!s || !Array.isArray(s.list) || !Array.isArray(s.cats)) return false;
    raw[k] = s.list; cats[k] = s.cats; savedAt = Math.max(savedAt, s.at || 0); oldest = Math.min(oldest || Infinity, s.at || 1);
    return true;
  };
  const guide = async (list) => { // the programmes of the first channels, so the first screen is not empty; nobody waits long for it
    Sky.set('guide', 'busy');
    const got = await Promise.all(list.slice(0, 6).map((c) => getEpg(c.id, 2)));
    if (turn === loadRun) Sky.set('guide', got.some((l) => l.length) ? 'done' : 'none');
  };
  let guideJob = null;
  await Promise.all(kinds.map(async (k) => {
    Sky.set(k, 'busy');
    if (k !== 'live' && S.caps[k] === false) { cats[k] = []; raw[k] = []; }
    // What is saved on this PC shows at once, however old: nobody waits for the provider when Orbyt starts. Lists
    // from an earlier day are fetched again behind what you are looking at (see the end of this function). And
    // without a connection every request would first wait for its time to run out.
    else if (force || !(await useSaved(k))) {
      try { [cats[k], raw[k]] = await Promise.all([orbyt.categories(k, force), orbyt.list(k, force)]); answered = true; }
      catch {
        failed.push(k);
        if (kept && kept.raw[k]) { raw[k] = kept.raw[k]; cats[k] = kept.cats[k]; } // refreshing failed: what was there stays
        else if (!(await useSaved(k))) { cats[k] = []; raw[k] = []; }
      }
    }
    if (turn !== loadRun) return;
    waiting.delete(k);
    Sky.set(k, raw[k].length ? 'done' : 'none', raw[k].length ? countOf(raw[k].length) : '');
    if (k === 'live' && raw.live.length && !S.offline) guideJob = guide(raw.live).catch(() => {});
    if (waiting.size) headline();
  }));
  if (turn !== loadRun) return; // somebody asked for another account or a fresh list meanwhile
  S.raw = raw; S.cats = cats;
  if (answered && S.offline) { S.offline = null; epgCache.clear(); guideCache.clear(); } // fresh lists came in: these are not the saved ones any more
  headline();
  if (!guideJob) Sky.set('guide', 'none');
  S.raw.live.sort((a, b) => (a.num || 1e9) - (b.num || 1e9));
  const [user, par, caps, st, rem] = await Promise.all([orbyt.user(), orbyt.parental().catch(() => S.par), orbyt.caps().catch(() => null),
    orbyt.getSettings().catch(() => null), orbyt.reminders().catch(() => []), loadRecs(), Promise.race([guideJob, pause(500)])]);
  if (turn !== loadRun) return;
  if (!user) return showLogin();

  // Nothing at all: no app full of empty screens, but what is wrong and what to do.
  if (!raw.live.length && !raw.vod.length && !raw.series.length && (failed.length || S.offline)) {
    const refused = S.offline === 'refused';
    for (;;) {
      const does = await Loading.ask(refused ? 'Your provider does not let this account in' : 'Your provider does not answer',
        refused ? 'The account may have ended, or the password was changed.' : 'There are no saved lists on this PC yet. Check your internet connection, or try again in a few minutes.',
        [['again', 'Try again', true], ['accounts', 'Your accounts']], 'bad');
      if (turn !== loadRun) return;
      if (does === 'again') return reconnect(true);
      const card = await openAccounts();
      await new Promise((r) => { card._onClose = r; }); // closed without a choice: the same question again
      if (turn !== loadRun) return;
    }
  }

  S.user = user; S.par = par; if (caps) S.caps = caps; if (st) S.settings = st.settings || st; S.reminders = rem || [];
  if (await otherLanguage()) return;
  for (const k of ['hidden', 'locked', 'catOrder']) S.user[k] = { live: [], vod: [], series: [], ...(S.user[k] || {}) };
  if (!S.offline) orbyt.x('login.note').catch(() => {});
  prepare();
  applyFilters();
  // Playlists without movies or series simply don't show those sections.
  applyLook(); drawRail(); drawTop(); drawOffline(); showChrome(true);

  // The first time: everything is lit, and one optional step. It is offered once.
  let choose = false;
  if (fresh && S.cats.live.length > 3 && !pref('login.offeredCats', false)) {
    setPref('login.offeredCats', true);
    choose = await Loading.ask('You are all set', 'A lot of channels? Choose what you see. You can also do this later.',
      [['go', 'Start watching', true], ['cats', 'Choose what I see']], 'good') === 'cats';
    if (turn !== loadRun) return;
  } else if (fresh && !calmMotion()) await pause(Math.max(0, 1300 - (Date.now() - t0))); // long enough to see what came in

  clearTimeout(Loading.slow);
  if ((S.view === 'vod' || S.view === 'series') && !S.raw[S.view].length) S.view = 'home';
  show('shell');
  go(S.wantView || S.view || 'home');
  S.shownAt = Date.now();
  S.loadedAt = oldest && oldest < S.shownAt ? oldest : S.shownAt;
  checkExpiry();
  if (!S.offline && S.shownAt - S.loadedAt > LISTS_OLD) setTimeout(() => { if (turn === loadRun) quietRefresh(true); }, 1500);
  if (S.offline) toast(S.offline === 'refused' ? 'Your provider does not let this account in right now. You see your saved lists.' : savedAt ? `Your provider cannot be reached right now. You see the lists saved on ${shortDay(savedAt)}.` : 'Your provider cannot be reached right now. You see your saved lists.');
  else if (failed.length) toast(`Your ${failed.map((k) => words[k]).join(' and ')} could not be refreshed. Try again in a few minutes.`, true);
  if (choose) { setTimeout(() => openCatManager('live', true), 250); return; }
  // Optionally pick up where you left off: the last channel starts as soon as Orbyt opens.
  if (!S.startedOnce) {
    S.startedOnce = true;
    const c = S.settings.startLast && S.user.recent.length ? S.byId.live.get(S.user.recent[0]) : null;
    if (c && !fresh) { const list = S.lists.live.filter((x) => x.cat === c.cat); setTimeout(() => playChannel(list, Math.max(0, list.indexOf(c))), 300); }
  }
}
// ---------- without a connection ----------
// A quiet button in the top bar for as long as you look at saved lists. It tries again, and so does Orbyt when Windows is back online.
function drawOffline() {
  const old = $('#offline-btn'); if (old) old.remove();
  if (!S.offline) return;
  const b = h(`<button id="offline-btn" aria-label="Saved lists" title="You see your saved lists. Click to try your provider again.">${ACC_ICON.cloudOff}<span>Saved lists</span></button>`);
  b.onclick = () => reconnect(false);
  $('#top-extras').prepend(b);
}
let reconnecting = false;
async function reconnect(loud) {
  if (reconnecting || switching) return;
  reconnecting = true;
  const b = $('#offline-btn'), was = S.view;
  if (b) { b.classList.add('busy'); $('span', b).textContent = 'Trying again…'; }
  if (loud) Loading.open('Trying again…');
  try {
    const now = (await orbyt.accounts()).find((a) => a.active);
    if (!now) return showLogin();
    const r = await orbyt.switchAccount(now.id);
    if (r.offline && !loud) { toast('Still no connection. Your saved lists stay here for you.'); return; }
    useAccount(r); S.view = was || 'home';
    reconnecting = false;
    await loadAll();
  } catch (e) { toast(e.message, true); if (loud) showLogin(e.message); }
  finally { reconnecting = false; if (b && b.isConnected) { b.classList.remove('busy'); $('span', b).textContent = 'Saved lists'; } }
}
window.addEventListener('online', () => { if (S.offline && !S.playing && !$('#shell').classList.contains('hidden') && !modalOpen()) setTimeout(() => reconnect(false), 2500); });
