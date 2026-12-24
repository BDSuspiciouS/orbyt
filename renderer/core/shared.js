'use strict';
// ---------- shared bits: the cards and rows every screen is built from ----------
function logoHtml(src, name) {
  const fb = `<span class="initials">${initials(name)}</span>`;
  return imgOk(src) ? `<img src="${esc(src)}" loading="lazy" decoding="async" alt="" data-fb='${fb}'>` : fb;
}

// A film or a series as a poster. Names from your provider are never translated.
function posterCard(kind, it) {
  const p = kind === 'vod' ? S.user.progress['vod:' + it.id] : null;
  const prog = p && !p.done && p.dur ? `<div class="prog"><i style="width:${(p.pos / p.dur) * 100}%"></i></div>` : '';
  const meta = [it.year, kind === 'series' && it.genre ? it.genre.split(/[,/]/)[0] : ''].filter(Boolean).join(' · ');
  const el = h(`<button class="card" data-id="${esc(it.id)}" data-kind="${kind}"${imgOk(it.poster) ? ` data-art="${esc(it.poster)}"` : ''}>
    <div class="poster">
      <div class="ph" translate="no">${esc(it.name)}</div>
      ${imgOk(it.poster) ? `<img src="${esc(it.poster)}" loading="lazy" decoding="async" alt="">` : ''}
      ${+it.rating ? `<div class="badge">${I.star}${(+it.rating).toFixed(1)}</div>` : ''}
      ${isFav(kind, it.id) ? `<div class="heart">${I.heart}</div>` : ''}
      <div class="play-hover"><span>${I.play}</span></div>
      ${prog}
    </div>
    <div class="card-title" translate="no">${esc(it.name)}</div>
    <div class="card-meta" translate="no">${esc(meta) || '&nbsp;'}</div>
  </button>`);
  el.onclick = () => (kind === 'vod' ? openMovie(it) : openSeries(it));
  return el;
}
// Posters lean towards the pointer and catch the light; the glow underneath takes the poster's colour.
(() => {
  let pending = null;
  const apply = () => {
    const { card, x, y } = pending; pending = null;
    const art = card.firstElementChild; if (!art) return;
    const r = art.getBoundingClientRect();
    const px = Math.min(1, Math.max(0, (x - r.left) / r.width)), py = Math.min(1, Math.max(0, (y - r.top) / r.height));
    art.style.setProperty('--ry', ((px - .5) * 9).toFixed(2) + 'deg');
    art.style.setProperty('--rx', ((.5 - py) * 7).toFixed(2) + 'deg');
    art.style.setProperty('--mx', (px * 100).toFixed(1) + '%');
    art.style.setProperty('--my', (py * 100).toFixed(1) + '%');
  };
  document.addEventListener('pointermove', (e) => {
    const card = e.target.closest ? e.target.closest('.card') : null;
    if (!card || document.documentElement.dataset.lite) return;
    if (!card._tinted) { card._tinted = true; if (card.dataset.art) tintEl(card, card.dataset.art, ''); }
    const had = pending; pending = { card, x: e.clientX, y: e.clientY };
    if (!had) requestAnimationFrame(apply);
  }, { passive: true });
})();

// A row of cards that scrolls sideways. Returns null when there is nothing to show.
function rowEl(title, els, { hint, more, moreLabel } = {}) {
  els = els.filter(Boolean);
  if (!els.length) return null;
  const row = h(`<section class="shelf"><header><h2>${esc(title)}</h2>${hint ? `<span class="hint">${esc(hint)}</span>` : ''}${more ? `<button class="see"><span>${esc(moreLabel || 'See all')}</span>${I.chevR}</button>` : ''}</header>
    <button class="nudge prev" tabindex="-1" aria-hidden="true">${I.chevL}</button><div class="strip"></div><button class="nudge next" tabindex="-1" aria-hidden="true">${I.chevR}</button></section>`);
  const strip = $('.strip', row), prev = $('.prev', row), next = $('.next', row);
  els.forEach((e) => strip.appendChild(e));
  if (more) $('.see', row).onclick = more;
  const sync = () => {
    const max = strip.scrollWidth - strip.clientWidth - 2;
    prev.disabled = strip.scrollLeft <= 2; next.disabled = strip.scrollLeft >= max;
    strip.classList.toggle('at-end', strip.scrollLeft >= max);
  };
  strip.addEventListener('scroll', sync, { passive: true });
  prev.onclick = () => strip.scrollBy({ left: -strip.clientWidth * .8 });
  next.onclick = () => strip.scrollBy({ left: strip.clientWidth * .8 });
  new ResizeObserver(sync).observe(strip);
  return row;
}

// A channel as what is on it right now. fillTile() adds the programme once the guide answers.
function liveTile(c, list) {
  const el = h(`<button class="tile" data-id="${esc(c.id)}">
    <div class="t-head"><span class="t-logo">${logoHtml(c.logo, c.name)}</span><b translate="no">${esc(c.name)}</b>${c.num ? `<span class="num">${esc(c.num)}</span>` : ''}</div>
    <div class="t-title quiet"></div><div class="t-foot"></div></button>`);
  tintEl(el, c.logo, c.name);
  el.onclick = () => { const i = list.indexOf(c); if (i >= 0) playChannel(list, i); else playOne(c); };
  el.oncontextmenu = (e) => channelMenu(e, c, null, null);
  return el;
}
const nowOf = (list, t = Date.now()) => (list || []).find((p) => p.start <= t && p.end > t) || null;
function fillTile(el, list) {
  const p = nowOf(list), t = $('.t-title', el), f = $('.t-foot', el);
  if (!p) { t.removeAttribute('translate'); t.classList.add('quiet'); t.textContent = 'No programme information'; f.innerHTML = ''; return; }
  t.setAttribute('translate', 'no'); t.classList.remove('quiet'); t.textContent = p.title;
  f.innerHTML = `<div class="bar"><i style="width:${pct(p).toFixed(1)}%"></i></div><span>${minsLeft(p.end - Date.now())}</span>`;
}

