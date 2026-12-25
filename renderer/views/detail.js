'use strict';
// ---------- A FILM OR A SERIES, AS A PAGE ----------
// The page opens over the screen you came from (openPage), so Back returns you to the same card.
// It draws at once with what the list already knows and fills in the rest when the provider answers.

// ---------- what is known about a title ----------
// Answers are kept for a while, so the featured title, the page and coming back to it do not ask twice.
const dtCache = new Map(); // 'vod:12' -> { t, p: the promise, d: the answer once it is in }
let dtCacheFor = '';
// One shape for a title, whatever the provider sent: text is text, pictures are links, seasons are a list.
function dtTidy(kind, base, raw) {
  raw = raw && typeof raw === 'object' ? raw : {};
  const text = (k) => libText(raw[k]).trim() || libText(base[k]).trim();
  const m = {
    id: base.id, name: libText(base.name) || libText(raw.name), cat: base.cat, ext: raw.ext || base.ext,
    poster: imgOk(libText(base.poster)) || imgOk(libText(raw.poster)) || '', backdrop: imgOk(libText(raw.backdrop)) || '',
    plot: text('plot'), cast: text('cast'), director: text('director'), genre: text('genre'), year: text('year'),
    rating: +raw.rating || +base.rating || 0, duration: +raw.duration || 0, trailer: libText(raw.trailer).trim(),
  };
  if (kind === 'series') m.seasons = (Array.isArray(raw.seasons) ? raw.seasons : []).filter((s) => s && Array.isArray(s.episodes) && s.episodes.length);
  return m;
}
function dtInfo(kind, base, fresh) {
  if (dtCacheFor !== libAccount()) { dtCache.clear(); dtCacheFor = libAccount(); }
  const key = kind + ':' + base.id, hit = dtCache.get(key);
  if (hit && !fresh && Date.now() - hit.t < 10 * 60e3) return hit.p;
  const entry = { t: Date.now(), d: null };
  entry.p = (kind === 'vod' ? orbyt.vodInfo(base.id) : orbyt.seriesInfo(base.id)).then((raw) => (entry.d = dtTidy(kind, base, raw)));
  entry.p.catch(() => { if (dtCache.get(key) === entry) dtCache.delete(key); }); // a failed answer is asked again next time
  dtCache.delete(key); dtCache.set(key, entry);
  if (dtCache.size > 40) dtCache.delete(dtCache.keys().next().value);
  return entry.p;
}
const dtKnown = (kind, id) => { const hit = dtCacheFor === libAccount() && dtCache.get(kind + ':' + id); return hit && hit.d && Date.now() - hit.t < 10 * 60e3 ? hit.d : null; };

// Missing a plot, a picture or the cast? TMDB is asked, when you have added a key. What your provider has
// always wins. Answers true when something was filled in.
function dtTmdb(kind, m) {
  if (!S.settings.tmdbKey || !m || (m.plot && imgOk(m.backdrop) && m.cast)) return Promise.resolve(false);
  if (!m._tmdb) {
    m._tmdb = orbyt.tmdb({ kind, name: m.name, year: m.year }).then((t) => {
      if (!t) return false;
      let changed = false;
      for (const k of ['plot', 'backdrop', 'poster', 'cast', 'director', 'genre', 'year', 'rating', 'duration', 'trailer']) {
        if (t[k] && (!m[k] || ((k === 'backdrop' || k === 'poster') && !imgOk(m[k])))) { m[k] = k === 'rating' || k === 'duration' ? +t[k] || 0 : libText(t[k]); changed = true; }
      }
      return changed;
    });
    Object.defineProperty(m, '_tmdb', { enumerable: false });
  }
  return m._tmdb;
}
async function fillFromTmdb(kind, m, redraw) {
  try { if (await dtTmdb(kind, m)) redraw(); }
  catch (e) { if (/key/i.test(e.message)) toast(e.message, true); }
}

