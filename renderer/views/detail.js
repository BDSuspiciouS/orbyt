'use strict';
// ---------- modals ----------
function heroHtml({ backdrop, poster, name, meta, plot, credits, actions, extra = '' }) {
  return `<button class="m-close">${I.x}</button>
  <div class="m-hero">
    <div class="m-backdrop" style="background-image:url('${esc(imgOk(backdrop) || imgOk(poster))}')"></div>
    <div class="m-body">
      <div class="poster"><div class="ph">${esc(name)}</div>${imgOk(poster) ? `<img src="${esc(poster)}">` : ''}</div>
      <div><h1 class="m-title">${esc(name)}</h1><div class="m-meta">${meta}</div>
        ${plot ? `<p class="m-plot">${esc(plot)}</p>` : ''}${credits}${extra}<div class="m-actions">${actions}</div></div>
    </div>
  </div>`;
}
const metaHtml = (i, extra = []) => [
  i.rating ? `<span class="rate">${I.star}${(+i.rating).toFixed(1)}</span>` : '',
  i.year ? `<span>${esc(i.year)}</span>` : '', ...extra,
  ...(i.genre ? i.genre.split(/[,/]/).slice(0, 3).map((g) => `<span class="chip">${esc(g.trim())}</span>`) : []),
].filter(Boolean).join('');
const creditsHtml = (i) => `<div class="m-credits">${i.director ? `<div><b>Director</b> ${esc(i.director)}</div>` : ''}${i.cast ? `<div><b>Cast</b> ${esc(i.cast.split(',').slice(0, 6).join(', '))}</div>` : ''}</div>`;

async function openMovie(base) {
  const card = openModal(`<button class="m-close">${I.x}</button><div class="m-loading"><div class="spinner"></div></div>`);
  $('.m-close', card).onclick = closeModal;
  let info;
  try { info = await orbyt.vodInfo(base.id); } catch { info = {}; }
  const m = { ...base, ...Object.fromEntries(Object.entries(info).filter(([, v]) => v)), id: base.id, name: base.name, ext: info.ext || base.ext, poster: base.poster || info.poster };
  const draw = () => {
    if (!card.isConnected || $('#modal').classList.contains('hidden')) return;
    const p = S.user.progress['vod:' + m.id];
    const resume = p && !p.done && p.pos > 30;
    const fav = isFav('vod', m.id);
    card.innerHTML = heroHtml({
      backdrop: m.backdrop, poster: m.poster, name: m.name, plot: m.plot, credits: creditsHtml(m),
      meta: metaHtml(m, [m.duration ? `<span>${dur(m.duration)}</span>` : '']),
      extra: resume ? `<div class="m-prog"><div class="bar"><i style="width:${(p.pos / p.dur) * 100}%"></i></div><span>${dur(p.dur - p.pos)} left · stopped at ${hms(p.pos)}</span></div>` : '',
      actions: `<button class="btn primary" data-a="play">${I.play}<span>${resume ? 'Resume' : 'Play'}</span></button>
        ${resume ? `<button class="btn" data-a="start">${I.restart}<span>From start</span></button>` : ''}
        <button class="btn icon ${fav ? 'on' : ''}" data-a="fav" title="Favorite">${I.heart}</button>
        ${m.trailer ? `<button class="btn" data-a="trailer">${I.film}<span>Trailer</span></button>` : ''}`,
    });
    $('.m-close', card).onclick = closeModal;
    card.onclick = async (e) => {
      const a = e.target.closest('[data-a]'); if (!a) return;
      if (a.dataset.a === 'play') { playMovie(m, false); closeModal(); }
      if (a.dataset.a === 'start') { playMovie(m, true); closeModal(); }
      if (a.dataset.a === 'fav') { await toggleFav('vod', m.id); draw(); }
      if (a.dataset.a === 'trailer') orbyt.openExternal('https://www.youtube.com/watch?v=' + encodeURIComponent(m.trailer));
    };
  };
  draw();
  fillFromTmdb('movie', m, draw);
}
// Missing poster, plot or cast? Ask TMDB, when you've added a key. What your provider has always wins.
async function fillFromTmdb(kind, m, redraw) {
  if (!S.settings.tmdbKey || (m.plot && imgOk(m.backdrop) && m.cast)) return;
  try {
    const t = await orbyt.tmdb({ kind, name: m.name, year: m.year });
    if (!t) return;
    for (const k of ['plot', 'backdrop', 'poster', 'cast', 'director', 'genre', 'year', 'rating', 'duration', 'trailer']) if (t[k] && (!m[k] || ((k === 'backdrop' || k === 'poster') && !imgOk(m[k])))) m[k] = t[k];
    redraw();
  } catch (e) { if (/key/i.test(e.message)) toast(e.message, true); }
}

function nextEpisode(info) {
  const eps = flatEpisodes(info);
  let last = null;
  for (const e of eps) { const p = S.user.progress['ep:' + e.id]; if (p && (!last || p.t > last.p.t)) last = { e, p }; }
  if (!last) return { ep: eps[0], label: 'Play', resume: false };
  if (!last.p.done && last.p.pos > 30) return { ep: last.e, label: `Resume S${last.e.season} E${last.e.episode}`, resume: true };
  const i = eps.indexOf(last.e);
  if (i < eps.length - 1) return { ep: eps[i + 1], label: `Next: S${eps[i + 1].season} E${eps[i + 1].episode}`, resume: false };
  return { ep: eps[0], label: 'Watch again', resume: false };
}

