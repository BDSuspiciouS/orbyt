// Gamepad support for every Orbyt window. The d-pad and left stick act as arrow keys, the face and
// shoulder buttons as the keys each window already understands. A page can change the mapping by
// setting window.PAD_KEYS before this file loads. Events carry `pad: true`.
(() => {
  // Standard layout: 0 A, 1 B, 2 X, 3 Y, 4 LB, 5 RB, 6 LT, 7 RT, 8 Back/View, 9 Start/Menu, 12-15 d-pad
  const KEYS = Object.assign({ 0: 'Enter', 1: 'Escape', 2: ' ', 3: 'ContextMenu', 4: 'PageUp', 5: 'PageDown', 8: 'Backspace', 9: 'F10',
    12: 'ArrowUp', 13: 'ArrowDown', 14: 'ArrowLeft', 15: 'ArrowRight' }, window.PAD_KEYS || {});
  const REPEAT = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown']);
  const held = {}; // key -> { since, last }
  let running = false;

  function fire(key) {
    const target = document.activeElement && document.activeElement !== document.body ? document.activeElement : document;
    const ev = new KeyboardEvent('keydown', { key, code: key, bubbles: true, cancelable: true });
    Object.defineProperty(ev, 'pad', { value: true });
    target.dispatchEvent(ev);
    window.dispatchEvent(new CustomEvent('padpress', { detail: key }));
  }
  function poll() {
    const pads = [...(navigator.getGamepads ? navigator.getGamepads() : [])].filter(Boolean);
    if (!pads.length) { running = false; return; }
    const now = performance.now();
    const down = new Set();
    for (const p of pads) {
      p.buttons.forEach((b, i) => { if (b.pressed && KEYS[i]) down.add(KEYS[i]); });
      const [x, y] = p.axes;
      if (y < -0.6) down.add('ArrowUp'); if (y > 0.6) down.add('ArrowDown');
      if (x < -0.6) down.add('ArrowLeft'); if (x > 0.6) down.add('ArrowRight');
    }
    for (const k of down) {
      const h = held[k];
      if (!h) { held[k] = { since: now, last: now }; fire(k); }
      else if (REPEAT.has(k) && now - h.since > 420 && now - h.last > 110) { h.last = now; fire(k); }
    }
    for (const k of Object.keys(held)) if (!down.has(k)) delete held[k];
    requestAnimationFrame(poll);
  }
  const start = () => { if (!running) { running = true; requestAnimationFrame(poll); } };
  window.addEventListener('gamepadconnected', start);
  // a pad that was already connected shows up after its first button press
  if (navigator.getGamepads && [...navigator.getGamepads()].some(Boolean)) start();
})();
