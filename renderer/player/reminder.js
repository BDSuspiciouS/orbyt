'use strict';
/* global Player, pl, esc */
// A reminder goes off while something fills the window: a card at the top right of the picture with Watch and Dismiss.
// W or Enter watches, D or Esc dismisses; on a gamepad Y and B. The arrow keys stay with the film. When two programmes
// start together the second question comes after the first.
(() => {
  const BELL = '<svg viewBox="0 0 24 24"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>';
  const css = document.createElement('style');
  css.textContent = `
    .rem-card { position: absolute; top: 88px; right: 26px; width: min(400px, calc(100vw - 52px)); padding: 16px; border-radius: 20px; display: grid; grid-template-columns: 42px 1fr; gap: 4px 14px; pointer-events: auto;
      background: var(--float); border: 1px solid var(--float-edge); box-shadow: var(--float-shadow); animation: rem-in .42s var(--ease-out); }
    @keyframes rem-in { from { opacity: 0; transform: translateX(24px); } }
    .rem-card > i { grid-row: 1 / 3; width: 42px; height: 42px; border-radius: 14px; display: grid; place-items: center; color: #ffd27a; background: rgb(from var(--warn) r g b / .16); }
    .rem-card small { font: 600 12px/1.3 var(--font); color: #ffd27a; }
    .rem-card b { font: 650 16px/1.25 var(--display); letter-spacing: -.01em; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
    .rem-card span { grid-column: 2; color: var(--ink-3); font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .rem-card div { grid-column: 1 / -1; display: flex; justify-content: flex-end; gap: 8px; margin-top: 10px; }
    .rem-card button { height: 36px; padding: 0 16px; border-radius: 18px; font: 650 13px var(--display); background: rgba(255, 255, 255, .1); border: 1px solid rgba(255, 255, 255, .16); display: inline-flex; align-items: center; gap: 8px; }
    .rem-card button:hover { background: rgba(255, 255, 255, .2); }
    .rem-card button.go { background: #fff; border-color: #fff; color: #07080d; }
    .rem-card kbd { font: 700 10.5px var(--font); opacity: .55; }`;
  document.head.appendChild(css);
  let now = null, timer = null, since = 0, pad = false;
  const queue = [];
  const layer = () => Player.layer('reminder');
  function close() { now = null; clearInterval(timer); layer().innerHTML = ''; if (queue.length && !Player.small()) ask(queue.shift()); }
  function answer(watch) { if (!now) return false; const id = now.id; close(); Player.x('reminder.answer', id, watch).catch(() => {}); }
  const when = (r) => { const at = r.start - Date.now(); return at > 5000 ? 'Starts in a minute' : at > -90000 ? 'Starts now' : 'Has started'; };
  const hint = (k, p) => `<kbd translate="no">${pad ? p : k}</kbd>`;
  function ask(r) {
    if (Date.now() > r.end) return close();
    now = r; since = performance.now();
    layer().innerHTML = `<div class="rem-card" role="alertdialog"><i>${BELL}</i><small>${when(r)}</small>${r.title ? `<b translate="no">${esc(r.title)}</b><span translate="no">${esc(r.channel)}</span>` : '<b>A programme on a locked channel</b>'}
      <div><button data-no>Dismiss ${hint('Esc', 'B')}</button><button class="go" data-go>Watch ${hint('W', 'Y')}</button></div></div>`;
    layer().querySelector('[data-no]').onclick = (e) => { e.stopPropagation(); answer(false); };
    layer().querySelector('[data-go]').onclick = (e) => { e.stopPropagation(); answer(true); };
    timer = setInterval(() => { if (Date.now() > Math.min(r.end, r.start + 3 * 60000)) return close(); const s = layer().querySelector('small'); if (s) s.textContent = when(r); }, 15000);
    Player.wake();
  }
  pl.on('pl:x.reminder', (r) => { if (now && now.id === r.id) return; if (now) queue.push(r); else ask(r); });
  window.addEventListener('padpress', () => { pad = true; }, true);
  document.addEventListener('mousemove', () => { pad = false; });
  // A menu that is open comes first, and a press that was already on its way when the card came up is not an answer.
  const free = () => now && !Player.st.open && performance.now() - since > 700;
  Player.key('w', () => answer(true));
  Player.key('d', () => answer(false));
  Player.key('enter', () => (free() ? answer(true) : false));
  Player.key('escape, backspace', () => (free() ? answer(false) : false));
  Player.key('l', (e) => (e.pad && free() ? answer(true) : false));
  Player.on('shape', () => { if (Player.small()) { queue.length = 0; if (now) close(); } }); // back in the app the banners ask the same
})();
