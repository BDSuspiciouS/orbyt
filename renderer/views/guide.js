'use strict';
// ---------- TV GUIDE ----------
let guideTimer = null;
const G = { cat: 'all', ppm: 5.4 }; // pixels per minute
function Guide() {
  const now = Date.now();
  const hasArchive = S.lists.live.some((c) => c.archive);
  const from = Math.floor((now - (hasArchive ? 24 : 2) * 3600e3) / 1800e3) * 1800e3;
  const to = from + (hasArchive ? 24 + 12 : 14) * 3600e3;
  const width = ((to - from) / 60000) * G.ppm;
  const x = (t) => ((t - from) / 60000) * G.ppm;
  const cats = S.cats.live.filter((c) => S.catCount.live[c.id]);
  const root = h(`<div class="view guide">
    <div class="g-head"><h2>TV guide</h2>
      <select class="input g-cat"><option value="all">All channels</option><option value="fav">Favorites</option>${(S.user.lists || []).map((l) => `<option value="list:${esc(l.id)}">${esc(l.name)}</option>`).join('')}${cats.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select>
      <div class="search-field">${I.search}<input class="g-q" placeholder="Find a channel…" spellcheck="false"></div>
      <div class="grow"></div>
      <span class="g-legend">${hasArchive ? `<i class="cu-dot"></i>Catch-up available` : ''}</span>
      <button class="btn small" data-g="find">${I.search}<span>Search TV</span></button>
      <button class="btn small" data-g="rem">${I.bell}<span>Reminders${S.reminders.length ? ' · ' + S.reminders.length : ''}</span></button>
      <button class="btn small" data-g="now">Now</button>
    </div>
    <div class="g-scroll scroll">
      <div class="g-inner" style="width:${width + 230}px">
        <div class="g-times"><div class="g-corner"></div><div class="g-axis" style="width:${width}px"></div></div>
        <div class="g-rows"></div>
        <div class="g-nowline"></div>
      </div>
    </div></div>`);
  const sc = $('.g-scroll', root), rowsEl = $('.g-rows', root), axis = $('.g-axis', root), nowLine = $('.g-nowline', root);
  const sel = $('.g-cat', root); sel.value = G.cat;
  let ticks = '';
  for (let t = from; t < to; t += 1800e3) {
    const d = new Date(t), day = d.getHours() === 0 && d.getMinutes() === 0;
    ticks += `<span style="left:${x(t)}px" class="${day ? 'day' : ''}">${day ? d.toLocaleDateString(ORBYT_LOCALE, { weekday: 'short', day: 'numeric' }) + ' ' : ''}${clock(t)}</span>`;
  }
  axis.innerHTML = ticks;
  const placeNow = () => { nowLine.style.left = `${230 + x(Date.now())}px`; };
  placeNow();
  guideTimer = setInterval(placeNow, 30000);

  let chans = [];
  const pending = new Set(); let flushT = null;
  const flush = async () => {
    flushT = null;
    const ids = [...pending]; pending.clear();
    const data = await guideFor(ids, from, to);
    for (const id of ids) fillRow(id, data[id] || []);
  };
  const io = new IntersectionObserver((en) => {
    for (const e of en) if (e.isIntersecting) { io.unobserve(e.target); pending.add(+e.target.dataset.id); }
    if (pending.size && !flushT) flushT = setTimeout(flush, 60);
  }, { root: sc, rootMargin: '400px 0px' });

  function fillRow(id, progs) {
    const lane = $(`.g-row[data-id="${id}"] .g-lane`, rowsEl); if (!lane) return;
    const c = S.byId.live.get(id); const n = Date.now();
    if (!progs.length) { lane.innerHTML = `<div class="g-none" style="left:${Math.max(0, x(n) - 200)}px">No guide information</div>`; return; }
    lane.innerHTML = progs.filter((p) => p.end > from && p.start < to).map((p, i) => {
      const l = Math.max(0, x(p.start)), w = Math.max(8, x(Math.min(p.end, to)) - l - 3);
      const isNow = p.start <= n && p.end > n, past = p.end <= n;
      const cu = past && c && c.archive;
      const rem = !past && !isNow && hasReminder(id, p.start);
      const rs = !past && recScheduled(id, p.start);
      return `<button class="g-prog ${isNow ? 'now' : ''} ${past ? 'past' : ''} ${cu ? 'cu' : ''} ${rem ? 'rem' : ''} ${rs ? 'recs' : ''}" data-s="${p.start}" style="left:${l}px;width:${w}px" data-i="${i}" title="${esc(p.title)} · ${clock(p.start)}–${clock(p.end)}">
        <b>${esc(p.title)}</b><span>${clock(p.start)} – ${clock(p.end)}</span>${isNow ? `<i style="width:${pct(p)}%"></i>` : ''}</button>`;
    }).join('');
    lane._progs = progs.filter((p) => p.end > from && p.start < to);
  }

  function render() {
    const q = norm($('.g-q', root).value.trim());
    if (String(G.cat).startsWith('list:') && !listOf(G.cat)) G.cat = 'all';
    chans = String(G.cat).startsWith('list:') ? listChans(listOf(G.cat)) : G.cat === 'fav' ? chansOf(S.user.favorites.live) : G.cat === 'all' ? S.lists.live : S.lists.live.filter((c) => c.cat === G.cat);
    if (q) chans = chans.filter((c) => keyOf(c).includes(q));
    io.disconnect();
    if (!chans.length) { rowsEl.innerHTML = '<div class="empty big"><b>No channels</b>Pick another category.</div>'; return; }
    chunked(rowsEl, chans, (c) => h(`<div class="g-row" data-id="${c.id}">
      <div class="g-ch"><span class="n">${c.num || ''}</span><div class="ch-logo">${logoHtml(c.logo, c.name)}</div><b>${esc(c.name)}</b>${c.archive ? `<i class="cu-dot" title="Catch-up ${c.archiveDays} days"></i>` : ''}</div>
      <div class="g-lane" style="width:${width}px"></div></div>`), { root: sc, size: 40, after: (els) => els.forEach((el) => io.observe(el)) });
  }
  const toNow = (smooth) => sc.scrollTo({ left: Math.max(0, x(Date.now()) - 160), behavior: smooth ? 'smooth' : 'auto' });
  sel.onchange = () => { G.cat = sel.value; render(); };
  $('.g-q', root).oninput = debounce(render, 140);
  $('[data-g="now"]', root).onclick = () => toNow(true);
  $('[data-g="find"]', root).onclick = () => openSearch('', true);
  $('[data-g="rem"]', root).onclick = () => openReminders();
  rowsEl.addEventListener('click', (e) => {
    const row = e.target.closest('.g-row'); if (!row) return;
    const id = +row.dataset.id, c = S.byId.live.get(id), i = chans.indexOf(c);
    const pb = e.target.closest('.g-prog');
    if (!pb) { if (e.target.closest('.g-ch')) playChannel(chans, i); return; }
    const p = $('.g-lane', row)._progs[+pb.dataset.i], n = Date.now();
    if (p.start <= n && p.end > n) return playChannel(chans, i);
    if (p.end <= n) { if (c.archive) return playCatchup(c, p); return toast('This channel does not offer catch-up.'); }
    progModal(c, p, chans);
  });
  rowsEl.addEventListener('contextmenu', (e) => {
    const pb = e.target.closest('.g-prog'), row = e.target.closest('.g-row'); if (!pb || !row) return;
    e.preventDefault(); closeCtx();
    const c = S.byId.live.get(+row.dataset.id), i = chans.indexOf(c);
    const p = $('.g-lane', row)._progs[+pb.dataset.i], n = Date.now();
    const past = p.end <= n, live = p.start <= n && !past;
    ctxMenu = h(`<div class="ctx" style="left:${e.clientX}px;top:${e.clientY}px">
      ${past ? (c.archive ? `<button data-c="cu">${I.rewind}<span>Watch from the archive</span></button><button data-c="arch">${I.rec}<span>Record from the archive</span></button>` : `<div class="ctx-lbl">No catch-up on this channel</div>`)
        : live ? `<button data-c="play">${I.play}<span>Watch</span></button><button data-c="rec">${I.rec}<span>${recOn(c.id) ? 'Stop recording' : 'Record now'}</span></button>`
        : `<button data-c="plan">${I.rec}<span>${recScheduled(c.id, p.start) ? 'Cancel recording' : 'Record'}</span></button><button data-c="rem">${I.bell}<span>${hasReminder(c.id, p.start) ? 'Remove reminder' : 'Remind me'}</span></button>`}</div>`);
    document.body.appendChild(ctxMenu);
    ctxMenu.onclick = async (ev) => {
      const b = ev.target.closest('[data-c]'); if (!b) return; closeCtx();
      const a = b.dataset.c;
      if (a === 'cu') playCatchup(c, p);
      if (a === 'arch') recordArchive(c, p);
      if (a === 'play') playChannel(chans, i);
      if (a === 'rec') recordNow(c);
      if (a === 'plan') toggleSchedule(c, p);
      if (a === 'rem') { await toggleReminder(c, p); pb.classList.toggle('rem', hasReminder(c.id, p.start)); }
    };
  });
  render();
  requestAnimationFrame(() => toNow(false));
  return root;
}