// ---------- which episode is next ----------
// The episode you played last decides: not finished means that one again, finished means the one after it.
// Ticking an episode as watched by hand does not count as playing it, so it never moves "next" back.
// Answers { ep, label, resume }; ep is null for a series without episodes.
function nextEpisode(info) {
  const eps = info && Array.isArray(info.seasons) ? flatEpisodes(info) : [];
  if (!eps.length) return { ep: null, label: 'Play', resume: false };
  const prog = (e) => S.user.progress['ep:' + e.id];
  const tag = (e) => `S${e.season} E${e.episode}`;
  const offer = (e, word) => { const p = prog(e), resume = libResumable(p); return { ep: e, label: `${resume ? 'Resume' : word} ${tag(e)}`, resume }; };
  let last = -1, hand = -1;
  eps.forEach((e, i) => {
    const p = prog(e); if (!p) return;
    if (libByHand(p)) hand = i;
    else if (last < 0 || p.t > prog(eps[last]).t) last = i;
  });
  if (last >= 0 && !prog(eps[last]).done) return offer(eps[last], 'Play'); // started, however briefly: that one
  const from = last >= 0 ? last : hand;
  for (let i = from + 1; i < eps.length; i++) if (!(prog(eps[i]) || {}).done) return offer(eps[i], last >= 0 ? 'Next:' : 'Play');
  for (let i = 0; i <= from; i++) if (!(prog(eps[i]) || {}).done) return offer(eps[i], 'Play'); // an earlier one you skipped
  return { ep: eps[0], label: 'Watch again', resume: false };
}

