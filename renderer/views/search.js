'use strict';
// ---------- SEARCH ----------
let srItems = [], srFocus = -1;
let srTvOnly = false;
function openSearch(_q, tvOnly) {
  if (!S.user) return;
  srTvOnly = tvOnly === true;
  $('#search').classList.remove('hidden');
  const i = $('#search-input'); i.value = ''; i.focus();
  i.placeholder = srTvOnly ? 'Search the TV guide: a show, a team, a film…' : 'Search channels, movies, series and what\'s on TV…';
  $('#search-results').innerHTML = `<div class="empty">${srTvOnly ? 'Find out when and where something is on.' : 'Type to search all channels, movies, series and what\'s on TV.'}</div>`;
}
function closeSearch() { $('#search').classList.add('hidden'); }
$('#search').addEventListener('mousedown', (e) => { if (e.target.id === 'search') closeSearch(); });
$('#search-input').addEventListener('input', debounce((e) => doSearch(e.target.value.trim()), 110));
function doSearch(q) {
  const box = $('#search-results');
  srItems = []; srFocus = -1;
  if (q.length < 2) { box.innerHTML = '<div class="empty">Type at least 2 letters.</div>'; return; }
  const n = norm(q);
  const find = (kind, max) => {
    const starts = [], has = [];
    for (const x of S.lists[kind]) { const k = keyOf(x); const i = k.indexOf(n); if (i === 0) starts.push(x); else if (i > 0) has.push(x); if (starts.length >= max) break; }
    return starts.concat(has).slice(0, max);
  };
  const groups = srTvOnly ? [] : [['live', 'Channels', find('live', 8)], ['vod', 'Movies', find('vod', 10)], ['series', 'Series', find('series', 10)]];
  box.innerHTML = '';
  for (const [kind, title, arr] of groups) {
    if (!arr.length) continue;
    const g = h(`<div class="sr-group"><h4>${title}</h4></div>`);
    for (const x of arr) {
      const thumb = kind === 'live' ? `<div class="thumb logo-t">${logoHtml(x.logo, x.name)}</div>` : `<div class="thumb tall">${imgOk(x.poster) ? `<img src="${esc(x.poster)}" loading="lazy">` : ''}</div>`;
      const sub = kind === 'live' ? ((S.cats.live.find((c) => c.id === x.cat) || {}).name || '') : [x.year, x.rating ? '★ ' + (+x.rating).toFixed(1) : ''].filter(Boolean).join(' · ');
      const el = h(`<div class="sr">${thumb}<div><b>${esc(x.name)}</b><span>${esc(sub)}</span></div></div>`);
      el.onclick = () => pick(kind, x);
      g.appendChild(el); srItems.push({ el, kind, x });
    }
    box.appendChild(g);
  }
  if (srItems.length) setFocus(0);
  else if (!srTvOnly) box.insertAdjacentHTML('beforeend', `<div class="empty sr-none">No channels, movies or series for “${esc(q)}”.</div>`);
  searchTv(q, box);
}
// "On TV": programmes from the whole guide that match. On now first, then coming up, then catch-up.
let tvSeq = 0;
function searchTv(q, box) {
  if (!S.lists.live.length) return;
  const seq = ++tvSeq;
  const g = h(`<div class="sr-group tv"><h4>On TV</h4><div class="empty small">Searching the TV guide…</div></div>`);
  box.appendChild(g);
  clearTimeout(searchTv.t);
  searchTv.t = setTimeout(async () => {
    const res = await orbyt.epgSearch(q).catch(() => null);
    if (seq !== tvSeq || !g.isConnected) return;
    const msg = $('.empty', g);
    if (!res) { msg.textContent = 'The TV guide could not be searched right now.'; return; }
    const now = Date.now();
    const rows = res.map((p) => ({ p, c: S.byId.live.get(p.id) })).filter((x) => x.c && (x.p.end > now || x.c.archive));
    const seen = new Set(), uniq = [];
    for (const r of rows) { const live = r.p.start <= now && r.p.end > now; const k = dupKey(r.c.name) + ':' + r.p.title + ':' + (live ? 'now' : r.p.start); if (!seen.has(k)) { seen.add(k); uniq.push(r); } }
    const list = uniq.slice(0, srTvOnly ? 60 : 12);
    if (!list.length) { msg.textContent = `Nothing in the TV guide for “${q}”.`; return; }
    msg.remove(); $$('.sr-none', box).forEach((el) => el.remove());
    const day = (t) => { const d = new Date(t), diff = Math.round((new Date(d.toDateString()) - new Date(new Date().toDateString())) / 864e5); return diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : diff === -1 ? 'Yesterday' : d.toLocaleDateString(ORBYT_LOCALE, { weekday: 'long' }); };
    for (const { p, c } of list) {
      const isNow = p.start <= now && p.end > now, past = p.end <= now;
      const when = isNow ? '<span class="tag-live">NOW</span>' : `${day(p.start)} ${clock(p.start)}`;
      const el = h(`<div class="sr"><div class="thumb logo-t">${logoHtml(c.logo, c.name)}</div><div><b>${esc(p.title)}</b><span>${when} · ${esc(c.name)}${past ? ' · catch-up' : ''}${!past && !isNow && hasReminder(c.id, p.start) ? ' · reminder set' : ''}</span></div></div>`);
      el.onclick = () => {
        closeSearch();
        if (isNow) { const l = S.lists.live.filter((x) => x.cat === c.cat); playChannel(l, Math.max(0, l.indexOf(c))); }
        else if (past) playCatchupOrAsk(c, p);
        else progModal(c, p);
      };
      g.appendChild(el); srItems.push({ el, kind: 'tv', x: el });
    }
    if (srFocus < 0) setFocus(0);
  }, 300);
}
function setFocus(i) { srItems.forEach((s, j) => s.el.classList.toggle('focus', j === i)); srFocus = i; if (srItems[i]) srItems[i].el.scrollIntoView({ block: 'nearest' }); }
function pick(kind, x) {
  if (kind === 'tv') return x.click();
  closeSearch();
  if (kind === 'live') { const list = S.lists.live.filter((c) => c.cat === x.cat); S.live.sel = x.id; playChannel(list, list.indexOf(x)); }
  else if (kind === 'vod') openMovie(x);
  else openSeries(x);
}

document.addEventListener('keydown', (e) => {
  const searchOpen = !$('#search').classList.contains('hidden');
  if ((e.ctrlKey && (e.key === 'k' || e.key === 'f'))) { e.preventDefault(); openSearch(); return; }
  if (e.key === 'Escape') { if (ctxMenu) closeCtx(); else if (searchOpen) closeSearch(); else if (modalOpen()) closeModal(); else if (pageOpen()) closePage(); return; }
  if (searchOpen) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setFocus(Math.min(srItems.length - 1, srFocus + 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setFocus(Math.max(0, srFocus - 1)); }
    if (e.key === 'Enter' && srItems[srFocus]) pick(srItems[srFocus].kind, srItems[srFocus].x);
  }
});

