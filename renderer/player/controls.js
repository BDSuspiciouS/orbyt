'use strict';
/* global pl, Player, P, st, I, $, call, live, cur, small, osd, flash, wake, hms, renderTime, renderVol, renderFs, behindBy, nowProg, refresh */
// ---------- the bar: play, seek, volume, and the buttons on the right ----------
function togglePause() {
  call('pause');
  if (!small()) flash(st.props.pause ? I.play : I.pause);
}
function seek(sec) {
  if (live()) {
    // Live TV keeps a buffer on disk, so you can jump back and forward within it.
    if (sec > 0 && behindBy() - sec < 4) return goLive();
    st.behind = true; call('seek', { sec }); osd(sec < 0 ? `Rewind ${Math.abs(sec)} sec` : `+${sec} sec`, 900); renderTime(); return;
  }
  call('seek', { sec }); osd(`${sec > 0 ? '+' : '−'}${Math.abs(sec)} sec`, 900);
}
function goLive() {
  st.behind = false;
  const end = st.props['demuxer-cache-time'];
  if (typeof end === 'number' && behindBy() < 600) { call('seek', { sec: Math.max(0, end - 3), mode: 'absolute' }); call('setPause', false); }
  else call('reloadLive');
  osd('Back to live', 1000); renderTime();
}
function setVol(v) { v = Math.max(0, Math.min(150, Math.round(v))); st.props.volume = v; st.props.mute = false; renderVol(); call('volume', v); }
function fullscreen() { st.fullscreen = !st.fullscreen; renderFs(); call('fullscreen', st.fullscreen); }
function close() { call('close'); }
function step(d) { call('step', d); }
// Leaving the full player: live TV keeps playing (docked in the screen behind it, or in the corner); a film stops.
function leave() { if (live()) call('dock'); else close(); }
async function record() {
  if (!live()) return;
  const p = nowProg();
  try { st.rec = await pl.call('record', { title: p ? p.title : '', end: p ? p.end : 0 }); }
  catch (e) { osd(e.message, 3500); }
  $('#rec-pill').classList.toggle('hidden', !st.rec); refresh();
}
function multiview() { if (live()) call('multiview'); }
function screenshot() { call('screenshot'); flash(I.shot); }
Object.assign(P, { togglePause, seek, goLive, setVol, fullscreen, close, step, leave, record, multiview, screenshot });

$('#pp').onclick = togglePause;
$('#prev').onclick = () => step(-1);
$('#next').onclick = () => step(1);
$('#back').onclick = leave;
$('#mute').onclick = () => call('mute');
$('#vol').oninput = (e) => setVol(+e.target.value);
$('#rec-pill').onclick = record;
$('#time').addEventListener('click', (e) => { if (e.target.id === 'livepill' && st.behind) goLive(); });
$('#t-right').onclick = () => { if (!live()) { st.remain = !st.remain; renderTime(); } };

P.button({ id: 'rec', order: 10, cls: 'rec', icon: I.rec, title: () => (st.rec ? 'Stop recording (Ctrl+R)' : 'Record this programme (Ctrl+R)'), show: live, on: () => !!st.rec, run: record });
P.button({ id: 'multiview', order: 20, icon: I.multi, title: 'Multiview: up to four channels at once (V)', show: live, run: multiview });
P.button({ id: 'dock', order: 30, icon: I.dock, title: 'Keep watching while you browse (N)', run: () => call('dock') });
P.button({ id: 'float', order: 32, icon: I.float, title: 'Float above other programs (O)', run: () => call('float') });
P.button({ id: 'opts', order: 60, icon: I.sliders, title: 'Picture, sound and sleep timer (P)', on: () => st.open === 'opts', run: () => P.toggle('opts') });
P.button({ id: 'tracks', order: 70, icon: I.subs, title: 'Audio and subtitles (A)', on: () => st.open === 'tracks', run: () => P.toggle('tracks') });
P.button({ id: 'list', order: 80, icon: I.list, title: () => (live() ? 'Channels (L)' : 'Episodes (L)'), show: () => !!st.queue && st.queue.items.length > 1, on: () => st.open === 'list', run: () => P.toggle('list') });
P.button({ id: 'fs', order: 99, icon: () => (st.fullscreen ? I.fsExit : I.fs), title: 'Fullscreen (F)', run: fullscreen });