// ---------- the frame both pages share ----------
const dtTop = (kind, id) => { const top = pageStack[pageStack.length - 1]; return top && top._dt === kind + ':' + id ? top : null; };
function dtTrailer(t) {
  t = libText(t).trim();
  const m = t.match(/^https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/)|youtu\.be\/)([\w-]{6,20})/i);
  const id = m ? m[1] : /^[\w-]{6,20}$/.test(t) ? t : '';
  return id ? 'https://www.youtube.com/watch?v=' + encodeURIComponent(id) : '';
}
function dtFacts(m, extra, loading) {
  const genres = libText(m.genre).split(/[,/|]/).map((g) => g.trim()).filter(Boolean).slice(0, 3);
  return [m.year ? `<span>${esc(m.year)}</span>` : '', ...extra, +m.rating ? `<span class="rate">${I.star}${(+m.rating).toFixed(1)}</span>` : '',
    genres.length ? `<span translate="no">${esc(genres.join(', '))}</span>` : '', loading ? '<span class="skel">0h 00m</span>' : ''].filter(Boolean).join('<span class="sep"></span>');
}
// the plot, who made it and who is in it
function dtAbout(box, m, state, kind) {
  if (state === 'loading') { box.innerHTML = '<div class="dt-lines"><span class="skel"></span><span class="skel"></span><span class="skel short"></span></div>'; return; }
  const cast = libText(m.cast).split(',').map((x) => x.trim()).filter(Boolean).slice(0, 8).join(', ');
  box.innerHTML = `${state === 'error' && kind === 'vod' ? `<div class="dt-note"><span class="ic">${I.info}</span><div><b>The details of this movie could not be loaded</b><p>Your provider did not answer. Playing may still work.</p></div><button class="btn small" data-a="retry">Try again</button></div>` : ''}
    ${m.plot ? `<p class="dt-plot" translate="no"></p><button class="dt-fold hidden" data-a="fold" aria-expanded="false">More</button>` : ''}
    ${m.director || cast ? `<dl class="dt-credits">${m.director ? `<div><dt>Director</dt><dd translate="no">${esc(m.director)}</dd></div>` : ''}${cast ? `<div><dt>Cast</dt><dd translate="no">${esc(cast)}</dd></div>` : ''}</dl>` : ''}`;
  const p = $('.dt-plot', box);
  if (p) { p.textContent = m.plot; requestAnimationFrame(() => { if (p.isConnected && p.scrollHeight > p.clientHeight + 4) $('.dt-fold', box).classList.remove('hidden'); }); }
}
// Titles from your own library that sit close to this one: the same category, the same genres, near in rating and year.
function dtSimilar(kind, m, max = 18) {
  const want = new Set(libText(m.genre).toLowerCase().split(/[,/|]/).map((g) => g.trim()).filter(Boolean));
  const year = +m.year || 0, same = libCatItems(kind, m.cat);
  // films in the list carry no genre, so their category speaks; series are matched on genre across the whole list
  const pool = kind === 'series' && want.size ? libList('series') : same;
  const scored = [];
  const own = keyOf(m);
  for (const x of pool) {
    if (x.id === m.id || keyOf(x) === own) continue; // the same title in another quality is not "more like this"
    let s = (+x.rating >= 0 && +x.rating <= 10 ? +x.rating : 0) / 10;
    if (x.cat === m.cat) s += 2;
    if (want.size && x.genre) for (const g of libText(x.genre).toLowerCase().split(/[,/|]/)) if (want.has(g.trim())) s += 3;
    if (year && +x.year) s -= Math.min(2, Math.abs(+x.year - year) * 0.08);
    if (pool !== same && s < 2) continue;
    scored.push([s, x]);
  }
  // one poster per title: many providers list the same film in several qualities or categories
  const out = [], names = new Set();
  for (const [, x] of scored.sort((a, b) => b[0] - a[0])) {
    if (names.has(keyOf(x))) continue;
    names.add(keyOf(x)); out.push(x);
    if (out.length >= max) break;
  }
  return out;
}
// The poster you chose flies to its place on the page, so the card and the page read as one thing.
// Not with quiet effects or reduced motion, and only when the picture you came from is really on screen.
function dtFly(page, from) {
  if (document.documentElement.dataset.lite || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (!from || !from.closest || !from.isConnected) return;
  const card = from.closest('.card, .lh-card') || (from.closest('.lh') && $('.lh-card[data-pos="0"]', from.closest('.lh')));
  const img = card && $('img.ok', card), to = $('.dt-poster', page);
  if (!img || !to || !$('img', to)) return;
  const a = img.getBoundingClientRect();
  page.style.animation = 'none'; // the page is still sliding in: measure where the poster will be once it has landed
  const b = to.getBoundingClientRect();
  page.style.animation = '';
  if (a.width < 40 || b.width < 40 || a.bottom < 0 || a.top > innerHeight || a.right < 0 || a.left > innerWidth) return;
  const ghost = h('<img class="dt-fly" alt="">');
  ghost.src = img.currentSrc || img.src;
  Object.assign(ghost.style, { left: b.left + 'px', top: b.top + 'px', width: b.width + 'px', height: b.height + 'px' });
  const sx = a.width / b.width, sy = a.height / b.height, r = parseFloat(getComputedStyle(img.parentElement).borderRadius) || 14;
  $('#page').appendChild(ghost);
  to.classList.add('flying');
  const land = () => { dtDrop(ghost); to.classList.remove('flying'); if (page._fly === ghost) page._fly = null; };
  page._fly = ghost;
  ghost.animate([{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${sx}, ${sy})`, borderRadius: (r / sx) + 'px' }, { transform: 'none' }],
    { duration: 420, easing: 'cubic-bezier(.2, .8, .2, 1)' }).finished.then(land, land);
}
const dtDrop = (el) => { if (el && el.parentNode) el.parentNode.removeChild(el); };
// Opens the page with everything the list already knows, and returns the handles to fill in the rest.
function dtPage(kind, base, on) {
  const cat = (S.cats[kind] || []).find((c) => c.id === base.cat), name = libText(base.name), poster = imgOk(libText(base.poster));
  const ui = { closed: false, page: null };
  const page = ui.page = openPage(`
    <div class="dt-bar"><button class="btn icon dt-back" data-a="back" title="Back" aria-label="Back">${I.back}</button><b class="dt-bar-title" translate="no">${esc(name)}</b></div>
    <div class="dt-art" aria-hidden="true">${poster ? `<img class="glow" src="${esc(poster)}" alt=""><img class="soft" src="${esc(poster)}" alt="">` : ''}</div>
    <div class="dt-head">
      <div class="dt-poster"><span class="ph" translate="no">${esc(name)}</span>${poster ? `<img src="${esc(poster)}" alt="">` : ''}</div>
      <div class="dt-main">
        <div class="dt-eyebrow"><span>${kind === 'vod' ? 'Movie' : 'TV series'}</span>${cat ? `<i>·</i><span class="c" translate="no">${esc(cat.name)}</span>` : ''}</div>
        <h1 class="dt-title${libTitleSize(name)}" translate="no" title="${esc(name)}">${esc(name)}</h1>
        <div class="dt-facts"></div>
        <div class="dt-actions"></div>
        <div class="dt-now hidden"></div>
        <div class="dt-about"></div>
      </div>
    </div>
    <div class="dt-body"></div>
    <div class="dt-more"></div>`, {
    onClose: () => {
      ui.closed = true;
      playerFns.delete(played); libWatchers.delete(changed);
      dtDrop(page._fly);
      for (const el of $$('.dt-eps', page)) if (el._io) el._io.disconnect();
      // back on the card you came from, also for the TV remote (and when the grid was drawn again meanwhile)
      let ret = page._return;
      if (ret && !ret.isConnected && ret.dataset && ret.dataset.kind) ret = $(`#view .card[data-kind="${ret.dataset.kind}"][data-id="${CSS.escape(ret.dataset.id)}"]`);
      if (page.classList.contains('out') && ret && ret.isConnected) libFocus(ret);
    },
  });
  page.classList.add('dt');
  page.dataset.kind = kind;
  page._dt = kind + ':' + base.id;
  dtFly(page, page._return);
  tintEl(page, poster, name);
  // the room takes its light from this title while its page is open; closing gives the old light back
  tintOf(poster, name).then((t) => { if (!ui.closed && pageStack[pageStack.length - 1] === page) ambientFrom(t); });
  ui.alive = () => !ui.closed && page.isConnected;
  ui.$ = (s) => $(s, page);
  // the actions are drawn again when something changes; the keyboard stays on the button it was on
  ui.actions = (html) => {
    const box = ui.$('.dt-actions'), had = box.contains(document.activeElement) ? document.activeElement.dataset.a : '';
    box.innerHTML = html;
    if (had) libFocus($(`[data-a="${had}"]`, box) || $('.btn.primary', box) || $('.btn', box));
  };
  ui.focusMain = () => requestAnimationFrame(() => {
    if (!ui.alive() || pageStack[pageStack.length - 1] !== page) return;
    const a = document.activeElement;
    if (a && page.contains(a) && !a.classList.contains('dt-back')) return;
    libFocus($('.dt-actions .btn.primary', page) || $('.dt-state .btn', page) || $('.dt-back', page));
  });
  // a wide picture across the top, when there is one; a tall one stays the soft glow it already is
  ui.wide = (src) => {
    const art = ui.$('.dt-art');
    src = imgOk(libText(src));
    if (!src || src === poster || $('.wide', art)) return;
    const img = h(`<img class="wide" src="${esc(src)}" alt="" decoding="async">`);
    img.addEventListener('load', () => { if (img.naturalWidth >= img.naturalHeight * 1.25) art.classList.add('has-wide'); else img.remove(); });
    art.appendChild(img);
  };
  ui.poster = (src) => {
    const box = ui.$('.dt-poster');
    src = imgOk(libText(src));
    if (!src || $('img', box)) return;
    box.appendChild(h(`<img src="${esc(src)}" alt="">`));
    if (!$('.glow', ui.$('.dt-art'))) ui.$('.dt-art').prepend(h(`<img class="glow" src="${esc(src)}" alt="">`), h(`<img class="soft" src="${esc(src)}" alt="">`));
    tintEl(page, src, name);
  };
  ui.similar = (m) => {
    const box = ui.$('.dt-more');
    if (box.firstChild || !ui.alive()) return;
    const row = rowEl('More like this', dtSimilar(kind, m).map((x) => libCard(kind, x)));
    if (row) box.appendChild(row);
  };
  page.addEventListener('scroll', () => { page.classList.toggle('scrolled', page.scrollTop > 12); page.classList.toggle('deep', page.scrollTop > 150); }, { passive: true });
  page.addEventListener('click', (e) => {
    const b = e.target.closest('[data-a], [data-ep], [data-w], [data-s]');
    if (!b || !page.contains(b) || ui.closed) return;
    if (b.dataset.a === 'back') return closePage(page);
    if (b.dataset.a === 'fold') { const open = ui.$('.dt-plot').classList.toggle('open'); b.textContent = open ? 'Less' : 'More'; b.setAttribute('aria-expanded', open); return; }
    on.click(b, e);
  });
  // TV mode steps to whatever lies nearest in a straight line. On this page that skips rows: from the left column the
  // nearest thing above is the back button, far past the buttons. So up and down go row by row here: back, the
  // buttons, "More", the seasons. Below that everything is as wide as the page and finds its own way.
  page.addEventListener('keydown', (e) => {
    if ((!navOn() && !e.pad) || e.defaultPrevented || e.altKey || ui.closed) return;
    const t = e.target; if (!t || !t.closest) return;
    const seen = (el) => (el && !el.closest('.hidden') && el.getBoundingClientRect().width > 4 ? el : null);
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      // left and right stay in the row they are in: at its end there is nothing further, rather than a jump across the page
      const row = t.closest('.dt-actions, .dt-seasons, .dt-ep, .strip'); if (!row) return;
      const cards = row.classList.contains('strip'), stops = $$(cards ? '.card' : 'button', row).filter(seen);
      const at = stops.indexOf(cards ? t.closest('.card') : t); if (at < 0) return;
      e.preventDefault();
      const next = stops[at + (e.key === 'ArrowRight' ? 1 : -1)];
      if (next) navFocus(next);
      return;
    }
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    const acts = seen($('.dt-actions .btn.primary', page)) || seen($('.dt-actions button', page));
    const mid = seen($('.dt-fold', page)) || seen($('.dt-note button', page)), tab = seen($('.dt-seasons .on', page));
    const up = e.key === 'ArrowUp';
    let to = null;
    if (t.closest('.dt-back')) to = up ? null : acts;
    else if (t.closest('.dt-actions')) to = up ? null : mid || tab;
    else if (t === mid) to = up ? acts : tab;
    else if (t.closest('.dt-seasons')) to = up ? mid || acts : null;
    else if (!up && t.closest('.dt-ep') && !t.closest('.dt-ep').nextElementSibling) to = $('.dt-more .card', page); // past the last episode: the start of the next row, not its far end
    else if (up && (t.closest('.dt-state') || (t.closest('.dt-more') && !$('.dt-ep[data-id], .dt-state button', page)))) to = mid || acts;
    if (!to || to === t) return;
    e.preventDefault();
    navFocus(to);
  });
  // what you watched moved on (the player stopped or went to the next episode), or My list changed
  let timer = 0;
  const played = () => { if (!ui.alive()) return; on.refresh(); clearTimeout(timer); timer = setTimeout(() => { if (ui.alive()) on.refresh(); }, 700); };
  const changed = (k, id) => { if (k === kind && id === base.id && ui.alive()) on.refresh(); };
  playerFns.add(played); libWatchers.add(changed);
  return ui;
}
const dtFavBtn = (kind, id) => { const fav = isFav(kind, id); return `<button class="btn big ${fav ? 'on' : ''}" data-a="fav" aria-pressed="${fav}" title="${fav ? 'Remove from My list' : 'Add to My list'}">${I.heart}<span>My list</span></button>`; };
const dtGone = () => { toast('This title is no longer in your list.', true); return null; };

