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
// When something has to lie over the picture for a moment (a dialog, a menu) the box shows a still of the last
// frame: data-stage="still" and an <img class="stage-still"> as its first child. Without either attribute nothing
// is docked and the box shows whatever the screen put in it (artwork, a play button).
const Stage = {
  slots: [],
  mount(el, opts = {}) {
    const slot = { el, opts, unmount: () => { const i = Stage.slots.indexOf(slot); if (i >= 0) Stage.slots.splice(i, 1); el.classList.remove('stage-slot'); Stage.sync(); } };
    el.classList.add('stage-slot');
    Stage.slots.push(slot);
    onLeave(slot.unmount);
    Stage.sync();
    return slot;
  },
  // Is there a place on this screen the picture could dock in right now?
  ready() { return false; },
  expand() { if (S.playing) orbyt.x('stage.expand').catch(() => {}); },
  get docked() { return false; },
  sync() {},
};