// click on the video: pause, double click: fullscreen. On the small picture a click brings the full player back.
let clickTimer;
$('#hit').addEventListener('click', () => {
  if (small()) return;
  if (st.open) return P.open(null);
  clearTimeout(clickTimer); clickTimer = setTimeout(togglePause, 220);
});
$('#hit').addEventListener('dblclick', () => { if (small()) return; clearTimeout(clickTimer); fullscreen(); });
document.addEventListener('click', (e) => { if (small() && st.shape !== 'float' && !e.target.closest('button')) call('expand'); });
// The floating picture is there to be dragged, so coming back takes a double click.
document.addEventListener('dblclick', (e) => { if (st.shape === 'float' && !e.target.closest('button')) call('expand'); });
// The wheel is the volume; over the small picture it scrolls the page underneath.
document.addEventListener('wheel', (e) => {
  if (st.shape === 'float') { e.preventDefault(); setVol((st.props.volume ?? 100) + (e.deltaY < 0 ? 5 : -5)); osd('Volume ' + st.props.volume + '%', 900); return; }
  if (small()) { e.preventDefault(); call('wheel', { x: e.clientX, y: e.clientY, dx: e.deltaX, dy: e.deltaY }); return; }
  if (e.target.closest('#panel, .sheet, .layer')) return;
  setVol((st.props.volume ?? 100) + (e.deltaY < 0 ? 5 : -5)); osd(`Volume ${st.props.volume}%`, 900);
}, { passive: false });

$('#s-expand').onclick = () => call('expand');
$('#s-close').onclick = close;
$('#s-pp').onclick = togglePause;
$('#s-mute').onclick = () => call('mute');
$('#s-float').onclick = () => call('float');

// ----- floating above other programs: drag the picture to move it, a corner to size it -----
// The window itself moves, so the pointer is followed in screen coordinates and the main process moves both windows.
let grab = null;
document.addEventListener('pointerdown', (e) => {
  if (st.shape !== 'float' || e.button !== 0 || e.target.closest('button')) return;
  const edge = e.target.dataset.edge || '';
  grab = { id: e.pointerId, moved: false, x: e.screenX, y: e.screenY, last: null, raf: 0 };
  try { e.target.setPointerCapture(e.pointerId); } catch {}
  call('floatDrag', { phase: 'start', x: e.screenX, y: e.screenY, edge });
});
document.addEventListener('pointermove', (e) => {
  if (!grab || e.pointerId !== grab.id) return;
  if (!grab.moved && Math.abs(e.screenX - grab.x) + Math.abs(e.screenY - grab.y) < 4) return;
  grab.moved = true; document.body.classList.add('dragging');
  grab.last = { x: e.screenX, y: e.screenY };
  if (!grab.raf) grab.raf = requestAnimationFrame(() => { if (!grab) return; grab.raf = 0; call('floatDrag', { phase: 'move', x: grab.last.x, y: grab.last.y }); });
});
const dropFloat = (e) => {
  if (!grab || e.pointerId !== grab.id) return;
  const g = grab; grab = null;
  cancelAnimationFrame(g.raf); document.body.classList.remove('dragging');
  call('floatDrag', g.moved ? { phase: 'end', x: e.screenX, y: e.screenY } : { phase: 'cancel' });
};
document.addEventListener('pointerup', dropFloat);
document.addEventListener('pointercancel', dropFloat);
P.on('shape', () => { grab = null; document.body.classList.remove('dragging'); });

// seek bar (movies, series, recordings)
const seekEl = $('#seek');
function seekFrac(e) { const r = $('.track').getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); }
seekEl.addEventListener('mousemove', (e) => {
  if (live() || !st.props.duration) return;
  const f = seekFrac(e), tip = $('#tip');
  tip.textContent = hms(f * st.props.duration); tip.style.left = `${f * 100}%`; tip.classList.remove('hidden');
});
seekEl.addEventListener('mouseleave', () => { if (!st.drag) $('#tip').classList.add('hidden'); });
seekEl.addEventListener('pointerdown', (e) => {
  if (live() || !st.props.duration) return;
  st.drag = true; seekEl.classList.add('drag'); seekEl.setPointerCapture(e.pointerId);
  const move = (ev) => {
    const f = seekFrac(ev);
    $('.fill').style.width = $('.knob').style.left = `${f * 100}%`;
    $('#tip').textContent = hms(f * st.props.duration); $('#tip').style.left = `${f * 100}%`; $('#tip').classList.remove('hidden');
    $('#t-left').textContent = hms(f * st.props.duration);
  };
  move(e);
  const up = (ev) => {
    seekEl.removeEventListener('pointermove', move); seekEl.removeEventListener('pointerup', up); seekEl.removeEventListener('pointercancel', up);
    st.drag = false; seekEl.classList.remove('drag'); $('#tip').classList.add('hidden');
    if (ev.type === 'pointerup') call('seek', { sec: seekFrac(ev) * st.props.duration, mode: 'absolute' });
    wake();
  };
  seekEl.addEventListener('pointermove', move); seekEl.addEventListener('pointerup', up); seekEl.addEventListener('pointercancel', up);
});

// ---------- slow provider ----------
// Stalling three times within two minutes on live TV: say so, and point at what can help.
const stalls = []; let slowSaid = 0;
P.on('prop:paused-for-cache', (v) => {
  if (!v || !live() || st.loading) return;
  const n = Date.now();
  stalls.push(n); while (stalls.length && n - stalls[0] > 120000) stalls.shift();
  if (stalls.length >= 3 && n - slowSaid > 10 * 60000) {
    slowSaid = n;
    osd('This channel keeps buffering: your provider is slow right now. Try another quality on the channel page, or the speed test there.', 6000);
  }
});
