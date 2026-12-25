'use strict';
/* global Player, pl, esc */
// Orbyt feature: the kick-off note over the picture. A match you follow is about to start while something else
// fills the window: one small card at the edge. Enter switches, Esc sends it away, and it leaves by itself.
(() => {
  let now = null, timer = null, since = 0;
  const queue = [];
  const layer = () => Player.layer('sport');
  function close() { now = null; clearInterval(timer); layer().innerHTML = ''; if (queue.length && !Player.small()) ask(queue.shift()); }
  function answer(watch) { if (!now) return false; const id = now.id; close(); Player.x('sport.answer', id, watch).catch(() => {}); }
  const when = (r) => { const m = Math.round((r.start - Date.now()) / 60000); return m > 1 ? `Starts in ${m} minutes` : m === 1 ? 'Starts in 1 minute' : Date.now() - r.start < 60000 ? 'Starts now' : 'Has started'; };
  function ask(r) {
    if (Date.now() > r.end) return close();
    now = r; since = performance.now();
    const rem = Player.layer('reminder').firstElementChild; // a reminder that already asks something keeps its place
    layer().innerHTML = `<div class="sport-note ${rem ? 'low' : ''}" role="alertdialog"><small>${when(r)}</small><b translate="no">${esc(r.title)}</b><span translate="no">${esc(r.channel)}</span>
      <div><button data-no>Dismiss <kbd translate="no">Esc</kbd></button><button class="go" data-go>Switch <kbd translate="no">Enter</kbd></button></div></div>`;
    layer().querySelector('[data-no]').onclick = (e) => { e.stopPropagation(); answer(false); };
    layer().querySelector('[data-go]').onclick = (e) => { e.stopPropagation(); answer(true); };
    clearInterval(timer);
    timer = setInterval(() => { if (performance.now() - since > 40000) return close(); const s = layer().querySelector('small'); if (s) s.textContent = when(r); }, 10000);
  }
  pl.on('pl:x.sport.soon', (r) => { if (Player.small() || (now && now.id === r.id)) return; if (now) queue.push(r); else ask(r); });
  // A press that was already on its way when the note came up is not an answer.
  const free = () => now && !Player.st.open && performance.now() - since > 700;
  Player.key('enter', () => (free() ? answer(true) : false));
  Player.key('escape, backspace', () => (free() ? answer(false) : false));
  Player.on('shape', () => { if (Player.small()) { queue.length = 0; if (now) close(); } }); // back in the app the banner says the same
})();
