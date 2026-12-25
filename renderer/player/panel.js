'use strict';
/* global pl, P, st, $, $$, esc, norm, call, live, osd, logoHtml */
// ---------- the list on the right: the channels of this list with what is on now, or the episodes ----------
let panelItems = [], rowSeen = null, epgBusy = 0;
const epgCache = new Map(), epgQueue = []; // guide per channel, fetched for the rows in view, a few at a time

function buildPanel() {
  const q = st.queue; if (!q) return;
  $('#p-title').textContent = live() ? 'Channels' : 'Episodes';
  $('.p-search').classList.toggle('hidden', !live());
  const term = norm($('#p-q').value.trim());
  panelItems = q.items.map((it, i) => ({ it, i })).filter(({ it }) => !term || norm(it.title).includes(term) || String(it.num || '') === term);
  $('#p-count').textContent = q.items.length > 1 ? String(q.items.length) : '';
  $('#p-list').innerHTML = panelItems.length ? panelItems.map(({ it, i }) => (live()
    ? `<button class="p-row ${i === q.index ? 'cur' : ''}" data-i="${i}"><span class="p-num">${it.num || ''}</span><span class="logo-box">${logoHtml(it.logo, it.title)}</span><span class="p-text"><span class="p-name" translate="no">${esc(it.title)}</span><span class="p-sub" translate="no"></span><span class="p-bar hidden"><i></i></span></span></button>`
    : `<button class="p-row ep ${i === q.index ? 'cur' : ''}" data-i="${i}"><span class="p-text"><span class="p-name" translate="no">${esc(it.sub || it.title)}</span></span></button>`)).join('')
    : '<div class="p-none">Nothing in this list has that name.</div>';
  watchRows();
}
function markPanel() {
  $$('.p-row.cur').forEach((r) => r.classList.remove('cur'));
  const r = $(`.p-row[data-i="${st.queue.index}"]`);
  if (r) { r.classList.add('cur'); if (st.open === 'list') r.scrollIntoView({ block: 'nearest' }); }
}

// what is on now, for the rows you can see
function fillRow(row, list) {
  const n = Date.now(), p = (list || []).find((x) => x.start <= n && x.end > n);
  const bar = $('.p-bar', row);
  $('.p-sub', row).textContent = p ? p.title : '';
  bar.classList.toggle('hidden', !p);
  if (p) $('i', bar).style.width = Math.min(100, ((n - p.start) / (p.end - p.start)) * 100).toFixed(1) + '%';
}
function inView(row) {
  const a = row.getBoundingClientRect(), b = $('#p-list').getBoundingClientRect();
  return a.bottom > b.top - 300 && a.top < b.bottom + 300;
}
function pumpEpg() {
  while (epgBusy < 3 && epgQueue.length) {
    const row = epgQueue.shift();
    if (!row.isConnected) continue;
    if (!inView(row)) { if (rowSeen) rowSeen.observe(row); continue; } // scrolled past: ask again when it comes back
    const it = st.queue.items[+row.dataset.i]; if (!it) continue;
    epgBusy++;
    pl.call('epg', it.liveId).catch(() => []).then((list) => {
      epgBusy--;
      epgCache.set(String(it.liveId), { at: Date.now(), list: list || [] });
      if (row.isConnected) fillRow(row, list);
      pumpEpg();
    });
  }
}
function watchRows() {
  if (rowSeen) rowSeen.disconnect();
  epgQueue.length = 0;
  if (!live() || st.open !== 'list') return;
  rowSeen = new IntersectionObserver((en) => {
    for (const e of en) {
      if (!e.isIntersecting) continue;
      rowSeen.unobserve(e.target);
      const it = st.queue.items[+e.target.dataset.i], c = it && epgCache.get(String(it.liveId));
      if (c && Date.now() - c.at < 5 * 60000) fillRow(e.target, c.list); else epgQueue.push(e.target);
    }
    pumpEpg();
  }, { root: $('#p-list'), rootMargin: '200px 0px' });
  $$('#p-list .p-row').forEach((r) => rowSeen.observe(r));
}

$('#p-list').addEventListener('click', (e) => { const r = e.target.closest('.p-row'); if (r) call('go', +r.dataset.i); });
$('#p-q').addEventListener('input', () => buildPanel());
$('#p-q').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && panelItems[0]) call('go', panelItems[0].i);
  if (e.key === 'ArrowDown') { e.preventDefault(); const r = $('#p-list .p-row'); if (r) r.focus(); }
  // Escape first empties the field, then closes the list
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (e.target.value) { e.target.value = ''; buildPanel(); } else P.open(null); }
});
$('#p-close').onclick = () => P.open(null);
$('#panel').addEventListener('click', (e) => e.stopPropagation());
P.on('opened', (n) => {
  if (n !== 'list') return;
  $('#panel').classList.remove('hidden'); document.body.classList.add('panel-open');
  buildPanel();
  const r = $('.p-row.cur'); if (r) r.scrollIntoView({ block: 'center' });
  if (live()) $('#p-q').focus(); else if (r) r.focus();
});
P.on('closed', (n) => {
  if (n !== 'list') return;
  $('#panel').classList.add('hidden'); document.body.classList.remove('panel-open');
  if (rowSeen) rowSeen.disconnect();
  if (document.activeElement && document.activeElement.closest('#panel')) document.activeElement.blur();
});
P.on('queue', () => { $('#p-q').value = ''; if (st.open === 'list') buildPanel(); });
P.on('item', markPanel);
// with the list open the arrows walk the list
P.key('arrowup, arrowdown', (e) => {
  if (st.open !== 'list') return false;
  const rows = $$('#p-list .p-row'); if (!rows.length) return;
  let i = rows.indexOf(document.activeElement);
  if (i < 0) i = rows.findIndex((r) => r.classList.contains('cur'));
  const next = rows[Math.max(0, Math.min(rows.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))];
  if (e.key === 'ArrowUp' && i <= 0 && live()) $('#p-q').focus(); else if (next) next.focus();
});

// ---------- channel number entry & recall ----------
let numBuf = '', numTimer;
function typeNumber(d) {
  if (!live()) return;
  numBuf = (numBuf + d).slice(-4);
  const el = $('#numbuf'); el.textContent = numBuf; el.classList.remove('hidden');
  clearTimeout(numTimer);
  numTimer = setTimeout(() => {
    el.classList.add('hidden');
    const n = +numBuf; numBuf = '';
    const i = st.queue.items.findIndex((it) => it.num === n);
    const j = i >= 0 ? i : (n >= 1 && n <= st.queue.items.length && !st.queue.items.some((it) => it.num) ? n - 1 : -1);
    if (j >= 0) call('go', j); else osd(`No channel ${n} in this list`, 1600);
  }, 1300);
}
function recall() {
  if (st.lastIndex == null || !st.queue || st.lastIndex >= st.queue.items.length) return osd('No previous channel yet', 1200);
  call('go', st.lastIndex);
}
P.typeNumber = typeNumber; P.recall = recall;
