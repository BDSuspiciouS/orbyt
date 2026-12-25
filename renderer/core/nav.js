'use strict';
// ---------- navigation: the rail, the top bar and moving between screens ----------
const RAIL_ICON = {
  home: '<svg viewBox="0 0 24 24"><path d="M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>',
  live: '<svg viewBox="0 0 24 24"><rect x="3" y="7" width="18" height="13" rx="2.5"/><path d="m8 3 4 4 4-4"/></svg>',
  guide: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M3 9h18M8 9v11M12.5 13h5M12.5 16.5h3"/></svg>',
  vod: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2.5"/><path d="M7.5 3v18M16.5 3v18M3 8h4.5M3 12h4.5M3 16h4.5M16.5 8H21M16.5 12H21M16.5 16H21"/></svg>',
  series: '<svg viewBox="0 0 24 24"><rect x="2.5" y="7" width="19" height="13.5" rx="2.5"/><path d="M6.5 3.5h11M10 11l4.5 2.8-4.5 2.8z"/></svg>',
  favorites: '<svg viewBox="0 0 24 24"><path d="M12 20s-7-4.4-9-8.6C1.6 8.2 3.6 5 6.8 5c2 0 3.4 1.1 5.2 3 1.8-1.9 3.2-3 5.2-3 3.2 0 5.2 3.2 3.8 6.4C19 15.6 12 20 12 20z"/></svg>',
  recordings: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3.4" fill="currentColor" stroke="none"/></svg>',
  settings: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.4M12 18.8v2.4M4.2 6.6l2 1.4M17.8 16l2 1.4M2.8 12.9l2.4-.4M18.8 11.5l2.4-.4M6.6 19.8l1.4-2M16 6.2l1.4-2"/></svg>',
};
const hasKind = (k) => !!(S.raw[k] && S.raw[k].length);
addView('home', () => Home(), { label: 'Home', icon: RAIL_ICON.home, order: 10 });
addView('live', () => Live(), { label: 'Live TV', icon: RAIL_ICON.live, order: 20, show: () => hasKind('live') });
addView('guide', () => Guide(), { label: 'Guide', icon: RAIL_ICON.guide, order: 30, show: () => hasKind('live') });
addView('vod', () => Library('vod'), { label: 'Movies', icon: RAIL_ICON.vod, order: 50, show: () => hasKind('vod') });
addView('series', () => Library('series'), { label: 'Series', icon: RAIL_ICON.series, order: 60, show: () => hasKind('series') });
addView('favorites', () => Favorites(), { label: 'My list', icon: RAIL_ICON.favorites, order: 70 });
addView('recordings', () => Recordings(), { label: 'Recordings', icon: RAIL_ICON.recordings, order: 80, show: () => hasKind('live') });
addView('settings', () => Settings(), { label: 'Settings', icon: RAIL_ICON.settings, order: 100, bottom: true });

function drawRail() {
  const rail = $('#rail');
  rail.innerHTML = '<div class="ind"></div>';
  const items = RAIL.filter((r) => (!r.show || r.show()) && may('view', r.view)).sort((a, b) => a.order - b.order);
  const add = (r) => rail.appendChild(h(`<button data-view="${r.view}" title="${esc(r.label)}">${r.icon}<span>${esc(r.label)}</span></button>`));
  items.filter((r) => !r.bottom).forEach(add);
  rail.appendChild(h('<div class="spacer"></div>'));
  items.filter((r) => r.bottom).forEach(add);
  markRail();
}
function markRail() {
  const rail = $('#rail'), ind = $('.ind', rail);
  let on = null;
  $$('[data-view]', rail).forEach((b) => { const a = b.dataset.view === S.view; b.classList.toggle('active', a); if (a) { on = b; b.setAttribute('aria-current', 'page'); } else b.removeAttribute('aria-current'); });
  if (!ind) return;
  ind.style.opacity = on ? '1' : '0';
  if (on) { ind.style.transform = `translateY(${on.offsetTop}px)`; ind.style.height = on.offsetHeight + 'px'; }
}
$('#rail').addEventListener('click', (e) => { const b = e.target.closest('[data-view]'); if (b) go(b.dataset.view); });
window.addEventListener('resize', debounce(markRail, 80));

function go(view) {
  // Nothing can be shown while the lists are still coming in or the sign-in screen is up: the wish is kept and
  // opened as soon as the app is back.
  if ($('#shell').classList.contains('hidden')) { if (VIEWS[view]) S.wantView = view; return; }
  S.wantView = null;
  if (!VIEWS[view] || (RAIL.find((r) => r.view === view && r.show && !r.show())) || !may('view', view)) view = 'home';
  closeAllPages();
  for (const fn of leaveFns.splice(0)) { try { fn(); } catch {} }
  for (const fn of viewFns) { try { fn(view); } catch {} }
  if (guideTimer) { clearInterval(guideTimer); guideTimer = null; }
  S.view = view;
  document.body.dataset.view = view;
  markRail();
  closeCtx();
  setAmbient(); setRoom();
  const v = $('#view');
  v.innerHTML = '';
  v.appendChild(VIEWS[view]());
}

// ---------- top bar ----------
$('#cmd-btn').onclick = () => openSearch();
$('#acct-btn').onclick = () => openAccounts();
function drawTop() {
  const a = S.account || {};
  $('#acct-btn').textContent = String(a.name || a.username || 'O').replace(/[^\p{L}\p{N}]/gu, '').slice(0, 1).toUpperCase() || 'O';
}
function tickClock() { $('#top-clock').textContent = clock(Date.now()); }
tickClock();
setInterval(tickClock, 15000);
// The account button, the search bar and the clock only make sense once you are in.
function showChrome(on) { for (const id of ['cmd-btn', 'acct-btn']) $('#' + id).classList.toggle('hidden', !on); }
