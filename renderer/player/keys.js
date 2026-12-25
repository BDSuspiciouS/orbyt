'use strict';
/* global pl, P, st, keys, call, live, osd, wake, togglePause, seek, setVol, fullscreen, leave, step, record, multiview, screenshot, toggleStats, typeNumber, recall */
// ---------- the keyboard (and the phone remote, and the gamepad: they arrive as keys) ----------
// The standard keys. This file loads before the rest, so a key that another file or a feature registers with
// Player.key(...) is asked first; return false there to hand the key on to the standard one.

function comboOf(e) {
  const k = e.key === ' ' ? 'space' : e.key.toLowerCase();
  return (e.ctrlKey ? 'ctrl+' : '') + (e.altKey ? 'alt+' : '') + (e.shiftKey && k.length > 1 ? 'shift+' : '') + k;
}
document.addEventListener('keydown', (e) => {
  wake();
  const t = e.target, typing = (t.tagName === 'INPUT' && t.type !== 'range') || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA';
  if (typing) { if (e.key === 'Escape') { e.preventDefault(); t.blur(); } return; }
  // a button you walked to with the keyboard or the gamepad: Enter presses it
  if (e.key === 'Enter' && t.tagName === 'BUTTON' && t.matches(':focus-visible')) return;
  for (const fn of keys[comboOf(e)] || []) { if (fn(e) !== false) { e.preventDefault(); return; } }
});
// keys from the phone remote arrive as names, e.g. 'ArrowUp', '5' or 'Ctrl+R'
pl.on('pl:key', (k) => {
  const ctrl = /^Ctrl\+/.test(k), key = ctrl ? k.slice(5).toLowerCase() : k;
  document.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey: ctrl, bubbles: true, cancelable: true }));
});

const volBy = (d) => { setVol((st.props.volume ?? 100) + d); osd(`Volume ${st.props.volume}%`, 900); };
P.key('escape', () => { if (st.open) return P.open(null); if (st.fullscreen) return fullscreen(); leave(); });
P.key('backspace', () => leave());
P.key('space, k', () => togglePause());
P.key('f, enter', () => fullscreen());
P.key('m', () => call('mute'));
P.key('l, c', () => P.toggle('list'));
P.key('a', () => P.toggle('tracks'));
P.key('p', () => P.toggle('opts'));
P.key('s', () => screenshot());
P.key('i', () => toggleStats());
P.key('r', () => recall());
P.key('n', () => call('dock'));
P.key('o', () => call('float'));
P.key('v', () => multiview());
P.key('ctrl+r', () => record());
P.key('0, 1, 2, 3, 4, 5, 6, 7, 8, 9', (e) => typeNumber(e.key));
P.key('[', () => { if (live()) return false; const v = Math.max(0.25, (+st.props.speed || 1) - 0.25); call('speed', v); osd(`Speed ${v}×`, 900); });
P.key(']', () => { if (live()) return false; const v = Math.min(3, (+st.props.speed || 1) + 0.25); call('speed', v); osd(`Speed ${v}×`, 900); });
P.key('arrowleft', () => seek(-10));
P.key('arrowright', () => seek(10));
P.key('shift+arrowleft', () => seek(-60));
P.key('shift+arrowright', () => seek(60));
P.key('arrowup', () => (live() ? step(-1) : volBy(5)));
P.key('arrowdown', () => (live() ? step(1) : volBy(-5)));
P.key('pageup', () => step(-1));
P.key('pagedown', () => step(1));