// ---------- a film ----------
function openMovie(base) {
  if (!base || base.id == null) return dtGone();
  const dup = dtTop('vod', base.id); if (dup) return dup;
  let m = dtKnown('vod', base.id) || dtTidy('vod', base, null);
  let state = dtKnown('vod', base.id) ? 'ok' : 'loading';
  const ui = dtPage('vod', base, { click, refresh: top });
  const progress = () => S.user.progress['vod:' + m.id];

  function top() {
    const p = progress(), resume = libResumable(p), done = !!(p && p.done), trailer = dtTrailer(m.trailer);
    ui.$('.dt-facts').innerHTML = dtFacts(m, [m.duration ? `<span>${dur(m.duration)}</span>` : '', done ? `<span class="seen">${I.check}Watched</span>` : ''], state === 'loading');
    ui.actions(`<button class="btn primary big" data-a="play">${I.play}<span>${resume ? `Resume from ${hms(p.pos)}` : done ? 'Watch again' : 'Play'}</span></button>
      ${resume ? `<button class="btn big" data-a="start">${I.startOver}<span>Start over</span></button>` : ''}
      ${dtFavBtn('vod', m.id)}
      ${trailer ? `<button class="btn big" data-a="trailer" title="Opens YouTube in your browser">${I.film}<span>Trailer</span></button>` : ''}
      <button class="btn big dt-seen" data-a="seen" aria-pressed="${done}" title="${done ? 'Mark as unwatched' : 'Mark as watched'}">${done ? LIB_I.done : LIB_I.circle}<span>Watched</span></button>`);
    const now = ui.$('.dt-now');
    now.classList.toggle('hidden', !resume);
    now.innerHTML = resume ? `<div class="bar"><i style="width:${Math.min(100, (p.pos / p.dur) * 100).toFixed(1)}%"></i></div><span>${dur(Math.max(60, p.dur - p.pos))} left</span>` : '';
  }
  function draw() {
    top();
    dtAbout(ui.$('.dt-about'), m, state, 'vod');
    ui.poster(m.poster); ui.wide(m.backdrop);
  }
  async function load(fresh) {
    state = 'loading'; draw();
    try { const d = await dtInfo('vod', base, fresh); if (!ui.alive()) return; m = d; state = 'ok'; }
    catch { if (!ui.alive()) return; state = 'error'; }
    draw();
    if (state === 'ok') fillFromTmdb('movie', m, () => { if (ui.alive()) draw(); });
  }
  async function click(b) {
    const a = b.dataset.a;
    if (a === 'play') playMovie(m, false);
    if (a === 'start') playMovie(m, true);
    if (a === 'fav') libToggleFav('vod', m);
    if (a === 'seen') libMarkMovie(m, !(progress() && progress().done));
    if (a === 'trailer') run(orbyt.openExternal(dtTrailer(m.trailer)));
    if (a === 'retry') load(true);
  }
  if (state === 'ok') { draw(); fillFromTmdb('movie', m, () => { if (ui.alive()) draw(); }); } else load();
  ui.focusMain();
  setTimeout(() => ui.similar(m), 80);
  return ui.page;
}