// A programme that hasn't started yet: details, remind me, or watch the channel now.
function progModal(c, p, chans) {
  const card = openModal(`<button class="m-close">${I.x}</button><div class="prog-modal"><div class="ch-logo">${logoHtml(c.logo, c.name)}</div><div>
    <span class="sub">${esc(c.name)} · ${new Date(p.start).toLocaleDateString(ORBYT_LOCALE, { weekday: 'long', day: 'numeric', month: 'long' })} · ${clock(p.start)} – ${clock(p.end)}</span>
    <h2>${esc(p.title)}</h2>${p.desc ? `<p>${esc(p.desc)}</p>` : ''}<p class="sub">Starts in ${dur(Math.round((p.start - Date.now()) / 1000)) || 'a moment'}.</p>
    <div class="row"><button class="btn" data-a="rem"></button><button class="btn" data-a="rec"></button><button class="btn" data-a="w">${I.play}<span>Watch channel now</span></button></div></div></div>`);
  card.classList.add('small');
  const done = () => { card.classList.remove('small'); closeModal(); };
  const drawBtn = () => {
    const on = hasReminder(c.id, p.start), b = $('[data-a="rem"]', card);
    b.innerHTML = `${on ? I.check : I.bell}<span>${on ? 'Reminder set' : 'Remind me'}</span>`;
    b.classList.toggle('primary', !on);
  };
  const drawRec = () => { const on = recScheduled(c.id, p.start), b = $('[data-a="rec"]', card); b.innerHTML = `${I.rec}<span>${on ? 'Recording planned' : 'Record'}</span>`; b.classList.toggle('rec-on', on); };
  drawBtn(); drawRec();
  $('[data-a="rec"]', card).onclick = async () => { await toggleSchedule(c, p); drawRec(); };
  $('.m-close', card).onclick = done;
  $('[data-a="rem"]', card).onclick = async () => { await toggleReminder(c, p); drawBtn(); };
  $('[data-a="w"]', card).onclick = () => { done(); const list = chans || S.lists.live.filter((x) => x.cat === c.cat); playChannel(list, Math.max(0, list.indexOf(c))); };
}