// Something you were watching: a film, an episode or a recording.
function contCard(p, onRemove) {
  const el = h(`<div class="cont" role="button" tabindex="0">
    ${imgOk(p.poster) ? `<div class="bg" style="background-image:url('${esc(p.poster)}')"></div><div class="thumb"><img src="${esc(p.poster)}" loading="lazy" alt=""></div>` : `<div class="thumb wide">${p.kind === 'rec' ? I.rec : I.film}</div>`}
    <span class="play">${I.play}</span>
    <button class="x" title="Remove from Continue watching">${I.x}</button>
    <div class="info"><b translate="no">${esc(p.name)}</b><small>${p.kind === 'ep' && p.label ? `<span translate="no">${esc(p.label)}</span> · ` : ''}${p.kind === 'rec' ? 'Recording · ' : ''}${dur(Math.max(60, p.dur - p.pos))} left</small>
      <div class="bar"><i style="width:${Math.min(100, (p.pos / p.dur) * 100).toFixed(1)}%"></i></div></div></div>`);
  tintEl(el, p.poster, p.name);
  const play = () => {
    if (p.kind === 'vod') { const m = S.byId.vod.get(p.id); if (m) playMovie(m, false); }
    else if (p.kind === 'rec') run(orbyt.playRecording(p.id));
    else { const s = S.byId.series.get(p.seriesId); if (s) openSeries(s, true); }
  };
  el.onclick = (e) => { if (e.target.closest('.x')) return; play(); };
  el.onkeydown = (e) => { if (e.key === 'Enter' && e.target === el) play(); };
  $('.x', el).onclick = async () => {
    const keys = p.kind === 'ep' ? Object.entries(S.user.progress).filter(([, v]) => v && v.kind === 'ep' && v.seriesId === p.seriesId && !v.done).map(([k]) => k) : [p.key];
    for (const k of keys) { await orbyt.clearProgress(k).catch(() => {}); delete S.user.progress[k]; }
    el.remove(); if (onRemove) onRemove();
  };
  return el;
}

// Pinned categories first (in your order), then the rest as the provider lists them.
function orderedCats(kind) {
  const pin = new Map((S.user.catOrder[kind] || []).map((id, i) => [String(id), i]));
  return S.cats[kind].map((c, i) => ({ c, i }))
    .sort((a, b) => (pin.has(String(a.c.id)) ? pin.get(String(a.c.id)) : 1e6 + a.i) - (pin.has(String(b.c.id)) ? pin.get(String(b.c.id)) : 1e6 + b.i))
    .map((x) => x.c);
}
const chips = (c) => `${c.quality ? `<span class="chip-q q${c.quality.toLowerCase()}">${c.quality}</span>` : ''}${c.archive ? `<span class="chip-q cu" title="Catch-up">${I.rewind}</span>` : ''}`;

function catPane(kind, title, state, onPick, extra = []) {
  const cats = orderedCats(kind);
  const counts = S.catCount[kind];
  const pane = h(`<aside class="cats"><div class="cats-head"><div class="cats-title"><h2>${title}</h2><button class="cm-open" title="Choose which categories you see">${I.sliders}<span>Edit</span></button></div><input placeholder="Search categories…" spellcheck="false"></div><div class="cat-list scroll"></div></aside>`);
  const list = $('.cat-list', pane);
  $('.cm-open', pane).onclick = () => openCatManager(kind);
  const render = (q) => {
    list.innerHTML = '';
    const items = [
      { id: 'all', name: 'All', n: S.lists[kind].length, icon: I.grid },
      ...extra,
      { sep: true },
      ...cats.filter((c) => (counts[c.id] || S.lockedCount[kind][c.id]) && (!q || norm(c.name).includes(q)))
        .map((c) => ({ id: c.id, name: c.name, cc: c.cc, n: counts[c.id] || S.lockedCount[kind][c.id], real: true, locked: !counts[c.id] })),
    ];
    for (const c of items) {
      if (c.sep) { if (!q) list.appendChild(h('<div class="cat-sep"></div>')); continue; }
      if (q && !c.n && c.id !== state.cat) continue;
      if (q && c.action) continue;
      const b = h(`<button class="cat ${state.cat === c.id ? 'active' : ''} ${c.locked ? 'locked' : ''} ${c.cls || ''}">${c.locked ? I.lock : c.icon || ''}${c.cc ? `<span class="cc">${esc(c.cc)}</span>` : ''}<span class="t"${c.real ? ' translate="no"' : ''}>${esc(c.name)}</span><span class="n">${c.n ?? ''}</span></button>`);
      b.onclick = async () => {
        if (c.action) return c.action();
        if (c.locked) { if (!(await unlock())) return; state.cat = c.id; go(S.view); return; }
        state.cat = c.id; $$('.cat', list).forEach((x) => x.classList.remove('active')); b.classList.add('active'); onPick();
      };
      if (c.real) b.oncontextmenu = (e) => catMenu(e, kind, c);
      else if (c.ctx) b.oncontextmenu = c.ctx;
      list.appendChild(b);
    }
  };
  $('input', pane).oninput = debounce((e) => render(norm(e.target.value.trim())), 100);
  render('');
  return pane;
}
