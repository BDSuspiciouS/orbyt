'use strict';
// ---------- the stage: where the live picture sits while you browse ----------
// The video is a native window that lies on top of the page. A screen that wants the picture inside its
// layout gives it a place with Stage.mount(el). While something plays, the picture docks there; on a screen
// without a place it shrinks to the corner. The page never draws the video itself.
//
//   const slot = Stage.mount(el)      el: an empty box, 16:9 (aspect-ratio: 16 / 9), border-radius 8px.
//                                     Gone automatically when the screen leaves; slot.unmount() does it by hand.
//   tune(list, index)                 (core/play.js) plays a channel in the stage of this screen
//   Stage.expand()                    the picture grows to the full player
//   Stage.docked                      true while the picture sits in a place on this screen
//
// What the place looks like is up to the screen. While the picture is docked the box has data-stage="live" and
// the video covers it exactly, so nothing inside the box is visible then (put buttons next to it, not in it).
// When something has to lie over the picture for a moment (a dialog, a menu) or the page scrolls, the box shows
// a still of the last frame: data-stage="still" and an <img class="stage-still"> as its first child. Without
// either attribute nothing is docked and the box shows whatever the screen put in it (artwork, a play button).
// While the picture floats above other programs the box says so (data-stage="away", a <button class="stage-away">
// over everything in it); a click brings the picture back.
// A place only counts while it is completely in view. Anything else that floats above the page and is not a
// dialog, a menu or a toast marks itself with the attribute data-covers, so the picture steps aside for it.
const Stage = {
  slots: [],
  shape: null,      // what the player is doing, says the main process: null, 'full', 'stage', 'mini' or 'float'
  rect: null,       // where the picture is, in page pixels
  cur: null,        // the place the picture is docked in
  key: '', at: 0,   // the place we see now, and since when it has not moved
  sentKey: null,    // the place the main process knows about
  veiled: false, wantVeil: false, busy: false, running: false, until: 0, stillUrl: '',

  mount(el, opts = {}) {
    const slot = { el, opts, unmount: () => {
      const i = Stage.slots.indexOf(slot); if (i >= 0) Stage.slots.splice(i, 1);
      if (Stage.cur === slot) Stage.cur = null;
      el.classList.remove('stage-slot'); delete el.dataset.stage;
      const img = el.querySelector(':scope > .stage-still'); if (img) img.remove();
      Stage.putAway(el, false);
      Stage.run();
    } };
    el.classList.add('stage-slot');
    Stage.slots.push(slot);
    onLeave(slot.unmount);
    Stage.run();
    return slot;
  },
  // Is there a place on this screen the picture can dock in right now? Also makes sure the main process knows it.
  ready() {
    const p = Stage.pick();
    if (p) Stage.report(p, Stage.keyOf(p));
    return !!p;
  },
  expand() { if (S.playing) orbyt.x('stage.expand').catch(() => {}); },
  dock() { if (S.playing) orbyt.x('stage.dock').catch(() => {}); },
  get docked() { return Stage.shape === 'stage'; },

  // The largest place that is completely in view and not under a page.
  pick() {
    if (!Stage.slots.length || $('#shell').classList.contains('hidden')) return null;
    const view = $('#view').getBoundingClientRect(), covered = pageOpen();
    let best = null;
    for (const s of [...Stage.slots]) {
      if (!s.el.isConnected) { if (s.seen) s.unmount(); continue; } // its box has left the page
      s.seen = true;
      if (covered && !s.el.closest('.page')) continue;
      const r = s.el.getBoundingClientRect();
      if (r.width < 160 || r.height < 90) continue;
      if (r.left < view.left - 1 || r.top < view.top - 1 || r.right > view.right + 1 || r.bottom > view.bottom + 1) continue;
      if (!best || r.width * r.height > best.r.width * best.r.height) best = { s, r };
    }
    return best;
  },
  keyOf(p) { return p ? [Math.round(p.r.left), Math.round(p.r.top), Math.round(p.r.width), Math.round(p.r.height), devicePixelRatio].join(',') : ''; },
  report(p, key) {
    const s = p ? p.s : null;
    // The same spot can be offered again by a new box (a screen that drew itself again): the picture is in that one now.
    if (s !== Stage.cur) { Stage.cur = s; if (key === Stage.sentKey || Stage.shape === 'float') Stage.mark(); }
    if (key === Stage.sentKey) return;
    Stage.sentKey = key;
    orbyt.x('stage.slot', p ? { x: Math.round(p.r.left), y: Math.round(p.r.top), width: Math.round(p.r.width), height: Math.round(p.r.height) } : null).catch(() => {});
  },
  // Does something of ours lie over this rectangle?
  occluded(r) {
    const hit = (el) => { if (!el) return false; const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0 && b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top; };
    if (modalOpen() && hit($('#modal-card'))) return true;
    const sb = $('#search');
    if (sb && !sb.classList.contains('hidden') && hit(sb.firstElementChild)) return true;
    for (const el of document.querySelectorAll('.ctx, #toasts .toast, [data-covers]')) if (hit(el)) return true;
    return false;
  },

  // Watching costs nothing while nothing moves: one look four times a second while something plays, and a look
  // every frame for a moment after anything that can move the place (scrolling, resizing, an animation, input).
  run(ms = 450) {
    Stage.until = Math.max(Stage.until, performance.now() + ms);
    if (!Stage.running) { Stage.running = true; requestAnimationFrame(Stage.frame); }
  },
  frame() {
    const settling = Stage.look();
    if (settling || performance.now() < Stage.until) requestAnimationFrame(Stage.frame); else Stage.running = false;
  },
  // One look at where the place is and what lies over it. True while something is still settling.
  look() {
    const p = Stage.pick(), key = Stage.keyOf(p), now = performance.now();
    if (key !== Stage.key) { Stage.key = key; Stage.at = now; }
    const stable = now - Stage.at > 130;
    if (stable && (key !== Stage.sentKey || (p ? p.s : null) !== Stage.cur)) Stage.report(p, key);
    let want = false;
    if (Stage.shape === 'stage') {
      const cur = Stage.cur, here = cur && cur.el.isConnected;
      // The same place is moving (the page scrolls, the window is resized): step aside until it holds still.
      want = (here && !stable && (!p || p.s === cur)) || (here && Stage.occluded(cur.el.getBoundingClientRect()));
    } else if (Stage.shape === 'mini' && Stage.rect) {
      const m = Stage.rect;
      want = Stage.occluded({ left: m.x, top: m.y, right: m.x + m.width, bottom: m.y + m.height });
    }
    Stage.setVeil(want);
    return !stable || Stage.busy || Stage.wantVeil !== Stage.veiled;
  },
  setVeil(v) { Stage.wantVeil = !!v; if (Stage.wantVeil !== Stage.veiled && !Stage.busy) Stage.pump(); },
  async pump() {
    Stage.busy = true;
    try {
      while (Stage.wantVeil !== Stage.veiled) {
        if (Stage.wantVeil) {
          const cur = Stage.shape === 'stage' ? Stage.cur : null;
          if (cur && cur.el.isConnected) {
            const url = await orbyt.x('stage.still').catch(() => null);
            if (url) await Stage.showStill(cur.el, url);
          }
          await orbyt.x('stage.veil', true).catch(() => {});
          Stage.veiled = true;
        } else {
          await orbyt.x('stage.veil', false).catch(() => {});
          Stage.veiled = false;
        }
        Stage.mark();
      }
    } finally { Stage.busy = false; }
  },
  putStill(el, url) {
    let img = el.querySelector(':scope > .stage-still');
    if (!img) { img = document.createElement('img'); img.className = 'stage-still'; img.alt = ''; img.draggable = false; el.prepend(img); }
    if (img.src !== url) img.src = url;
    return img;
  },
  async showStill(el, url) {
    Stage.stillUrl = url;
    const img = Stage.putStill(el, url);
    try { await img.decode(); } catch {}
    el.dataset.stage = 'still';
  },
  // The picture floats above other programs: the place it would dock in says so, and one click brings it back.
  putAway(el, on) {
    let b = el.querySelector(':scope > .stage-away');
    if (!on) { if (b) b.remove(); return; }
    if (b) return;
    b = document.createElement('button'); b.type = 'button'; b.className = 'stage-away';
    b.innerHTML = I.popout + '<b>The picture is floating</b><span>It plays in a small window above your other programs. Click to bring it back.</span>';
    b.onclick = (e) => { e.stopPropagation(); Stage.dock(); };
    el.append(b);
  },
  mark() {
    for (const s of Stage.slots) {
      const on = Stage.shape === 'stage' && Stage.cur === s, away = Stage.shape === 'float' && Stage.cur === s;
      if (on) {
        s.el.dataset.stage = Stage.veiled ? 'still' : 'live';
        if (Stage.veiled && Stage.stillUrl) Stage.putStill(s.el, Stage.stillUrl); // also in a box that was drawn again meanwhile
      } else {
        if (away) s.el.dataset.stage = 'away'; else delete s.el.dataset.stage;
        const img = s.el.querySelector(':scope > .stage-still'); if (img) img.remove();
      }
      Stage.putAway(s.el, away);
    }
    document.body.classList.toggle('has-mini', Stage.shape === 'mini');
    document.body.classList.toggle('has-stage', Stage.shape === 'stage');
    document.body.classList.toggle('covered', Stage.shape === 'full'); // the player lies over the whole app: the room can rest
  },
};
orbyt.on('x:stage.shape', (d) => {
  Stage.shape = d.shape; Stage.rect = d.rect;
  if (!d.shape) { Stage.veiled = false; Stage.wantVeil = false; Stage.stillUrl = ''; }
  Stage.mark();
  Stage.run();
});
for (const ev of ['scroll', 'wheel', 'pointerdown', 'pointerup', 'keydown', 'animationstart', 'transitionrun']) document.addEventListener(ev, () => Stage.run(), { capture: true, passive: true });
window.addEventListener('resize', () => Stage.run());
// The page may have loaded again while something plays: once every script is in, hear what plays and where the picture is.
document.addEventListener('DOMContentLoaded', () => orbyt.x('stage.hello').catch(() => {}));
setInterval(() => { if (Stage.shape && !Stage.running && Stage.look()) Stage.run(); }, 250);
