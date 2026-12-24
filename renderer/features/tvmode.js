'use strict';
// ---------- TV mode: move through the app with arrow keys, a remote or a gamepad ----------
const NAV_SEL = 'button:not([disabled]):not([tabindex="-1"]), a[href], input:not([type=hidden]), select, textarea, [tabindex]:not([tabindex="-1"]), .ch, .g-prog';
let navEl = null;
function navScope() {
  if (ctxMenu && ctxMenu.isConnected) return ctxMenu;
  if (!$('#search').classList.contains('hidden')) return $('#search');
  if (!$('#modal').classList.contains('hidden')) return $('#modal-card');
  if (pageOpen()) return pageStack[pageStack.length - 1];
  return document.body;
}
function navCands(scope) {
  return [...scope.querySelectorAll(NAV_SEL)].filter((el) => {
    if (el.closest('.hidden') || el.closest('[aria-hidden="true"]')) return false;
    if (el.matches('.ch button, .card button, .g-prog *')) return false; // the row itself is the stop
    const r = el.getBoundingClientRect();
    return r.width > 4 && r.height > 4 && getComputedStyle(el).visibility !== 'hidden';
  });
}
function navFocus(el) {
  if (!el) return;
  if (navEl) navEl.classList.remove('tv-focus');
  navEl = el;
  el.classList.add('tv-focus');
  if (!el.matches('button, a, input, select, textarea, [tabindex]')) el.tabIndex = -1;
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  // on the channel list, moving to a channel shows its programme guide, like a TV
  clearTimeout(navFocus.t);
  if (el.classList.contains('ch')) navFocus.t = setTimeout(() => { if (navEl === el && !el.classList.contains('sel')) { const id = el.dataset.id; el.click(); const again = $(`.ch[data-id="${id}"]`); if (again && again !== el) navFocus(again); } }, 260);
}
function navMove(dir) {
  const scope = navScope();
  const all = navCands(scope);
  if (!navEl || !navEl.isConnected || !scope.contains(navEl)) return navFocus(all.find((el) => el.closest('#view')) || all[0]);
  const a = navEl.getBoundingClientRect();
  const ac = { x: a.left + a.width / 2, y: a.top + a.height / 2 };
  let best = null, bestScore = Infinity;
  for (const el of all) {
    if (el === navEl || el.contains(navEl) || navEl.contains(el)) continue;
    const b = el.getBoundingClientRect();
    const bc = { x: b.left + b.width / 2, y: b.top + b.height / 2 };
    let main, side;
    if (dir === 'down') { main = b.top - a.bottom; side = Math.max(0, b.left - a.right, a.left - b.right); if (bc.y <= ac.y + 2) continue; }
    if (dir === 'up') { main = a.top - b.bottom; side = Math.max(0, b.left - a.right, a.left - b.right); if (bc.y >= ac.y - 2) continue; }
    if (dir === 'right') { main = b.left - a.right; side = Math.max(0, b.top - a.bottom, a.top - b.bottom); if (bc.x <= ac.x + 2) continue; }
    if (dir === 'left') { main = a.left - b.right; side = Math.max(0, b.top - a.bottom, a.top - b.bottom); if (bc.x >= ac.x - 2) continue; }
    const score = Math.max(-8, main) + side * 4 + Math.abs(dir === 'up' || dir === 'down' ? bc.x - ac.x : bc.y - ac.y) * 0.05;
    if (score < bestScore) { bestScore = score; best = el; }
  }
  if (best) navFocus(best);
}
const navOn = () => document.body.classList.contains('tv');
document.addEventListener('keydown', (e) => {
  if (e.key === 'F10') { e.preventDefault(); setTvMode(!navOn()); return; }
  if (!navOn() && !e.pad) return;
  const t = e.target, typing = t && (t.tagName === 'INPUT' && !['checkbox', 'range', 'button'].includes(t.type) || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');
  const dirs = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
  if (dirs[e.key] && !e.defaultPrevented) {
    if (typing && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !e.pad) return;
    if (!$('#search').classList.contains('hidden') && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.pad) return;
    e.preventDefault(); navMove(dirs[e.key]); return;
  }
  if (e.key === 'Enter' && !typing && navEl && navEl.isConnected && document.activeElement === navEl) {
    e.preventDefault();
    if (navEl.classList.contains('ch')) navEl.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    else navEl.click();
    return;
  }
  if (e.key === 'ContextMenu' && navEl && navEl.isConnected) {
    e.preventDefault();
    const r = navEl.getBoundingClientRect();
    navEl.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + Math.min(r.width / 2, 160), clientY: r.top + r.height / 2 }));
    setTimeout(() => navMove('down'), 30);
    return;
  }
  if ((e.key === 'Escape' || e.key === 'Backspace') && !typing) {
    if (ctxMenu && ctxMenu.isConnected) { e.preventDefault(); closeCtx(); return; }
    if (e.key === 'Escape' && (!$('#modal').classList.contains('hidden') || !$('#search').classList.contains('hidden') || pageOpen())) return; // closes as usual
    if (pageOpen()) { e.preventDefault(); closePage(); return; }
    if (!$('#modal').classList.contains('hidden')) { e.preventDefault(); closeModal(); return; }
    // back to the menu on the left
    e.preventDefault();
    navFocus($(`#rail [data-view="${S.view}"]`) || $('#rail button'));
  }
}, false);
document.addEventListener('mousedown', () => { if (navEl) navEl.classList.remove('tv-focus'); });
async function setTvMode(on) {
  await orbyt.setTv(on);
  if (on) toast('TV mode: use the arrow keys, a remote or a gamepad. Enter chooses, Esc goes back, F10 leaves TV mode.');
}
orbyt.on('tv:mode', (on) => {
  document.body.classList.toggle('tv', !!on);
  S.settings.tvMode = !!on;
  if (on && !navEl) setTimeout(() => navFocus($(`#rail [data-view="${S.view || 'home'}"]`)), 300);
  const b = $('#s-tv'); if (b) b.textContent = on ? 'Leave TV mode' : 'Start TV mode';
});
// a gamepad press switches the app into keyboard-style focus right away
window.addEventListener('padpress', () => { if (!navEl || !navEl.isConnected) navMove('down'); });