// ---------- a series ----------
function openSeries(base, autoplay) {
  if (!base || base.id == null) return dtGone();
  // from Continue watching, with the episodes still fresh in mind: it simply plays
  const known = dtKnown('series', base.id);
  if (autoplay && known) { const n = nextEpisode(known); if (n.ep) { playEpisode(known, n.ep, !n.resume); return null; } }
  const dup = dtTop('series', base.id); if (dup) return dup;
  let info = known || dtTidy('series', base, null);
  let state = 'loading', starting = !!autoplay, next = { ep: null, label: '', resume: false }, season = null, byId = new Map();
  const ui = dtPage('series', base, { click, refresh });
  const progress = (e) => S.user.progress['ep:' + e.id];

  function top() {
    const eps = state === 'ok' ? flatEpisodes(info).length : 0, ok = state === 'ok' && next.ep;
    ui.$('.dt-facts').innerHTML = dtFacts(info, [eps ? `<span>${info.seasons.length} season${info.seasons.length > 1 ? 's' : ''} · ${eps} episode${eps > 1 ? 's' : ''}</span>` : ''], state === 'loading');
    const trailer = dtTrailer(info.trailer);
    ui.actions(`${ok ? `<button class="btn primary big" data-a="play">${I.play}<span>${esc(next.label)}</span></button>` : state === 'loading' ? '<span class="btn big skel">Play S1 E1</span>' : ''}
      ${ok && next.resume ? `<button class="btn big" data-a="start">${I.startOver}<span>Start over</span></button>` : ''}
      ${dtFavBtn('series', info.id)}
      ${trailer ? `<button class="btn big" data-a="trailer" title="Opens YouTube in your browser">${I.film}<span>Trailer</span></button>` : ''}`);
    // what the white button plays, and how far you are in it
    const now = ui.$('.dt-now'), e = ok ? next.ep : null, p = e && progress(e);
    const title = e ? libText(e.title).trim() : '';
    now.classList.toggle('hidden', !e || (!title && !next.resume));
    now.innerHTML = e ? `${next.resume ? `<div class="bar"><i style="width:${Math.min(100, (p.pos / p.dur) * 100).toFixed(1)}%"></i></div>` : ''}<span>${title ? `<span translate="no">${esc(title)}</span>` : ''}${title && next.resume ? '<i>·</i>' : ''}${next.resume ? `<span>${dur(Math.max(60, p.dur - p.pos))} left</span>` : ''}</span>` : '';
  }
  // one episode: its number, a picture, the title, how long it is, what happens, and how far you are
  function paint(row, e) {
    const p = progress(e), done = !!(p && p.done), part = !done && p && p.dur > 0 && p.pos > 0 ? Math.min(100, (p.pos / p.dur) * 100) : 0;
    const isNext = !!next.ep && next.ep.id === e.id;
    row.classList.toggle('next', isNext); row.classList.toggle('seen', done);
    $('.prog', row).classList.toggle('hidden', !part);
    $('.prog i', row).style.width = part.toFixed(1) + '%';
    $('.tag', row).textContent = isNext ? (next.resume ? 'Resume' : 'Next up') : '';
    $('.meta', row).innerHTML = [e.duration ? `<span>${dur(e.duration)}</span>` : '', done ? `<span class="ok">${I.check}Watched</span>` : part ? `<span>${dur(Math.max(60, p.dur - p.pos))} left</span>` : ''].filter(Boolean).join('<span class="sep"></span>');
    const mark = $('.dt-ep-mark', row);
    mark.title = done ? 'Mark as unwatched' : 'Mark as watched';
    mark.setAttribute('aria-pressed', done);
    mark.innerHTML = done ? LIB_I.done : LIB_I.circle;
  }
  function row(e) {
    const img = imgOk(libText(e.image)) || info.backdrop || info.poster, title = libText(e.title).trim(), plot = libText(e.plot).trim();
    const el = h(`<div class="dt-ep" data-id="${esc(e.id)}">
      <button class="dt-ep-main" data-ep="${esc(e.id)}">
        <span class="n">${esc(e.episode)}</span>
        <span class="dt-ep-thumb">${img ? `<img src="${esc(img)}" loading="lazy" decoding="async" alt="">` : ''}<span class="pl">${I.play}</span><span class="prog"><i></i></span></span>
        <span class="dt-ep-text"><span class="top">${title ? `<b translate="no" title="${esc(title)}">${esc(title)}</b>` : `<b>Episode ${esc(e.episode)}</b>`}<span class="tag"></span></span><span class="meta"></span>${plot ? `<span class="plot" translate="no">${esc(plot)}</span>` : ''}</span>
      </button>
      <button class="dt-ep-mark" data-w="${esc(e.id)}"></button></div>`);
    paint(el, e);
    return el;
  }
  function episodes() {
    const s = info.seasons.find((x) => x.number === season) || info.seasons[0];
    byId = new Map(s.episodes.map((e) => [String(e.id), e]));
    chunked(ui.$('.dt-eps'), s.episodes, row, { root: ui.page, size: 40 });
  }
  function body() {
    const box = ui.$('.dt-body');
    if (state === 'loading') {
      box.innerHTML = `<div class="dt-seasons"><span class="skel">Season 1</span><span class="skel">Season 2</span></div><div class="dt-eps">${'<div class="dt-ep wait"><span class="skel thumb"></span><span class="lines"><span class="skel"></span><span class="skel short"></span></span></div>'.repeat(4)}</div>`;
    } else if (state === 'error') {
      box.innerHTML = `<div class="dt-state"><span class="ic">${I.info}</span><div><b>The episodes could not be loaded</b><p>Your provider did not answer. Check your connection and try again.</p></div><button class="btn primary" data-a="retry">Try again</button></div>`;
    } else if (state === 'empty') {
      box.innerHTML = `<div class="dt-state"><span class="ic">${I.tv}</span><div><b>This series has no episodes yet</b><p>Your provider lists it, but has not added any episodes. Look again later.</p></div><button class="btn" data-a="back">Back</button></div>`;
    } else {
      const label = (s) => (!s.name || /^season\s*\d+$/i.test(String(s.name).trim()) ? `<span>Season ${esc(s.number)}</span>` : `<span translate="no">${esc(s.name)}</span>`);
      box.innerHTML = `<div class="dt-seasons" role="tablist" aria-label="Seasons">${info.seasons.map((s) => `<button role="tab" data-s="${esc(s.number)}" class="${s.number === season ? 'on' : ''}" aria-selected="${s.number === season}">${label(s)}<i>${s.episodes.length}</i></button>`).join('')}</div><div class="dt-eps" role="tabpanel"></div>`;
      episodes();
      const on = $('.dt-seasons .on', box); if (on) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }
  function draw() {
    top(); body();
    dtAbout(ui.$('.dt-about'), info, state === 'loading' ? 'loading' : 'ok', 'series');
    ui.poster(info.poster); ui.wide(info.backdrop);
  }
  // after watching, or after a tick by hand: the white button, the highlighted row and every row's progress follow
  function refresh() {
    if (state !== 'ok') return top();
    next = nextEpisode(info);
    top();
    for (const el of $$('.dt-ep[data-id]', ui.page)) { const e = byId.get(el.dataset.id); if (e) paint(el, e); }
  }
  async function load(fresh) {
    state = 'loading'; draw();
    try {
      const d = await dtInfo('series', base, fresh);
      if (!ui.alive()) return;
      info = d; state = d.seasons.length ? 'ok' : 'empty';
    } catch { if (!ui.alive()) return; state = 'error'; }
    landed();
  }
  function landed() {
    if (state === 'ok') next = nextEpisode(info);
    if (starting && state === 'ok' && next.ep) {
      // you asked to continue: play, and leave no page behind
      const ret = ui.page._return, amb = ui.page._amb;
      playEpisode(info, next.ep, !next.resume);
      closePage(ui.page, true);
      setAmbient(...(amb || [])); // a page that closes at once does not give the room its light back by itself
      if (ret && ret.isConnected) libFocus(ret);
      return;
    }
    starting = false;
    if (state === 'ok') season = next.ep ? next.ep.season : info.seasons[0].number;
    draw();
    ui.focusMain();
    ui.similar(info);
    if (state !== 'error') fillFromTmdb('series', info, () => { if (ui.alive()) { top(); dtAbout(ui.$('.dt-about'), info, 'ok', 'series'); ui.poster(info.poster); ui.wide(info.backdrop); } });
  }
  async function click(b) {
    const d = b.dataset;
    if (d.a === 'play' && next.ep) playEpisode(info, next.ep, !next.resume);
    if (d.a === 'start' && next.ep) playEpisode(info, next.ep, true);
    if (d.a === 'fav') libToggleFav('series', info);
    if (d.a === 'trailer') run(orbyt.openExternal(dtTrailer(info.trailer)));
    if (d.a === 'retry') load(true);
    if (d.s != null && state === 'ok') {
      season = (info.seasons.find((s) => String(s.number) === d.s) || info.seasons[0]).number;
      for (const t of $$('.dt-seasons [data-s]', ui.page)) { const on = t === b; t.classList.toggle('on', on); t.setAttribute('aria-selected', on); }
      episodes();
    }
    const e = d.ep != null || d.w != null ? byId.get(d.ep != null ? d.ep : d.w) : null;
    if (e && d.ep != null) { const p = progress(e); playEpisode(info, e, !!(p && p.done)); }
    if (e && d.w != null) {
      const key = 'ep:' + e.id, p = progress(e);
      try {
        if (p && p.done) { await orbyt.clearProgress(key); delete S.user.progress[key]; }
        else S.user.progress[key] = await orbyt.markWatched(key, { kind: 'ep', id: e.id, seriesId: info.id, name: info.name, poster: info.poster || '', label: `S${e.season} E${e.episode}`, epTitle: e.title || '', pos: 1, dur: 1, manual: true });
      } catch (err) { toast(err.message, true); return; }
      libChanged('series', info.id); // this page is one of the listeners, so it follows too
    }
  }
  // left and right walk the season tabs (TV mode and a gamepad move without choosing: see dtPage)
  ui.page.addEventListener('keydown', (e) => {
    if (navOn() || e.pad || e.defaultPrevented || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || e.altKey) return;
    const t = e.target.closest ? e.target.closest('.dt-seasons [data-s]') : null; if (!t) return;
    const to = e.key === 'ArrowRight' ? t.nextElementSibling : t.previousElementSibling;
    if (to) { e.preventDefault(); to.focus(); to.click(); }
  });
  // TV mode steps to whatever is nearest. Coming into the season tabs from outside, that should be the season you are in.
  ui.page.addEventListener('focusin', (e) => {
    const t = e.target, from = e.relatedTarget;
    if (navEl !== t || !t.matches || !t.matches('.dt-seasons [data-s]:not(.on)')) return;
    if (from && from.closest && from.closest('.dt-seasons')) return;
    const on = $('.dt-seasons .on', ui.page);
    if (on) navFocus(on);
  });
  if (known) { state = known.seasons.length ? 'ok' : 'empty'; landed(); } else load();
  if (ui.alive()) ui.focusMain();
  return ui.alive() ? ui.page : null;
}

// ---------- Back ----------
// Esc closes a page (see views/search.js) and TV mode has its own Back. These add Backspace, Alt+Left and
// the back button of the mouse for the pages of this file.
const dtCanGoBack = () => {
  const top = pageStack[pageStack.length - 1];
  return top && top.classList.contains('dt') && !ctxMenu && !modalOpen() && $('#search').classList.contains('hidden') ? top : null;
};
document.addEventListener('keydown', (e) => {
  if (e.defaultPrevented || e.pad || navOn() || !(e.key === 'Backspace' || (e.altKey && e.key === 'ArrowLeft'))) return;
  const t = e.target;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
  const top = dtCanGoBack(); if (!top) return;
  e.preventDefault();
  closePage(top);
});
document.addEventListener('mouseup', (e) => {
  if (e.button !== 3 || e.defaultPrevented) return;
  const top = dtCanGoBack(); if (!top) return;
  e.preventDefault(); e.stopImmediatePropagation();
  closePage(top);
});