async function openSeries(base, autoplay) {
  const card = openModal(`<button class="m-close">${I.x}</button><div class="m-loading"><div class="spinner"></div></div>`);
  $('.m-close', card).onclick = closeModal;
  let info;
  try { info = await orbyt.seriesInfo(base.id); } catch (e) { toast(e.message, true); closeModal(); return; }
  info = { ...info, id: base.id, name: base.name || info.name, poster: base.poster || info.poster, rating: info.rating || base.rating, year: info.year || base.year, genre: info.genre || base.genre };
  if (!info.seasons.length) { card.innerHTML = `<button class="m-close">${I.x}</button><div class="empty big"><b>${esc(info.name)}</b>No episodes found from your provider.</div>`; $('.m-close', card).onclick = closeModal; return; }
  if (autoplay) { const n = nextEpisode(info); playEpisode(info, n.ep, !n.resume); closeModal(); return; }
  const n0 = nextEpisode(info);
  let season = n0.ep.season;
  const draw = () => {
    if (!card.isConnected || $('#modal').classList.contains('hidden')) return;
    const n = nextEpisode(info);
    const fav = isFav('series', info.id);
    const total = flatEpisodes(info).length;
    card.innerHTML = heroHtml({
      backdrop: info.backdrop, poster: info.poster, name: info.name, plot: info.plot, credits: creditsHtml(info),
      meta: metaHtml(info, [`<span>${info.seasons.length} season${info.seasons.length > 1 ? 's' : ''} · ${total} episodes</span>`]),
      actions: `<button class="btn primary" data-a="next">${I.play}<span>${esc(n.label)}</span></button>
        <button class="btn icon ${fav ? 'on' : ''}" data-a="fav" title="Favorite">${I.heart}</button>
        ${info.trailer ? `<button class="btn" data-a="trailer">${I.film}<span>Trailer</span></button>` : ''}`,
    }) + `<div class="seasons">${info.seasons.map((s) => `<button data-s="${s.number}" class="${s.number === season ? 'active' : ''}">${esc(s.name)}</button>`).join('')}</div><div class="episodes"></div>`;
    $('.m-close', card).onclick = closeModal;
    drawEpisodes();
  };
  const drawEpisodes = () => {
    const s = info.seasons.find((x) => x.number === season) || info.seasons[0];
    $('.episodes', card).innerHTML = s.episodes.map((e) => {
      const p = S.user.progress['ep:' + e.id];
      const w = p && p.dur ? (p.done ? 100 : (p.pos / p.dur) * 100) : 0;
      const img = imgOk(e.image) || imgOk(info.backdrop) || '';
      return `<div class="ep" data-ep="${e.id}">
        <div class="ep-n">${e.episode}</div>
        <div class="ep-thumb">${img ? `<img src="${esc(img)}" loading="lazy">` : ''}<div class="pl">${I.play}</div>${w ? `<div class="prog"><i style="width:${w}%"></i></div>` : ''}</div>
        <div><div class="ep-title">${esc(e.title || 'Episode ' + e.episode)}</div>${e.plot ? `<div class="ep-plot">${esc(e.plot)}</div>` : ''}</div>
        <div class="ep-side">${e.duration ? dur(e.duration) : ''}${p && p.done ? `<span class="done" title="Watched">${I.check}</span>` : ''}
          <button data-w="${e.id}" title="${p && p.done ? 'Mark as unwatched' : 'Mark as watched'}">${p && p.done ? I.restart : I.check}</button></div>
      </div>`;
    }).join('');
  };
  card.onclick = async (e) => {
    const a = e.target.closest('[data-a]');
    if (a) {
      if (a.dataset.a === 'next') { const n = nextEpisode(info); playEpisode(info, n.ep, !n.resume); closeModal(); }
      if (a.dataset.a === 'fav') { await toggleFav('series', info.id); draw(); }
      if (a.dataset.a === 'trailer') orbyt.openExternal('https://www.youtube.com/watch?v=' + encodeURIComponent(info.trailer));
      return;
    }
    const sb = e.target.closest('[data-s]');
    if (sb) { season = +sb.dataset.s; $$('.seasons button', card).forEach((b) => b.classList.toggle('active', b === sb)); drawEpisodes(); return; }
    const wb = e.target.closest('[data-w]');
    if (wb) {
      const id = +wb.dataset.w, key = 'ep:' + id, p = S.user.progress[key];
      const ep = flatEpisodes(info).find((x) => x.id === id);
      if (p && p.done) { await orbyt.clearProgress(key); delete S.user.progress[key]; }
      else S.user.progress[key] = await orbyt.markWatched(key, { kind: 'ep', id, seriesId: info.id, name: info.name, poster: info.poster, label: `S${ep.season} E${ep.episode}`, pos: 1, dur: 1 });
      draw(); return;
    }
    const epEl = e.target.closest('[data-ep]');
    if (epEl) {
      const ep = flatEpisodes(info).find((x) => x.id === +epEl.dataset.ep);
      const p = S.user.progress['ep:' + ep.id];
      playEpisode(info, ep, !(p && !p.done));
      closeModal();
    }
  };
  draw();
  fillFromTmdb('series', info, draw);
}

